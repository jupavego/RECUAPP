-- ============================================================
-- 011_endurecer_advisor.sql
-- Atiende las advertencias del Security Advisor de Supabase (2026-12-01) que tienen arreglo.
-- No cambia nada de lo que ve el visitante ni el admin.
--
-- Quedan a propósito (el advisor seguirá avisando, es esperado):
--   · contar_visitantes, registrar_visita, enviar_mensaje: el sitio público las llama sin sesión.
--   · get_my_role: la usan las políticas RLS, que se evalúan con el rol de quien consulta.
--   · resumen_visitas, olvidar_visitante, get_admin_stats: comprueban dentro que sea admin.
--   · «Leaked password protection»: es un ajuste de Auth en el panel, no de SQL.
-- ============================================================

-- 1. set_updated_at sin search_path fijo («Function Search Path Mutable»)
ALTER FUNCTION public.set_updated_at() SET search_path = public;

-- 2. Funciones de trigger expuestas como RPC: nadie debe poder llamarlas a mano.
--    Los triggers siguen funcionando: Postgres no comprueba EXECUTE al dispararlos.
REVOKE EXECUTE ON FUNCTION public.handle_new_user()           FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.audit_profile_role_change() FROM PUBLIC, anon, authenticated;

-- 3. Funciones solo de admin: fuera del alcance de quien no ha iniciado sesión
REVOKE EXECUTE ON FUNCTION public.resumen_visitas()        FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.olvidar_visitante(UUID)  FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_admin_stats()        FROM PUBLIC, anon;

-- 4. Bucket público avatars: la política SELECT amplia dejaba listar todos los archivos.
--    Las URL públicas (getPublicUrl) no la necesitan; la app no lista el bucket.
DROP POLICY IF EXISTS "avatars_select_public" ON storage.objects;
