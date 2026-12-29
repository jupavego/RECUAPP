import * as THREE from 'three';
import { ConsultaRasante, Rasante, TramoRasante } from './rasante';

/**
 * Señalización y obras de la malla vial del mapa 3D, sobre la rasante (utils/rasante.ts):
 *  · estructuras de las vías elevadas: puentes (vigas de borde, fondo de tablero, pilas) y rampas de acceso (muros de contención),
 *    con su baranda de concreto;
 *  · cebras (cruces peatonales), con la marca de «pare» antes de ellas;
 *  · semáforos con su ciclo, y señales de «pare» y «ceda el paso».
 * Todo en metros del modelo (a tamaño real: ESCALA_ACTIVOS = 1). Las funciones solo arman geometría y no tocan la escena.
 */

type V3 = [number, number, number];

/** Acumula triángulos sueltos (sin índice), con uv opcional. */
class Acum {
  pos: number[] = [];
  uv: number[] = [];
  tri(a: V3, b: V3, c: V3, ua: [number, number] = [0, 0], ub: [number, number] = [0, 0], uc: [number, number] = [0, 0]): void {
    this.pos.push(...a, ...b, ...c);
    this.uv.push(...ua, ...ub, ...uc);
  }
  quad(a: V3, b: V3, c: V3, d: V3, ua: [number, number] = [0, 0], ub: [number, number] = [1, 0], uc: [number, number] = [1, 1], ud: [number, number] = [0, 1]): void {
    this.tri(a, b, c, ua, ub, uc);
    this.tri(a, c, d, ua, uc, ud);
  }
  /** Caja alineada con (tx, tz): centro (x, z), `largo` a lo largo del rumbo, `ancho` a su lado, de y0 a y1. */
  caja(x: number, z: number, tx: number, tz: number, largo: number, ancho: number, y0: number, y1: number): void {
    const nx = -tz, nz = tx, l = largo / 2, a = ancho / 2;
    const p = (s: number, t: number, y: number): V3 => [x + tx * s * l + nx * t * a, y, z + tz * s * l + nz * t * a];
    this.quad(p(-1, -1, y1), p(1, -1, y1), p(1, 1, y1), p(-1, 1, y1));      // arriba
    this.quad(p(-1, -1, y0), p(-1, 1, y0), p(1, 1, y0), p(1, -1, y0));      // abajo
    this.quad(p(-1, -1, y0), p(1, -1, y0), p(1, -1, y1), p(-1, -1, y1));
    this.quad(p(1, -1, y0), p(1, 1, y0), p(1, 1, y1), p(1, -1, y1));
    this.quad(p(1, 1, y0), p(-1, 1, y0), p(-1, 1, y1), p(1, 1, y1));
    this.quad(p(-1, 1, y0), p(-1, -1, y0), p(-1, -1, y1), p(-1, 1, y1));
  }
  geometria(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

// ── vías elevadas ──────────────────────────────────────────────────────────

export interface Estructuras {
  /** vigas, muros, pilas y barandas de concreto */
  concreto: THREE.BufferGeometry | null;
  /** puntos (x, z) de las vías que son puente o viaducto de OSM, para que el puente genérico sobre cauces no se dibuje encima */
  puentes: [number, number][];
}

const FONDO_VIGA = 1.3;        // m: canto de la viga de borde de un puente
const BARANDA = 0.9;           // m: antepecho de concreto
const PASO_PILA = 24;          // m entre pilas
const LIBRE_PILA = 2.5;        // m de altura libre desde la que se levanta una pila
const DESPEJE_MURO = 0.25;     // m: bajo esta altura sobre el terreno no hace falta muro

/**
 * Obras de las vías que van sobre el terreno: los puentes y viaductos de OSM y los accesos que suben a un paso a desnivel.
 * `suelo(x, z)` es la altura del terreno dibujado; `sin`, las filas que arma otro (los intercambios perfilados, utils/desniveles.ts).
 */
export function estructurasElevadas(ras: Rasante, suelo: (x: number, z: number) => number, sin: ReadonlySet<number> = new Set()): Estructuras {
  const a = new Acum(), puentes: [number, number][] = [];
  for (const [fila, t] of ras.tramos.entries()) {
    if (sin.has(fila)) continue;
    const puente = (t.puente === 1 || t.puente === 2) && t.capa >= 1;
    if (!puente && t.levante < 0.3) continue;
    const n = t.x.length;
    if (n < 2) continue;
    let arco = 0, proxima = PASO_PILA / 2, hayPuente = false;
    for (let i = 0; i < n - 1; i++) {
      const j = i + 1;
      const largo = Math.hypot(t.x[j] - t.x[i], t.z[j] - t.z[i]);
      if (largo < 1e-6) continue;
      const tx = (t.x[j] - t.x[i]) / largo, tz = (t.z[j] - t.z[i]) / largo, nx = -tz, nz = tx;
      // borde exterior de cada acera en i y en j: [x, y, z, terreno]
      const borde = (k: number, lado: 1 | -1): [number, number, number, number] => {
        const ancho = lado > 0 ? t.aa[k] : t.ab[k], y = lado > 0 ? t.yaa[k] : t.yab[k];
        const x = t.x[k] + nx * lado * ancho, z = t.z[k] + nz * lado * ancho;
        return [x, y, z, suelo(x, z)];
      };
      const claro = Math.min(t.ya[i] - suelo(t.x[i], t.z[i]), t.ya[j] - suelo(t.x[j], t.z[j]));
      if (claro < DESPEJE_MURO) { arco += largo; continue; }
      for (const lado of [1, -1] as const) {
        const [x0, y0, z0, s0] = borde(i, lado), [x1, y1, z1, s1] = borde(j, lado);
        if (puente) {
          // viga de borde: cara exterior de FONDO_VIGA m de canto
          a.quad([x0, y0 - FONDO_VIGA, z0], [x1, y1 - FONDO_VIGA, z1], [x1, y1, z1], [x0, y0, z0]);
        } else {
          // muro de contención del terraplén: del borde de la acera hasta el terreno (un poco por debajo, para que no asome)
          a.quad([x0, s0 - 0.6, z0], [x1, s1 - 0.6, z1], [x1, y1, z1], [x0, y0, z0]);
        }
        // antepecho de concreto (solo donde la vía queda en alto)
        a.quad([x0, y0, z0], [x1, y1, z1], [x1, y1 + BARANDA, z1], [x0, y0 + BARANDA, z0]);
        const ex = nx * lado * 0.3, ez = nz * lado * 0.3;       // grosor 30 cm, hacia adentro
        a.quad([x0 - ex, y0 + BARANDA, z0 - ez], [x1 - ex, y1 + BARANDA, z1 - ez], [x1, y1 + BARANDA, z1], [x0, y0 + BARANDA, z0]);
        a.quad([x0 - ex, y0, z0 - ez], [x1 - ex, y1, z1 - ez], [x1 - ex, y1 + BARANDA, z1 - ez], [x0 - ex, y0 + BARANDA, z0 - ez]);
      }
      if (puente) {
        hayPuente = true;
        // fondo del tablero
        const [xa0, ya0, za0] = borde(i, 1), [xb0, yb0, zb0] = borde(i, -1), [xa1, ya1, za1] = borde(j, 1), [xb1, yb1, zb1] = borde(j, -1);
        a.quad([xa0, ya0 - FONDO_VIGA, za0], [xa1, ya1 - FONDO_VIGA, za1], [xb1, yb1 - FONDO_VIGA, zb1], [xb0, yb0 - FONDO_VIGA, zb0]);
        // pilas: una cada PASO_PILA m de arco donde queda más de LIBRE_PILA sobre el terreno
        while (arco + largo >= proxima) {
          const s = (proxima - arco) / largo;
          const px = t.x[i] + (t.x[j] - t.x[i]) * s, pz = t.z[i] + (t.z[j] - t.z[i]) * s;
          const py = Math.min(t.ya[i] + (t.ya[j] - t.ya[i]) * s, t.yb[i] + (t.yb[j] - t.yb[i]) * s) - FONDO_VIGA;
          const base = suelo(px, pz) - 0.5;
          if (py - base > LIBRE_PILA) {
            const ancho = (t.aa[i] + t.ab[i]) * 0.7;
            a.caja(px, pz, tx, tz, 1.6, Math.max(2, ancho * 0.35), base, py - 0.9);         // fuste
            a.caja(px, pz, tx, tz, 2.2, Math.max(4, ancho), py - 0.9, py);                  // cabezal
          }
          proxima += PASO_PILA;
        }
      }
      arco += largo;
    }
    if (hayPuente) for (let k = 0; k < n; k++) puentes.push([t.x[k], t.z[k]]);
  }
  return { concreto: a.geometria(), puentes };
}

// ── cebras ─────────────────────────────────────────────────────────────────

export interface Cruce {
  x: number; z: number;
  /** a lo largo de qué calzada se camina (rumbo de la vía en el punto); la cebra la cruza de lado a lado */
  tx: number; tz: number;
}

const LARGO_CEBRA = 3.0;       // m a lo largo de la vía
const PERIODO_BARRA = 1.0;     // m entre barras (0,5 de franja y 0,5 de hueco)
const SOBRE_CALZADA = 0.04;    // m sobre el asfalto; el resto lo da polygonOffset

/** Textura de las barras de una cebra: u cruza la calzada y se repite cada PERIODO_BARRA m; fondo transparente. */
export function texturaCebra(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const x = c.getContext('2d')!;
  x.clearRect(0, 0, 64, 64);
  x.fillStyle = '#f4f3ec';
  x.fillRect(0, 0, 32, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = true;
  return t;
}

/** Cebras sobre la calzada: cada una es una franja de calzada a calzada con las barras de la textura. Devuelve la geometría y cuántas puso. */
export function cebras(ras: Rasante, cruces: Cruce[]): { geo: THREE.BufferGeometry | null; n: number } {
  const a = new Acum();
  let n = 0;
  for (const q of cruces) {
    const c: ConsultaRasante | null = ras.consultar(q.x, q.z);
    if (!c || c.d > 0.5) continue;
    // la cebra sigue el rumbo real de la vía, no el dado, y cruza toda la calzada
    const tx = c.tx, tz = c.tz, nx = -tz, nz = tx;
    const L = LARGO_CEBRA / 2, ancho = c.wa + c.wb, rep = ancho / PERIODO_BARRA;
    const pasos = 3;
    for (let k = 0; k < pasos; k++) {
      const l0 = -c.wb + ancho * k / pasos, l1 = -c.wb + ancho * (k + 1) / pasos;
      const punto = (lat: number, s: number): V3 => {
        const x = c.qx + nx * lat + tx * s, z = c.qz + nz * lat + tz * s;
        return [x, (ras.altura(x, z) ?? ras.alturaEje(c)) + SOBRE_CALZADA, z];
      };
      a.quad(punto(l0, -L), punto(l1, -L), punto(l1, L), punto(l0, L),
        [rep * k / pasos, 0], [rep * (k + 1) / pasos, 0], [rep * (k + 1) / pasos, 1], [rep * k / pasos, 1]);
    }
    n++;
  }
  return { geo: a.geometria(), n };
}

// ── semáforos y señales ────────────────────────────────────────────────────

export interface Semaforo { x: number; z: number; tx: number; tz: number; fase: number; }

/** Ciclo (s) de un semáforo urbano: verde, ámbar y rojo. */
export const CICLO_SEMAFORO = { verde: 26, ambar: 3, rojo: 31 } as const;
const CICLO_TOTAL = CICLO_SEMAFORO.verde + CICLO_SEMAFORO.ambar + CICLO_SEMAFORO.rojo;

/** Estado de un semáforo en el instante `t` (s) con desfase `fase`: 0 verde, 1 ámbar, 2 rojo. */
export function estadoSemaforo(t: number, fase: number): 0 | 1 | 2 {
  const u = ((t + fase) % CICLO_TOTAL + CICLO_TOTAL) % CICLO_TOTAL;
  return u < CICLO_SEMAFORO.verde ? 0 : u < CICLO_SEMAFORO.verde + CICLO_SEMAFORO.ambar ? 1 : 2;
}

const COLOR_LUZ = ['#35e06a', '#ffc01f', '#ff3b30'] as const;
const APAGADA = '#2b2d30';

export interface GrupoSemaforo {
  /** postes y cajas (gris oscuro) */
  estructura: THREE.BufferGeometry | null;
  /** una luz por foco: [x, y, z, índice de semáforo, color 0 verde / 1 ámbar / 2 rojo], con un cuadrito mirando al conductor */
  focos: { geo: THREE.BufferGeometry; semaforo: number; color: 0 | 1 | 2 }[];
}

/**
 * Armado de los semáforos: dos postes por cruce, uno para cada sentido de la vía, cada uno con su cabeza de tres focos mirando al
 * conductor que llega. Los dos sentidos comparten fase (la vía transversal, si la hay, va en contrafase: fase + medio ciclo).
 */
export function semaforos(ras: Rasante, lista: Semaforo[]): GrupoSemaforo {
  const est = new Acum();
  const focos: GrupoSemaforo['focos'] = [];
  const ALTO = 5.2, CAJA_ALTO = 1.05, CAJA_ANCHO = 0.34;
  lista.forEach((s, idx) => {
    const c = ras.consultar(s.x, s.z);
    if (!c) return;
    const tx = c.tx, tz = c.tz;
    for (const sentido of [1, -1] as const) {
      // conductor que avanza con rumbo `sentido`·(tx, tz): su derecha es (-dz, dx) en el modelo; el poste queda en esa acera,
      // pasada la cebra (3 m + holgura) en su sentido de marcha
      const dx = tx * sentido, dz = tz * sentido;
      const rx = -dz, rz = dx;
      const ancho = rx * -tz + rz * tx >= 0 ? c.wa : c.wb;       // media calzada del lado de la derecha
      const lat = ancho + 0.8, avance = 2.5;
      const x = c.qx + rx * lat + dx * avance, z = c.qz + rz * lat + dz * avance;
      const base = ras.altura(x, z) ?? ras.alturaEje(c);
      est.caja(x, z, 1, 0, 0.18, 0.18, base, base + ALTO);                         // poste
      // cabeza: mira hacia atrás (el conductor viene de -d); se arma con la normal -d
      const cx = x - dx * 0.3, cz = z - dz * 0.3, yc = base + ALTO - CAJA_ALTO / 2;
      est.caja(cx, cz, dx, dz, 0.3, CAJA_ANCHO, yc - CAJA_ALTO / 2, yc + CAJA_ALTO / 2);
      // brazo corto hacia la cabeza (sobre el poste)
      est.caja((x + cx) / 2, (z + cz) / 2, dx, dz, 0.4, 0.1, base + ALTO - 0.15, base + ALTO - 0.05);
      // visera sobre cada foco (marca la forma del semáforo)
      for (let f = 0; f < 3; f++) {
        const yf = yc + CAJA_ALTO / 2 - 0.2 - f * 0.3;
        const px = cx - dx * 0.16, pz = cz - dz * 0.16;
        const g = new THREE.CircleGeometry(0.11, 12);
        g.rotateY(Math.atan2(-dx, -dz));            // el disco mira hacia -d (al conductor)
        g.translate(px, yf, pz);
        focos.push({ geo: g, semaforo: idx, color: f === 0 ? 2 : f === 1 ? 1 : 0 });
      }
    }
  });
  return { estructura: est.geometria(), focos };
}

/** Los colores de los tres focos y el apagado, para armar sus materiales. */
export const COLORES_FOCO = { encendido: COLOR_LUZ, apagado: APAGADA } as const;

// ── señales de pare y ceda el paso ─────────────────────────────────────────

export interface Senal { x: number; z: number; tx: number; tz: number; tipo: 'pare' | 'ceda'; }

function texturaSenal(tipo: 'pare' | 'ceda'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  x.clearRect(0, 0, 128, 128);
  if (tipo === 'pare') {
    x.fillStyle = '#ffffff';
    x.beginPath();
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; x.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); }
    x.fill();
    x.fillStyle = '#c4161c';
    x.beginPath();
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; x.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); }
    x.fill();
    x.fillStyle = '#ffffff';
    x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('PARE', 64, 66);
  } else {
    x.fillStyle = '#ffffff';
    x.beginPath(); x.moveTo(6, 16); x.lineTo(122, 16); x.lineTo(64, 120); x.closePath(); x.fill();
    x.strokeStyle = '#c4161c'; x.lineWidth = 12; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(16, 24); x.lineTo(112, 24); x.lineTo(64, 106); x.closePath(); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Postes y placas de las señales de pare y ceda el paso: placa de 0,75 m a 2,3 m, mirando al conductor que llega. */
export function senales(ras: Rasante, lista: Senal[]): { postes: THREE.BufferGeometry | null; placas: { tipo: 'pare' | 'ceda'; geo: THREE.BufferGeometry }[]; texturas: Record<'pare' | 'ceda', THREE.CanvasTexture> } {
  const postes = new Acum();
  const porTipo: Record<'pare' | 'ceda', Acum> = { pare: new Acum(), ceda: new Acum() };
  for (const s of lista) {
    const c = ras.consultar(s.x, s.z);
    if (!c) continue;
    // el conductor llega con rumbo (tx, tz) y ve la señal a su derecha (-tz, tx)
    const rx = -s.tz, rz = s.tx;
    const lado = (rx * -c.tz + rz * c.tx) >= 0 ? c.wa : c.wb;
    const x = s.x + rx * (lado + 0.7), z = s.z + rz * (lado + 0.7);
    const base = ras.altura(x, z) ?? ras.alturaEje(c);
    postes.caja(x, z, 1, 0, 0.08, 0.08, base, base + 2.3);
    const L = 0.375, yc = base + 2.0;
    // placa mirando hacia atrás: la normal es -(tx, tz); la cara frontal es la del orden antihorario visto desde el conductor
    const px = -s.tz, pz = s.tx;
    const A: V3 = [x - px * L, yc - L, z - pz * L], B: V3 = [x + px * L, yc - L, z + pz * L];
    const C: V3 = [x + px * L, yc + L, z + pz * L], D: V3 = [x - px * L, yc + L, z - pz * L];
    const e = 0.02;   // separación de la placa respecto al poste, hacia el conductor
    const sh = (p: V3): V3 => [p[0] - s.tx * e, p[1], p[2] - s.tz * e];
    porTipo[s.tipo].quad(sh(B), sh(A), sh(D), sh(C), [0, 0], [1, 0], [1, 1], [0, 1]);
  }
  const placas = (['pare', 'ceda'] as const).flatMap(tipo => { const g = porTipo[tipo].geometria(); return g ? [{ tipo, geo: g }] : []; });
  return { postes: postes.geometria(), placas, texturas: { pare: texturaSenal('pare'), ceda: texturaSenal('ceda') } };
}

/** Tramo con lo que hace falta para colocar señales: ver Rasante.consultar. */
export type { TramoRasante };
