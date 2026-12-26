// Submódulo «Malla vial»: forma de public/data/mapa3d/malla-vial-<id>.json (scripts/generar_malla_vial.py) y lo que comparten
// el componente (listado) y la escena 3D.

export type Superficie = 'pavimentada' | 'afirmada' | 'sin_pavimentar' | 'huellas' | 'sin_dato';
export type ModoVias = 'real' | 'jer' | 'sup' | 'sen';

export interface Tramo {
  cod: string;
  /** índice en `zonas`; -1 sin barrio ni vereda */
  z: number;
  /** [x0, z0, x1, z1…] en metros del modelo (x al oriente, z al sur) */
  p: number[];
  /** longitud en metros */
  L: number;
  nom: string | null;
  /** jerarquía: 0 nacional o autopista, 1 secundaria o terciaria, 2 local, 3 sendero o camino */
  j: number;
  tipo: string;
  sup: Superficie;
  /** de dónde sale la superficie */
  fs: 'OSM' | 'IGAC' | 'foto' | null;
  sen: number;
  car: number;
  vmax: number;
  pte: number;
  /** solo está en la cartografía del IGAC */
  igac: number;
  /** ancho de calzada y de andén (m), casco urbano */
  w: number;
  an: number;
  u: number;
  /** vías con nombre con las que cruza en cada extremo */
  de: string | null;
  a: string | null;
  /** índices de los tramos que toca */
  v: number[];
  /** visto en una foto de calle, en un punto del tramo */
  obs?: { fecha: string; nota: string; anden?: boolean; lineas?: boolean };
}

export interface ZonaVial {
  /** b = barrio, v = vereda */
  t: 'b' | 'v';
  n: string;
  /** el nombre o el límite del barrio falta confirmarlo */
  medio: boolean;
  /** contornos [x0, z0, x1, z1…] */
  c: number[][];
  /** tramos que bordean o llegan a la zona sin ser de ella */
  borde: number[];
}

export interface MallaVial {
  /** [lon0, lat0, metros por grado de longitud, metros por grado de latitud] */
  geo: [number, number, number, number];
  zonas: ZonaVial[];
  tramos: Tramo[];
  /** Int16 en base64: [x, z, ancho·10, fondo·10, ángulo·1000, alto·10] por construcción */
  casas: string;
  /** [ancho_m, x0, z0, x1, z1…] */
  rios: number[][];
}

export const LEYENDAS: Record<ModoVias, [string, string][]> = {
  real: [['Asfalto', '#4a4f57'], ['Afirmado', '#a89878'], ['Tierra o huellas', '#97704a'], ['Andén', '#c9c6bd']],
  jer: [['Nacional o autopista', '#ff8a3d'], ['Secundaria o terciaria', '#ffd23f'], ['Calle o vía local', '#f4f7fb'], ['Sendero o camino', '#c9a877']],
  sup: [['Pavimentada', '#35c46a'], ['Afirmada', '#ffb020'], ['Sin pavimentar o huellas', '#d9623b'], ['Sin dato', '#aab4c0']],
  sen: [['Un solo sentido', '#4f9dff'], ['Doble o sin dato', '#f4f7fb']],
};

export const SUPERFICIES: Record<Superficie, string> = {
  pavimentada: 'Pavimentada', afirmada: 'Afirmada', sin_pavimentar: 'Sin pavimentar', huellas: 'Huellas (dos franjas)', sin_dato: 'Sin dato',
};

/** Superficie con la que se dibuja la «vía real»: el dato; donde falta, asfalto en el casco y vías principales y afirmado en veredas (supuesto). */
export function piso(t: Tramo): Superficie | 'sendero' {
  if (t.j === 3 && t.sup === 'sin_dato') return t.tipo === 'Camino' ? 'sin_pavimentar' : 'sendero';
  if (t.sup !== 'sin_dato') return t.sup;
  return t.u || t.j < 2 ? 'pavimentada' : 'afirmada';
}

const PISOS = { pavimentada: '#4a4f57', afirmada: '#a89878', sin_pavimentar: '#97704a', huellas: '#97704a', sendero: '#c2b79c', sin_dato: '#4a4f57' };

export function colorDe(t: Tramo, modo: ModoVias): string {
  switch (modo) {
    case 'real': return PISOS[piso(t)];
    case 'jer': return LEYENDAS.jer[t.j][1];
    case 'sup': return LEYENDAS.sup[{ pavimentada: 0, afirmada: 1, sin_pavimentar: 2, huellas: 2, sin_dato: 3 }[t.sup]][1];
    case 'sen': return LEYENDAS.sen[t.sen ? 0 : 1][1];
  }
}

export const nombreDe = (t: Tramo): string => t.nom || (t.j === 3 ? t.tipo : 'Vía sin nombre');

export const longitud = (m: number): string => m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} km`;

/** el punto (x, z) cae dentro de alguno de los contornos [x0, z0, x1, z1…] */
export function dentroDe(contornos: number[][], x: number, z: number): boolean {
  return contornos.some(p => {
    let si = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) si = !si;
    }
    return si;
  });
}

/** enlace al mapa de fotos de calle (Mapillary) centrado en la mitad del tramo */
export function fotoDeCalle(t: Tramo, geo: MallaVial['geo']): string {
  const p = t.p, largos: number[] = [];
  for (let i = 2; i < p.length; i += 2) largos.push(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  let resto = largos.reduce((a, b) => a + b, 0) / 2, k = 0;
  while (k < largos.length - 1 && resto > largos[k]) resto -= largos[k++];
  const f = resto / (largos[k] || 1), x = p[2 * k] + (p[2 * k + 2] - p[2 * k]) * f, z = p[2 * k + 1] + (p[2 * k + 3] - p[2 * k + 1]) * f;
  const [lon0, lat0, mLon, mLat] = geo;
  return `https://www.mapillary.com/app/?lat=${(lat0 - z / mLat).toFixed(6)}&lng=${(lon0 + x / mLon).toFixed(6)}&z=19`;
}
