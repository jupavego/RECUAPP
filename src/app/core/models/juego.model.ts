// Gamificación (supabase/migrations/013–017, docs/gamificacion/fase-1.md).

export type Audiencia = 'ciudadano' | 'empresa' | 'funcionario';
export type Sexo = 'mujer' | 'hombre' | 'otro' | 'prefiero_no_decir';

/** Un nivel de un logro: «n» veces (o «todas») da tantos puntos. */
export interface NivelLogro {
  n: number | 'todas';
  puntos: number;
  nombre?: string;
}

export interface ReglaLogro {
  tipo: 'primera_vez' | 'contador' | 'distintos' | 'racha' | 'compuesto' | 'manual';
  evento?: string;
  objeto?: string;
  logros?: string[];
  /** solo «distintos»: puntos por cada objeto distinto, aparte de los niveles (021) */
  puntos_objeto?: number;
}

export interface Logro {
  codigo: string;
  nombre: string;
  descripcion: string;
  icono: string | null;
  categoria: string;
  audiencia: 'todos' | Audiencia;
  regla: ReglaLogro;
  niveles: NivelLogro[];
  secreto: boolean;
  activo: boolean;
  desde: string | null;
  hasta: string | null;
  orden: number;
}

export interface LogroUsuario {
  logro: string;
  progreso: number;
  nivel: number;
  completado: string | null;
  actualizado: string;
}

export interface MovimientoPuntos {
  id: number;
  puntos: number;
  motivo: string;
  logro: string | null;
  nivel: number | null;
  creado: string;
}

export interface NivelJugador {
  orden: number;
  nombre: string;
  desde_puntos: number;
  icono: string | null;
}

export interface Puntaje {
  puntos: number;
  nivel: NivelJugador | null;
  siguiente: NivelJugador | null;
}

/** Lo que devuelven registrar_evento y enviar_aporte por cada nivel recién desbloqueado. */
export interface LogroNuevo {
  codigo: string;
  nombre: string;
  nivel: number;
  nivel_nombre: string | null;
  puntos: number;
  icono: string | null;
}

export type TipoReferencia = 'dependencia' | 'linea' | 'sector' | 'programa' | 'zona' | 'seccion';

export interface Referencia {
  tipo: TipoReferencia;
  dane: string;
  codigo: string;
  nombre: string;
  padre: string | null;
}

export type FinalidadConsentimiento = 'perfil' | 'datos_sensibles' | 'aportes';

/** Versión vigente de los textos de autorización; subirla obliga a aceptar de nuevo. */
export const VERSION_AUTORIZACION = '2026-12-v1';

export interface PerfilAmpliado {
  user_id: string;
  estrato: string | null;
  educacion: string | null;
  profesion: string | null;
  temas: string[];
}

export interface PerfilSensible {
  user_id: string;
  poblacion: string[];
}

export type TipoAporte = 'participar' | 'propuesta' | 'necesidad' | 'solucion';
export type EstadoAporte = 'recibido' | 'revisado' | 'util' | 'descartado';

export interface Aporte {
  id: string;
  user_id: string;
  tipo: TipoAporte;
  texto: string;
  dane: string;
  linea: string;
  sector: string;
  programa: string | null;
  zona: string | null;
  estado: EstadoAporte;
  respuesta: string | null;
  respondido_en: string | null;
  creado: string;
}

export const TIPOS_APORTE: { v: TipoAporte; t: string; ayuda: string }[] = [
  { v: 'necesidad',  t: 'Una necesidad en tu zona',     ayuda: '¿Qué hace falta en tu barrio o vereda?' },
  { v: 'solucion',   t: 'Una solución',                 ayuda: '¿Cómo resolverías un problema que conoces?' },
  { v: 'propuesta',  t: 'Algo que te gustaría hacer',   ayuda: 'Una idea, un proyecto, una actividad.' },
  { v: 'participar', t: 'Quiero participar',            ayuda: '¿En qué actividad te gustaría estar?' },
];

export const ESTADOS_APORTE: Record<EstadoAporte, string> = {
  recibido:   'Recibido',
  revisado:   'Revisado',
  util:       'Útil',
  descartado: 'Descartado',
};

export const ESTRATOS = ['1', '2', '3', '4', '5', '6'];

export const EDUCACION: { v: string; t: string }[] = [
  { v: 'ninguna',       t: 'Ninguna' },
  { v: 'primaria',      t: 'Primaria' },
  { v: 'secundaria',    t: 'Secundaria' },
  { v: 'tecnica',       t: 'Técnica' },
  { v: 'tecnologica',   t: 'Tecnológica' },
  { v: 'universitaria', t: 'Universitaria' },
  { v: 'posgrado',      t: 'Posgrado' },
];

export const POBLACIONES: { v: string; t: string }[] = [
  { v: 'victima_conflicto', t: 'Víctima del conflicto armado' },
  { v: 'discapacidad',      t: 'Persona con discapacidad' },
  { v: 'indigena',          t: 'Indígena' },
  { v: 'afrodescendiente',  t: 'Afrodescendiente, negra, raizal o palenquera' },
  { v: 'rrom',              t: 'Rrom (gitana)' },
  { v: 'migrante',          t: 'Migrante' },
  { v: 'cabeza_de_hogar',   t: 'Madre o padre cabeza de hogar' },
  { v: 'adulto_mayor',      t: 'Adulto mayor' },
  { v: 'lgbtiq',            t: 'Persona LGBTIQ+' },
  { v: 'campesino',         t: 'Campesina o campesino' },
];

/** Códigos de error que levantan las funciones de la 013/014, en palabras para la persona. */
export function mensajeErrorJuego(message: string | undefined): string {
  const m = message ?? '';
  if (m.includes('sin_autorizacion'))       return 'Primero acepta la autorización de tratamiento de datos.';
  if (m.includes('limite_usuario'))         return 'Ya enviaste 3 aportes hoy. Mañana puedes enviar más.';
  if (m.includes('limite_diario'))          return 'Hoy llegaron demasiados aportes. Intenta mañana.';
  if (m.includes('clasificacion_invalida')) return 'Revisa la línea, el sector y la zona elegidos.';
  if (m.includes('tema_desconocido'))       return 'Alguno de los temas elegidos no existe.';
  if (m.includes('texto') || m.includes('check constraint')) return 'Revisa la longitud del texto.';
  return 'No se pudo guardar. Intenta de nuevo.';
}
