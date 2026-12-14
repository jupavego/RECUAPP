/**
 * Cauces precalculados (T37). Armar el agua, la orilla y los halos de los ríos costaba ~2,5 s en el hilo principal, casi
 * todo en consultas a la rasante: `apartarDeVias` (los bordes del agua se detienen en el borde de las vías a nivel y el
 * agua baja bajo la calzada donde la toca) y `drapearCinta` (cada vértice baja bajo una vía o puente a menos de 6 m).
 *
 * Lo que sale de esas consultas es solo planta: cuánto se corre cada borde hacia el eje y qué segmento de vía (tramo y
 * punto) fija el techo de cada vértice o de cada muestra del corte. No depende de ninguna altura, así que se calcula una
 * vez en `scripts/precalcular_cauces.mjs` y va dentro de `cauces-<id>.json` (clave `p`). Al cargar, cada punto se proyecta
 * sobre su segmento con las mismas cuentas de `Rasante.consultar` y `alturaCalzada`, y las alturas salen de la rasante y el
 * relieve tal como quedan (nivelarPlazas baja algunas vías y el terreno junto a las plazas): el resultado es el de antes.
 *
 * El componente compara las huellas (filas de la cinta, suma de su planta y forma de la rasante): si algo no casa (se
 * regeneraron los cauces o las vías sin volver a precalcular), avisa en la consola y hace el cálculo completo de antes.
 *
 * Este módulo no usa THREE ni el componente: lo importa también el script (Node, vía esbuild).
 */
import type { Rasante } from './rasante';

export const VERSION_PRECALCULO = 1;

/**
 * Listas empacadas. Los tramos y puntos de vía van como diferencia con el anterior de la misma lista (casi siempre 0).
 * - `am`, `bm`: [Δ(fila·2 + lado), fracción, ...]: bordes del agua y de la orilla que se corren hacia el eje.
 * - `at`: [Δfila, n, (Δtramo, Δpunto, muestra) × n, ...]: vías que tocan el corte de la fila (muestra = s·2) o el tramo
 *   hacia la fila siguiente (muestra = s·2 + 1), a menos de 0,3 m de su calzada; fijan cuánto baja el agua.
 * - `da`, `db`, `dh`: [Δvértice, n, (Δtramo, Δpunto) × n, ...]: vías a menos de 6 m de cada vértice del agua (fila·K +
 *   columna), de la orilla (fila·2 + lado; solo sus dos columnas de borde) y del halo (fila·K + columna).
 */
export interface CaucesPrecalculados {
  v: number;
  /** huellas: filas de la cinta de agua, suma de su planta (x + z) y forma de la rasante */
  filas: number; suma: number; rasante: number;
  am: number[]; at: number[]; bm: number[];
  da: number[]; db: number[]; dh: number[];
}

/** Lo que el script necesita para rehacer la cinta de dos columnas del agua igual que agregarCinta. */
export interface Proyeccion { lon0: number; lat0: number; mLon: number; mLat: number; bbox: number[] }

/** Forma de la rasante en planta: si cambia, el precálculo no sirve. */
export function huellaRasante(ras: Rasante): number {
  let h = ras.tramos.length;
  for (const t of ras.tramos) h += t.x.length * 1e-3 + t.x[0] * 1e-4 + t.z[t.z.length - 1] * 1e-4 + (t.wa[0] + t.wb[0]) * 1e-2 + t.puente + t.capa * 2 + t.levante;
  return Math.round(h * 1000) / 1000;
}

/** Suma de la planta (x + z) de la cinta de dos columnas. */
export function sumaPlanta(pos: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < pos.length; i += 3) s += pos[i] + pos[i + 2];
  return Math.round(s * 1000) / 1000;
}

export function precalculoValido(p: CaucesPrecalculados | undefined, pos: number[], ras: Rasante): string | null {
  if (!p) return 'cauces sin precálculo (correr scripts/precalcular_cauces.mjs)';
  if (p.v !== VERSION_PRECALCULO) return `precálculo de cauces de otra versión (${p.v})`;
  if (p.filas !== pos.length / 6) return `el precálculo de cauces tiene ${p.filas} filas y la cinta ${pos.length / 6}`;
  const s = sumaPlanta(pos);
  if (Math.abs(p.suma - s) > 0.01 + Math.abs(s) * 1e-9) return 'la planta de los cauces no coincide con el precálculo';
  if (Math.abs(p.rasante - huellaRasante(ras)) > 0.002) return 'la rasante cambió después del precálculo de cauces';
  return null;
}

// ─── cálculo (script) ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Pasa [x0, y0, dx, dy, ...] (desde la posición `desde`) a pares [lon, lat] (como desdeDeltas del componente). */
function desdeDeltas(a: number[], k: number, desde: number): [number, number][] {
  const out: [number, number][] = [];
  let x = a[desde], y = a[desde + 1];
  out.push([x / k, y / k]);
  for (let i = desde + 2; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; out.push([x / k, y / k]); }
  return out;
}

/**
 * La cinta de dos columnas del agua (pares izquierda/derecha, y = 0), en el mismo orden que construirCauces: los cauces de
 * OSM y luego los del IGAC, densificados cada `paso` m, con el ancho visual y el inglete de agregarCinta.
 */
export function cintaAgua(d: { k: number; c: number[][]; i?: number[][] }, p: Proyeccion, anchoVisual: (anchoReal: number) => number, paso: number): number[] {
  const aX = (lon: number) => (lon - p.lon0) * p.mLon, aZ = (lat: number) => -(lat - p.lat0) * p.mLat;
  const [bo, bs, be, bn] = p.bbox;
  const pos: number[] = [];
  for (const c of [...d.c, ...(d.i ?? [])]) {
    const l = desdeDeltas(c, d.k, 2), linea: [number, number][] = [];
    for (let i = 0; i < l.length; i++) {
      if (i) {
        const [a0, a1] = l[i - 1], [b0, b1] = l[i];
        const n = Math.ceil(Math.hypot((b0 - a0) * p.mLon, (b1 - a1) * p.mLat) / paso);
        for (let s = 1; s < n; s++) linea.push([a0 + (b0 - a0) * s / n, a1 + (b1 - a1) * s / n]);
      }
      linea.push(l[i]);
    }
    // agregarCinta: recorte al terreno, densificado cada 30 m (no agrega puntos a una línea ya densa) e inglete en las curvas
    const crudo = linea.filter(q => q[0] >= bo && q[0] <= be && q[1] >= bs && q[1] <= bn);
    if (crudo.length < 2) continue;
    const pts: [number, number][] = [crudo[0]];
    for (let i = 1; i < crudo.length; i++) {
      const a = crudo[i - 1], b = crudo[i];
      const pasos = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * p.mLon, (b[1] - a[1]) * p.mLat) / 30));
      for (let t = 1; t <= pasos; t++) pts.push([a[0] + (b[0] - a[0]) * t / pasos, a[1] + (b[1] - a[1]) * t / pasos]);
    }
    const mitad = anchoVisual(c[0]) / 2;
    const xs = pts.map(q => aX(q[0])), zs = pts.map(q => aZ(q[1]));
    pts.forEach((_, i) => {
      const a = Math.max(0, i - 1), b = Math.min(pts.length - 1, i + 1);
      let dx = xs[b] - xs[a], dz = zs[b] - zs[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      let ancho1 = mitad;
      if (i > 0 && i < pts.length - 1) {
        const ex = xs[i] - xs[i - 1], ez = zs[i] - zs[i - 1], el = Math.hypot(ex, ez) || 1;
        ancho1 = mitad / Math.max(0.6, (dx * ex + dz * ez) / el);
      }
      pos.push(xs[i] - dz * ancho1, 0, zs[i] + dx * ancho1, xs[i] + dz * ancho1, 0, zs[i] - dx * ancho1);
    });
  }
  return pos;
}

export function ensanchar(pos: number[], f: number): number[] {
  const out = pos.slice();
  for (let i = 0; i + 5 < out.length; i += 6) {
    const cx = (out[i] + out[i + 3]) / 2, cz = (out[i + 2] + out[i + 5]) / 2;
    for (const o of [0, 3]) {
      out[i + o] = cx + (out[i + o] - cx) * f;
      out[i + o + 2] = cz + (out[i + o + 2] - cz) * f;
    }
  }
  return out;
}

/** Empaca listas de vías por índice (fila o vértice): [Δíndice, n, (Δtramo, Δpunto, ...extra) × n, ...]. */
class Empaque {
  readonly datos: number[] = [];
  private indice = 0;
  private tramo = 0;
  private punto = 0;
  agregar(indice: number, hits: number[][]): void {
    if (!hits.length) return;
    this.datos.push(indice - this.indice, hits.length);
    this.indice = indice;
    for (const [tramo, punto, ...extra] of hits) {
      this.datos.push(tramo - this.tramo, punto - this.punto, ...extra);
      this.tramo = tramo;
      this.punto = punto;
    }
  }
}

function agregarHit(lista: number[][], h: number[] | null): void {
  if (h && !lista.some(o => o.every((v, k) => v === h[k]))) lista.push(h);
}

/**
 * Parte en planta de apartarDeVias (mismo código): corre los bordes y devuelve la cinta resultante, los movimientos
 * y, si `techos`, las vías que tocan cada fila (las que fijan su tope).
 */
function apartar(ras: Rasante, pos: number[], techos: boolean): { pos: number[]; mov: number[]; tope: number[] } {
  const out = pos.slice(), mov: number[] = [];
  let ultimo = 0;
  const sobreVia = (x: number, z: number) => {
    const c = ras.consultar(x, z);
    if (!c || c.d > 0.5) return false;
    const t = ras.tramos[c.tramo];
    return t.puente === 0 && t.capa === 0 && t.levante < 0.3;
  };
  for (let i = 0; i + 5 < out.length; i += 6) {
    const cx = (out[i] + out[i + 3]) / 2, cz = (out[i + 2] + out[i + 5]) / 2;
    const ejeEnVia = sobreVia(cx, cz);
    for (const o of [0, 3]) {
      const ex = out[i + o], ez = out[i + o + 2];
      const n = ejeEnVia ? 0 : Math.max(2, Math.ceil(Math.hypot(ex - cx, ez - cz) / 3));
      let s = 1;
      while (s <= n && !sobreVia(cx + (ex - cx) * s / n, cz + (ez - cz) * s / n)) s++;
      if (s <= n) {
        let a = (s - 1) / n, b = s / n;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          if (sobreVia(cx + (ex - cx) * m, cz + (ez - cz) * m)) b = m; else a = m;
        }
        out[i + o] = cx + (ex - cx) * a;
        out[i + o + 2] = cz + (ez - cz) * a;
        const k = (i / 6) * 2 + o / 3;
        mov.push(k - ultimo, a);
        ultimo = k;
      }
    }
  }
  const tope = new Empaque();
  if (!techos) return { pos: out, mov, tope: tope.datos };
  // las mismas muestras que el techo de apartarDeVias; cada una que cae a menos de 0,3 m de una calzada (capa 0 o 1)
  const techo = (lista: number[][], linea: number, ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
    for (let s = 0; s <= n; s++) {
      const x = ax + (bx - ax) * s / n, z = az + (bz - az) * s / n;
      for (const capa of [0, 1]) {
        const c = ras.consultar(x, z, capa);
        if (c && c.d < 0.3) agregarHit(lista, [c.tramo, c.i, s * 2 + linea]);
      }
    }
  };
  for (let p = 0; p < out.length / 6; p++) {
    const i = p * 6, lista: number[][] = [];
    techo(lista, 0, out[i], out[i + 2], out[i + 3], out[i + 5]);
    const j = i + 6;
    if (j + 5 < out.length) {
      const ci = [(out[i] + out[i + 3]) / 2, (out[i + 2] + out[i + 5]) / 2], cj = [(out[j] + out[j + 3]) / 2, (out[j + 2] + out[j + 5]) / 2];
      if (Math.hypot(ci[0] - cj[0], ci[1] - cj[1]) <= 15)
        techo(lista, 1, (out[i] + out[j]) / 2, (out[i + 2] + out[j + 2]) / 2, (out[i + 3] + out[j + 3]) / 2, (out[i + 5] + out[j + 5]) / 2);
    }
    tope.agregar(p, lista);
  }
  return { pos: out, mov, tope: tope.datos };
}

/** Parte en planta de drapearCinta: qué vías a menos de 6 m tocan cada vértice (columnas `cols` de K por corte). */
function drapear(ras: Rasante, pos: number[], K: number, cols: number[]): number[] {
  const e = new Empaque(), filas = pos.length / 6;
  for (let r = 0; r < filas; r++) {
    const i = r * 6;
    cols.forEach((c, n) => {
      const t = c / (K - 1);
      const x = pos[i] + (pos[i + 3] - pos[i]) * t, z = pos[i + 2] + (pos[i + 5] - pos[i + 2]) * t;
      const hits: number[][] = [];
      for (const capa of [0, 1]) {
        const q = ras.consultar(x, z, capa);
        if (q && q.d < 6) agregarHit(hits, [q.tramo, q.i]);
      }
      e.agregar(r * cols.length + n, hits);
    });
  }
  return e.datos;
}

/** Todo el precálculo, a partir de la cinta de dos columnas del agua (cintaAgua). */
export function precalcular(ras: Rasante, agua: number[], K: number): CaucesPrecalculados {
  const a = apartar(ras, agua, true);
  const b = apartar(ras, ensanchar(a.pos, 1.35), false);
  const todas = Array.from({ length: K }, (_, c) => c);
  return {
    v: VERSION_PRECALCULO, filas: agua.length / 6, suma: sumaPlanta(agua), rasante: huellaRasante(ras),
    am: a.mov, at: a.tope, bm: b.mov,
    da: drapear(ras, a.pos, K, todas), db: drapear(ras, b.pos, K, [0, K - 1]), dh: drapear(ras, ensanchar(a.pos, 2.4), K, todas),
  };
}

// ─── uso (componente) ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Corre los bordes guardados en `mov` (los demás quedan igual). */
export function aplicarMovimientos(pos: number[], mov: number[]): number[] {
  const out = pos.slice();
  let k = 0, fila = -1, cx = 0, cz = 0;
  for (let q = 0; q < mov.length; q += 2) {
    k += mov[q];
    const f = k >> 1, i = f * 6, o = (k & 1) * 3, a = mov[q + 1];
    if (f !== fila) { fila = f; cx = (pos[i] + pos[i + 3]) / 2; cz = (pos[i + 2] + pos[i + 5]) / 2; }
    out[i + o] = cx + (pos[i + o] - cx) * a;
    out[i + o + 2] = cz + (pos[i + o + 2] - cz) * a;
  }
  return out;
}

/**
 * Altura de la calzada del segmento (tramo, i) en (x, z): las cuentas de Rasante.consultar para ese segmento seguidas de
 * Rasante.alturaCalzada, sin buscar en la grilla.
 */
export function alturaSegmento(ras: Rasante, tramo: number, i: number, x: number, z: number): number {
  const tr = ras.tramos[tramo];
  const ax = tr.x[i], az = tr.z[i], sx = tr.x[i + 1] - ax, sz = tr.z[i + 1] - az, ll = sx * sx + sz * sz;
  const t = ll > 0 ? Math.min(1, Math.max(0, ((x - ax) * sx + (z - az) * sz) / ll)) : 0;
  const qx = ax + sx * t, qz = az + sz * t, l = Math.sqrt(ll) || 1, tx = sx / l, tz = sz / l;
  const sd = (x - qx) * -tz + (z - qz) * tx;
  const wa = tr.wa[i] + (tr.wa[i + 1] - tr.wa[i]) * t, wb = tr.wb[i] + (tr.wb[i + 1] - tr.wb[i]) * t;
  const ya = tr.ya[i] + (tr.ya[i + 1] - tr.ya[i]) * t, yb = tr.yb[i] + (tr.yb[i + 1] - tr.yb[i]) * t;
  const s = Math.max(-wb, Math.min(wa, sd));
  return yb + (ya - yb) * (s + wb) / Math.max(wa + wb, 1e-6);
}

/**
 * Tope de cada fila del agua ya apartada (como en apartarDeVias): la calzada más baja que toca su corte o el tramo hacia la
 * fila siguiente (que cuenta para las dos). Infinity donde no toca ninguna.
 */
export function topesAgua(ras: Rasante, pos: number[], at: number[]): Float64Array {
  const tope = new Float64Array(pos.length / 6).fill(Infinity);
  let p = 0, tramo = 0, punto = 0;
  for (let q = 0; q < at.length;) {
    p += at[q];
    const n = at[q + 1], i = p * 6, j = i + 6;
    q += 2;
    for (let m = 0; m < n; m++, q += 3) {
      tramo += at[q];
      punto += at[q + 1];
      const s = at[q + 2] >> 1, linea = at[q + 2] & 1;
      const [ax, az, bx, bz] = linea
        ? [(pos[i] + pos[j]) / 2, (pos[i + 2] + pos[j + 2]) / 2, (pos[i + 3] + pos[j + 3]) / 2, (pos[i + 5] + pos[j + 5]) / 2]
        : [pos[i], pos[i + 2], pos[i + 3], pos[i + 5]];
      const ns = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
      const h = alturaSegmento(ras, tramo, punto, ax + (bx - ax) * s / ns, az + (bz - az) * s / ns);
      tope[p] = Math.min(tope[p], h);
      if (linea) tope[p + 1] = Math.min(tope[p + 1], h);
    }
  }
  return tope;
}

/**
 * Techo de los vértices de una cinta drapeada (columnas `cols` de K por corte): llama `cada(vértice, y)` con la calzada más
 * baja a menos de 6 m de cada vértice que tiene alguna.
 */
export function techosDrapeado(ras: Rasante, pos: number[], K: number, cols: number[], d: number[], cada: (v: number, y: number) => void): void {
  let v = 0, tramo = 0, punto = 0;
  const nc = cols.length;
  for (let q = 0; q < d.length;) {
    v += d[q];
    const n = d[q + 1], r = Math.floor(v / nc), i = r * 6, t = cols[v - r * nc] / (K - 1);
    const x = pos[i] + (pos[i + 3] - pos[i]) * t, z = pos[i + 2] + (pos[i + 5] - pos[i + 2]) * t;
    let h = Infinity;
    q += 2;
    for (let m = 0; m < n; m++, q += 2) {
      tramo += d[q];
      punto += d[q + 1];
      h = Math.min(h, alturaSegmento(ras, tramo, punto, x, z));
    }
    cada(v, h);
  }
}
