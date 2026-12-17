-- ============================================================
-- 029_eventos_uso.sql
-- Estadísticas de uso agregadas y anónimas (política de privacidad, sección 4.1).
-- Cada evento es una página vista o una acción en el mapa 3D. Solo se guarda el id anónimo del
-- navegador (el mismo del contador de visitantes), sin IP, sin nombre y sin cruzarlo con la cuenta.
-- El navegador solo envía eventos después de que la persona acepta el aviso de privacidad
-- (AnaliticaService). Quedan fuera los admins, los robots y localhost.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.eventos_uso (
  id          BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  creado      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dia         DATE        NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Bogota')::DATE,
  hora        SMALLINT    NOT NULL DEFAULT EXTRACT(HOUR FROM NOW() AT TIME ZONE 'America/Bogota')::SMALLINT,
  visitante   UUID        NOT NULL,
  tipo        TEXT        NOT NULL,   -- 'pagina' o una acción del mapa 3D
  ruta        TEXT        NOT NULL,   -- ruta sin parámetros ni fragmento, p. ej. /mapa3d
  detalle     JSONB       NOT NULL DEFAULT '{}'::jsonb,
  dispositivo TEXT,                   -- 'movil' | 'tableta' | 'escritorio'
  navegador   TEXT,                   -- Chrome, Safari, Firefox, Edge…
  sistema     TEXT,                   -- Windows, Android, iOS, macOS, Linux…
  idioma      TEXT,                   -- es, en…
  pantalla    TEXT,                   -- ancho en cubos: <480, 480-767, 768-1199, 1200-1919, 1920+
  recurrente  BOOLEAN,                -- ¿ya había visitado el sitio antes de hoy?
  origen      TEXT,                   -- sitio de donde llegó (host) o campaña ?utm_source; 'directo' si ninguno
  CONSTRAINT eventos_uso_tipo_ck CHECK (tipo IN ('pagina', 'mapa3d_aislar', 'mapa3d_icono', 'mapa3d_capa', 'mapa3d_zona')),
  CONSTRAINT eventos_uso_ruta_ck CHECK (char_length(ruta) <= 200),
  CONSTRAINT eventos_uso_detalle_ck CHECK (pg_column_size(detalle) <= 1024)
);

CREATE INDEX IF NOT EXISTS eventos_uso_dia_tipo_idx ON public.eventos_uso (dia, tipo);
CREATE INDEX IF NOT EXISTS eventos_uso_visitante_dia_idx ON public.eventos_uso (visitante, dia);

-- RLS sin policies ni GRANT: nadie lee ni escribe la tabla desde el cliente; solo las funciones de abajo.
ALTER TABLE public.eventos_uso ENABLE ROW LEVEL SECURITY;

-- ── registrar_evento(...) — pública ──────────────────────────
-- p_cliente trae {dispositivo, navegador, sistema, idioma, pantalla, recurrente}.
-- Techos: 40 000 eventos al día en total y 300 por navegador al día, para que un script con ids
-- inventados no llene la base. Ignora a los admins.
CREATE OR REPLACE FUNCTION public.registrar_evento(
  p_visitante UUID,
  p_tipo      TEXT,
  p_ruta      TEXT,
  p_detalle   JSONB DEFAULT '{}'::jsonb,
  p_cliente   JSONB DEFAULT '{}'::jsonb,
  p_origen    TEXT  DEFAULT NULL
)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hoy DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  disp TEXT := p_cliente ->> 'dispositivo';
BEGIN
  IF p_visitante IS NULL OR p_tipo IS NULL OR p_ruta IS NULL OR public.get_my_role() = 'admin' THEN
    RETURN;
  END IF;
  IF p_tipo NOT IN ('pagina', 'mapa3d_aislar', 'mapa3d_icono', 'mapa3d_capa', 'mapa3d_zona') THEN
    RETURN;
  END IF;
  IF disp IS NOT NULL AND disp NOT IN ('movil', 'tableta', 'escritorio') THEN disp := NULL; END IF;

  IF (SELECT COUNT(*) FROM public.eventos_uso WHERE dia = hoy) >= 40000 THEN RETURN; END IF;
  IF (SELECT COUNT(*) FROM public.eventos_uso WHERE dia = hoy AND visitante = p_visitante) >= 300 THEN RETURN; END IF;

  INSERT INTO public.eventos_uso (visitante, tipo, ruta, detalle, dispositivo, navegador, sistema, idioma, pantalla, recurrente, origen)
  VALUES (
    p_visitante, p_tipo, LEFT(p_ruta, 200), COALESCE(p_detalle, '{}'::jsonb), disp,
    LEFT(p_cliente ->> 'navegador', 30), LEFT(p_cliente ->> 'sistema', 30), LEFT(p_cliente ->> 'idioma', 10),
    LEFT(p_cliente ->> 'pantalla', 12), (p_cliente ->> 'recurrente')::BOOLEAN, LEFT(p_origen, 100)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_evento(UUID, TEXT, TEXT, JSONB, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_evento(UUID, TEXT, TEXT, JSONB, JSONB, TEXT) TO anon, authenticated;

-- ── resumen_uso(dias) — solo admin ───────────────────────────
-- Todo lo agregado de los últimos N días: páginas, dispositivos, navegadores, sistemas, idiomas, pantallas,
-- horas del día, orígenes, nuevos vs recurrentes, serie diaria y lo que se hace en el mapa 3D.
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

  RETURN json_build_object(
    'dias', dias,
    'paginasVistas', (SELECT COUNT(*) FROM public.eventos_uso WHERE tipo = 'pagina' AND dia > hoy - dias),
    'visitantes',    (SELECT COUNT(DISTINCT visitante) FROM public.eventos_uso WHERE dia > hoy - dias),
    'recurrentes',   (SELECT COUNT(DISTINCT visitante) FROM public.eventos_uso WHERE dia > hoy - dias AND recurrente IS TRUE),
    'accionesMapa',  (SELECT COUNT(*) FROM public.eventos_uso WHERE tipo LIKE 'mapa3d_%' AND dia > hoy - dias),
    'porPagina', COALESCE((
      SELECT json_agg(t) FROM (
        SELECT ruta AS nombre, COUNT(*) AS vistas, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE tipo = 'pagina' AND dia > hoy - dias
        GROUP BY ruta ORDER BY vistas DESC LIMIT 30
      ) t), '[]'::json),
    'porDispositivo', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(dispositivo, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE dia > hoy - dias GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
    'porNavegador', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(navegador, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE dia > hoy - dias GROUP BY 1 ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
    'porSistema', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(sistema, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE dia > hoy - dias GROUP BY 1 ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
    'porIdioma', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(idioma, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE dia > hoy - dias GROUP BY 1 ORDER BY visitantes DESC LIMIT 10) t), '[]'::json),
    'porPantalla', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(pantalla, 'desconocido') AS nombre, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE dia > hoy - dias GROUP BY 1 ORDER BY visitantes DESC) t), '[]'::json),
    'porOrigen', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(origen, 'directo') AS nombre, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE dia > hoy - dias GROUP BY 1 ORDER BY visitantes DESC LIMIT 20) t), '[]'::json),
    'porHora', COALESCE((
      SELECT json_agg(json_build_object('hora', h, 'vistas', COALESCE(v.n, 0)) ORDER BY h)
      FROM generate_series(0, 23) AS h
      LEFT JOIN (SELECT hora, COUNT(*) AS n FROM public.eventos_uso
                 WHERE tipo = 'pagina' AND dia > hoy - dias GROUP BY hora) v ON v.hora = h
    ), '[]'::json),
    'porDia', COALESCE((
      SELECT json_agg(json_build_object('dia', d::DATE, 'vistas', COALESCE(v.n, 0)) ORDER BY d)
      FROM generate_series(hoy - (dias - 1), hoy, INTERVAL '1 day') AS d
      LEFT JOIN (SELECT dia, COUNT(*) AS n FROM public.eventos_uso
                 WHERE tipo = 'pagina' AND dia > hoy - dias GROUP BY dia) v ON v.dia = d::DATE
    ), '[]'::json),
    -- mapa 3D: lo que más se toca (el nombre sale del detalle que manda el navegador)
    'mapaAcciones', COALESCE((SELECT json_agg(t) FROM (
        SELECT tipo AS nombre, COUNT(*) AS veces, COUNT(DISTINCT visitante) AS visitantes
        FROM public.eventos_uso WHERE tipo LIKE 'mapa3d_%' AND dia > hoy - dias GROUP BY tipo ORDER BY veces DESC) t), '[]'::json),
    'mapaZonas', COALESCE((SELECT json_agg(t) FROM (
        SELECT detalle ->> 'nombre' AS nombre, COUNT(*) AS veces
        FROM public.eventos_uso WHERE tipo IN ('mapa3d_aislar', 'mapa3d_zona') AND detalle ? 'nombre' AND dia > hoy - dias
        GROUP BY 1 ORDER BY veces DESC LIMIT 15) t), '[]'::json),
    'mapaIconos', COALESCE((SELECT json_agg(t) FROM (
        SELECT COALESCE(detalle ->> 'nombre', detalle ->> 'tipo') AS nombre, COUNT(*) AS veces
        FROM public.eventos_uso WHERE tipo = 'mapa3d_icono' AND dia > hoy - dias
        GROUP BY 1 ORDER BY veces DESC LIMIT 15) t), '[]'::json),
    'mapaCapas', COALESCE((SELECT json_agg(t) FROM (
        SELECT detalle ->> 'nombre' AS nombre, COUNT(*) AS veces
        FROM public.eventos_uso WHERE tipo = 'mapa3d_capa' AND detalle ? 'nombre' AND dia > hoy - dias
        GROUP BY 1 ORDER BY veces DESC LIMIT 15) t), '[]'::json)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resumen_uso(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resumen_uso(INT) TO authenticated;
