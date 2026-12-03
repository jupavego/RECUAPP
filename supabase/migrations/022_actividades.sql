-- ============================================================
-- 022_actividades.sql
-- «Interactuemos · Actividades»: cada secretaría publica sus actividades (talleres, jornadas, encuentros,
-- eventos…) con fecha, hora y lugar, y si quiere las relaciona con el plan de desarrollo, igual que las
-- conversaciones de los foros (019). Quedan en un muro público y se avisa a todas las personas con cuenta.
--
--   actividades           lo publicado por cada dependencia (dane + código de referencias)
--   actividad_intereses   «Me interesa»: uno por persona y actividad
--
-- Quién publica: un admin (para cualquier dependencia) o un funcionario para la suya (profiles.dependencia,
-- que solo asigna un admin, 013). Nadie escribe directo en las tablas: todo pasa por funciones.
--
--   guardar_actividad(id, datos)          crea (id NULL) o edita; datos es un objeto JSON (ver abajo)
--   cambiar_estado_actividad(id, estado)  publicada ↔ cancelada (quien publica); oculta (solo admin)
--   interes_actividad(id)                 pone o quita el «Me interesa» de quien llama
--
-- Avisos (tabla notificaciones, 020):
--   · actividad nueva          → todas las personas con cuenta, salvo quien la publica
--   · cambia fecha o lugar     → quienes marcaron «Me interesa»
--   · se cancela               → quienes marcaron «Me interesa»
-- Requiere 013 (referencias, rol funcionario), 016 (referencias de 05308), 018 (_foro_autor) y 020.
-- ============================================================

-- ── actividades ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.actividades (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  dane                TEXT        NOT NULL CHECK (dane ~ '^[0-9]{5}$'),
  dependencia         TEXT        NOT NULL CHECK (char_length(dependencia) BETWEEN 1 AND 80),
  dependencia_nombre  TEXT        NOT NULL CHECK (char_length(dependencia_nombre) BETWEEN 1 AND 300),
  autor               UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  autor_nombre        TEXT        NOT NULL CHECK (char_length(autor_nombre) BETWEEN 1 AND 120),

  titulo              TEXT        NOT NULL CHECK (char_length(titulo) BETWEEN 5 AND 140),
  descripcion         TEXT        NOT NULL CHECK (char_length(descripcion) BETWEEN 10 AND 4000),
  tipo                TEXT        NOT NULL CHECK (tipo IN ('taller', 'jornada', 'encuentro', 'cultural', 'deportiva',
                                                           'capacitacion', 'convocatoria', 'feria', 'otra')),

  inicio              TIMESTAMPTZ NOT NULL,
  fin                 TIMESTAMPTZ CHECK (fin IS NULL OR fin > inicio),

  -- dónde: un espacio del catálogo de lugares públicos, una dirección, o en línea
  modalidad           TEXT        NOT NULL DEFAULT 'presencial' CHECK (modalidad IN ('presencial', 'virtual', 'mixta')),
  lugar               TEXT        CHECK (lugar IS NULL OR char_length(lugar) BETWEEN 2 AND 200),      -- nombre del espacio
  direccion           TEXT        CHECK (direccion IS NULL OR char_length(direccion) BETWEEN 3 AND 200),
  zona                TEXT        CHECK (zona IS NULL OR char_length(zona) BETWEEN 1 AND 80),         -- código de referencias (barrio/vereda)
  lat                 DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  lng                 DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  enlace_virtual      TEXT        CHECK (enlace_virtual IS NULL OR (enlace_virtual ~ '^https://' AND char_length(enlace_virtual) <= 300)),

  -- datos de servicio
  publico             TEXT        CHECK (publico IS NULL OR char_length(publico) <= 160),             -- a quién va dirigida
  cupos               INTEGER     CHECK (cupos IS NULL OR cupos BETWEEN 1 AND 100000),
  costo               TEXT        CHECK (costo IS NULL OR char_length(costo) <= 80),                  -- NULL = gratis
  inscripcion         TEXT        CHECK (inscripcion IS NULL OR char_length(inscripcion) <= 300),     -- cómo inscribirse
  inscripcion_url     TEXT        CHECK (inscripcion_url IS NULL OR (inscripcion_url ~ '^https://' AND char_length(inscripcion_url) <= 300)),
  contacto            TEXT        CHECK (contacto IS NULL OR char_length(contacto) <= 200),
  requisitos          TEXT        CHECK (requisitos IS NULL OR char_length(requisitos) <= 600),       -- qué llevar

  -- relación con el plan de desarrollo (mismos códigos que foro_hilos, 019)
  plan_sector         TEXT        CHECK (plan_sector   IS NULL OR plan_sector   ~ '^[A-Za-z0-9.-]{1,20}$'),
  plan_linea          TEXT        CHECK (plan_linea    IS NULL OR plan_linea    ~ '^[A-Za-z0-9.-]{1,20}$'),
  plan_programa       TEXT        CHECK (plan_programa IS NULL OR plan_programa ~ '^[A-Za-z0-9.-]{1,20}$'),
  plan_producto       TEXT        CHECK (plan_producto IS NULL OR plan_producto ~ '^[A-Za-z0-9.-]{1,20}$'),

  estado              TEXT        NOT NULL DEFAULT 'publicada' CHECK (estado IN ('publicada', 'cancelada', 'oculta')),
  interesados         INTEGER     NOT NULL DEFAULT 0,
  creado              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CHECK (modalidad = 'virtual' OR lugar IS NOT NULL OR direccion IS NOT NULL),
  CHECK (modalidad = 'presencial' OR enlace_virtual IS NOT NULL),
  CHECK ((lat IS NULL) = (lng IS NULL))
);

CREATE INDEX IF NOT EXISTS actividades_inicio_idx ON public.actividades (estado, inicio);
CREATE INDEX IF NOT EXISTS actividades_dep_idx    ON public.actividades (dane, dependencia, inicio DESC);
CREATE INDEX IF NOT EXISTS actividades_autor_idx  ON public.actividades (autor, creado DESC);

-- ── actividad_intereses ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.actividad_intereses (
  actividad  UUID        NOT NULL REFERENCES public.actividades(id) ON DELETE CASCADE,
  usuario    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  creado     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actividad, usuario)
);

CREATE INDEX IF NOT EXISTS actividad_intereses_usuario_idx ON public.actividad_intereses (usuario);

-- ── _puede_publicar_actividad(dane, dependencia) — interna ───
-- Admin: cualquiera. Funcionario: solo su dependencia y su municipio.
CREATE OR REPLACE FUNCTION public._puede_publicar_actividad(p_dane TEXT, p_dep TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role::TEXT = 'admin'
           OR (p.role::TEXT = 'funcionario' AND p.dependencia = p_dep AND COALESCE(p.dane, p_dane) = p_dane))
  );
$$;

REVOKE EXECUTE ON FUNCTION public._puede_publicar_actividad(TEXT, TEXT) FROM PUBLIC;
-- el cliente la usa para mostrar u ocultar el botón «Publicar actividad» (la base vuelve a validar al guardar).
-- anon también la necesita: la política de lectura de actividades la llama, y sin permiso la consulta entera
-- falla (42501). Para quien no tiene sesión siempre devuelve FALSE.
GRANT  EXECUTE ON FUNCTION public._puede_publicar_actividad(TEXT, TEXT) TO anon, authenticated;

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.actividades         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.actividad_intereses ENABLE ROW LEVEL SECURITY;

-- El público ve lo publicado y lo cancelado (para que nadie llegue a una actividad que ya no va).
-- Lo oculto lo ven el admin y la dependencia que lo publicó.
DROP POLICY IF EXISTS "actividades_select" ON public.actividades;
CREATE POLICY "actividades_select" ON public.actividades FOR SELECT TO anon, authenticated
  USING (estado IN ('publicada', 'cancelada')
         OR (auth.uid() IS NOT NULL AND public._puede_publicar_actividad(dane, dependencia)));

DROP POLICY IF EXISTS "actividad_intereses_select_propios" ON public.actividad_intereses;
CREATE POLICY "actividad_intereses_select_propios" ON public.actividad_intereses FOR SELECT TO authenticated
  USING (usuario = (SELECT auth.uid()));

-- Permisos explícitos (proyecto nuevo de Supabase, ver 008). El uuid del autor no se expone a anon.
GRANT SELECT (id, dane, dependencia, dependencia_nombre, autor_nombre, titulo, descripcion, tipo, inicio, fin,
              modalidad, lugar, direccion, zona, lat, lng, enlace_virtual, publico, cupos, costo, inscripcion,
              inscripcion_url, contacto, requisitos, plan_sector, plan_linea, plan_programa, plan_producto,
              estado, interesados, creado, actualizado)
  ON public.actividades TO anon;
GRANT SELECT ON public.actividades         TO authenticated;
GRANT SELECT ON public.actividad_intereses TO authenticated;

-- ── _act_txt(datos, clave) — interna ────────────────────────
-- Texto recortado de un campo del JSON; vacío → NULL.
CREATE OR REPLACE FUNCTION public._act_txt(p JSONB, k TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$ SELECT NULLIF(trim(p->>k), '') $$;

REVOKE EXECUTE ON FUNCTION public._act_txt(JSONB, TEXT) FROM PUBLIC, anon, authenticated;

-- ── guardar_actividad(id, datos) ─────────────────────────────
-- datos: { dane, dependencia, titulo, descripcion, tipo, inicio, fin, modalidad, lugar, direccion, zona,
--          lat, lng, enlace_virtual, publico, cupos, costo, inscripcion, inscripcion_url, contacto,
--          requisitos, plan_sector, plan_linea, plan_programa, plan_producto }
-- Límite: 20 actividades nuevas por persona al día. Devuelve el id.
CREATE OR REPLACE FUNCTION public.guardar_actividad(p_id UUID, p_datos JSONB)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nombre   TEXT := public._foro_autor();      -- falla si no hay sesión
  v_dane   TEXT := COALESCE(public._act_txt(p_datos, 'dane'), '05308');
  v_dep    TEXT := public._act_txt(p_datos, 'dependencia');
  v_depn   TEXT;
  v_zona   TEXT := public._act_txt(p_datos, 'zona');
  v_inicio TIMESTAMPTZ;
  v_fin    TIMESTAMPTZ;
  v_lat    DOUBLE PRECISION := NULLIF(p_datos->>'lat', '')::DOUBLE PRECISION;
  v_lng    DOUBLE PRECISION := NULLIF(p_datos->>'lng', '')::DOUBLE PRECISION;
  antes    public.actividades%ROWTYPE;
  nuevo    UUID;
BEGIN
  SELECT r.nombre INTO v_depn FROM public.referencias r
   WHERE r.tipo = 'dependencia' AND r.dane = v_dane AND r.codigo = v_dep;
  IF v_depn IS NULL THEN
    RAISE EXCEPTION 'dependencia_inexistente' USING ERRCODE = '22023';
  END IF;

  IF NOT public._puede_publicar_actividad(v_dane, v_dep) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;

  IF v_zona IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.referencias r WHERE r.tipo = 'zona' AND r.dane = v_dane AND r.codigo = v_zona
  ) THEN
    RAISE EXCEPTION 'zona_inexistente' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_inicio := (p_datos->>'inicio')::TIMESTAMPTZ;
    v_fin    := NULLIF(p_datos->>'fin', '')::TIMESTAMPTZ;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'fecha_invalida' USING ERRCODE = '22023';
  END;
  IF v_inicio IS NULL THEN
    RAISE EXCEPTION 'fecha_invalida' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    -- una actividad nueva no puede empezar en el pasado (con una hora de gracia)
    IF v_inicio < NOW() - INTERVAL '1 hour' THEN
      RAISE EXCEPTION 'fecha_pasada' USING ERRCODE = '22023';
    END IF;
    IF (SELECT COUNT(*) FROM public.actividades
        WHERE autor = auth.uid() AND creado > NOW() - INTERVAL '1 day') >= 20 THEN
      RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
    END IF;

    INSERT INTO public.actividades (
      dane, dependencia, dependencia_nombre, autor, autor_nombre, titulo, descripcion, tipo, inicio, fin,
      modalidad, lugar, direccion, zona, lat, lng, enlace_virtual, publico, cupos, costo, inscripcion,
      inscripcion_url, contacto, requisitos, plan_sector, plan_linea, plan_programa, plan_producto)
    VALUES (
      v_dane, v_dep, v_depn, auth.uid(), nombre,
      public._act_txt(p_datos, 'titulo'), public._act_txt(p_datos, 'descripcion'),
      COALESCE(public._act_txt(p_datos, 'tipo'), 'otra'), v_inicio, v_fin,
      COALESCE(public._act_txt(p_datos, 'modalidad'), 'presencial'),
      public._act_txt(p_datos, 'lugar'), public._act_txt(p_datos, 'direccion'), v_zona, v_lat, v_lng,
      public._act_txt(p_datos, 'enlace_virtual'), public._act_txt(p_datos, 'publico'),
      NULLIF(p_datos->>'cupos', '')::INTEGER, public._act_txt(p_datos, 'costo'),
      public._act_txt(p_datos, 'inscripcion'), public._act_txt(p_datos, 'inscripcion_url'),
      public._act_txt(p_datos, 'contacto'), public._act_txt(p_datos, 'requisitos'),
      public._act_txt(p_datos, 'plan_sector'), public._act_txt(p_datos, 'plan_linea'),
      public._act_txt(p_datos, 'plan_programa'), public._act_txt(p_datos, 'plan_producto'))
    RETURNING id INTO nuevo;
    RETURN nuevo;
  END IF;

  -- edición: quien puede publicar por la dependencia ORIGINAL (no se puede «mudar» una actividad ajena)
  SELECT * INTO antes FROM public.actividades WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF NOT public._puede_publicar_actividad(antes.dane, antes.dependencia) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;

  UPDATE public.actividades SET
    dependencia = v_dep, dependencia_nombre = v_depn,
    titulo = public._act_txt(p_datos, 'titulo'), descripcion = public._act_txt(p_datos, 'descripcion'),
    tipo = COALESCE(public._act_txt(p_datos, 'tipo'), 'otra'), inicio = v_inicio, fin = v_fin,
    modalidad = COALESCE(public._act_txt(p_datos, 'modalidad'), 'presencial'),
    lugar = public._act_txt(p_datos, 'lugar'), direccion = public._act_txt(p_datos, 'direccion'),
    zona = v_zona, lat = v_lat, lng = v_lng,
    enlace_virtual = public._act_txt(p_datos, 'enlace_virtual'), publico = public._act_txt(p_datos, 'publico'),
    cupos = NULLIF(p_datos->>'cupos', '')::INTEGER, costo = public._act_txt(p_datos, 'costo'),
    inscripcion = public._act_txt(p_datos, 'inscripcion'), inscripcion_url = public._act_txt(p_datos, 'inscripcion_url'),
    contacto = public._act_txt(p_datos, 'contacto'), requisitos = public._act_txt(p_datos, 'requisitos'),
    plan_sector = public._act_txt(p_datos, 'plan_sector'), plan_linea = public._act_txt(p_datos, 'plan_linea'),
    plan_programa = public._act_txt(p_datos, 'plan_programa'), plan_producto = public._act_txt(p_datos, 'plan_producto'),
    actualizado = NOW()
  WHERE id = p_id;

  RETURN p_id;
END;
$$;

-- ── cambiar_estado_actividad(id, estado) ─────────────────────
CREATE OR REPLACE FUNCTION public.cambiar_estado_actividad(p_id UUID, p_estado TEXT)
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
  SELECT * INTO a FROM public.actividades WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;
  IF p_estado NOT IN ('publicada', 'cancelada', 'oculta') THEN
    RAISE EXCEPTION 'estado_invalido' USING ERRCODE = '22023';
  END IF;
  -- ocultar (o sacar de oculta) es moderación: solo admin
  IF (p_estado = 'oculta' OR a.estado = 'oculta') AND COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'solo_admin' USING ERRCODE = '42501';
  END IF;
  IF NOT public._puede_publicar_actividad(a.dane, a.dependencia) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;

  UPDATE public.actividades SET estado = p_estado, actualizado = NOW() WHERE id = p_id;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'actividad.estado', 'actividad', p_id::text,
          jsonb_build_object('antes', a.estado, 'despues', p_estado));
END;
$$;

-- ── interes_actividad(id) ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.interes_actividad(p_id UUID)
RETURNS TABLE (interesados INTEGER, interesado BOOLEAN)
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
  IF NOT EXISTS (SELECT 1 FROM public.actividades WHERE id = p_id AND estado = 'publicada') THEN
    RAISE EXCEPTION 'actividad_inexistente' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.actividad_intereses i WHERE i.actividad = p_id AND i.usuario = yo) THEN
    DELETE FROM public.actividad_intereses i WHERE i.actividad = p_id AND i.usuario = yo;
    UPDATE public.actividades a SET interesados = GREATEST(a.interesados - 1, 0) WHERE a.id = p_id;
    interesado := FALSE;
  ELSE
    INSERT INTO public.actividad_intereses (actividad, usuario) VALUES (p_id, yo);
    UPDATE public.actividades a SET interesados = a.interesados + 1 WHERE a.id = p_id;
    interesado := TRUE;
  END IF;

  SELECT a.interesados INTO interesados FROM public.actividades a WHERE a.id = p_id;
  RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guardar_actividad(UUID, JSONB)         FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cambiar_estado_actividad(UUID, TEXT)   FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.interes_actividad(UUID)                FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.guardar_actividad(UUID, JSONB)         TO authenticated;
GRANT  EXECUTE ON FUNCTION public.cambiar_estado_actividad(UUID, TEXT)   TO authenticated;
GRANT  EXECUTE ON FUNCTION public.interes_actividad(UUID)                TO authenticated;

-- ── Avisos ───────────────────────────────────────────────────
-- Fecha legible en hora de Colombia para el texto del aviso: «sáb 13 dic, 9:00 a. m.»
CREATE OR REPLACE FUNCTION public._act_cuando(t TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  SELECT (ARRAY['dom','lun','mar','mié','jue','vie','sáb'])[EXTRACT(DOW FROM t AT TIME ZONE 'America/Bogota')::INT + 1]
         || ' ' || EXTRACT(DAY FROM t AT TIME ZONE 'America/Bogota')::INT || ' '
         || (ARRAY['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[EXTRACT(MONTH FROM t AT TIME ZONE 'America/Bogota')::INT]
         || ', ' || ltrim(to_char(t AT TIME ZONE 'America/Bogota', 'HH12:MI'), '0')
         || CASE WHEN EXTRACT(HOUR FROM t AT TIME ZONE 'America/Bogota') < 12 THEN ' a. m.' ELSE ' p. m.' END
$$;

REVOKE EXECUTE ON FUNCTION public._act_cuando(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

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
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'publicada' THEN RETURN NEW; END IF;
    -- a todas las personas con cuenta, salvo quien publica
    INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
    SELECT p.id, 'actividad_nueva',
           left(NEW.dependencia_nombre || ' te invita: «' || left(NEW.titulo, 120) || '»', 200),
           left(public._act_cuando(NEW.inicio) || CASE WHEN v_donde <> '' THEN ' · ' || v_donde ELSE '' END, 400),
           v_enlace
      FROM public.profiles p
     WHERE p.id IS DISTINCT FROM NEW.autor;
    RETURN NEW;
  END IF;

  -- UPDATE: solo avisa a quienes marcaron «Me interesa»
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

REVOKE EXECUTE ON FUNCTION public.avisar_actividad() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS actividades_avisar ON public.actividades;
CREATE TRIGGER actividades_avisar
  AFTER INSERT OR UPDATE OF estado, inicio, lugar, direccion, modalidad ON public.actividades
  FOR EACH ROW EXECUTE FUNCTION public.avisar_actividad();
