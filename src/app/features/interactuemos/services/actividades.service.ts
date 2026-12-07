import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SupabaseService } from '../../../core/services/supabase.service';
import { JuegoService } from '../../../core/services/juego.service';
import { MapaService, Punto } from '../../mapa/services/mapa.service';
import { ENTIDAD_PILOTO } from '../../plan/services/plan.service';
import { SeleccionPlan } from './plan-catalogo.service';

// «Interactuemos · Actividades» (supabase/migrations/022_actividades.sql).
// Cada secretaría publica sus actividades; el público las ve en un muro. Publicar, editar, cancelar y
// marcar «Me interesa» pasan por funciones de la base, que validan quién puede hacerlo.
// El visitante sin sesión no tiene permiso sobre la columna `autor`, por eso las consultas nombran sus columnas.

export type TipoActividad = 'taller' | 'jornada' | 'encuentro' | 'cultural' | 'deportiva' | 'capacitacion' | 'convocatoria' | 'feria' | 'otra';
export type Modalidad = 'presencial' | 'virtual' | 'mixta';
export type EstadoActividad = 'publicada' | 'cancelada' | 'oculta';

/** cada tipo con su nombre, su color de jardín y su glifo (trazo de 24×24) */
export const TIPOS: Record<TipoActividad, { n: string; c: string; d: string }> = {
  taller:       { n: 'Taller',          c: '#D35400', d: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z' },
  jornada:      { n: 'Jornada',         c: '#16A085', d: 'M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' },
  encuentro:    { n: 'Encuentro',       c: '#CF4F7A', d: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4M17 11a2.5 2.5 0 1 0 0-5M16.5 14.6c2.4.2 4 2 4.5 4.4' },
  cultural:     { n: 'Cultural',        c: '#8E44AD', d: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  deportiva:    { n: 'Deportiva',       c: '#2E86C1', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9.5c3 1 5 .5 7-1.5M20.5 14.5c-3-1-5-.5-7 1.5M9 3.5c1 3 .5 5-1.5 7M15 20.5c-1-3-.5-5 1.5-7' },
  capacitacion: { n: 'Capacitación',    c: '#3D78A3', d: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6' },
  convocatoria: { n: 'Convocatoria',    c: '#D99A14', d: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' },
  feria:        { n: 'Feria o mercado', c: '#4FA22E', d: 'M3 9l2-5h14l2 5M3 9h18M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3M5 12v8h14v-8' },
  otra:         { n: 'Otra',            c: '#6B7F6E', d: 'M12 3l2.6 5.6L20.5 9l-4.3 4.1 1.1 6L12 16.3 6.7 19.1l1.1-6L3.5 9l5.9-.4z' },
};
export const LISTA_TIPOS = Object.keys(TIPOS) as TipoActividad[];

export interface Actividad {
  id: string;
  dane: string;
  dependencia: string;
  dependencia_nombre: string;
  autor_nombre: string;
  titulo: string;
  descripcion: string;
  tipo: TipoActividad;
  inicio: string;
  fin: string | null;
  modalidad: Modalidad;
  lugar: string | null;
  direccion: string | null;
  zona: string | null;
  lat: number | null;
  lng: number | null;
  enlace_virtual: string | null;
  publico: string | null;
  cupos: number | null;
  costo: string | null;
  inscripcion: string | null;
  inscripcion_url: string | null;
  contacto: string | null;
  requisitos: string | null;
  plan_sector: string | null;
  plan_linea: string | null;
  plan_programa: string | null;
  plan_producto: string | null;
  estado: EstadoActividad;
  interesados: number;
  creado: string;
  actualizado: string;
  /** si salió de una propuesta ciudadana (023) */
  propuesta?: string | null;
  propuesta_por?: string | null;
}

/** lo que manda el formulario a guardar_actividad */
export interface DatosActividad {
  dane: string;
  dependencia: string;
  titulo: string;
  descripcion: string;
  tipo: TipoActividad;
  inicio: string;
  fin: string | null;
  modalidad: Modalidad;
  lugar: string | null;
  direccion: string | null;
  zona: string | null;
  lat: number | null;
  lng: number | null;
  enlace_virtual: string | null;
  publico: string | null;
  cupos: number | null;
  costo: string | null;
  inscripcion: string | null;
  inscripcion_url: string | null;
  contacto: string | null;
  requisitos: string | null;
  plan_sector: string | null;
  plan_linea: string | null;
  plan_programa: string | null;
  plan_producto: string | null;
}

export type FranjaSugerida = 'manana' | 'tarde' | 'noche' | 'fin_de_semana';
export const FRANJAS: Record<FranjaSugerida, string> = {
  manana: 'En la mañana', tarde: 'En la tarde', noche: 'En la noche', fin_de_semana: 'Fin de semana',
};
export type EstadoPropuesta = 'pendiente' | 'aprobada' | 'rechazada';

/** lo que manda una persona al proponer (proponer_actividad, 023) */
export interface DatosPropuesta {
  dane: string;
  dependencia: string;
  titulo: string;
  descripcion: string;
  tipo: TipoActividad;
  fecha_sugerida: string | null;
  franja_sugerida: FranjaSugerida | null;
  lugar_sugerido: string | null;
  zona: string | null;
  publico: string | null;
  interesados_aprox: number | null;
  plan_sector: string | null;
  plan_linea: string | null;
  plan_programa: string | null;
  plan_producto: string | null;
}

export interface Propuesta extends DatosPropuesta {
  id: string;
  dependencia_nombre: string;
  autor_nombre: string;
  estado: EstadoPropuesta;
  respuesta: string | null;
  actividad: string | null;
  resuelta: string | null;
  creado: string;
}

const COLS_PROP = 'id, dane, dependencia, dependencia_nombre, autor_nombre, titulo, descripcion, tipo, fecha_sugerida, franja_sugerida, lugar_sugerido, zona, publico, interesados_aprox, plan_sector, plan_linea, plan_programa, plan_producto, estado, respuesta, actividad, resuelta, creado';

/** un lugar público del catálogo del mapa territorial, para elegirlo como sitio de la actividad */
export interface EspacioPublico {
  nombre: string;
  tipo: string;
  direccion: string | null;
  zona: string | null;
  lat: number;
  lng: number;
}

export interface Zona { codigo: string; nombre: string; clase: 'barrio' | 'vereda' | string; }

const COLS = 'id, dane, dependencia, dependencia_nombre, autor_nombre, titulo, descripcion, tipo, inicio, fin, modalidad, lugar, direccion, zona, lat, lng, enlace_virtual, publico, cupos, costo, inscripcion, inscripcion_url, contacto, requisitos, plan_sector, plan_linea, plan_programa, plan_producto, estado, interesados, creado, actualizado, propuesta, propuesta_por';

/** id del municipio piloto en los datos del mapa territorial (public/data/mapa/puntos/49.json) */
const ID_MAPA_PILOTO = 49;

function textoError(msg: string | undefined): string {
  const m = msg ?? '';
  if (m.includes('sin_permiso'))             return 'Tu cuenta no puede publicar por esta dependencia. Pide a un administrador que te asigne a ella.';
  if (m.includes('solo_admin'))              return 'Solo un administrador puede hacer esto.';
  if (m.includes('fecha_pasada'))            return 'La fecha de inicio ya pasó. Elige una fecha futura.';
  if (m.includes('fecha_invalida'))          return 'Revisa la fecha y la hora.';
  if (m.includes('limite_diario'))           return 'Hoy ya publicaste muchas actividades. Vuelve mañana.';
  if (m.includes('zona_inexistente'))        return 'Ese barrio o vereda no está en la lista.';
  if (m.includes('dependencia_inexistente')) return 'Esa dependencia no existe.';
  if (m.includes('actividad_inexistente'))   return 'Esta actividad ya no está disponible.';
  if (m.includes('sin_sesion'))              return 'Tu sesión terminó. Ingresa de nuevo.';
  if (m.includes('propuesta_resuelta'))      return 'Otra persona ya resolvió esta propuesta. Recarga la página.';
  if (m.includes('propuesta_inexistente'))   return 'Esta propuesta ya no está disponible.';
  if (m.includes('falta_respuesta'))         return 'Cuéntale a quien propuso por qué (al menos 10 caracteres).';
  if (m.includes('check constraint'))        return 'Revisa los campos: algún texto es muy corto o muy largo, o falta el lugar o el enlace.';
  return 'No pudimos guardar la actividad. Revisa tu conexión y vuelve a intentarlo.';
}

@Injectable({ providedIn: 'root' })
export class ActividadesService {
  private supabase = inject(SupabaseService);
  private juego = inject(JuegoService);
  private mapa = inject(MapaService);
  readonly dane = ENTIDAD_PILOTO;

  /** el muro: publicadas y canceladas desde `desde` (por defecto, hoy) que aún no terminan, en orden de fecha */
  async proximas(opc: { dependencia?: string; desde?: Date; limite?: number } = {}): Promise<Actividad[]> {
    const desde = opc.desde ?? inicioDeHoy();
    let q = this.supabase.from('actividades').select(COLS)
      .eq('dane', this.dane)
      .in('estado', ['publicada', 'cancelada'])
      .or(`inicio.gte.${desde.toISOString()},fin.gte.${new Date().toISOString()}`)
      .order('inicio')
      .limit(opc.limite ?? 200);
    if (opc.dependencia) q = q.eq('dependencia', opc.dependencia);
    const { data, error } = await q;
    if (error) throw error;
    return ((data ?? []) as Actividad[]).filter(a => !yaPaso(a));
  }

  /** las que ya pasaron, de la más reciente a la más vieja */
  async pasadas(opc: { dependencia?: string; limite?: number } = {}): Promise<Actividad[]> {
    let q = this.supabase.from('actividades').select(COLS)
      .eq('dane', this.dane)
      .eq('estado', 'publicada')
      .lt('inicio', new Date().toISOString())          // incluye las de hoy que ya terminaron
      .order('inicio', { ascending: false })
      .limit(opc.limite ?? 60);
    if (opc.dependencia) q = q.eq('dependencia', opc.dependencia);
    const { data, error } = await q;
    if (error) throw error;
    return ((data ?? []) as Actividad[]).filter(yaPaso);
  }

  /** todas las de una dependencia, también las ocultas si quien mira puede publicar por ella (lo decide la RLS) */
  async deDependencia(dep: string): Promise<Actividad[]> {
    const { data, error } = await this.supabase.from('actividades').select(COLS)
      .eq('dane', this.dane).eq('dependencia', dep)
      .order('inicio', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []) as Actividad[];
  }

  async actividad(id: string): Promise<Actividad | null> {
    const { data, error } = await this.supabase.from('actividades').select(COLS).eq('id', id).maybeSingle();
    if (error) throw error;
    return data as Actividad | null;
  }

  /** ¿la persona con sesión puede publicar por esta dependencia? (admin, o funcionario de ella) */
  async puedePublicar(dep: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('_puede_publicar_actividad', { p_dane: this.dane, p_dep: dep });
    return !error && data === true;
  }

  async guardar(id: string | null, datos: DatosActividad): Promise<{ id?: string; error?: string }> {
    const { data, error } = await this.supabase.rpc('guardar_actividad', { p_id: id, p_datos: datos });
    return error ? { error: textoError(error.message) } : { id: data as string };
  }

  async cambiarEstado(id: string, estado: EstadoActividad): Promise<string | null> {
    const { error } = await this.supabase.rpc('cambiar_estado_actividad', { p_id: id, p_estado: estado });
    return error ? textoError(error.message) : null;
  }

  async meInteresa(id: string): Promise<{ interesados: number; interesado: boolean } | null> {
    const { data, error } = await this.supabase.rpc('interes_actividad', { p_id: id });
    if (error || !data) return null;
    return ((Array.isArray(data) ? data[0] : data) as { interesados: number; interesado: boolean }) ?? null;
  }

  /** ids de las actividades que la persona marcó con «Me interesa» */
  async misIntereses(usuario: string): Promise<Set<string>> {
    const { data } = await this.supabase.from('actividad_intereses').select('actividad').eq('usuario', usuario);
    return new Set((data ?? []).map(r => r.actividad as string));
  }

  // ── propuestas de la ciudadanía (023) ──

  async proponer(datos: DatosPropuesta): Promise<{ id?: string; error?: string }> {
    const { data, error } = await this.supabase.rpc('proponer_actividad', { p_datos: datos });
    if (error) {
      const m = error.message ?? '';
      if (m.includes('limite_diario')) return { error: 'Ya enviaste varias propuestas hoy. Vuelve mañana.' };
      if (m.includes('check constraint')) return { error: 'Revisa los campos: el nombre o la descripción son muy cortos o muy largos.' };
      return { error: textoError(m) };
    }
    return { id: data as string };
  }

  /** las propuestas de quien tiene la sesión */
  async misPropuestas(usuario: string): Promise<Propuesta[]> {
    const { data, error } = await this.supabase.from('actividad_propuestas').select(COLS_PROP)
      .eq('autor', usuario).order('creado', { ascending: false }).limit(50);
    if (error) throw error;
    return (data ?? []) as Propuesta[];
  }

  /** las que le llegan a una secretaría (la RLS solo las muestra a sus funcionarios y a los admins) */
  async propuestasDe(dep: string): Promise<Propuesta[]> {
    const { data, error } = await this.supabase.from('actividad_propuestas').select(COLS_PROP)
      .eq('dane', this.dane).eq('dependencia', dep)
      .order('creado', { ascending: false }).limit(100);
    if (error) throw error;
    return (data ?? []) as Propuesta[];
  }

  /** publica la actividad a partir de la propuesta (queda enlazada y se avisa a quien la propuso) */
  async aprobar(propuesta: string, datos: DatosActividad): Promise<{ id?: string; error?: string }> {
    const { data, error } = await this.supabase.rpc('aprobar_propuesta', { p_id: propuesta, p_datos: datos });
    return error ? { error: textoError(error.message) } : { id: data as string };
  }

  async rechazar(propuesta: string, respuesta: string): Promise<string | null> {
    const { error } = await this.supabase.rpc('rechazar_propuesta', { p_id: propuesta, p_respuesta: respuesta });
    return error ? textoError(error.message) : null;
  }

  async reasignar(propuesta: string, dependencia: string): Promise<string | null> {
    const { error } = await this.supabase.rpc('reasignar_propuesta', { p_id: propuesta, p_dependencia: dependencia });
    return error ? textoError(error.message) : null;
  }

  /** secretarías y dependencias a las que se puede proponer (referencias, 016) */
  async dependencias(): Promise<{ id: string; nombre: string }[]> {
    const r = await this.juego.referencias('dependencia', this.dane).catch(() => []);
    return r.map(d => ({ id: d.codigo, nombre: d.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  /** barrios y veredas del municipio (referencias, 016) */
  async zonas(): Promise<Zona[]> {
    const r = await this.juego.referencias('zona', this.dane).catch(() => []);
    return r.map(z => ({ codigo: z.codigo, nombre: z.nombre, clase: z.padre ?? '' }))
      .sort((a, b) => a.clase.localeCompare(b.clase) || a.nombre.localeCompare(b.nombre, 'es'));
  }

  /** lugares públicos donde se puede hacer una actividad: canchas, coliseo, casa de cultura, colegios… */
  async espacios(): Promise<EspacioPublico[]> {
    const puntos = await firstValueFrom(this.mapa.puntos(ID_MAPA_PILOTO)).catch(() => [] as Punto[]);
    const vistos = new Set<string>();
    return puntos
      // los hallazgos arqueológicos no son sitios para reunirse
      .filter(p => !/arqueol/i.test(p.t) && p.lat != null && p.lng != null)
      .map(p => ({ nombre: limpiarNombre(p.n), tipo: p.t, direccion: p.d ?? null, zona: p.v ?? null, lat: p.lat!, lng: p.lng! }))
      .filter(e => { const k = e.nombre.toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }
}

// ── utilidades de fecha (hora de Colombia: la del navegador de quien usa la app) ──

export function inicioDeHoy(): Date { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

/** empezó y aún no termina */
export function sigueEnCurso(a: Pick<Actividad, 'inicio' | 'fin'>): boolean {
  const ahora = Date.now();
  return Date.parse(a.inicio) <= ahora && !!a.fin && Date.parse(a.fin) >= ahora;
}

export function yaPaso(a: Pick<Actividad, 'inicio' | 'fin'>): boolean {
  return Date.parse(a.fin ?? a.inicio) + (a.fin ? 0 : 2 * 3600e3) < Date.now();          // sin hora de fin, 2 h (igual que el mapa 3D)
}

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CO', o);
const F_HORA = fmt({ hour: 'numeric', minute: '2-digit' });
const F_DIA_LARGO = fmt({ weekday: 'long', day: 'numeric', month: 'long' });

export function hora(iso: string): string { return F_HORA.format(new Date(iso)); }

/** «sábado 13 de diciembre» */
export function diaLargo(iso: string): string { return F_DIA_LARGO.format(new Date(iso)); }

/** «9:00 a. m. – 12:00 m.» o «9:00 a. m.» */
export function franja(a: Pick<Actividad, 'inicio' | 'fin'>): string {
  if (!a.fin) return hora(a.inicio);
  const mismoDia = new Date(a.inicio).toDateString() === new Date(a.fin).toDateString();
  return mismoDia ? `${hora(a.inicio)} – ${hora(a.fin)}` : `${hora(a.inicio)} · hasta el ${diaLargo(a.fin)}`;
}

/** partes para la hojita de calendario de la tarjeta */
export function hojaCalendario(iso: string): { dia: string; mes: string; semana: string } {
  const d = new Date(iso);
  return {
    dia: String(d.getDate()),
    mes: fmt({ month: 'short' }).format(d).replace('.', ''),
    semana: fmt({ weekday: 'short' }).format(d).replace('.', ''),
  };
}

/** «Hoy», «Mañana», «Esta semana», «La próxima semana» o el mes («Enero de 2027») */
export function grupoDeFecha(iso: string): string {
  const d = new Date(iso); d.setHours(0, 0, 0, 0);
  const hoy = inicioDeHoy();
  const dias = Math.round((d.getTime() - hoy.getTime()) / 86400e3);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  const finSemana = 7 - ((hoy.getDay() + 6) % 7);          // días hasta el próximo lunes
  if (dias < finSemana) return 'Esta semana';
  if (dias < finSemana + 7) return 'La próxima semana';
  const m = fmt({ month: 'long', year: 'numeric' }).format(d);
  return m.charAt(0).toUpperCase() + m.slice(1);
}

/** «faltan 3 días», «mañana», «hoy a las 9:00 a. m.», «en curso» */
export function cuentaRegresiva(a: Pick<Actividad, 'inicio' | 'fin'>): string {
  if (sigueEnCurso(a)) return 'En curso';
  const ms = Date.parse(a.inicio) - Date.now();
  if (ms < 0) return yaPaso(a) ? 'Ya pasó' : 'En curso';          // sin hora de fin se dan 2 h de margen
  const h = ms / 3600e3;
  if (h < 1) return `Empieza en ${Math.max(1, Math.round(ms / 60e3))} min`;
  const g = grupoDeFecha(a.inicio);
  if (g === 'Hoy') return `Hoy a las ${hora(a.inicio)}`;
  if (g === 'Mañana') return `Mañana a las ${hora(a.inicio)}`;
  // días de calendario, no bloques de 24 horas: el sábado es «en 2 días» desde el jueves a cualquier hora
  const dia = new Date(a.inicio); dia.setHours(0, 0, 0, 0);
  const d = Math.round((dia.getTime() - inicioDeHoy().getTime()) / 86400e3);
  return `Faltan ${d} días`;
}

/** archivo .ics para «Agregar a mi calendario» */
export function archivoCalendario(a: Actividad, url: string): string {
  const z = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const fin = a.fin ?? new Date(Date.parse(a.inicio) + 2 * 3600e3).toISOString();
  const donde = [a.lugar, a.direccion].filter(Boolean).join(', ') || (a.enlace_virtual ?? '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RECUAPP//Actividades//ES', 'BEGIN:VEVENT',
    `UID:${a.id}@recuapp`, `DTSTAMP:${z(new Date().toISOString())}`, `DTSTART:${z(a.inicio)}`, `DTEND:${z(fin)}`,
    `SUMMARY:${esc(a.titulo)}`, `DESCRIPTION:${esc(a.dependencia_nombre + '\n\n' + a.descripcion + '\n\n' + url)}`,
    `LOCATION:${esc(donde)}`, `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}

/** «a SELECT»: los datos del catálogo vienen a veces en mayúsculas sostenidas */
function limpiarNombre(n: string): string {
  const t = n.trim().replace(/\.$/, '');
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, s, l) => s + l.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|El|Y|E)\b/g, w => w.toLowerCase());
}

/** pasa la selección del plan del formulario a las columnas de la tabla */
export function planADatos(sel: SeleccionPlan): Pick<DatosActividad, 'plan_sector' | 'plan_linea' | 'plan_programa' | 'plan_producto'> {
  return { plan_sector: sel.sector || null, plan_linea: sel.linea || null, plan_programa: sel.programa || null, plan_producto: sel.producto || null };
}
