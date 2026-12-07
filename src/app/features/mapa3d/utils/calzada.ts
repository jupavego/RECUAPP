/**
 * Superficie unificada de las vías (scripts/generar_calzada.py): parte los polígonos en triángulos cortos y les pone la altura de
 * la rasante. Son más de dos millones de vértices, así que se calcula en un hilo aparte (calzada.worker.ts) mientras el mapa
 * arma lo demás; si el navegador no puede, estas mismas funciones corren en el hilo principal.
 */
import { ShapeUtils, Vector2 } from 'three';
import type { Rasante } from './rasante';

export interface CalzadaUnion { k: number; principal: number[][][]; local: number[][][]; acera: number[][][]; cortes: ([number, number] | null)[] }

/** Origen (lon, lat) del modelo y metros por grado. */
export interface Proyeccion { lon0: number; lat0: number; mLon: number; mLat: number }

export const GRUPOS_CALZADA = ['principal', 'local', 'acera'] as const;
export type GrupoCalzada = typeof GRUPOS_CALZADA[number];

/** Triángulos vistos desde arriba. */
export interface Planta { x: Float64Array; z: Float64Array; idx: Uint32Array }
/** Malla con altura: [x, y, z, ...]; y = NaN donde no hay vía de la rasante (la pone el terreno, en el hilo principal). */
export interface Malla { pos: Float32Array; idx: Uint32Array }

export type Plantas = Record<GrupoCalzada, Planta>;
export type Mallas = Record<GrupoCalzada, Malla>;

/**
 * Triangula un polígono ([anillo exterior, huecos...], cada anillo [lon0, lat0, dlon, dlat, ...] × k) en trozos cortos, que se pueden
 * asentar sobre el relieve, y lo agrega a `vx`, `vz`, `idx`. Lo usan la calzada y los lotes de las parcelaciones.
 */
export function triangular(pol: number[][], k: number, p: Proyeccion, vxAll: number[], vzAll: number[], idxAll: number[]): void {
  const aX = (lon: number) => (lon - p.lon0) * p.mLon, aZ = (lat: number) => -(lat - p.lat0) * p.mLat;
  // en el casco urbano (a menos de 1 km del centro) triángulos de 4 m; en lo rural, donde la rasante trae puntos cada 20 m, de 8
  const x0 = aX(pol[0][0] / k), z0 = aZ(pol[0][1] / k);
  const urbano = Math.hypot(x0 - 170, z0 + 60) < 1000;
  // los bordes ya traen un punto cada PASO m: solo se parten las diagonales largas que deja la triangulación (partir todo lado
  // de más de 4 m multiplicaba por diez los triángulos de las tiras largas y finas)
  const PASO = urbano ? 3 : 6, LADO = PASO * 3;
  const anillos = pol.map(r => {
    const pts: Vector2[] = [];
    let lon = 0, lat = 0;
    for (let i = 0; i < r.length; i += 2) {
      lon += r[i]; lat += r[i + 1];
      pts.push(new Vector2(aX(lon / k), aZ(lat / k)));
    }
    // bordes partidos cada PASO m
    const out: Vector2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(a.distanceTo(b) / PASO));
      for (let s = 0; s < n; s++) out.push(new Vector2(a.x + (b.x - a.x) * s / n, a.y + (b.y - a.y) * s / n));
    }
    return out;
  });
  if (anillos[0].length < 3) return;
  const caras = ShapeUtils.triangulateShape(anillos[0], anillos.slice(1));
  const vx: number[] = [], vz: number[] = [];
  for (const r of anillos) for (const q of r) { vx.push(q.x); vz.push(q.y); }
  const medio = new Map<string, number>();
  const mitad = (a: number, b: number): number => {
    const clave = a < b ? `${a},${b}` : `${b},${a}`;
    let m = medio.get(clave);
    if (m === undefined) { m = vx.push((vx[a] + vx[b]) / 2) - 1; vz.push((vz[a] + vz[b]) / 2); medio.set(clave, m); }
    return m;
  };
  const tris: number[] = [];
  const largo = (a: number, b: number) => Math.hypot(vx[a] - vx[b], vz[a] - vz[b]) > LADO;
  const partir = (a: number, b: number, c: number, prof: number): void => {
    const ab = largo(a, b), bc = largo(b, c), ca = largo(c, a);
    if (prof > 8 || (!ab && !bc && !ca)) { tris.push(a, b, c); return; }
    const mab = ab ? mitad(a, b) : -1, mbc = bc ? mitad(b, c) : -1, mca = ca ? mitad(c, a) : -1;
    if (ab && bc && ca) { partir(a, mab, mca, prof + 1); partir(mab, b, mbc, prof + 1); partir(mca, mbc, c, prof + 1); partir(mab, mbc, mca, prof + 1); return; }
    if (ab && bc) { partir(a, mab, c, prof + 1); partir(mab, mbc, c, prof + 1); partir(mab, b, mbc, prof + 1); return; }
    if (bc && ca) { partir(a, b, mbc, prof + 1); partir(a, mbc, mca, prof + 1); partir(mca, mbc, c, prof + 1); return; }
    if (ab && ca) { partir(a, mab, mca, prof + 1); partir(mab, b, c, prof + 1); partir(mca, mab, c, prof + 1); return; }
    if (ab) { partir(a, mab, c, prof + 1); partir(mab, b, c, prof + 1); return; }
    if (bc) { partir(a, b, mbc, prof + 1); partir(a, mbc, c, prof + 1); return; }
    partir(a, b, mca, prof + 1); partir(mca, b, c, prof + 1);
  };
  for (const [a, b, c] of caras) partir(a, b, c, 0);
  const ini = vxAll.length;
  for (let i = 0; i < vx.length; i++) { vxAll.push(vx[i]); vzAll.push(vz[i]); }
  for (const i of tris) idxAll.push(ini + i);
}

/** Triángulos de los tres grupos. Cede (yield) tras cada polígono para poder correr por tandas en el hilo principal. */
export function* plantas(union: CalzadaUnion, p: Proyeccion): Generator<void, Plantas> {
  const res = {} as Plantas;
  for (const g of GRUPOS_CALZADA) {
    const x: number[] = [], z: number[] = [], idx: number[] = [];
    for (const pol of union[g]) { triangular(pol, union.k, p, x, z, idx); yield; }
    res[g] = { x: Float64Array.from(x), z: Float64Array.from(z), idx: Uint32Array.from(idx) };
  }
  return res;
}

/** Altura de cada vértice según la rasante: la calzada con su peralte; la acera, un bordillo arriba y subiendo con su terreno. */
export function* mallas(planta: Plantas, ras: Rasante): Generator<void, Mallas> {
  const enCalzada = (x: number, z: number) => { const c = ras.consultar(x, z); return c ? ras.alturaCalzada(c) : NaN; };
  const enAcera = (x: number, z: number) => {
    const c = ras.consultar(x, z);
    if (!c) return NaN;
    // la acera sube con su terreno hacia la fachada (como la de las cintas), sin bajar del bordillo
    const base = ras.alturaCalzada(c) + ras.bordillo, propia = ras.alturaEn(c);
    return propia !== null && c.d > 0 ? Math.max(base, Math.min(propia, base + 0.8)) : base;
  };
  const res = {} as Mallas;
  for (const g of GRUPOS_CALZADA) {
    const { x, z, idx } = planta[g], altura = g === 'acera' ? enAcera : enCalzada;
    const pos = new Float32Array(x.length * 3);
    for (let i = 0; i < x.length; i++) {
      pos[i * 3] = x[i]; pos[i * 3 + 1] = altura(x[i], z[i]); pos[i * 3 + 2] = z[i];
      if (i % 2000 === 1999) yield;
    }
    res[g] = { pos, idx };
  }
  return res;
}
