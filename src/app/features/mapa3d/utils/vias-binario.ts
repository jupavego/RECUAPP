/**
 * T9 · Rasante y calzada en binario (public/data/mapa3d/rasante-<id>.bin y calzada-<id>.bin).
 *
 * Los JSON (rasante-<id>.json 5,0 MB, calzada-<id>.json 3,5 MB) son solo enteros: coordenadas × k, anchos en dm y alturas en
 * cm, casi todos como diferencias. scripts/binarizar_rasante_calzada.mjs los pasa a este formato SIN PÉRDIDA: al leerlo salen
 * exactamente los mismos enteros, así que la geometría, las huellas de los precálculos (cauces T37, industrias T38) y el
 * dibujo no cambian. Este mismo módulo codifica (el script lo compila con esbuild) y decodifica (el mapa y su hilo).
 *
 * Archivo: cabecera de 8 bytes + bloques comprimidos con gzip (Vercel y Cloudflare no comprimen application/octet-stream,
 * así que el archivo ya viene comprimido; el navegador lo abre con DecompressionStream, nativo y fuera del bucle de JS).
 *   bytes 0-3  «RBIN»
 *   byte  4    versión del formato (VERSION_BINARIO)
 *   byte  5    tipo: 'R' rasante · 'C' calzada
 *   bytes 6-7  número de bloques (u16, little endian)
 *   luego, por bloque, su largo comprimido (u32 LE) y después los bloques seguidos.
 * Un bloque descomprimido es una serie de columnas de enteros; cada columna = su número de elementos y sus valores, todo en
 * varint con zigzag (LEB128: 1 byte hasta ±63, 2 hasta ±8191…). Las columnas van separadas por clase de dato (longitudes,
 * latitudes, anchos, alturas) para que gzip encuentre las repeticiones.
 *
 * Rasante, un bloque: [k, filas] · puntos por fila · clase · lon0, lat0 · dlon y dlat como diferencia de la diferencia ·
 * w por columna (como en el JSON) · y0 como en el JSON · y1 − y0, y2 − y0, y3 − y1 en valor absoluto por punto (los bordes
 * de una misma vía casi siempre van a la par, así que esas restas son números pequeños) · m (8 por fila o nada) · l.
 * Calzada, dos bloques: 1) los cortes (los necesita el hilo principal, que no abre el resto) y 2) los polígonos de los tres
 * grupos: polígonos por grupo, anillos por polígono, puntos por anillo, lon0/lat0 y dlon, dlat como en el JSON. El bloque 2
 * solo lo abre el hilo de la calzada, que recibe el archivo entero por transferencia (sin copia).
 */
import type { CalzadaUnion } from './calzada';
import type { DatosRasante } from './rasante';

export const VERSION_BINARIO = 1;
const MAGIA = [0x52, 0x42, 0x49, 0x4e];   // «RBIN»
const GRUPOS = ['principal', 'local', 'acera'] as const;

// ─── varint con zigzag ────────────────────────────────────────────────────────────────────────────────────────────────

class Escritor {
  private buf = new Uint8Array(1 << 16);
  private n = 0;
  private byte(b: number): void {
    if (this.n === this.buf.length) { const b2 = new Uint8Array(this.buf.length * 2); b2.set(this.buf); this.buf = b2; }
    this.buf[this.n++] = b;
  }
  entero(x: number): void {
    if (!Number.isInteger(x) || Math.abs(x) >= 2 ** 30) throw new Error(`vias-binario: ${x} no es un entero de menos de 2^30`);
    let z = ((x << 1) ^ (x >> 31)) >>> 0;
    while (z >= 0x80) { this.byte((z & 0x7f) | 0x80); z >>>= 7; }
    this.byte(z);
  }
  columna(valores: ArrayLike<number>): void {
    this.entero(valores.length);
    for (let i = 0; i < valores.length; i++) this.entero(valores[i]);
  }
  bytes(): Uint8Array { return this.buf.slice(0, this.n); }
}

class Lector {
  private i = 0;
  constructor(private readonly b: Uint8Array) {}
  entero(): number {
    const b = this.b;
    let z = 0, s = 0, c: number;
    do {
      if (this.i >= b.length) throw new Error('vias-binario: bloque truncado');
      c = b[this.i++]; z |= (c & 0x7f) << s; s += 7;
    } while (c & 0x80);
    return (z >>> 1) ^ -(z & 1);
  }
  columna(): Int32Array {
    const n = this.entero(), out = new Int32Array(n);
    for (let k = 0; k < n; k++) out[k] = this.entero();
    return out;
  }
  fin(): void { if (this.i !== this.b.length) throw new Error('vias-binario: sobran bytes en el bloque'); }
}

// ─── contenedor ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Arma el archivo con los bloques ya comprimidos (gzip). */
export function armarArchivo(tipo: 'R' | 'C', bloques: Uint8Array[]): Uint8Array {
  const total = 8 + 4 * bloques.length + bloques.reduce((t, b) => t + b.length, 0);
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  out.set(MAGIA, 0);
  out[4] = VERSION_BINARIO; out[5] = tipo.charCodeAt(0);
  dv.setUint16(6, bloques.length, true);
  let p = 8;
  for (const b of bloques) { dv.setUint32(p, b.length, true); p += 4; }
  for (const b of bloques) { out.set(b, p); p += b.length; }
  return out;
}

/** Los bloques (aún comprimidos) de un archivo, como vistas sin copia; error claro si no es del tipo o la versión. */
export function bloquesDe(archivo: ArrayBuffer, tipo: 'R' | 'C'): Uint8Array[] {
  const u = new Uint8Array(archivo), dv = new DataView(archivo);
  if (u.length < 8 || MAGIA.some((m, i) => u[i] !== m)) throw new Error('vias-binario: no es un archivo RBIN');
  if (u[4] !== VERSION_BINARIO) throw new Error(`vias-binario: versión ${u[4]} del formato; este mapa lee la ${VERSION_BINARIO}`);
  if (u[5] !== tipo.charCodeAt(0)) throw new Error(`vias-binario: se esperaba el tipo ${tipo} y llegó ${String.fromCharCode(u[5])}`);
  const n = dv.getUint16(6, true), out: Uint8Array[] = [];
  let p = 8 + 4 * n;
  for (let k = 0; k < n; k++) {
    const largo = dv.getUint32(8 + 4 * k, true);
    if (p + largo > u.length) throw new Error('vias-binario: archivo truncado');
    out.push(u.subarray(p, p + largo)); p += largo;
  }
  return out;
}

/** ¿Puede este navegador abrir los binarios? (DecompressionStream: Chrome 80, Safari 16.4, Firefox 113). */
export const puedeLeerBinario = (): boolean => typeof DecompressionStream !== 'undefined';

/** Descomprime un bloque gzip con el descompresor nativo del navegador. */
export async function descomprimir(bloque: Uint8Array): Promise<Uint8Array> {
  const flujo = new Blob([bloque as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

// ─── rasante ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Bloque (sin comprimir) de la rasante. */
export function codificarRasante(d: DatosRasante): Uint8Array {
  const e = new Escritor(), filas = d.v.length;
  if (d.w.length !== filas || d.y.length !== filas) throw new Error('rasante: v, w e y con distinto número de filas');
  const n = d.v.map(v => (v.length - 1) / 2);
  d.v.forEach((v, f) => {
    if (!Number.isInteger(n[f]) || d.w[f].length !== 4 * n[f] || d.y[f].length !== 4 * n[f]) throw new Error(`rasante: fila ${f} mal formada`);
  });
  e.columna([d.k, filas]);
  e.columna(n);
  e.columna(d.v.map(v => v[0]));
  e.columna(d.v.flatMap(v => [v[1], v[2]]));
  // dlon, dlat: diferencia con la diferencia anterior de la misma fila (la vía densificada avanza a paso casi constante)
  for (const j of [0, 1]) {
    const col: number[] = [];
    for (const v of d.v) { let prev = 0; for (let i = 3 + j; i < v.length; i += 2) { col.push(v[i] - prev); prev = v[i]; } }
    e.columna(col);
  }
  for (let j = 0; j < 4; j++) { const col: number[] = []; for (const w of d.w) for (let i = j; i < w.length; i += 4) col.push(w[i]); e.columna(col); }
  const y0: number[] = [], d10: number[] = [], d20: number[] = [], d31: number[] = [];
  for (const y of d.y) {
    let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
    for (let i = 0; i < y.length; i += 4) {
      a0 += y[i]; a1 += y[i + 1]; a2 += y[i + 2]; a3 += y[i + 3];
      y0.push(y[i]); d10.push(a1 - a0); d20.push(a2 - a0); d31.push(a3 - a1);
    }
  }
  e.columna(y0); e.columna(d10); e.columna(d20); e.columna(d31);
  if (d.m && (d.m.length !== filas || d.m.some(m => m.length !== 8))) throw new Error('rasante: m no trae 8 valores por fila');
  e.columna(d.m ? d.m.flat() : []);
  if (d.l && d.l.length !== filas) throw new Error('rasante: l no trae un valor por fila');
  e.columna(d.l ?? []);
  return e.bytes();
}

/**
 * La rasante tal como la daría el JSON (mismos enteros, mismas filas), con cada fila como vista de un Int32Array: casi no
 * ocupa memoria aparte y `Rasante` la lee igual.
 */
export function decodificarRasante(bloque: Uint8Array): DatosRasante {
  const r = new Lector(bloque);
  const [k, filas] = r.columna(), n = r.columna(), clase = r.columna(), ini = r.columna(), dlon = r.columna(), dlat = r.columna();
  const w = [r.columna(), r.columna(), r.columna(), r.columna()];
  const y0 = r.columna(), d10 = r.columna(), d20 = r.columna(), d31 = r.columna(), m = r.columna(), l = r.columna();
  r.fin();
  if (n.length !== filas) throw new Error('rasante: cabecera y filas no casan');
  let puntos = 0;
  for (let f = 0; f < filas; f++) puntos += n[f];
  const V = new Int32Array(filas * 3 + 2 * (puntos - filas)), W = new Int32Array(4 * puntos), Y = new Int32Array(4 * puntos);
  const v: Int32Array[] = [], ww: Int32Array[] = [], yy: Int32Array[] = [], mm: Int32Array[] = [];
  let pv = 0, pd = 0, pp = 0;
  for (let f = 0; f < filas; f++) {
    const np = n[f], fv = V.subarray(pv, pv + 1 + 2 * np);
    fv[0] = clase[f]; fv[1] = ini[2 * f]; fv[2] = ini[2 * f + 1];
    let px = 0, pz = 0;
    for (let i = 0; i < np - 1; i++) {
      px += dlon[pd + i]; pz += dlat[pd + i];
      fv[3 + 2 * i] = px; fv[4 + 2 * i] = pz;
    }
    pd += np - 1; pv += fv.length; v.push(fv);
    const fw = W.subarray(4 * pp, 4 * (pp + np)), fy = Y.subarray(4 * pp, 4 * (pp + np));
    let a0 = 0, b1 = 0, b2 = 0, b3 = 0;
    for (let i = 0; i < np; i++) {
      const q = pp + i;
      for (let j = 0; j < 4; j++) fw[4 * i + j] = w[j][q];
      // de vuelta a diferencias por columna, como en el JSON
      const a = a0 + y0[q], c1 = a + d10[q], c2 = a + d20[q], c3 = c1 + d31[q];
      fy[4 * i] = y0[q]; fy[4 * i + 1] = c1 - b1; fy[4 * i + 2] = c2 - b2; fy[4 * i + 3] = c3 - b3;
      a0 = a; b1 = c1; b2 = c2; b3 = c3;
    }
    pp += np; ww.push(fw); yy.push(fy);
    if (m.length) mm.push(m.subarray(8 * f, 8 * f + 8));
  }
  // las filas son Int32Array: se leen como number[] (índice y largo), que es todo lo que hace Rasante
  const d = { k, v, w: ww, y: yy } as unknown as DatosRasante;
  if (m.length) d.m = mm as unknown as number[][];
  if (l.length) d.l = l as unknown as number[];
  return d;
}

// ─── calzada ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Bloques (sin comprimir) de la calzada: [cortes, polígonos]. */
export function codificarCalzada(u: CalzadaUnion): [Uint8Array, Uint8Array] {
  const c = new Escritor();
  c.columna(u.cortes.map(x => x ? 1 : 0));
  c.columna(u.cortes.flatMap(x => x ? [x[0], x[1]] : []));
  const e = new Escritor();
  e.columna([u.k]);
  for (const g of GRUPOS) {
    const pols = u[g], anillos = pols.flat();
    if (anillos.some(a => a.length < 2 || a.length % 2)) throw new Error(`calzada: anillo mal formado en ${g}`);
    e.columna(pols.map(p => p.length));
    e.columna(anillos.map(a => a.length / 2));
    e.columna(anillos.flatMap(a => [a[0], a[1]]));
    for (const j of [0, 1]) { const col: number[] = []; for (const a of anillos) for (let i = 2 + j; i < a.length; i += 2) col.push(a[i]); e.columna(col); }
  }
  return [c.bytes(), e.bytes()];
}

/** Los cortes por fila de la rasante (null: la vía no entra en la unión). */
export function decodificarCortes(bloque: Uint8Array): ([number, number] | null)[] {
  const r = new Lector(bloque), tiene = r.columna(), val = r.columna();
  r.fin();
  let p = 0;
  return Array.from(tiene, t => t ? [val[p++], val[p++]] as [number, number] : null);
}

/** Polígonos de la calzada, cada anillo como vista de un Int32Array (mismos enteros que el JSON). */
export function decodificarPoligonos(bloque: Uint8Array, cortes: ([number, number] | null)[]): CalzadaUnion {
  const r = new Lector(bloque), [k] = r.columna();
  const u = { k, cortes } as CalzadaUnion;
  for (const g of GRUPOS) {
    const porPol = r.columna(), puntos = r.columna(), ini = r.columna(), dlon = r.columna(), dlat = r.columna();
    let total = 0;
    for (let a = 0; a < puntos.length; a++) total += puntos[a];
    const T = new Int32Array(2 * total), anillos: Int32Array[] = [];
    let p = 0, pd = 0;
    for (let a = 0; a < puntos.length; a++) {
      const np = puntos[a], f = T.subarray(p, p + 2 * np);
      f[0] = ini[2 * a]; f[1] = ini[2 * a + 1];
      for (let i = 1; i < np; i++) { f[2 * i] = dlon[pd]; f[2 * i + 1] = dlat[pd]; pd++; }
      p += 2 * np; anillos.push(f);
    }
    const pols: Int32Array[][] = [];
    let q = 0;
    for (const na of porPol) { pols.push(anillos.slice(q, q + na)); q += na; }
    (u as unknown as Record<string, Int32Array[][]>)[g] = pols;
  }
  r.fin();
  return u;
}

// ─── lectura de un archivo entero (el hilo de la calzada, o el principal si no hay hilo) ─────────────────────────────

export async function leerRasanteBin(archivo: ArrayBuffer): Promise<DatosRasante> {
  return decodificarRasante(await descomprimir(bloquesDe(archivo, 'R')[0]));
}

export async function leerCalzada(archivo: ArrayBuffer, cortes?: ([number, number] | null)[]): Promise<CalzadaUnion> {
  const [c, p] = bloquesDe(archivo, 'C');
  return decodificarPoligonos(await descomprimir(p), cortes ?? decodificarCortes(await descomprimir(c)));
}
