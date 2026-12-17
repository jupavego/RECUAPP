// Corredor de las vías (?aplanar=): el terreno de 25 m por celda no puede seguir la rasante de una calle (en las laderas la vía
// flota o se entierra metros: medido en 2026-12 con la mediana en 1,3 m y el percentil 95 en 3,1 m). Aquí las celdas que cruza una
// vía (y su vecindad) se parten en factor×factor, y las alturas de esos vértices se ajustan para que la malla pase por la
// rasante (mínimos cuadrados con el método de Kaczmarz: se mueven lo menos posible). Los vértices de la orilla del corredor
// se quedan en la malla de siempre, así que no hay grietas con las celdas vecinas.
//
// Solo se arma la malla del corredor; la del relieve (alturas, alturaSuelo) no cambia. Ver terreno-niveles.ts.
import * as THREE from 'three';

/** Margen (m de la escena) que queda la malla por debajo de la calzada. */
const MARGEN = 0.1;
/** Cuánto puede alejarse un vértice del terreno de siempre (m de la escena). */
const TOPE = 10;
/** Una muestra que pida más que esto sobre el terreno (m de la escena) es un dato raro (cruce a desnivel): se ignora. */
const DESVIO_MAX = 60;
const PASO_MUESTRAS = 6;
const ITERACIONES = 20;
const RELAJA = 0.7;

export interface TramoCorredor {
  x: number[]; z: number[]; wa: number[]; wb: number[]; ya: number[]; yb: number[];
  puente: number; capa: number; levante: number;
}

export interface EntradaCorredor {
  nx: number; ny: number; X0: number; Z0: number; dx: number; dz: number;
  /** altura (m de la escena) de cada vértice del relieve, k = j·nx + i */
  y: ArrayLike<number>;
  tramos: TramoCorredor[];
  factor: number;
  /** celdas de holgura alrededor de las que cruza una vía */
  holgura?: number;
  /** celdas que no se tocan (el parche de la cantera) */
  excluida?: (i: number, j: number) => boolean;
}

export interface Corredor {
  factor: number;
  nx: number; ny: number; NX: number; NY: number;
  /** celdas del relieve partidas, c = j·(nx−1) + i */
  celda: Uint8Array;
  /** 0 fuera · 1 libre · 2 fijo (orilla del corredor), por vértice fino J·NX + I */
  estado: Uint8Array;
  y: Float32Array;
  celdas: number;
  muestras: number;
  ms: number;
}

export function ajustarCorredor(e: EntradaCorredor): Corredor | null {
  const t0 = performance.now();
  const { nx, ny, X0, Z0, dx, dz, factor: f, y: Y0 } = e;
  const cx = nx - 1, cy = ny - 1, NX = cx * f + 1, NY = cy * f + 1, hx = dx / f, hz = dz / f;

  /** altura del terreno de siempre (el triángulo de la malla, con la diagonal de b a c) */
  const orig = (x: number, z: number): number => {
    const fx = (x - X0) / dx, fy = (z - Z0) / dz;
    const i = Math.min(Math.max(Math.floor(fx), 0), cx - 1), j = Math.min(Math.max(Math.floor(fy), 0), cy - 1);
    const tx = fx - i, ty = fy - j, k = j * nx + i;
    return tx + ty <= 1
      ? Y0[k] * (1 - tx - ty) + Y0[k + 1] * tx + Y0[k + nx] * ty
      : Y0[k + nx + 1] * (tx + ty - 1) + Y0[k + nx] * (1 - tx) + Y0[k + 1] * (1 - ty);
  };

  // muestras de la calzada: eje y los dos bordes, cada ~6 m
  const mx: number[] = [], mz: number[] = [], my: number[] = [];
  const emitir = (x: number, z: number, tx: number, tz: number, wa: number, wb: number, ya: number, yb: number): void => {
    const nxv = -tz, nzv = tx;
    mx.push(x, x + nxv * wa, x - nxv * wb);
    mz.push(z, z + nzv * wa, z - nzv * wb);
    my.push((ya + yb) / 2, ya, yb);
  };
  for (const t of e.tramos) {
    if (t.puente || t.capa >= 1 || t.levante > 0) continue;
    const n = t.x.length;
    for (let q = 0; q < n; q++) {
      const q0 = Math.max(0, q - 1), q1 = Math.min(n - 1, q + 1);
      let tx = t.x[q1] - t.x[q0], tz = t.z[q1] - t.z[q0];
      const L = Math.hypot(tx, tz) || 1;
      tx /= L; tz /= L;
      emitir(t.x[q], t.z[q], tx, tz, t.wa[q], t.wb[q], t.ya[q], t.yb[q]);
      if (q === n - 1) break;
      const sx = t.x[q + 1] - t.x[q], sz = t.z[q + 1] - t.z[q], ls = Math.hypot(sx, sz);
      const pasos = Math.ceil(ls / PASO_MUESTRAS);
      for (let s = 1; s < pasos; s++) {
        const u = s / pasos;
        emitir(t.x[q] + sx * u, t.z[q] + sz * u, sx / ls, sz / ls, t.wa[q] + (t.wa[q + 1] - t.wa[q]) * u, t.wb[q] + (t.wb[q + 1] - t.wb[q]) * u,
          t.ya[q] + (t.ya[q + 1] - t.ya[q]) * u, t.yb[q] + (t.yb[q + 1] - t.yb[q]) * u);
      }
    }
  }
  if (!mx.length) return null;

  // celdas que cruza una vía, más una de holgura alrededor (así las vías quedan adentro y no sobre la orilla fija)
  const toca = new Uint8Array(cx * cy);
  for (let s = 0; s < mx.length; s++) {
    const i = Math.floor((mx[s] - X0) / dx), j = Math.floor((mz[s] - Z0) / dz);
    if (i >= 0 && i < cx && j >= 0 && j < cy) toca[j * cx + i] = 1;
  }
  const celda = new Uint8Array(cx * cy);
  let celdas = 0;
  for (let j = 0; j < cy; j++) {
    for (let i = 0; i < cx; i++) {
      if (!toca[j * cx + i]) continue;
      const h = e.holgura ?? 1;
      for (let dj = -h; dj <= h; dj++) {
        for (let di = -h; di <= h; di++) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= cx || b >= cy || celda[b * cx + a] || e.excluida?.(a, b)) continue;
          celda[b * cx + a] = 1;
          celdas++;
        }
      }
    }
  }

  // vértices finos: fijos si algún vecino sin partir los comparte
  const estado = new Uint8Array(NX * NY), y = new Float32Array(NX * NY);
  const partida = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < cx && j < cy && celda[j * cx + i] === 1;
  for (let j = 0; j < cy; j++) {
    for (let i = 0; i < cx; i++) {
      if (!celda[j * cx + i]) continue;
      for (let b = 0; b <= f; b++) {
        for (let a = 0; a <= f; a++) {
          const I = i * f + a, J = j * f + b, v = J * NX + I;
          if (estado[v]) continue;
          const cis = a === 0 ? [i - 1, i] : a === f ? [i, i + 1] : [i], cjs = b === 0 ? [j - 1, j] : b === f ? [j, j + 1] : [j];
          let fijo = false;
          for (const jj of cjs) for (const ii of cis) if (!partida(ii, jj)) fijo = true;
          estado[v] = fijo ? 2 : 1;
          y[v] = orig(X0 + I * hx, Z0 + J * hz);
        }
      }
    }
  }

  // ecuaciones: la malla (triángulo de la celda fina) a la altura de la calzada menos el margen
  const ni: number[] = [], nw: number[] = [], ny2: number[] = [];
  for (let s = 0; s < mx.length; s++) {
    const fx = (mx[s] - X0) / hx, fy = (mz[s] - Z0) / hz;
    const I = Math.floor(fx), J = Math.floor(fy);
    if (I < 0 || J < 0 || I >= NX - 1 || J >= NY - 1) continue;
    const ci = Math.floor(I / f), cj = Math.floor(J / f);
    if (!celda[cj * cx + ci]) continue;
    if (Math.abs(my[s] - orig(mx[s], mz[s])) > DESVIO_MAX) continue;
    const tx = fx - I, ty = fy - J, k = J * NX + I;
    if (tx + ty <= 1) ni.push(k, k + 1, k + NX), nw.push(1 - tx - ty, tx, ty);
    else ni.push(k + NX + 1, k + NX, k + 1), nw.push(tx + ty - 1, 1 - tx, 1 - ty);
    ny2.push(my[s] - MARGEN);
  }
  const m = ny2.length;
  for (let it = 0; it < ITERACIONES; it++) {
    for (let n = 0; n < m; n++) {
      const a = ni[n * 3], b = ni[n * 3 + 1], c = ni[n * 3 + 2], wa = nw[n * 3], wb = nw[n * 3 + 1], wc = nw[n * 3 + 2];
      const r = ny2[n] - (y[a] * wa + y[b] * wb + y[c] * wc);
      const nn = (estado[a] === 1 ? wa * wa : 0) + (estado[b] === 1 ? wb * wb : 0) + (estado[c] === 1 ? wc * wc : 0);
      if (nn < 0.05) continue;
      const k = r * RELAJA / nn;
      if (estado[a] === 1) y[a] += k * wa;
      if (estado[b] === 1) y[b] += k * wb;
      if (estado[c] === 1) y[c] += k * wc;
    }
  }
  // tope: un vértice no se aleja más de TOPE del terreno de siempre
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const v = j * NX + i;
      if (estado[v] !== 1) continue;
      const base = orig(X0 + i * hx, Z0 + j * hz);
      if (y[v] > base + TOPE) y[v] = base + TOPE;
      else if (y[v] < base - TOPE) y[v] = base - TOPE;
    }
  }
  return { factor: f, nx, ny, NX, NY, celda, estado, y, celdas, muestras: m, ms: performance.now() - t0 };
}

export interface AtributosRelieve {
  posicion: THREE.BufferAttribute; normal: THREE.BufferAttribute; uv: THREE.BufferAttribute; cavidad: THREE.BufferAttribute;
}

/** Malla fina de las celdas partidas de una tesela, con los atributos del terreno interpolados; null si no tiene ninguna. */
export function geometriaCorredor(co: Corredor, a: AtributosRelieve, i0: number, i1: number, j0: number, j1: number): THREE.BufferGeometry | null {
  const f = co.factor, cx = co.nx - 1, nx = co.nx, NX = co.NX;
  const ancho = (i1 - i0) * f + 1, alto = (j1 - j0) * f + 1;
  const local = new Int32Array(ancho * alto).fill(-1);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], cav: number[] = [], fijo: number[] = [], idx: number[] = [];
  const vertice = (I: number, J: number): number => {
    const l = (J - j0 * f) * ancho + (I - i0 * f);
    if (local[l] >= 0) return local[l];
    const i = Math.min(Math.floor(I / f), co.nx - 2), j = Math.min(Math.floor(J / f), co.ny - 2);
    const tx = (I - i * f) / f, ty = (J - j * f) / f;
    const k00 = j * nx + i, k10 = k00 + 1, k01 = k00 + nx, k11 = k01 + 1;
    const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    const mezcla = (at: THREE.BufferAttribute, c: number) => at.getComponent(k00, c) * w00 + at.getComponent(k10, c) * w10 + at.getComponent(k01, c) * w01 + at.getComponent(k11, c) * w11;
    const n = pos.length / 3;
    pos.push(mezcla(a.posicion, 0), co.y[J * NX + I], mezcla(a.posicion, 2));
    nor.push(mezcla(a.normal, 0), mezcla(a.normal, 1), mezcla(a.normal, 2));
    uv.push(mezcla(a.uv, 0), mezcla(a.uv, 1));
    cav.push(mezcla(a.cavidad, 0));
    fijo.push(co.estado[J * NX + I] === 2 ? 1 : 0);
    local[l] = n;
    return n;
  };
  let hay = false;
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      if (!co.celda[j * cx + i]) continue;
      hay = true;
      for (let b = 0; b < f; b++) {
        for (let aa = 0; aa < f; aa++) {
          const I = i * f + aa, J = j * f + b;
          const A = vertice(I, J), B = vertice(I + 1, J), C = vertice(I, J + 1), D = vertice(I + 1, J + 1);
          idx.push(A, C, B, B, C, D);
        }
      }
    }
  }
  if (!hay) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // en la orilla (vértices fijos) la normal es la del terreno de siempre, para que no se note la costura
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let n = 0; n < fijo.length; n++) if (fijo[n]) normal.setXYZ(n, nor[n * 3], nor[n * 3 + 1], nor[n * 3 + 2]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCavidad', new THREE.Float32BufferAttribute(cav, 1));
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 30;
  return g;
}

/** Índice de la tesela sin las celdas partidas ni las de la cantera (mismo orden de triángulos que construirTerreno). */
export function indiceSinCeldas(co: Corredor, i0: number, i1: number, j0: number, j1: number, hueco?: (i: number, j: number) => boolean): THREE.BufferAttribute {
  const cx = co.nx - 1, filas = co.nx;
  const idx = new Uint32Array((i1 - i0) * (j1 - j0) * 6);
  let t = 0;
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      if (co.celda[j * cx + i] || hueco?.(i, j)) continue;
      const a = j * filas + i, b = a + 1, c = a + filas, d = c + 1;
      idx.set([a, c, b, b, c, d], t);
      t += 6;
    }
  }
  return new THREE.BufferAttribute(idx.slice(0, t), 1);
}
