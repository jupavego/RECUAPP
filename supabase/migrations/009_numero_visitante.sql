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
