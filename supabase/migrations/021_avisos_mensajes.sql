-- ============================================================
-- 021_avisos_mensajes.sql
-- Mensajes a las secretarías (010): los administradores se enteran sin abrir el panel, y el
-- panel puede filtrar por secretaría y estado.
--
-- 1. Al llegar un mensaje, cada admin recibe un aviso en la campana (020_notificaciones).
--    No se apila uno por mensaje: si ya tenía un aviso de mensajes sin leer, se renueva con
--    la cuenta de mensajes nuevos y el último que llegó.
-- 2. resumen_mensajes(): por secretaría, cuántos mensajes hay y cuántos están sin atender.
--    Solo admins. Alimenta el filtro por secretaría del panel.
-- Requiere 010 y 020 ya aplicadas.
-- ============================================================

-- ── 1. Aviso a los admins ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.avisar_mensaje_secretaria()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  destino   UUID;
  v_nuevos  INTEGER;
  v_titulo  TEXT;
  v_cuerpo  TEXT;
  v_motivo  TEXT := CASE NEW.motivo
                      WHEN 'pregunta'     THEN 'Pregunta'
                      WHEN 'propuesta'    THEN 'Propuesta'
                      WHEN 'peticion'     THEN 'Petición'
                      WHEN 'queja'        THEN 'Queja'
                      WHEN 'felicitacion' THEN 'Felicitación'
                      ELSE NEW.motivo END;
  v_dep     TEXT := left(COALESCE(NEW.dependencia_nombre, NEW.dependencia), 120);
BEGIN
  SELECT COUNT(*) INTO v_nuevos FROM public.mensajes WHERE estado = 'nuevo';

  v_titulo := CASE WHEN v_nuevos > 1
                THEN v_nuevos || ' mensajes nuevos a las secretarías'
                ELSE v_motivo || ' nueva para ' || v_dep END;
  v_cuerpo := left(
    CASE WHEN v_nuevos > 1 THEN 'El último, ' || lower(v_motivo) || ' para ' || v_dep || ': ' ELSE NEW.nombre || ': ' END
    || regexp_replace(NEW.mensaje, '\s+', ' ', 'g'), 300);

  FOR destino IN
    SELECT p.id FROM public.profiles p WHERE p.role::text = 'admin' LIMIT 50
  LOOP
    UPDATE public.notificaciones n
       SET titulo = v_titulo, cuerpo = v_cuerpo, creado = NOW()
     WHERE n.usuario = destino AND n.tipo = 'mensaje_secretaria' AND NOT n.leida;
    IF NOT FOUND THEN
      INSERT INTO public.notificaciones (usuario, tipo, titulo, cuerpo, enlace)
      VALUES (destino, 'mensaje_secretaria', v_titulo, v_cuerpo, '/admin?mensajes=nuevo');
    END IF;
  END LOOP;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- un fallo del aviso nunca debe impedir que el mensaje de la ciudadanía quede guardado
  RAISE WARNING 'avisar_mensaje_secretaria: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.avisar_mensaje_secretaria() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mensajes_avisar ON public.mensajes;
CREATE TRIGGER mensajes_avisar
  AFTER INSERT ON public.mensajes
  FOR EACH ROW EXECUTE FUNCTION public.avisar_mensaje_secretaria();

-- ── 2. resumen_mensajes() — solo admins ──────────────────────
CREATE OR REPLACE FUNCTION public.resumen_mensajes()
RETURNS TABLE (dependencia TEXT, dependencia_nombre TEXT, total INTEGER, nuevos INTEGER, ultimo TIMESTAMPTZ)
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(public.get_my_role(), '') <> 'admin' THEN
    RAISE EXCEPTION 'solo_admin' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT m.dependencia,
           (array_agg(m.dependencia_nombre ORDER BY m.creado DESC) FILTER (WHERE m.dependencia_nombre IS NOT NULL))[1],
           COUNT(*)::INTEGER,
           (COUNT(*) FILTER (WHERE m.estado = 'nuevo'))::INTEGER,
           MAX(m.creado)
      FROM public.mensajes m
     GROUP BY m.dependencia
     ORDER BY 4 DESC, 5 DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resumen_mensajes() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.resumen_mensajes() TO authenticated;
