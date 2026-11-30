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

  /** Solo admin (RLS): los más recientes primero. */
  async listar(limite = 100): Promise<Mensaje[] | null> {
    const { data, error } = await this.supabase.from('mensajes').select('*').order('creado', { ascending: false }).limit(limite);
    if (error) { console.error('Error al leer los mensajes:', error.message); return null; }
    return data as Mensaje[];
  }

  async marcar(id: string, estado: EstadoMensaje): Promise<boolean> {
    const { error } = await this.supabase.from('mensajes').update({ estado }).eq('id', id);
    return !error;
  }
}
