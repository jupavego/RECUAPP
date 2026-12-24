import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { ContadorVisitasService } from './contador-visitas.service';

// Mensajes de la ciudadanía a cada secretaría (supabase/migrations/010_mensajes.sql).

export type MotivoMensaje = 'pregunta' | 'propuesta' | 'peticion' | 'queja' | 'felicitacion';
export type EstadoMensaje = 'nuevo' | 'leido' | 'respondido';

/** algo del plan con que se relaciona el mensaje */
export interface Relacionado { tipo: 'linea' | 'programa' | 'proyecto'; id: string; nombre: string; }

export interface MensajeNuevo {
  dependencia: string;
  dependenciaNombre: string;
  motivo: MotivoMensaje;
  nombre: string;
  correo: string;
  telefono: string;
  mensaje: string;
  relacionados: Relacionado[];
}

export interface Mensaje {
  id: string;
  dependencia: string;
  dependencia_nombre: string | null;
  motivo: MotivoMensaje;
  nombre: string;
  correo: string;
  telefono: string | null;
  mensaje: string;
  relacionados: Relacionado[];
  estado: EstadoMensaje;
  creado: string;
}

export interface FiltroMensajes { dependencia?: string | null; estado?: EstadoMensaje | null; }

export interface ResumenSecretaria {
  dependencia: string;
  dependencia_nombre: string | null;
  total: number;
  nuevos: number;
  ultimo: string;
}

export const MOTIVOS: { k: MotivoMensaje; n: string }[] = [
  { k: 'pregunta', n: 'Pregunta' },
  { k: 'propuesta', n: 'Propuesta' },
  { k: 'peticion', n: 'Petición' },
  { k: 'queja', n: 'Queja' },
  { k: 'felicitacion', n: 'Felicitación' },
];

@Injectable({ providedIn: 'root' })
export class MensajesService {
  private supabase = inject(SupabaseService);
  private visitas  = inject(ContadorVisitasService);

  /** Envía el mensaje; devuelve null si quedó guardado o el texto del error para mostrar. */
  async enviar(m: MensajeNuevo): Promise<string | null> {
    const { error } = await this.supabase.rpc('enviar_mensaje', {
      p_dependencia: m.dependencia,
      p_dependencia_nombre: m.dependenciaNombre,
      p_motivo: m.motivo,
      p_nombre: m.nombre,
      p_correo: m.correo,
      p_telefono: m.telefono,
      p_mensaje: m.mensaje,
      p_relacionados: m.relacionados,
      p_visitante: this.visitas.idVisitante,
    });
    if (!error) return null;
    if (error.message.includes('limite_hora')) return 'Ya enviaste varios mensajes en la última hora. Espera un rato y vuelve a intentarlo.';
    if (error.message.includes('limite_diario')) return 'Hoy llegaron demasiados mensajes. Intenta de nuevo mañana.';
    if (error.code === '23514') return 'Revisa los datos: algún campo no tiene el formato esperado.';
    return 'No pudimos enviar tu mensaje. Revisa tu conexión e intenta de nuevo; lo que escribiste sigue aquí.';
  }

  /**
   * Solo admin (RLS): una página de mensajes, los más recientes primero, filtrada por secretaría y estado.
   * Devuelve también cuántos hay en total con ese filtro, para saber si quedan más por cargar.
   */
  async listar(f: FiltroMensajes = {}, desde = 0, cuantos = 50): Promise<{ lista: Mensaje[]; total: number } | null> {
    let q = this.supabase.from('mensajes').select('*', { count: 'exact' });
    if (f.dependencia) q = q.eq('dependencia', f.dependencia);
    if (f.estado) q = q.eq('estado', f.estado);
    const { data, error, count } = await q.order('creado', { ascending: false }).range(desde, desde + cuantos - 1);
    if (error) { console.error('Error al leer los mensajes:', error.message); return null; }
    return { lista: data as Mensaje[], total: count ?? data.length };
  }

  /** Solo admin: por secretaría, cuántos mensajes hay y cuántos siguen nuevos (021_avisos_mensajes.sql). */
  async resumen(): Promise<ResumenSecretaria[] | null> {
    const { data, error } = await this.supabase.rpc('resumen_mensajes');
    if (error) { console.error('Error al resumir los mensajes:', error.message); return null; }
    return data as ResumenSecretaria[];
  }

  async marcar(id: string, estado: EstadoMensaje): Promise<boolean> {
    const { error } = await this.supabase.from('mensajes').update({ estado }).eq('id', id);
    return !error;
  }

  /** Solo admin (032_mensajes_borrar.sql): borra el mensaje para siempre. */
  async eliminar(id: string): Promise<boolean> {
    const { data, error } = await this.supabase.from('mensajes').delete().eq('id', id).select('id');
    if (error) { console.error('Error al eliminar el mensaje:', error.message); return false; }
    return (data?.length ?? 0) > 0; // 0 filas = la política no lo dejó borrar
  }
}
