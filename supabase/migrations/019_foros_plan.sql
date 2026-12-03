-- ============================================================
-- 019_foros_plan.sql
-- Una conversación de Interactuemos puede relacionarse, si quien la abre quiere, con el plan de
-- desarrollo: sector, línea estratégica, programa y producto. Se guardan los códigos del plan
-- (public/data/plan/<dane>.json); los nombres los pone la app al mostrarlos.
-- ============================================================

ALTER TABLE public.foro_hilos
  ADD COLUMN IF NOT EXISTS plan_dane     TEXT CHECK (plan_dane     IS NULL OR plan_dane     ~ '^[0-9]{5}$'),
  ADD COLUMN IF NOT EXISTS plan_sector   TEXT CHECK (plan_sector   IS NULL OR plan_sector   ~ '^[A-Za-z0-9.-]{1,20}$'),
  ADD COLUMN IF NOT EXISTS plan_linea    TEXT CHECK (plan_linea    IS NULL OR plan_linea    ~ '^[A-Za-z0-9.-]{1,20}$'),
  ADD COLUMN IF NOT EXISTS plan_programa TEXT CHECK (plan_programa IS NULL OR plan_programa ~ '^[A-Za-z0-9.-]{1,20}$'),
  ADD COLUMN IF NOT EXISTS plan_producto TEXT CHECK (plan_producto IS NULL OR plan_producto ~ '^[A-Za-z0-9.-]{1,20}$');

CREATE INDEX IF NOT EXISTS foro_hilos_plan_idx ON public.foro_hilos (plan_dane, plan_sector, plan_linea, plan_programa);

-- el visitante sin sesión también lee las columnas nuevas (018 dio permisos por columna)
GRANT SELECT (plan_dane, plan_sector, plan_linea, plan_programa, plan_producto) ON public.foro_hilos TO anon;

-- crear_hilo con los campos del plan, todos opcionales. Reemplaza la versión de 018.
DROP FUNCTION IF EXISTS public.crear_hilo(TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.crear_hilo(
  p_foro     TEXT,
  p_titulo   TEXT,
  p_cuerpo   TEXT,
  p_dane     TEXT DEFAULT NULL,
  p_sector   TEXT DEFAULT NULL,
  p_linea    TEXT DEFAULT NULL,
  p_programa TEXT DEFAULT NULL,
  p_producto TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nombre TEXT := public._foro_autor();
  nuevo  UUID;
  sin_plan BOOLEAN := COALESCE(NULLIF(p_sector, ''), NULLIF(p_linea, ''), NULLIF(p_programa, ''), NULLIF(p_producto, '')) IS NULL;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.foros WHERE id = p_foro AND activo) THEN
    RAISE EXCEPTION 'foro_inexistente' USING ERRCODE = '22023';
  END IF;

  IF (SELECT COUNT(*) FROM public.foro_hilos WHERE creado > NOW() - INTERVAL '1 day') >= 300 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  IF (SELECT COUNT(*) FROM public.foro_hilos
      WHERE autor = auth.uid() AND creado > NOW() - INTERVAL '1 hour') >= 3 THEN
    RAISE EXCEPTION 'limite_hora' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.foro_hilos (foro, autor, autor_nombre, titulo, cuerpo,
                                 plan_dane, plan_sector, plan_linea, plan_programa, plan_producto)
  VALUES (p_foro, auth.uid(), nombre, trim(p_titulo), trim(p_cuerpo),
          CASE WHEN sin_plan THEN NULL ELSE NULLIF(p_dane, '') END,
          NULLIF(p_sector, ''), NULLIF(p_linea, ''), NULLIF(p_programa, ''), NULLIF(p_producto, ''))
  RETURNING id INTO nuevo;

  RETURN nuevo;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.crear_hilo(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.crear_hilo(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
