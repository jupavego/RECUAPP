-- ============================================================
-- 023_propuestas_actividades.sql
-- «Interactuemos · Actividades»: la ciudadanía también propone. Cualquier persona con cuenta sugiere una
-- actividad (una capacitación, un taller, una jornada…) a una secretaría. La propuesta no se publica sola:
-- llega a los administradores y a los funcionarios de esa secretaría, que la validan.
--
--   · aprobar  → la secretaría completa fecha, hora y lugar y la publica como actividad (queda enlazada y
--                se muestra «Propuesta por <nombre>»). Se avisa a todos como cualquier actividad nueva y a
--                quien la propuso con un aviso propio.
--   · rechazar → con una respuesta para quien la propuso, que le llega como aviso.
--   · reasignar → si la ciudadanía la mandó a la secretaría que no era, pasa a otra (y se avisa a esa).
--
--   actividad_propuestas        las propuestas (cada quien ve las suyas; la secretaría, las que le llegan)
--   proponer_actividad(datos)   crea una propuesta (3 por persona al día)
--   aprobar_propuesta(id, datos)  publica la actividad con guardar_actividad (022) y cierra la propuesta
--   rechazar_propuesta(id, respuesta)
--   reasignar_propuesta(id, dependencia)
-- Requiere 022.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.actividad_propuestas (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  dane                TEXT        NOT NULL CHECK (dane ~ '^[0-9]{5}$'),
  dependencia         TEXT        NOT NULL CHECK (char_length(dependencia) BETWEEN 1 AND 80),
  dependencia_nombre  TEXT        NOT NULL CHECK (char_length(dependencia_nombre) BETWEEN 1 AND 300),
  autor               UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  autor_nombre        TEXT        NOT NULL CHECK (char_length(autor_nombre) BETWEEN 1 AND 120),

  titulo              TEXT        NOT NULL CHECK (char_length(titulo) BETWEEN 5 AND 140),
  descripcion         TEXT        NOT NULL CHECK (char_length(descripcion) BETWEEN 20 AND 3000),
  tipo                TEXT        NOT NULL CHECK (tipo IN ('taller', 'jornada', 'encuentro', 'cultural', 'deportiva',
                                                           'capacitacion', 'convocatoria', 'feria', 'otra')),
  -- sugerencias de quien propone (la secretaría decide lo definitivo)
  fecha_sugerida      DATE,
  franja_sugerida     TEXT        CHECK (franja_sugerida IS NULL OR franja_sugerida IN ('manana', 'tarde', 'noche', 'fin_de_semana')),
  lugar_sugerido      TEXT        CHECK (lugar_sugerido IS NULL OR char_length(lugar_sugerido) BETWEEN 2 AND 200),
  zona                TEXT        CHECK (zona IS NULL OR char_length(zona) BETWEEN 1 AND 80),
  publico             TEXT        CHECK (publico IS NULL OR char_length(publico) <= 160),
  interesados_aprox   INTEGER     CHECK (interesados_aprox IS NULL OR interesados_aprox BETWEEN 1 AND 100000),
  plan_sector         TEXT        CHECK (plan_sector   IS NULL OR plan_sector   ~ '^[A-Za-z0-9.-]{1,20}$'),
  plan_linea          TEXT        CHECK (plan_linea    IS NULL OR plan_linea    ~ '^[A-Za-z0-9.-]{1,20}$'),
  plan_programa       TEXT        CHECK (plan_programa IS NULL OR plan_programa ~ '^[A-Za-z0-9.-]{1,20}$'),
  plan_producto       TEXT        CHECK (plan_producto IS NULL OR plan_producto ~ '^[A-Za-z0-9.-]{1,20}$'),

  estado              TEXT        NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobada', 'rechazada')),
  respuesta           TEXT        CHECK (respuesta IS NULL OR char_length(respuesta) <= 1000),
  actividad           UUID        REFERENCES public.actividades(id) ON DELETE SET NULL,
  resuelta_por        UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  resuelta            TIMESTAMPTZ,
  creado              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS actividad_propuestas_dep_idx   ON public.actividad_propuestas (dane, dependencia, estado, creado DESC);
CREATE INDEX IF NOT EXISTS actividad_propuestas_autor_idx ON public.actividad_propuestas (autor, creado DESC);

-- la actividad publicada recuerda de qué propuesta salió y quién la propuso (público)
ALTER TABLE public.actividades
  ADD COLUMN IF NOT EXISTS propuesta     UUID REFERENCES public.actividad_propuestas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS propuesta_por TEXT CHECK (propuesta_por IS NULL OR char_length(propuesta_por) BETWEEN 1 AND 120);
GRANT SELECT (propuesta, propuesta_por) ON public.actividades TO anon;

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.actividad_propuestas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "actividad_propuestas_select" ON public.actividad_propuestas;
CREATE POLICY "actividad_propuestas_select" ON public.actividad_propuestas FOR SELECT TO authenticated
  USING (autor = (SELECT auth.uid()) OR public._puede_publicar_actividad(dane, dependencia));

GRANT SELECT ON public.actividad_propuestas TO authenticated;

-- ── _avisar_validadores(propuesta) — interna ─────────────────
-- Aviso a los admins y a los funcionarios de la secretaría de la propuesta.
CREATE OR REPLACE FUNCTION public._avisar_validadores(p public.actividad_propuestas)
RETURNS VOID
LANGUAGE SQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
  SELECT pr.id, 'propuesta_actividad',
         left('Nueva propuesta para ' || p.dependencia_nombre || ': «' || left(p.titulo, 100) || '»', 200),
         left(p.autor_nombre || ' propone esta actividad. Revísala para aprobarla o responderle.', 400),
         '/responsables/' || p.dependencia || '?pestana=actividades'
    FROM public.profiles pr
   WHERE pr.id IS DISTINCT FROM p.autor
     AND (pr.role::TEXT = 'admin'
          OR (pr.role::TEXT = 'funcionario' AND pr.dependencia = p.dependencia AND COALESCE(pr.dane, p.dane) = p.dane));
$$;

REVOKE EXECUTE ON FUNCTION public._avisar_validadores(public.actividad_propuestas) FROM PUBLIC, anon, authenticated;

-- ── proponer_actividad(datos) ────────────────────────────────
-- datos: { dane, dependencia, titulo, descripcion, tipo, fecha_sugerida, franja_sugerida, lugar_sugerido,
--          zona, publico, interesados_aprox, plan_sector, plan_linea, plan_programa, plan_producto }
CREATE OR REPLACE FUNCTION public.proponer_actividad(p_datos JSONB)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nombre  TEXT := public._foro_autor();       -- falla si no hay sesión
  v_dane  TEXT := COALESCE(public._act_txt(p_datos, 'dane'), '05308');
  v_dep   TEXT := public._act_txt(p_datos, 'dependencia');
  v_depn  TEXT;
  v_zona  TEXT := public._act_txt(p_datos, 'zona');
  v_fecha DATE;
  fila    public.actividad_propuestas%ROWTYPE;
BEGIN
  SELECT r.nombre INTO v_depn FROM public.referencias r
   WHERE r.tipo = 'dependencia' AND r.dane = v_dane AND r.codigo = v_dep;
  IF v_depn IS NULL THEN
    RAISE EXCEPTION 'dependencia_inexistente' USING ERRCODE = '22023';
  END IF;
  IF v_zona IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.referencias r WHERE r.tipo = 'zona' AND r.dane = v_dane AND r.codigo = v_zona
  ) THEN
    RAISE EXCEPTION 'zona_inexistente' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_fecha := NULLIF(p_datos->>'fecha_sugerida', '')::DATE;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'fecha_invalida' USING ERRCODE = '22023';
  END;
  IF v_fecha IS NOT NULL AND v_fecha < (NOW() AT TIME ZONE 'America/Bogota')::DATE THEN
    RAISE EXCEPTION 'fecha_pasada' USING ERRCODE = '22023';
  END IF;

  IF (SELECT COUNT(*) FROM public.actividad_propuestas
      WHERE autor = auth.uid() AND creado > NOW() - INTERVAL '1 day') >= 3 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;
  IF (SELECT COUNT(*) FROM public.actividad_propuestas WHERE creado > NOW() - INTERVAL '1 day') >= 200 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.actividad_propuestas (
    dane, dependencia, dependencia_nombre, autor, autor_nombre, titulo, descripcion, tipo,
    fecha_sugerida, franja_sugerida, lugar_sugerido, zona, publico, interesados_aprox,
    plan_sector, plan_linea, plan_programa, plan_producto)
  VALUES (
    v_dane, v_dep, v_depn, auth.uid(), nombre,
    public._act_txt(p_datos, 'titulo'), public._act_txt(p_datos, 'descripcion'),
    COALESCE(public._act_txt(p_datos, 'tipo'), 'otra'),
    v_fecha, public._act_txt(p_datos, 'franja_sugerida'), public._act_txt(p_datos, 'lugar_sugerido'), v_zona,
    public._act_txt(p_datos, 'publico'), NULLIF(p_datos->>'interesados_aprox', '')::INTEGER,
    public._act_txt(p_datos, 'plan_sector'), public._act_txt(p_datos, 'plan_linea'),
    public._act_txt(p_datos, 'plan_programa'), public._act_txt(p_datos, 'plan_producto'))
  RETURNING * INTO fila;

  PERFORM public._avisar_validadores(fila);
  RETURN fila.id;
END;
$$;

-- ── aprobar_propuesta(id, datos) ─────────────────────────────
-- datos: los mismos de guardar_actividad (022). La actividad queda en la secretaría de la propuesta.
CREATE OR REPLACE FUNCTION public.aprobar_propuesta(p_id UUID, p_datos JSONB)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p        public.actividad_propuestas%ROWTYPE;
  nueva    UUID;
  v_enlace TEXT;
BEGIN
  SELECT * INTO p FROM public.actividad_propuestas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'propuesta_inexistente' USING ERRCODE = '22023';
  END IF;
  IF p.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'propuesta_resuelta' USING ERRCODE = '22023';
  END IF;
  IF NOT public._puede_publicar_actividad(p.dane, p.dependencia) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;

  -- guardar_actividad valida todo lo demás (y dispara el aviso a todos)
  nueva := public.guardar_actividad(NULL, p_datos || jsonb_build_object('dane', p.dane, 'dependencia', p.dependencia));
  v_enlace := '/interactuemos/actividades/' || nueva;

  UPDATE public.actividades SET propuesta = p.id, propuesta_por = p.autor_nombre WHERE id = nueva;
  UPDATE public.actividad_propuestas
     SET estado = 'aprobada', actividad = nueva, resuelta_por = auth.uid(), resuelta = NOW(),
         respuesta = public._act_txt(p_datos, 'respuesta')
   WHERE id = p.id;

  -- a quien propuso: su aviso propio en lugar del genérico de «actividad nueva»
  IF p.autor IS NOT NULL THEN
    DELETE FROM public.notificaciones WHERE usuario = p.autor AND tipo = 'actividad_nueva' AND enlace = v_enlace;
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    VALUES (p.autor, 'propuesta_aprobada',
            left('¡' || p.dependencia_nombre || ' aprobó tu propuesta «' || left(p.titulo, 100) || '»!', 200),
            'Ya está programada y publicada. Mira la fecha y el lugar.', v_enlace);
  END IF;

  RETURN nueva;
END;
$$;

-- ── rechazar_propuesta(id, respuesta) ────────────────────────
CREATE OR REPLACE FUNCTION public.rechazar_propuesta(p_id UUID, p_respuesta TEXT)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.actividad_propuestas%ROWTYPE;
  v_resp TEXT := NULLIF(trim(p_respuesta), '');
BEGIN
  SELECT * INTO p FROM public.actividad_propuestas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'propuesta_inexistente' USING ERRCODE = '22023';
  END IF;
  IF p.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'propuesta_resuelta' USING ERRCODE = '22023';
  END IF;
  IF NOT public._puede_publicar_actividad(p.dane, p.dependencia) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  -- quien propone merece saber por qué
  IF v_resp IS NULL OR char_length(v_resp) < 10 THEN
    RAISE EXCEPTION 'falta_respuesta' USING ERRCODE = '22023';
  END IF;

  UPDATE public.actividad_propuestas
     SET estado = 'rechazada', respuesta = left(v_resp, 1000), resuelta_por = auth.uid(), resuelta = NOW()
   WHERE id = p.id;

  IF p.autor IS NOT NULL THEN
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    VALUES (p.autor, 'propuesta_rechazada',
            left(p.dependencia_nombre || ' respondió tu propuesta «' || left(p.titulo, 100) || '»', 200),
            left(v_resp, 400), '/interactuemos/actividades/proponer');
  END IF;
END;
$$;

-- ── reasignar_propuesta(id, dependencia) ─────────────────────
CREATE OR REPLACE FUNCTION public.reasignar_propuesta(p_id UUID, p_dependencia TEXT)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p      public.actividad_propuestas%ROWTYPE;
  v_depn TEXT;
BEGIN
  SELECT * INTO p FROM public.actividad_propuestas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'propuesta_inexistente' USING ERRCODE = '22023';
  END IF;
  IF p.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'propuesta_resuelta' USING ERRCODE = '22023';
  END IF;
  IF NOT public._puede_publicar_actividad(p.dane, p.dependencia) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT r.nombre INTO v_depn FROM public.referencias r
   WHERE r.tipo = 'dependencia' AND r.dane = p.dane AND r.codigo = p_dependencia;
  IF v_depn IS NULL THEN
    RAISE EXCEPTION 'dependencia_inexistente' USING ERRCODE = '22023';
  END IF;

  UPDATE public.actividad_propuestas SET dependencia = p_dependencia, dependencia_nombre = v_depn
   WHERE id = p.id RETURNING * INTO p;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'propuesta.reasignar', 'actividad_propuesta', p.id::text,
          jsonb_build_object('a', p_dependencia));

  PERFORM public._avisar_validadores(p);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.proponer_actividad(JSONB)          FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.aprobar_propuesta(UUID, JSONB)     FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.rechazar_propuesta(UUID, TEXT)     FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reasignar_propuesta(UUID, TEXT)    FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.proponer_actividad(JSONB)          TO authenticated;
GRANT  EXECUTE ON FUNCTION public.aprobar_propuesta(UUID, JSONB)     TO authenticated;
GRANT  EXECUTE ON FUNCTION public.rechazar_propuesta(UUID, TEXT)     TO authenticated;
GRANT  EXECUTE ON FUNCTION public.reasignar_propuesta(UUID, TEXT)    TO authenticated;
