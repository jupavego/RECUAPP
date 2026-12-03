-- ============================================================
-- 013_gamificacion_motor.sql
-- Gamificación, fase 1 (docs/gamificacion/fase-1.md) · paso 2 de 5. Requiere la 012 ya aplicada.
--
-- Cómo funciona:
--   acción del usuario → evento → reglas del catálogo → logro y nivel → movimiento en el libro mayor
--
-- · El puntaje NUNCA se guarda en un campo: es la suma de puntos_movimientos. Se audita, se corrige
--   con un movimiento negativo y no se descuadra.
-- · Cada nivel de cada logro se paga una sola vez: la columna `clave` es única
--   (logro:<codigo>:<nivel>:<user_id>), aunque el mismo evento se procese dos veces.
-- · El navegador solo puede reportar los eventos marcados `cliente` en tipos_evento, con validación del
--   objeto y tope diario. Los demás los emiten triggers y funciones de la base.
-- · Ninguna tabla del motor acepta INSERT/UPDATE del cliente; solo las funciones SECURITY DEFINER.
-- ============================================================


-- ── Tipos ────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE public.audiencia AS ENUM ('ciudadano', 'empresa', 'funcionario');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.sexo AS ENUM ('mujer', 'hombre', 'otro', 'prefiero_no_decir');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ── Fecha de Colombia ────────────────────────────────────────
-- Las rachas y los topes diarios se cuentan por día de Colombia, no por día UTC.
CREATE OR REPLACE FUNCTION public._hoy_co()
RETURNS DATE
LANGUAGE SQL
STABLE
SET search_path = public
AS $$
  SELECT (NOW() AT TIME ZONE 'America/Bogota')::DATE;
$$;


-- ── profiles: columnas nuevas ────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS audiencia         public.audiencia NOT NULL DEFAULT 'ciudadano',
  ADD COLUMN IF NOT EXISTS dane              TEXT CHECK (dane IS NULL OR dane ~ '^[0-9]{5}$'),
  ADD COLUMN IF NOT EXISTS dependencia       TEXT CHECK (dependencia IS NULL OR char_length(dependencia) <= 80),
  ADD COLUMN IF NOT EXISTS sexo              public.sexo,
  ADD COLUMN IF NOT EXISTS descripcion       TEXT CHECK (descripcion IS NULL OR char_length(descripcion) <= 600),
  ADD COLUMN IF NOT EXISTS etiquetas         TEXT[] NOT NULL DEFAULT '{}'
                                             CHECK (cardinality(etiquetas) <= 10),
  ADD COLUMN IF NOT EXISTS registro_completo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_profiles_audiencia ON public.profiles (audiencia, dane);

-- La audiencia `funcionario` va atada al rol `funcionario`, que solo asigna un admin (002).
-- La dependencia de un funcionario y su municipio tampoco los cambia el propio usuario.
CREATE OR REPLACE FUNCTION public.proteger_perfil_juego()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SET search_path = public
AS $$
DECLARE
  v_admin BOOLEAN := auth.uid() IS NULL OR COALESCE(public.get_my_role(), '') = 'admin';
BEGIN
  IF NEW.role::TEXT = 'funcionario' THEN
    NEW.audiencia := 'funcionario';
  ELSIF NEW.audiencia = 'funcionario' THEN
    -- quien no es funcionario no puede declararse funcionario; si lo dejó de ser, vuelve a ciudadano
    NEW.audiencia := CASE
      WHEN TG_OP = 'UPDATE' AND OLD.audiencia <> 'funcionario' THEN OLD.audiencia
      ELSE 'ciudadano'
    END;
  END IF;

  IF NOT v_admin THEN
    IF TG_OP = 'INSERT' THEN
      NEW.dependencia := NULL;
    ELSIF NEW.dependencia IS DISTINCT FROM OLD.dependencia THEN
      RAISE EXCEPTION 'Solo un administrador asigna la dependencia' USING ERRCODE = '42501';
    ELSIF NEW.role::TEXT = 'funcionario' AND NEW.dane IS DISTINCT FROM OLD.dane THEN
      RAISE EXCEPTION 'Solo un administrador cambia el municipio de un funcionario' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS proteger_perfil_juego ON public.profiles;
CREATE TRIGGER proteger_perfil_juego
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_perfil_juego();


-- ── referencias ──────────────────────────────────────────────
-- Objetos válidos del plan y del territorio: dependencias, líneas, sectores, programas y zonas.
-- Sirven para validar eventos («vio la secretaría X») y aportes, y para resolver niveles «todas».
-- Los datos los carga la 016 (generada por scripts/generar_referencias_juego.py).
CREATE TABLE IF NOT EXISTS public.referencias (
  tipo    TEXT NOT NULL CHECK (tipo IN ('dependencia', 'linea', 'sector', 'programa', 'zona')),
  dane    TEXT NOT NULL CHECK (dane ~ '^[0-9]{5}$'),
  codigo  TEXT NOT NULL CHECK (char_length(codigo) BETWEEN 1 AND 80),
  nombre  TEXT NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 300),
  padre   TEXT,            -- programa → sector; zona → 'barrio' | 'vereda'
  PRIMARY KEY (tipo, dane, codigo)
);


-- ── tipos_evento ─────────────────────────────────────────────
-- Qué eventos existen, quién puede emitirlos y con qué límites.
--   origen 'cliente'  → el navegador lo reporta con registrar_evento()
--   origen 'servidor' → solo triggers y funciones de la base
--   objeto_tipo       → si no es NULL, el objeto debe existir en referencias con ese tipo
--   tope_diario       → eventos con puntos por usuario y día (NULL = sin tope)
CREATE TABLE IF NOT EXISTS public.tipos_evento (
  tipo         TEXT PRIMARY KEY CHECK (tipo ~ '^[a-z_]{2,40}$'),
  origen       TEXT NOT NULL CHECK (origen IN ('cliente', 'servidor')),
  objeto_tipo  TEXT,
  tope_diario  INT  CHECK (tope_diario IS NULL OR tope_diario > 0),
  descripcion  TEXT
);

-- Se cargan aquí y no en el catálogo (015): los triggers de perfil emiten eventos desde ya, y
-- eventos.tipo es llave foránea de esta tabla.
INSERT INTO public.tipos_evento (tipo, origen, objeto_tipo, tope_diario, descripcion) VALUES
  ('visita_dia',           'cliente',  NULL,          1,    'Abrió la app con sesión iniciada'),
  ('vio_secretaria',       'cliente',  'dependencia', 30,   'Abrió la ficha de una dependencia'),
  ('registro_completo',    'servidor', NULL,          NULL, 'Terminó «Completa tu registro»'),
  ('avatar_personalizado', 'servidor', NULL,          NULL, 'Subió o eligió su avatar'),
  ('perfil_bloque',        'servidor', NULL,          NULL, 'Completó un bloque del perfil (objeto = bloque)'),
  ('aporte_enviado',       'servidor', NULL,          NULL, 'Envió un aporte (objeto = id del aporte)'),
  ('aporte_util',          'servidor', NULL,          NULL, 'Una secretaría marcó su aporte como útil (objeto = id)')
ON CONFLICT (tipo) DO UPDATE SET
  origen      = EXCLUDED.origen,
  objeto_tipo = EXCLUDED.objeto_tipo,
  tope_diario = EXCLUDED.tope_diario,
  descripcion = EXCLUDED.descripcion;


-- ── logros (catálogo) ────────────────────────────────────────
-- regla: { "tipo": "primera_vez" | "contador" | "distintos" | "racha", "evento": "<tipo>", "objeto": "<opcional>" }
--        { "tipo": "compuesto", "logros": ["CODIGO", ...] }
--        { "tipo": "manual" }
-- niveles: [{ "n": 3, "puntos": 10, "nombre": "Bronce" }, ...] en orden creciente.
--          "n": "todas" = todos los objetos de ese tipo (o todos los logros del compuesto).
CREATE TABLE IF NOT EXISTS public.logros (
  codigo       TEXT PRIMARY KEY CHECK (codigo ~ '^[A-Z0-9_]{2,40}$'),
  nombre       TEXT NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  descripcion  TEXT NOT NULL CHECK (char_length(descripcion) BETWEEN 2 AND 300),
  icono        TEXT CHECK (icono IS NULL OR char_length(icono) <= 40),
  categoria    TEXT NOT NULL DEFAULT 'general' CHECK (char_length(categoria) <= 40),
  audiencia    TEXT NOT NULL DEFAULT 'todos'
               CHECK (audiencia IN ('todos', 'ciudadano', 'empresa', 'funcionario')),
  regla        JSONB NOT NULL
               CHECK (regla ? 'tipo' AND regla->>'tipo' IN ('primera_vez', 'contador', 'distintos', 'racha', 'compuesto', 'manual')),
  niveles      JSONB NOT NULL
               CHECK (jsonb_typeof(niveles) = 'array' AND jsonb_array_length(niveles) BETWEEN 1 AND 10),
  secreto      BOOLEAN NOT NULL DEFAULT FALSE,
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  desde        TIMESTAMPTZ,   -- con desde/hasta el logro es un reto con plazo
  hasta        TIMESTAMPTZ,
  orden        INT NOT NULL DEFAULT 100,
  creado       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS logros_evento_idx ON public.logros ((regla->>'evento')) WHERE activo;


-- ── niveles_jugador ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.niveles_jugador (
  orden         INT  PRIMARY KEY,
  nombre        TEXT NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 40),
  desde_puntos  INT  NOT NULL UNIQUE CHECK (desde_puntos >= 0),
  icono         TEXT
);


-- ── eventos ──────────────────────────────────────────────────
-- Materia prima de los logros. Uno por usuario, tipo, objeto y día: repetir la acción el mismo día
-- no suma nada.
CREATE TABLE IF NOT EXISTS public.eventos (
  id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id  UUID   NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo     TEXT   NOT NULL REFERENCES public.tipos_evento(tipo) ON UPDATE CASCADE,
  objeto   TEXT   NOT NULL DEFAULT '' CHECK (char_length(objeto) <= 120),
  dia      DATE   NOT NULL DEFAULT public._hoy_co(),
  meta     JSONB  NOT NULL DEFAULT '{}'::jsonb,
  creado   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, tipo, objeto, dia)
);

CREATE INDEX IF NOT EXISTS eventos_tipo_dia_idx ON public.eventos (user_id, tipo, dia);


-- ── logros_usuario ───────────────────────────────────────────
-- Progreso de cada usuario en cada logro. `nivel` = niveles alcanzados (0 = ninguno); nunca baja,
-- aunque una racha se rompa.
CREATE TABLE IF NOT EXISTS public.logros_usuario (
  user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  logro        TEXT NOT NULL REFERENCES public.logros(codigo) ON UPDATE CASCADE ON DELETE CASCADE,
  progreso     INT  NOT NULL DEFAULT 0,
  nivel        INT  NOT NULL DEFAULT 0,
  completado   TIMESTAMPTZ,
  actualizado  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, logro)
);


-- ── puntos_movimientos (libro mayor) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.puntos_movimientos (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  puntos        INT  NOT NULL CHECK (puntos BETWEEN -100000 AND 100000),
  motivo        TEXT NOT NULL CHECK (char_length(motivo) BETWEEN 2 AND 200),
  logro         TEXT REFERENCES public.logros(codigo) ON UPDATE CASCADE ON DELETE SET NULL,
  nivel         INT,
  clave         TEXT NOT NULL UNIQUE,
  otorgado_por  UUID REFERENCES auth.users(id) ON DELETE SET NULL,   -- NULL = automático
  creado        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS puntos_user_idx ON public.puntos_movimientos (user_id, creado DESC);


-- ── Motor ────────────────────────────────────────────────────

-- Umbral de un nivel: un número, o «todas» (todos los objetos del tipo del evento, o todos los
-- logros de un compuesto).
CREATE OR REPLACE FUNCTION public._umbral_nivel(p_regla JSONB, p_nivel JSONB)
RETURNS INT
LANGUAGE PLPGSQL
STABLE
SET search_path = public
AS $$
BEGIN
  IF p_nivel->>'n' = 'todas' THEN
    IF p_regla->>'tipo' = 'compuesto' THEN
      RETURN jsonb_array_length(p_regla->'logros');
    END IF;
    -- fase 1: un solo municipio con referencias; con varios habrá que filtrar por el dane del usuario
    RETURN (SELECT COUNT(*) FROM public.referencias r
            JOIN public.tipos_evento t ON t.objeto_tipo = r.tipo
            WHERE t.tipo = p_regla->>'evento');
  END IF;
  RETURN (p_nivel->>'n')::INT;
END;
$$;

-- Progreso actual de un usuario en un logro, según su regla.
CREATE OR REPLACE FUNCTION public._progreso_logro(p_user UUID, p_regla JSONB, p_codigo TEXT)
RETURNS INT
LANGUAGE PLPGSQL
STABLE
SET search_path = public
AS $$
DECLARE
  v_tipo   TEXT := p_regla->>'tipo';
  v_evento TEXT := p_regla->>'evento';
  v_objeto TEXT := p_regla->>'objeto';
  v_n      INT  := 0;
  v_dia    DATE;
BEGIN
  IF v_tipo = 'primera_vez' THEN
    RETURN (EXISTS (SELECT 1 FROM public.eventos
                    WHERE user_id = p_user AND tipo = v_evento
                      AND (v_objeto IS NULL OR objeto = v_objeto)))::INT;

  ELSIF v_tipo = 'contador' THEN
    RETURN (SELECT COUNT(*) FROM public.eventos
            WHERE user_id = p_user AND tipo = v_evento
              AND (v_objeto IS NULL OR objeto = v_objeto));

  ELSIF v_tipo = 'distintos' THEN
    RETURN (SELECT COUNT(DISTINCT objeto) FROM public.eventos
            WHERE user_id = p_user AND tipo = v_evento
              AND (v_objeto IS NULL OR objeto = v_objeto));

  ELSIF v_tipo = 'racha' THEN
    -- días seguidos con el evento, contando hacia atrás desde hoy (máximo 400)
    v_dia := public._hoy_co();
    WHILE v_n < 400 AND EXISTS (SELECT 1 FROM public.eventos
                                WHERE user_id = p_user AND tipo = v_evento AND dia = v_dia) LOOP
      v_n   := v_n + 1;
      v_dia := v_dia - 1;
    END LOOP;
    RETURN v_n;

  ELSIF v_tipo = 'compuesto' THEN
    RETURN (SELECT COUNT(*) FROM public.logros_usuario
            WHERE user_id = p_user AND completado IS NOT NULL
              AND logro IN (SELECT jsonb_array_elements_text(p_regla->'logros')));

  ELSE  -- manual: el progreso lo pone admin_otorgar_logro
    RETURN COALESCE((SELECT progreso FROM public.logros_usuario
                     WHERE user_id = p_user AND logro = p_codigo), 0);
  END IF;
END;
$$;

-- Recalcula un logro para un usuario y paga los niveles alcanzados que aún no se habían pagado.
-- Devuelve los niveles recién desbloqueados: [{codigo, nombre, nivel, nivel_nombre, puntos, icono}].
CREATE OR REPLACE FUNCTION public._evaluar_logro(p_user UUID, p_codigo TEXT)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  l           public.logros%ROWTYPE;
  v_prog      INT;
  v_total     INT;
  v_alcanzado INT := 0;
  v_item      JSONB;
  v_nuevos    JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO l FROM public.logros WHERE codigo = p_codigo;
  IF NOT FOUND THEN
    RETURN v_nuevos;
  END IF;

  v_prog  := public._progreso_logro(p_user, l.regla, l.codigo);
  v_total := jsonb_array_length(l.niveles);

  FOR i IN 0 .. v_total - 1 LOOP
    v_item := l.niveles->i;
    EXIT WHEN v_prog < public._umbral_nivel(l.regla, v_item);
    v_alcanzado := i + 1;

    INSERT INTO public.puntos_movimientos (user_id, puntos, motivo, logro, nivel, clave)
    VALUES (
      p_user,
      COALESCE((v_item->>'puntos')::INT, 0),
      left(l.nombre || COALESCE(' · ' || (v_item->>'nombre'), ''), 200),
      l.codigo,
      i + 1,
      format('logro:%s:%s:%s', l.codigo, i + 1, p_user)
    )
    ON CONFLICT (clave) DO NOTHING;

    IF FOUND THEN
      v_nuevos := v_nuevos || jsonb_build_object(
        'codigo',       l.codigo,
        'nombre',       l.nombre,
        'nivel',        i + 1,
        'nivel_nombre', v_item->>'nombre',
        'puntos',       COALESCE((v_item->>'puntos')::INT, 0),
        'icono',        l.icono
      );
    END IF;
  END LOOP;

  INSERT INTO public.logros_usuario (user_id, logro, progreso, nivel, completado, actualizado)
  VALUES (p_user, l.codigo, v_prog, v_alcanzado,
          CASE WHEN v_alcanzado = v_total THEN NOW() END, NOW())
  ON CONFLICT (user_id, logro) DO UPDATE SET
    progreso    = EXCLUDED.progreso,
    nivel       = GREATEST(public.logros_usuario.nivel, EXCLUDED.nivel),
    completado  = COALESCE(public.logros_usuario.completado, EXCLUDED.completado),
    actualizado = NOW();

  RETURN v_nuevos;
END;
$$;

-- Reevalúa los logros compuestos del usuario (hasta 3 pasadas, por si un compuesto depende de otro).
CREATE OR REPLACE FUNCTION public._evaluar_compuestos(p_user UUID)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aud    TEXT;
  v_nuevos JSONB := '[]'::jsonb;
  v_pasada JSONB;
  c        TEXT;
BEGIN
  SELECT audiencia::TEXT INTO v_aud FROM public.profiles WHERE id = p_user;
  v_aud := COALESCE(v_aud, 'ciudadano');

  FOR p IN 1 .. 3 LOOP
    v_pasada := '[]'::jsonb;
    FOR c IN
      SELECT codigo FROM public.logros
      WHERE activo AND regla->>'tipo' = 'compuesto'
        AND audiencia IN ('todos', v_aud)
        AND (desde IS NULL OR desde <= NOW()) AND (hasta IS NULL OR hasta > NOW())
      ORDER BY orden
    LOOP
      v_pasada := v_pasada || public._evaluar_logro(p_user, c);
    END LOOP;
    v_nuevos := v_nuevos || v_pasada;
    EXIT WHEN jsonb_array_length(v_pasada) = 0;
  END LOOP;

  RETURN v_nuevos;
END;
$$;

-- Evalúa los logros vigentes de la audiencia del usuario que escuchan este tipo de evento.
CREATE OR REPLACE FUNCTION public._evaluar_logros(p_user UUID, p_tipo TEXT)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aud    TEXT;
  v_nuevos JSONB := '[]'::jsonb;
  c        TEXT;
BEGIN
  SELECT audiencia::TEXT INTO v_aud FROM public.profiles WHERE id = p_user;
  v_aud := COALESCE(v_aud, 'ciudadano');

  FOR c IN
    SELECT codigo FROM public.logros
    WHERE activo
      AND regla->>'evento' = p_tipo
      AND regla->>'tipo' IN ('primera_vez', 'contador', 'distintos', 'racha')
      AND audiencia IN ('todos', v_aud)
      AND (desde IS NULL OR desde <= NOW()) AND (hasta IS NULL OR hasta > NOW())
    ORDER BY orden
  LOOP
    v_nuevos := v_nuevos || public._evaluar_logro(p_user, c);
  END LOOP;

  IF jsonb_array_length(v_nuevos) > 0 THEN
    v_nuevos := v_nuevos || public._evaluar_compuestos(p_user);
  END IF;

  RETURN v_nuevos;
END;
$$;

-- Registra un evento (si no existía hoy) y evalúa los logros. Solo la usan la base y registrar_evento().
CREATE OR REPLACE FUNCTION public._registrar_evento_interno(
  p_user   UUID,
  p_tipo   TEXT,
  p_objeto TEXT  DEFAULT '',
  p_meta   JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  INSERT INTO public.eventos (user_id, tipo, objeto, meta)
  VALUES (p_user, p_tipo, COALESCE(p_objeto, ''), COALESCE(p_meta, '{}'::jsonb))
  ON CONFLICT (user_id, tipo, objeto, dia) DO NOTHING;

  IF NOT FOUND THEN
    RETURN '[]'::jsonb;   -- ya estaba registrado hoy: nada cambia
  END IF;

  RETURN public._evaluar_logros(p_user, p_tipo);
END;
$$;


-- ── registrar_evento(tipo, objeto) — usuarios con sesión ─────
-- Para los eventos que solo conoce el navegador (abrir la app, ver una secretaría).
-- Devuelve los logros desbloqueados para mostrar el aviso: [] si no hubo ninguno.
CREATE OR REPLACE FUNCTION public.registrar_evento(p_tipo TEXT, p_objeto TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  t     public.tipos_evento%ROWTYPE;
  v_obj TEXT := left(COALESCE(trim(p_objeto), ''), 120);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO t FROM public.tipos_evento WHERE tipo = p_tipo;
  IF NOT FOUND OR t.origen <> 'cliente' THEN
    RAISE EXCEPTION 'evento_no_permitido' USING ERRCODE = '22023';
  END IF;

  IF t.objeto_tipo IS NULL THEN
    v_obj := '';
  ELSIF NOT EXISTS (SELECT 1 FROM public.referencias WHERE tipo = t.objeto_tipo AND codigo = v_obj) THEN
    RAISE EXCEPTION 'objeto_desconocido' USING ERRCODE = '22023';
  END IF;

  IF t.tope_diario IS NOT NULL
     AND (SELECT COUNT(*) FROM public.eventos
          WHERE user_id = v_uid AND tipo = p_tipo AND dia = public._hoy_co()) >= t.tope_diario THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN public._registrar_evento_interno(v_uid, p_tipo, v_obj, '{}'::jsonb);
END;
$$;


-- ── mi_puntaje() — usuarios con sesión ───────────────────────
-- { puntos, nivel: {orden, nombre, desde_puntos, icono}, siguiente: {...} | null }
-- Corre con los permisos de quien llama: RLS le deja ver solo sus movimientos.
CREATE OR REPLACE FUNCTION public.mi_puntaje()
RETURNS JSON
LANGUAGE SQL
STABLE
SET search_path = public
AS $$
  SELECT json_build_object(
    'puntos',    p.total,
    'nivel',     (SELECT row_to_json(n) FROM public.niveles_jugador n
                  WHERE n.desde_puntos <= p.total ORDER BY n.desde_puntos DESC LIMIT 1),
    'siguiente', (SELECT row_to_json(n) FROM public.niveles_jugador n
                  WHERE n.desde_puntos > p.total ORDER BY n.desde_puntos LIMIT 1)
  )
  FROM (SELECT COALESCE(SUM(puntos), 0)::INT AS total
        FROM public.puntos_movimientos WHERE user_id = auth.uid()) p;
$$;


-- ── Funciones de admin ───────────────────────────────────────

-- Puntos manuales, positivos o negativos (corrección). Queda en audit_logs.
CREATE OR REPLACE FUNCTION public.admin_otorgar_puntos(p_user UUID, p_puntos INT, p_motivo TEXT)
RETURNS BIGINT
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id BIGINT;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;
  IF p_puntos IS NULL OR p_puntos = 0 THEN
    RAISE EXCEPTION 'puntos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF char_length(COALESCE(trim(p_motivo), '')) < 3 THEN
    RAISE EXCEPTION 'motivo_requerido' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.puntos_movimientos (user_id, puntos, motivo, clave, otorgado_por)
  VALUES (p_user, p_puntos, left(trim(p_motivo), 200), 'manual:' || gen_random_uuid(), auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'juego.puntos_manual', 'profile', p_user::TEXT,
          jsonb_build_object('puntos', p_puntos, 'motivo', p_motivo, 'movimiento', v_id));

  RETURN v_id;
END;
$$;

-- Otorga un logro de regla «manual» hasta el nivel indicado (asistió a la reunión, reportó un dato…).
CREATE OR REPLACE FUNCTION public.admin_otorgar_logro(p_user UUID, p_codigo TEXT, p_nivel INT DEFAULT 1)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  l        public.logros%ROWTYPE;
  v_total  INT;
  v_nuevos JSONB;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO l FROM public.logros WHERE codigo = p_codigo;
  IF NOT FOUND OR l.regla->>'tipo' <> 'manual' THEN
    RAISE EXCEPTION 'logro_no_manual' USING ERRCODE = '22023';
  END IF;

  v_total := jsonb_array_length(l.niveles);
  IF p_nivel IS NULL OR p_nivel < 1 OR p_nivel > v_total THEN
    RAISE EXCEPTION 'nivel_invalido' USING ERRCODE = '22023';
  END IF;

  -- el progreso de un logro manual es el nivel otorgado; _evaluar_logro paga lo que falte
  INSERT INTO public.logros_usuario (user_id, logro, progreso)
  VALUES (p_user, p_codigo, 0)
  ON CONFLICT (user_id, logro) DO NOTHING;

  UPDATE public.logros_usuario
  SET progreso = GREATEST(progreso, public._umbral_nivel(l.regla, l.niveles->(p_nivel - 1)))
  WHERE user_id = p_user AND logro = p_codigo;

  v_nuevos := public._evaluar_logro(p_user, p_codigo);
  v_nuevos := v_nuevos || public._evaluar_compuestos(p_user);

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'juego.logro_manual', 'profile', p_user::TEXT,
          jsonb_build_object('logro', p_codigo, 'nivel', p_nivel));

  RETURN v_nuevos;
END;
$$;

-- Tras cambiar el catálogo (un logro nuevo, un umbral más bajo), paga a quienes ya lo cumplían.
-- Devuelve cuántos niveles se pagaron.
CREATE OR REPLACE FUNCTION public.admin_reevaluar_logro(p_codigo TEXT)
RETURNS INT
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  l       public.logros%ROWTYPE;
  u       UUID;
  v_pagos INT := 0;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO l FROM public.logros WHERE codigo = p_codigo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'logro_desconocido' USING ERRCODE = '22023';
  END IF;

  FOR u IN
    SELECT DISTINCT user_id FROM public.eventos WHERE tipo = l.regla->>'evento'
    UNION
    SELECT DISTINCT user_id FROM public.logros_usuario
  LOOP
    v_pagos := v_pagos + jsonb_array_length(public._evaluar_logro(u, p_codigo));
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'juego.reevaluar', 'logro', p_codigo, jsonb_build_object('pagos', v_pagos));

  RETURN v_pagos;
END;
$$;

-- Clasificación para el admin (el ranking público llega en otra fase).
CREATE OR REPLACE FUNCTION public.admin_ranking(
  p_audiencia TEXT DEFAULT NULL,
  p_dane      TEXT DEFAULT NULL,
  p_limite    INT  DEFAULT 50
)
RETURNS TABLE (user_id UUID, nombre TEXT, audiencia TEXT, dane TEXT, dependencia TEXT, puntos BIGINT)
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT p.id, p.full_name, p.audiencia::TEXT, p.dane, p.dependencia, SUM(m.puntos)::BIGINT
    FROM public.puntos_movimientos m
    JOIN public.profiles p ON p.id = m.user_id
    WHERE (p_audiencia IS NULL OR p.audiencia::TEXT = p_audiencia)
      AND (p_dane IS NULL OR p.dane = p_dane)
    GROUP BY p.id
    ORDER BY SUM(m.puntos) DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limite, 50), 1), 500);
END;
$$;


-- ── Eventos que emite el perfil ──────────────────────────────
-- registro_completo, avatar_personalizado, perfil_bloque/descripcion y perfil_bloque/contacto.
CREATE OR REPLACE FUNCTION public.juego_eventos_perfil()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nuevo BOOLEAN := TG_OP = 'INSERT';
BEGIN
  IF NEW.registro_completo AND (v_nuevo OR NOT OLD.registro_completo) THEN
    PERFORM public._registrar_evento_interno(NEW.id, 'registro_completo');
  END IF;

  IF COALESCE(trim(NEW.avatar_url), '') <> ''
     AND (v_nuevo OR NEW.avatar_url IS DISTINCT FROM OLD.avatar_url) THEN
    PERFORM public._registrar_evento_interno(NEW.id, 'avatar_personalizado');
  END IF;

  IF char_length(trim(COALESCE(NEW.descripcion, ''))) >= 40 AND cardinality(NEW.etiquetas) >= 1
     AND (v_nuevo OR NEW.descripcion IS DISTINCT FROM OLD.descripcion
                  OR NEW.etiquetas  IS DISTINCT FROM OLD.etiquetas) THEN
    PERFORM public._registrar_evento_interno(NEW.id, 'perfil_bloque', 'descripcion');
  END IF;

  IF regexp_replace(COALESCE(NEW.phone, ''), '[^0-9]', '', 'g') ~ '^[0-9]{7,15}$'
     AND (v_nuevo OR NEW.phone IS DISTINCT FROM OLD.phone) THEN
    PERFORM public._registrar_evento_interno(NEW.id, 'perfil_bloque', 'contacto');
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS juego_eventos_perfil ON public.profiles;
CREATE TRIGGER juego_eventos_perfil
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.juego_eventos_perfil();


-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.referencias        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tipos_evento       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logros             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.niveles_jugador    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logros_usuario     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.puntos_movimientos ENABLE ROW LEVEL SECURITY;

-- Catálogos públicos de solo lectura
DROP POLICY IF EXISTS "referencias_select" ON public.referencias;
CREATE POLICY "referencias_select" ON public.referencias FOR SELECT
  TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS "tipos_evento_select" ON public.tipos_evento;
CREATE POLICY "tipos_evento_select" ON public.tipos_evento FOR SELECT
  TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS "niveles_jugador_select" ON public.niveles_jugador;
CREATE POLICY "niveles_jugador_select" ON public.niveles_jugador FOR SELECT
  TO anon, authenticated USING (TRUE);

-- Logros: los activos y no secretos para todos; un secreto, para quien ya lo tiene; todos, para el admin.
DROP POLICY IF EXISTS "logros_select" ON public.logros;
CREATE POLICY "logros_select" ON public.logros FOR SELECT
  TO anon, authenticated
  USING (
    (activo AND NOT secreto)
    OR EXISTS (SELECT 1 FROM public.logros_usuario lu
               WHERE lu.logro = codigo AND lu.user_id = (SELECT auth.uid()) AND lu.nivel > 0)
    OR (SELECT public.get_my_role()) = 'admin'
  );

DROP POLICY IF EXISTS "logros_admin_insert" ON public.logros;
CREATE POLICY "logros_admin_insert" ON public.logros FOR INSERT
  TO authenticated WITH CHECK ((SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "logros_admin_update" ON public.logros;
CREATE POLICY "logros_admin_update" ON public.logros FOR UPDATE
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin')
  WITH CHECK ((SELECT public.get_my_role()) = 'admin');

-- Datos de cada jugador: el dueño y el admin leen; nadie escribe desde el cliente.
DROP POLICY IF EXISTS "eventos_admin_select" ON public.eventos;
CREATE POLICY "eventos_admin_select" ON public.eventos FOR SELECT
  TO authenticated USING ((SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "logros_usuario_select" ON public.logros_usuario;
CREATE POLICY "logros_usuario_select" ON public.logros_usuario FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "puntos_select" ON public.puntos_movimientos;
CREATE POLICY "puntos_select" ON public.puntos_movimientos FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.get_my_role()) = 'admin');


-- ── Permisos (los proyectos nuevos de Supabase no los dan solos; ver 008) ──
GRANT SELECT ON public.referencias, public.tipos_evento, public.logros, public.niveles_jugador
  TO anon, authenticated;
GRANT INSERT, UPDATE ON public.logros TO authenticated;   -- RLS: solo admin
GRANT SELECT ON public.eventos, public.logros_usuario, public.puntos_movimientos TO authenticated;

-- Funciones internas y de trigger: nadie las llama por la API.
REVOKE EXECUTE ON FUNCTION public._umbral_nivel(JSONB, JSONB)                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._progreso_logro(UUID, JSONB, TEXT)             FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._evaluar_logro(UUID, TEXT)                     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._evaluar_compuestos(UUID)                      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._evaluar_logros(UUID, TEXT)                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._registrar_evento_interno(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.juego_eventos_perfil()                         FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.proteger_perfil_juego()                        FROM PUBLIC, anon, authenticated;

-- Públicas para usuarios con sesión
REVOKE EXECUTE ON FUNCTION public.registrar_evento(TEXT, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.registrar_evento(TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.mi_puntaje()                 FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.mi_puntaje()                 TO authenticated;

-- Solo admin (comprueban el rol por dentro)
REVOKE EXECUTE ON FUNCTION public.admin_otorgar_puntos(UUID, INT, TEXT)    FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_otorgar_logro(UUID, TEXT, INT)     FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_reevaluar_logro(TEXT)              FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_ranking(TEXT, TEXT, INT)           FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_otorgar_puntos(UUID, INT, TEXT)    TO authenticated;
GRANT  EXECUTE ON FUNCTION public.admin_otorgar_logro(UUID, TEXT, INT)     TO authenticated;
GRANT  EXECUTE ON FUNCTION public.admin_reevaluar_logro(TEXT)              TO authenticated;
GRANT  EXECUTE ON FUNCTION public.admin_ranking(TEXT, TEXT, INT)           TO authenticated;
