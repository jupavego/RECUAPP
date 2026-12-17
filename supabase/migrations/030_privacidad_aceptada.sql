-- ============================================================
-- 030_privacidad_aceptada.sql
-- Quien tiene cuenta y acepta el aviso de privacidad deja la fecha en su perfil: al entrar desde otro
-- navegador o dispositivo el aviso no vuelve a salir. Solo se guarda la fecha; no se guarda IP.
-- Sin cuenta, la aceptación sigue viviendo solo en el navegador (ConsentimientoService).
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS privacidad_aceptada_en TIMESTAMPTZ;

-- ── aceptar_privacidad() — solo con sesión ───────────────────
-- Pone la fecha una sola vez (la primera aceptación). Escribe solo esa columna del perfil de quien llama.
CREATE OR REPLACE FUNCTION public.aceptar_privacidad()
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.profiles
     SET privacidad_aceptada_en = COALESCE(privacidad_aceptada_en, NOW())
   WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.aceptar_privacidad() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceptar_privacidad() TO authenticated;
