-- ============================================================
-- 025_encuentros_ciudadanos.sql
-- «Interactuemos · Espacios públicos», fase E1 (docs/espacios-publicos/fase-1.md), paso 2 de 2.
-- La ciudadanía organiza encuentros gratuitos en los espacios públicos del catálogo (024). Nada se
-- publica sin revisión: el encuentro nace «en revisión» y quien revisa lo aprueba, pide cambios o lo
-- rechaza. Hoy revisa el admin; para delegar en las secretarías basta cambiar _puede_revisar_encuentro
-- y _avisar_revisores.
--
-- Se amplía la tabla actividades (022) para tener una sola agenda:
--   organiza = 'secretaria' (lo de 022, intacto) | 'ciudadania' (lo de aquí)
--
--   encuentro_inscritos    «Voy» con cupos y lista de espera
--   actividad_reportes     reportes de la comunidad (3 → se oculta)
--
--   crear_encuentro(datos)                       nace en revisión (o una serie semanal de hasta 6 fechas)
--   editar_encuentro(id, datos)                  fecha, lugar o cupos → vuelve a revisión
--   revisar_encuentro(id, decision, nota, serie) aprobar | cambios | rechazar
--   cancelar_encuentro(id, motivo)
--   voy_encuentro(id)                            pone o quita el «Voy»
--   reportar_encuentro(id, motivo, detalle)
--   choques_encuentro(id)                        lo que ya hay en ese espacio a esa hora
--   bandeja_encuentros()                         pendientes con choques e historial (para /admin/encuentros)
--   vencer_encuentros()                          los no revisados cuya fecha pasó → vencida
-- Requiere 022, 023 y 024.
-- ============================================================

-- ── Columnas nuevas en actividades ───────────────────────────
ALTER TABLE public.actividades
  ADD COLUMN IF NOT EXISTS organiza            TEXT NOT NULL DEFAULT 'secretaria',
  ADD COLUMN IF NOT EXISTS espacio             TEXT REFERENCES public.espacios_publicos(id) ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS serie               UUID,
  ADD COLUMN IF NOT EXISTS revision_nota       TEXT CHECK (revision_nota IS NULL OR char_length(revision_nota) <= 1000),
  ADD COLUMN IF NOT EXISTS revisado_por        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revisado            TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS acepto_normas       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS inscritos           INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS en_espera           INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS motivo_cancelacion  TEXT CHECK (motivo_cancelacion IS NULL OR char_length(motivo_cancelacion) <= 300);

ALTER TABLE public.actividades DROP CONSTRAINT IF EXISTS actividades_organiza_check;
ALTER TABLE public.actividades ADD CONSTRAINT actividades_organiza_check
  CHECK (organiza IN ('secretaria', 'ciudadania'));

-- estados nuevos para la revisión
ALTER TABLE public.actividades DROP CONSTRAINT IF EXISTS actividades_estado_check;
ALTER TABLE public.actividades ADD CONSTRAINT actividades_estado_check
  CHECK (estado IN ('publicada', 'cancelada', 'oculta', 'en_revision', 'cambios', 'rechazada', 'vencida'));

-- reglas de los encuentros ciudadanos: presencial, en un espacio del catálogo, gratis, sin formularios
-- externos ni enlaces, con cupos. (Las de fecha —72 h a 90 días— las validan las funciones, porque
-- un CHECK con NOW() rompería las filas viejas.)
ALTER TABLE public.actividades DROP CONSTRAINT IF EXISTS actividades_ciudadania_check;
ALTER TABLE public.actividades ADD CONSTRAINT actividades_ciudadania_check
  CHECK (organiza <> 'ciudadania' OR (
    modalidad = 'presencial' AND espacio IS NOT NULL AND costo IS NULL AND inscripcion_url IS NULL
    AND enlace_virtual IS NULL AND cupos BETWEEN 2 AND 100000 AND dependencia = 'ciudadania'
    AND acepto_normas IS NOT NULL));

CREATE INDEX IF NOT EXISTS actividades_espacio_idx ON public.actividades (espacio, inicio) WHERE espacio IS NOT NULL;
CREATE INDEX IF NOT EXISTS actividades_organiza_idx ON public.actividades (organiza, estado, inicio);
CREATE INDEX IF NOT EXISTS actividades_serie_idx ON public.actividades (serie) WHERE serie IS NOT NULL;

-- columnas visibles sin sesión (el uuid del autor y la nota de revisión siguen ocultos)
GRANT SELECT (organiza, espacio, serie, inscritos, en_espera, motivo_cancelacion) ON public.actividades TO anon;

-- ── encuentro_inscritos ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.encuentro_inscritos (
  actividad  UUID        NOT NULL REFERENCES public.actividades(id) ON DELETE CASCADE,
  usuario    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  estado     TEXT        NOT NULL CHECK (estado IN ('voy', 'espera')),
  creado     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actividad, usuario)
);
CREATE INDEX IF NOT EXISTS encuentro_inscritos_usuario_idx ON public.encuentro_inscritos (usuario);
CREATE INDEX IF NOT EXISTS encuentro_inscritos_espera_idx ON public.encuentro_inscritos (actividad, estado, creado);

-- ── actividad_reportes ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.actividad_reportes (
  actividad  UUID        NOT NULL REFERENCES public.actividades(id) ON DELETE CASCADE,
  usuario    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  motivo     TEXT        NOT NULL CHECK (motivo IN ('no_es_gratis', 'lugar_incorrecto', 'ofensivo', 'peligroso', 'spam', 'otro')),
  detalle    TEXT        CHECK (detalle IS NULL OR char_length(detalle) <= 500),
  creado     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actividad, usuario)
);
CREATE INDEX IF NOT EXISTS actividad_reportes_usuario_idx ON public.actividad_reportes (usuario, creado DESC);

ALTER TABLE public.encuentro_inscritos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.actividad_reportes  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "encuentro_inscritos_select_propios" ON public.encuentro_inscritos;
CREATE POLICY "encuentro_inscritos_select_propios" ON public.encuentro_inscritos FOR SELECT TO authenticated
  USING (usuario = (SELECT auth.uid()));

DROP POLICY IF EXISTS "actividad_reportes_select_propios" ON public.actividad_reportes;
CREATE POLICY "actividad_reportes_select_propios" ON public.actividad_reportes FOR SELECT TO authenticated
  USING (usuario = (SELECT auth.uid()));

GRANT SELECT ON public.encuentro_inscritos TO authenticated;
GRANT SELECT ON public.actividad_reportes  TO authenticated;

-- ── Quién revisa ─────────────────────────────────────────────
-- Hoy: solo el admin. Para delegar: sumar aquí al funcionario de la dependencia del espacio
-- (espacios_publicos.dependencia) y lo mismo en _avisar_revisores.
CREATE OR REPLACE FUNCTION public._puede_revisar_encuentro(p_espacio TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND COALESCE(public.get_my_role(), '') = 'admin';
$$;

REVOKE EXECUTE ON FUNCTION public._puede_revisar_encuentro(TEXT) FROM PUBLIC;
-- la política de lectura la llama; para anon siempre es FALSE
GRANT  EXECUTE ON FUNCTION public._puede_revisar_encuentro(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public._avisar_revisores(p_espacio TEXT, p_tipo TEXT, p_titulo TEXT, p_cuerpo TEXT, p_enlace TEXT)
RETURNS VOID
LANGUAGE SQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
  SELECT p.id, p_tipo, left(p_titulo, 200), left(p_cuerpo, 400), p_enlace
    FROM public.profiles p
   WHERE p.role::TEXT = 'admin' AND p.id IS DISTINCT FROM auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public._avisar_revisores(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- ── RLS de lectura de actividades (reemplaza la de 022) ──────
-- Público: publicadas y canceladas. Con sesión, además: lo de su dependencia (022), lo propio en
-- cualquier estado, y lo que le toca revisar.
DROP POLICY IF EXISTS "actividades_select" ON public.actividades;
CREATE POLICY "actividades_select" ON public.actividades FOR SELECT TO anon, authenticated
  USING (estado IN ('publicada', 'cancelada')
         OR (auth.uid() IS NOT NULL AND (
               autor = (SELECT auth.uid())
               OR public._puede_publicar_actividad(dane, dependencia)
               OR (organiza = 'ciudadania' AND public._puede_revisar_encuentro(espacio)))));

-- ── Juego ────────────────────────────────────────────────────
INSERT INTO public.tipos_evento (tipo, origen, objeto_tipo, tope_diario, descripcion) VALUES
  ('encuentro_organizado', 'servidor', NULL, NULL, 'Le aprobaron un encuentro en un espacio público (objeto = serie o id)'),
  ('encuentro_inscrito',   'servidor', NULL, NULL, 'Marcó «Voy» en un encuentro ciudadano (objeto = id)')
ON CONFLICT (tipo) DO UPDATE SET
  origen = EXCLUDED.origen, objeto_tipo = EXCLUDED.objeto_tipo,
  tope_diario = EXCLUDED.tope_diario, descripcion = EXCLUDED.descripcion;

-- Puntos PROVISIONALES: el usuario los ajusta frente a la escala del juego (015, 021).
INSERT INTO public.logros (codigo, nombre, descripcion, icono, categoria, audiencia, regla, niveles, orden) VALUES
  ('ENCUENTROS_ORGANIZADOS', 'Anfitrión del barrio',
   'Organizaste encuentros en los espacios públicos y fueron aprobados. Una serie semanal cuenta como uno.',
   'manos', 'espacios', 'todos',
   '{"tipo":"contador","evento":"encuentro_organizado"}',
   '[{"n":1,"puntos":30,"nombre":"Primer encuentro"},{"n":5,"puntos":60,"nombre":"5 encuentros"},{"n":15,"puntos":120,"nombre":"15 encuentros"}]', 200),
  ('ENCUENTROS_INSCRITOS', 'Aquí estaré',
   'Marcaste «Voy» en encuentros organizados por vecinos.',
   'corazon', 'espacios', 'todos',
   '{"tipo":"contador","evento":"encuentro_inscrito"}',
   '[{"n":1,"puntos":5,"nombre":"Primero"},{"n":5,"puntos":15,"nombre":"5 encuentros"},{"n":20,"puntos":40,"nombre":"20 encuentros"}]', 210),
  ('ESPACIOS_SEGUIDOS', 'Mis lugares',
   'Seguiste espacios públicos para enterarte de lo que pasa en ellos.',
   'brujula', 'espacios', 'todos',
   '{"tipo":"distintos","evento":"espacio_seguido"}',
   '[{"n":1,"puntos":5,"nombre":"Primero"},{"n":5,"puntos":15,"nombre":"5 espacios"}]', 220)
ON CONFLICT (codigo) DO UPDATE SET
  nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion, icono = EXCLUDED.icono,
  categoria = EXCLUDED.categoria, audiencia = EXCLUDED.audiencia, regla = EXCLUDED.regla,
  niveles = EXCLUDED.niveles, orden = EXCLUDED.orden;

-- ── _enc_fechas(datos) — interna ─────────────────────────────
-- Lee inicio y fin del JSON; fin opcional, como mucho 12 h después del inicio.
CREATE OR REPLACE FUNCTION public._enc_fechas(p JSONB, OUT v_inicio TIMESTAMPTZ, OUT v_fin TIMESTAMPTZ)
LANGUAGE PLPGSQL
STABLE
SET search_path = public
AS $$
BEGIN
  BEGIN
    v_inicio := (p->>'inicio')::TIMESTAMPTZ;
    v_fin    := NULLIF(p->>'fin', '')::TIMESTAMPTZ;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'fecha_invalida' USING ERRCODE = '22023';
  END;
  IF v_inicio IS NULL OR (v_fin IS NOT NULL AND (v_fin <= v_inicio OR v_fin > v_inicio + INTERVAL '12 hours')) THEN
    RAISE EXCEPTION 'fecha_invalida' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._enc_fechas(JSONB) FROM PUBLIC, anon, authenticated;

-- ── crear_encuentro(datos) ───────────────────────────────────
-- datos: { espacio, titulo, descripcion, tipo, inicio, fin, cupos, publico, requisitos, contacto,
--          plan_sector, plan_linea, plan_programa, plan_producto, repetir (1–6 semanas), acepto_normas }
-- Devuelve el id del primer encuentro (de la serie, si se repite).
CREATE OR REPLACE FUNCTION public.crear_encuentro(p_datos JSONB)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nombre    TEXT := public._foro_autor();      -- falla si no hay sesión
  yo        UUID := auth.uid();
  perfil    public.profiles%ROWTYPE;
  esp       public.espacios_publicos%ROWTYPE;
  v_inicio  TIMESTAMPTZ;
  v_fin     TIMESTAMPTZ;
  v_cupos   INTEGER;
  v_rep     INTEGER := COALESCE(NULLIF(p_datos->>'repetir', '')::INTEGER, 1);
  v_serie   UUID;
  v_tipo    TEXT := COALESCE(public._act_txt(p_datos, 'tipo'), 'encuentro');
  primero   UUID;
  nuevo     UUID;
  k         INTEGER;
BEGIN
  SELECT * INTO perfil FROM public.profiles WHERE id = yo;
  IF NOT COALESCE(perfil.registro_completo, FALSE) THEN
    RAISE EXCEPTION 'falta_registro' USING ERRCODE = '42501';
  END IF;
  IF perfil.mayor_edad_declarado IS NULL THEN
    RAISE EXCEPTION 'falta_mayor_edad' USING ERRCODE = '42501';
  END IF;
  IF COALESCE((p_datos->>'acepto_normas')::BOOLEAN, FALSE) IS NOT TRUE THEN
    RAISE EXCEPTION 'faltan_normas' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO esp FROM public.espacios_publicos WHERE id = public._act_txt(p_datos, 'espacio') AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'espacio_inexistente' USING ERRCODE = '22023';
  END IF;

  SELECT f.v_inicio, f.v_fin INTO v_inicio, v_fin FROM public._enc_fechas(p_datos) f;
  IF v_inicio < NOW() + INTERVAL '72 hours' THEN
    RAISE EXCEPTION 'muy_pronto' USING ERRCODE = '22023';
  END IF;
  IF v_inicio > NOW() + INTERVAL '90 days' THEN
    RAISE EXCEPTION 'muy_lejos' USING ERRCODE = '22023';
  END IF;

  v_cupos := NULLIF(p_datos->>'cupos', '')::INTEGER;
  IF v_cupos IS NULL OR v_cupos < 2 OR v_cupos > COALESCE(esp.capacidad, 200) THEN
    RAISE EXCEPTION 'cupos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF v_rep < 1 OR v_rep > 6 THEN
    RAISE EXCEPTION 'repetir_invalido' USING ERRCODE = '22023';
  END IF;
  IF v_tipo NOT IN ('taller', 'jornada', 'encuentro', 'cultural', 'deportiva', 'feria', 'otra') THEN
    RAISE EXCEPTION 'tipo_invalido' USING ERRCODE = '22023';
  END IF;

  -- límites: 3 encuentros (o series) en revisión por persona; 50 nuevos al día en total
  IF (SELECT COUNT(DISTINCT COALESCE(serie, id)) FROM public.actividades
      WHERE autor = yo AND organiza = 'ciudadania' AND estado IN ('en_revision', 'cambios')) >= 3 THEN
    RAISE EXCEPTION 'limite_pendientes' USING ERRCODE = '54000';
  END IF;
  IF (SELECT COUNT(DISTINCT COALESCE(serie, id)) FROM public.actividades
      WHERE organiza = 'ciudadania' AND creado > NOW() - INTERVAL '1 day') >= 50 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  IF v_rep > 1 THEN v_serie := gen_random_uuid(); END IF;

  FOR k IN 0 .. v_rep - 1 LOOP
    INSERT INTO public.actividades (
      dane, dependencia, dependencia_nombre, autor, autor_nombre, titulo, descripcion, tipo, inicio, fin,
      modalidad, lugar, direccion, zona, lat, lng, publico, cupos, contacto, requisitos,
      plan_sector, plan_linea, plan_programa, plan_producto,
      estado, organiza, espacio, serie, acepto_normas)
    VALUES (
      esp.dane, 'ciudadania', 'Organizado por vecinos', yo, nombre,
      public._act_txt(p_datos, 'titulo'), public._act_txt(p_datos, 'descripcion'), v_tipo,
      v_inicio + make_interval(weeks => k), v_fin + make_interval(weeks => k),
      'presencial', esp.nombre, esp.direccion, esp.zona, esp.lat, esp.lng,
      public._act_txt(p_datos, 'publico'), v_cupos,
      public._act_txt(p_datos, 'contacto'), public._act_txt(p_datos, 'requisitos'),
      public._act_txt(p_datos, 'plan_sector'), public._act_txt(p_datos, 'plan_linea'),
      public._act_txt(p_datos, 'plan_programa'), public._act_txt(p_datos, 'plan_producto'),
      'en_revision', 'ciudadania', esp.id, v_serie, NOW())
    RETURNING id INTO nuevo;
    IF primero IS NULL THEN primero := nuevo; END IF;
  END LOOP;

  PERFORM public._avisar_revisores(esp.id, 'encuentro_revision',
    'Encuentro por revisar: «' || left(public._act_txt(p_datos, 'titulo'), 120) || '»',
    nombre || ' · ' || esp.nombre || ' · ' || public._act_cuando(v_inicio)
      || CASE WHEN v_rep > 1 THEN ' (y ' || (v_rep - 1) || ' semanas más)' ELSE '' END,
    '/admin/encuentros');
  RETURN primero;
END;
$$;

-- ── editar_encuentro(id, datos) ──────────────────────────────
-- Solo quien lo organiza, mientras esté en revisión, con cambios pedidos o publicado.
-- datos: { espacio, titulo, descripcion, tipo, inicio, fin, cupos, publico, requisitos, contacto, plan_* }
-- Si estaba con cambios pedidos → vuelve a revisión. Si estaba publicado y cambia fecha, lugar o
-- cupos → vuelve a revisión y se avisa a los inscritos. Cambiar solo textos no lo devuelve.
CREATE OR REPLACE FUNCTION public.editar_encuentro(p_id UUID, p_datos JSONB)
RETURNS TEXT
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yo        UUID := auth.uid();
  a         public.actividades%ROWTYPE;
  esp       public.espacios_publicos%ROWTYPE;
  v_inicio  TIMESTAMPTZ;
  v_fin     TIMESTAMPTZ;
  v_cupos   INTEGER := NULLIF(p_datos->>'cupos', '')::INTEGER;
  v_tipo    TEXT := COALESCE(public._act_txt(p_datos, 'tipo'), 'encuentro');
  v_fondo   BOOLEAN;
  v_estado  TEXT;
BEGIN
  IF yo IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.actividades WHERE id = p_id AND organiza = 'ciudadania' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF a.autor IS DISTINCT FROM yo THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF a.estado NOT IN ('en_revision', 'cambios', 'publicada') THEN
    RAISE EXCEPTION 'no_editable' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO esp FROM public.espacios_publicos
   WHERE id = COALESCE(public._act_txt(p_datos, 'espacio'), a.espacio) AND (activo OR id = a.espacio);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'espacio_inexistente' USING ERRCODE = '22023';
  END IF;

  SELECT f.v_inicio, f.v_fin INTO v_inicio, v_fin FROM public._enc_fechas(p_datos) f;
  IF v_inicio IS DISTINCT FROM a.inicio THEN
    IF v_inicio < NOW() + INTERVAL '72 hours' THEN
      RAISE EXCEPTION 'muy_pronto' USING ERRCODE = '22023';
    END IF;
    IF v_inicio > NOW() + INTERVAL '90 days' THEN
      RAISE EXCEPTION 'muy_lejos' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_cupos IS NULL OR v_cupos < 2 OR v_cupos > COALESCE(esp.capacidad, 200) THEN
    RAISE EXCEPTION 'cupos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF v_cupos < a.inscritos THEN
    RAISE EXCEPTION 'cupos_menor_inscritos' USING ERRCODE = '22023';
  END IF;
  IF v_tipo NOT IN ('taller', 'jornada', 'encuentro', 'cultural', 'deportiva', 'feria', 'otra') THEN
    RAISE EXCEPTION 'tipo_invalido' USING ERRCODE = '22023';
  END IF;

  v_fondo := v_inicio IS DISTINCT FROM a.inicio OR v_fin IS DISTINCT FROM a.fin
             OR esp.id IS DISTINCT FROM a.espacio OR v_cupos IS DISTINCT FROM a.cupos;
  v_estado := CASE
    WHEN a.estado = 'cambios' THEN 'en_revision'
    WHEN a.estado = 'publicada' AND v_fondo THEN 'en_revision'
    ELSE a.estado END;

  UPDATE public.actividades SET
    titulo = public._act_txt(p_datos, 'titulo'), descripcion = public._act_txt(p_datos, 'descripcion'),
    tipo = v_tipo, inicio = v_inicio, fin = v_fin, cupos = v_cupos,
    espacio = esp.id, lugar = esp.nombre, direccion = esp.direccion, zona = esp.zona, lat = esp.lat, lng = esp.lng,
    publico = public._act_txt(p_datos, 'publico'), requisitos = public._act_txt(p_datos, 'requisitos'),
    contacto = public._act_txt(p_datos, 'contacto'),
    plan_sector = public._act_txt(p_datos, 'plan_sector'), plan_linea = public._act_txt(p_datos, 'plan_linea'),
    plan_programa = public._act_txt(p_datos, 'plan_programa'), plan_producto = public._act_txt(p_datos, 'plan_producto'),
    estado = v_estado, actualizado = NOW()
  WHERE id = p_id;

  IF a.estado = 'publicada' AND v_estado = 'en_revision' THEN
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT i.usuario, 'encuentro_cambio',
           left('Cambió «' || left(a.titulo, 120) || '»', 200),
           left('Quien lo organiza cambió la fecha, el lugar o los cupos. Está en revisión de nuevo; te avisamos cuando se confirme.', 400),
           '/interactuemos/actividades/' || p_id
      FROM public.encuentro_inscritos i WHERE i.actividad = p_id;
  END IF;
  IF v_estado = 'en_revision' AND a.estado <> 'en_revision' THEN
    PERFORM public._avisar_revisores(esp.id, 'encuentro_revision',
      CASE WHEN a.estado = 'cambios' THEN 'Corregido y reenviado: «' ELSE 'Cambió un encuentro publicado: «' END
        || left(a.titulo, 110) || '»',
      a.autor_nombre || ' · ' || esp.nombre || ' · ' || public._act_cuando(v_inicio),
      '/admin/encuentros');
  END IF;
  RETURN v_estado;
END;
$$;

-- ── revisar_encuentro(id, decision, nota, toda_la_serie) ─────
CREATE OR REPLACE FUNCTION public.revisar_encuentro(p_id UUID, p_decision TEXT, p_nota TEXT DEFAULT NULL, p_serie BOOLEAN DEFAULT TRUE)
RETURNS INTEGER
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yo      UUID := auth.uid();
  a       public.actividades%ROWTYPE;
  v_nota  TEXT := NULLIF(trim(COALESCE(p_nota, '')), '');
  v_nuevo TEXT;
  v_ids   UUID[];
  v_n     INTEGER;
  v_enl   TEXT;
  v_mas   TEXT := '';
BEGIN
  SELECT * INTO a FROM public.actividades WHERE id = p_id AND organiza = 'ciudadania';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF NOT public._puede_revisar_encuentro(a.espacio) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF a.estado <> 'en_revision' THEN
    RAISE EXCEPTION 'ya_revisado' USING ERRCODE = '22023';
  END IF;
  v_nuevo := CASE p_decision WHEN 'aprobar' THEN 'publicada' WHEN 'cambios' THEN 'cambios' WHEN 'rechazar' THEN 'rechazada' END;
  IF v_nuevo IS NULL THEN
    RAISE EXCEPTION 'decision_invalida' USING ERRCODE = '22023';
  END IF;
  IF p_decision <> 'aprobar' AND char_length(COALESCE(v_nota, '')) < 10 THEN
    RAISE EXCEPTION 'falta_nota' USING ERRCODE = '22023';
  END IF;

  -- la fila elegida y, si se pide, las demás fechas de la serie que sigan en revisión y no hayan pasado
  SELECT array_agg(id ORDER BY inicio) INTO v_ids FROM public.actividades
   WHERE (id = p_id OR (p_serie AND a.serie IS NOT NULL AND serie = a.serie AND estado = 'en_revision'))
     AND (id = p_id OR inicio > NOW());

  UPDATE public.actividades SET
    estado = v_nuevo, revision_nota = left(v_nota, 1000), revisado_por = yo, revisado = NOW(), actualizado = NOW()
  WHERE id = ANY (v_ids);
  v_n := array_length(v_ids, 1);
  IF v_n > 1 THEN v_mas := ' (' || v_n || ' fechas)'; END IF;
  v_enl := CASE WHEN v_nuevo = 'publicada' THEN '/interactuemos/actividades/' || p_id ELSE '/interactuemos/espacios/mios' END;

  -- al organizador
  INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
  SELECT a.autor, 'encuentro_' || p_decision,
         left(CASE p_decision
                WHEN 'aprobar'  THEN '¡Aprobado! «' || left(a.titulo, 120) || '» ya está publicado' || v_mas
                WHEN 'cambios'  THEN 'Te piden cambios en «' || left(a.titulo, 120) || '»'
                ELSE 'No se aprobó «' || left(a.titulo, 120) || '»' END, 200),
         left(COALESCE(v_nota, 'Ya aparece en la agenda de los espacios públicos.'), 400),
         v_enl
   WHERE a.autor IS NOT NULL;

  IF v_nuevo = 'publicada' THEN
    -- a quienes siguen el espacio o la zona (no a todos, a diferencia de 022)
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT DISTINCT s.usuario, 'encuentro_nuevo',
           left('Nuevo encuentro en ' || a.lugar || ': «' || left(a.titulo, 100) || '»', 200),
           left(public._act_cuando(a.inicio) || ' · organizado por vecinos' || v_mas, 400),
           '/interactuemos/actividades/' || p_id
      FROM public.seguimientos s
     WHERE ((s.tipo = 'espacio' AND s.objeto = a.espacio) OR (s.tipo = 'zona' AND s.objeto = a.zona))
       AND s.usuario IS DISTINCT FROM a.autor;

    -- si ya tenía inscritos (volvió a revisión por un cambio), se les confirma
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT i.usuario, 'encuentro_confirmado',
           left('Confirmado: «' || left(x.titulo, 120) || '»', 200),
           left(public._act_cuando(x.inicio) || ' · ' || x.lugar, 400),
           '/interactuemos/actividades/' || x.id
      FROM public.encuentro_inscritos i JOIN public.actividades x ON x.id = i.actividad
     WHERE x.id = ANY (v_ids);

    -- juego: una vez por encuentro o serie, aunque se vuelva a aprobar tras un cambio
    IF a.autor IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.eventos WHERE user_id = a.autor AND tipo = 'encuentro_organizado'
        AND objeto = COALESCE(a.serie, a.id)::TEXT
    ) THEN
      PERFORM public._registrar_evento_interno(a.autor, 'encuentro_organizado', COALESCE(a.serie, a.id)::TEXT);
    END IF;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (yo, 'encuentro.revisar', 'actividad', p_id::TEXT,
          jsonb_build_object('decision', p_decision, 'nota', v_nota, 'ids', to_jsonb(v_ids)));
  RETURN v_n;
END;
$$;

-- ── cancelar_encuentro(id, motivo) ───────────────────────────
-- Organizador o admin. Los inscritos y la lista de espera reciben el aviso (trigger de abajo).
CREATE OR REPLACE FUNCTION public.cancelar_encuentro(p_id UUID, p_motivo TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a public.actividades%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.actividades WHERE id = p_id AND organiza = 'ciudadania';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF a.autor IS DISTINCT FROM auth.uid() AND COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF a.estado NOT IN ('en_revision', 'cambios', 'publicada') THEN
    RAISE EXCEPTION 'no_editable' USING ERRCODE = '22023';
  END IF;
  UPDATE public.actividades SET estado = 'cancelada', actualizado = NOW(),
         motivo_cancelacion = left(NULLIF(trim(COALESCE(p_motivo, '')), ''), 300)
   WHERE id = p_id;
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'encuentro.cancelar', 'actividad', p_id::TEXT, jsonb_build_object('antes', a.estado, 'motivo', p_motivo));
END;
$$;

-- ── voy_encuentro(id) ────────────────────────────────────────
-- Alterna el «Voy». Con cupo → voy; sin cupo → lista de espera. Al salir alguien que iba, el primero
-- de la espera sube y recibe aviso. Devuelve mi estado (voy | espera | NULL) y los contadores.
CREATE OR REPLACE FUNCTION public.voy_encuentro(p_id UUID)
RETURNS TABLE (mi_estado TEXT, inscritos INTEGER, en_espera INTEGER)
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  yo     UUID := auth.uid();
  a      public.actividades%ROWTYPE;
  antes  TEXT;
  sube   UUID;
BEGIN
  IF yo IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.actividades x
   WHERE x.id = p_id AND x.organiza = 'ciudadania' AND x.estado = 'publicada' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF a.inicio < NOW() THEN
    RAISE EXCEPTION 'ya_paso' USING ERRCODE = '22023';
  END IF;
  IF a.autor = yo THEN
    RAISE EXCEPTION 'eres_organizador' USING ERRCODE = '22023';
  END IF;

  SELECT i.estado INTO antes FROM public.encuentro_inscritos i WHERE i.actividad = p_id AND i.usuario = yo;

  IF antes IS NOT NULL THEN
    DELETE FROM public.encuentro_inscritos i WHERE i.actividad = p_id AND i.usuario = yo;
    IF antes = 'voy' THEN
      -- sube el primero de la espera
      SELECT i.usuario INTO sube FROM public.encuentro_inscritos i
       WHERE i.actividad = p_id AND i.estado = 'espera' ORDER BY i.creado LIMIT 1;
      IF sube IS NOT NULL THEN
        UPDATE public.encuentro_inscritos i SET estado = 'voy' WHERE i.actividad = p_id AND i.usuario = sube;
        UPDATE public.actividades x SET en_espera = GREATEST(x.en_espera - 1, 0) WHERE x.id = p_id;
        INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
        VALUES (sube, 'encuentro_cupo', left('¡Tienes cupo en «' || left(a.titulo, 120) || '»!', 200),
                left('Se liberó un cupo y pasaste de la lista de espera. ' || public._act_cuando(a.inicio) || ' · ' || a.lugar, 400),
                '/interactuemos/actividades/' || p_id);
        IF NOT EXISTS (SELECT 1 FROM public.eventos e WHERE e.user_id = sube AND e.tipo = 'encuentro_inscrito' AND e.objeto = p_id::TEXT) THEN
          PERFORM public._registrar_evento_interno(sube, 'encuentro_inscrito', p_id::TEXT);
        END IF;
      ELSE
        UPDATE public.actividades x SET inscritos = GREATEST(x.inscritos - 1, 0) WHERE x.id = p_id;
      END IF;
    ELSE
      UPDATE public.actividades x SET en_espera = GREATEST(x.en_espera - 1, 0) WHERE x.id = p_id;
    END IF;
    mi_estado := NULL;
  ELSIF a.inscritos < a.cupos THEN
    INSERT INTO public.encuentro_inscritos (actividad, usuario, estado) VALUES (p_id, yo, 'voy');
    UPDATE public.actividades x SET inscritos = x.inscritos + 1 WHERE x.id = p_id;
    IF NOT EXISTS (SELECT 1 FROM public.eventos e WHERE e.user_id = yo AND e.tipo = 'encuentro_inscrito' AND e.objeto = p_id::TEXT) THEN
      PERFORM public._registrar_evento_interno(yo, 'encuentro_inscrito', p_id::TEXT);
    END IF;
    mi_estado := 'voy';
  ELSE
    IF a.en_espera >= 200 THEN
      RAISE EXCEPTION 'espera_llena' USING ERRCODE = '54000';
    END IF;
    INSERT INTO public.encuentro_inscritos (actividad, usuario, estado) VALUES (p_id, yo, 'espera');
    UPDATE public.actividades x SET en_espera = x.en_espera + 1 WHERE x.id = p_id;
    mi_estado := 'espera';
  END IF;

  SELECT x.inscritos, x.en_espera INTO inscritos, en_espera FROM public.actividades x WHERE x.id = p_id;
  RETURN NEXT;
END;
$$;

-- ── reportar_encuentro(id, motivo, detalle) ──────────────────
-- Uno por persona y encuentro; 10 al día por persona. Con 3 reportes se oculta y se avisa a los admins.
CREATE OR REPLACE FUNCTION public.reportar_encuentro(p_id UUID, p_motivo TEXT, p_detalle TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yo  UUID := auth.uid();
  a   public.actividades%ROWTYPE;
  n   INTEGER;
BEGIN
  IF yo IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.actividades WHERE id = p_id AND organiza = 'ciudadania' AND estado = 'publicada' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF (SELECT COUNT(*) FROM public.actividad_reportes WHERE usuario = yo AND creado > NOW() - INTERVAL '1 day') >= 10 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.actividad_reportes (actividad, usuario, motivo, detalle)
  VALUES (p_id, yo, p_motivo, left(NULLIF(trim(COALESCE(p_detalle, '')), ''), 500))
  ON CONFLICT (actividad, usuario) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ya_reportaste' USING ERRCODE = '23505';
  END IF;

  SELECT COUNT(*) INTO n FROM public.actividad_reportes WHERE actividad = p_id;
  IF n >= 3 THEN
    UPDATE public.actividades SET estado = 'oculta', actualizado = NOW() WHERE id = p_id;
    PERFORM public._avisar_revisores(a.espacio, 'encuentro_reportado',
      'Se ocultó por reportes: «' || left(a.titulo, 120) || '»',
      n || ' personas lo reportaron. Revísalo para volver a publicarlo o dejarlo oculto.',
      '/admin/encuentros');
  END IF;
END;
$$;

-- ── choques_encuentro(id) ────────────────────────────────────
-- Lo que ya hay en el mismo espacio (o a menos de ~40 m, para las actividades de secretaría que no
-- usan el catálogo) con horario solapado. Sin hora de fin se toman 2 h.
CREATE OR REPLACE FUNCTION public.choques_encuentro(p_id UUID)
RETURNS TABLE (id UUID, titulo TEXT, inicio TIMESTAMPTZ, fin TIMESTAMPTZ, organiza TEXT, estado TEXT, dependencia_nombre TEXT)
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  a public.actividades%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.actividades x WHERE x.id = p_id;
  IF NOT FOUND OR NOT public._puede_revisar_encuentro(a.espacio) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT x.id, x.titulo, x.inicio, x.fin, x.organiza, x.estado, x.dependencia_nombre
      FROM public.actividades x
     WHERE x.id <> a.id
       AND x.estado IN ('publicada', 'en_revision', 'cambios')
       AND (x.espacio = a.espacio
            OR (x.espacio IS NULL AND x.lat IS NOT NULL
                AND abs(x.lat - a.lat) < 0.0004 AND abs(x.lng - a.lng) < 0.0004))
       AND x.inicio < COALESCE(a.fin, a.inicio + INTERVAL '2 hours')
       AND COALESCE(x.fin, x.inicio + INTERVAL '2 hours') > a.inicio
     ORDER BY x.inicio;
END;
$$;

-- ── vencer_encuentros() ──────────────────────────────────────
-- Los que nadie revisó (o no se corrigieron) antes de su fecha. La llama la bandeja al cargar y,
-- si se activa pg_cron, cada hora:
--   SELECT cron.schedule('vencer-encuentros', '7 * * * *', 'SELECT public.vencer_encuentros()');
CREATE OR REPLACE FUNCTION public.vencer_encuentros()
RETURNS INTEGER
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n INTEGER;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public._puede_revisar_encuentro(NULL) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  WITH v AS (
    UPDATE public.actividades SET estado = 'vencida', actualizado = NOW()
     WHERE organiza = 'ciudadania' AND estado IN ('en_revision', 'cambios') AND inicio < NOW()
    RETURNING id, autor, titulo
  ), av AS (
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT autor, 'encuentro_vencido', left('Venció «' || left(titulo, 120) || '»', 200),
           'Llegó la fecha sin que quedara aprobado. Puedes crearlo de nuevo con otra fecha.',
           '/interactuemos/espacios/mios'
      FROM v WHERE autor IS NOT NULL
    RETURNING 1
  )
  SELECT COUNT(*) INTO n FROM v;
  RETURN n;
END;
$$;

-- ── bandeja_encuentros() ─────────────────────────────────────
-- Para /admin/encuentros: lo que está en revisión (y lo oculto por reportes), ordenado por la fecha
-- del encuentro, con sus choques de agenda y el historial de quien lo organiza.
CREATE OR REPLACE FUNCTION public.bandeja_encuentros()
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r JSONB;
BEGIN
  IF NOT public._puede_revisar_encuentro(NULL) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  PERFORM public.vencer_encuentros();

  SELECT COALESCE(jsonb_agg(fila ORDER BY (fila->>'inicio')::TIMESTAMPTZ), '[]'::jsonb) INTO r
  FROM (
    SELECT to_jsonb(a) - 'autor' - 'revisado_por'
      || jsonb_build_object(
           'espacio_nombre', e.nombre,
           'espacio_tipo', e.tipo,
           'fechas_serie', (SELECT COUNT(*) FROM public.actividades s WHERE a.serie IS NOT NULL AND s.serie = a.serie AND s.estado = a.estado),
           'reportes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('motivo', rp.motivo, 'detalle', rp.detalle, 'creado', rp.creado)), '[]'::jsonb)
                          FROM public.actividad_reportes rp WHERE rp.actividad = a.id),
           'choques', (SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM public.choques_encuentro(a.id) c),
           'historial', jsonb_build_object(
              'aprobados',  (SELECT COUNT(DISTINCT COALESCE(h.serie, h.id)) FROM public.actividades h
                             WHERE h.autor = a.autor AND h.organiza = 'ciudadania' AND h.estado IN ('publicada', 'cancelada')),
              'rechazados', (SELECT COUNT(DISTINCT COALESCE(h.serie, h.id)) FROM public.actividades h
                             WHERE h.autor = a.autor AND h.organiza = 'ciudadania' AND h.estado = 'rechazada'),
              'reportes',   (SELECT COUNT(*) FROM public.actividad_reportes rp JOIN public.actividades h ON h.id = rp.actividad
                             WHERE h.autor = a.autor),
              'mayor_edad', (SELECT p.mayor_edad_declarado FROM public.profiles p WHERE p.id = a.autor))
         ) AS fila
      FROM public.actividades a
      JOIN public.espacios_publicos e ON e.id = a.espacio
     WHERE a.organiza = 'ciudadania'
       AND (a.estado = 'en_revision' OR (a.estado = 'oculta' AND a.inicio > NOW()))
       -- de una serie basta la primera fecha pendiente
       AND (a.serie IS NULL OR a.id = (SELECT s.id FROM public.actividades s
                                        WHERE s.serie = a.serie AND s.estado = a.estado ORDER BY s.inicio LIMIT 1))
  ) t;
  RETURN r;
END;
$$;

-- ── Avisos: el trigger de 022 aprende a distinguir ───────────
-- Las actividades de secretaría siguen igual (a todos al publicarse; a los interesados si cambian).
-- Los encuentros ciudadanos no avisan desde aquí al crearse (nacen en revisión; los avisos los dan
-- las funciones de arriba); al cancelarse avisan a inscritos y lista de espera.
CREATE OR REPLACE FUNCTION public.avisar_actividad()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_enlace TEXT := '/interactuemos/actividades/' || NEW.id;
  v_donde  TEXT := COALESCE(NEW.lugar, NEW.direccion, CASE WHEN NEW.modalidad = 'virtual' THEN 'en línea' END, '');
BEGIN
  IF NEW.organiza = 'ciudadania' THEN
    IF TG_OP = 'UPDATE' AND NEW.estado = 'cancelada' AND OLD.estado = 'publicada' THEN
      INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
      SELECT i.usuario, 'actividad_cancelada',
             left('Se canceló «' || left(NEW.titulo, 120) || '»', 200),
             left('Estaba para el ' || public._act_cuando(NEW.inicio) || ' en ' || COALESCE(NEW.lugar, '')
                  || COALESCE('. Motivo: ' || NEW.motivo_cancelacion, ''), 400),
             v_enlace
        FROM public.encuentro_inscritos i
       WHERE i.actividad = NEW.id AND i.usuario IS DISTINCT FROM auth.uid();
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'publicada' THEN RETURN NEW; END IF;
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT p.id, 'actividad_nueva',
           left(NEW.dependencia_nombre || ' te invita: «' || left(NEW.titulo, 120) || '»', 200),
           left(public._act_cuando(NEW.inicio) || CASE WHEN v_donde <> '' THEN ' · ' || v_donde ELSE '' END, 400),
           v_enlace
      FROM public.profiles p
     WHERE p.id IS DISTINCT FROM NEW.autor;
    RETURN NEW;
  END IF;

  IF NEW.estado = 'cancelada' AND OLD.estado = 'publicada' THEN
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT i.usuario, 'actividad_cancelada',
           left('Se canceló «' || left(NEW.titulo, 120) || '»', 200),
           left(NEW.dependencia_nombre || ' · estaba para el ' || public._act_cuando(NEW.inicio), 400),
           v_enlace
      FROM public.actividad_intereses i
     WHERE i.actividad = NEW.id AND i.usuario IS DISTINCT FROM auth.uid();
  ELSIF NEW.estado = 'publicada' AND (
          NEW.inicio IS DISTINCT FROM OLD.inicio OR NEW.lugar IS DISTINCT FROM OLD.lugar
          OR NEW.direccion IS DISTINCT FROM OLD.direccion OR NEW.modalidad IS DISTINCT FROM OLD.modalidad) THEN
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT i.usuario, 'actividad_cambio',
           left('Cambió la fecha o el lugar de «' || left(NEW.titulo, 110) || '»', 200),
           left('Ahora: ' || public._act_cuando(NEW.inicio) || CASE WHEN v_donde <> '' THEN ' · ' || v_donde ELSE '' END, 400),
           v_enlace
      FROM public.actividad_intereses i
     WHERE i.actividad = NEW.id AND i.usuario IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

-- ── Permisos ─────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.crear_encuentro(JSONB)                          FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.editar_encuentro(UUID, JSONB)                   FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revisar_encuentro(UUID, TEXT, TEXT, BOOLEAN)    FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancelar_encuentro(UUID, TEXT)                  FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.voy_encuentro(UUID)                             FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reportar_encuentro(UUID, TEXT, TEXT)            FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.choques_encuentro(UUID)                         FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.vencer_encuentros()                             FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bandeja_encuentros()                            FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.crear_encuentro(JSONB)                          TO authenticated;
GRANT  EXECUTE ON FUNCTION public.editar_encuentro(UUID, JSONB)                   TO authenticated;
GRANT  EXECUTE ON FUNCTION public.revisar_encuentro(UUID, TEXT, TEXT, BOOLEAN)    TO authenticated;
GRANT  EXECUTE ON FUNCTION public.cancelar_encuentro(UUID, TEXT)                  TO authenticated;
GRANT  EXECUTE ON FUNCTION public.voy_encuentro(UUID)                             TO authenticated;
GRANT  EXECUTE ON FUNCTION public.reportar_encuentro(UUID, TEXT, TEXT)            TO authenticated;
GRANT  EXECUTE ON FUNCTION public.choques_encuentro(UUID)                         TO authenticated;
GRANT  EXECUTE ON FUNCTION public.vencer_encuentros()                             TO authenticated;
GRANT  EXECUTE ON FUNCTION public.bandeja_encuentros()                            TO authenticated;
