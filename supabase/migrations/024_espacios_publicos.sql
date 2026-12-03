-- ============================================================
-- 024_espacios_publicos.sql
-- «Interactuemos · Espacios públicos», fase E1 (docs/espacios-publicos/fase-1.md), paso 1 de 2.
-- Catálogo curado de los espacios públicos donde la ciudadanía puede organizar encuentros, a quién
-- sigue cada persona (un espacio o una zona) y la declaración de mayoría de edad de quien organiza.
--
--   espacios_publicos           catálogo (lectura pública; solo el admin lo edita)
--   seguimientos                espacios y zonas que sigue cada persona
--   profiles.mayor_edad_declarado  cuándo declaró la persona que es mayor de 18 años
--
--   admin_guardar_espacio(datos)   crea o edita un espacio (solo admin)
--   seguir(tipo, objeto)           sigue o deja de seguir un espacio o una zona
--   declarar_mayor_edad()          guarda la declaración de quien llama
--   admin_quitar_mayor_edad(uuid)  la borra (si se descubre que quien organiza es menor)
--
-- El catálogo de puntos del mapa (public/data/mapa/puntos/49.json) no sirve tal cual: tiene colegios
-- y sitios arqueológicos, y casi no tiene parques. La semilla de abajo es la lista curada; el admin
-- suma los que faltan (parques de barrio, miradores, senderos, canchas veredales) desde /admin/encuentros.
-- Requiere 013 (referencias, eventos), 016 (zonas de 05308) y 020. Correr antes de la 025.
-- ============================================================

-- ── espacios_publicos ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.espacios_publicos (
  id           TEXT        PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{3,60}$'),
  dane         TEXT        NOT NULL DEFAULT '05308' CHECK (dane ~ '^[0-9]{5}$'),
  nombre       TEXT        NOT NULL CHECK (char_length(nombre) BETWEEN 3 AND 140),
  tipo         TEXT        NOT NULL CHECK (tipo IN ('deportivo', 'cultural', 'parque', 'plaza', 'natural')),
  zona         TEXT        CHECK (zona IS NULL OR char_length(zona) BETWEEN 1 AND 80),   -- código de referencias
  direccion    TEXT        CHECK (direccion IS NULL OR char_length(direccion) BETWEEN 3 AND 200),
  lat          DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng          DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  capacidad    INTEGER     CHECK (capacidad IS NULL OR capacidad BETWEEN 2 AND 100000),
  -- secretaría responsable: hoy no da permisos; es el gancho para delegar la revisión (025)
  dependencia  TEXT        CHECK (dependencia IS NULL OR char_length(dependencia) BETWEEN 1 AND 80),
  activo       BOOLEAN     NOT NULL DEFAULT TRUE,
  creado       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS espacios_publicos_dane_idx ON public.espacios_publicos (dane, activo, tipo);

ALTER TABLE public.espacios_publicos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "espacios_publicos_select" ON public.espacios_publicos;
CREATE POLICY "espacios_publicos_select" ON public.espacios_publicos FOR SELECT TO anon
  USING (activo);
-- anon no tiene permiso sobre get_my_role(): por eso la política del admin va aparte
DROP POLICY IF EXISTS "espacios_publicos_select_auth" ON public.espacios_publicos;
CREATE POLICY "espacios_publicos_select_auth" ON public.espacios_publicos FOR SELECT TO authenticated
  USING (activo OR COALESCE(public.get_my_role(), '') = 'admin');

GRANT SELECT ON public.espacios_publicos TO anon, authenticated;

-- ── Semilla (lista curada; coordenadas del catálogo de puntos 49.json) ──
-- deportivo → INDER · cultural → Subsecretaría de Cultura · parque y plaza → Seguridad y Espacio Público
INSERT INTO public.espacios_publicos (id, nombre, tipo, zona, direccion, lat, lng, capacidad, dependencia) VALUES
  ('placa-inder-1',               'Placa Inder 1',                          'deportivo', NULL,                  NULL, 6.373245, -75.449660, NULL, 'inder'),
  ('placa-inder-2',               'Placa Inder 2',                          'deportivo', NULL,                  NULL, 6.373584, -75.449485, NULL, 'inder'),
  ('cancha-engramada-inder',      'Cancha engramada del Inder',             'deportivo', NULL,                  NULL, 6.373795, -75.450350, NULL, 'inder'),
  ('cancha-sintetica-inder',      'Cancha sintética del Inder',             'deportivo', NULL,                  NULL, 6.372498, -75.451555, NULL, 'inder'),
  ('coliseo-metropolitano',       'Coliseo Metropolitano de Girardota',     'deportivo', NULL,                  NULL, 6.372864, -75.451106, NULL, 'inder'),
  ('piscina-inder',               'Piscina del Inder',                      'deportivo', NULL,                  NULL, 6.374117, -75.451651, 60,   'inder'),
  ('pista-patinaje',              'Pista de patinaje',                      'deportivo', NULL,                  NULL, 6.373455, -75.451420, NULL, 'inder'),
  ('pista-bicicros',              'Pista de bicicrós',                      'deportivo', NULL,                  NULL, 6.371686, -75.452084, NULL, 'inder'),
  ('placa-aurelio-mejia',         'Placa del barrio Aurelio Mejía',         'deportivo', 'b-001',               NULL, 6.378710, -75.443609, NULL, 'inder'),
  ('cancha-sintetica-aurelio-mejia', 'Cancha sintética Aurelio Mejía',      'deportivo', 'b-001',               NULL, 6.378780, -75.443410, NULL, 'inder'),
  ('placa-montecarlo',            'Placa del barrio Montecarlo',            'deportivo', 'b-014',               NULL, 6.380360, -75.445171, NULL, 'inder'),
  ('placa-la-florida',            'Placa del barrio La Florida',            'deportivo', 'b-007',               NULL, 6.380854, -75.446397, NULL, 'inder'),
  ('placa-el-paraiso',            'Placa del barrio El Paraíso',            'deportivo', 'b-005',               NULL, 6.372996, -75.436967, NULL, 'inder'),
  ('placa-barrios-unidos',        'Placa de Barrios Unidos',                'deportivo', NULL,                  NULL, 6.375612, -75.441934, NULL, 'inder'),
  ('cancha-sintetica-barrios-unidos', 'Cancha sintética Barrios Unidos',    'deportivo', NULL,                  NULL, 6.375447, -75.441786, NULL, 'inder'),
  ('placa-juan-pablo-ii',         'Placa del barrio Juan Pablo II',         'deportivo', 'v-juan-cojo',         NULL, 6.369444, -75.446505, NULL, 'inder'),
  ('placa-altos-del-progreso',    'Placa del barrio Altos del Progreso',    'deportivo', 'v-el-barro',          NULL, 6.370041, -75.445936, NULL, 'inder'),
  ('cancha-ernesto-rua',          'Cancha deportiva Ernesto Rúa',           'deportivo', 'v-la-palma',          NULL, 6.408208, -75.428626, NULL, 'inder'),
  ('cancha-el-totumo',            'Cancha de El Totumo',                    'deportivo', 'v-el-totumo',         NULL, 6.375368, -75.453356, NULL, 'inder'),
  ('cancha-san-andres',           'Cancha de San Andrés',                   'deportivo', 'v-san-andres',        NULL, 6.396432, -75.439622, NULL, 'inder'),
  ('casa-de-cultura',             'Casa de la Cultura Pedrito Ruiz',        'cultural',  NULL,                  'Carrera 16 n.º 11-37', 6.375209, -75.449509, NULL, 'sub_cul'),
  ('biblioteca-publica',          'Biblioteca Pública Alberto Aguirre Ceballos', 'cultural', NULL,              'Carrera 14 n.º 7-39',  6.376154, -75.446129, NULL, 'sub_cul'),
  ('escuela-de-musica',           'Escuela de Música de Girardota',         'cultural',  NULL,                  NULL, 6.379495, -75.444229, NULL, 'sub_cul'),
  ('parque-principal',            'Parque principal',                       'parque',    'b-002',               NULL, 6.377290, -75.446403, NULL, 'sub_seg'),
  ('parque-educativo-innova',     'Parque educativo Innova',                'parque',    NULL,                  'Carrera 16 n.º 12-01', 6.375112, -75.449804, NULL, 'sub_seg'),
  ('plaza-de-mercado',            'Plaza de mercado',                       'plaza',     'b-002',               NULL, 6.3780336, -75.4454482, NULL, 'sub_seg')
ON CONFLICT (id) DO NOTHING;   -- no pisa lo que el admin ya haya corregido

-- ── admin_guardar_espacio(datos) ─────────────────────────────
-- datos: { id, nombre, tipo, zona, direccion, lat, lng, capacidad, dependencia, activo }
-- Si el id no existe lo crea; si existe lo actualiza. Devuelve el id.
CREATE OR REPLACE FUNCTION public.admin_guardar_espacio(p_datos JSONB)
RETURNS TEXT
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id   TEXT := lower(NULLIF(trim(p_datos->>'id'), ''));
  v_zona TEXT := NULLIF(trim(p_datos->>'zona'), '');
  v_dep  TEXT := NULLIF(trim(p_datos->>'dependencia'), '');
BEGIN
  IF COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'solo_admin' USING ERRCODE = '42501';
  END IF;
  IF v_id IS NULL OR v_id !~ '^[a-z0-9-]{3,60}$' THEN
    RAISE EXCEPTION 'id_invalido' USING ERRCODE = '22023';
  END IF;
  IF v_zona IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.referencias r WHERE r.tipo = 'zona' AND r.dane = '05308' AND r.codigo = v_zona
  ) THEN
    RAISE EXCEPTION 'zona_inexistente' USING ERRCODE = '22023';
  END IF;
  IF v_dep IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.referencias r WHERE r.tipo = 'dependencia' AND r.dane = '05308' AND r.codigo = v_dep
  ) THEN
    RAISE EXCEPTION 'dependencia_inexistente' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.espacios_publicos (id, nombre, tipo, zona, direccion, lat, lng, capacidad, dependencia, activo)
  VALUES (v_id, trim(p_datos->>'nombre'), p_datos->>'tipo', v_zona, NULLIF(trim(p_datos->>'direccion'), ''),
          (p_datos->>'lat')::DOUBLE PRECISION, (p_datos->>'lng')::DOUBLE PRECISION,
          NULLIF(p_datos->>'capacidad', '')::INTEGER, v_dep, COALESCE((p_datos->>'activo')::BOOLEAN, TRUE))
  ON CONFLICT (id) DO UPDATE SET
    nombre = EXCLUDED.nombre, tipo = EXCLUDED.tipo, zona = EXCLUDED.zona, direccion = EXCLUDED.direccion,
    lat = EXCLUDED.lat, lng = EXCLUDED.lng, capacidad = EXCLUDED.capacidad, dependencia = EXCLUDED.dependencia,
    activo = EXCLUDED.activo, actualizado = NOW();

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'espacio.guardar', 'espacio_publico', v_id, p_datos);
  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_guardar_espacio(JSONB) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_guardar_espacio(JSONB) TO authenticated;

-- ── seguimientos ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.seguimientos (
  usuario  UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo     TEXT        NOT NULL CHECK (tipo IN ('espacio', 'zona')),
  objeto   TEXT        NOT NULL CHECK (char_length(objeto) BETWEEN 1 AND 80),
  creado   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (usuario, tipo, objeto)
);

CREATE INDEX IF NOT EXISTS seguimientos_objeto_idx ON public.seguimientos (tipo, objeto);

ALTER TABLE public.seguimientos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seguimientos_select_propios" ON public.seguimientos;
CREATE POLICY "seguimientos_select_propios" ON public.seguimientos FOR SELECT TO authenticated
  USING (usuario = (SELECT auth.uid()));

GRANT SELECT ON public.seguimientos TO authenticated;

-- Evento del juego: seguir un espacio (uno por espacio; lo emite la base)
INSERT INTO public.tipos_evento (tipo, origen, objeto_tipo, tope_diario, descripcion) VALUES
  ('espacio_seguido', 'servidor', NULL, NULL, 'Siguió un espacio público (objeto = id del espacio)')
ON CONFLICT (tipo) DO UPDATE SET
  origen = EXCLUDED.origen, objeto_tipo = EXCLUDED.objeto_tipo,
  tope_diario = EXCLUDED.tope_diario, descripcion = EXCLUDED.descripcion;

-- ── seguir(tipo, objeto) ─────────────────────────────────────
-- Alterna: si ya lo seguía, deja de seguirlo. Devuelve TRUE si quedó siguiéndolo.
CREATE OR REPLACE FUNCTION public.seguir(p_tipo TEXT, p_objeto TEXT)
RETURNS BOOLEAN
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yo UUID := auth.uid();
BEGIN
  IF yo IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  IF p_tipo = 'espacio' THEN
    IF NOT EXISTS (SELECT 1 FROM public.espacios_publicos WHERE id = p_objeto AND activo) THEN
      RAISE EXCEPTION 'espacio_inexistente' USING ERRCODE = '22023';
    END IF;
  ELSIF p_tipo = 'zona' THEN
    IF NOT EXISTS (SELECT 1 FROM public.referencias WHERE tipo = 'zona' AND codigo = p_objeto) THEN
      RAISE EXCEPTION 'zona_inexistente' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'tipo_invalido' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.seguimientos WHERE usuario = yo AND tipo = p_tipo AND objeto = p_objeto;
  IF FOUND THEN
    RETURN FALSE;
  END IF;

  IF (SELECT COUNT(*) FROM public.seguimientos WHERE usuario = yo) >= 100 THEN
    RAISE EXCEPTION 'limite_seguimientos' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.seguimientos (usuario, tipo, objeto) VALUES (yo, p_tipo, p_objeto);

  -- la clave única de eventos es por día: se revisa que nunca antes lo haya seguido
  IF p_tipo = 'espacio' AND NOT EXISTS (
    SELECT 1 FROM public.eventos WHERE user_id = yo AND tipo = 'espacio_seguido' AND objeto = p_objeto
  ) THEN
    PERFORM public._registrar_evento_interno(yo, 'espacio_seguido', p_objeto);
  END IF;
  RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seguir(TEXT, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.seguir(TEXT, TEXT) TO authenticated;

-- ── Mayoría de edad declarada ────────────────────────────────
-- El perfil no guarda fecha de nacimiento. Quien organiza un encuentro declara una vez que es mayor
-- de 18 años; aquí queda cuándo. El cliente no la escribe directo: solo declarar_mayor_edad() (que
-- marca la transacción) o un admin.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS mayor_edad_declarado TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.proteger_mayor_edad()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SET search_path = public
AS $$
BEGIN
  IF NEW.mayor_edad_declarado IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.mayor_edad_declarado END)
     AND auth.uid() IS NOT NULL
     AND COALESCE(public.get_my_role(), '') <> 'admin'
     AND COALESCE(current_setting('recuapp.declarar_edad', TRUE), '') <> '1' THEN
    NEW.mayor_edad_declarado := CASE WHEN TG_OP = 'UPDATE' THEN OLD.mayor_edad_declarado END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS proteger_mayor_edad ON public.profiles;
CREATE TRIGGER proteger_mayor_edad
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_mayor_edad();

CREATE OR REPLACE FUNCTION public.declarar_mayor_edad()
RETURNS TIMESTAMPTZ
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('recuapp.declarar_edad', '1', TRUE);
  UPDATE public.profiles SET mayor_edad_declarado = COALESCE(mayor_edad_declarado, NOW())
   WHERE id = auth.uid()
  RETURNING mayor_edad_declarado INTO v;
  PERFORM set_config('recuapp.declarar_edad', '', TRUE);
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_quitar_mayor_edad(p_usuario UUID)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'solo_admin' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET mayor_edad_declarado = NULL WHERE id = p_usuario;
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'perfil.quitar_mayor_edad', 'profile', p_usuario::TEXT, '{}'::jsonb);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.proteger_mayor_edad()            FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.declarar_mayor_edad()            FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_quitar_mayor_edad(UUID)    FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.declarar_mayor_edad()            TO authenticated;
GRANT  EXECUTE ON FUNCTION public.admin_quitar_mayor_edad(UUID)    TO authenticated;
