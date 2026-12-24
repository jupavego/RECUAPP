-- 032: el admin puede eliminar mensajes a las secretarías desde el tablero.
-- (010 dejaba el borrado cerrado a propósito; ahora solo lo abre para el rol admin.)

DROP POLICY IF EXISTS "mensajes_admin_delete" ON public.mensajes;
CREATE POLICY "mensajes_admin_delete"
  ON public.mensajes FOR DELETE
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin');

GRANT DELETE ON public.mensajes TO authenticated;
