-- ============================================================
-- 021_puntos_por_seccion.sql
-- Gamificación: puntos por recorrer cada parte del sitio. Requiere la 013 y la 015.
--
-- · «Conoce tu alcaldía» paga por CADA secretaría, además de sus niveles. Una secretaría cuenta
--   cuando la persona baja más allá de la mitad de su ficha (/responsables/:dep): vio_secretaria.
-- · «Recorre RECUAPP» (nuevo) paga por CADA sección del sitio (inicio, mapas, plan, biblioteca,
--   documentos, catálogo 3D, interactuemos…), con la misma regla de pasar la mitad: vio_seccion.
--   Las secciones válidas son referencias de tipo 'seccion'; los códigos los usa
--   src/app/core/juego-secciones.ts (mantener las dos listas iguales).
-- · Regla nueva, opcional, para logros «distintos»: "puntos_objeto": N → paga N puntos por cada
--   objeto distinto, una sola vez por objeto (clave logro:<codigo>:obj:<objeto>:<user_id>).
--   Los niveles (Bronce, Plata, Oro) se siguen pagando aparte.
-- ============================================================

-- ── Motor: pago por objeto ───────────────────────────────────
CREATE OR REPLACE FUNCTION public._evaluar_logro(p_user UUID, p_codigo TEXT)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  l           public.logros%ROWTYPE;
  v_prog      INT;
  v_total     INT;
  v_alcanzado INT := 0;
  v_item      JSONB;
  v_nuevos    JSONB := '[]'::jsonb;
  v_pobj      INT;
  o           RECORD;
BEGIN
  SELECT * INTO l FROM public.logros WHERE codigo = p_codigo;
  IF NOT FOUND THEN
    RETURN v_nuevos;
  END IF;

  -- puntos por cada objeto distinto (p. ej. cada secretaría recorrida)
  v_pobj := COALESCE((l.regla->>'puntos_objeto')::INT, 0);
  IF l.regla->>'tipo' = 'distintos' AND v_pobj > 0 THEN
    FOR o IN
      SELECT DISTINCT e.objeto, COALESCE(r.nombre, e.objeto) AS nombre
      FROM public.eventos e
      LEFT JOIN public.tipos_evento t ON t.tipo = e.tipo
      LEFT JOIN public.referencias  r ON r.tipo = t.objeto_tipo AND r.codigo = e.objeto
      WHERE e.user_id = p_user AND e.tipo = l.regla->>'evento' AND e.objeto <> ''
        AND (l.regla->>'objeto' IS NULL OR e.objeto = l.regla->>'objeto')
    LOOP
      INSERT INTO public.puntos_movimientos (user_id, puntos, motivo, logro, nivel, clave)
      VALUES (p_user, v_pobj, left(l.nombre || ' · ' || o.nombre, 200), l.codigo, NULL,
              format('logro:%s:obj:%s:%s', l.codigo, o.objeto, p_user))
      ON CONFLICT (clave) DO NOTHING;

      IF FOUND THEN
        v_nuevos := v_nuevos || jsonb_build_object(
          'codigo',       l.codigo,
          'nombre',       l.nombre,
          'nivel',        NULL,
          'nivel_nombre', o.nombre,
          'puntos',       v_pobj,
          'icono',        l.icono
        );
      END IF;
    END LOOP;
  END IF;

  v_prog  := public._progreso_logro(p_user, l.regla, l.codigo);
  v_total := jsonb_array_length(l.niveles);

  FOR i IN 0 .. v_total - 1 LOOP
    v_item := l.niveles->i;
    EXIT WHEN v_prog < public._umbral_nivel(l.regla, v_item);
    v_alcanzado := i + 1;

    INSERT INTO public.puntos_movimientos (user_id, puntos, motivo, logro, nivel, clave)
    VALUES (
      p_user,
      COALESCE((v_item->>'puntos')::INT, 0),
      left(l.nombre || COALESCE(' · ' || (v_item->>'nombre'), ''), 200),
      l.codigo,
      i + 1,
      format('logro:%s:%s:%s', l.codigo, i + 1, p_user)
    )
    ON CONFLICT (clave) DO NOTHING;

    IF FOUND THEN
      v_nuevos := v_nuevos || jsonb_build_object(
        'codigo',       l.codigo,
        'nombre',       l.nombre,
        'nivel',        i + 1,
        'nivel_nombre', v_item->>'nombre',
        'puntos',       COALESCE((v_item->>'puntos')::INT, 0),
        'icono',        l.icono
      );
    END IF;
  END LOOP;

  INSERT INTO public.logros_usuario (user_id, logro, progreso, nivel, completado, actualizado)
  VALUES (p_user, l.codigo, v_prog, v_alcanzado,
          CASE WHEN v_alcanzado = v_total THEN NOW() END, NOW())
  ON CONFLICT (user_id, logro) DO UPDATE SET
    progreso    = EXCLUDED.progreso,
    nivel       = GREATEST(public.logros_usuario.nivel, EXCLUDED.nivel),
    completado  = COALESCE(public.logros_usuario.completado, EXCLUDED.completado),
    actualizado = NOW();

  RETURN v_nuevos;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._evaluar_logro(UUID, TEXT) FROM PUBLIC, anon, authenticated;


-- ── Catálogo ─────────────────────────────────────────────────
UPDATE public.tipos_evento
SET descripcion = 'Recorrió más de la mitad de la ficha de una dependencia'
WHERE tipo = 'vio_secretaria';

UPDATE public.logros
SET descripcion = 'Recorre la ficha de cada secretaría y dependencia hasta pasar la mitad: 5 puntos por cada una, y más al llegar a 3, a 10 y a todas. Cada secretaría y cada nivel se ganan una sola vez.',
    regla       = '{"tipo":"distintos","evento":"vio_secretaria","puntos_objeto":5}'
WHERE codigo = 'SECRETARIAS';

-- ── Secciones del sitio ──────────────────────────────────────
ALTER TABLE public.referencias DROP CONSTRAINT IF EXISTS referencias_tipo_check;
ALTER TABLE public.referencias ADD CONSTRAINT referencias_tipo_check
  CHECK (tipo IN ('dependencia', 'linea', 'sector', 'programa', 'zona', 'seccion'));

INSERT INTO public.referencias (tipo, dane, codigo, nombre, padre) VALUES
  ('seccion', '05308', 'inicio',        'Inicio',              NULL),
  ('seccion', '05308', 'mapa3d',        'Mapa 3D',             NULL),
  ('seccion', '05308', 'mapa',          'Mapa territorial',    NULL),
  ('seccion', '05308', 'plan',          'El plan en claro',    NULL),
  ('seccion', '05308', 'responsables',  'Responsables',        NULL),
  ('seccion', '05308', 'nosotros',      'Quiénes somos',       NULL),
  ('seccion', '05308', 'documentos',    'Documentos',          NULL),
  ('seccion', '05308', 'biblioteca',    'Biblioteca',          NULL),
  ('seccion', '05308', 'catalogo',      'Catálogo 3D',         NULL),
  ('seccion', '05308', 'interactuemos', 'Interactuemos',       NULL),
  ('seccion', '05308', 'foros',         'Foros',               NULL),
  ('seccion', '05308', 'actividades',   'Actividades',         NULL)
ON CONFLICT (tipo, dane, codigo) DO UPDATE SET nombre = EXCLUDED.nombre;

INSERT INTO public.tipos_evento (tipo, origen, objeto_tipo, tope_diario, descripcion) VALUES
  ('vio_seccion', 'cliente', 'seccion', 30, 'Recorrió más de la mitad de una sección del sitio')
ON CONFLICT (tipo) DO UPDATE SET
  origen = EXCLUDED.origen, objeto_tipo = EXCLUDED.objeto_tipo,
  tope_diario = EXCLUDED.tope_diario, descripcion = EXCLUDED.descripcion;

INSERT INTO public.logros (codigo, nombre, descripcion, icono, categoria, audiencia, regla, niveles, orden) VALUES
  ('SECCIONES', 'Recorre RECUAPP',
   'Recorre cada sección del sitio (mapas, plan, biblioteca, documentos, foros…) hasta pasar la mitad (la biblioteca, una cuarta parte): 5 puntos por cada una, y más al llegar a 4, a 8 y a todas. Cada sección y cada nivel se ganan una sola vez.',
   'brujula', 'exploracion', 'todos',
   '{"tipo":"distintos","evento":"vio_seccion","puntos_objeto":5}',
   '[{"n":4,"puntos":10,"nombre":"Bronce"},{"n":8,"puntos":25,"nombre":"Plata"},{"n":"todas","puntos":50,"nombre":"Oro"}]', 95)
ON CONFLICT (codigo) DO UPDATE SET
  nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion, icono = EXCLUDED.icono,
  categoria = EXCLUDED.categoria, audiencia = EXCLUDED.audiencia, regla = EXCLUDED.regla,
  niveles = EXCLUDED.niveles, orden = EXCLUDED.orden;

-- Nota: las visitas registradas antes de esta migración (bastaba abrir la ficha) siguen en eventos.
-- Se pagan por secretaría la próxima vez que esa persona complete una ficha, porque _evaluar_logro
-- recorre todos sus objetos distintos. Para borrarlas en vez de pagarlas:
--   DELETE FROM public.eventos WHERE tipo = 'vio_secretaria' AND creado < NOW();
