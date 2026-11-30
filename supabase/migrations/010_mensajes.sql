-- ============================================================
-- 010_mensajes.sql
-- Mensajes de la ciudadanía a cada secretaría, desde la ficha del responsable («¿Tienes algo que
-- decirnos?»). Cualquiera escribe por enviar_mensaje(); solo los admins leen y cambian el estado.
-- `relacionados` guarda, opcionalmente, las líneas, programas y proyectos del plan con que se relaciona:
--   [{ "tipo": "linea" | "programa" | "proyecto", "id": "...", "nombre": "..." }]
-- ============================================================

CREATE TABLE IF NOT EXISTS public.mensajes (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  dependencia         TEXT        NOT NULL CHECK (char_length(dependencia) BETWEEN 1 AND 80),
  dependencia_nombre  TEXT        CHECK (dependencia_nombre IS NULL OR char_length(dependencia_nombre) <= 200),
  motivo              TEXT        NOT NULL CHECK (motivo IN ('pregunta', 'propuesta', 'peticion', 'queja', 'felicitacion')),
  nombre              TEXT        NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 120),
  correo              TEXT        NOT NULL CHECK (char_length(correo) <= 160 AND correo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefono            TEXT        CHECK (telefono IS NULL OR char_length(telefono) <= 40),
  mensaje             TEXT        NOT NULL CHECK (char_length(mensaje) BETWEEN 10 AND 3000),
  relacionados        JSONB       NOT NULL DEFAULT '[]'::jsonb
                                  CHECK (jsonb_typeof(relacionados) = 'array' AND jsonb_array_length(relacionados) <= 30),
  visitante           UUID,
  estado              TEXT        NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'leido', 'respondido')),
  creado              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS mensajes_creado_idx      ON public.mensajes (creado DESC);
CREATE INDEX IF NOT EXISTS mensajes_dependencia_idx ON public.mensajes (dependencia, creado DESC);
CREATE INDEX IF NOT EXISTS mensajes_correo_idx      ON public.mensajes (lower(correo), creado DESC);

ALTER TABLE public.mensajes ENABLE ROW LEVEL SECURITY;

-- Solo admins leen y cambian el estado. Nadie borra desde el cliente.
DROP POLICY IF EXISTS "mensajes_admin_select" ON public.mensajes;
CREATE POLICY "mensajes_admin_select"
  ON public.mensajes FOR SELECT
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin');

DROP POLICY IF EXISTS "mensajes_admin_update" ON public.mensajes;
CREATE POLICY "mensajes_admin_update"
  ON public.mensajes FOR UPDATE
  TO authenticated
  USING ((SELECT public.get_my_role()) = 'admin')
  WITH CHECK ((SELECT public.get_my_role()) = 'admin');

-- Los proyectos nuevos de Supabase no dan permisos de tabla por defecto (ver 008).
GRANT SELECT, UPDATE (estado) ON public.mensajes TO authenticated;

-- ── enviar_mensaje(...) — pública ────────────────────────────
-- Inserta el mensaje con límites para frenar abusos: 5 por correo y por visitante cada hora,
-- 500 en total por día. Devuelve el id del mensaje.
CREATE OR REPLACE FUNCTION public.enviar_mensaje(
  p_dependencia        TEXT,
  p_dependencia_nombre TEXT,
  p_motivo             TEXT,
  p_nombre             TEXT,
  p_correo             TEXT,
  p_telefono           TEXT,
  p_mensaje            TEXT,
  p_relacionados       JSONB,
  p_visitante          UUID
)
RETURNS UUID
LANGUAGE PLPGSQL
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nuevo UUID;
BEGIN
  IF (SELECT COUNT(*) FROM public.mensajes WHERE creado > NOW() - INTERVAL '1 day') >= 500 THEN
    RAISE EXCEPTION 'limite_diario' USING ERRCODE = '54000';
  END IF;

  IF (SELECT COUNT(*) FROM public.mensajes
      WHERE creado > NOW() - INTERVAL '1 hour'
        AND (lower(correo) = lower(trim(p_correo)) OR (p_visitante IS NOT NULL AND visitante = p_visitante))) >= 5 THEN
    RAISE EXCEPTION 'limite_hora' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.mensajes
    (dependencia, dependencia_nombre, motivo, nombre, correo, telefono, mensaje, relacionados, visitante)
  VALUES (
    trim(p_dependencia),
    NULLIF(trim(p_dependencia_nombre), ''),
    p_motivo,
    trim(p_nombre),
    trim(p_correo),
    NULLIF(trim(p_telefono), ''),
    trim(p_mensaje),
    COALESCE(p_relacionados, '[]'::jsonb),
    p_visitante
  )
  RETURNING id INTO nuevo;

  RETURN nuevo;
END;
$$;

REVOKE ALL ON FUNCTION public.enviar_mensaje(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enviar_mensaje(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) TO anon, authenticated;
