// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
// Valores y funciones que comparten varias capas del mapa 3D (y el componente).
import * as THREE from 'three';

/** Exageración vertical del relieve. */
export const EXAGERACION = 1.6;
/** Separación entre los valores de rojo del mapa de identificadores (tolera el suavizado de bordes). */
export const SALTO_ID = 8;
/** Dirección del sol respecto del punto de mira (metros). */
export const SOL_DIRECCION = new THREE.Vector3(-9000, 11000, 7000);
/** ¿El punto cae dentro del polígono (xs, zs)? Trazado de rayo. */
export function puntoEnPoligono(x: number, z: number, xs: number[], zs: number[]): boolean {
  let dentro = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
    if ((zs[i] > z) !== (zs[j] > z) && x < (xs[j] - xs[i]) * (z - zs[i]) / (zs[j] - zs[i]) + xs[i]) dentro = !dentro;
  }
  return dentro;
}
/** Margen (radianes) respecto de mirar justo desde arriba; y la cámara nunca baja del nivel horizontal del mapa. */
export const LIMITE_POLAR = 0.03;
export const DIRECCIONES: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707],
];
/** Años que se listan en la ficha; con el deslizador se puede ir a cualquiera entre el primero y el último. */
export const ANIOS_POBLACION = [2018, 2025, 2030, 2035, 2042, 2050];
/**
 * Altura de las construcciones: pisos de 3 m reales × ESCALA_ALTURA, la misma para el catastro y el complemento. En planta todo es
 * real (huellas, calles, autos y personas: ESCALA_ACTIVOS = 1) y la altura también: un piso del catastro mide 3 m. Con 1,4 (hasta
 * 2026-12-01) una casa de 1 piso se veía de 4,2 m y las cuadras de casas bajas parecían de edificios.
 */
export const ESCALA_ALTURA = 1.0;
/** equipamientos sobre la calzada: holgura mínima (m) al borde, corrida máxima (m) y cuánto se pueden achicar (sitios fijos menos) */
export const DESPEJE = 0.3, DESPEJE_CORRIDA = 20, DESPEJE_MIN = 0.6, DESPEJE_MIN_FIJO = 0.8;
export const ALTO_PISO = 3;
/** lado (m) de las teselas en que se parten edificios, árboles y terreno para descartar lo que no se ve */
export const TESELA = 1500;
/** Ancho dibujado de las vías por clase (principal, local, sendero), en metros reales (sin dato de carriles; antes 34 y 13, de la escala 1,8). */
export const ANCHO_VIA = [9, 7, 3];
/** Los cauces se dibujan a su ancho real × este factor (el Río Medellín: 30 m → 66 m), con un mínimo para que se lean. */
export const FACTOR_ANCHO_CAUCE = 2.2;
/** vértices por corte del agua, la orilla y los halos de los cauces (siguen el terreno de orilla a orilla) */
export const COLUMNAS_CAUCE = 7;
/** m del modelo que va el agua sobre su terreno */
export const SOBRE_TERRENO_AGUA = 0.8;
export const ANCHO_MIN_CAUCE = 6;
/** Fábricas: separación mínima entre dos (m). Humo: bocanadas por chimenea, segundos por ciclo, altura de subida, deriva (m/s), radio de la aureola y opacidad. */
/** Etiquetas de los sectores del inventario de Corantioquia. */
export const SECTORES: Record<string, string> = {
  BAT: 'Alimentos y bebidas', TXT: 'Textiles', PCE: 'Plásticos y caucho', QMC: 'Química', ASF: 'Asfaltos y mezclas',
  MAD: 'Madera', MMC: 'Metalmecánica', PAP: 'Papel', CVL: 'Cerámica y arcilla', OTR: 'Otros',
};
/** Contaminantes que se muestran y su nombre. */
export const CONTAMINANTES: [string, string][] = [
  ['MP', 'Material particulado'], ['PM10', 'PM10'], ['PM2.5', 'PM2.5'], ['SO2', 'SO₂'], ['NO2', 'NO₂'],
  ['CO', 'CO'], ['COV', 'COV'], ['CH4', 'CH₄'], ['CO2', 'CO₂'],
];
/** En el tejido urbano los edificios quedan al menos a esta distancia (m) del borde de la calzada. */
export const MARGEN_VIA = 1.5;
/** Cuánto se levanta (metros del modelo) una vereda al elegirla; al pasar el cursor solo se le dibuja el borde. */
export const ALZA_ELEGIDA = 170;
/** Clases de tráfico (vehículos por día): color y grosor de la cinta sobre la vía. */
export const CLASES_TRAFICO = [
  { c: 'muy alto', nombre: 'Muy alto', nota: 'más de 10,000', color: '#d32f2f', radio: 5, lejos: 0.0026 },
  { c: 'alto', nombre: 'Alto', nota: '3,000 a 10,000', color: '#fb8c00', radio: 3.6, lejos: 0.0019 },
  { c: 'medio', nombre: 'Medio', nota: '1,000 a 3,000', color: '#fdd835', radio: 2.6, lejos: 0.0013 },
  { c: 'bajo', nombre: 'Bajo', nota: '300 a 1,000', color: '#c0ca33', radio: 1.8, lejos: 0.0008 },
  { c: 'muy bajo', nombre: 'Muy bajo', nota: 'menos de 300', color: '#66bb6a', radio: 1.2, lejos: 0.0004 },
] as const;
/** ¿El punto (x, z) cae dentro del polígono (lista de [x, z])? */
export function enPoligono(x: number, z: number, poly: number[][]): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) dentro = !dentro;
  }
  return dentro;
}
/**
 * Hace que un material engorde con la distancia a la cámara para que tuberías, conductores y torres se vean de lejos (a ~1,5 px de
 * radio): los vértices se separan de su eje a lo largo de la normal, o cada instancia crece sobre sí misma. De cerca no cambia nada.
 */
export function engrosar<M extends THREE.Material>(m: M, k: number, tope: number, instanciado = false): M {
  m.onBeforeCompile = sh => {
    const ref = instanciado ? 'instanceMatrix[3].xyz' : 'position';
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float dEngrosar = distance(cameraPosition, (modelMatrix * vec4(${ref}, 1.0)).xyz);
      ${instanciado ? `transformed *= 1.0 + min(dEngrosar * ${k.toFixed(5)}, ${tope.toFixed(1)});` : `transformed += normal * min(dEngrosar * ${k.toFixed(5)}, ${tope.toFixed(1)});`}`);
  };
  m.customProgramCacheKey = () => `engrosar-${k}-${tope}-${instanciado}`;
  return m;
}
/** Prisma de sección cuadrada entre dos puntos 3D: se agrega a los arreglos de una malla indexada (color opcional). */
export function prisma(a: THREE.Vector3, b: THREE.Vector3, r: number, pos: number[], idx: number[], col?: number[], c?: THREE.Color): void {
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
  const nx = L > 0.01 ? -dz / L : 1, nz = L > 0.01 ? dx / L : 0, base = pos.length / 3;
  for (const p of [a, b]) for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    pos.push(p.x + nx * u * r, p.y + v * r, p.z + nz * u * r);
    if (col && c) col.push(c.r, c.g, c.b);
  }
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    idx.push(base + k, base + 4 + k, base + 4 + k2, base + k, base + 4 + k2, base + k2);
  }
}
