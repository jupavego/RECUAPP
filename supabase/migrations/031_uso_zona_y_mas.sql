-- ============================================================
-- 031_uso_zona_y_mas.sql
-- Amplía las estadísticas de uso (029) con:
--  · Zona aproximada (país, departamento y ciudad) que entrega el Worker de Cloudflare a partir de la IP.
--    La IP NO se guarda ni llega a la base: solo estos tres textos.
--  · Conexión (4g/3g…) y ahorro de datos, memoria y núcleos en grupos gruesos, tema de color, app instalada.
--  · Tiempo en cada página (evento 'tiempo', solo segundos con la pestaña visible).
--  · Derivados: páginas por visita, rebote, páginas de entrada, días de la semana, fidelidad y quién usa el mapa.
-- Actualizar a la vez la sección 4.1 de la política de privacidad (ya hecho en privacy.component.html).
-- Es seguro aplicarla antes de publicar el cambio de la app: la firma anterior de registrar_evento sigue valiendo.
-- ============================================================

ALTER TABLE public.eventos_uso
  ADD COLUMN IF NOT EXISTS pais         TEXT,     -- ISO de 2 letras, p. ej. CO
  ADD COLUMN IF NOT EXISTS region       TEXT,     -- departamento / estado aproximado
  ADD COLUMN IF NOT EXISTS ciudad       TEXT,     -- ciudad aproximada (la IP suele marcar el nodo del operador)
  ADD COLUMN IF NOT EXISTS conexion     TEXT,     -- 4g, 3g, 2g, slow-2g (solo navegadores que lo informan)
  ADD COLUMN IF NOT EXISTS ahorro_datos BOOLEAN,  -- ¿activó el ahorro de datos?
  ADD COLUMN IF NOT EXISTS memoria      TEXT,     -- ≤2 GB, 4 GB, 8+ GB (aproximada, la informa el navegador)
  ADD COLUMN IF NOT EXISTS nucleos      TEXT,     -- 1-2, 3-4, 5-8, 9+
  ADD COLUMN IF NOT EXISTS tema         TEXT,     -- claro | oscuro
  ADD COLUMN IF NOT EXISTS instalada    BOOLEAN,  -- ¿abierta como app instalada?
  ADD COLUMN IF NOT EXISTS segundos     INT;      -- solo en eventos 'tiempo'

ALTER TABLE public.eventos_uso DROP CONSTRAINT IF EXISTS eventos_uso_tipo_ck;
ALTER TABLE public.eventos_uso ADD CONSTRAINT eventos_uso_tipo_ck
  CHECK (tipo IN ('pagina', 'tiempo', 'mapa3d_aislar', 'mapa3d_icono', 'mapa3d_capa', 'mapa3d_zona'));
ALTER TABLE public.eventos_uso DROP CONSTRAINT IF EXISTS eventos_uso_segundos_ck;
ALTER TABLE public.eventos_uso ADD CONSTRAINT eventos_uso_segundos_ck CHECK (segundos IS NULL OR segundos BETWEEN 0 AND 3600);

CREATE INDEX IF NOT EXISTS eventos_uso_region_idx ON public.eventos_uso (dia, pais, region);

-- ── registrar_evento: nueva firma con p_zona ─────────────────
-- Se quita la anterior para que no haya dos funciones con el mismo nombre (PostgREST no sabría cuál llamar).
DROP FUNCTION IF EXISTS public.registrar_evento(UUID, TEXT, TEXT, JSONB, JSONB, TEXT);

CREATE OR REPLACE FUNCTION public.registrar_evento(
  p_visitante UUID,
  p_tipo      TEXT,
  p_ruta      TEXT,
  p_detalle   JSONB DEFAULT '{}'::jsonb,
  p_cliente   JSONB DEFAULT '{}'::jsonb,
  p_origen    TEXT  DEFAULT NULL,
  p_zona      JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hoy  DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  disp TEXT := p_cliente ->> 'dispositivo';
  pais TEXT := UPPER(LEFT(p_zona ->> 'pais', 2));
  seg  INT;
  con  TEXT := LEFT(p_cliente ->> 'conexion', 10);
BEGIN
  IF p_visitante IS NULL OR p_tipo IS NULL OR p_ruta IS NULL OR public.get_my_role() = 'admin' THEN
    RETURN;
  END IF;
  IF p_tipo NOT IN ('pagina', 'tiempo', 'mapa3d_aislar', 'mapa3d_icono', 'mapa3d_capa', 'mapa3d_zona') THEN
    RETURN;
  END IF;
  IF disp IS NOT NULL AND disp NOT IN ('movil', 'tableta', 'escritorio') THEN disp := NULL; END IF;
  IF pais IS NOT NULL AND pais !~ '^[A-Z]{2}$' THEN pais := NULL; END IF;
  IF con IS NOT NULL AND con NOT IN ('4g', '3g', '2g', 'slow-2g') THEN con := NULL; END IF;

  IF p_tipo = 'tiempo' THEN
    BEGIN seg := LEAST(GREATEST((p_detalle ->> 'segundos')::NUMERIC, 0), 3600)::INT;
    EXCEPTION WHEN OTHERS THEN RETURN; END;
    IF seg IS NULL THEN RETURN; END IF;
  END IF;

  IF (SELECT COUNT(*) FROM public.eventos_uso WHERE dia = hoy) >= 40000 THEN RETURN; END IF;
  IF (SELECT COUNT(*) FROM public.eventos_uso WHERE dia = hoy AND visitante = p_visitante) >= 300 THEN RETURN; END IF;

  INSERT INTO public.eventos_uso (
    visitante, tipo, ruta, detalle, dispositivo, navegador, sistema, idioma, pantalla, recurrente, origen,
    pais, region, ciudad, conexion, ahorro_datos, memoria, nucleos, tema, instalada, segundos
  ) VALUES (
    p_visitante, p_tipo, LEFT(p_ruta, 200),
    CASE WHEN p_tipo = 'tiempo' THEN '{}'::jsonb ELSE COALESCE(p_detalle, '{}'::jsonb) END,
    disp, LEFT(p_cliente ->> 'navegador', 30), LEFT(p_cliente ->> 'sistema', 30), LEFT(p_cliente ->> 'idioma', 10),
    LEFT(p_cliente ->> 'pantalla', 12), (p_cliente ->> 'recurrente')::BOOLEAN, LEFT(p_origen, 100),
    pais, LEFT(p_zona ->> 'region', 60), LEFT(p_zona ->> 'ciudad', 60), con,
    (p_cliente ->> 'ahorro')::BOOLEAN, LEFT(p_cliente ->> 'memoria', 8), LEFT(p_cliente ->> 'nucleos', 8),
    CASE WHEN p_cliente ->> 'tema' IN ('claro', 'oscuro') THEN p_cliente ->> 'tema' END,
    (p_cliente ->> 'instalada')::BOOLEAN, seg
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_evento(UUID, TEXT, TEXT, JSONB, JSONB, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_evento(UUID, TEXT, TEXT, JSONB, JSONB, TEXT, JSONB) TO anon, authenticated;

-- ── resumen_uso(dias): lo de 029 más los datos nuevos ────────
CREATE OR REPLACE FUNCTION public.resumen_uso(p_dias INT DEFAULT 30)
RETURNS JSON
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hoy  DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  dias INT  := LEAST(GREATEST(COALESCE(p_dias, 30), 1), 365);
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH ev AS (SELECT * FROM public.eventos_uso WHERE dia > hoy - dias),
    -- una fila por visitante y día: páginas vistas, si tocó el mapa y cuál fue su primera página
    vd AS (
      SELECT visitante, dia,
             COUNT(*) FILTER (WHERE tipo = 'pagina') AS paginas,
             COUNT(*) FILTER (WHERE tipo LIKE 'mapa3d_%') AS acciones,
             (ARRAY_AGG(ruta ORDER BY creado) FILTER (WHERE tipo = 'pagina'))[1] AS entrada
      FROM ev GROUP BY visitante, dia
    ),
    vis AS (SELECT visitante, COUNT(*) AS dias_activos FROM vd GROUP BY visitante)
    SELECT json_build_object(
      'dias', dias,
      'paginasVistas', (SELECT COUNT(*) FROM ev WHERE tipo = 'pagina'),
      'visitantes',    (SELECT COUNT(DISTINCT visitante) FROM ev),
      'recurrentes',   (SELECT COUNT(DISTINCT visitante) FROM ev WHERE recurrente IS TRUE),
      'accionesMapa',  (SELECT COUNT(*) FROM ev WHERE tipo LIKE 'mapa3d_%'),
      'visitantesMapa', (SELECT COUNT(DISTINCT visitante) FROM ev WHERE tipo LIKE 'mapa3d_%'),
      'instalada',     (SELECT COUNT(DISTINCT visitante) FROM ev WHERE instalada IS TRUE),
      'ahorroDatos',   (SELECT COUNT(DISTINCT visitante) FROM ev WHERE ahorro_datos IS TRUE),
      'segundosPorPagina', (SELECT ROUND(AVG(segundos))::INT FROM ev WHERE tipo = 'tiempo' AND segundos >= 1),
      'paginasPorVisita',  (SELECT ROUND(AVG(paginas) FILTER (WHERE paginas > 0), 1) FROM vd),
      'rebotePct',         (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE paginas = 1 AND acciones = 0) / NULLIF(COUNT(*) FILTER (WHERE paginas > 0), 0))::INT FROM vd),
      'porPagina', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT ruta AS nombre, COUNT(*) AS vistas, COUNT(DISTINCT visitante) AS visitantes
          FROM ev WHERE tipo = 'pagina' GROUP BY ruta ORDER BY vistas DESC LIMIT 30) t), '[]'::json),
      'porEntrada', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT entrada AS nombre, COUNT(*) AS visitantes FROM vd WHERE entrada IS NOT NULL
          GROUP BY entrada ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
      'tiempoPorPagina', COALESCE((
        SELECT json_agg(t) FROM (
          SELECT ruta AS nombre, ROUND(AVG(segundos))::INT AS segundos
          FROM ev WHERE tipo = 'tiempo' AND segundos >= 1 GROUP BY ruta
          HAVING COUNT(*) >= 3 ORDER BY segundos DESC LIMIT 15) t), '[]'::json),
      'porPais', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(pais, 'sin ubicar') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 15) t), '[]'::json),
      'porRegion', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(region, 'sin ubicar') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 20) t), '[]'::json),
      'porCiudad', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(ciudad || CASE WHEN region IS NOT NULL THEN ' (' || region || ')' ELSE '' END, 'sin ubicar') AS nombre,
                 COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 25) t), '[]'::json),
      'porDispositivo', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(dispositivo, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
      'porNavegador', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(navegador, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
      'porSistema', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(sistema, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
      'porIdioma', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(idioma, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
      'porPantalla', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(pantalla, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
      'porConexion', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(conexion, 'no informa') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
      'porMemoria', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(memoria, 'no informa') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
      'porNucleos', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(nucleos, 'no informa') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
      'porTema', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(tema, 'no informa') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
      'porOrigen', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(origen, 'directo') AS nombre, COUNT(DISTINCT visitante) AS visitantes
          FROM ev GROUP BY 1 ORDER BY visitantes DESC LIMIT 20) t), '[]'::json),
      'porFidelidad', COALESCE((SELECT json_agg(t) FROM (
          SELECT CASE WHEN dias_activos = 1 THEN 'un solo día' WHEN dias_activos <= 3 THEN '2 a 3 días' ELSE '4 días o más' END AS nombre,
                 COUNT(*) AS visitantes
          FROM vis GROUP BY 1 ORDER BY MIN(dias_activos)) t), '[]'::json),
      'porDiaSemana', COALESCE((
        SELECT json_agg(json_build_object('nombre', d.etiqueta, 'visitantes', COALESCE(v.n, 0)) ORDER BY i)
        FROM (VALUES (1,'lunes'),(2,'martes'),(3,'miércoles'),(4,'jueves'),(5,'viernes'),(6,'sábado'),(7,'domingo')) AS d(i, etiqueta)
        LEFT JOIN (SELECT EXTRACT(ISODOW FROM dia)::INT AS i, COUNT(*) AS n FROM vd GROUP BY 1) v USING (i)
      ), '[]'::json),
      'porHora', COALESCE((
        SELECT json_agg(json_build_object('hora', h, 'vistas', COALESCE(v.n, 0)) ORDER BY h)
        FROM generate_series(0, 23) AS h
        LEFT JOIN (SELECT hora, COUNT(*) AS n FROM ev WHERE tipo = 'pagina' GROUP BY hora) v ON v.hora = h
      ), '[]'::json),
      'porDia', COALESCE((
        SELECT json_agg(json_build_object('dia', d::DATE, 'vistas', COALESCE(v.n, 0)) ORDER BY d)
        FROM generate_series(hoy - (dias - 1), hoy, INTERVAL '1 day') AS d
        LEFT JOIN (SELECT dia, COUNT(*) AS n FROM ev WHERE tipo = 'pagina' GROUP BY dia) v ON v.dia = d::DATE
      ), '[]'::json),
      'mapaAcciones', COALESCE((SELECT json_agg(t) FROM (
          SELECT tipo AS nombre, COUNT(*) AS veces, COUNT(DISTINCT visitante) AS visitantes
          FROM ev WHERE tipo LIKE 'mapa3d_%' GROUP BY tipo ORDER BY veces DESC) t), '[]'::json),
      'mapaZonas', COALESCE((SELECT json_agg(t) FROM (
          SELECT detalle ->> 'nombre' AS nombre, COUNT(*) AS veces
          FROM ev WHERE tipo IN ('mapa3d_aislar', 'mapa3d_zona') AND detalle ? 'nombre'
          GROUP BY 1 ORDER BY veces DESC LIMIT 15) t), '[]'::json),
      'mapaIconos', COALESCE((SELECT json_agg(t) FROM (
          SELECT COALESCE(detalle ->> 'nombre', detalle ->> 'tipo') AS nombre, COUNT(*) AS veces
          FROM ev WHERE tipo = 'mapa3d_icono' GROUP BY 1 ORDER BY veces DESC LIMIT 15) t), '[]'::json),
      'mapaCapas', COALESCE((SELECT json_agg(t) FROM (
          SELECT detalle ->> 'nombre' AS nombre, COUNT(*) AS veces
          FROM ev WHERE tipo = 'mapa3d_capa' AND detalle ? 'nombre' GROUP BY 1 ORDER BY veces DESC LIMIT 15) t), '[]'::json)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resumen_uso(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resumen_uso(INT) TO authenticated;
