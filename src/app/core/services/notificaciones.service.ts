import { Injectable, computed, effect, inject, signal } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { SessionService } from './session.service';

// Avisos de la persona con sesión (supabase/migrations/020_notificaciones.sql).
// Los crea el servidor (p. ej. cuando alguien responde en Interactuemos); aquí solo se leen,
// se cuentan y se marcan como leídos. Llegan al instante por Realtime y se refrescan al volver a la pestaña.

export interface Notificacion {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  enlace: string | null;
  leida: boolean;
  creado: string;
}

const LIMITE = 30;

@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private supabase = inject(SupabaseService);
  private session = inject(SessionService);
  private canal: RealtimeChannel | null = null;
  private usuarioActual: string | null = null;

  readonly lista = signal<Notificacion[]>([]);
  readonly cargando = signal(false);
  readonly sinLeer = computed(() => this.lista().filter(n => !n.leida).length);

  constructor() {
    // se conecta al iniciar sesión y se limpia al cerrarla
    effect(() => {
      const u = this.session.user()?.id ?? null;
      if (u === this.usuarioActual) return;
      this.desconectar();
      this.usuarioActual = u;
      if (u) this.conectar(u);
      else this.lista.set([]);
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.usuarioActual) this.cargar();
      });
    }
  }

  async cargar(): Promise<void> {
    if (!this.usuarioActual) return;
    this.cargando.set(true);
    const { data } = await this.supabase.from('notificaciones')
      .select('id, tipo, titulo, cuerpo, enlace, leida, creado')
      .order('creado', { ascending: false })
      .limit(LIMITE);
    this.cargando.set(false);
    if (data) this.lista.set(data as Notificacion[]);
  }

  async marcarLeidas(ids?: string[]): Promise<void> {
    const objetivo = ids ?? this.lista().filter(n => !n.leida).map(n => n.id);
    if (!objetivo.length) return;
    // se marca al instante en pantalla; la base confirma después
    this.lista.update(l => l.map(n => (objetivo.includes(n.id) ? { ...n, leida: true } : n)));
    await this.supabase.rpc('marcar_notificaciones_leidas', { p_ids: ids ?? null });
  }

  private conectar(usuario: string): void {
    this.cargar();
    this.canal = this.supabase.client
      .channel(`notificaciones-${usuario}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'notificaciones', filter: `usuario=eq.${usuario}` },
        () => this.cargar())
      .subscribe();
  }

  private desconectar(): void {
    if (this.canal) { this.supabase.client.removeChannel(this.canal); this.canal = null; }
  }
}
