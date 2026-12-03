import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';
import { ENTIDAD_PILOTO } from '../../plan/services/plan.service';
import { Actividad, TipoActividad } from './actividades.service';

// «Interactuemos · Espacios públicos» (supabase/migrations/024 y 025, docs/espacios-publicos/fase-1.md).
// La ciudadanía organiza encuentros gratuitos en los espacios del catálogo; nada se publica sin revisión.
// Va aparte de actividades.service.ts: allí viven las actividades de las secretarías y las propuestas.

export type TipoEspacio = 'deportivo' | 'cultural' | 'parque' | 'plaza' | 'natural';
export const TIPOS_ESPACIO: Record<TipoEspacio, { n: string; c: string; d: string }> = {
  deportivo: { n: 'Deportivo', c: '#2E86C1', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9.5c3 1 5 .5 7-1.5M20.5 14.5c-3-1-5-.5-7 1.5M9 3.5c1 3 .5 5-1.5 7M15 20.5c-1-3-.5-5 1.5-7' },
  cultural:  { n: 'Cultural',  c: '#8E44AD', d: 'M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z' },
  parque:    { n: 'Parque',    c: '#4FA22E', d: 'M12 22v-7M7 15h10l-5-12zM9 10h6' },
  plaza:     { n: 'Plaza',     c: '#D99A14', d: 'M3 9l2-5h14l2 5M3 9h18M5 9v11h14V9M10 20v-5h4v5' },
  natural:   { n: 'Natural',   c: '#16A085', d: 'M3 20l6-10 4 6 3-4 5 8zM16 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
};
export const LISTA_TIPOS_ESPACIO = Object.keys(TIPOS_ESPACIO) as TipoEspacio[];

/** los tipos de actividad que puede elegir la ciudadanía (capacitación y convocatoria quedan para las secretarías) */
export const TIPOS_ENCUENTRO: TipoActividad[] = ['encuentro', 'deportiva', 'cultural', 'taller', 'jornada', 'feria', 'otra'];

export interface Espacio {
  id: string;
  dane: string;
  nombre: string;
  tipo: TipoEspacio;
  zona: string | null;
  direccion: string | null;
  lat: number;
  lng: number;
  capacidad: number | null;
  dependencia: string | null;
  activo: boolean;
}

export type EstadoEncuentro = 'en_revision' | 'cambios' | 'publicada' | 'rechazada' | 'cancelada' | 'vencida' | 'oculta';

export const ESTADOS_ENCUENTRO: Record<EstadoEncuentro, { n: string; c: string }> = {
  en_revision: { n: 'En revisión',        c: '#D99A14' },
  cambios:     { n: 'Te pidieron cambios', c: '#D35400' },
  publicada:   { n: 'Publicado',          c: '#4FA22E' },
  rechazada:   { n: 'No aprobado',        c: '#6B7F6E' },
  cancelada:   { n: 'Cancelado',          c: '#6B7F6E' },
  vencida:     { n: 'Venció sin revisar', c: '#6B7F6E' },
  oculta:      { n: 'Oculto por reportes', c: '#C0392B' },
};

/** un encuentro ciudadano: una actividad con organiza = 'ciudadania' y sus columnas de la 025 */
export interface Encuentro extends Omit<Actividad, 'estado'> {
  estado: EstadoEncuentro;
  organiza: 'ciudadania' | 'secretaria';
  espacio: string | null;
  serie: string | null;
  inscritos: number;
  en_espera: number;
  motivo_cancelacion: string | null;
  /** solo los ve quien organiza (y quien revisa) */
  revision_nota?: string | null;
  revisado?: string | null;
}

/** lo que manda el formulario a crear_encuentro / editar_encuentro */
export interface DatosEncuentro {
  espacio: string;
  titulo: string;
  descripcion: string;
  tipo: TipoActividad;
  inicio: string;
  fin: string | null;
  cupos: number;
  publico: string | null;
  requisitos: string | null;
  contacto: string | null;
  plan_sector: string | null;
  plan_linea: string | null;
  plan_programa: string | null;
  plan_producto: string | null;
  repetir?: number;
  acepto_normas?: boolean;
}

export type MotivoReporte = 'no_es_gratis' | 'lugar_incorrecto' | 'ofensivo' | 'peligroso' | 'spam' | 'otro';
export const MOTIVOS_REPORTE: Record<MotivoReporte, string> = {
  no_es_gratis:     'Están cobrando o vendiendo algo',
  lugar_incorrecto: 'El lugar o la fecha no son ciertos',
  ofensivo:         'Es ofensivo o discriminatorio',
  peligroso:        'Puede ser peligroso',
  spam:             'Es publicidad, política o spam',
  otro:             'Otra razón',
};

/** una fila de la bandeja de revisión (bandeja_encuentros) */
export interface Pendiente extends Encuentro {
  espacio_nombre: string;
  espacio_tipo: TipoEspacio;
  fechas_serie: number;
  reportes: { motivo: MotivoReporte; detalle: string | null; creado: string }[];
  choques: { id: string; titulo: string; inicio: string; fin: string | null; organiza: string; estado: string; dependencia_nombre: string }[];
  historial: { aprobados: number; rechazados: number; reportes: number; mayor_edad: string | null };
}

export type EstadoVoy = 'voy' | 'espera' | null;

const COLS_PUB = 'id, dane, dependencia, dependencia_nombre, autor_nombre, titulo, descripcion, tipo, inicio, fin, modalidad, lugar, direccion, zona, lat, lng, enlace_virtual, publico, cupos, costo, inscripcion, inscripcion_url, contacto, requisitos, plan_sector, plan_linea, plan_programa, plan_producto, estado, interesados, creado, actualizado, organiza, espacio, serie, inscritos, en_espera, motivo_cancelacion';
/** quien organiza ve además la nota de quien revisó */
const COLS_MIOS = COLS_PUB + ', revision_nota, revisado';

const COLS_ESPACIO = 'id, dane, nombre, tipo, zona, direccion, lat, lng, capacidad, dependencia, activo';

function textoError(msg: string | undefined): string {
  const m = msg ?? '';
  if (m.includes('falta_mayor_edad'))      return 'Para organizar un encuentro tienes que declarar que eres mayor de 18 años.';
  if (m.includes('falta_registro'))        return 'Primero completa tu registro (en tu perfil).';
  if (m.includes('faltan_normas'))         return 'Para enviarlo tienes que aceptar las normas de los encuentros.';
  if (m.includes('espacio_inexistente'))   return 'Ese espacio ya no está disponible. Elige otro.';
  if (m.includes('muy_pronto'))            return 'El encuentro tiene que ser al menos 3 días (72 horas) después de hoy, para que alcancemos a revisarlo.';
  if (m.includes('muy_lejos'))             return 'Solo se pueden programar encuentros hasta 90 días hacia adelante.';
  if (m.includes('cupos_menor_inscritos')) return 'Ya hay más personas inscritas que esos cupos. Elige un número mayor.';
  if (m.includes('cupos_invalidos'))       return 'Revisa los cupos: mínimo 2 y no más de lo que cabe en el espacio.';
  if (m.includes('repetir_invalido'))      return 'Se puede repetir entre 1 y 6 semanas.';
  if (m.includes('tipo_invalido'))         return 'Elige otro tipo de encuentro.';
  if (m.includes('limite_pendientes'))     return 'Ya tienes 3 encuentros esperando revisión. Espera a que los revisemos para enviar otro.';
  if (m.includes('limite_diario'))         return 'Hoy ya llegamos al límite de encuentros nuevos. Vuelve mañana.';
  if (m.includes('limite_seguimientos'))   return 'Ya sigues muchos espacios y zonas. Deja de seguir alguno.';
  if (m.includes('fecha_invalida'))        return 'Revisa la fecha y las horas (el final, si lo pones, tiene que ser después del inicio y el mismo día).';
  if (m.includes('no_editable'))           return 'Este encuentro ya no se puede cambiar.';
  if (m.includes('ya_revisado'))           return 'Otra persona ya revisó este encuentro. Recarga la página.';
  if (m.includes('falta_nota'))            return 'Explícale a quien organiza qué pasa (al menos 10 caracteres).';
  if (m.includes('eres_organizador'))      return 'Eres quien organiza: ya cuentas como asistente.';
  if (m.includes('ya_paso'))               return 'Este encuentro ya pasó.';
  if (m.includes('espera_llena'))          return 'La lista de espera está llena.';
  if (m.includes('ya_reportaste'))         return 'Ya habías reportado este encuentro. Gracias, lo estamos revisando.';
  if (m.includes('actividad_inexistente')) return 'Este encuentro ya no está disponible.';
  if (m.includes('sin_permiso') || m.includes('solo_admin')) return 'Tu cuenta no puede hacer esto.';
  if (m.includes('zona_inexistente'))      return 'Ese barrio o vereda no está en la lista.';
  if (m.includes('id_invalido'))           return 'El identificador solo admite minúsculas, números y guiones (3 a 60).';
  if (m.includes('sin_sesion'))            return 'Tu sesión terminó. Ingresa de nuevo.';
  if (m.includes('check constraint') || m.includes('violates')) return 'Revisa los campos: algún texto es muy corto o muy largo.';
  return 'No pudimos completar la acción. Revisa tu conexión y vuelve a intentarlo.';
}

@Injectable({ providedIn: 'root' })
export class EncuentrosService {
  private supabase = inject(SupabaseService);
  readonly dane = ENTIDAD_PILOTO;

  // ── catálogo y seguimientos (024) ──

  async espacios(): Promise<Espacio[]> {
    const { data, error } = await this.supabase.from('espacios_publicos').select(COLS_ESPACIO)
      .eq('dane', this.dane).order('nombre');
    if (error) throw error;
    return (data ?? []) as Espacio[];
  }

  /** claves «espacio:<id>» y «zona:<código>» de lo que sigue la persona */
  async misSeguimientos(): Promise<Set<string>> {
    const { data } = await this.supabase.from('seguimientos').select('tipo, objeto');
    return new Set((data ?? []).map(r => `${r.tipo}:${r.objeto}`));
  }

  async seguir(tipo: 'espacio' | 'zona', objeto: string): Promise<{ siguiendo?: boolean; error?: string }> {
    const { data, error } = await this.supabase.rpc('seguir', { p_tipo: tipo, p_objeto: objeto });
    return error ? { error: textoError(error.message) } : { siguiendo: data === true };
  }

  async mayorEdadDeclarado(usuario: string): Promise<boolean> {
    const { data } = await this.supabase.from('profiles').select('mayor_edad_declarado').eq('id', usuario).maybeSingle();
    return !!(data as { mayor_edad_declarado?: string | null } | null)?.mayor_edad_declarado;
  }

  async declararMayorEdad(): Promise<string | null> {
    const { error } = await this.supabase.rpc('declarar_mayor_edad');
    return error ? textoError(error.message) : null;
  }

  // ── encuentros (025) ──

  /** la agenda pública: encuentros ciudadanos publicados o cancelados desde hoy */
  async agenda(): Promise<Encuentro[]> {
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const { data, error } = await this.supabase.from('actividades').select(COLS_PUB)
      .eq('dane', this.dane).eq('organiza', 'ciudadania')
      .in('estado', ['publicada', 'cancelada'])
      .gte('inicio', hoy.toISOString())
      .order('inicio').limit(200);
    if (error) throw error;
    return (data ?? []) as unknown as Encuentro[];
  }

  /** columnas de la 025 de una actividad (para la ficha compartida con las de secretaría) */
  /** con sesión trae también el autor (para saber si quien mira lo organiza) y la nota de revisión */
  async encuentro(id: string, conSesion = false): Promise<(Encuentro & { autor?: string | null }) | null> {
    const { data, error } = await this.supabase.from('actividades').select(conSesion ? COLS_MIOS + ', autor' : COLS_PUB)
      .eq('id', id).eq('organiza', 'ciudadania').maybeSingle();
    if (error) throw error;
    return data as unknown as (Encuentro & { autor?: string | null }) | null;
  }

  async misEncuentros(usuario: string): Promise<Encuentro[]> {
    const { data, error } = await this.supabase.from('actividades').select(COLS_MIOS)
      .eq('autor', usuario).eq('organiza', 'ciudadania')
      .order('inicio', { ascending: false }).limit(100);
    if (error) throw error;
    return (data ?? []) as unknown as Encuentro[];
  }

  /** a qué encuentros dijo «Voy» (o está en espera) la persona */
  async misInscripciones(usuario: string): Promise<Map<string, 'voy' | 'espera'>> {
    const { data } = await this.supabase.from('encuentro_inscritos').select('actividad, estado').eq('usuario', usuario);
    return new Map((data ?? []).map(r => [r.actividad as string, r.estado as 'voy' | 'espera']));
  }

  async inscritoEn(ids: string[]): Promise<Encuentro[]> {
    if (!ids.length) return [];
    const { data, error } = await this.supabase.from('actividades').select(COLS_PUB).in('id', ids).order('inicio');
    if (error) throw error;
    return (data ?? []) as unknown as Encuentro[];
  }

  async yaReporte(id: string): Promise<boolean> {
    const { data } = await this.supabase.from('actividad_reportes').select('actividad').eq('actividad', id).maybeSingle();
    return !!data;
  }

  async crear(datos: DatosEncuentro): Promise<{ id?: string; error?: string }> {
    const { data, error } = await this.supabase.rpc('crear_encuentro', { p_datos: datos });
    return error ? { error: textoError(error.message) } : { id: data as string };
  }

  async editar(id: string, datos: DatosEncuentro): Promise<{ estado?: EstadoEncuentro; error?: string }> {
    const { data, error } = await this.supabase.rpc('editar_encuentro', { p_id: id, p_datos: datos });
    return error ? { error: textoError(error.message) } : { estado: data as EstadoEncuentro };
  }

  async cancelar(id: string, motivo: string | null): Promise<string | null> {
    const { error } = await this.supabase.rpc('cancelar_encuentro', { p_id: id, p_motivo: motivo });
    return error ? textoError(error.message) : null;
  }

  async voy(id: string): Promise<{ estado?: EstadoVoy; inscritos?: number; en_espera?: number; error?: string }> {
    const { data, error } = await this.supabase.rpc('voy_encuentro', { p_id: id });
    if (error) return { error: textoError(error.message) };
    const r = (Array.isArray(data) ? data[0] : data) as { mi_estado: EstadoVoy; inscritos: number; en_espera: number };
    return { estado: r?.mi_estado ?? null, inscritos: r?.inscritos, en_espera: r?.en_espera };
  }

  async reportar(id: string, motivo: MotivoReporte, detalle: string | null): Promise<string | null> {
    const { error } = await this.supabase.rpc('reportar_encuentro', { p_id: id, p_motivo: motivo, p_detalle: detalle });
    return error ? textoError(error.message) : null;
  }

  // ── revisión (admin hoy; secretarías después) ──

  async bandeja(): Promise<Pendiente[]> {
    const { data, error } = await this.supabase.rpc('bandeja_encuentros');
    if (error) throw error;
    return (data ?? []) as Pendiente[];
  }

  async revisar(id: string, decision: 'aprobar' | 'cambios' | 'rechazar', nota: string | null, serie = true): Promise<{ n?: number; error?: string }> {
    const { data, error } = await this.supabase.rpc('revisar_encuentro', { p_id: id, p_decision: decision, p_nota: nota, p_serie: serie });
    return error ? { error: textoError(error.message) } : { n: data as number };
  }

  /** sacar de «oculta» un encuentro reportado (cambiar_estado_actividad de 022, solo admin) */
  async republicar(id: string): Promise<string | null> {
    const { error } = await this.supabase.rpc('cambiar_estado_actividad', { p_id: id, p_estado: 'publicada' });
    return error ? textoError(error.message) : null;
  }

  async guardarEspacio(e: Partial<Espacio> & { id: string }): Promise<string | null> {
    const { error } = await this.supabase.rpc('admin_guardar_espacio', { p_datos: e });
    return error ? textoError(error.message) : null;
  }
}

/** «quedan 4 cupos», «¡último cupo!», «lleno · 3 en espera» */
export function textoCupos(e: Pick<Encuentro, 'cupos' | 'inscritos' | 'en_espera'>): string {
  const cupos = e.cupos ?? 0;
  const quedan = cupos - e.inscritos;
  if (quedan <= 0) return e.en_espera ? `Lleno · ${e.en_espera} en espera` : 'Lleno · lista de espera abierta';
  if (quedan === 1) return '¡Queda 1 cupo!';
  return `Quedan ${quedan} de ${cupos} cupos`;
}

/** «2026-12-10» + «09:30» → ISO con la zona del navegador (Colombia) */
export function aIso(fecha: string, hora: string): string {
  return new Date(`${fecha}T${hora}:00`).toISOString();
}

/** ISO → { fecha: 'YYYY-MM-DD', hora: 'HH:MM' } en la hora local */
export function deIso(iso: string): { fecha: string; hora: string } {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return { fecha: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hora: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

export function comoLlegar(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** las normas que acepta quien organiza (borrador; pendiente de visto bueno jurídico) */
export const NORMAS: string[] = [
  'Quien organiza es mayor de 18 años y responde por lo que publica.',
  'El encuentro es gratis y abierto a quien quiera llegar, hasta llenar los cupos.',
  'Se hace en un espacio público del catálogo, nunca en una casa.',
  'Nada de ventas, publicidad ni política partidista.',
  'Si van menores de edad, tienen que ir acompañados por un adulto responsable.',
  'Si esperas más de 50 personas, sonido amplificado o montajes, primero pide el permiso a la alcaldía (Código de Policía, Ley 1801 de 2016).',
  'Si no puedes hacerlo, cancélalo en RECUAPP para que les llegue el aviso a los inscritos.',
];

export const AVISO_LEGAL = 'Este encuentro lo organiza una persona de la comunidad. La Alcaldía no lo organiza ni lo respalda; RECUAPP lo revisó antes de publicarlo. Si ves algo que no corresponde, repórtalo.';
