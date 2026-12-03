-- ============================================================
-- 020_notificaciones.sql
-- Avisos para cada persona con cuenta: la campana del panel lateral los muestra y los cuenta.
-- Sirve para cualquier proceso futuro (tipo + título + texto + enlace). El primero que avisa:
-- cuando alguien responde en Interactuemos, les llega a quien abrió la conversación y a quienes
-- ya habían respondido en ella (nunca a quien escribe).
--
-- Nadie crea avisos desde el cliente: los generan funciones y triggers del servidor.
-- Cada quien lee y marca como leídos solo los suyos. Realtime los entrega al instante.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notificaciones (
  id       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario  UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo     TEXT        NOT NULL CHECK (tipo ~ '^[a-z_]{2,40}$'),        -- ej: 'foro_respuesta'
  titulo   TEXT        NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 200),
  cuerpo   TEXT        CHECK (cuerpo IS NULL OR char_length(cuerpo) <= 400),
  enlace   TEXT        CHECK (enlace IS NULL OR (enlace ~ '^/' AND enlace !~ '^//' AND char_length(enlace) <= 300)),
  leida    BOOLEAN     NOT NULL DEFAULT FALSE,
  creado   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notificaciones_usuario_idx ON public.notificaciones (usuario, creado DESC);
CREATE INDEX IF NOT EXISTS notificaciones_sin_leer_idx ON public.notificaciones (usuario) WHERE NOT leida;

ALTER TABLE public.notificaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notificaciones_select_propias" ON public.notificaciones;
CREATE POLICY "notificaciones_select_propias" ON public.notificaciones FOR SELECT TO authenticated
  USING (usuario = (SELECT auth.uid()));

GRANT SELECT ON public.notificaciones TO authenticated;

-- Realtime: la campana se entera al instante (respeta la política de arriba).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notificaciones'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notificaciones;
  END IF;
END $$;

-- ── marcar_notificaciones_leidas(ids) ────────────────────────
-- Con ids marca esos; sin ids (NULL) marca todas las de quien llama. Devuelve cuántas quedan sin leer.
CREATE OR REPLACE FUNCTION public.marcar_notificaciones_leidas(p_ids UUID[] DEFAULT NULL)
RETURNS INTEGER
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yo UUID := auth.uid();
  quedan INTEGER;
BEGIN
  IF yo IS NULL THEN
    RAISE EXCEPTION 'sin_sesion' USING ERRCODE = '42501';
  END IF;
  UPDATE public.notificaciones SET leida = TRUE
   WHERE usuario = yo AND NOT leida AND (p_ids IS NULL OR id = ANY (p_ids));
  SELECT COUNT(*) INTO quedan FROM public.notificaciones WHERE usuario = yo AND NOT leida;
  RETURN quedan;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.marcar_notificaciones_leidas(UUID[]) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.marcar_notificaciones_leidas(UUID[]) TO authenticated;

-- ── Aviso de respuestas en Interactuemos ─────────────────────
-- Si ya hay un aviso sin leer de la misma conversación para esa persona, se actualiza en lugar de
-- apilar uno nuevo por cada respuesta.
CREATE OR REPLACE FUNCTION public.avisar_respuesta_foro()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  h        public.foro_hilos%ROWTYPE;
  destino  UUID;
  v_enlace TEXT;
  v_texto  TEXT := left(regexp_replace(NEW.cuerpo, '\s+', ' ', 'g'), 140);
BEGIN
  IF NEW.estado <> 'visible' THEN RETURN NEW; END IF;
  SELECT * INTO h FROM public.foro_hilos WHERE id = NEW.hilo;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_enlace := '/interactuemos/' || h.foro || '/' || h.id;

  FOR destino IN
    SELECT DISTINCT t.u FROM (
      SELECT h.autor AS u
      UNION
      SELECT r.autor FROM public.foro_respuestas r WHERE r.hilo = NEW.hilo AND r.id <> NEW.id
    ) t
    WHERE t.u IS NOT NULL AND t.u IS DISTINCT FROM NEW.autor
    LIMIT 200
  LOOP
    -- ya tenía un aviso sin leer de esta conversación: se renueva en vez de apilar otro
    UPDATE public.notificaciones n
       SET titulo = 'Hay respuestas nuevas en «' || left(h.titulo, 100) || '»',
           cuerpo = NEW.autor_nombre || ': ' || v_texto,
           creado = NOW()
     WHERE n.usuario = destino AND n.tipo = 'foro_respuesta' AND n.enlace = v_enlace AND NOT n.leida;
    IF NOT FOUND THEN
      INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
      VALUES (destino, 'foro_respuesta',
              NEW.autor_nombre || ' respondió en «' || left(h.titulo, 100) || '»',
              v_texto, v_enlace);
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.avisar_respuesta_foro() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS foro_respuestas_avisar ON public.foro_respuestas;
CREATE TRIGGER foro_respuestas_avisar
  AFTER INSERT ON public.foro_respuestas
  FOR EACH ROW EXECUTE FUNCTION public.avisar_respuesta_foro();

-- Limpieza: los avisos leídos de más de 90 días no hacen falta.
-- (Se puede programar con pg_cron más adelante; por ahora basta correrlo a mano de vez en cuando.)
-- DELETE FROM public.notificaciones WHERE leida AND creado < NOW() - INTERVAL '90 days';
