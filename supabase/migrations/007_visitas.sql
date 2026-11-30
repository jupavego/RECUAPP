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
