import * as THREE from 'three';
import type { Rasante } from './rasante';

/**
 * Intercambios a desnivel perfilados a mano (scripts/perfilar_desniveles.py → public/data/mapa3d/desniveles-<id>.json): rampas y
 * viaductos continuos, con su sección completa. De afuera hacia adentro: baranda metálica ocre, andén angosto, muro bajo de
 * concreto y calzada; por debajo, viga de borde y pilas, o muro de contención donde el tablero va bajo.
 *
 * Donde dos obras se unen (una rampa que llega al viaducto) cada muro, andén y baranda se corta al tocar la calzada de la otra, así
 * que la boca queda abierta sin escribirla a mano. Medidas supuestas, tomadas a ojo de la vista de calle: están en las constantes.
 *
 * Solo arma geometría, en metros de la escena; la pone capas/vias.ts › construirDesniveles.
 */
export interface DatosDesniveles {
  k: number;
  /** filas de la rasante que dibuja este módulo y no las cintas */
  filas: number[];
  obras: { n: string; p: number[]; y: number[]; w: number; andenes: [number, number]; raya: 'doble-sentido' | 'un-sentido'; postes: 'alternos' | 'a'; cede: number | null; llega: boolean; sale: boolean; muro?: number }[];
}

export interface Obra {
  nombre: string;
  x: number[]; z: number[]; y: number[]; s: number[];
  /** rumbo por punto */
  tx: number[]; tz: number[];
  /** media calzada, ancho del andén a cada lado (a = (-tz, tx)) y borde del tablero a cada lado */
  w: number; andenes: [number, number]; ext: [number, number];
  doble: boolean; alternos: boolean; cede: number | null; llega: boolean;
  /** hasta esta altura sobre el terreno (m) el tablero va sobre muro y no sobre pilas */
  muroHasta: number;
}

const MURO = 0.3, ALTO_MURO = 0.85;
const VIGA = 1.1;                    // m: canto del tablero
const ALTO_BARANDA = 1.2, TUBOS = [0.3, 0.58, 0.86, 1.14], GRUESO_TUBO = 0.09, PASO_POSTE = 2;
const PASO_PILA = 24, PASO_LUZ = 30, ALTO_LUZ = 9;
const MURO_HASTA = 4.2;
const A_NIVEL = 0.6;                 // m: con menos altura que esto sobre el terreno no hay muro ni baranda
const SUELTO = 8;                   // m: un trozo de muro o de baranda más corto, entre dos bocas, no va
const CONCRETO = '#b9b8b1', ANDEN = '#aaa9a1', OCRE = '#d39a1f', GRIS = '#8b9096', NEGRO = '#1d1f22', AMARILLO = '#efb91c', BLANCO = '#eeeeea', ROJO = '#c4161c';

export function leerDesniveles(d: DatosDesniveles, aX: (lon: number) => number, aZ: (lat: number) => number, exageracion: number): Obra[] {
  return d.obras.map(o => {
    const x: number[] = [], z: number[] = [], y: number[] = [], s: number[] = [0];
    let lon = 0, lat = 0, h = 0;
    for (let i = 0; i < o.y.length; i++) {
      lon += o.p[i * 2]; lat += o.p[i * 2 + 1]; h += o.y[i];
      x.push(aX(lon / d.k)); z.push(aZ(lat / d.k)); y.push(h / 100 * exageracion);
      if (i) s.push(s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
    }
    const tx: number[] = [], tz: number[] = [];
    for (let i = 0; i < x.length; i++) {
      const a = Math.max(0, i - 1), b = Math.min(x.length - 1, i + 1), L = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
      tx.push((x[b] - x[a]) / L); tz.push((z[b] - z[a]) / L);
    }
    const ext = o.andenes.map(a => o.w + MURO + (a ? a + 0.15 : 0)) as [number, number];
    return { nombre: o.n, x, z, y, s, tx, tz, w: o.w, andenes: o.andenes, ext, doble: o.raya === 'doble-sentido', alternos: o.postes === 'alternos', cede: o.cede, llega: o.llega, muroHasta: o.muro ?? MURO_HASTA };
  });
}

/** Sección del eje a `s` m del comienzo. */
interface Corte { x: number; y: number; z: number; tx: number; tz: number }
function corteEn(o: Obra, s: number): Corte {
  let i = 1;
  while (i < o.s.length - 1 && o.s[i] < s) i++;
  const t = Math.min(1, Math.max(0, (s - o.s[i - 1]) / (o.s[i] - o.s[i - 1] || 1))), m = (a: number[]) => a[i - 1] + (a[i] - a[i - 1]) * t;
  const tx = m(o.tx), tz = m(o.tz), L = Math.hypot(tx, tz) || 1;
  return { x: m(o.x), y: m(o.y), z: m(o.z), tx: tx / L, tz: tz / L };
}

/** Desvío con signo hacia el lado a, y altura del tablero, del punto sobre la obra; null si cae más allá de sus extremos o lejos. */
export function sobreObra(o: Obra, x: number, z: number, alcance = 12): { lat: number; y: number; s: number } | null {
  let mejor: { lat: number; y: number; s: number } | null = null, d = alcance;
  for (let i = 1; i < o.x.length; i++) {
    const ux = o.x[i] - o.x[i - 1], uz = o.z[i] - o.z[i - 1], l2 = ux * ux + uz * uz || 1, crudo = ((x - o.x[i - 1]) * ux + (z - o.z[i - 1]) * uz) / l2;
    if ((i === 1 && crudo < 0) || (i === o.x.length - 1 && crudo > 1)) continue;
    const t = Math.min(1, Math.max(0, crudo)), ex = x - o.x[i - 1] - ux * t, ez = z - o.z[i - 1] - uz * t, e = Math.hypot(ex, ez);
    if (e >= d) continue;
    d = e;
    mejor = { lat: ex * -uz + ez * ux >= 0 ? e : -e, y: o.y[i - 1] + (o.y[i] - o.y[i - 1]) * t, s: o.s[i - 1] + (o.s[i] - o.s[i - 1]) * t };
  }
  return mejor;
}

type V3 = [number, number, number];
/** Triángulos sueltos con color por vértice. */
class Masa {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private readonly tonos = new Map<string, THREE.Color>();
  quad(a: V3, b: V3, c: V3, d: V3, color: string): void { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  tri(a: V3, b: V3, c: V3, color: string): void {
    const t = this.tonos.get(color) ?? this.tonos.set(color, new THREE.Color(color)).get(color)!;
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.col.push(t.r, t.g, t.b);
  }
  /** Prisma de `n` lados entre dos centros, con su radio en cada punta. */
  prisma(a: V3, b: V3, ra: number, rb: number, color: string, n = 6): void {
    const eje = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new THREE.Vector3(Math.abs(eje.y) > 0.9 ? 1 : 0, Math.abs(eje.y) > 0.9 ? 0 : 1, 0).cross(eje).normalize(), v = new THREE.Vector3().crossVectors(eje, u);
    const p = (c: V3, r: number, k: number): V3 => { const f = (k + 0.5) / n * Math.PI * 2, x = Math.cos(f) * r, y = Math.sin(f) * r; return [c[0] + u.x * x + v.x * y, c[1] + u.y * x + v.y * y, c[2] + u.z * x + v.z * y]; };
    for (let k = 0; k < n; k++) {
      this.quad(p(a, ra, k), p(a, ra, k + 1), p(b, rb, k + 1), p(b, rb, k), color);
      if (k > 1) this.tri(p(b, rb, 0), p(b, rb, k - 1), p(b, rb, k), color);
    }
  }
  geometria(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

export interface MallasDesniveles { asfalto: THREE.BufferGeometry; pintura: THREE.BufferGeometry; obra: THREE.BufferGeometry }

/** `suelo` = terreno dibujado; `ras` = rasante, para no poner pilas sobre las vías de abajo ni muros sobre las que empalman. */
export function armarDesniveles(obras: Obra[], suelo: (x: number, z: number) => number, ras: Rasante, filas: ReadonlySet<number>): MallasDesniveles {
  const asfalto = new Masa(), pintura = new Masa(), obra = new Masa();
  const punto = (c: Corte, lat: number, h: number): V3 => [c.x - c.tz * lat, c.y + h, c.z + c.tx * lat];

  /** La vía a nivel (no una obra) cuya calzada pasa por el punto a esa altura: altura de su superficie, o null. */
  const viaANivel = (x: number, y: number, z: number, margen: number, soloLocal = false): number | null => {
    const c = ras.consultar(x, z);
    if (!c || c.d > margen || filas.has(c.tramo) || (soloLocal && ras.tramos[c.tramo].clase !== 1)) return null;
    const h = ras.alturaCalzada(c);
    return Math.abs(h - y) < 1.2 ? h : null;
  };

  obras.forEach((o, io) => {
    const largo = o.s[o.s.length - 1];
    /** Lo que va a `lat` del eje choca ahí con la calzada (o con el borde equivalente) de otra obra o de una vía a nivel. */
    const tapado = (s: number, lat: number): boolean => {
      const c = corteEn(o, s), [x, y, z] = punto(c, lat, 0), fuera = Math.abs(lat) - o.w;
      for (const q of obras) {
        if (q === o) continue;
        const e = sobreObra(q, x, z);
        if (e && Math.abs(e.y - y) < 1.5 && Math.abs(e.lat) < q.w + Math.min(fuera, q.ext[e.lat >= 0 ? 0 : 1] - q.w)) return true;
      }
      return viaANivel(x, y, z, 0.2) !== null;
    };
    const alto = (s: number, lat: number): number => { const c = corteEn(o, s), p = punto(c, lat, 0); return p[1] - suelo(p[0], p[2]); };
    /** Trozos [desde, hasta] del recorrido que cumplen `si`, con sus puntos intermedios. */
    const trozos = (si: (s: number) => boolean, minimo = 0.6): number[][] => {
      const paso = 0.5;
      const out: number[][] = [], n = Math.ceil(largo / paso);
      let ini = -1;
      for (let k = 0; k <= n + 1; k++) {
        const s = Math.min(largo, k * paso), va = k <= n && si(s);
        // el borde exacto, entre la muestra que cumple y la que no: así se tocan los muros de dos obras que se unen
        const borde = (cumple: number, no: number): number => { for (let v = 0; v < 6; v++) { const m = (cumple + no) / 2; if (si(m)) cumple = m; else no = m; } return cumple; };
        if (va && ini < 0) ini = k ? borde(s, s - paso) : s;
        if (!va && ini >= 0) {
          const fin = k > n ? largo : borde(Math.min(largo, (k - 1) * paso), s);
          if (fin - ini > minimo) out.push([ini, ...o.s.filter(q => q > ini + 0.2 && q < fin - 0.2), fin]);
          ini = -1;
        }
      }
      return out;
    };
    /** Cinta entre dos líneas (lat, altura) de cada corte. */
    const cinta = (m: Masa, ss: number[], a: [number, number], b: [number, number], color: string): void => {
      for (let k = 1; k < ss.length; k++) {
        const p = corteEn(o, ss[k - 1]), q = corteEn(o, ss[k]);
        m.quad(punto(p, ...a), punto(q, ...a), punto(q, ...b), punto(p, ...b), color);
      }
    };
    /** Barra de sección rectangular (lat0..lat1, h0..h1) con sus tapas. */
    const barra = (ss: number[], lat0: number, lat1: number, h0: number, h1: number, color: string): void => {
      cinta(obra, ss, [lat0, h1], [lat1, h1], color); cinta(obra, ss, [lat0, h0], [lat1, h0], color);
      cinta(obra, ss, [lat0, h0], [lat0, h1], color); cinta(obra, ss, [lat1, h0], [lat1, h1], color);
      for (const s of [ss[0], ss[ss.length - 1]]) { const c = corteEn(o, s); obra.quad(punto(c, lat0, h0), punto(c, lat1, h0), punto(c, lat1, h1), punto(c, lat0, h1), color); }
    };

    // ── calzada: siete puntos por corte; donde manda otra superficie (la obra a la que llega, la vía a nivel) se mete debajo.
    // Junto a una calle local, de asfalto más claro, es al revés: la obra va encima y su orilla baja hasta tocarla, para que el
    // cambio de tono siga el borde recto de la calzada y no el diente de sierra de los puntos hundidos
    const F = 6, sobreLocal = o.s.map((_, k) => {
      const c: Corte = { x: o.x[k], y: o.y[k], z: o.z[k], tx: o.tx[k], tz: o.tz[k] };
      return Array.from({ length: F + 1 }, (_v, f) => punto(c, o.w * (1 - 2 * f / F), 0)).some(p => viaANivel(...p, 0, true) !== null);
    });
    const malla = o.s.map((_, k) => {
      const c: Corte = { x: o.x[k], y: o.y[k], z: o.z[k], tx: o.tx[k], tz: o.tz[k] };
      return Array.from({ length: F + 1 }, (_v, f): V3 => {
        const p = punto(c, o.w * (1 - 2 * f / F), 0);
        for (let j = 0; j < io; j++) { const e = sobreObra(obras[j], p[0], p[2]); if (e && Math.abs(e.lat) < obras[j].w && Math.abs(e.y - p[1]) < 1.5) return [p[0], e.y - 0.05, p[2]]; }
        const h = viaANivel(p[0], p[1], p[2], 0);
        if (h === null) return p;
        if (sobreLocal[k] || sobreLocal[k - 1]) return [p[0], f === 0 || f === F ? h + 0.03 : Math.max(p[1], h + 0.03), p[2]];
        return [p[0], Math.min(p[1], h - 0.05), p[2]];
      });
    });
    for (let k = 1; k < malla.length; k++) for (let f = 0; f < F; f++) asfalto.quad(malla[k - 1][f], malla[k][f], malla[k][f + 1], malla[k - 1][f + 1], '#3e4146');

    // ── tablero: viga de borde o muro hasta el terreno, y fondo
    const enMuro = (s: number): boolean => { const c = corteEn(o, s); return c.y - suelo(c.x, c.z) < o.muroHasta; };
    for (const ss of trozos(s => !enMuro(s))) {
      cinta(obra, ss, [o.ext[0], -VIGA], [-o.ext[1], -VIGA], CONCRETO);
      for (const s of [ss[0], ss[ss.length - 1]]) {          // estribo: la cara que cierra el terraplén
        const c = corteEn(o, s), a = punto(c, o.ext[0], -0.1), b = punto(c, -o.ext[1], -0.1);
        obra.quad(a, b, [b[0], suelo(b[0], b[2]) - 0.6, b[2]], [a[0], suelo(a[0], a[2]) - 0.6, a[2]], CONCRETO);
      }
    }
    for (const lado of [1, -1] as const) {
      const i = lado > 0 ? 0 : 1, ext = lado * o.ext[i], anden = o.andenes[i], alzado = (s: number) => alto(s, ext) > A_NIVEL;
      const arriba = anden ? 0.24 : 0;
      for (const muro of [true, false]) for (const ss of trozos(s => enMuro(s) === muro && !tapado(s, ext) && alto(s, ext) > 0.05)) {
        for (let k = 1; k < ss.length; k++) {
          const p = corteEn(o, ss[k - 1]), q = corteEn(o, ss[k]), a = punto(p, ext, arriba), b = punto(q, ext, arriba);
          const pie = (v: V3): V3 => [v[0], muro ? suelo(v[0], v[2]) - 0.6 : v[1] - arriba - VIGA, v[2]];
          obra.quad(a, b, pie(b), pie(a), CONCRETO);
        }
      }
      // muro bajo, andén y baranda
      const linea = lado * (o.w + MURO / 2);
      for (const ss of trozos(s => !tapado(s, linea) && alzado(s), SUELTO)) barra(ss, lado * o.w, lado * (o.w + MURO), -0.05, ALTO_MURO, CONCRETO);
      if (anden) {
        const medio = lado * (o.w + MURO + anden / 2), tubo = lado * (o.w + MURO + anden + 0.05);
        for (const ss of trozos(s => !tapado(s, medio) && alto(s, ext) > 0.05, SUELTO)) cinta(obra, ss, [lado * (o.w + MURO), 0.24], [ext, 0.24], ANDEN);
        for (const ss of trozos(s => !tapado(s, tubo) && alzado(s), SUELTO)) {
          for (const h of TUBOS) barra(ss, tubo - GRUESO_TUBO / 2, tubo + GRUESO_TUBO / 2, 0.24 + h - GRUESO_TUBO / 2, 0.24 + h + GRUESO_TUBO / 2, OCRE);
          const desde = ss[0], tramo = ss[ss.length - 1] - desde, n = Math.max(1, Math.round(tramo / PASO_POSTE));
          for (let k = 0; k <= n; k++) {
            const c = corteEn(o, desde + tramo * k / n), a = punto(c, tubo, 0.2);
            obra.prisma(a, [a[0], c.y + 0.24 + ALTO_BARANDA, a[2]], 0.11, 0.11, OCRE, 4);
          }
        }
      }
    }

    // ── pilas: una cada PASO_PILA m; la que caería sobre una vía de abajo se corre, y si no hay sitio no va
    for (let s = PASO_PILA / 2; s < largo; s += PASO_PILA) {
      for (const corre of [0, 3, -3, 6, -6, 9, -9]) {
        const q = s + corre;
        if (q < 2 || q > largo - 2 || enMuro(q)) continue;
        const c = corteEn(o, q);
        let ocupa = false;
        for (const lat of [-2.4, -1.2, 0, 1.2, 2.4]) { const p = punto(c, lat, 0), v = ras.consultar(p[0], p[2]); if (v && !filas.has(v.tramo) && v.d < 1.4) ocupa = true; }
        if (ocupa || obras.some((ot, j) => { const e = j < io ? sobreObra(ot, c.x, c.z) : null; return e && Math.abs(e.lat) < ot.w + 2; })) continue;
        const piso = suelo(c.x, c.z) - 0.6, L = 0.6;
        const caja = (la: number, lb: number, ha: number, hb: number): void => {      // la, lb: media anchura abajo y arriba
          const e = (g: number, lat: number, h: number): V3 => { const p = punto(c, lat, 0); return [p[0] + c.tx * g, h, p[2] + c.tz * g]; };
          for (const g of [L, -L]) obra.quad(e(g, la, ha), e(g, -la, ha), e(g, -lb, hb), e(g, lb, hb), CONCRETO);
          for (const f of [1, -1]) obra.quad(e(L, f * la, ha), e(-L, f * la, ha), e(-L, f * lb, hb), e(L, f * lb, hb), CONCRETO);
        };
        const tope = c.y - VIGA;
        caja(1.5, 1.5, piso, tope - 1.4);
        caja(1.5, o.w + 0.2, tope - 1.4, tope - 0.6);
        caja(o.w + 0.2, o.w + 0.2, tope - 0.6, tope + 0.02);
        break;
      }
    }

    // ── postes de luz, junto al muro bajo y con el brazo hacia la calzada
    for (let s = 14, n = 0; s < largo - 6; s += PASO_LUZ, n++) {
      const lado = o.alternos && n % 2 ? -1 : 1, lat = lado * (o.w + MURO + 0.2);
      if (tapado(s, lat) || alto(s, lat) < A_NIVEL || !o.andenes[lado > 0 ? 0 : 1]) continue;
      const c = corteEn(o, s), b = punto(c, lat, 0.2), en = (h: number): V3 => [b[0], b[1] + h, b[2]];
      obra.prisma(en(0), en(ALTO_LUZ), 0.15, 0.09, GRIS, 8);
      for (let f = 0; f < 4; f++) obra.prisma(en(0.5 + f * 0.35), en(0.85 + f * 0.35), 0.165, 0.163, f % 2 ? AMARILLO : NEGRO, 8);
      const punta = punto(c, lat - lado * 1.9, 0.2 + ALTO_LUZ + 0.7), fin = punto(c, lat - lado * 2.6, 0.2 + ALTO_LUZ + 0.75);
      obra.prisma(en(ALTO_LUZ), punta, 0.06, 0.05, GRIS, 5);
      obra.prisma(punta, fin, 0.16, 0.13, '#5d6166', 4);
    }

    // ── pintura
    const SOBRE = 0.03;
    const raya = (desde: number, hasta: number, lat: number, ancho: number, color: string): void =>
      cinta(pintura, [desde, ...o.s.filter(q => q > desde + 0.01 && q < hasta - 0.01), hasta], [lat - ancho / 2, SOBRE], [lat + ancho / 2, SOBRE], color);
    const rayas = (lat: number, ancho: number, color: string, trazo: number, hueco: number, si: (s: number) => boolean): void => {
      for (const ss of trozos(si)) {
        const fin = ss[ss.length - 1];
        if (!hueco) { raya(ss[0], fin, lat, ancho, color); continue; }
        for (let s = ss[0]; s < fin - 0.3; s += trazo + hueco) raya(s, Math.min(fin, s + trazo), lat, ancho, color);
      }
    };
    /** una obra anterior (la principal) o una vía a nivel cubre este punto de la calzada */
    const debajo = (s: number, lat: number): boolean => {
      const p = punto(corteEn(o, s), lat, 0);
      return obras.some((q, j) => { const e = j < io ? sobreObra(q, p[0], p[2]) : null; return !!e && Math.abs(e.lat) < q.w && Math.abs(e.y - p[1]) < 1.5; }) || viaANivel(p[0], p[1], p[2], 0) !== null;
    };
    // boca: primer punto en que un borde de la calzada toca la de la obra a la que cede el paso
    let boca = largo;
    if (o.llega && o.cede !== null) {
      const q = obras[o.cede], toca = (s: number, lat: number): boolean => { const p = punto(corteEn(o, s), lat, 0), e = sobreObra(q, p[0], p[2]); return !!e && Math.abs(e.lat) < q.w && Math.abs(e.y - p[1]) < 1.5; };
      for (let s = 0; s < largo; s += 0.25) if (toca(s, -o.w) || toca(s, o.w)) { boca = s; break; }
    }
    const parada = boca - 4.4;
    if (o.doble) rayas(0, 0.15, '#e0a81c', 1, 0, () => true);
    else rayas(0, 0.14, BLANCO, 3, 4.5, s => !debajo(s, 0) && (!o.llega || s < parada));
    for (const lado of [1, -1]) {
      const lat = lado * (o.w - 0.3), enBoca = (s: number) => tapado(s, lado * (o.w + MURO / 2));
      rayas(lat, 0.12, BLANCO, 1, 0, s => !debajo(s, lat) && !enBoca(s) && (!o.llega || s < parada || !debajo(s, lado * o.w)));
      if (io === 0) rayas(lado * (o.w - 0.15), 0.3, BLANCO, 1, 1, s => enBoca(s) && s < largo - 12);
    }
    if (o.llega && o.cede !== null && boca < largo) {
      const util = o.w - 0.45;
      raya(parada, parada + 0.35, 0, util * 2, BLANCO);
      for (let lat = -util + 0.25; lat <= util; lat += 0.95) raya(boca - 3.6, boca - 0.8, lat, 0.45, BLANCO);        // cebra
      for (const lat of [-o.w / 2, o.w / 2]) {
        raya(parada - 8, parada - 4.6, lat, 0.2, BLANCO);                                                             // flecha
        const c = corteEn(o, parada - 4.6), d = corteEn(o, parada - 2.6);
        pintura.tri(punto(c, lat - 0.55, SOBRE), punto(d, lat, SOBRE), punto(c, lat + 0.55, SOBRE), BLANCO);
        const e = corteEn(o, boca - 0.4), f = corteEn(o, boca + 1.2);                                                  // ceda: triángulo hacia el que llega
        if (!debajo(boca + 1.2, lat)) pintura.tri(punto(f, lat - 0.45, SOBRE), punto(e, lat, SOBRE), punto(f, lat + 0.45, SOBRE), BLANCO);
      }
      // ceda el paso y chevrón, en la punta entre las dos calzadas
      const lado = debajo(boca, o.w) ? 1 : -1;
      const placa = (s: number, lat: number, alza: number, dibujar: (p: (u: number, h: number, frente: number) => V3) => void): void => {
        const c = corteEn(o, s), b = punto(c, lat, 0);
        obra.prisma([b[0], b[1] - 0.1, b[2]], [b[0], b[1] + alza + 0.35, b[2]], 0.045, 0.045, GRIS, 5);
        dibujar((u, h, frente) => [b[0] - c.tz * u - c.tx * (0.06 + frente), b[1] + alza + h, b[2] + c.tx * u - c.tz * (0.06 + frente)]);
      };
      placa(boca - 0.6, lado * (o.w + MURO / 2), 2.4, p => {
        obra.tri(p(-0.5, 0.42, 0), p(0.5, 0.42, 0), p(0, -0.45, 0), ROJO);
        obra.tri(p(-0.32, 0.31, 0.02), p(0.32, 0.31, 0.02), p(0, -0.24, 0.02), BLANCO);
      });
      placa(boca - 4, lado * (o.w + MURO / 2), 1.5, p => {
        obra.quad(p(-0.38, -0.5, 0), p(0.38, -0.5, 0), p(0.38, 0.5, 0), p(-0.38, 0.5, 0), AMARILLO);
        // la punta mira hacia donde sigue la calzada: el lado contrario a la obra a la que llega
        const u = -lado;
        obra.quad(p(-0.25 * u, 0.42, 0.02), p(0.02 * u, 0.42, 0.02), p(0.28 * u, 0, 0.02), p(0.01 * u, 0, 0.02), NEGRO);
        obra.quad(p(0.01 * u, 0, 0.02), p(0.28 * u, 0, 0.02), p(0.02 * u, -0.42, 0.02), p(-0.25 * u, -0.42, 0.02), NEGRO);
      });
    }
  });
  return { asfalto: asfalto.geometria(), pintura: pintura.geometria(), obra: obra.geometria() };
}

/** Por punto del eje, si el carro puede salirse por el costado (sin muro: a nivel del terreno). */
export function ladosLibres(o: Obra, suelo: (x: number, z: number) => number): boolean[] {
  return o.x.map((x, i) => o.y[i] - suelo(x, o.z[i]) < A_NIVEL + 0.4);
}

/** Del eje al centro del paso peatonal del lado a y del lado b; el lado sin andén manda a la gente al otro. */
export function pasosPeatonales(o: Obra): [number, number] {
  const c = o.andenes.map(a => (a ? o.w + MURO + a / 2 : 0));
  return [c[0] || -c[1], c[1] || -c[0]];
}
