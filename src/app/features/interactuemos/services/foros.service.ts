import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SupabaseService } from '../../../core/services/supabase.service';
import { PlanDeHilo, SeleccionPlan } from './plan-catalogo.service';

// «Interactuemos»: foros abiertos (supabase/migrations/018_foros.sql y 019_foros_plan.sql).
// Cualquiera lee; escribir, responder y apoyar exige sesión y pasa por funciones con límites.
// El visitante sin sesión no tiene permiso sobre la columna `autor`, por eso las consultas nombran sus columnas.

export interface Foro {
  id: string;
  nombre: string;
  descripcion: string;
  color: string;
  orden: number;
}

/** un foro con sus cifras, para la portada de Interactuemos */
export interface ForoResumen extends Foro {
  conversaciones: number;
  respuestas: number;
  ultimaActividad: string | null;
}

export interface Hilo extends PlanDeHilo {
  id: string;
  foro: string;
  autor_nombre: string;
  es_equipo: boolean;
  titulo: string;
  cuerpo: string;
  fijado: boolean;
  estado: 'visible' | 'oculto';
  respuestas: number;
  apoyos: number;
  ultima_actividad: string;
  creado: string;
}

export interface Respuesta {
  id: string;
  hilo: string;
  autor_nombre: string;
  es_equipo: boolean;
  cuerpo: string;
  estado: 'visible' | 'oculto';
  creado: string;
}

const COLS_FORO = 'id, nombre, descripcion, color, orden';
const COLS_HILO = 'id, foro, autor_nombre, es_equipo, titulo, cuerpo, fijado, estado, respuestas, apoyos, ultima_actividad, creado, plan_dane, plan_sector, plan_linea, plan_programa, plan_producto';
const COLS_RESP = 'id, hilo, autor_nombre, es_equipo, cuerpo, estado, creado';

/** mensajes para la persona, según el error que levantan las funciones de la base */
function textoError(msg: string | undefined): string {
  const m = msg ?? '';
  if (m.includes('limite_hora'))      return 'Has escrito mucho en la última hora. Espera un rato y vuelve a intentarlo.';
  if (m.includes('limite_diario'))    return 'Hoy se llenó el cupo de mensajes del foro. Vuelve mañana.';
  if (m.includes('sin_sesion'))       return 'Tu sesión terminó. Ingresa de nuevo para participar.';
  if (m.includes('hilo_inexistente')) return 'Esta conversación ya no está disponible.';
  if (m.includes('foro_inexistente')) return 'Este foro ya no está disponible.';
  if (m.includes('check constraint')) return 'Revisa la longitud del texto.';
  return 'No pudimos guardar tu mensaje. Revisa tu conexión y vuelve a intentarlo.';
}

@Injectable({ providedIn: 'root' })
export class ForosService {
  private supabase = inject(SupabaseService);

  /** los foros activos con su número de conversaciones y respuestas */
  async foros(): Promise<ForoResumen[]> {
    const [{ data: foros, error }, { data: hilos }] = await Promise.all([
      this.supabase.from('foros').select(COLS_FORO).order('orden'),
      this.supabase.from('foro_hilos').select('foro, respuestas, ultima_actividad').eq('estado', 'visible'),
    ]);
    if (error) throw error;
    return ((foros ?? []) as Foro[]).map(f => {
      const suyos = (hilos ?? []).filter(h => h.foro === f.id);
      const ultima = suyos.map(h => h.ultima_actividad as string).sort().at(-1) ?? null;
      return {
        ...f,
        conversaciones: suyos.length,
        respuestas: suyos.reduce((s, h) => s + (h.respuestas as number), 0),
        ultimaActividad: ultima,
      };
    });
  }

  async foro(id: string): Promise<Foro | null> {
    const { data, error } = await this.supabase.from('foros').select(COLS_FORO).eq('id', id).maybeSingle();
    if (error) throw error;
    return data as Foro | null;
  }

  /** conversaciones de un foro: fijadas primero, luego las de actividad más reciente */
  async hilos(foro: string): Promise<Hilo[]> {
    const { data, error } = await this.supabase.from('foro_hilos').select(COLS_HILO)
      .eq('foro', foro)
      .order('fijado', { ascending: false })
      .order('ultima_actividad', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []) as Hilo[];
  }

  /** el tema de cada foro: el título de su conversación fijada por el equipo */
  async temas(): Promise<Record<string, string>> {
    const { data } = await this.supabase.from('foro_hilos').select('foro, titulo, creado')
      .eq('fijado', true).eq('es_equipo', true).eq('estado', 'visible').order('creado');
    const t: Record<string, string> = {};
    for (const h of data ?? []) t[h.foro as string] ??= h.titulo as string;
    return t;
  }

  /** las conversaciones con actividad más reciente, de todos los foros */
  async recientes(n = 6): Promise<Hilo[]> {
    const { data, error } = await this.supabase.from('foro_hilos').select(COLS_HILO)
      .eq('estado', 'visible')
      .order('ultima_actividad', { ascending: false })
      .limit(n);
    if (error) throw error;
    return (data ?? []) as Hilo[];
  }

  async hilo(id: string): Promise<Hilo | null> {
    const { data, error } = await this.supabase.from('foro_hilos').select(COLS_HILO).eq('id', id).maybeSingle();
    if (error) throw error;
    return data as Hilo | null;
  }

  async respuestas(hilo: string): Promise<Respuesta[]> {
    const { data, error } = await this.supabase.from('foro_respuestas').select(COLS_RESP)
      .eq('hilo', hilo)
      .order('creado')
      .limit(500);
    if (error) throw error;
    return (data ?? []) as Respuesta[];
  }

  /** ¿quien tiene la sesión ya apoyó esta conversación? */
  async yaApoye(hilo: string, usuario: string): Promise<boolean> {
    const { data } = await this.supabase.from('foro_apoyos').select('hilo').eq('hilo', hilo).eq('usuario', usuario).maybeSingle();
    return !!data;
  }

  /** abre una conversación; `plan` (opcional) la relaciona con el plan de desarrollo de la entidad `dane` */
  async crearHilo(foro: string, titulo: string, cuerpo: string, dane: string, plan: SeleccionPlan): Promise<{ id?: string; error?: string }> {
    const { data, error } = await this.supabase.rpc('crear_hilo', {
      p_foro: foro, p_titulo: titulo, p_cuerpo: cuerpo,
      p_dane: dane, p_sector: plan.sector, p_linea: plan.linea, p_programa: plan.programa, p_producto: plan.producto,
    });
    return error ? { error: textoError(error.message) } : { id: data as string };
  }

  async responder(hilo: string, cuerpo: string): Promise<string | null> {
    const { error } = await this.supabase.rpc('responder_hilo', { p_hilo: hilo, p_cuerpo: cuerpo });
    return error ? textoError(error.message) : null;
  }

  async apoyar(hilo: string): Promise<{ apoyos: number; apoyado: boolean } | null> {
    const { data, error } = await this.supabase.rpc('apoyar_hilo', { p_hilo: hilo });
    if (error || !data) return null;
    const fila = (Array.isArray(data) ? data[0] : data) as { apoyos: number; apoyado: boolean };
    return fila ?? null;
  }

  /** solo admin: ocultar o volver a mostrar una conversación o respuesta */
  async moderar(tipo: 'hilo' | 'respuesta', id: string, estado: 'visible' | 'oculto'): Promise<boolean> {
    const { error } = await this.supabase.rpc('moderar_foro', { p_tipo: tipo, p_id: id, p_estado: estado });
    return !error;
  }
}

/** «hace 5 min», «hace 3 días», o la fecha si pasó más de un mes */
export function haceCuanto(iso: string | null): string {
  if (!iso) return '';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) { const h = Math.floor(s / 3600); return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`; }
  if (s < 86400 * 30) { const d = Math.floor(s / 86400); return `hace ${d} ${d === 1 ? 'día' : 'días'}`; }
  return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** manda a ingresar y deja anotado a dónde volver (lo lee el login) */
export function irAIngresar(router: Router): void {
  try { sessionStorage.setItem('recuapp_volver', router.url); } catch { /* sin almacenamiento */ }
  router.navigateByUrl('/auth/login');
}

/** iniciales para el avatar de quien escribe */
export function iniciales(nombre: string): string {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '·';
}
