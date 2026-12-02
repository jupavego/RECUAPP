import * as THREE from 'three';

/**
 * Momentos del día del mapa 3D. Cada uno es solo un juego de números (dirección y color del sol, relleno del cielo y del
 * suelo, niebla, exposición, colores del cielo y de las nubes, brillo de las ventanas): cambiar de momento no añade
 * pasadas de render ni luces; mueve las mismas luces y repinta el mapa de sombras una vez.
 */
export type MomentoDia = 'dia' | 'atardecer' | 'noche' | 'amanecer';

export const MOMENTOS: readonly MomentoDia[] = ['dia', 'atardecer', 'noche', 'amanecer'];

export const NOMBRE_MOMENTO: Record<MomentoDia, string> = {
  dia: 'Día', atardecer: 'Atardecer', noche: 'Noche', amanecer: 'Amanecer',
};

export interface Ambiente {
  /** hacia dónde está el sol (o la luna) desde el centro del mapa, en metros; su largo es la distancia de la luz */
  sol: THREE.Vector3;
  colorSol: THREE.Color;
  intensidadSol: number;
  /** relleno: luz que baja del cielo y luz que rebota del suelo */
  hemiCielo: THREE.Color;
  hemiSuelo: THREE.Color;
  intensidadHemi: number;
  /** niebla mirando de espaldas al sol y mirando hacia él */
  niebla: THREE.Color;
  nieblaSol: THREE.Color;
  exposicion: number;
  /** cielo de fondo: horizonte, franja media, cénit, bajo el horizonte, halo del sol y cirros */
  horizonte: THREE.Color;
  medio: THREE.Color;
  cenit: THREE.Color;
  bajo: THREE.Color;
  halo: THREE.Color;
  cirros: THREE.Color;
  /** nubes: luz del sol que las atraviesa y luz ambiente abajo y arriba */
  nubeSol: THREE.Color;
  nubeBaja: THREE.Color;
  nubeAlta: THREE.Color;
  /** cuánto se oscurecen las sombras de las nubes sobre el terreno (1 = como de día) */
  sombraNubes: number;
  /** cuánta luz reciben, a mano, las cosas que se dibujan sin iluminación (vías, agua, bruma): 1 de día */
  sinLuz: number;
  /** brillo de ventanas y luces del pueblo (0 apagadas … 1 de noche) */
  ventanas: number;
  /** viñeta CSS: color de los bordes (rgb) y cuánto oscurece */
  vineta: [number, number, number];
  vinetaFuerza: number;
}

/** Dirección del sol a partir de su rumbo (grados desde el norte, hacia el este) y su altura sobre el horizonte. */
function direccion(rumbo: number, altura: number, largo = 16000): THREE.Vector3 {
  const r = THREE.MathUtils.degToRad(rumbo), a = THREE.MathUtils.degToRad(altura);
  // el norte es -z y el este +x
  return new THREE.Vector3(Math.sin(r) * Math.cos(a), Math.sin(a), -Math.cos(r) * Math.cos(a)).multiplyScalar(largo);
}

const c = (v: string | [number, number, number]) => Array.isArray(v) ? new THREE.Color(...v) : new THREE.Color(v);

export const AMBIENTES: Record<MomentoDia, Ambiente> = {
  // media tarde soleada: el sol del oeste-suroeste de siempre, algo más bajo (40°) para que las sombras se alarguen y el
  // relieve se lea; sol fuerte y cálido frente a un relleno más suave, para que se note el día despejado
  dia: {
    sol: direccion(232, 40), colorSol: c('#fff0d0'), intensidadSol: 3.3,
    hemiCielo: c('#cfe2f6'), hemiSuelo: c('#a29a68'), intensidadHemi: 1.35,
    niebla: c('#d4e4f2'), nieblaSol: c('#f2e8d4'), exposicion: 1.1,
    horizonte: c('#d9ebff'), medio: c([0.16, 0.55, 1.0]), cenit: c([0.03, 0.30, 0.82]), bajo: c([0.62, 0.74, 0.88]),
    halo: c([1.0, 0.95, 0.84]), cirros: c([1, 1, 1]),
    nubeSol: c([1.25, 1.22, 1.17]), nubeBaja: c([0.50, 0.60, 0.76]), nubeAlta: c([0.80, 0.88, 1.0]),
    sombraNubes: 1, sinLuz: 1, ventanas: 0, vineta: [14, 30, 46], vinetaFuerza: 1,
  },
  // sol bajo del oeste, dorado y casi rasante: el valle se tiñe de naranja y las laderas del este quedan en sombra
  atardecer: {
    sol: direccion(258, 8), colorSol: c('#ffa45c'), intensidadSol: 2.6,
    hemiCielo: c('#a3abd0'), hemiSuelo: c('#8c6c52'), intensidadHemi: 1.05,
    niebla: c('#d9c2b8'), nieblaSol: c('#ffb57a'), exposicion: 1.08,
    horizonte: c('#ffb98a'), medio: c([0.60, 0.52, 0.66]), cenit: c([0.16, 0.22, 0.48]), bajo: c([0.78, 0.62, 0.60]),
    halo: c([1.0, 0.62, 0.30]), cirros: c([1.0, 0.72, 0.58]),
    nubeSol: c([1.45, 0.86, 0.50]), nubeBaja: c([0.46, 0.38, 0.52]), nubeAlta: c([0.70, 0.60, 0.76]),
    sombraNubes: 0.6, sinLuz: 0.8, ventanas: 0.45, vineta: [40, 20, 30], vinetaFuerza: 1.15,
  },
  // luna alta del sureste, luz fría y tenue; lo que alumbra son las ventanas y las luces del pueblo
  noche: {
    sol: direccion(140, 48), colorSol: c('#9fb6ff'), intensidadSol: 0.42,
    hemiCielo: c('#34477a'), hemiSuelo: c('#151b22'), intensidadHemi: 0.75,
    niebla: c('#1b2740'), nieblaSol: c('#26334f'), exposicion: 1.0,
    horizonte: c('#22325a'), medio: c([0.07, 0.11, 0.26]), cenit: c([0.01, 0.02, 0.08]), bajo: c([0.08, 0.11, 0.18]),
    halo: c([0.30, 0.36, 0.50]), cirros: c([0.30, 0.36, 0.50]),
    nubeSol: c([0.36, 0.42, 0.60]), nubeBaja: c([0.07, 0.09, 0.15]), nubeAlta: c([0.12, 0.15, 0.25]),
    sombraNubes: 0.25, sinLuz: 0.2, ventanas: 1, vineta: [4, 8, 20], vinetaFuerza: 1.4,
  },
  // primer sol del este, rosado y bajo; bruma lila en el valle
  amanecer: {
    sol: direccion(78, 10), colorSol: c('#ffbd8a'), intensidadSol: 2.2,
    hemiCielo: c('#b9bfe0'), hemiSuelo: c('#8a7c6a'), intensidadHemi: 1.15,
    niebla: c('#e2d4d4'), nieblaSol: c('#ffcfa6'), exposicion: 1.05,
    horizonte: c('#ffd0ae'), medio: c([0.56, 0.62, 0.86]), cenit: c([0.20, 0.32, 0.64]), bajo: c([0.80, 0.70, 0.72]),
    halo: c([1.0, 0.74, 0.50]), cirros: c([1.0, 0.82, 0.74]),
    nubeSol: c([1.35, 0.98, 0.72]), nubeBaja: c([0.52, 0.50, 0.64]), nubeAlta: c([0.76, 0.74, 0.88]),
    sombraNubes: 0.7, sinLuz: 0.85, ventanas: 0.3, vineta: [36, 26, 46], vinetaFuerza: 1.1,
  },
};

/** Copia profunda de un ambiente (para tener uno "actual" que se va mezclando). */
export function clonarAmbiente(a: Ambiente): Ambiente {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) {
    o[k] = v instanceof THREE.Color || v instanceof THREE.Vector3 ? v.clone() : Array.isArray(v) ? [...v] : v;
  }
  return o as unknown as Ambiente;
}

/**
 * Deja en `out` la mezcla de `a` a `b` (t de 0 a 1). La dirección del sol se interpola por la esfera, para que pase por el
 * cielo y no por debajo del suelo.
 */
export function mezclarAmbiente(a: Ambiente, b: Ambiente, t: number, out: Ambiente): Ambiente {
  const o = out as unknown as Record<string, unknown>, A = a as unknown as Record<string, unknown>, B = b as unknown as Record<string, unknown>;
  for (const k of Object.keys(A)) {
    const va = A[k], vb = B[k];
    if (va instanceof THREE.Color) (o[k] as THREE.Color).copy(va).lerp(vb as THREE.Color, t);
    else if (va instanceof THREE.Vector3) {
      const la = va.length(), lb = (vb as THREE.Vector3).length();
      const da = va.clone().normalize(), db = (vb as THREE.Vector3).clone().normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(da, db);
      const qt = new THREE.Quaternion().slerp(q, t);
      const v = da.applyQuaternion(qt);
      // que el sol no baje del horizonte a mitad de camino
      if (v.y < 0.05) { v.y = 0.05; v.normalize(); }
      (o[k] as THREE.Vector3).copy(v).multiplyScalar(la + (lb - la) * t);
    } else if (Array.isArray(va)) (o[k] as number[]).forEach((_, i) => (o[k] as number[])[i] = va[i] + ((vb as number[])[i] - va[i]) * t);
    else if (typeof va === 'number') o[k] = va + ((vb as number) - va) * t;
  }
  return out;
}
