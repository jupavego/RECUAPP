-- ============================================================
-- 028_retos_milenio.sql
-- «Contribuye a los retos del milenio»: preguntas propositivas en la ficha de cada secretaría
-- (/responsables/:dep/retos) y los «Desafíos por el municipio» del Despacho. La ciudadanía responde y
-- cada respuesta suma puntos. Requiere 013, 015, 018 (_foro_autor), 021 y 022 (_puede_publicar_actividad).
-- Se corre a mano en el SQL Editor. Es idempotente.
--
-- · Los textos de las preguntas viven en src/app/features/plan/pages/responsables/retos.datos.ts;
--   aquí solo los códigos y a qué dependencia pertenece cada uno (mantener las dos listas iguales).
-- · Una respuesta por persona, pregunta y día (de Colombia), y máximo 10 respuestas por persona al día.
--   Cada respuesta paga 10 puntos: al día siguiente se puede responder otra vez y vuelve a sumar.
-- · Las respuestas las leen su autor, los admin y los funcionarios de esa dependencia. No son públicas.
-- ============================================================

-- ── retos (qué preguntas existen) ────────────────────────────
CREATE TABLE IF NOT EXISTS public.retos (
  dane         TEXT NOT NULL CHECK (dane ~ '^[0-9]{5}$'),
  codigo       TEXT NOT NULL CHECK (codigo ~ '^[0-9A-Z]{1,10}$'),
  dependencia  TEXT NOT NULL,
  PRIMARY KEY (dane, codigo)
);
ALTER TABLE public.retos ENABLE ROW LEVEL SECURITY;   -- sin políticas: solo la usan las funciones

-- 5 por secretaría (1–50, en este orden) y T1–T5 del Despacho
INSERT INTO public.retos (dane, codigo, dependencia)
SELECT '05308', n::TEXT,
       (ARRAY['agri','amb','gob','hac','inf','pla','sal','adm','tra','edu'])[(n - 1) / 5 + 1]
  FROM generate_series(1, 50) n
UNION ALL
SELECT '05308', 'T' || n, 'des' FROM generate_series(1, 5) n
ON CONFLICT (dane, codigo) DO UPDATE SET dependencia = EXCLUDED.dependencia;

-- ── reto_respuestas ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.reto_respuestas (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  dane          TEXT        NOT NULL,
  reto          TEXT        NOT NULL,
  dependencia   TEXT        NOT NULL,
  autor         UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  autor_nombre  TEXT        NOT NULL CHECK (char_length(autor_nombre) BETWEEN 1 AND 120),
  texto         TEXT        NOT NULL CHECK (char_length(texto) BETWEEN 10 AND 1500),
  dia           DATE        NOT NULL DEFAULT public._hoy_co(),
  creado        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (dane, reto) REFERENCES public.retos (dane, codigo),
  UNIQUE (autor, dane, reto, dia)
);

CREATE INDEX IF NOT EXISTS reto_respuestas_dep_idx ON public.reto_respuestas (dane, dependencia, creado DESC);

ALTER TABLE public.reto_respuestas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reto_respuestas_select" ON public.reto_respuestas;
CREATE POLICY "reto_respuestas_select" ON public.reto_respuestas FOR SELECT TO authenticated
  USING (autor = (SELECT auth.uid()) OR public._puede_publicar_actividad(dane, dependencia));

-- Permisos explícitos (proyecto nuevo de Supabase, ver 008). Se escribe solo con responder_reto.
GRANT SELECT ON public.reto_respuestas TO authenticated;

-- ── Puntos ───────────────────────────────────────────────────
INSERT INTO public.tipos_evento (tipo, origen, objeto_tipo, tope_diario, descripcion) VALUES
  ('reto_respondido', 'servidor', NULL, NULL, 'Respondió un reto del milenio (objeto = reto y fecha)')
ON CONFLICT (tipo) DO UPDATE SET
  origen = EXCLUDED.origen, objeto_tipo = EXCLUDED.objeto_tipo,
  tope_diario = EXCLUDED.tope_diario, descripcion = EXCLUDED.descripcion;

INSERT INTO public.logros (codigo, nombre, descripcion, icono, categoria, audiencia, regla, niveles, orden) VALUES
  ('RETOS_MILENIO', 'Retos del milenio',
   'Responde las preguntas de las secretarías y del Despacho: 10 puntos por cada respuesta, y más al llegar a 5, a 15 y a 30.',
   'bombillo', 'participacion', 'todos',
   '{"tipo":"distintos","evento":"reto_respondido","puntos_objeto":10}',
   '[{"n":5,"puntos":20,"nombre":"Bronce"},{"n":15,"puntos":50,"nombre":"Plata"},{"n":30,"puntos":100,"nombre":"Oro"}]', 115)
ON CONFLICT (codigo) DO UPDATE SET
  nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion, icono = EXCLUDED.icono,
  categoria = EXCLUDED.categoria, audiencia = EXCLUDED.audiencia, regla = EXCLUDED.regla,
  niveles = EXCLUDED.niveles, orden = EXCLUDED.orden;

-- ── responder_reto(reto, texto, dane) — usuarios con sesión ──
-- Devuelve { id, logros }.
CREATE OR REPLACE FUNCTION public.responder_reto(p_reto TEXT, p_texto TEXT, p_dane TEXT DEFAULT '05308')
RETURNS JSONB
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nombre TEXT := public._foro_autor();      -- falla si no hay sesión
  v_uid    UUID := auth.uid();
  v_texto  TEXT := trim(COALESCE(p_texto, ''));
  v_dep    TEXT;
  v_id     UUID;
  v_logros JSONB;
BEGIN
  SELECT dependencia INTO v_dep FROM public.retos WHERE dane = p_dane AND codigo = p_reto;
  IF v_dep IS NULL THEN
    RAISE EXCEPTION 'reto_inexistente' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_texto) NOT BETWEEN 10 AND 1500 THEN
    RAISE EXCEPTION 'texto_invalido' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.reto_respuestas
             WHERE autor = v_uid AND dane = p_dane AND reto = p_reto AND dia = public._hoy_co()) THEN
    RAISE EXCEPTION 'ya_respondido_hoy' USING ERRCODE = '23505';
  END IF;
  IF (SELECT COUNT(*) FROM public.reto_respuestas WHERE autor = v_uid AND dia = public._hoy_co()) >= 10 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.reto_respuestas (dane, reto, dependencia, autor, autor_nombre, texto)
  VALUES (p_dane, p_reto, v_dep, v_uid, v_nombre, v_texto)
  RETURNING id INTO v_id;

  -- el objeto es lo que sale en el aviso de puntos: «Reto 6 (07/12/2026)»
  v_logros := public._registrar_evento_interno(v_uid, 'reto_respondido',
    CASE WHEN p_reto LIKE 'T%' THEN 'Desafío ' ELSE 'Reto ' END || p_reto
      || ' (' || to_char(public._hoy_co(), 'DD/MM/YYYY') || ')');

  RETURN jsonb_build_object('id', v_id, 'logros', v_logros);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.responder_reto(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.responder_reto(TEXT, TEXT, TEXT) TO authenticated;
