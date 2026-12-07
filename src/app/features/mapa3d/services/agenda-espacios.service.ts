import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

// Agenda de los espacios públicos para el mapa 3D (supabase/migrations/026_agenda_por_espacio.sql).
// Una sola llamada sin sesión; el resultado se guarda unos minutos para no repetirla al volver al mapa.

/** Una actividad próxima de un espacio, tal como la devuelve `agenda_por_espacio`. */
export interface ActividadProxima {
  id: string;
  titulo: string;
  tipo: string;
  inicio: string;
  fin: string | null;
  organiza: 'secretaria' | 'ciudadania';
  dependencia: string;
  cupos: number | null;
  inscritos: number;
}

/** Un espacio con actividad agendada: su ubicación, cuántas tiene en total y las más próximas. */
export interface AgendaEspacio {
  espacio: string;
  nombre: string;
  tipoEspacio: string;
  lat: number;
  lng: number;
  total: number;
  proximas: ActividadProxima[];
}

interface FilaAgenda extends ActividadProxima {
  espacio: string; nombre: string; tipo_espacio: string; lat: number; lng: number; total: number;
}

const VIGENCIA_MS = 5 * 60_000;

@Injectable({ providedIn: 'root' })
export class AgendaEspaciosService {
  private readonly supabase = inject(SupabaseService);
  private cache: { en: number; datos: AgendaEspacio[] } | null = null;
  private pendiente: Promise<AgendaEspacio[]> | null = null;

  /** Espacios con actividad próxima. Si la base no responde (o la migración 026 aún no se corrió) devuelve [] sin molestar al mapa. */
  agenda(forzar = false): Promise<AgendaEspacio[]> {
    if (!forzar && this.cache && Date.now() - this.cache.en < VIGENCIA_MS) return Promise.resolve(this.cache.datos);
    return this.pendiente ??= this.pedir().finally(() => { this.pendiente = null; });
  }

  private async pedir(): Promise<AgendaEspacio[]> {
    try {
      const { data, error } = await this.supabase.client.rpc('agenda_por_espacio', { p_max: 3 });
      if (error || !Array.isArray(data)) return this.cache?.datos ?? [];
      const porEspacio = new Map<string, AgendaEspacio>();
      for (const f of data as FilaAgenda[]) {
        let e = porEspacio.get(f.espacio);
        if (!e) {
          e = { espacio: f.espacio, nombre: f.nombre, tipoEspacio: f.tipo_espacio, lat: f.lat, lng: f.lng, total: f.total, proximas: [] };
          porEspacio.set(f.espacio, e);
        }
        e.proximas.push({
          id: f.id, titulo: f.titulo, tipo: f.tipo, inicio: f.inicio, fin: f.fin, organiza: f.organiza,
          dependencia: f.dependencia, cupos: f.cupos, inscritos: f.inscritos,
        });
      }
      const datos = [...porEspacio.values()];
      this.cache = { en: Date.now(), datos };
      return datos;
    } catch {
      return this.cache?.datos ?? [];
    }
  }
}
