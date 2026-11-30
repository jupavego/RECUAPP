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
