/**
 * Faldones de las vías (?faldones=0 los apaga): la calzada y el andén son láminas sin espesor, así que por sus bordes se ve el vacío que
 * queda hasta la calzada vecina o hasta el terreno. Aquí se buscan los bordes libres de esas láminas en cada tesela ya horneada
 * (lados que pertenecen a un solo triángulo) y de cada uno se baja una cara:
 *   - andén junto a calzada: la cara vertical del bordillo;
 *   - andén o calzada junto al terreno: un canto de concreto o asfalto y, debajo, un talud de tierra que se mete en el terreno;
 *   - dos piezas de la misma superficie a distinta altura: una cara vertical entre ellas.
 * No mueve ni quita nada de lo que ya se dibuja. En puentes, viaductos y rampas elevadas solo va el bordillo (lo demás lo cierran
 * sus estructuras) y sobre el agua solo el canto, para no represar el río.
 *
 * Sin three: también lo usa scripts/medir_huecos.mjs.
 */
import type { Rasante } from './rasante';

export interface MallaVia { clave: string; pos: ArrayLike<number>; idx: ArrayLike<number> }
/** Caras sueltas de 4 vértices: [arriba a, arriba b, abajo a, abajo b]. */
export interface Caras { pos: number[]; idx: number[]; color: number[] }
export interface Faldones { bordillo: Caras; talud: Caras }
export interface EntornoFaldones {
  /** altura del terreno dibujado */
  suelo: (x: number, z: number) => number;
  ras: Rasante | null;
}

/** A qué distancia (m) del borde se mira qué hay afuera. */
const FUERA = 0.2;
/** Alto (m) del canto visible de la lámina sobre el talud. */
const CANTO = 0.3;
/** Cuánto se mete cada cara en lo que tiene debajo, para que no quede una rendija. */
const HUNDE = 0.1, HUNDE_SUELO = 0.4;
/** Un escalón menor que esto entre dos piezas de la misma superficie no se cierra (los cruces van 6 cm encima de las cintas). */
const ESCALON = 0.1;
/** Avance del talud: 1 a 1 hasta este tope (m). */
const AVANCE_MAX = 3;
/** Más alto que esto (m) no es un terraplén sino un dato raro de la rasante: solo canto. */
const ALTO_MAX = 15;
/** Cada cuánto (m) se mira qué hay afuera de un lado largo. */
const TROZO = 1.5;
const CELDA = 6, SOLDAR = 20;
/** colores lineales: bordillo de concreto y canto de asfalto */
const CONCRETO = [0.29, 0.29, 0.28], ASFALTO = [0.05, 0.054, 0.06];

type Tipo = 'acera' | 'calzada' | 'franja' | 'agua' | 'senda';
export function tipoVia(clave: string): Tipo | null {
  return clave.startsWith('aceras/') ? 'acera' : clave.startsWith('calzada/') ? 'calzada' : clave.startsWith('franjas/') ? 'franja'
    : clave === 'ríos/agua' ? 'agua' : clave.startsWith('vías/') ? 'senda' : null;
}

/** Triángulos en planta con una rejilla, para preguntar la altura de una superficie en un punto. */
class Planta {
  private readonly t: number[] = [];
  private readonly celdas = new Map<number, number[]>();
  agregar(p: ArrayLike<number>, a: number, b: number, c: number): void {
    const t = this.t, o = t.length;
    const ax = p[a * 3], az = p[a * 3 + 2], bx = p[b * 3], bz = p[b * 3 + 2], cx = p[c * 3], cz = p[c * 3 + 2];
    t.push(ax, p[a * 3 + 1], az, bx, p[b * 3 + 1], bz, cx, p[c * 3 + 1], cz);
    const i1 = Math.floor(Math.max(ax, bx, cx) / CELDA), j1 = Math.floor(Math.max(az, bz, cz) / CELDA);
    for (let i = Math.floor(Math.min(ax, bx, cx) / CELDA); i <= i1; i++) {
      for (let j = Math.floor(Math.min(az, bz, cz) / CELDA); j <= j1; j++) {
        const k = i * 100003 + j, l = this.celdas.get(k);
        if (l) l.push(o); else this.celdas.set(k, [o]);
      }
    }
  }
  /** Altura más cercana a `y` en (x, z); NaN si no hay superficie. */
  en(x: number, z: number, y: number): number {
    const l = this.celdas.get(Math.floor(x / CELDA) * 100003 + Math.floor(z / CELDA));
    let mejor = NaN;
    if (!l) return mejor;
    const t = this.t;
    for (const o of l) {
      const cx = t[o + 6], cz = t[o + 8], d = (t[o + 5] - cz) * (t[o] - cx) + (cx - t[o + 3]) * (t[o + 2] - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((t[o + 5] - cz) * (x - cx) + (cx - t[o + 3]) * (z - cz)) / d, v = ((cz - t[o + 2]) * (x - cx) + (t[o] - cx) * (z - cz)) / d;
      if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
      const h = u * t[o + 1] + v * t[o + 4] + (1 - u - v) * t[o + 7];
      if (Number.isNaN(mejor) || Math.abs(h - y) < Math.abs(mejor - y)) mejor = h;
    }
    return mejor;
  }
}

/** La vía de la rasante que pasa a esa altura es un puente, un viaducto o una rampa elevada. */
function elevada(ras: Rasante | null, x: number, y: number, z: number): boolean {
  if (!ras) return false;
  for (const capa of [0, 1]) {
    const c = ras.consultar(x, z, capa);
    if (!c || c.d > 5 || Math.abs(ras.alturaCalzada(c) - y) > 1.5) continue;
    const t = ras.tramos[c.tramo];
    if (t.puente || t.capa >= 1 || t.levante > 0) return true;
  }
  return false;
}

export function armarFaldones(mallas: MallaVia[], e: EntornoFaldones): Faldones {
  const g = pasosFaldones(mallas, e);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** Lo mismo, soltando el hilo cada pocos cientos de lados: una tesela del casco urbano toma cientos de ms y se arma entre cuadros. */
export function* pasosFaldones(mallas: MallaVia[], e: EntornoFaldones): Generator<void, Faldones> {
  let pasos = 0;
  const salida: Faldones = { bordillo: { pos: [], idx: [], color: [] }, talud: { pos: [], idx: [], color: [] } };
  const plantas: Record<Tipo, Planta> = { acera: new Planta(), calzada: new Planta(), franja: new Planta(), agua: new Planta(), senda: new Planta() };
  // lados por superficie: [veces, ax, ay, az, bx, by, bz, cx, cz]
  const lados: Record<'acera' | 'calzada' | 'franja', Map<string, number[]>> = { acera: new Map(), calzada: new Map(), franja: new Map() };
  for (const m of mallas) {
    const tipo = tipoVia(m.clave);
    if (!tipo) continue;
    const p = m.pos, n = p.length / 3, claves: string[] = new Array(tipo === 'agua' || tipo === 'senda' ? 0 : n);
    // soldadura por posición (5 cm): cada pieza trae sus propios vértices
    for (let k = 0; k < claves.length; k++) claves[k] = Math.round(p[k * 3] * SOLDAR) + ',' + Math.round(p[k * 3 + 1] * SOLDAR) + ',' + Math.round(p[k * 3 + 2] * SOLDAR);
    for (let k = 0; k + 2 < m.idx.length; k += 3) {
      const t = [m.idx[k], m.idx[k + 1], m.idx[k + 2]];
      plantas[tipo].agregar(p, t[0], t[1], t[2]);
      if (++pasos % 300 === 0) yield;
      if (tipo === 'agua' || tipo === 'senda') continue;
      const c0 = claves[t[0]], c1 = claves[t[1]], c2 = claves[t[2]];
      if (c0 === c1 || c1 === c2 || c0 === c2) continue;
      for (let q = 0; q < 3; q++) {
        const a = t[q], b = t[(q + 1) % 3], c = t[(q + 2) % 3];
        const clave = claves[a] < claves[b] ? claves[a] + '|' + claves[b] : claves[b] + '|' + claves[a], previo = lados[tipo].get(clave);
        if (previo) previo[0]++;
        else lados[tipo].set(clave, [1, p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2], p[c * 3], p[c * 3 + 2]]);
      }
    }
  }

  /** Cara de 4 vértices que mira hacia (nx, nz). */
  const cara = (g: Caras, a: number[], b: number[], ba: number[], bb: number[], nx: number, nz: number, color?: number[]): void => {
    const v = g.pos.length / 3;
    g.pos.push(...a, ...b, ...ba, ...bb);
    if (color) for (let k = 0; k < 4; k++) g.color.push(...color);
    // normal de (a, ba, b) en planta: si mira hacia adentro se invierte el orden
    const ux = ba[0] - a[0], uy = ba[1] - a[1], uz = ba[2] - a[2], wx = b[0] - a[0], wy = b[1] - a[1], wz = b[2] - a[2];
    const haciaAfuera = (uy * wz - uz * wy) * nx + (ux * wy - uy * wx) * nz >= 0;
    if (haciaAfuera) g.idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); else g.idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  };

  const { acera, calzada, franja, agua, senda } = plantas;
  /** la calzada a la altura más cercana a y: la unificada o la cinta */
  const via = (x: number, z: number, y: number): number => {
    const h = calzada.en(x, z, y), f = franja.en(x, z, y);
    return Number.isNaN(h) || Math.abs(f - y) < Math.abs(h - y) ? f : h;
  };
  for (const tipo of ['acera', 'calzada', 'franja'] as const) {
    for (const l of lados[tipo].values()) {
      if (l[0] !== 1) continue;
      if (++pasos % 60 === 0) yield;
      const A = [l[1], l[2], l[3]], B = [l[4], l[5], l[6]], dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz);
      if (L < 0.05) continue;
      let nx = -dz / L, nz = dx / L;
      if ((l[7] - A[0]) * nx + (l[8] - A[2]) * nz > 0) { nx = -nx; nz = -nz; }
      // un lado largo puede dar a una calzada en un trozo y al terreno en otro: se parte donde cambia lo que tiene afuera
      const trozos = partir(tipo, A, B, nx, nz, Math.min(6, Math.ceil(L / TROZO)));
      for (let w = 1; w < trozos.length; w++) unir(tipo, en(A, B, trozos[w - 1]), en(A, B, trozos[w]), nx, nz);
    }
  }
  return salida;

  function en(A: number[], B: number[], t: number): number[] { return t === 0 ? A : t === 1 ? B : [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; }
  /** qué hay afuera del punto: 0 la misma lámina · 1 una vecina · 2 terreno */
  function afuera(tipo: 'acera' | 'calzada' | 'franja', x: number, y: number, z: number): number {
    const propia = tipo === 'acera' ? acera.en(x, z, y) : via(x, z, y);
    if (Math.abs(propia - y) < ESCALON) return 0;
    const otra = tipo === 'acera' ? via(x, z, y) : acera.en(x, z, y);
    return Math.abs(otra - y) < 3 || Math.abs(propia - y) < 3 ? 1 : 2;
  }
  function partir(tipo: 'acera' | 'calzada' | 'franja', A: number[], B: number[], nx: number, nz: number, n: number): number[] {
    const cortes = [0];
    let antes = -1;
    for (let k = 0; k < n && n > 1; k++) {
      const q = en(A, B, (k + 0.5) / n), c = afuera(tipo, q[0] + nx * FUERA, q[1], q[2] + nz * FUERA);
      if (k && c !== antes) cortes.push(k / n);
      antes = c;
    }
    cortes.push(1);
    return cortes;
  }
  function unir(tipo: 'acera' | 'calzada' | 'franja', a: number[], b: number[], nx: number, nz: number): void {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2;
    // la cinta de las rayas va encima de la calzada unificada: el borde que cuenta es el de esta
    if (tipo === 'franja' && Math.abs(calzada.en(x - nx * FUERA, z - nz * FUERA, y) - y) < 0.3) return;
    const fx = x + nx * FUERA, fz = z + nz * FUERA;
    const propia = tipo === 'acera' ? acera.en(fx, fz, y) : via(fx, fz, y);
    const otra = tipo === 'acera' ? via(fx, fz, y) : acera.en(fx, fz, y);
    const color = tipo === 'acera' ? CONCRETO : ASFALTO;
    if (Math.abs(propia - y) < ESCALON) return;                    // la lámina sigue
    const vecina = Math.abs(otra - y) < 3 ? otra : Math.abs(propia - y) < 3 ? propia : NaN;
    if (!Number.isNaN(vecina)) {
      if (vecina >= y) return;                                     // la cierra la vecina, que está más arriba
      // cada extremo baja hasta la altura de la vecina en su punta
      const pie = (q: number[]): number[] => {
        const h = otra === vecina ? (tipo === 'acera' ? via : (u: number, w: number, v: number) => acera.en(u, w, v))(q[0] + nx * 0.05, q[2] + nz * 0.05, vecina) : NaN;
        return [q[0], Math.min(q[1], Number.isNaN(h) || Math.abs(h - vecina) > 1 ? vecina - (y - q[1]) : h) - HUNDE, q[2]];
      };
      cara(salida.bordillo, a, b, pie(a), pie(b), nx, nz, color);
      return;
    }
    if (elevada(e.ras, x, y, z)) return;
    const sa = e.suelo(a[0], a[2]), sb = e.suelo(b[0], b[2]), ha = a[1] - sa, hb = b[1] - sb, alto = Math.max(ha, hb);
    if (alto <= 0) return;                                         // el terreno ya la tapa
    const soloCanto = alto > ALTO_MAX || !Number.isNaN(agua.en(fx, fz, y));
    const canto = (q: number[], h: number): number[] => [q[0], q[1] - (soloCanto ? CANTO : Math.max(0.02, Math.min(CANTO, h + HUNDE_SUELO))), q[2]];
    const ca = canto(a, ha), cb = canto(b, hb);
    cara(salida.bordillo, a, b, ca, cb, nx, nz, color);
    if (soloCanto || alto + HUNDE_SUELO <= CANTO) return;
    // el talud avanza 1 a 1; si por ahí pasa otra vía o un sendero, o hay agua, baja vertical (muro) para no taparla
    let avance = Math.min(AVANCE_MAX, alto);
    const tope = avance;
    for (let k = 0; k < 6 && avance; k++) {
      const f = k < 3 ? tope : tope / 2, t = (k % 3) / 2;
      const px = a[0] + (b[0] - a[0]) * t + nx * f, pz = a[2] + (b[2] - a[2]) * t + nz * f, q = e.ras?.consultar(px, pz);
      const ocupa = !!q && q.d < Math.max(0, (q.s >= 0 ? q.aa - q.wa : q.ab - q.wb)) + 0.3;
      if (ocupa || [acera.en(px, pz, y), via(px, pz, y), agua.en(px, pz, y), senda.en(px, pz, y)].some(h => !Number.isNaN(h))) avance = 0;
    }
    const pie = (q: number[], c: number[]): number[] => {
      const px = q[0] + nx * avance, pz = q[2] + nz * avance;
      return [px, Math.min(c[1], e.suelo(px, pz), avance ? Infinity : e.suelo(q[0], q[2])) - HUNDE_SUELO, pz];
    };
    cara(salida.talud, ca, cb, pie(a, ca), pie(b, cb), nx, nz);
  }
}
