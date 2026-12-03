-- ============================================================
-- 017_logros_lectura_publica.sql
-- Corrige la 013: la policy de lectura de `logros` consultaba logros_usuario también para el rol
-- anon, que no tiene permiso sobre esa tabla, y el catálogo respondía 42501 sin sesión.
-- Ahora hay una policy por rol:
--   anon          → solo los logros activos y no secretos
--   authenticated → además, los secretos que ya obtuvo, y todos si es admin
-- ============================================================

DROP POLICY IF EXISTS "logros_select" ON public.logros;

DROP POLICY IF EXISTS "logros_select_publico" ON public.logros;
CREATE POLICY "logros_select_publico" ON public.logros FOR SELECT
  TO anon
  USING (activo AND NOT secreto);

DROP POLICY IF EXISTS "logros_select_usuario" ON public.logros;
CREATE POLICY "logros_select_usuario" ON public.logros FOR SELECT
  TO authenticated
  USING (
    (activo AND NOT secreto)
    OR EXISTS (SELECT 1 FROM public.logros_usuario lu
               WHERE lu.logro = codigo AND lu.user_id = (SELECT auth.uid()) AND lu.nivel > 0)
    OR (SELECT public.get_my_role()) = 'admin'
  );
