import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ENTIDAD_PILOTO, PlanEntidad, PlanService } from '../../plan/services/plan.service';

// Catálogo del plan de desarrollo para relacionar una conversación con él (opcional).
// En el plan de Girardota la línea y el sector se cruzan (un sector aparece en varias líneas), así que
// los cuatro campos se filtran entre sí a partir de los productos, en vez de ir uno dentro del otro.

export type CampoPlan = 'sector' | 'linea' | 'programa' | 'producto';
export const CAMPOS_PLAN: CampoPlan[] = ['sector', 'linea', 'programa', 'producto'];
export const NOMBRE_CAMPO: Record<CampoPlan, string> = {
  sector: 'Sector', linea: 'Línea estratégica', programa: 'Programa', producto: 'Producto',
};

export type SeleccionPlan = Record<CampoPlan, string>;
export const SIN_PLAN: SeleccionPlan = { sector: '', linea: '', programa: '', producto: '' };

export interface OpcionPlan { id: string; nombre: string; }

/** lo que una conversación guarda del plan (columnas plan_* de foro_hilos) */
export interface PlanDeHilo {
  plan_dane: string | null;
  plan_sector: string | null;
  plan_linea: string | null;
  plan_programa: string | null;
  plan_producto: string | null;
}

@Injectable({ providedIn: 'root' })
export class PlanCatalogoService {
  private plan = inject(PlanService);
  readonly dane = ENTIDAD_PILOTO;
  readonly datos = signal<PlanEntidad | null>(null);
  private pedido = false;

  cargar(): void {
    if (this.pedido) return;
    this.pedido = true;
    firstValueFrom(this.plan.entidad(this.dane))
      .then(d => this.datos.set(d))
      .catch(() => { this.pedido = false; });
  }

  nombre(campo: CampoPlan, id: string | null): string {
    const d = this.datos();
    if (!d || !id) return '';
    switch (campo) {
      case 'sector':   return d.sectores.find(s => s.cod === id)?.nombre ?? '';
      case 'linea':    return d.lineas.find(l => l.id === id)?.nombre ?? '';
      case 'programa': return d.programas.find(p => p.cod === id)?.nombre ?? '';
      case 'producto': { const p = d.productos.find(x => x.id === id); return p ? (p.detalle || p.producto) : ''; }
    }
  }

  /** opciones de cada campo según lo ya elegido en los otros tres */
  opciones(sel: SeleccionPlan): Record<CampoPlan, OpcionPlan[]> {
    const d = this.datos();
    const vacio = { sector: [], linea: [], programa: [], producto: [] };
    if (!d) return vacio;
    const cumple = (p: PlanEntidad['productos'][number], salvo: CampoPlan) =>
      CAMPOS_PLAN.every(c => c === salvo || !sel[c] || (c === 'producto' ? p.id : p[c]) === sel[c]);
    const ids = (c: CampoPlan) => new Set(d.productos.filter(p => cumple(p, c)).map(p => (c === 'producto' ? p.id : p[c])));

    const sectores = ids('sector'), lineas = ids('linea'), programas = ids('programa'), productos = ids('producto');
    return {
      sector:   d.sectores.filter(s => sectores.has(s.cod)).map(s => ({ id: s.cod, nombre: s.nombre })).sort(porNombre),
      linea:    d.lineas.filter(l => lineas.has(l.id)).map(l => ({ id: l.id, nombre: l.nombre })),
      programa: d.programas.filter(p => programas.has(p.cod)).map(p => ({ id: p.cod, nombre: p.nombre })).sort(porNombre),
      producto: d.productos.filter(p => productos.has(p.id)).map(p => ({ id: p.id, nombre: p.detalle || p.producto })),
    };
  }

  /**
   * Ajusta la selección tras cambiar un campo: un producto o un programa completan los campos que
   * los contienen, y lo que dejó de ser compatible se borra.
   */
  ajustar(sel: SeleccionPlan, cambiado: CampoPlan): SeleccionPlan {
    const d = this.datos();
    if (!d) return sel;
    const s = { ...sel };
    if (cambiado === 'producto' && s.producto) {
      const p = d.productos.find(x => x.id === s.producto);
      if (p) { s.sector = p.sector; s.linea = p.linea; s.programa = p.programa; }
    }
    if (cambiado === 'programa' && s.programa) {
      const p = d.programas.find(x => x.cod === s.programa);
      if (p) s.sector = p.sector;
    }
    // borra lo incompatible, empezando por los campos que no se acaban de elegir
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const op = this.opciones(s);
      const malo = CAMPOS_PLAN.filter(c => c !== cambiado).find(c => s[c] && !op[c].some(o => o.id === s[c]));
      if (!malo) break;
      s[malo] = '';
    }
    return s;
  }

  /** etiquetas para mostrar con qué parte del plan se relaciona una conversación */
  etiquetas(h: PlanDeHilo): { campo: CampoPlan; titulo: string; nombre: string }[] {
    if (h.plan_dane && h.plan_dane !== this.dane) return [];
    const ids: SeleccionPlan = {
      sector: h.plan_sector ?? '', linea: h.plan_linea ?? '', programa: h.plan_programa ?? '', producto: h.plan_producto ?? '',
    };
    return CAMPOS_PLAN.filter(c => ids[c])
      .map(c => ({ campo: c, titulo: NOMBRE_CAMPO[c], nombre: this.nombre(c, ids[c]) }))
      .filter(e => e.nombre);
  }
}

const porNombre = (a: OpcionPlan, b: OpcionPlan) => a.nombre.localeCompare(b.nombre, 'es');
