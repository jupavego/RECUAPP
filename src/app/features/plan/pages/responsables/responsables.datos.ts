import { AvanceDependencia, AvanceIndicador, Confianza, Dependencia, PlanEntidad, ProductoPlan, Seguimiento } from '../../services/plan.service';

// Datos de los responsables que comparten la ficha, el plan en claro y el pueblo 3D. Viven aparte del componente
// de la ficha para que importarlos no arrastre su plantilla ni sus estilos al trozo de cada vista.

/** Un producto del plan visto desde un responsable, con su avance en el informe de seguimiento. */
export interface FilaProducto {
  x: ProductoPlan;
  /** dependencia concreta (puede ser una subsecretaría de la que se está viendo) */
  dep: Dependencia;
  conf: Confianza;
  pct: number | null;
  programada: number | null;
  avance: number | null;
  /** todo lo que el informe dice del indicador (años, narrativa, proyecto); null si no aparece */
  s: AvanceIndicador | null;
}

/** Resumen de un responsable de primer nivel, con lo de sus subsecretarías. */
export interface Resumen {
  dep: Dependencia;
  /** la dependencia y sus subsecretarías */
  grupo: Dependencia[];
  filas: FilaProducto[];
  alta: number;
  sugerida: number;
  conSeguimiento: number;
  /** promedio del % de avance (cada indicador topado en 100); null si ningún producto tiene informe */
  avance: number | null;
  cumplidos: number;
  atrasados: number;
  equipo: number;
  /** cuadros oficiales del informe para esta dependencia, por año (plan de acción y avance al cuatrienio) */
  oficial: Record<string, AvanceDependencia> | null;
}

/** Número estable a partir del id de una dependencia (para repartir colores sin tabla). */
function hashId(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Matiz (70–160: del lima al verde azulado) estable por dependencia, compartido con el pueblo 3D. */
export function matizDe(id: string): number {
  return 70 + (hashId(id) % 90);
}

/**
 * Atmósfera de color de cada dependencia: tres matices (0–360) que tiñen las curvas de nivel y el velo de su portada.
 * Salen del icono y del oficio de cada una (el bus azul y ámbar de Tránsito, el escudo azul y dorado de Gobierno…).
 */
const ATMOSFERAS: Record<string, [number, number, number]> = {
  agri: [92, 42, 150],   // verde cultivo, ocre, hoja
  amb: [152, 186, 96],   // esmeralda, agua, brote
  gob: [224, 44, 258],   // azul escudo, dorado, índigo
  hac: [40, 152, 18],    // oro, verde billete, cobre
  inf: [20, 204, 38],    // terracota, acero, arena
  pla: [190, 84, 232],   // cian, lima, azul plano
  sal: [352, 176, 18],   // rosa, verde quirófano, coral
  adm: [212, 174, 250],  // pizarra, aguamarina, lavanda
  tra: [216, 40, 190],   // azul bus, ámbar semáforo, cian
  edu: [228, 272, 44],   // azul birrete, violeta, dorado
  com: [12, 328, 42],    // coral, ciruela, miel
  jur: [345, 32, 220],   // vino, arena, tinta
  cid: [262, 300, 200],  // violeta, magenta, azul
  cia: [170, 208, 140],  // turquesa, azul, verde
  des: [44, 140, 205],   // dorado, verde, cielo
};

export function atmosferaDe(id: string): [number, number, number] {
  if (ATMOSFERAS[id]) return ATMOSFERAS[id];
  const a = hashId(id) % 360;
  return [a, (a + 140) % 360, (a + 50) % 360];
}

/** Resumen de una dependencia cualquiera: ella y sus subdependencias directas (una subsecretaría, solo ella). */
export function construirResumen(p: PlanEntidad, seguimiento: Seguimiento | null, dep: Dependencia): Resumen {
  const seg = seguimiento?.indicadores ?? {};
  const deps = new Map(p.dependencias.map(d => [d.id, d]));
  const grupo = [dep, ...p.dependencias.filter(d => d.padre === dep.id)];
  const filas: FilaProducto[] = [];
  for (const x of p.productos) {
    for (const r of x.resp) {
      const d = deps.get(r.dep);
      if (!d || !grupo.includes(d)) continue;
      const s = seg[x.id];
      filas.push({ x, dep: d, conf: r.conf, pct: s?.pct ?? null, programada: s?.programada ?? null, avance: s?.avance ?? null, s: s ?? null });
    }
  }
  // un producto con dos subsecretarías del mismo grupo cuenta una vez
  const unicos = [...new Map(filas.map(f => [f.x.id, f])).values()];
  const con = unicos.filter(f => f.pct !== null);
  return {
    dep, grupo, filas,
    alta: unicos.filter(f => f.conf === 'alta').length,
    sugerida: unicos.filter(f => f.conf !== 'alta').length,
    conSeguimiento: con.length,
    avance: con.length ? con.reduce((a, f) => a + Math.min(100, f.pct!), 0) / con.length : null,
    cumplidos: con.filter(f => f.pct! >= 100).length,
    atrasados: con.filter(f => f.pct! < 50).length,
    equipo: grupo.reduce((a, d) => a + (d.equipo?.length ?? 0), 0),
    oficial: seguimiento?.dependencias[dep.id] ?? null,
  };
}

/** Un resumen por dependencia de primer nivel (las externas, como el INDER, no suman a su secretaría). */
export function construirResumenes(p: PlanEntidad, seguimiento: Seguimiento | null): Resumen[] {
  return p.dependencias.filter(d => !d.padre && !d.vinculo).map(dep => construirResumen(p, seguimiento, dep));
}
