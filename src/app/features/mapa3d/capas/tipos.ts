// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
// Tipos que comparten varias capas del mapa 3D (y el componente).
import * as THREE from 'three';
import { CategoriaServicio } from '../utils/aura';
import { CaucesPrecalculados } from '../utils/cauces-cintas';
import { SinIndustriasPrecalculado } from '../utils/sin-industrias';

/** bloque de árboles lejanos: una malla simple con todas sus teselas, y la esfera que la contiene */
export type BloqueArboles = { lejos: THREE.InstancedMesh; centro: THREE.Vector3; radio: number };
/** scripts/generar_vias_meta.py + generar_senalizacion.py: señales puntuales [tipo, lon·k, lat·k, rumbo°, origen] (tipo 0 cruce peatonal, 1 semáforo, 2 ceda, 3 pare, 4 paradero; origen 0 OSM, 1 supuesto). */
export interface Senales { k: number; s: number[][] }
/** scripts/generar_cercas.py: linderos de los predios urbanos (u) y rurales (r), como líneas abiertas. */
export interface Cercas { k: number; u: number[][]; r: number[][] }
/** scripts/estimar_trafico_vias.py: vehículos por día estimados en cada tramo (escenario medio y rango bajo–alto). */
export interface TraficoRed {
  anio: number; unidad: string; peaje: { obs: number };
  tramos: { id: string; t: string; vd: number; min: number; max: number; c: string; conf: string; dc: boolean; g: [number, number][] }[];
}
/** scripts/proyectar_trafico_trapiche.py: serie del peaje de calibración (su nombre en `peaje`), su modelo y los escenarios a 2035. */
export interface TraficoPeaje {
  peaje: string; lat: number; lon: number;
  base: { anio: number; tpd: number; pesados_pct: number };
  modelo: { crec_tendencia: number; validacion: { mape: number } };
  escenarios: Record<string, Record<string, { tpd: number; crec: number }>>;
}
/** scripts/generar_barrios.py: barrios del casco urbano (GeoJSON lon/lat). */
export interface Barrios {
  features: {
    geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };
    properties: { codigo: string; nombre: string | null; confianza: string; rotulo?: [number, number] };
  }[];
}
/** Datos horneados por scripts/generar_vias_edificios.py: enteros × k, primera pareja absoluta y el resto diferencias. */
export interface Compacto {
  k: number;
  v?: number[][];
  e?: number[][];
  /** catastro (scripts/generar_catastro_3d.py), alineados con `e`: pisos (0 = se desconoce), uso (0 residencial, 1 comercial, 2 industrial) y origen (0 catastro urbano, 1 catastro rural, 2 complemento de Overture/OSM) */
  p?: number[];
  u?: number[];
  r?: number[];
  /** catastro asentado (scripts/asentar_vias_edificios.py): piso de cada construcción, el nivel de la acera frente a ella (cm sobre el mínimo del relieve, sin exagerar), o null */
  n?: (number | null)[];
  /** catastro ordenado (scripts/ordenar_viviendas.py): acceso = muro × 1000 + posición de la puerta (0-99) × 10 + garaje (0/1), o -1 */
  a?: number[];
  /** muros de fachada (libres, no medianeras) como máscara de bits: bit i = muro del vértice i al i+1 */
  f?: number[];
  /** catastro (scripts/generar_catastro_3d.py): sótanos de cada construcción (NO_SOTANOS, hasta 2; 0 en el complemento) */
  s?: number[];
  /** catastro ordenado (scripts/precalcular_sin_industrias.py, T38): qué construcciones quita sinIndustrias y la firma de lo que usó */
  q?: SinIndustriasPrecalculado;
}
export interface GrupoCinta { pos: number[]; idx: number[]; ids: number[]; uv: number[]; pesos: number[]; }
/**
 * Superficie de las vías como una sola unión (scripts/generar_calzada.py): polígonos de calzada principal, local y acera
 * ([anillo exterior, huecos...], cada anillo [lon0, lat0, dlon, dlat, ...] × k) y, por fila de la rasante, los dm que se
 * recortan a su cinta al principio y al final en un cruce (null: la vía no entra en la unión y se dibuja como antes).
 */

/**
 * scripts/generar_cauces.py: c = cauces de OSM [ancho_m, i_nombre, x0, y0, dx, dy…], i = tramos del IGAC 1:100.000 que
 * OSM no tiene (mismo formato), t = entubados, l = lagos [i_nombre, …].
 */
export interface Cauces {
  k: number;
  n: string[];
  /** nombres deducidos de la red ("Afluente de …"); en los cauces, el código de nombre es -2 - índice */
  d?: string[];
  c: number[][];
  i?: number[][];
  t?: number[][];
  l?: number[][];
  /** consultas a la rasante ya resueltas (scripts/precalcular_cauces.mjs, utils/cauces-cintas.ts) */
  p?: CaucesPrecalculados;
}
/** Un río o quebrada seleccionable: todos sus tramos con el mismo nombre. */
export interface Rio {
  clave: string;
  nombre: string;
  /** ancho real o estimado, en metros */
  ancho: number;
  /** pares de vértices de la cinta de agua (cada par = un punto de la línea) */
  tramos: { ini: number; n: number }[];
  largo: number;
  ancla: [number, number];
  anclaLargo: number;
  /** todos sus tramos vienen del IGAC (no están en OpenStreetMap) */
  igac: boolean;
  /** el nombre se dedujo de la red ("Afluente de …"), no es un nombre oficial */
  derivado: boolean;
}
/** public/data/mapa/poblacion/veredas-<DANE>.geojson (scripts/generar_poblacion_veredas.py): solo se usan las propiedades. */
export interface PoblacionVeredas {
  metadata?: { fuente?: string; tipo?: string };
  features: { properties: { nombre: string; viv2018: number } & Record<string, number | string> }[];
}
/**
 * public/data/poblacion/<DANE>-edad.json (scripts/proyectar_poblacion_edad.py): personas por sexo y grupo de 5 años de
 * la cabecera y de cada vereda, año por año. Hasta `oficial_hasta` es la serie del DANE; después, extrapolación.
 */
export interface PoblacionEdad {
  metadata: { anios: number[]; oficial_hasta: number; grupos: string[]; metodo: string; fuente: string; referencia_2043_2050: string };
  zonas: {
    id: string; nombre: string; tipo: 'cabecera' | 'vereda';
    /** [año][grupo] */
    H: number[][]; M: number[][];
    indicadores: { edad_mediana: number; dependencia: number; envejecimiento: number }[];
  }[];
}
/** Población de una zona en un año por grupo de edad, con su peso y su cambio frente al primer año de la serie. */
export interface Piramide {
  anio: number; extrapolado: boolean;
  /** primer año de la serie, con el que se compara */
  base: number;
  total: number; hombres: number; mujeres: number;
  grupos: {
    nombre: string; rango: string; total: number; hombres: number; mujeres: number;
    /** % del total de la zona en el año */
    peso: number;
    /** % de cambio frente al año base (null si en el año base no había nadie) */
    cambio: number | null;
    /** anchos de la barra (en % del grupo más grande de toda la serie) y del contorno del año base */
    ah: number; am: number; base: number;
  }[];
  indicadores: { edad_mediana: number; dependencia: number; envejecimiento: number };
}
export interface Bocanada {
  sprite: THREE.Sprite;
  /** desplazamiento respecto del centro de la nube (m) */
  ox: number; oy: number; oz: number;
  tamano: number;
  opacidad: number;
  fase: number;
  giro: number;
  /** giro propio de partida (rad); se pierde a medida que el viento alinea la bocanada */
  rot0: number;
}
/** `tipo` = índice en FLOTA; `k` = su lugar dentro de las mallas instanciadas de ese tipo. */
/** Pose suavizada de un vehículo (`vivo` = ya tiene pose; se apaga al saltar de vía para que no barra el mapa) y su velocidad actual `vi`. */
export interface PoseAuto { px?: number; pz?: number; yaw?: number; vi?: number; vivo?: boolean; }
/** `ruta` = tramos (arista, sentido) que le faltan al campero de ruta; `central` = de cuál sale; `ida` = va hacia una vereda (si no, de vuelta a la central). */
export interface AutoRed extends PoseAuto { lider?: AutoRed; arista: number; s: number; i: number; dir: 1 | -1; v: number; carril: number; tipo: number; k: number; ruta?: [number, 1 | -1][]; central?: number; ida?: boolean; }
/** scripts/generar_infraestructura.py: líneas de alta tensión [kV, puntos], subestaciones [nombre, kV, polígono] y plantas [tipo, nombre, puntos] (OSM). */
/** scripts/generar_redes_agua.py: tuberías [tipo, diámetro mm, profundidad m, puntos, material, estado, nombre] y puntos [tipo, lon, lat, dato] de EPM. */
/** Tubería o línea eléctrica (polilínea 3D) o equipo (un punto) que se puede señalar y elegir como un río. */
export interface ElementoRed {
  nombre: string; detalle: string; pts: THREE.Vector3[]; radio: number;
  /** si es un edificio de servicios público: lleva pin en el mapa, dentro de su subtipo de la leyenda */
  pin?: { cat: CategoriaServicio; tipo: string; estado: string; fuente: string; aprox: boolean; alto: number };
}
/** A qué edificio señala un pin: un equipamiento, una fábrica o un edificio de servicios públicos. */
export type RefPin = { tipo: 'equip' | 'fabrica' | 'servicio'; i: number };
export interface RedesAgua { t: [string, number, number, [number, number][], string, string, string][]; p: [string, number, number, number][] }
/** scripts/generar_instalaciones_agua.py: [tipo, nombre, lon, lat, estado, radio m] ubicadas sobre el mapa del PBOT (± ~25 m). */
export type InstalacionAgua = [string, string, number, number, string, number];
export interface Infraestructura { lineas: [number, [number, number][], number?][]; subs: [string, number, [number, number][]][]; plantas: [string, string, [number, number][]][] }
export interface AjusteIndustria { lon: number; lat: number; yaw: number; largo: number; fondo: number; pisos: number; parque: string | null; poly: number[][] }
export interface FabricaMapa { x: number; z: number; lon: number; lat: number; n: string; datos: Industria; r: number; esc: number; parque: boolean; yaw: number; lider: boolean; cat?: AjusteIndustria }
export interface Industria {
  n: string; ciiu: number | null; c: string; dir?: string; lat: number; lon: number;
  fuentes?: number; combustibles?: string[]; equipos?: string[]; chimenea?: number | null; control?: string[];
  /** emisiones anuales estimadas (Mg/año) y flujos medidos en chimenea (kg/h), por contaminante */
  em?: Record<string, number>; kgh?: Record<string, number>;
}
/** Sección «Actividades» del panel de un espacio: las próximas y el enlace a su agenda completa. */
export interface FichaAgenda {
  espacio: string; total: number;
  items: { id: string; titulo: string; cuando: string; quien: string; cupos: string }[];
}
/** Proyección de población de una vereda en todos los años, para el panel de la zona elegida. */
export interface ProyeccionVereda {
  nombre: string; tipo: string;
  /** viv es null en la cabecera: allí se dibuja el catastro completo y no se estiman viviendas */
  anios: { anio: number; pob: number; viv: number | null; alto: number; actual: boolean; extrapolado: boolean }[];
  variacion: string; fuente: string;
  infra: InfraZona;
  piramide: Piramide | null;
  /** primer y último año de la serie, y último año oficial */
  rango: { desde: number; hasta: number; oficial: number } | null;
}
/** public/data/plan/<DANE>-zonas.json (scripts/plan_desarrollo/zonas_indicadores.py): indicadores del plan por vereda nombrada. */
export interface ProyectoZona {
  ip: string; indicador: string;
  /** id de la dependencia que lo reporta, y su nombre */
  dep: string | null; dep_nombre: string | null;
  pct: number | null; anio_pct: number | null;
  menciones: { anio: string; texto: string }[];
}
/** Infraestructura que cae dentro de una zona, agrupada por categoría (incluye las industrias). */
export interface InfraZona {
  total: number;
  grupos: { id: string; nombre: string; color: string; glifo: string; items: { n: string; ref: RefPin }[] }[];
}
export interface LuzAvion {
  sprite: THREE.Sprite;
  tipo: 'nav' | 'destello' | 'baliza';
  tam: number;
}
export interface Avion {
  grupo: THREE.Group;
  luces: LuzAvion[];
  /** punto de la recta (x, z) y su dirección unitaria; el avión recorre t ∈ [t0, t1] desde ese punto */
  x0: number; z0: number; dx: number; dz: number; t0: number; t1: number;
  y: number;
  /** la ruta en S: se aparta amp · sen(k · (t − t0)) a un lado de la recta, así que sale y llega sobre ella */
  amp: number; k: number;
}
export interface Nube {
  x: number; y: number; z: number;
  radio: number;
  /** 0 = recogida, 1 = deshecha por el viento (cambia suavemente) */
  dispersion: number;
  /** nivel de viento propio de este cúmulo (0–1) */
  nivel: number;
  bocanadas: Bocanada[];
}
