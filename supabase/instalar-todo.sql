-- GENERADO: une supabase/migrations/001..010 en orden para pegarlo de una vez en Dashboard → SQL Editor.
-- No lo edites: cambia las migraciones y vuelve a generarlo.

-- >>>>>>>> supabase/migrations/001_schema.sql
-- ============================================================
-- 001_schema.sql
-- Esquema base del lienzo: roles, perfiles y bitácora de auditoría.
-- Ejecutar primero (Supabase Dashboard → SQL Editor, o `supabase db push`).
-- ============================================================

-- ── Roles ────────────────────────────────────────────────────
-- Para añadir roles: ALTER TYPE user_role ADD VALUE 'nuevo_rol';
-- y actualiza UserRole en src/app/core/models/profile.model.ts
-- y ROLE_ROUTES en src/app/core/services/auth.service.ts.
CREATE TYPE public.user_role AS ENUM ('user', 'admin');

-- ── profiles ─────────────────────────────────────────────────
-- Extiende auth.users con los datos del perfil. La fila se crea sola
-- por trigger al registrarse un usuario (ver 002_functions_triggers.sql).
CREATE TABLE IF NOT EXISTS public.profiles (
  id          UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role        public.user_role NOT NULL DEFAULT 'user',
  full_name   TEXT,
  avatar_url  TEXT,
  phone       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- ── audit_logs ───────────────────────────────────────────────
-- Trazabilidad de acciones privilegiadas (cambios de rol, etc.).
-- OWASP A09: sin bitácora un incidente no se puede reconstruir.
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  action      TEXT        NOT NULL,   -- ej: 'profile.role_change'
  entity_type TEXT        NOT NULL,   -- ej: 'profile'
  entity_id   TEXT,                   -- PK del registro afectado
  metadata    JSONB,                  -- valores anteriores/nuevos, etc.
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_logs_actor_idx  ON public.audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON public.audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS audit_logs_time_idx   ON public.audit_logs (created_at DESC);

-- >>>>>>>> supabase/migrations/002_functions_triggers.sql
-- ============================================================
-- 002_functions_triggers.sql
-- Funciones helper y triggers de seguridad.
-- ============================================================

-- ── get_my_role() ────────────────────────────────────────────
-- Rol del usuario autenticado, leído en vivo desde profiles.
-- SECURITY DEFINER evita la recursión infinita de RLS (la policy de
-- profiles puede llamarla sin disparar de nuevo la policy de profiles)
-- y, a diferencia de leer el JWT, un cambio de rol aplica de inmediato.
-- search_path fijo: evita ataques de search_path injection.
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::text FROM public.profiles WHERE id = auth.uid();
$$;

-- ── handle_new_user ──────────────────────────────────────────
-- Crea el perfil al registrarse. SEC: el rol NUNCA se lee de
-- raw_user_meta_data — lo controla el cliente, y quien llame a la API de
-- Auth con data:{role:'admin'} se haría administrador (OWASP A01).
-- Todo registro nace como 'user'; el primer admin se asigna a mano
-- (ver seed.sql) y los demás los promueve un admin.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, role, full_name)
  VALUES (
    NEW.id,
    'user',
    NEW.raw_user_meta_data ->> 'full_name'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ── protect_profile_role ─────────────────────────────────────
-- Las policies RLS dejan que cada usuario actualice SU fila de profiles
-- (nombre, teléfono, avatar). Sin este trigger también podría hacer
-- UPDATE profiles SET role = 'admin' sobre sí mismo.
-- Solo un admin autenticado puede cambiar roles. Con auth.uid() NULL
-- (SQL Editor, service_role, migraciones) se permite: así se crea el
-- primer admin.
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     AND auth.uid() IS NOT NULL
     AND COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'Solo un administrador puede cambiar roles'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_role ON public.profiles;
CREATE TRIGGER protect_profile_role
  BEFORE UPDATE OF role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

-- ── audit_profile_role_change ────────────────────────────────
-- Deja rastro de cada cambio de rol en audit_logs.
CREATE OR REPLACE FUNCTION public.audit_profile_role_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      auth.uid(),
      'profile.role_change',
      'profile',
      NEW.id::text,
      jsonb_build_object('from', OLD.role, 'to', NEW.role)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS audit_profile_role_change ON public.profiles;
CREATE TRIGGER audit_profile_role_change
  AFTER UPDATE OF role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_profile_role_change();

-- ── set_updated_at ───────────────────────────────────────────
-- Genérico: manténlo en cada tabla con columna updated_at.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- >>>>>>>> supabase/migrations/003_rls_policies.sql
-- ============================================================
-- 003_rls_policies.sql
-- Row Level Security de las tablas base.
-- Regla de oro: TODA tabla nueva en public.* nace con
--   ALTER TABLE ... ENABLE ROW LEVEL SECURITY
-- y sus policies. Sin policies, nadie (salvo service_role) accede.
-- (select ...) alrededor de get_my_role()/auth.uid() hace que Postgres
-- lo evalúe una vez por consulta en lugar de una vez por fila.
-- ============================================================

ALTER TABLE public.profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ── profiles ─────────────────────────────────────────────────
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR (SELECT public.get_my_role()) = 'admin'
  );

-- INSERT: el trigger handle_new_user ya crea la fila. Esta policy solo
-- cubre el fallback de SessionService (OAuth sin perfil) y obliga rol 'user'.
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id AND role = 'user');

-- UPDATE: cada quien su fila; el admin cualquiera. El cambio de `role`
-- lo restringe el trigger protect_profile_role.
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR (SELECT public.get_my_role()) = 'admin'
  )
  WITH CHECK (
    (SELECT auth.uid()) = id
    OR (SELECT public.get_my_role()) = 'admin'
  );

-- DELETE: sin policy → nadie desde el cliente (solo service_role / dashboard).

-- ── audit_logs ───────────────────────────────────────────────
-- Solo admins leen. Inserta la base (triggers SECURITY DEFINER) o el
-- propio usuario a su nombre. Sin policies UPDATE/DELETE → inmutable.
DROP POLICY IF EXISTS "audit_logs_admin_select" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_select"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "audit_logs_insert_self" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_self"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (actor_id = (SELECT auth.uid()));

-- >>>>>>>> supabase/migrations/004_storage.sql
-- ============================================================
-- 004_storage.sql
-- Buckets de Storage con límites aplicados EN EL SERVIDOR.
-- La validación del navegador (storage.service.ts) es comodidad, no
-- seguridad: cualquiera puede llamar a la Storage API directamente.
-- file_size_limit y allowed_mime_types los impone Supabase antes de RLS.
--
-- Convención de rutas: {userId}/{archivo}  → la policy compara el primer
-- segmento con auth.uid().
-- ============================================================

-- avatars: fotos de perfil — lectura pública
-- uploads: archivos de usuario — PRIVADO (solo dueño y admin; usa
--          createSignedUrl en lugar de getPublicUrl para mostrarlos)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', TRUE,  5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('uploads', 'uploads', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "avatars_select_public" ON storage.objects;
DROP POLICY IF EXISTS "avatars_insert_own"    ON storage.objects;
DROP POLICY IF EXISTS "avatars_update_own"    ON storage.objects;
DROP POLICY IF EXISTS "avatars_delete_own"    ON storage.objects;
DROP POLICY IF EXISTS "uploads_select"        ON storage.objects;
DROP POLICY IF EXISTS "uploads_insert_own"    ON storage.objects;
DROP POLICY IF EXISTS "uploads_update_own"    ON storage.objects;
DROP POLICY IF EXISTS "uploads_delete"        ON storage.objects;

-- ── avatars ──────────────────────────────────────────────────
CREATE POLICY "avatars_select_public"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

CREATE POLICY "avatars_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

CREATE POLICY "avatars_update_own"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

CREATE POLICY "avatars_delete_own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

-- ── uploads (privado) ────────────────────────────────────────
CREATE POLICY "uploads_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'uploads'
    AND (
      (SELECT auth.uid())::text = (storage.foldername(name))[1]
      OR (SELECT public.get_my_role()) = 'admin'
    )
  );

CREATE POLICY "uploads_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'uploads'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

CREATE POLICY "uploads_update_own"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'uploads'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

CREATE POLICY "uploads_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'uploads'
    AND (
      (SELECT auth.uid())::text = (storage.foldername(name))[1]
      OR (SELECT public.get_my_role()) = 'admin'
    )
  );

-- >>>>>>>> supabase/migrations/005_security.sql
-- ============================================================
-- 005_security.sql
-- Funciones RPC con role guard y rate limiting genérico.
-- ============================================================

-- ── get_admin_stats() — solo admin ───────────────────────────
-- Regla para toda función SECURITY DEFINER (corre con privilegios del
-- dueño, saltándose RLS): 1) role guard al inicio, 2) search_path fijo,
-- 3) REVOKE a anon. Sin esto, cualquier usuario podría leer datos ajenos.
CREATE OR REPLACE FUNCTION public.get_admin_stats()
RETURNS JSON
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT json_build_object(
      'totalUsers',  COUNT(*),
      'totalAdmins', COUNT(*) FILTER (WHERE role = 'admin'),
      'totalItems',  0   -- 006_items_example.sql redefine esta función con el conteo real
    )
    FROM public.profiles
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;

-- ── enforce_insert_rate_limit() ──────────────────────────────
-- Trigger BEFORE INSERT reutilizable: limita cuántas filas puede crear un
-- usuario por hora en una tabla. Requiere columnas owner_id y created_at.
-- Uso:
--   CREATE TRIGGER mitabla_rate_limit BEFORE INSERT ON public.mitabla
--     FOR EACH ROW EXECUTE FUNCTION public.enforce_insert_rate_limit(60);
-- Evita que un usuario autenticado (o un bot con cuenta) sature la tabla.
-- No aplica a service_role ni al SQL Editor (auth.uid() NULL).
CREATE OR REPLACE FUNCTION public.enforce_insert_rate_limit()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SET search_path = public
AS $$
DECLARE
  max_per_hour INT := COALESCE(TG_ARGV[0]::INT, 60);
  recent       INT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  EXECUTE format(
    'SELECT COUNT(*) FROM %I.%I WHERE owner_id = $1 AND created_at > NOW() - INTERVAL ''1 hour''',
    TG_TABLE_SCHEMA, TG_TABLE_NAME
  ) INTO recent USING NEW.owner_id;

  IF recent >= max_per_hour THEN
    RAISE EXCEPTION 'Rate limit exceeded: máximo % inserciones por hora', max_per_hour
      USING ERRCODE = '54000';
  END IF;

  RETURN NEW;
END;
$$;

-- >>>>>>>> supabase/migrations/006_items_example.sql
-- ============================================================
-- 006_items_example.sql
-- Tabla de EJEMPLO para el CRUD (features/items). Es el molde para tus
-- tablas reales: copia este archivo, renombra `items` y ajusta columnas.
-- Si no la necesitas, no ejecutes esta migración y borra features/items.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.items (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title       TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description TEXT        CHECK (description IS NULL OR char_length(description) <= 1000),
  active      BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_items_owner_id ON public.items(owner_id);

DROP TRIGGER IF EXISTS items_set_updated_at ON public.items;
CREATE TRIGGER items_set_updated_at
  BEFORE UPDATE ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS items_rate_limit ON public.items;
CREATE TRIGGER items_rate_limit
  BEFORE INSERT ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_insert_rate_limit(60);

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "items_select" ON public.items;
CREATE POLICY "items_select"
  ON public.items FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (SELECT public.get_my_role()) = 'admin'
  );

DROP POLICY IF EXISTS "items_insert" ON public.items;
CREATE POLICY "items_insert"
  ON public.items FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "items_update" ON public.items;
CREATE POLICY "items_update"
  ON public.items FOR UPDATE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (SELECT public.get_my_role()) = 'admin'
  )
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    OR (SELECT public.get_my_role()) = 'admin'
  );

DROP POLICY IF EXISTS "items_delete" ON public.items;
CREATE POLICY "items_delete"
  ON public.items FOR DELETE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (SELECT public.get_my_role()) = 'admin'
  );

-- ── Estadísticas del panel admin (versión con conteo de items) ─
CREATE OR REPLACE FUNCTION public.get_admin_stats()
RETURNS JSON
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN json_build_object(
    'totalUsers',  (SELECT COUNT(*) FROM public.profiles),
    'totalAdmins', (SELECT COUNT(*) FROM public.profiles WHERE role = 'admin'),
    'totalItems',  (SELECT COUNT(*) FROM public.items)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_stats() TO authenticated;

-- >>>>>>>> supabase/migrations/007_visitas.sql
-- ============================================================
-- 007_visitas.sql
-- Contador de visitantes del sitio público.
-- Un visitante es un navegador (id aleatorio guardado en su localStorage, sin datos
-- personales) y cuenta una vez por día de Colombia, aunque recargue o recorra secciones.
-- Las visitas de los administradores no cuentan: la función las ignora en la base, y el
-- navegador donde un admin ingresa queda marcado para no contar nunca más (ContadorVisitasService).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.visitas (
  dia        DATE        NOT NULL,
  visitante  UUID        NOT NULL,
  creada     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (dia, visitante)
);

CREATE INDEX IF NOT EXISTS visitas_visitante_idx ON public.visitas (visitante);

-- RLS sin policies: nadie lee ni escribe la tabla desde el cliente; solo las dos funciones de abajo.
ALTER TABLE public.visitas ENABLE ROW LEVEL SECURITY;

-- ── registrar_visita(visitante) — pública ────────────────────
-- Inserta la visita del día si no existe. Ignora a los admins y pone un techo diario para que un
-- script con ids inventados no infle el contador sin límite.
CREATE OR REPLACE FUNCTION public.registrar_visita(p_visitante UUID)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hoy DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
BEGIN
  IF p_visitante IS NULL OR public.get_my_role() = 'admin' THEN
    RETURN;
  END IF;

  IF (SELECT COUNT(*) FROM public.visitas WHERE dia = hoy) >= 20000 THEN
    RETURN;
  END IF;

  INSERT INTO public.visitas (dia, visitante)
  VALUES (hoy, p_visitante)
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_visita(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_visita(UUID) TO anon, authenticated;

-- ── olvidar_visitante(visitante) — solo admin ────────────────
-- Borra las visitas que un navegador ya había sumado antes de marcarse como de un admin.
CREATE OR REPLACE FUNCTION public.olvidar_visitante(p_visitante UUID)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.visitas WHERE visitante = p_visitante;
END;
$$;

REVOKE ALL ON FUNCTION public.olvidar_visitante(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.olvidar_visitante(UUID) TO authenticated;

-- ── resumen_visitas() — solo admin ───────────────────────────
-- Hoy, últimos 7 y 30 días (visitantes distintos en el periodo), total de visitantes distintos
-- y la serie diaria de los últimos 30 días.
CREATE OR REPLACE FUNCTION public.resumen_visitas()
RETURNS JSON
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hoy DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN json_build_object(
    'hoy',      (SELECT COUNT(*) FROM public.visitas WHERE dia = hoy),
    'semana',   (SELECT COUNT(DISTINCT visitante) FROM public.visitas WHERE dia > hoy - 7),
    'mes',      (SELECT COUNT(DISTINCT visitante) FROM public.visitas WHERE dia > hoy - 30),
    'total',    (SELECT COUNT(DISTINCT visitante) FROM public.visitas),
    'porDia',   COALESCE((
      SELECT json_agg(json_build_object('dia', d::DATE, 'visitantes', COALESCE(v.n, 0)) ORDER BY d)
      FROM generate_series(hoy - 29, hoy, INTERVAL '1 day') AS d
      LEFT JOIN (SELECT dia, COUNT(*) AS n FROM public.visitas WHERE dia > hoy - 30 GROUP BY dia) v
        ON v.dia = d::DATE
    ), '[]'::json)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resumen_visitas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resumen_visitas() TO authenticated;

-- >>>>>>>> supabase/migrations/008_permisos_tablas.sql
-- ============================================================
-- 008_permisos_tablas.sql
-- Los proyectos nuevos de Supabase ya no dan permisos de tabla a los roles de la API por defecto
-- (al consultar responde "permission denied ... GRANT SELECT ON ... TO anon"). Sin estos GRANT, ni
-- las policies RLS llegan a evaluarse. Solo se otorga a usuarios con sesión (authenticated) lo que
-- la app usa; RLS sigue decidiendo qué filas ve cada quien. anon no recibe permisos de tabla:
-- el sitio público solo llama a registrar_visita().
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE         ON public.profiles   TO authenticated;
GRANT SELECT, INSERT                 ON public.audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.items      TO authenticated;

-- visitas: sin GRANT a propósito; solo se toca con registrar_visita, olvidar_visitante y resumen_visitas.

GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

-- >>>>>>>> supabase/migrations/009_numero_visitante.sql
-- ============================================================
-- 009_numero_visitante.sql
-- Número de visitante para la cápsula de bienvenida del inicio («Eres el visitante número N»).
-- Cada navegador recibe un número fijo la primera vez que entra, en orden de llegada; al volver ve el
-- mismo. Quien no cuenta (admins, aparatos marcados, localhost) ve el último número entregado.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.visitantes (
  visitante  UUID        PRIMARY KEY,
  numero     BIGINT      GENERATED ALWAYS AS IDENTITY UNIQUE,
  primera    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS sin policies ni GRANT: solo se toca con las funciones de abajo.
ALTER TABLE public.visitantes ENABLE ROW LEVEL SECURITY;

-- Los que ya habían entrado reciben su número en el orden de su primera visita.
INSERT INTO public.visitantes (visitante, primera)
SELECT visitante, MIN(creada) FROM public.visitas GROUP BY visitante ORDER BY MIN(creada)
ON CONFLICT DO NOTHING;

-- ── registrar_visita(visitante) — pública; ahora devuelve el número del visitante ──
DROP FUNCTION IF EXISTS public.registrar_visita(UUID);

CREATE FUNCTION public.registrar_visita(p_visitante UUID)
RETURNS BIGINT
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hoy DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  n   BIGINT;
BEGIN
  IF p_visitante IS NULL OR public.get_my_role() = 'admin' THEN
    RETURN public.contar_visitantes();
  END IF;

  SELECT numero INTO n FROM public.visitantes WHERE visitante = p_visitante;

  -- techo diario: un script con ids inventados no infla el contador sin límite
  IF (SELECT COUNT(*) FROM public.visitas WHERE dia = hoy) >= 20000 THEN
    RETURN COALESCE(n, public.contar_visitantes());
  END IF;

  IF n IS NULL THEN
    -- se busca antes de insertar para no gastar números de la secuencia en quien ya tiene uno
    INSERT INTO public.visitantes (visitante) VALUES (p_visitante)
    ON CONFLICT DO NOTHING
    RETURNING numero INTO n;
    IF n IS NULL THEN
      SELECT numero INTO n FROM public.visitantes WHERE visitante = p_visitante;
    END IF;
  END IF;

  INSERT INTO public.visitas (dia, visitante)
  VALUES (hoy, p_visitante)
  ON CONFLICT DO NOTHING;

  RETURN n;
END;
$$;

-- ── contar_visitantes() — pública: el último número entregado ──
CREATE OR REPLACE FUNCTION public.contar_visitantes()
RETURNS BIGINT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(MAX(numero), 0) FROM public.visitantes;
$$;

REVOKE ALL ON FUNCTION public.contar_visitantes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contar_visitantes() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.registrar_visita(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_visita(UUID) TO anon, authenticated;

-- ── olvidar_visitante: también borra su número ──
CREATE OR REPLACE FUNCTION public.olvidar_visitante(p_visitante UUID)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.visitas    WHERE visitante = p_visitante;
  DELETE FROM public.visitantes WHERE visitante = p_visitante;
END;
$$;

-- >>>>>>>> supabase/migrations/010_mensajes.sql
-- ============================================================
-- 010_mensajes.sql
-- Mensajes de la ciudadanía a cada secretaría, desde la ficha del responsable («¿Tienes algo que
-- decirnos?»). Cualquiera escribe por enviar_mensaje(); solo los admins leen y cambian el estado.
-- `relacionados` guarda, opcionalmente, las líneas, programas y proyectos del plan con que se relaciona:
--   [{ "tipo": "linea" | "programa" | "proyecto", "id": "...", "nombre": "..." }]
-- ============================================================

CREATE TABLE IF NOT EXISTS public.mensajes (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  dependencia         TEXT        NOT NULL CHECK (char_length(dependencia) BETWEEN 1 AND 80),
  dependencia_nombre  TEXT        CHECK (dependencia_nombre IS NULL OR char_length(dependencia_nombre) <= 200),
  motivo              TEXT        NOT NULL CHECK (motivo IN ('pregunta', 'propuesta', 'peticion', 'queja', 'felicitacion')),
  nombre              TEXT        NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 120),
  correo              TEXT        NOT NULL CHECK (char_length(correo) <= 160 AND correo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefono            TEXT        CHECK (telefono IS NULL OR char_length(telefono) <= 40),
  mensaje             TEXT        NOT NULL CHECK (char_length(mensaje) BETWEEN 10 AND 3000),
  relacionados        JSONB       NOT NULL DEFAULT '[]'::jsonb
                                  CHECK (jsonb_typeof(relacionados) = 'array' AND jsonb_array_length(relacionados) <= 30),
  visitante           UUID,
  estado              TEXT        NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'leido', 'respondido')),
  creado              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS mensajes_creado_idx      ON public.mensajes (creado DESC);
CREATE INDEX IF NOT EXISTS mensajes_dependencia_idx ON public.mensajes (dependencia, creado DESC);
CREATE INDEX IF NOT EXISTS mensajes_correo_idx      ON public.mensajes (lower(correo), creado DESC);

ALTER TABLE public.mensajes ENABLE ROW LEVEL SECURITY;

-- Solo admins leen y cambian el estado. Nadie borra desde el cliente.
DROP POLICY IF EXISTS "mensajes_admin_select" ON public.mensajes;
CREATE POLICY "mensajes_admin_select"
  ON public.mensajes FOR SELECT
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "mensajes_admin_update" ON public.mensajes;
CREATE POLICY "mensajes_admin_update"
  ON public.mensajes FOR UPDATE
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin')
  WITH CHECK ((SELECT public.get_my_role()) = 'admin');

-- Los proyectos nuevos de Supabase no dan permisos de tabla por defecto (ver 008).
GRANT SELECT, UPDATE (estado) ON public.mensajes TO authenticated;

-- ── enviar_mensaje(...) — pública ────────────────────────────
-- Inserta el mensaje con límites para frenar abusos: 5 por correo y por visitante cada hora,
-- 500 en total por día. Devuelve el id del mensaje.
CREATE OR REPLACE FUNCTION public.enviar_mensaje(
  p_dependencia        TEXT,
  p_dependencia_nombre TEXT,
  p_motivo             TEXT,
  p_nombre             TEXT,
  p_correo             TEXT,
  p_telefono           TEXT,
  p_mensaje            TEXT,
  p_relacionados       JSONB,
  p_visitante          UUID
)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nuevo UUID;
BEGIN
  IF (SELECT COUNT(*) FROM public.mensajes WHERE creado > NOW() - INTERVAL '1 day') >= 500 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  IF (SELECT COUNT(*) FROM public.mensajes
      WHERE creado > NOW() - INTERVAL '1 hour'
        AND (lower(correo) = lower(trim(p_correo)) OR (p_visitante IS NOT NULL AND visitante = p_visitante))) >= 5 THEN
    RAISE EXCEPTION 'limite_hora' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.mensajes
    (dependencia, dependencia_nombre, motivo, nombre, correo, telefono, mensaje, relacionados, visitante)
  VALUES (
    trim(p_dependencia),
    NULLIF(trim(p_dependencia_nombre), ''),
    p_motivo,
    trim(p_nombre),
    trim(p_correo),
    NULLIF(trim(p_telefono), ''),
    trim(p_mensaje),
    COALESCE(p_relacionados, '[]'::jsonb),
    p_visitante
  )
  RETURNING id INTO nuevo;

  RETURN nuevo;
END;
$$;

REVOKE ALL ON FUNCTION public.enviar_mensaje(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enviar_mensaje(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) TO anon, authenticated;
