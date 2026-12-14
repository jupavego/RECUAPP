/**
 * Catastro sin industrias precalculado (T38). Al cargar, el mapa quitaba del catastro (45 mil construcciones) las que
 * caen bajo una fábrica, una subestación, un tanque o un equipamiento con modelo propio, o que pisan la calzada: ~2,3 s
 * en el hilo principal en cada carga, y el resultado solo depende de los datos y de dónde quedan esas piezas.
 *
 * `scripts/precalcular_sin_industrias.py` abre el mapa con `?precalcular=sin-industrias`, que hace el cálculo completo y
 * deja aquí (`window.__sinIndustrias`) qué construcciones se quitan y la firma de todo lo que usó; el script lo guarda en
 * `catastro-ordenado-<id>.json` como clave `q`. Al cargar, el componente rehace la firma (unos ms) y, si casa, solo filtra.
 * Si no casa (se regeneró el catastro, las vías, las industrias o los equipamientos, o cambió una constante) avisa en la
 * consola con la parte que cambió y hace el cálculo completo de antes: se ve igual, tarda ~2,3 s más.
 *
 * Si se cambia la LÓGICA de `sinIndustrias` (no sus datos) hay que subir VERSION_SIN_INDUSTRIAS y volver a correr el script.
 */

/** Sube cuando cambie la regla de qué se quita (mapa3d.component.ts › sinIndustrias, cruzaVia, bajoEquipamiento…). */
export const VERSION_SIN_INDUSTRIAS = 1;

export interface SinIndustriasPrecalculado {
  v: number;
  /** cuántas construcciones tenía el catastro al precalcular */
  n: number;
  /** firma por parte (catastro, vías, fábricas, equipamientos, tanques, subestaciones, proyección y constantes) */
  firma: Record<string, string>;
  /** índices de las construcciones que se quitan, como diferencias (el primero absoluto) */
  quitar: number[];
}

/** Firma de una lista de números, redondeados al milímetro (las piezas se ubican en metros). */
export class Firma {
  private a = 0x811c9dc5;
  private b = 0x01000193;
  private cuenta = 0;

  num(v: number | null | undefined): this {
    const n = v == null || !Number.isFinite(v) ? -0x7fffffff : Math.round(v * 1000);
    const lo = n >>> 0, hi = Math.floor(n / 4294967296) >>> 0;
    this.a = Math.imul(this.a ^ lo, 0x01000193) >>> 0;
    this.a = Math.imul(this.a ^ hi, 0x01000193) >>> 0;
    this.b = Math.imul(this.b ^ (lo + 0x9e3779b9), 0x85ebca6b) >>> 0;
    this.b = (this.b ^ (this.b >>> 13)) >>> 0;
    this.cuenta++;
    return this;
  }

  lista(vs: ArrayLike<number | null | undefined> | undefined): this {
    if (!vs) return this.num(-1);
    this.num(vs.length);
    for (let i = 0; i < vs.length; i++) this.num(vs[i]);
    return this;
  }

  texto(): string { return `${this.cuenta}:${this.a.toString(36)}${this.b.toString(36)}`; }
}

/** Primera parte de la firma que no casa, o null si el precálculo sirve. */
export function precalculoSinIndustrias(p: SinIndustriasPrecalculado | undefined, n: number, firma: Record<string, string>): string | null {
  if (!p) return 'catastro sin precálculo de industrias (correr scripts/precalcular_sin_industrias.py)';
  if (p.v !== VERSION_SIN_INDUSTRIAS) return `precálculo de industrias de otra versión (${p.v})`;
  if (p.n !== n) return `el precálculo de industrias es de ${p.n} construcciones y el catastro tiene ${n}`;
  for (const k of new Set([...Object.keys(firma), ...Object.keys(p.firma ?? {})])) {
    if (firma[k] !== p.firma?.[k]) return `cambió «${k}» después del precálculo de industrias`;
  }
  return null;
}

/** De la máscara `quedan` a la lista de índices quitados, en diferencias. */
export function comprimirQuitar(quedan: boolean[]): number[] {
  const out: number[] = [];
  let ant = 0;
  quedan.forEach((q, i) => { if (!q) { out.push(i - ant); ant = i; } });
  return out;
}

/** De la lista en diferencias a la máscara `quedan` de `n` construcciones. */
export function expandirQuitar(quitar: number[], n: number): boolean[] {
  const quedan = new Array<boolean>(n).fill(true);
  let i = 0;
  for (const d of quitar) { i += d; quedan[i] = false; }
  return quedan;
}
