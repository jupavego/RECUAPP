-- ============================================================
-- 026_agenda_por_espacio.sql
-- Señal de «hay actividad agendada» en el mapa 3D (docs/espacios-publicos/senal-mapa3d.md).
--
-- 1. Las actividades de las secretarías (022) guardan el sitio como texto (`lugar`) y los encuentros
--    ciudadanos (025) como `espacio` (catálogo 024). Para tener una sola agenda por espacio se
--    reutiliza la columna `espacio`: aquí se rellena, en las actividades que ya existen, cuando el
--    nombre del lugar coincide con un espacio del catálogo o cae a menos de 60 m de él.
-- 2. agenda_por_espacio(p_max): lo que el mapa necesita en una sola llamada, legible sin sesión.
--
-- Se corre a mano en el SQL Editor (ver memoria supabase-recuapp). Es idempotente.
-- ============================================================

-- ── 1. Relleno de `espacio` en actividades de secretarías ────
UPDATE public.actividades a
   SET espacio = c.id
  FROM (
    SELECT DISTINCT ON (a2.id) a2.id AS act, e.id
      FROM public.actividades a2
      JOIN public.espacios_publicos e ON e.activo
       AND (
            lower(trim(a2.lugar)) = lower(trim(e.nombre))
         OR (a2.lat IS NOT NULL
             AND sqrt(power((a2.lat - e.lat) * 111320, 2)
                    + power((a2.lng - e.lng) * 111320 * cos(radians(e.lat)), 2)) < 60)
       )
     WHERE a2.espacio IS NULL AND a2.organiza = 'secretaria'
     ORDER BY a2.id,
              (lower(trim(a2.lugar)) = lower(trim(e.nombre))) DESC,
              abs(a2.lat - e.lat) + abs(a2.lng - e.lng)
  ) c
 WHERE a.id = c.act;

-- ── 2. agenda_por_espacio(p_max) ─────────────────────────────
-- Una fila por actividad próxima (publicada y que no ha terminado), con un tope de p_max por espacio;
-- `total` es cuántas tiene el espacio en realidad. Incluye lo mínimo del espacio para dibujarlo aunque
-- no tenga ícono en el mapa. Devuelve [] si no hay nada.
CREATE OR REPLACE FUNCTION public.agenda_por_espacio(p_max INTEGER DEFAULT 3)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH proximas AS (
    SELECT a.espacio, a.id, a.titulo, a.tipo, a.inicio, a.fin, a.organiza, a.dependencia_nombre,
           a.cupos, a.inscritos,
           row_number() OVER (PARTITION BY a.espacio ORDER BY a.inicio) AS n,
           count(*)     OVER (PARTITION BY a.espacio)                  AS total
      FROM public.actividades a
     WHERE a.estado = 'publicada'
       AND a.espacio IS NOT NULL
       AND COALESCE(a.fin, a.inicio + INTERVAL '2 hours') > NOW()
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'espacio', p.espacio, 'nombre', e.nombre, 'tipo_espacio', e.tipo, 'lat', e.lat, 'lng', e.lng,
           'total', p.total,
           'id', p.id, 'titulo', p.titulo, 'tipo', p.tipo, 'inicio', p.inicio, 'fin', p.fin,
           'organiza', p.organiza, 'dependencia', p.dependencia_nombre,
           'cupos', p.cupos, 'inscritos', p.inscritos
         ) ORDER BY p.espacio, p.n), '[]'::jsonb)
    FROM proximas p
    JOIN public.espacios_publicos e ON e.id = p.espacio AND e.activo
   WHERE p.n <= GREATEST(1, LEAST(COALESCE(p_max, 3), 10));
$$;

REVOKE EXECUTE ON FUNCTION public.agenda_por_espacio(INTEGER) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.agenda_por_espacio(INTEGER) TO anon, authenticated;
