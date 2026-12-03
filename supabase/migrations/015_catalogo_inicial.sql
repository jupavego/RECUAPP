-- ============================================================
-- 015_catalogo_inicial.sql
-- Gamificación, fase 1 (docs/gamificacion/fase-1.md) · paso 4 de 5. Requiere la 013 y la 014.
-- Niveles de jugador y primeros logros. Son datos: se pueden ajustar luego desde /admin o volviendo a
-- correr este script (actualiza lo que ya existe). Si se baja un umbral, correr
-- admin_reevaluar_logro('<CODIGO>') para pagar a quienes ya lo cumplían.
-- Los números (n.º) son los del bosquejo de logros generales del usuario.
-- ============================================================

-- ── Niveles de jugador ───────────────────────────────────────
INSERT INTO public.niveles_jugador (orden, nombre, desde_puntos, icono) VALUES
  (1, 'Semilla',   0,    'semilla'),
  (2, 'Brote',     50,   'brote'),
  (3, 'Plántula',  150,  'plantula'),
  (4, 'Árbol',     400,  'arbol'),
  (5, 'Bosque',    1000, 'bosque')
ON CONFLICT (orden) DO UPDATE SET
  nombre = EXCLUDED.nombre, desde_puntos = EXCLUDED.desde_puntos, icono = EXCLUDED.icono;


-- ── Logros ───────────────────────────────────────────────────
INSERT INTO public.logros (codigo, nombre, descripcion, icono, categoria, audiencia, regla, niveles, orden) VALUES

  ('BIENVENIDA', 'Echaste raíz',
   'Completaste tu registro en RECUAPP.',
   'semilla', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"registro_completo"}',
   '[{"n":1,"puntos":10}]', 10),

  -- n.º 4
  ('PERFIL_DESCRIPCION', 'Así soy yo',
   'Escribiste tu descripción (al menos 40 caracteres) con al menos una etiqueta.',
   'pluma', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"perfil_bloque","objeto":"descripcion"}',
   '[{"n":1,"puntos":20}]', 20),

  -- n.º 5
  ('PERFIL_AVATAR', 'Con cara propia',
   'Subiste una foto o elegiste un avatar.',
   'avatar', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"avatar_personalizado"}',
   '[{"n":1,"puntos":10}]', 30),

  ('PERFIL_CONTACTO', 'Estamos en contacto',
   'Agregaste tu teléfono.',
   'telefono', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"perfil_bloque","objeto":"contacto"}',
   '[{"n":1,"puntos":10}]', 40),

  ('PERFIL_SOBRE_TI', 'Cuéntanos de ti',
   'Completaste estrato, educación y profesión.',
   'libro', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"perfil_bloque","objeto":"sobre_ti"}',
   '[{"n":1,"puntos":15}]', 50),

  ('PERFIL_INTERESES', 'Lo que me mueve',
   'Elegiste los temas del plan que te interesan.',
   'corazon', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"perfil_bloque","objeto":"intereses"}',
   '[{"n":1,"puntos":15}]', 60),

  ('PERFIL_POBLACION', 'Todas las voces',
   'Respondiste la pregunta de población. «Prefiero no responder» también cuenta.',
   'manos', 'perfil', 'todos',
   '{"tipo":"primera_vez","evento":"perfil_bloque","objeto":"poblacion"}',
   '[{"n":1,"puntos":15}]', 70),

  ('PERFIL_COMPLETO', 'Perfil en flor',
   'Completaste todos los bloques de tu perfil.',
   'flor', 'perfil', 'todos',
   '{"tipo":"compuesto","logros":["PERFIL_DESCRIPCION","PERFIL_AVATAR","PERFIL_CONTACTO","PERFIL_SOBRE_TI","PERFIL_INTERESES","PERFIL_POBLACION"]}',
   '[{"n":"todas","puntos":50}]', 80),

  -- n.º 15
  ('RACHA', 'Constancia',
   'Entraste a RECUAPP varios días seguidos.',
   'llama', 'constancia', 'todos',
   '{"tipo":"racha","evento":"visita_dia"}',
   '[{"n":3,"puntos":10,"nombre":"3 días"},{"n":7,"puntos":30,"nombre":"7 días"},{"n":30,"puntos":100,"nombre":"30 días"}]', 90),

  -- n.º 9
  ('SECRETARIAS', 'Conoce tu alcaldía',
   'Recorriste las fichas de las secretarías y dependencias.',
   'edificio', 'exploracion', 'todos',
   '{"tipo":"distintos","evento":"vio_secretaria"}',
   '[{"n":3,"puntos":10,"nombre":"Bronce"},{"n":10,"puntos":30,"nombre":"Plata"},{"n":"todas","puntos":80,"nombre":"Oro"}]', 100),

  ('APORTE_PRIMERO', 'Primera semilla',
   'Enviaste tu primer aporte: una necesidad, una propuesta, una solución o tus ganas de participar.',
   'semilla', 'participacion', 'todos',
   '{"tipo":"primera_vez","evento":"aporte_enviado"}',
   '[{"n":1,"puntos":10}]', 110),

  ('APORTES_UTILES', 'Tu idea cuenta',
   'Una secretaría marcó tus aportes como útiles.',
   'bombillo', 'participacion', 'todos',
   '{"tipo":"distintos","evento":"aporte_util"}',
   '[{"n":1,"puntos":25,"nombre":"Bronce"},{"n":5,"puntos":75,"nombre":"Plata"},{"n":20,"puntos":200,"nombre":"Oro"}]', 120)

ON CONFLICT (codigo) DO UPDATE SET
  nombre      = EXCLUDED.nombre,
  descripcion = EXCLUDED.descripcion,
  icono       = EXCLUDED.icono,
  categoria   = EXCLUDED.categoria,
  audiencia   = EXCLUDED.audiencia,
  regla       = EXCLUDED.regla,
  niveles     = EXCLUDED.niveles,
  orden       = EXCLUDED.orden;


-- ── Reconocer lo que ya existe ───────────────────────────────
-- Quienes ya tenían avatar o teléfono antes de esta migración reciben sus logros ahora.
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN SELECT id, avatar_url, phone FROM public.profiles LOOP
    IF COALESCE(trim(p.avatar_url), '') <> '' THEN
      PERFORM public._registrar_evento_interno(p.id, 'avatar_personalizado');
    END IF;
    IF regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') ~ '^[0-9]{7,15}$' THEN
      PERFORM public._registrar_evento_interno(p.id, 'perfil_bloque', 'contacto');
    END IF;
  END LOOP;
END $$;
