-- ============================================================
-- 018_foros.sql
-- «Interactuemos»: foros abiertos de RECUAPP. Arrancan con tres foros creados por el equipo, cada uno
-- con una conversación inicial que invita a opinar. Cualquiera lee; para escribir hace falta cuenta.
--
--   foros            los espacios (los crea el equipo; el cliente solo lee)
--   foro_hilos       conversaciones dentro de un foro
--   foro_respuestas  respuestas a una conversación (planas, sin anidar)
--   foro_apoyos      «a mí también me importa»: uno por persona y conversación
--
-- Nadie escribe directo en las tablas: todo pasa por funciones con límites para frenar abusos
-- (crear_hilo, responder_hilo, apoyar_hilo) y una de moderación solo para admins (moderar_foro).
-- El nombre del autor se copia al publicar (autor_nombre), así no hace falta abrir profiles al público.
-- La moderación automática (semáforo con reglas e IA) llega en una migración posterior.
-- ============================================================

-- ── foros ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.foros (
  id           TEXT        PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  nombre       TEXT        NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  descripcion  TEXT        NOT NULL CHECK (char_length(descripcion) BETWEEN 10 AND 400),
  color        TEXT        NOT NULL DEFAULT '#4FA22E' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  orden        SMALLINT    NOT NULL DEFAULT 0,
  activo       BOOLEAN     NOT NULL DEFAULT TRUE,
  creado       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── foro_hilos ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.foro_hilos (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  foro              TEXT        NOT NULL REFERENCES public.foros(id) ON DELETE CASCADE,
  autor             UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  autor_nombre      TEXT        NOT NULL CHECK (char_length(autor_nombre) BETWEEN 1 AND 120),
  es_equipo         BOOLEAN     NOT NULL DEFAULT FALSE,
  titulo            TEXT        NOT NULL CHECK (char_length(titulo) BETWEEN 5 AND 140),
  cuerpo            TEXT        NOT NULL CHECK (char_length(cuerpo) BETWEEN 10 AND 5000),
  fijado            BOOLEAN     NOT NULL DEFAULT FALSE,
  estado            TEXT        NOT NULL DEFAULT 'visible' CHECK (estado IN ('visible', 'oculto')),
  respuestas        INTEGER     NOT NULL DEFAULT 0,
  apoyos            INTEGER     NOT NULL DEFAULT 0,
  ultima_actividad  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  creado            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS foro_hilos_foro_idx  ON public.foro_hilos (foro, fijado DESC, ultima_actividad DESC);
CREATE INDEX IF NOT EXISTS foro_hilos_autor_idx ON public.foro_hilos (autor, creado DESC);

-- ── foro_respuestas ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.foro_respuestas (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  hilo          UUID        NOT NULL REFERENCES public.foro_hilos(id) ON DELETE CASCADE,
  autor         UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  autor_nombre  TEXT        NOT NULL CHECK (char_length(autor_nombre) BETWEEN 1 AND 120),
  es_equipo     BOOLEAN     NOT NULL DEFAULT FALSE,
  cuerpo        TEXT        NOT NULL CHECK (char_length(cuerpo) BETWEEN 2 AND 3000),
  estado        TEXT        NOT NULL DEFAULT 'visible' CHECK (estado IN ('visible', 'oculto')),
  creado        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS foro_respuestas_hilo_idx  ON public.foro_respuestas (hilo, creado);
CREATE INDEX IF NOT EXISTS foro_respuestas_autor_idx ON public.foro_respuestas (autor, creado DESC);

-- ── foro_apoyos ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.foro_apoyos (
  hilo     UUID        NOT NULL REFERENCES public.foro_hilos(id) ON DELETE CASCADE,
  usuario  UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  creado   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (hilo, usuario)
);

CREATE INDEX IF NOT EXISTS foro_apoyos_usuario_idx ON public.foro_apoyos (usuario);

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.foros           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foro_hilos      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foro_respuestas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foro_apoyos     ENABLE ROW LEVEL SECURITY;

-- Lectura pública de lo activo y visible; el admin ve también lo oculto (para moderar).
DROP POLICY IF EXISTS "foros_select" ON public.foros;
CREATE POLICY "foros_select" ON public.foros FOR SELECT TO anon, authenticated
  USING (activo OR (SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "foro_hilos_select" ON public.foro_hilos;
CREATE POLICY "foro_hilos_select" ON public.foro_hilos FOR SELECT TO anon, authenticated
  USING (estado = 'visible' OR (SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "foro_respuestas_select" ON public.foro_respuestas;
CREATE POLICY "foro_respuestas_select" ON public.foro_respuestas FOR SELECT TO anon, authenticated
  USING (estado = 'visible' OR (SELECT public.get_my_role()) = 'admin');

-- Cada quien ve solo sus propios apoyos (para pintar el botón «apoyado»); los totales están en foro_hilos.
DROP POLICY IF EXISTS "foro_apoyos_select_propios" ON public.foro_apoyos;
CREATE POLICY "foro_apoyos_select_propios" ON public.foro_apoyos FOR SELECT TO authenticated
  USING (usuario = (SELECT auth.uid()));

-- Los proyectos nuevos de Supabase no dan permisos de tabla por defecto (ver 008).
-- autor (el uuid) no se expone a anon: el público solo necesita autor_nombre.
GRANT SELECT ON public.foros TO anon, authenticated;
GRANT SELECT (id, foro, autor_nombre, es_equipo, titulo, cuerpo, fijado, estado, respuestas, apoyos, ultima_actividad, creado)
  ON public.foro_hilos TO anon;
GRANT SELECT ON public.foro_hilos TO authenticated;
GRANT SELECT (id, hilo, autor_nombre, es_equipo, cuerpo, estado, creado)
  ON public.foro_respuestas TO anon;
GRANT SELECT ON public.foro_respuestas TO authenticated;
GRANT SELECT ON public.foro_apoyos TO authenticated;

-- ── _foro_autor() — interna ──────────────────────────────────
-- Nombre público de quien escribe: el nombre de su perfil o «Participante». Falla si no hay sesión.
CREATE OR REPLACE FUNCTION public._foro_autor()
RETURNS TEXT
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  SELECT NULLIF(trim(full_name), '') INTO n FROM public.profiles WHERE id = auth.uid();
  RETURN left(COALESCE(n, 'Participante'), 120);
END;
$$;

REVOKE EXECUTE ON FUNCTION public._foro_autor() FROM PUBLIC, anon, authenticated;

-- ── crear_hilo(foro, titulo, cuerpo) ─────────────────────────
-- Límites: 3 conversaciones por persona cada hora y 300 en total por día.
CREATE OR REPLACE FUNCTION public.crear_hilo(p_foro TEXT, p_titulo TEXT, p_cuerpo TEXT)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nombre TEXT := public._foro_autor();
  nuevo  UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.foros WHERE id = p_foro AND activo) THEN
    RAISE EXCEPTION 'foro_inexistente' USING ERRCODE = '22023';
  END IF;

  IF (SELECT COUNT(*) FROM public.foro_hilos WHERE creado > NOW() - INTERVAL '1 day') >= 300 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  IF (SELECT COUNT(*) FROM public.foro_hilos
      WHERE autor = auth.uid() AND creado > NOW() - INTERVAL '1 hour') >= 3 THEN
    RAISE EXCEPTION 'limite_hora' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.foro_hilos (foro, autor, autor_nombre, titulo, cuerpo)
  VALUES (p_foro, auth.uid(), nombre, trim(p_titulo), trim(p_cuerpo))
  RETURNING id INTO nuevo;

  RETURN nuevo;
END;
$$;

-- ── responder_hilo(hilo, cuerpo) ─────────────────────────────
-- Límites: 20 respuestas por persona cada hora y 2000 en total por día.
CREATE OR REPLACE FUNCTION public.responder_hilo(p_hilo UUID, p_cuerpo TEXT)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nombre TEXT := public._foro_autor();
  nuevo  UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.foro_hilos h JOIN public.foros f ON f.id = h.foro
    WHERE h.id = p_hilo AND h.estado = 'visible' AND f.activo
  ) THEN
    RAISE EXCEPTION 'hilo_inexistente' USING ERRCODE = '22023';
  END IF;

  IF (SELECT COUNT(*) FROM public.foro_respuestas WHERE creado > NOW() - INTERVAL '1 day') >= 2000 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  IF (SELECT COUNT(*) FROM public.foro_respuestas
      WHERE autor = auth.uid() AND creado > NOW() - INTERVAL '1 hour') >= 20 THEN
    RAISE EXCEPTION 'limite_hora' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.foro_respuestas (hilo, autor, autor_nombre, cuerpo)
  VALUES (p_hilo, auth.uid(), nombre, trim(p_cuerpo))
  RETURNING id INTO nuevo;

  UPDATE public.foro_hilos
     SET respuestas = respuestas + 1, ultima_actividad = NOW()
   WHERE id = p_hilo;

  RETURN nuevo;
END;
$$;

-- ── apoyar_hilo(hilo) ────────────────────────────────────────
-- Pone o quita el apoyo de quien llama. Devuelve el total actualizado y si quedó apoyado.
CREATE OR REPLACE FUNCTION public.apoyar_hilo(p_hilo UUID)
RETURNS TABLE (apoyos INTEGER, apoyado BOOLEAN)
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  yo UUID := auth.uid();
BEGIN
  IF yo IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.foro_hilos WHERE id = p_hilo AND estado = 'visible') THEN
    RAISE EXCEPTION 'hilo_inexistente' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.foro_apoyos a WHERE a.hilo = p_hilo AND a.usuario = yo) THEN
    DELETE FROM public.foro_apoyos a WHERE a.hilo = p_hilo AND a.usuario = yo;
    UPDATE public.foro_hilos h SET apoyos = GREATEST(h.apoyos - 1, 0) WHERE h.id = p_hilo;
    apoyado := FALSE;
  ELSE
    INSERT INTO public.foro_apoyos (hilo, usuario) VALUES (p_hilo, yo);
    UPDATE public.foro_hilos h SET apoyos = h.apoyos + 1 WHERE h.id = p_hilo;
    apoyado := TRUE;
  END IF;

  SELECT h.apoyos INTO apoyos FROM public.foro_hilos h WHERE h.id = p_hilo;
  RETURN NEXT;
END;
$$;

-- ── moderar_foro(tipo, id, estado) — solo admin ──────────────
-- Oculta o vuelve a mostrar una conversación o una respuesta (nunca borra) y lo deja en audit_logs.
CREATE OR REPLACE FUNCTION public.moderar_foro(p_tipo TEXT, p_id UUID, p_estado TEXT)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hilo_de UUID;
BEGIN
  IF COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'solo_admin' USING ERRCODE = '42501';
  END IF;
  IF p_estado NOT IN ('visible', 'oculto') THEN
    RAISE EXCEPTION 'estado_invalido' USING ERRCODE = '22023';
  END IF;

  IF p_tipo = 'hilo' THEN
    UPDATE public.foro_hilos SET estado = p_estado WHERE id = p_id;
  ELSIF p_tipo = 'respuesta' THEN
    UPDATE public.foro_respuestas SET estado = p_estado WHERE id = p_id RETURNING hilo INTO hilo_de;
    -- el contador del hilo cuenta solo respuestas visibles
    UPDATE public.foro_hilos h
       SET respuestas = (SELECT COUNT(*) FROM public.foro_respuestas r WHERE r.hilo = h.id AND r.estado = 'visible')
     WHERE h.id = hilo_de;
  ELSE
    RAISE EXCEPTION 'tipo_invalido' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'foro.moderar', 'foro_' || p_tipo, p_id::text, jsonb_build_object('estado', p_estado));
END;
$$;

-- Escribir exige sesión: fuera de anon y de PUBLIC.
REVOKE EXECUTE ON FUNCTION public.crear_hilo(TEXT, TEXT, TEXT)       FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.responder_hilo(UUID, TEXT)          FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.apoyar_hilo(UUID)                   FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.moderar_foro(TEXT, UUID, TEXT)      FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.crear_hilo(TEXT, TEXT, TEXT)       TO authenticated;
GRANT  EXECUTE ON FUNCTION public.responder_hilo(UUID, TEXT)          TO authenticated;
GRANT  EXECUTE ON FUNCTION public.apoyar_hilo(UUID)                   TO authenticated;
GRANT  EXECUTE ON FUNCTION public.moderar_foro(TEXT, UUID, TEXT)      TO authenticated;

-- ── Los tres foros iniciales y su conversación de arranque ───
-- Textos editables: basta cambiar aquí y volver a correr este bloque (no duplica: usa ON CONFLICT / NOT EXISTS).
INSERT INTO public.foros (id, nombre, descripcion, color, orden) VALUES
  ('colaboremos',
   'Colaboremos',
   'Hablemos del plan de desarrollo: qué debería avanzar primero, qué falta y cómo podemos ayudar a que se cumpla.',
   '#4FA22E', 1),
  ('mi-barrio-mi-vereda',
   'Mi barrio, mi vereda',
   'Lo que vives cada día donde vives: necesidades, ideas y buenas noticias de tu barrio o de tu vereda.',
   '#D99A14', 2),
  ('interaccion-social',
   'Interacción social',
   'Lugares, tradiciones, personas e historias de Girardota que vale la pena conocer y compartir.',
   '#2E86C1', 3)
ON CONFLICT (id) DO UPDATE
  SET nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion, color = EXCLUDED.color, orden = EXCLUDED.orden;

INSERT INTO public.foro_hilos (foro, autor_nombre, es_equipo, fijado, titulo, cuerpo)
SELECT v.foro, 'Equipo RECUAPP', TRUE, TRUE, v.titulo, v.cuerpo
FROM (VALUES
  ('colaboremos',
   'Si pudieras escoger un proyecto del plan para que avance primero, ¿cuál sería?',
   E'El plan de desarrollo tiene cientos de metas, y no todas pueden avanzar al mismo ritmo.\n\nCuéntanos cuál escogerías tú y por qué: puede ser una vía, un programa para jóvenes, algo de salud, de ambiente o de cultura. Si lo encontraste en «El plan en claro», cuéntanos cómo se llama.\n\nLas respuestas con más apoyos las llevaremos a la alcaldía.'),
  ('mi-barrio-mi-vereda',
   '¿Qué necesita tu barrio o tu vereda que nadie ha nombrado todavía?',
   E'A veces lo más urgente no sale en ningún documento: un andén que se inunda, una cancha sin luz, un paradero que hace falta, un vecino que organiza a todos.\n\nEscribe el nombre de tu barrio o vereda y cuéntanos qué hace falta, o qué está funcionando bien y merece seguir.'),
  ('interaccion-social',
   '¿Qué lugar, tradición o persona de Girardota debería conocer todo el mundo?',
   E'Girardota es mucho más que su parque y su catedral. Hay caminos, fondas, murales, fiestas, recetas y personas que hacen el municipio.\n\nComparte uno que te guste y cuéntanos su historia. Con lo que salga aquí queremos armar rutas para recorrer el municipio.')
) AS v(foro, titulo, cuerpo)
WHERE NOT EXISTS (
  SELECT 1 FROM public.foro_hilos h WHERE h.foro = v.foro AND h.es_equipo AND h.titulo = v.titulo
);
