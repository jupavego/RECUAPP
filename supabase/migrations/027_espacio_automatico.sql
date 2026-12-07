-- ============================================================
-- 027_espacio_automatico.sql
-- Las actividades de secretarías nuevas (o editadas) quedan asociadas solas a su espacio del catálogo,
-- para que enciendan la señal roja del mapa 3D (026) sin tocar el formulario.
-- Regla (la misma del relleno de la 026): el nombre del `lugar` coincide con el de un espacio, o la
-- coordenada de la actividad cae a menos de 60 m. Si ya trae `espacio`, no se toca.
-- Se corre a mano en el SQL Editor. Es idempotente.
-- ============================================================

CREATE OR REPLACE FUNCTION public._actividad_espacio_auto()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.espacio IS NULL AND NEW.organiza = 'secretaria' AND (NEW.lugar IS NOT NULL OR NEW.lat IS NOT NULL) THEN
    SELECT e.id INTO NEW.espacio
      FROM public.espacios_publicos e
     WHERE e.activo
       AND (
            lower(trim(NEW.lugar)) = lower(trim(e.nombre))
         OR (NEW.lat IS NOT NULL
             AND sqrt(power((NEW.lat - e.lat) * 111320, 2)
                    + power((NEW.lng - e.lng) * 111320 * cos(radians(e.lat)), 2)) < 60)
       )
     ORDER BY (lower(trim(NEW.lugar)) = lower(trim(e.nombre))) DESC NULLS LAST,
              CASE WHEN NEW.lat IS NULL THEN 0 ELSE abs(NEW.lat - e.lat) + abs(NEW.lng - e.lng) END
     LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._actividad_espacio_auto() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS actividad_espacio_auto ON public.actividades;
CREATE TRIGGER actividad_espacio_auto
  BEFORE INSERT OR UPDATE OF lugar, lat, lng ON public.actividades
  FOR EACH ROW EXECUTE FUNCTION public._actividad_espacio_auto();
