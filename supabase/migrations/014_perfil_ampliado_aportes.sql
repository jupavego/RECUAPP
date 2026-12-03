-- ============================================================
-- 014_perfil_ampliado_aportes.sql
-- Gamificación, fase 1 (docs/gamificacion/fase-1.md) · paso 3 de 5. Requiere la 013.
--
-- · consentimientos: autorizaciones de tratamiento de datos (Ley 1581 de 2012). Cada bloque solo se
--   guarda con su autorización vigente; retirarla borra los datos de ese bloque.
-- · perfil_ampliado: estrato, educación, profesión y temas de interés (sectores del plan).
-- · perfil_sensible: población vulnerable. Dato sensible: tabla aparte que NINGÚN admin lee fila por
--   fila; la alcaldía solo ve agregados (resumen_poblacion) que ocultan grupos de menos de 5 personas.
--   «Prefiero no responder» da los mismos puntos: los puntos premian completar, no compran datos.
-- · aportes: participar, propuesta, necesidad y solución, clasificados por línea, sector, programa y
--   zona. Dan pocos puntos al enviarse (solo el primero) y la mayoría cuando una secretaría los
--   marca como útiles.
-- ============================================================


-- ── consentimientos ──────────────────────────────────────────
-- Solo se agregan filas: la última de cada (usuario, finalidad) es la que vale.
CREATE TABLE IF NOT EXISTS public.consentimientos (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  finalidad  TEXT NOT NULL CHECK (finalidad IN ('perfil', 'datos_sensibles', 'aportes')),
  version    TEXT NOT NULL CHECK (char_length(version) BETWEEN 1 AND 20),
  aceptado   BOOLEAN NOT NULL,
  creado     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS consentimientos_user_idx
  ON public.consentimientos (user_id, finalidad, creado DESC, id DESC);

CREATE OR REPLACE FUNCTION public._consentimiento_vigente(p_user UUID, p_finalidad TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT aceptado FROM public.consentimientos
    WHERE user_id = p_user AND finalidad = p_finalidad
    ORDER BY creado DESC, id DESC
    LIMIT 1
  ), FALSE);
$$;


-- ── perfil_ampliado ──────────────────────────────────────────
-- El bloque «contacto» (teléfono) usa profiles.phone y lo vigila la 013.
CREATE TABLE IF NOT EXISTS public.perfil_ampliado (
  user_id      UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  estrato      TEXT CHECK (estrato IN ('1', '2', '3', '4', '5', '6', 'prefiero_no_decir')),
  educacion    TEXT CHECK (educacion IN ('ninguna', 'primaria', 'secundaria', 'tecnica', 'tecnologica',
                                         'universitaria', 'posgrado', 'prefiero_no_decir')),
  profesion    TEXT CHECK (profesion IS NULL OR char_length(profesion) BETWEEN 2 AND 120),
  temas        TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(temas) <= 20),
  actualizado  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ── perfil_sensible ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.perfil_sensible (
  user_id      UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  poblacion    TEXT[] NOT NULL CHECK (
                 cardinality(poblacion) BETWEEN 1 AND 12
                 AND poblacion <@ ARRAY[
                   'victima_conflicto', 'discapacidad', 'indigena', 'afrodescendiente', 'rrom',
                   'migrante', 'cabeza_de_hogar', 'adulto_mayor', 'lgbtiq', 'campesino',
                   'ninguna', 'prefiero_no_decir'
                 ]::TEXT[]
                 -- «ninguna» y «prefiero no responder» van solas
                 AND (NOT (poblacion && ARRAY['ninguna', 'prefiero_no_decir']::TEXT[]) OR cardinality(poblacion) = 1)
               ),
  actualizado  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ── Validación antes de guardar los bloques ──────────────────
CREATE OR REPLACE FUNCTION public.validar_perfil_ampliado()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER   -- consulta _consentimiento_vigente, que no está expuesta a la API
SET search_path = public
AS $$
BEGIN
  IF NOT public._consentimiento_vigente(NEW.user_id, 'perfil') THEN
    RAISE EXCEPTION 'sin_autorizacion' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM unnest(NEW.temas) t
             WHERE NOT EXISTS (SELECT 1 FROM public.referencias r
                               WHERE r.tipo = 'sector' AND r.codigo = t)) THEN
    RAISE EXCEPTION 'tema_desconocido' USING ERRCODE = '22023';
  END IF;

  NEW.profesion   := NULLIF(trim(NEW.profesion), '');
  NEW.temas       := ARRAY(SELECT DISTINCT unnest(NEW.temas));
  NEW.actualizado := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validar_perfil_ampliado ON public.perfil_ampliado;
CREATE TRIGGER validar_perfil_ampliado
  BEFORE INSERT OR UPDATE ON public.perfil_ampliado
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_perfil_ampliado();

CREATE OR REPLACE FUNCTION public.validar_perfil_sensible()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER   -- consulta _consentimiento_vigente, que no está expuesta a la API
SET search_path = public
AS $$
BEGIN
  IF NOT public._consentimiento_vigente(NEW.user_id, 'datos_sensibles') THEN
    RAISE EXCEPTION 'sin_autorizacion' USING ERRCODE = '42501';
  END IF;
  NEW.actualizado := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validar_perfil_sensible ON public.perfil_sensible;
CREATE TRIGGER validar_perfil_sensible
  BEFORE INSERT OR UPDATE ON public.perfil_sensible
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_perfil_sensible();


-- ── Eventos que emiten los bloques ───────────────────────────
-- Un bloque completo emite perfil_bloque/<bloque>. Si después se vacía, los puntos se conservan y la
-- clave única del libro mayor impide cobrarlos de nuevo.
CREATE OR REPLACE FUNCTION public.juego_eventos_perfil_ampliado()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nuevo BOOLEAN := TG_OP = 'INSERT';
BEGIN
  IF NEW.estrato IS NOT NULL AND NEW.educacion IS NOT NULL AND NEW.profesion IS NOT NULL
     AND (v_nuevo OR NEW.estrato   IS DISTINCT FROM OLD.estrato
                  OR NEW.educacion IS DISTINCT FROM OLD.educacion
                  OR NEW.profesion IS DISTINCT FROM OLD.profesion) THEN
    PERFORM public._registrar_evento_interno(NEW.user_id, 'perfil_bloque', 'sobre_ti');
  END IF;

  IF cardinality(NEW.temas) >= 1 AND (v_nuevo OR NEW.temas IS DISTINCT FROM OLD.temas) THEN
    PERFORM public._registrar_evento_interno(NEW.user_id, 'perfil_bloque', 'intereses');
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS juego_eventos_perfil_ampliado ON public.perfil_ampliado;
CREATE TRIGGER juego_eventos_perfil_ampliado
  AFTER INSERT OR UPDATE ON public.perfil_ampliado
  FOR EACH ROW
  EXECUTE FUNCTION public.juego_eventos_perfil_ampliado();

CREATE OR REPLACE FUNCTION public.juego_eventos_perfil_sensible()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- cualquier respuesta cuenta, incluida «prefiero no responder»
  PERFORM public._registrar_evento_interno(NEW.user_id, 'perfil_bloque', 'poblacion');
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS juego_eventos_perfil_sensible ON public.perfil_sensible;
CREATE TRIGGER juego_eventos_perfil_sensible
  AFTER INSERT OR UPDATE ON public.perfil_sensible
  FOR EACH ROW
  EXECUTE FUNCTION public.juego_eventos_perfil_sensible();


-- ── Retirar una autorización borra los datos de esa finalidad ──
-- Los aportes ya enviados se conservan: son participación ciudadana, no datos del perfil.
CREATE OR REPLACE FUNCTION public.aplicar_retiro_consentimiento()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT NEW.aceptado THEN
    IF NEW.finalidad = 'datos_sensibles' THEN
      DELETE FROM public.perfil_sensible WHERE user_id = NEW.user_id;
    ELSIF NEW.finalidad = 'perfil' THEN
      DELETE FROM public.perfil_ampliado WHERE user_id = NEW.user_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS aplicar_retiro_consentimiento ON public.consentimientos;
CREATE TRIGGER aplicar_retiro_consentimiento
  AFTER INSERT ON public.consentimientos
  FOR EACH ROW
  EXECUTE FUNCTION public.aplicar_retiro_consentimiento();


-- ── aportes ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.aportes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo            TEXT NOT NULL CHECK (tipo IN ('participar', 'propuesta', 'necesidad', 'solucion')),
  texto           TEXT NOT NULL CHECK (char_length(texto) BETWEEN 20 AND 1500),
  dane            TEXT NOT NULL CHECK (dane ~ '^[0-9]{5}$'),
  linea           TEXT NOT NULL,
  sector          TEXT NOT NULL,
  programa        TEXT,
  zona            TEXT,
  estado          TEXT NOT NULL DEFAULT 'recibido'
                  CHECK (estado IN ('recibido', 'revisado', 'util', 'descartado')),
  revisado_por    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  revisado_en     TIMESTAMPTZ,
  respuesta       TEXT CHECK (respuesta IS NULL OR char_length(respuesta) <= 2000),
  respondido_por  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  respondido_en   TIMESTAMPTZ,
  creado          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS aportes_user_idx   ON public.aportes (user_id, creado DESC);
CREATE INDEX IF NOT EXISTS aportes_bandeja_idx ON public.aportes (dane, estado, creado DESC);
CREATE INDEX IF NOT EXISTS aportes_linea_idx  ON public.aportes (dane, linea, sector);


-- ── enviar_aporte(...) — usuarios con sesión ─────────────────
-- Devuelve { id, logros }. Límites: 3 por usuario y día, 500 en total por día.
CREATE OR REPLACE FUNCTION public.enviar_aporte(
  p_tipo      TEXT,
  p_texto     TEXT,
  p_linea     TEXT,
  p_sector    TEXT,
  p_programa  TEXT DEFAULT NULL,
  p_zona      TEXT DEFAULT NULL,
  p_dane      TEXT DEFAULT '05308'
)
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid    UUID := auth.uid();
  v_id     UUID;
  v_prog   TEXT := NULLIF(trim(p_programa), '');
  v_zona   TEXT := NULLIF(trim(p_zona), '');
  v_logros JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  IF NOT public._consentimiento_vigente(v_uid, 'aportes') THEN
    RAISE EXCEPTION 'sin_autorizacion' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.referencias WHERE tipo = 'linea'  AND dane = p_dane AND codigo = p_linea)
  OR NOT EXISTS (SELECT 1 FROM public.referencias WHERE tipo = 'sector' AND dane = p_dane AND codigo = p_sector)
  OR (v_prog IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM public.referencias WHERE tipo = 'programa' AND dane = p_dane AND codigo = v_prog))
  OR (v_zona IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM public.referencias WHERE tipo = 'zona' AND dane = p_dane AND codigo = v_zona)) THEN
    RAISE EXCEPTION 'clasificacion_invalida' USING ERRCODE = '22023';
  END IF;

  IF (SELECT COUNT(*) FROM public.aportes WHERE creado > NOW() - INTERVAL '1 day') >= 500 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;
  IF (SELECT COUNT(*) FROM public.aportes
      WHERE user_id = v_uid
        AND (creado AT TIME ZONE 'America/Bogota')::DATE = public._hoy_co()) >= 3 THEN
    RAISE EXCEPTION 'limite_usuario' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.aportes (user_id, tipo, texto, dane, linea, sector, programa, zona)
  VALUES (v_uid, p_tipo, trim(p_texto), p_dane, p_linea, p_sector, v_prog, v_zona)
  RETURNING id INTO v_id;

  v_logros := public._registrar_evento_interno(v_uid, 'aporte_enviado', v_id::TEXT);

  RETURN jsonb_build_object('id', v_id, 'logros', v_logros);
END;
$$;


-- ── admin_revisar_aporte(id, estado, respuesta) — solo admin ──
-- Marcar «util» paga al autor (evento aporte_util). Volver a marcarlo no paga dos veces: el logro
-- cuenta aportes distintos.
CREATE OR REPLACE FUNCTION public.admin_revisar_aporte(
  p_id         UUID,
  p_estado     TEXT,
  p_respuesta  TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a      public.aportes%ROWTYPE;
  v_resp TEXT := NULLIF(trim(p_respuesta), '');
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;
  IF p_estado NOT IN ('recibido', 'revisado', 'util', 'descartado') THEN
    RAISE EXCEPTION 'estado_invalido' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO a FROM public.aportes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'aporte_desconocido' USING ERRCODE = '22023';
  END IF;

  UPDATE public.aportes SET
    estado         = p_estado,
    revisado_por   = auth.uid(),
    revisado_en    = NOW(),
    respuesta      = COALESCE(v_resp, respuesta),
    respondido_por = CASE WHEN v_resp IS NOT NULL THEN auth.uid() ELSE respondido_por END,
    respondido_en  = CASE WHEN v_resp IS NOT NULL THEN NOW()      ELSE respondido_en  END
  WHERE id = p_id;

  IF p_estado = 'util' THEN
    PERFORM public._registrar_evento_interno(a.user_id, 'aporte_util', p_id::TEXT);
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'aporte.revisar', 'aporte', p_id::TEXT,
          jsonb_build_object('de', a.estado, 'a', p_estado, 'respondio', v_resp IS NOT NULL));
END;
$$;


-- ── resumen_poblacion(dane) — solo admin ─────────────────────
-- Cuántas personas declararon cada grupo. Los grupos con menos de 5 salen como NULL («menos de 5»)
-- para que nadie se pueda identificar.
CREATE OR REPLACE FUNCTION public.resumen_poblacion(p_dane TEXT DEFAULT NULL)
RETURNS JSON
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Access denied: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH base AS (
      SELECT s.poblacion
      FROM public.perfil_sensible s
      JOIN public.profiles p ON p.id = s.user_id
      WHERE p_dane IS NULL OR p.dane = p_dane
    ),
    grupos AS (
      SELECT g AS grupo, COUNT(*) AS n FROM base, unnest(base.poblacion) g GROUP BY g
    )
    SELECT json_build_object(
      'respondieron', CASE WHEN (SELECT COUNT(*) FROM base) >= 5 THEN (SELECT COUNT(*) FROM base) END,
      'grupos', COALESCE((
        SELECT json_agg(json_build_object('grupo', grupo, 'personas', CASE WHEN n >= 5 THEN n END)
                        ORDER BY n DESC)
        FROM grupos
      ), '[]'::json)
    )
  );
END;
$$;


-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE public.consentimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfil_ampliado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfil_sensible ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aportes         ENABLE ROW LEVEL SECURITY;

-- consentimientos: cada quien lee y agrega los suyos; nadie edita ni borra (es la prueba de la autorización).
DROP POLICY IF EXISTS "consentimientos_select" ON public.consentimientos;
CREATE POLICY "consentimientos_select" ON public.consentimientos FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "consentimientos_insert" ON public.consentimientos;
CREATE POLICY "consentimientos_insert" ON public.consentimientos FOR INSERT
  TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

-- perfil_ampliado: el dueño todo; el admin lee.
DROP POLICY IF EXISTS "perfil_ampliado_select" ON public.perfil_ampliado;
CREATE POLICY "perfil_ampliado_select" ON public.perfil_ampliado FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "perfil_ampliado_insert" ON public.perfil_ampliado;
CREATE POLICY "perfil_ampliado_insert" ON public.perfil_ampliado FOR INSERT
  TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "perfil_ampliado_update" ON public.perfil_ampliado;
CREATE POLICY "perfil_ampliado_update" ON public.perfil_ampliado FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "perfil_ampliado_delete" ON public.perfil_ampliado;
CREATE POLICY "perfil_ampliado_delete" ON public.perfil_ampliado FOR DELETE
  TO authenticated USING (user_id = (SELECT auth.uid()));

-- perfil_sensible: SOLO el dueño. Sin policy de admin a propósito.
DROP POLICY IF EXISTS "perfil_sensible_select" ON public.perfil_sensible;
CREATE POLICY "perfil_sensible_select" ON public.perfil_sensible FOR SELECT
  TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "perfil_sensible_insert" ON public.perfil_sensible;
CREATE POLICY "perfil_sensible_insert" ON public.perfil_sensible FOR INSERT
  TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "perfil_sensible_update" ON public.perfil_sensible;
CREATE POLICY "perfil_sensible_update" ON public.perfil_sensible FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "perfil_sensible_delete" ON public.perfil_sensible;
CREATE POLICY "perfil_sensible_delete" ON public.perfil_sensible FOR DELETE
  TO authenticated USING (user_id = (SELECT auth.uid()));

-- aportes: el autor y el admin leen; se escriben solo con enviar_aporte y admin_revisar_aporte.
DROP POLICY IF EXISTS "aportes_select" ON public.aportes;
CREATE POLICY "aportes_select" ON public.aportes FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.get_my_role()) = 'admin');


-- ── Permisos ─────────────────────────────────────────────────
GRANT SELECT, INSERT                 ON public.consentimientos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.perfil_ampliado TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.perfil_sensible TO authenticated;
GRANT SELECT                         ON public.aportes         TO authenticated;

REVOKE EXECUTE ON FUNCTION public._consentimiento_vigente(UUID, TEXT)     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.validar_perfil_ampliado()              FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.validar_perfil_sensible()              FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.juego_eventos_perfil_ampliado()        FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.juego_eventos_perfil_sensible()        FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.aplicar_retiro_consentimiento()        FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.enviar_aporte(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.enviar_aporte(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_revisar_aporte(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.resumen_poblacion(TEXT)                FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_revisar_aporte(UUID, TEXT, TEXT) TO authenticated;
GRANT  EXECUTE ON FUNCTION public.resumen_poblacion(TEXT)                TO authenticated;
