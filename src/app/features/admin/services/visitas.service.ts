import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

/** Totales de un periodo; una «visita» es un navegador en un día con al menos una página vista. */
export interface TotalesVisitas {
  visitas: number; visitantes: number; paginas: number; segundos: number | null;
  acciones: number; conMapa: number; recurrentes: number; rebote: number;
}
/** Visitas de un día en un lugar (últimos 30 días); `hace` 0 = hoy. */
export interface LugarVisitas {
  hace: number; pais: string | null; region: string | null; ciudad: string | null;
  visitas: number; paginas: number; segundos: number; acciones: number;
}
export interface DiaVisitas {
  hace: number; dia: string; visitas: number; vuelven: number; paginas: number; acciones: number; segundos: number; sitio: number;
}
export interface SegmentoVisitas {
  campo: string; valor: string; visitas: number; visitantes: number; paginas: number;
  segundos: number | null; mapa: number; rebote: number;
}
export interface PaginaVisitas {
  ruta: string; vistas: number; visitantes: number; entradas: number; salidas: number; segundos: number | null; total: number;
}
export interface AccionMapa { tipo: string; nombre: string; categoria: string | null; veces: number; visitantes: number }

export interface DetalleVisitas {
  dias: number; hoy: string; desde: string | null; visitasSitio: number;
  actual: TotalesVisitas; anterior: TotalesVisitas;
  lugares: LugarVisitas[]; porDia: DiaVisitas[];
  horario: { diasem: number; hora: number; vistas: number; visitantes: number }[];
  paginas: PaginaVisitas[]; segmentos: SegmentoVisitas[]; mapa: AccionMapa[];
}

@Injectable({ providedIn: 'root' })
export class VisitasService {
  private readonly supabase = inject(SupabaseService);

  /** Todo lo captado en el periodo (033_detalle_visitas.sql; la base solo lo entrega a un admin). */
  async detalle(dias: number): Promise<{ datos: DetalleVisitas | null; faltaMigracion: boolean }> {
    const { data, error } = await this.supabase.rpc('detalle_visitas', { p_dias: dias });
    if (!error) return { datos: data as DetalleVisitas, faltaMigracion: false };
    console.error('Error al leer el detalle de visitas:', error.message);
    return { datos: null, faltaMigracion: error.code === 'PGRST202' };   // PostgREST: la función no existe
  }
}
