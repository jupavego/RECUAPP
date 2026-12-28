-- ============================================================
-- 033_detalle_visitas.sql
-- Lectura completa de las estadísticas de uso (029 y 031) para /admin/visitas. No guarda ningún dato nuevo:
-- solo entrega, sin recortes, lo que ya está en eventos_uso.
--
-- Una «visita» es un navegador en un día de Colombia con al menos una página vista. Todo sale agregado (conteos por
-- lugar, día, página, equipo…): nunca se entrega el código del navegador ni el recorrido de una visita concreta,
-- como dice la política de privacidad, sección 4.1.
-- ============================================================

CREATE OR REPLACE FUNCTION public.detalle_visitas(p_dias INT DEFAULT 30)
RETURNS JSON
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hoy  DATE := (NOW() AT TIME ZONE 'America/Bogota')::DATE;
  v_dias INT  := LEAST(GREATEST(COALESCE(p_dias, 30), 1), 365);
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH
    -- el doble del periodo (para comparar con el anterior) y nunca menos de 30 días (los que pinta el mapa)
    ev AS (SELECT * FROM public.eventos_uso WHERE dia > v_hoy - GREATEST(v_dias * 2, 30)),
    -- una fila por visita; de cada dato se toma el primero que informó el navegador ese día
    todas AS (
      SELECT visitante, dia,
        COUNT(*) FILTER (WHERE tipo = 'pagina') AS paginas,
        COUNT(*) FILTER (WHERE tipo LIKE 'mapa3d_%') AS acciones,
        COALESCE(SUM(segundos) FILTER (WHERE tipo = 'tiempo'), 0) AS segs,
        (ARRAY_AGG(ruta ORDER BY creado) FILTER (WHERE tipo = 'pagina'))[1] AS entrada,
        (ARRAY_AGG(ruta ORDER BY creado DESC) FILTER (WHERE tipo = 'pagina'))[1] AS salida,
        (ARRAY_AGG(pais ORDER BY creado) FILTER (WHERE pais IS NOT NULL))[1] AS pais,
        -- departamento y ciudad salen del mismo evento, para no cruzar dos lugares
        (ARRAY_AGG(region ORDER BY (ciudad IS NULL), creado) FILTER (WHERE region IS NOT NULL OR ciudad IS NOT NULL))[1] AS region,
        (ARRAY_AGG(ciudad ORDER BY (ciudad IS NULL), creado) FILTER (WHERE region IS NOT NULL OR ciudad IS NOT NULL))[1] AS ciudad,
        (ARRAY_AGG(origen ORDER BY creado) FILTER (WHERE origen IS NOT NULL))[1] AS origen,
        (ARRAY_AGG(dispositivo ORDER BY creado) FILTER (WHERE dispositivo IS NOT NULL))[1] AS dispositivo,
        (ARRAY_AGG(navegador ORDER BY creado) FILTER (WHERE navegador IS NOT NULL))[1] AS navegador,
        (ARRAY_AGG(sistema ORDER BY creado) FILTER (WHERE sistema IS NOT NULL))[1] AS sistema,
        (ARRAY_AGG(idioma ORDER BY creado) FILTER (WHERE idioma IS NOT NULL))[1] AS idioma,
        (ARRAY_AGG(pantalla ORDER BY creado) FILTER (WHERE pantalla IS NOT NULL))[1] AS pantalla,
        (ARRAY_AGG(conexion ORDER BY creado) FILTER (WHERE conexion IS NOT NULL))[1] AS conexion,
        (ARRAY_AGG(memoria ORDER BY creado) FILTER (WHERE memoria IS NOT NULL))[1] AS memoria,
        (ARRAY_AGG(nucleos ORDER BY creado) FILTER (WHERE nucleos IS NOT NULL))[1] AS nucleos,
        (ARRAY_AGG(tema ORDER BY creado) FILTER (WHERE tema IS NOT NULL))[1] AS tema,
        BOOL_OR(instalada) AS instalada,
        BOOL_OR(ahorro_datos) AS ahorro,
        COALESCE(BOOL_OR(recurrente), FALSE) AS recurrente
      FROM ev GROUP BY visitante, dia
    ),
    vt AS (SELECT * FROM todas WHERE paginas > 0),
    v  AS (SELECT * FROM vt WHERE dia > v_hoy - v_dias),
    va AS (SELECT * FROM vt WHERE dia <= v_hoy - v_dias AND dia > v_hoy - v_dias * 2),
    e  AS (SELECT * FROM ev WHERE dia > v_hoy - v_dias),
    fieles AS (SELECT visitante, COUNT(*) AS dias_activos FROM v GROUP BY visitante),
    -- cada visita repetida por cada dato que se captó de ella: un solo cálculo sirve para todos los desgloses
    seg AS (
      SELECT d.campo, d.valor, v.visitante, v.paginas, v.acciones, v.segs, v.recurrente
      FROM v JOIN fieles f ON f.visitante = v.visitante
      CROSS JOIN LATERAL (VALUES
        ('pais', v.pais), ('region', v.region),
        ('ciudad', v.ciudad || COALESCE(' (' || v.region || ')', '')),
        ('origen', COALESCE(v.origen, 'directo')),
        ('entrada', v.entrada), ('salida', v.salida),
        ('dispositivo', v.dispositivo), ('navegador', v.navegador), ('sistema', v.sistema),
        ('equipo', COALESCE(v.dispositivo, '—') || ' · ' || COALESCE(v.sistema, '—') || ' · ' || COALESCE(v.navegador, '—')),
        ('idioma', v.idioma), ('pantalla', v.pantalla), ('conexion', v.conexion), ('memoria', v.memoria),
        ('nucleos', v.nucleos), ('tema', v.tema),
        ('instalada', CASE WHEN v.instalada THEN 'app instalada' WHEN NOT v.instalada THEN 'en el navegador' END),
        ('ahorro', CASE WHEN v.ahorro THEN 'con ahorro de datos' WHEN NOT v.ahorro THEN 'sin ahorro de datos' END),
        ('tipo', CASE WHEN v.recurrente THEN 'ya había venido' ELSE 'primera vez' END),
        ('fidelidad', CASE WHEN f.dias_activos = 1 THEN 'un solo día' WHEN f.dias_activos <= 3 THEN '2 a 3 días' ELSE '4 días o más' END),
        ('profundidad', CASE WHEN v.paginas = 1 THEN '1 página' WHEN v.paginas <= 3 THEN '2 a 3 páginas'
                             WHEN v.paginas <= 9 THEN '4 a 9 páginas' ELSE '10 páginas o más' END),
        ('duracion', CASE WHEN v.segs = 0 THEN 'sin medir' WHEN v.segs < 30 THEN 'menos de 30 s' WHEN v.segs < 120 THEN '30 s a 2 min'
                          WHEN v.segs < 600 THEN '2 a 10 min' ELSE 'más de 10 min' END)
      ) AS d(campo, valor)
    )
    SELECT json_build_object(
      'dias', v_dias,
      'hoy', v_hoy,
      'desde', (SELECT MIN(dia) FROM public.eventos_uso),
      -- visitas que sumó el contador del sitio en el periodo: incluye a quien no aceptó el aviso
      'visitasSitio', (SELECT COUNT(*) FROM public.visitas WHERE dia > v_hoy - v_dias),
      'actual', (SELECT json_build_object(
          'visitas', COUNT(*), 'visitantes', COUNT(DISTINCT visitante), 'paginas', COALESCE(SUM(paginas), 0),
          'segundos', ROUND(AVG(segs) FILTER (WHERE segs > 0)), 'acciones', COALESCE(SUM(acciones), 0),
          'conMapa', COUNT(*) FILTER (WHERE acciones > 0), 'recurrentes', COUNT(*) FILTER (WHERE recurrente),
          'rebote', COUNT(*) FILTER (WHERE paginas = 1 AND acciones = 0)) FROM v),
      'anterior', (SELECT json_build_object(
          'visitas', COUNT(*), 'visitantes', COUNT(DISTINCT visitante), 'paginas', COALESCE(SUM(paginas), 0),
          'segundos', ROUND(AVG(segs) FILTER (WHERE segs > 0)), 'acciones', COALESCE(SUM(acciones), 0),
          'conMapa', COUNT(*) FILTER (WHERE acciones > 0), 'recurrentes', COUNT(*) FILTER (WHERE recurrente),
          'rebote', COUNT(*) FILTER (WHERE paginas = 1 AND acciones = 0)) FROM va),
      -- mapa: siempre los últimos 30 días, por lugar y día («hace» 0 = hoy)
      'lugares', COALESCE((SELECT json_agg(t) FROM (
          SELECT v_hoy - dia AS hace, pais, region, ciudad, COUNT(*) AS visitas, SUM(paginas) AS paginas,
                 SUM(segs) AS segundos, SUM(acciones) AS acciones
          FROM vt WHERE dia > v_hoy - 30 GROUP BY dia, pais, region, ciudad ORDER BY dia DESC) t), '[]'::json),
      'porDia', COALESCE((SELECT json_agg(t) FROM (
          SELECT g.n AS hace, (v_hoy - g.n) AS dia, COALESCE(x.visitas, 0) AS visitas, COALESCE(x.vuelven, 0) AS vuelven,
                 COALESCE(x.paginas, 0) AS paginas, COALESCE(x.acciones, 0) AS acciones, COALESCE(x.segundos, 0) AS segundos,
                 COALESCE(s.sitio, 0) AS sitio
          FROM generate_series(0, v_dias - 1) AS g(n)
          LEFT JOIN (SELECT dia, COUNT(*) AS visitas, COUNT(*) FILTER (WHERE recurrente) AS vuelven, SUM(paginas) AS paginas,
                            SUM(acciones) AS acciones, SUM(segs) AS segundos FROM v GROUP BY dia) x ON x.dia = v_hoy - g.n
          LEFT JOIN (SELECT dia, COUNT(*) AS sitio FROM public.visitas GROUP BY dia) s ON s.dia = v_hoy - g.n
          ORDER BY g.n DESC) t), '[]'::json),
      -- día de la semana (1 = lunes) × hora de Colombia
      'horario', COALESCE((SELECT json_agg(t) FROM (
          SELECT EXTRACT(ISODOW FROM dia)::INT AS diasem, hora, COUNT(*) AS vistas, COUNT(DISTINCT visitante) AS visitantes
          FROM e WHERE tipo = 'pagina' GROUP BY 1, 2 ORDER BY 1, 2) t), '[]'::json),
      'paginas', COALESCE((SELECT json_agg(t) FROM (
          SELECT p.ruta, p.vistas, p.visitantes, COALESCE(en.n, 0) AS entradas, COALESCE(sa.n, 0) AS salidas,
                 ti.media AS segundos, COALESCE(ti.total, 0) AS total
          FROM (SELECT ruta, COUNT(*) AS vistas, COUNT(DISTINCT visitante) AS visitantes FROM e WHERE tipo = 'pagina' GROUP BY ruta) p
          LEFT JOIN (SELECT entrada, COUNT(*) AS n FROM v GROUP BY entrada) en ON en.entrada = p.ruta
          LEFT JOIN (SELECT salida, COUNT(*) AS n FROM v GROUP BY salida) sa ON sa.salida = p.ruta
          LEFT JOIN (SELECT ruta, ROUND(AVG(segundos)) AS media, SUM(segundos) AS total FROM e
                     WHERE tipo = 'tiempo' AND segundos >= 1 GROUP BY ruta) ti ON ti.ruta = p.ruta
          ORDER BY p.vistas DESC, p.ruta LIMIT 500) t), '[]'::json),
      'segmentos', COALESCE((SELECT json_agg(t) FROM (
          SELECT campo, COALESCE(valor, 'no informa') AS valor, COUNT(*) AS visitas, COUNT(DISTINCT visitante) AS visitantes,
                 SUM(paginas) AS paginas, ROUND(AVG(segs) FILTER (WHERE segs > 0)) AS segundos,
                 COUNT(*) FILTER (WHERE acciones > 0) AS mapa, COUNT(*) FILTER (WHERE paginas = 1 AND acciones = 0) AS rebote
          FROM seg GROUP BY 1, 2 ORDER BY campo, visitas DESC, 2 LIMIT 3000) t), '[]'::json),
      'mapa', COALESCE((SELECT json_agg(t) FROM (
          SELECT tipo, COALESCE(detalle ->> 'nombre', detalle ->> 'tipo', '—') AS nombre, detalle ->> 'tipo' AS categoria,
                 COUNT(*) AS veces, COUNT(DISTINCT visitante) AS visitantes
          FROM e WHERE tipo LIKE 'mapa3d_%' GROUP BY 1, 2, 3 ORDER BY veces DESC, 2 LIMIT 1000) t), '[]'::json)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.detalle_visitas(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.detalle_visitas(INT) TO authenticated;
