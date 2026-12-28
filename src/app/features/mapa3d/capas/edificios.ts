// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import { PERIODO_CERCA, crearTexturaCercas, filaCerca } from '../utils/cercas';
import { FAMILIAS_FACHADA, FamiliaFachada, NEGOCIOS_ATLAS, PALETAS_ATLAS, celdaBahia, celdaLocal, crearAtlasFachadas, crearTexturaTeja } from '../utils/fachadas';
import * as THREE from 'three';
import { Firma, SinIndustriasPrecalculado, VERSION_SIN_INDUSTRIAS, comprimirQuitar, expandirQuitar, precalculoSinIndustrias } from '../utils/sin-industrias';
import { ALTO_PISO, ANCHO_VIA, ESCALA_ALTURA, EXAGERACION, MARGEN_VIA, enPoligono, puntoEnPoligono } from './comun';
import type { Cercas, Compacto, PoblacionVeredas } from './tipos';
import type { CapaVias } from './vias';
import type { CapaEquipamientos } from './equipamientos';
import type { CapaAmbiente } from './ambiente';
import type { CapaFichas } from './fichas';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';
import { sumarCarga } from '../utils/medir-carga';

/** Oclusión ambiental horneada al pie de los muros (factor de color a ras del suelo; 1 = sin oscurecer); en los edificios altos, menor. */
const AO_PIE = 0.66, AO_PIE_ALTO = 0.78;
const ALTO_ANTEPECHO = 0.8;
const MEMBRANAS = ['#7d8388', '#5f6469', '#8e8a84', '#6b6560', '#9aa0a5'].map(c => new THREE.Color(c));
const REMATE = new THREE.Color('#d9d5cc');
/** Detalle de la cubierta de las naves industriales: claraboyas, cumbreras de lámina y equipos. */
const CLARABOYA = new THREE.Color('#e4f1f7');
const CUMBRERA = new THREE.Color('#6d767e');
const EQUIPO_TECHO = new THREE.Color('#c3cacf');
const EQUIPO_LADO = new THREE.Color('#9aa2a9');
const PORTON = new THREE.Color('#4f5862');
const MARCO_PORTON = new THREE.Color('#2f353b');
const CONCRETO_PATIO = ['#9a9d9f', '#8f9396', '#a3a5a4'].map(c => new THREE.Color(c));
const RAYA_MUELLE = new THREE.Color('#e9e7df');
const CAJA_CAMION = new THREE.Color('#e8eaec');
const CHASIS = new THREE.Color('#2b2f33');
const CABINAS = ['#c0392b', '#2e6fb5', '#f0f0ee', '#2f8f5b', '#e0a31f'].map(c => new THREE.Color(c));
const CONTENEDORES = ['#a8442f', '#2f5f8f', '#3f7d5a', '#c98a2b', '#8a8f94'].map(c => new THREE.Color(c));
const TINACO_NEGRO = new THREE.Color('#1d1f22'), TINACO_AZUL = new THREE.Color('#2f6f9f');
/** Margen (+15 %) sobre las viviendas estimadas por vereda: solo cambia cuántas se dibujan; los datos no se alteran. */
const FACTOR_VIVIENDAS = 1.15;
/** Huellas (m²) que cuentan como vivienda; las menores son casetas y las mayores, bodegas, que se dejan tal cual. */
const AREA_VIVIENDA: [number, number] = [30, 250];

/** T42 · Versión del precálculo de años (subirla si cambia la regla de `clasificar`). */
export const VERSION_ANIOS = 1;
/** data/mapa3d/teselas/anios.json: lo que decide qué construcciones van en cada año, por índice en `edificiosBase`. */
export interface AniosPrecalculados {
  version: number;
  /** huella del catastro (VERSIONES_DATOS) con la que se calculó */
  catastro: string;
  /** construcciones en `edificiosBase` (el catastro sin industrias) */
  base: number;
  veredas: { id: number; nombre: string | null; chicas: number[]; candidatas: number[] }[];
}
/** Una huella rural de este tamaño (m²) o mayor, de uno o dos pisos y sin otro uso, es una bodega: cubierta de lámina en vez de teja. */
const AREA_BODEGA = 350;
/** Pared bajo el piso de una casa en ladera (contención entre la acera y el terreno más bajo): piedra oscura, para que no se lea como un piso más. */
const ZOCALO = new THREE.Color('#5f5a52');
/** desnivel (m) entre el piso y el terreno más bajo de la huella desde el que se pinta el zócalo */
const ZOCALO_MIN = 0.4;
/** desnivel (m en el mapa) bajo el piso que hace falta para que un sótano del catastro se vea como un piso con ventanas */
const SOTANO_MIN = 2.4;
/** Cuánto puede quedar el piso de una casa sobre el punto más alto de su huella (m en pantalla; una acera con bordillo da ~0,4). */
const TOPE_PISO_SOBRE_TERRENO = 1.5;
/** fachadas detalladas: lado (m) de la tesela, distancia de la cámara a la que se dibujan, ancho de un hueco y lado mínimo */
const TESELA_FACHADA = 400;
const DISTANCIA_FACHADA = 900;
const ANCHO_BAHIA = 4.4;
const LARGO_FACHADA_MIN = 5;
/** con el catastro ordenado: cuántos muros libres de una construcción llevan fachada, como mucho */
const LADOS_LIBRES_MAX = 3;
/** muro libre sin puerta más corto que esto queda liso (la puerta va aunque su muro sea corto) */
const LARGO_LIBRE_MIN = 3;
const PALETAS_COLOR = PALETAS_ATLAS.map(p => new THREE.Color(p.pared));
/** Alrededor del centro histórico (m; «centroHistorico» de sitios-<municipio>.json) las casas de 1 y 2 pisos son casonas coloniales: cal blanca y madera ocre. */
const RADIO_COLONIAL = 230;
/**
 * Mezcla de familias de fachada por clase de construcción del catastro: [familia, peso]. Sale de lo que se ve en Girardota: en el
 * barrio, casas pintadas de colores con mucho ladrillo a la vista y algo de casa moderna; en el campo, casas de finca y ladrillo.
 */
const MEZCLAS: Record<string, [FamiliaFachada, number][]> = {
  colonial: [['colonial', 7], ['tradicional', 3]],
  casa: [['tradicional', 5], ['ladrillo', 3], ['moderna', 1.5], ['urbana', 0.5]],
  tresPisos: [['ladrillo', 4], ['tradicional', 3], ['urbana', 2], ['moderna', 1]],
  edificio: [['urbana', 5], ['moderna', 4], ['ladrillo', 1]],
  torre: [['moderna', 6], ['urbana', 4]],
  comercio: [['tradicional', 4], ['urbana', 4], ['moderna', 2]],
  rural: [['campestre', 5], ['ladrillo', 3], ['tradicional', 2]],
  conjunto: [['moderna', 5], ['tradicional', 3], ['ladrillo', 2]],
};
/** Elige una paleta del atlas: la familia según la mezcla y, dentro de ella, la paleta, con dos números al azar en [0, 1). */
function paletaDe(mezcla: [FamiliaFachada, number][], r1: number, r2: number): number {
  const total = mezcla.reduce((s, [, w]) => s + w, 0);
  let x = r1 * total;
  for (const [f, w] of mezcla) {
    if ((x -= w) < 0) { const ps = FAMILIAS_FACHADA[f]; return ps[Math.floor(r2 * ps.length)]; }
  }
  const ps = FAMILIAS_FACHADA[mezcla[0][0]];
  return ps[0];
}
/** Número al azar estable en [0, 1) a partir de un entero y una sal. */
const aleatorio = (n: number, sal: number): number => ((((n + 1) * 2654435761) ^ (sal * 40503)) >>> 0) % 10007 / 10007;
interface LadoFachada { i: number; j: number; x0: number; z0: number; dx: number; dz: number; nx: number; nz: number; largo: number }
interface TeselaCerca { pos: number[]; uv: number[]; col: number[]; idx: number[]; ids: number[]; pesos: number[]; sx: number; sz: number; k: number; urbano: boolean }
/** lado (m) de las teselas de cercas y distancia de la cámara a la que se dibujan (urbanas y rurales) */
const TESELA_CERCA = 500;
const DISTANCIA_CERCA_URBANA = 1000;
const DISTANCIA_CERCA_RURAL = 700;
const CERCA_BLANCO = new THREE.Color('#ffffff');
const CERCA_COLORES = ['#ffffff', '#f6e3b0', '#bcd7e6', '#cfe3c0', '#f0c9b8', '#d8d2c8'].map(c => new THREE.Color(c));
/** metros de techo que cubre una repetición de la textura de teja */
const ESCALA_TEJA = 3;
interface TeselaTeja { pos: number[]; uv: number[]; col: number[]; idx: number[]; ids: number[]; pesos: number[]; ras: number[] }
interface PendienteFachada { lado: LadoFachada; a: [number, number]; c: [number, number]; b: { n: number; hash: number; pisos: number; uso: number; pal: number; vari: number; garaje: number; puerta: number; suelo: number; techo: number; id: number; peso: number; rasgo: number } }
interface TeselaFachada { pos: number[]; uv: number[]; nor: number[]; col: number[]; luz: number[]; idx: number[]; ids: number[]; pesos: number[]; ras: number[]; sx: number; sz: number; k: number }
/** Tejido urbano (se contrasta con la foto satelital): celdas de CELDA_URBANA m y mínimo de edificios en la celda y sus 8 vecinas. */
const CELDA_URBANA = 40, MIN_URBANO = 20;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoEdificios = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'acolchar' | 'alto' | 'alturaEn' | 'alturaSuelo' | 'alzado' | 'ambiente' | 'ancho' | 'atlasFachadas' | 
  'avanzar' | 'cajasViv' | 'camara' | 'capaAmbiente' | 'capaEquipamientos' | 'capaFichas' | 'capaVias' | 'capas' | 
  'capasEdificios' | 'ceder' | 'claveTesela' | 'datosPorVereda' | 'desdeDeltas' | 'destruido' | 'edificiosBase' | 
  'enCapa' | 'equipamientos' | 'fabricas' | 'huellasSub' | 'idEn' | 'lat0' | 'ligero' | 'lon0' | 'mLat' | 'mLon' | 'perfil' | 
  'mallasCercas' | 'mallasEdificios' | 'mallasFachadas' | 'matCercas' | 'matFachadas' | 'matTejado' | 'pesoBorde' | 
  'piezas' | 'poblacion' | 'progreso' | 'rasante' | 'registrarCapa' | 'sitios' | 'tanques' | 'texCercas' | 'uAtlasNoche' | 
  'uVentanas'>;

/**
 * T19 · Edificios del catastro: las casas por tandas, ajustadas a la población del año elegido, con sus fachadas por lotes y las cercas de los predios; el filtro de las construcciones que reemplazan las industrias (T38) y la densidad urbana.
 */
export class CapaEdificios {
  constructor(private readonly c: EntornoEdificios) {}

  private trabajoFachadas = 0;
  private readonly celdasUrbanas = new Map<number, number>();
  /**
   * T41 · Solo con ?tiles=volcar: cada vértice de edificios, tejados y fachadas lleva el índice de su construcción en
   * `edificiosBase` (atributo `_rasgo`, el rasgo de las teselas) y se anota el techo de cada una (las cajas de la cámara y
   * de las luces de noche se rehacen con él sin armar mallas). Sin volcado es null y nada cambia.
   */
  volcado: { techos: Float32Array } | null = null;

  /**
   * Deja en cada vereda tantas viviendas como le corresponden por población: las viviendas del Censo 2018 llevadas
   * al año elegido con la proyección de la vereda. Se eligen huellas de vivienda al azar (siempre las mismas); las
   * casetas se quitan y las bodegas y demás edificios grandes se conservan. Fuera de las veredas no se toca nada.
   */
  private ajustarAPoblacion(edificios: number[][], k: number, datos: PoblacionVeredas, anio: number, origen?: number[]): Set<number> {
    const cupo = this.cuposDelAnio(datos, anio);
    const quitar = new Set<number>();
    for (const [id, g] of this.clasificar(edificios, k, origen)) {
      if (!cupo.has(id)) continue;
      for (const n of g.chicas) quitar.add(n);
      for (const n of g.candidatas.slice(cupo.get(id)!)) quitar.add(n);
    }
    return quitar;
  }

  /** Cupo de viviendas de cada vereda (índice en `piezas`) en el año; deja la estimación de la ficha en `datosPorVereda`. */
  private cuposDelAnio(datos: PoblacionVeredas, anio: number): Map<number, number> {
    const norma = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const cupo = new Map<number, number>();
    this.c.datosPorVereda.clear();
    for (const f of datos.features) {
      const p = f.properties, id = this.c.piezas.findIndex(z => z.zona.t === 'VE' && norma(z.zona.n) === norma(p.nombre));
      // con la proyección por edad, la población es la de toda la vereda (rural disperso y centros poblados) y las
      // viviendas del censo crecen al mismo ritmo; si no está, la serie vieja de rural disperso
      const ze = this.c.capaFichas.zonaEdad(p.nombre, 'vereda');
      const actual = ze ? this.c.capaFichas.totalEdad(ze, anio) : Number(p[`pob${anio}`]);
      const base = ze ? this.c.capaFichas.totalEdad(ze, 2018) : Number(p['pob2018']);
      if (id < 0 || !(base > 0) || !Number.isFinite(actual)) continue;
      const estimadas = Math.round(p.viv2018 * actual / base);
      cupo.set(id, Math.round(estimadas * FACTOR_VIVIENDAS));
      this.c.datosPorVereda.set(id, { pob: actual, viv: estimadas });   // la ficha muestra la estimación, sin el margen
    }
    return cupo;
  }

  /**
   * Lo que no depende del año: por vereda (índice en `piezas`), las construcciones demasiado chicas para ser vivienda (se
   * quitan si la vereda tiene cupo) y las candidatas en el orden fijo del sorteo (se dibujan las primeras del cupo). Lo
   * demás (catastro urbano real, tejido urbano denso, bodegas y edificios grandes, fuera de las veredas) va siempre.
   */
  private clasificar(edificios: number[][], k: number, origen?: number[]): Map<number, { chicas: number[]; candidatas: number[] }> {
    if (this.clasificacion?.de === edificios) return this.clasificacion.grupos;
    const grupos = new Map<number, { chicas: number[]; orden: [number, number][] }>();   // vereda → chicas y [orden aleatorio, índice]
    edificios.forEach((e, n) => {
      if (origen?.[n] === 0) return;   // el catastro urbano es la ciudad real: se dibuja completo
      const anillo = this.c.desdeDeltas(e, k, 1);
      if (anillo.length < 3) return;
      const lon = anillo.reduce((a, q) => a + q[0], 0) / anillo.length, lat = anillo.reduce((a, q) => a + q[1], 0) / anillo.length;
      const id = this.c.idEn(lon, lat);
      if (this.esUrbano(lon, lat)) return;   // el tejido urbano denso se dibuja completo
      const doble = anillo.reduce((a, q, i) => { const r = anillo[(i + 1) % anillo.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0);
      const area = Math.abs(doble) / 2 * this.c.mLon * this.c.mLat;
      const g = grupos.get(id) ?? grupos.set(id, { chicas: [], orden: [] }).get(id)!;
      if (area < AREA_VIVIENDA[0]) g.chicas.push(n);
      else if (area <= AREA_VIVIENDA[1]) g.orden.push([(((n + 1) * 2654435761) >>> 0) % 1000003, n]);
    });
    const salida = new Map<number, { chicas: number[]; candidatas: number[] }>();
    for (const [id, g] of grupos) {
      g.orden.sort((a, b) => a[0] - b[0]);
      salida.set(id, { chicas: g.chicas, candidatas: g.orden.map(o => o[1]) });
    }
    this.clasificacion = { de: edificios, grupos: salida };
    return salida;
  }
  private clasificacion: { de: number[][]; grupos: Map<number, { chicas: number[]; candidatas: number[] }> } | null = null;

  /**
   * T42 · Qué construcciones van en cada año sin bajar el catastro (data/mapa3d/teselas/anios.json, que deja
   * scripts/precalcular_anios.py con `?precalcular=anios`). Lo pone el mapa si el precálculo casa con el catastro y los
   * nombres de las veredas; si no, el mapa baja el catastro y lo calcula como siempre.
   */
  aniosPrecalculados: AniosPrecalculados | null = null;

  /** `?precalcular=anios`: la clasificación del catastro ya filtrado, con el nombre de cada vereda para comprobarla al cargar. */
  precalculoAnios(): Omit<AniosPrecalculados, 'catastro'> | null {
    const base = this.c.edificiosBase;
    if (!base?.e) return null;
    const veredas = [...this.clasificar(base.e, base.k, base.r)].sort((a, b) => a[0] - b[0])
      .map(([id, g]) => ({ id, nombre: this.c.piezas[id]?.zona.n ?? null, chicas: g.chicas, candidatas: g.candidatas }));
    return { version: VERSION_ANIOS, base: base.e.length, veredas };
  }

  /** ¿Sirve el precálculo con estas veredas? null si sí; si no, el motivo. */
  motivoAnios(a: AniosPrecalculados | null, versionCatastro: string | undefined): string | null {
    if (!a) return 'sin precálculo de años';
    if (a.version !== VERSION_ANIOS) return 'versión del precálculo de años';
    if (versionCatastro && a.catastro !== versionCatastro) return 'el catastro cambió después del precálculo de años';
    for (const v of a.veredas) if ((this.c.piezas[v.id]?.zona.n ?? null) !== v.nombre) return `la vereda ${v.id} ya no es «${v.nombre}»`;
    return null;
  }

  /** Lo mismo que `indicesParaAnio` sin el catastro, con el precálculo. */
  private indicesDesdePrecalculo(a: AniosPrecalculados, anio: number): number[] {
    if (!this.c.poblacion) return Array.from({ length: a.base }, (_, n) => n);
    const cupo = this.cuposDelAnio(this.c.poblacion, anio);
    const quitar = new Uint8Array(a.base);
    for (const v of a.veredas) {
      if (!cupo.has(v.id)) continue;
      for (const n of v.chicas) quitar[n] = 1;
      for (let i = cupo.get(v.id)!; i < v.candidatas.length; i++) quitar[v.candidatas[i]] = 1;
    }
    const out: number[] = [];
    for (let n = 0; n < a.base; n++) if (!quitar[n]) out.push(n);
    return out;
  }

  /** Edificios del año elegido (los originales si no hay datos de población). */
  edificiosParaAnio(anio: number): Compacto | null {
    const base = this.c.edificiosBase;
    if (!base?.e || !this.c.poblacion) return base;
    const quitar = this.ajustarAPoblacion(base.e, base.k, this.c.poblacion, anio, base.r);
    const sin = <T>(a?: T[]) => a?.filter((_, n) => !quitar.has(n));
    return { ...base, e: sin(base.e), p: sin(base.p), u: sin(base.u), r: sin(base.r), n: sin(base.n), a: sin(base.a), f: sin(base.f), s: sin(base.s) };
  }

  /** T41 · Índices en `edificiosBase` de las construcciones que se dibujan en el año (en orden), o null sin catastro. */
  indicesParaAnio(anio: number): number[] | null {
    const base = this.c.edificiosBase;
    // T42: con teselas el catastro no se baja al abrir; el año sale del precálculo
    if (!base?.e) return this.aniosPrecalculados ? this.indicesDesdePrecalculo(this.aniosPrecalculados, anio) : null;
    if (!this.c.poblacion) return base.e.map((_, n) => n);
    const quitar = this.ajustarAPoblacion(base.e, base.k, this.c.poblacion, anio, base.r);
    return base.e.flatMap((_, n) => (quitar.has(n) ? [] : [n]));
  }

  /**
   * T41 · Las construcciones de `edificiosBase` en el orden pedido, con su índice de origen en `b`. Con el orden del año
   * inicial primero, el índice de cada una (del que salen sus colores y su fachada) es el mismo que hoy en ese año.
   */
  compactoDe(indices: number[]): Compacto & { b: number[] } {
    const base = this.c.edificiosBase!;
    const tomar = <T>(a?: T[]) => a && indices.map(n => a[n]);
    return { ...base, e: tomar(base.e), p: tomar(base.p), u: tomar(base.u), r: tomar(base.r), n: tomar(base.n), a: tomar(base.a), f: tomar(base.f), s: tomar(base.s), b: indices };
  }

  /**
   * T41 (?tiles=1) · Las cajas de las construcciones del año (choque de la cámara y del carro, luces de noche) sin armar
   * mallas: el contorno sale de los datos y el techo, del que anotó el generador de teselas (el mismo que calcula
   * `edificiosPorTandas`). `techos` va por índice en `edificiosBase`.
   */
  cajasDesdeTechos(indices: number[], techos: ArrayLike<number | null>): void {
    const base = this.c.edificiosBase;
    this.c.cajasViv.clear();
    if (!base?.e) return;
    for (const b of indices) {
      const techo = techos[b];
      if (techo == null) continue;
      const ring = this.c.desdeDeltas(base.e[b], base.k, 1);
      if (ring.length < 3) continue;
      const xs = ring.map(q => this.c.aX(q[0])), zs = ring.map(q => this.c.aZ(q[1]));
      const cLon = ring.reduce((a, q) => a + q[0], 0) / ring.length, cLat = ring.reduce((a, q) => a + q[1], 0) / ring.length;
      const clave = this.c.claveTesela(this.c.aX(cLon), this.c.aZ(cLat));
      (this.c.cajasViv.get(clave) ?? this.c.cajasViv.set(clave, []).get(clave)!).push({
        x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), top: techo, id: this.c.idEn(cLon, cLat), poli: xs.flatMap((x, i) => [x, zs[i]]),
      });
    }
  }

  /** Huellas extruidas. Las alturas casi nunca vienen en los datos: se estiman entre 4,5 y 8,5 m. */
  construirEdificios(d: Compacto): void {
    for (const _ of this.edificiosPorTandas(d)) { /* de corrido: así se rehace al cambiar de año */ }
  }

  /** Lo mismo, pero cediendo el hilo entre tandas: al abrir el mapa son miles de huellas y de corrido congelaban la página. */
  async construirEdificiosEnTandas(d: Compacto): Promise<void> {
    const g = this.edificiosPorTandas(d);
    // cada tanda sube el avance un punto (80 → 89): el total de tandas no se conoce de antemano
    while (!g.next().done) { this.c.avanzar(Math.min(89, this.c.progreso() + 1)); if (await this.c.ceder()) return; }
  }

  private *edificiosPorTandas(d: Compacto): Generator<void, void, void> {
    const PAREDES = ['#f3e8d6', '#efe0c9', '#f6f0e6', '#ead7bd'].map(c => new THREE.Color(c));
    const TECHOS = ['#c8704f', '#b9825f', '#d6cfc0', '#a3a9ae', '#c98f6a'].map(c => new THREE.Color(c));
    // viviendas de la región: ladrillo de barro con techo a dos aguas de teja de barro; en el casco urbano, edificios de varios pisos pintados
    const LADRILLOS = ['#b9603e', '#a9532f', '#c26a45', '#b25a3a'].map(c => new THREE.Color(c));
    const TEJAS = ['#9e4527', '#b0552f', '#c6683c'].map(c => new THREE.Color(c));
    const URBANOS = ['#efe6d2', '#e4d3b4', '#d9e2e8', '#e9d2cf', '#cfd9c9'].map(c => new THREE.Color(c));
    const LOSA = new THREE.Color('#8e959c');
    // catastro: bodegas e industrias de cubierta metálica; locales y edificios comerciales en tonos sobrios
    const BODEGAS = ['#c9cdd0', '#d9d6cf', '#cfd8de', '#e1e4e7'].map(c => new THREE.Color(c));
    const CUBIERTAS = ['#7f878e', '#aab2b8', '#8e9aa4', '#dfe3e6', '#b9c0c6'].map(c => new THREE.Color(c));    // lámina galvanizada, gris y blanca como en los parques reales
    const COMERCIALES = ['#f3e3c3', '#e9d8b8', '#d9e4ea', '#f1d9c4'].map(c => new THREE.Color(c));
    // una malla por tesela: así la GPU descarta las que quedan fuera de cámara y solo proyectan sombra las del recuadro de la luz
    type Tesela = { pos: number[]; col: number[]; idx: number[]; ids: number[]; pesos: number[]; ras: number[] };
    const teselas = new Map<number, Tesela>();
    const pendientes: PendienteFachada[] = [];
    const tejas = new Map<number, TeselaTeja>();
    const ROJIZOS = new Set([...TEJAS, TECHOS[0], TECHOS[1], TECHOS[4]]);
    this.c.cajasViv.clear();
    const unEdificio = (e: NonNullable<Compacto['e']>[number], n: number): void => {
      const ring = this.c.desdeDeltas(e, d.k, 1);
      if (ring.length < 3) return;
      const hash = (((n + 1) * 2654435761) >>> 0) % 1000 / 1000;
      const rasgo = (d as { b?: number[] }).b?.[n] ?? n;
      const xs = ring.map(q => this.c.aX(q[0])), zs = ring.map(q => this.c.aZ(q[1]));
      const cLon = ring.reduce((a, q) => a + q[0], 0) / ring.length, cLat = ring.reduce((a, q) => a + q[1], 0) / ring.length;
      const id = this.c.idEn(cLon, cLat);
      const doble = ring.reduce((a, q, i) => { const r = ring[(i + 1) % ring.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0);
      const area = Math.abs(doble) / 2 * this.c.mLon * this.c.mLat;
      // tejido urbano: casas de 1 a 3 pisos con teja; los predios grandes o algunos al azar son edificios de 3 a 5 pisos
      // catastro: pisos, uso y origen reales; el complemento (Overture/OSM) se estima como siempre
      const pisos = d.p?.[n] ?? 0, uso = d.u?.[n] ?? 0, real = pisos > 0;
      const denso = real ? d.r?.[n] === 0 : this.esUrbano(cLon, cLat);
      // bodegas: uso industrial, o una huella rural grande de uno o dos pisos sin otro uso (hileras de módulos de los parques industriales, galpones)
      const industria = real && (uso === 2 || (uso === 0 && d.r?.[n] === 1 && area >= AREA_BODEGA && pisos <= 2));
      // hileras de casas adosadas de las urbanizaciones (propiedad horizontal) que el catastro no trae: complemento de 2 pisos, siempre con teja
      const hilera = real && d.r?.[n] === 2;
      const urbano = real ? !hilera && !industria && (pisos >= 4 || area > 900 || (uso === 1 && area > 400))
        : denso && (area > AREA_VIVIENDA[1] || (area > 120 && hash > 0.85));
      const casa = real ? hilera || (!urbano && !industria && area <= 400) : area <= AREA_VIVIENDA[1] && !urbano;
      // complemento sin pisos: en el casco solo el catastro dice qué es alto (decisión del usuario, 2026-12-01), así que lo que el
      // catastro no trae va de 1 a 2 pisos, como la mayoría del casco; en el campo, los que da su altura (o 1-2)
      const pisosEst = real ? pisos : denso ? 1 + Math.floor(hash * 2) : Math.max(1, Math.min(2, Math.round((e[0] || 4.5 + hash * 4) / ALTO_PISO)));
      const h = (real ? e[0] : pisosEst * ALTO_PISO) * ESCALA_ALTURA;
      // piso: el nivel de la acera frente a la casa (catastro asentado), para que la puerta quede al ras de la calle y no tapada;
      // sin él, el terreno en el punto de la puerta (scripts/ordenar_viviendas.py): antes era el punto más bajo de la huella y, en
      // ladera, la casa quedaba hundida y la puerta por debajo de la vía. Sin acera ni puerta, el punto más bajo. Las paredes bajan
      // siempre hasta 4 m bajo el terreno más bajo (zócalo en ladera).
      const hsHuella = ring.map(q => this.c.alturaEn(q[0], q[1]));
      const bajo = Math.min(...hsHuella), cima = Math.max(...hsHuella);
      const acc = d.a?.[n] ?? -1, mascara = d.f?.[n];
      const nivel = d.n?.[n];
      let piso = bajo, pisoFijo = nivel != null;
      if (nivel != null) piso = nivel / 100 * EXAGERACION;
      else if (acc >= 0) {
        const i = Math.floor(acc / 1000) % ring.length, j = (i + 1) % ring.length, t = Math.floor(acc / 10) % 100 / 100;
        piso = this.c.alturaEn(ring[i][0] + (ring[j][0] - ring[i][0]) * t, ring[i][1] + (ring[j][1] - ring[i][1]) * t) + 0.05;
        pisoFijo = true;
      }
      // la acera más cercana puede quedar muy por encima de la casa (la vía va por la cresta y la casa en la pendiente de abajo): sin tope, la casa
      // flotaba sobre un muro de hasta decenas de metros. El piso nunca pasa de TOPE_PISO_SOBRE_TERRENO sobre el punto más alto de su huella.
      if (piso > cima + TOPE_PISO_SOBRE_TERRENO) piso = cima + 0.3;
      // sótanos del catastro que se ven: en ladera, los pisos enteros que caben entre el piso y el terreno más bajo
      const sotanos = Math.min(d.s?.[n] ?? 0, Math.floor((piso - bajo) / SOTANO_MIN));
      const suelo = Math.min(bajo, piso) - 4, techo = piso + h;
      const peso = id >= 0 ? this.c.pesoBorde(cLon, cLat, id) : 0;
      let pared = industria ? BODEGAS[n % BODEGAS.length] : real && uso === 1 && !casa ? COMERCIALES[n % COMERCIALES.length] : urbano ? URBANOS[n % URBANOS.length] : casa ? (denso && n % 2 ? URBANOS[n % URBANOS.length] : LADRILLOS[n % LADRILLOS.length]) : PAREDES[n % PAREDES.length];
      const tejado = industria ? CUBIERTAS[(n * 5 + Math.floor(hash * 7)) % CUBIERTAS.length] : urbano ? LOSA : casa ? TEJAS[n % TEJAS.length] : TECHOS[(n * 7 + Math.floor(hash * 10)) % TECHOS.length];
      // fachada con ventanas, puertas, balcones o letrero en las construcciones del catastro (urbano y rural) y en las casas del complemento
      // (Overture/OSM). Con el catastro ordenado (scripts/ordenar_viviendas.py) va en los muros libres —las medianeras quedan lisas— y la
      // puerta en el muro y el punto que dan a la vía; sin él, en los dos lados más largos. La paleta sale de la clase de construcción (MEZCLAS).
      const origen = d.r?.[n];
      const muroPuerta = acc >= 0 ? Math.floor(acc / 1000) : -1;
      const lados = industria || !(real || (casa && area >= 30)) ? []
        : mascara != null ? this.ladosLibres(xs, zs, mascara, muroPuerta) : this.ladosDeFachada(xs, zs);
      if (lados.length) {
        const pf = Math.max(1, real ? Math.round(e[0] / ALTO_PISO) || pisos : pisosEst);
        const centro = this.c.sitios.centroHistorico;
        const dParque = centro ? Math.hypot((cLon - centro.lng) * this.c.mLon, (cLat - centro.lat) * this.c.mLat) : Infinity;
        const clase = origen === 1 ? (uso === 1 ? 'comercio' : 'rural')
          : !real || hilera ? (denso ? 'conjunto' : 'rural')
          : uso === 1 ? 'comercio'
          : pf >= 6 ? 'torre' : urbano ? 'edificio' : pf >= 3 ? 'tresPisos' : dParque < RADIO_COLONIAL ? 'colonial' : 'casa';
        // las casas de un mismo conjunto se pintan igual: la paleta sale de una celda de 36 m y no de cada casa
        const semilla = clase === 'conjunto' ? Math.floor(this.c.aX(cLon) / 36) * 7919 + Math.floor(this.c.aZ(cLat) / 36) : n;
        const pal = paletaDe(MEZCLAS[clase], aleatorio(semilla, 1), aleatorio(semilla, 2));
        const familia = (Object.keys(FAMILIAS_FACHADA) as FamiliaFachada[]).find(f => (FAMILIAS_FACHADA[f] as readonly number[]).includes(pal));
        const garaje = familia === 'moderna' || familia === 'ladrillo' ? 0.5 : familia === 'urbana' || clase === 'conjunto' ? 0.35 : familia === 'campestre' ? 0 : 0.12;
        pared = PALETAS_COLOR[pal];
        const vari = aleatorio(n, 3);
        // puerta: con acceso conocido, solo en su muro y en su punto (y garaje solo si la vía es de carros y está al frente); si no, al azar
        const conAcceso = mascara != null && muroPuerta >= 0;
        lados.forEach((lado, q) => {
          const esAcceso = lado.i === muroPuerta;
          const puerta = !conAcceso ? NaN : esAcceso ? Math.floor(acc / 10) % 100 / 100 : -1;
          const gar = !conAcceso ? garaje : esAcceso && acc % 10 === 1 ? Math.max(garaje, 0.25) : 0;
          pendientes.push({ lado, a: ring[lado.i], c: ring[lado.j], b: { n: n + q, hash: (hash + q * 0.37) % 1, pisos: pf, uso, pal, vari: (vari + q * 0.29) % 1, garaje: gar, puerta, suelo: pisoFijo ? piso : NaN, techo, id, peso, rasgo } });
          // sótano: un piso más con ventanas bajo el piso de la casa (cubre el zócalo), sin puerta ni garaje; donde el terreno
          // está más alto, queda enterrado
          if (sotanos > 0) pendientes.push({ lado, a: ring[lado.i], c: ring[lado.j], b: { n: n + q + 7, hash: (hash + q * 0.37) % 1, pisos: sotanos, uso: 0, pal, vari: (vari + q * 0.29) % 1, garaje: 0, puerta: -1, suelo: piso - sotanos * ALTO_PISO, techo: piso, id, peso, rasgo } });
        });
      }
      const clave = this.c.claveTesela(this.c.aX(cLon), this.c.aZ(cLat));
      let t = teselas.get(clave);
      if (!t) teselas.set(clave, t = { pos: [], col: [], idx: [], ids: [], pesos: [], ras: [] });
      if (this.volcado) this.volcado.techos[rasgo] = techo;
      (this.c.cajasViv.get(clave) ?? this.c.cajasViv.set(clave, []).get(clave)!).push({
        x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), top: techo, id, poli: xs.flatMap((x, i) => [x, zs[i]]),
      });
      const { pos, col, idx, ids, pesos, ras } = t;
      const volcando = !!this.volcado;
      const poner = (x: number, y: number, z: number, c: THREE.Color, k = 1) => {
        pos.push(x, y, z);
        col.push(c.r * k, c.g * k, c.b * k);
        ids.push(id);
        pesos.push(peso);
        if (volcando) ras.push(rasgo);
        return pos.length / 3 - 1;
      };
      // techos marrones (teja de barro): van en una malla aparte, con la textura de tejas; el tinte varía un poco por edificio
      const conTeja = ROJIZOS.has(tejado);
      let tp: TeselaTeja | undefined;
      if (conTeja) {
        tp = tejas.get(clave);
        if (!tp) tejas.set(clave, tp = { pos: [], uv: [], col: [], idx: [], ids: [], pesos: [], ras: [] });
      }
      const tinte = 0.8 + hash * 0.3;
      const ponerTeja = (x: number, y: number, z: number, u: number, v: number) => {
        tp!.pos.push(x, y, z); tp!.uv.push(u, v); tp!.col.push(tinte, tinte * 0.97, tinte * 0.95); tp!.ids.push(id); tp!.pesos.push(peso);
        if (volcando) tp!.ras.push(rasgo);
        return tp!.pos.length / 3 - 1;
      };
      const tejaIdx = tp?.idx ?? [];
      // en ladera, de suelo al piso va el zócalo (muro de contención oscuro) y del piso al techo la pared de la casa
      const conZocalo = piso - bajo > ZOCALO_MIN;
      const zocalo = conZocalo ? pared.clone().lerp(ZOCALO, 0.75) : pared, corte = conZocalo ? piso : suelo;
      // oclusión ambiental horneada en el color: el pie del muro, donde llega menos cielo, queda más oscuro y la casa se
      // asienta en el suelo en vez de flotar. El muro baja hasta 4 m bajo tierra, así que el color del vértice de abajo se
      // calcula para que a ras del suelo quede en AO_PIE y suba en línea hasta el techo (en los altos, la penumbra es menor).
      const aoPie = h > 12 ? AO_PIE_ALTO : AO_PIE;
      const enterrado = conZocalo ? 0 : Math.min(bajo, piso) - suelo, alto = techo - corte;
      const aoBase = conZocalo ? AO_PIE : Math.max(0, (aoPie - enterrado / alto) / (1 - enterrado / alto));
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        if (conZocalo) {
          const za = poner(xs[i], suelo, zs[i], zocalo, AO_PIE * 0.8), zb = poner(xs[j], suelo, zs[j], zocalo, AO_PIE * 0.8);
          const zc = poner(xs[j], corte, zs[j], zocalo, AO_PIE), zd = poner(xs[i], corte, zs[i], zocalo, AO_PIE);
          idx.push(za, zb, zc, za, zc, zd);
        }
        const a = poner(xs[i], corte, zs[i], pared, aoBase), b = poner(xs[j], corte, zs[j], pared, aoBase);
        const c = poner(xs[j], techo, zs[j], pared), dd = poner(xs[i], techo, zs[i], pared);
        idx.push(a, b, c, a, c, dd);
      }
      if (casa) {
        // huella de cuatro lados: techo a dos aguas con la cumbrera a lo largo del lado mayor y frontones de ladrillo
        const cuadro = ring.length === 5 && xs[0] === xs[4] && zs[0] === zs[4] ? ring.slice(0, 4).map((_, i) => i) : ring.length === 4 ? [0, 1, 2, 3] : null;
        if (cuadro) {
          const largo = (i: number, j: number) => Math.hypot(xs[cuadro[j]] - xs[cuadro[i]], zs[cuadro[j]] - zs[cuadro[i]]);
          const q = largo(0, 1) >= largo(1, 2) ? cuadro : [cuadro[1], cuadro[2], cuadro[3], cuadro[0]];
          const sube = Math.min(largo(1, 2), largo(0, 1)) * 0.3 * ESCALA_ALTURA / 2;     // teja con ~30 % de pendiente
          const m1 = [(xs[q[1]] + xs[q[2]]) / 2, (zs[q[1]] + zs[q[2]]) / 2], m2 = [(xs[q[3]] + xs[q[0]]) / 2, (zs[q[3]] + zs[q[0]]) / 2];
          const P = (i: number, c: THREE.Color) => poner(xs[q[i]], techo, zs[q[i]], c);
          if (conTeja) {
            // faldones con textura de teja: la u corre a lo largo de la cumbrera y la v sube desde el alero
            const L = largo(0, 1) || 1, ux = (xs[q[1]] - xs[q[0]]) / L, uz = (zs[q[1]] - zs[q[0]]) / L;
            const U = (x: number, z: number) => ((x - xs[q[0]]) * ux + (z - zs[q[0]]) * uz) / ESCALA_TEJA;
            const pend = Math.hypot(Math.min(largo(0, 1), largo(1, 2)) / 2, sube) / ESCALA_TEJA, y = techo + sube;
            const T = (x: number, yy: number, z: number, v: number) => ponerTeja(x, yy, z, U(x, z), v);
            const a0 = T(xs[q[0]], techo, zs[q[0]], 0), a1 = T(xs[q[1]], techo, zs[q[1]], 0), a2 = T(m1[0], y, m1[1], pend), a3 = T(m2[0], y, m2[1], pend);
            const b2 = T(xs[q[2]], techo, zs[q[2]], 0), b3 = T(xs[q[3]], techo, zs[q[3]], 0), c2 = T(m1[0], y, m1[1], pend), c3 = T(m2[0], y, m2[1], pend);
            tejaIdx.push(a0, a1, a2, a0, a2, a3, b2, b3, c3, b2, c3, c2);
          } else {
            const a0 = P(0, tejado), a1 = P(1, tejado), a2 = poner(m1[0], techo + sube, m1[1], tejado), a3 = poner(m2[0], techo + sube, m2[1], tejado);
            const b2 = P(2, tejado), b3 = P(3, tejado), c2 = poner(m1[0], techo + sube, m1[1], tejado), c3 = poner(m2[0], techo + sube, m2[1], tejado);
            idx.push(a0, a1, a2, a0, a2, a3, b2, b3, c3, b2, c3, c2);
          }
          const f1 = P(1, pared), f2 = P(2, pared), f3 = poner(m1[0], techo + sube, m1[1], pared);
          const g3 = P(3, pared), g0 = P(0, pared), g1 = poner(m2[0], techo + sube, m2[1], pared);
          idx.push(f1, f2, f3, g3, g0, g1);
          return;
        }
      }
      const contorno = ring.map((_, i) => new THREE.Vector2(xs[i], zs[i]));
      if (conTeja) {
        const base = tp!.pos.length / 3;
        ring.forEach((_, i) => ponerTeja(xs[i], techo, zs[i], xs[i] / ESCALA_TEJA, zs[i] / ESCALA_TEJA));
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contorno, [])) tejaIdx.push(base + a, base + b, base + c);
        return;
      }
      const base = pos.length / 3;
      const membrana = !industria && tejado === LOSA ? MEMBRANAS[n % MEMBRANAS.length] : tejado;       // la placa no es toda del mismo gris: manto asfáltico, concreto, pintura
      ring.forEach((_, i) => poner(xs[i], techo, zs[i], membrana));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contorno, [])) idx.push(base + a, base + b, base + c);
      // naves y bodegas de los parques industriales: la cubierta no es un gris liso. Hileras de claraboyas a lo largo de la nave,
      // cumbreras de lámina y unidades de aire acondicionado, como en las fotos satelitales (techos blancos con franjas claras).
      // portones de carga y patio de maniobras: en los dos muros más largos, portones enrollables con su tope, y delante un patio de
      // concreto pegado al relieve (celdas de 5 m, sin pisar las vías) con rayas blancas de cada muelle
      if ((industria || area > 2500) && area > 500 && ring.length >= 4 && ring.length <= 8) {
        const cierra = xs.length > 1 && xs[0] === xs[xs.length - 1] && zs[0] === zs[zs.length - 1] ? 1 : 0;
        const nv = ring.length - cierra;
        let signo = 0;
        for (let i = 0; i < nv; i++) { const j = (i + 1) % nv; signo += xs[i] * zs[j] - xs[j] * zs[i]; }
        const lados: { i: number; l: number }[] = [];
        for (let i = 0; i < nv; i++) { const j = (i + 1) % nv; lados.push({ i, l: Math.hypot(xs[j] - xs[i], zs[j] - zs[i]) }); }
        lados.sort((p, q) => q.l - p.l);
        const dobles = (a: number[]) => idx.push(a[0], a[1], a[2], a[0], a[2], a[3], a[0], a[2], a[1], a[0], a[3], a[2]);
        const sobre = (x: number, z: number, d: number) => this.c.alturaSuelo(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat) + d;
        for (const { i, l } of lados.slice(0, 2)) {
          if (l < 24) continue;
          const j = (i + 1) % nv, ex = (xs[j] - xs[i]) / l, ez = (zs[j] - zs[i]) / l;
          const nx = signo > 0 ? ez : -ez, nz = signo > 0 ? -ex : ex;           // normal hacia afuera
          const puntoE = (t: number, d: number): [number, number] => [xs[i] + ex * t + nx * d, zs[i] + ez * t + nz * d];
          const nPor = Math.min(8, Math.floor((l - 6) / 12));
          // portones
          for (let k = 0; k < nPor; k++) {
            const t = 3 + (l - 6) * (k + 0.5) / nPor, ancho = 4.2;
            // el portón arranca en el terreno de afuera (en ladera el piso de la nave queda más arriba) y sube hasta 4,8 m sin pasar del alero
            const [fx, fz] = puntoE(t, 2.5);
            const sueloP = Math.max(sobre(fx, fz, 0.05), piso - 8);
            const altoP = Math.max(2.5, Math.min(4.8, techo - sueloP - 1.2));
            const q = (a: number, d: number, y: number, c: THREE.Color) => { const [px, pz] = puntoE(t + a, d); return poner(px, y, pz, c); };
            dobles([q(-ancho / 2, 0.14, sueloP, PORTON), q(ancho / 2, 0.14, sueloP, PORTON), q(ancho / 2, 0.14, sueloP + altoP, PORTON), q(-ancho / 2, 0.14, sueloP + altoP, PORTON)]);
            dobles([q(-ancho / 2 - 0.3, 0.1, sueloP + altoP, MARCO_PORTON), q(ancho / 2 + 0.3, 0.1, sueloP + altoP, MARCO_PORTON), q(ancho / 2 + 0.3, 0.1, sueloP + altoP + 0.5, MARCO_PORTON), q(-ancho / 2 - 0.3, 0.1, sueloP + altoP + 0.5, MARCO_PORTON)]);
          }
          // patio: 10 m hacia afuera
          const celdas = Math.ceil(l / 5), fondoPatio = 10;
          for (let a = 0; a < celdas; a++) {
            for (let b = 0; b < fondoPatio / 5; b++) {
              const t0 = a * l / celdas, t1 = (a + 1) * l / celdas, d0 = 0.3 + b * 5, d1 = 0.3 + (b + 1) * 5;
              const [cx2, cz2] = puntoE((t0 + t1) / 2, (d0 + d1) / 2);
              const via = this.c.rasante?.consultar(cx2, cz2, 0);
              if (via && via.d < 9) continue;
              const c = CONCRETO_PATIO[(a + b + n) % CONCRETO_PATIO.length];
              const ps = [puntoE(t0, d0), puntoE(t1, d0), puntoE(t1, d1), puntoE(t0, d1)].map(([px, pz]) => poner(px, sobre(px, pz, 0.3), pz, c));
              dobles(ps);
            }
          }
          // caja orientada al muro: centro (t a lo largo, d hacia afuera), medidas (ancho a lo largo, largo hacia afuera), de y0 a y1 sobre el piso del patio
          const cajaP = (t: number, d: number, ancho: number, largo: number, y0: number, y1: number, c: THREE.Color, lado?: THREE.Color): void => {
            const [cx2, cz2] = puntoE(t, d), base = sobre(cx2, cz2, 0.3);
            const E = (a: number, b: number, y: number, col: THREE.Color) => { const [px, pz] = puntoE(t + a, d + b); return poner(px, base + y, pz, col); };
            const hx = ancho / 2, hd = largo / 2, sc = lado ?? c;
            dobles([E(-hx, -hd, y1, c), E(hx, -hd, y1, c), E(hx, hd, y1, c), E(-hx, hd, y1, c)]);
            const esq: [number, number][] = [[-hx, -hd], [hx, -hd], [hx, hd], [-hx, hd]];
            for (let s = 0; s < 4; s++) {
              const [pa, pb] = esq[s], [qa, qb] = esq[(s + 1) % 4];
              dobles([E(pa, pb, y0, sc), E(qa, qb, y0, sc), E(qa, qb, y1, sc), E(pa, pb, y1, sc)]);
            }
          };
          const libreDeVia = (t: number, d: number): boolean => { const [px, pz] = puntoE(t, d); const v = this.c.rasante?.consultar(px, pz, 0); return !v || v.d >= 9; };
          // camiones con la caja pegada al portón (algunos muelles) y contenedores apilados hacia las esquinas del patio
          for (let k = 0; k < nPor; k++) {
            if (aleatorio(n, 70 + k + i * 9) > 0.4) continue;
            const t = 3 + (l - 6) * (k + 0.5) / nPor;
            if (!libreDeVia(t, 14)) continue;
            const cab = CABINAS[Math.floor(aleatorio(n, 90 + k) * CABINAS.length)];
            cajaP(t, 7.2, 2.6, 11, 0.9, 3.7, CAJA_CAMION, CAJA_CAMION);
            cajaP(t, 7.2, 2.4, 11, 0.45, 0.9, CHASIS);
            cajaP(t, 13.6, 2.4, 2.2, 0.55, 3.0, cab);
          }
          const nCont = 1 + Math.floor(aleatorio(n, 120 + i) * 3);
          for (let k = 0; k < nCont; k++) {
            const t = 5 + k * 7.5 + aleatorio(n, 130 + k) * 3, d = 8.5;
            if (t > l - 5 || !libreDeVia(t, d)) continue;
            const col = CONTENEDORES[Math.floor(aleatorio(n, 140 + k + i) * CONTENEDORES.length)];
            cajaP(t, d, 6.1, 2.5, 0, 2.6, col);
            if (aleatorio(n, 150 + k) > 0.5) cajaP(t, d, 6.1, 2.5, 2.6, 5.2, CONTENEDORES[(Math.floor(aleatorio(n, 160 + k) * CONTENEDORES.length) + 1) % CONTENEDORES.length]);
          }
          for (let k = 0; k < nPor; k++) {      // rayas de muelle a cada lado del portón
            const t = 3 + (l - 6) * (k + 0.5) / nPor;
            for (const lado of [-3.4, 3.4]) {
              const [cx2, cz2] = puntoE(t + lado, 4);
              const via = this.c.rasante?.consultar(cx2, cz2, 0);
              if (via && via.d < 9) continue;
              const ps = [puntoE(t + lado - 0.12, 0.5), puntoE(t + lado + 0.12, 0.5), puntoE(t + lado + 0.12, 8), puntoE(t + lado - 0.12, 8)].map(([px, pz]) => poner(px, sobre(px, pz, 0.38), pz, RAYA_MUELLE));
              dobles(ps);
            }
          }
        }
      }
      if ((industria || area > 2500) && area > 500 && ring.length >= 4 && ring.length <= 8) {
        let li = 0, lmax = 0;
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length, l = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
          if (l > lmax) { lmax = l; li = i; }
        }
        const lj = (li + 1) % ring.length, ux = (xs[lj] - xs[li]) / (lmax || 1), uz = (zs[lj] - zs[li]) / (lmax || 1), vx = -uz, vz = ux;
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (let i = 0; i < ring.length; i++) {
          const u = xs[i] * ux + zs[i] * uz, v = xs[i] * vx + zs[i] * vz;
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }
        const yy = techo + 0.3;
        const dentroUV = (u: number, v: number, m: number) => [[m, 0], [-m, 0], [0, m], [0, -m]].every(([du, dv]) =>
          puntoEnPoligono((u + du) * ux + (v + dv) * vx, (u + du) * uz + (v + dv) * vz, xs, zs));
        // franja (u de ua a ub, v a ±semi) elevada a yy, por las dos caras
        const franja = (ua: number, ub: number, v: number, semi: number, c: THREE.Color): void => {
          const q = [[ua, v - semi], [ub, v - semi], [ub, v + semi], [ua, v + semi]].map(([u, w]) => poner(u * ux + w * vx, yy, u * uz + w * vz, c));
          idx.push(q[0], q[1], q[2], q[0], q[2], q[3], q[0], q[2], q[1], q[0], q[3], q[2]);
        };
        const paso = Math.max(7, Math.min(11, (v1 - v0) / 5));
        for (let v = v0 + paso * 0.6, k = 0; v < v1 - 2; v += paso, k++) {
          // tramos de la franja que caen dentro de la huella (con 2 m de margen)
          let ini = NaN;
          for (let u = u0; u <= u1 + 2; u += 2) {
            const ok = u <= u1 && dentroUV(u, v, 2.5);
            if (ok && Number.isNaN(ini)) ini = u;
            if (!ok && !Number.isNaN(ini)) { if (u - ini > 8) franja(ini + 1, u - 3, v, 0.8, CLARABOYA); ini = NaN; }
          }
          if (k % 2 === 0) {
            let ini2 = NaN;
            for (let u = u0; u <= u1 + 2; u += 2) {
              const ok = u <= u1 && dentroUV(u, v + paso * 0.5, 1.6);
              if (ok && Number.isNaN(ini2)) ini2 = u;
              if (!ok && !Number.isNaN(ini2)) { if (u - ini2 > 8) franja(ini2 + 0.5, u - 2.5, v + paso * 0.5, 0.25, CUMBRERA); ini2 = NaN; }
            }
          }
        }
        // unidades de aire acondicionado y ventilación: una por cada ~900 m², en sitios repartidos por el techo
        const cajas = Math.min(5, Math.floor(area / 900));
        for (let k = 0; k < cajas; k++) {
          const u = u0 + (u1 - u0) * (0.18 + 0.64 * aleatorio(n, 11 + k)), v = v0 + (v1 - v0) * (0.2 + 0.6 * aleatorio(n, 31 + k));
          if (!dentroUV(u, v, 4)) continue;
          const a = 1.7, b = 1.2, alt = 1.6 + aleatorio(n, 51 + k);
          const P = (du: number, dv: number, y: number, c: THREE.Color) => poner((u + du) * ux + (v + dv) * vx, y, (u + du) * uz + (v + dv) * vz, c);
          const t0 = P(-a, -b, yy + alt, EQUIPO_TECHO), t1 = P(a, -b, yy + alt, EQUIPO_TECHO), t2 = P(a, b, yy + alt, EQUIPO_TECHO), t3 = P(-a, b, yy + alt, EQUIPO_TECHO);
          idx.push(t0, t1, t2, t0, t2, t3, t0, t2, t1, t0, t3, t2);
          const bordes: [number, number][] = [[-a, -b], [a, -b], [a, b], [-a, b]];
          for (let s = 0; s < 4; s++) {
            const [pa, pb] = bordes[s], [qa, qb] = bordes[(s + 1) % 4];
            const w0 = P(pa, pb, yy, EQUIPO_LADO), w1 = P(qa, qb, yy, EQUIPO_LADO), w2 = P(qa, qb, yy + alt, EQUIPO_LADO), w3 = P(pa, pb, yy + alt, EQUIPO_LADO);
            idx.push(w0, w1, w2, w0, w2, w3, w0, w2, w1, w0, w3, w2);
          }
        }
      }
      // placa de concreto: antepecho de mampostería con remate claro y, en algunas, el tinaco sobre la losa (la caja de cartón no existe en la vida real)
      if (!industria && area > 30 && area < 4000) {
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length;
          const a = poner(xs[i], techo, zs[i], pared), b = poner(xs[j], techo, zs[j], pared);
          const c = poner(xs[j], techo + ALTO_ANTEPECHO, zs[j], REMATE), dd = poner(xs[i], techo + ALTO_ANTEPECHO, zs[i], REMATE);
          idx.push(a, b, c, a, c, dd);
        }
        // tapa del antepecho: una franja de ~25 cm hacia adentro, para que el borde tenga grosor
        const cx0 = xs.reduce((s2, v) => s2 + v, 0) / xs.length, cz0 = zs.reduce((s2, v) => s2 + v, 0) / zs.length;
        const adentro = ring.map((_, i) => {
          const dx = cx0 - xs[i], dz = cz0 - zs[i], L = Math.hypot(dx, dz) || 1;
          return poner(xs[i] + dx / L * 0.35, techo + ALTO_ANTEPECHO, zs[i] + dz / L * 0.35, REMATE);
        });
        const afuera = ring.map((_, i) => poner(xs[i], techo + ALTO_ANTEPECHO, zs[i], REMATE));
        for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; idx.push(afuera[i], afuera[j], adentro[j], afuera[i], adentro[j], adentro[i]); }
        const mx = xs.reduce((s, v) => s + v, 0) / xs.length, mz = zs.reduce((s, v) => s + v, 0) / zs.length;
        const dentro = ring.length <= 8 && xs.every((x, i) => Math.hypot(x - mx, zs[i] - mz) > 2.5) && puntoEnPoligono(mx, mz, xs, zs);
        if (dentro && area > 50 && hash > 0.25) {
          const k = hash > 0.7 ? TINACO_AZUL : TINACO_NEGRO, R = 0.55, H = 1.1;
          const y0 = techo + 0.05, y1 = y0 + H;
          const aro0 = [0, 1, 2, 3, 4, 5].map(s => poner(mx + Math.cos(s * Math.PI / 3) * R, y0, mz + Math.sin(s * Math.PI / 3) * R, k));
          const aro1 = [0, 1, 2, 3, 4, 5].map(s => poner(mx + Math.cos(s * Math.PI / 3) * R, y1, mz + Math.sin(s * Math.PI / 3) * R, k));
          const tapa = poner(mx, y1 + 0.2, mz, k);
          for (let s = 0; s < 6; s++) { const u = (s + 1) % 6; idx.push(aro0[s], aro0[u], aro1[u], aro0[s], aro1[u], aro1[s], aro1[s], aro1[u], tapa); }
        }
      }
    };
    let t0 = performance.now();
    for (let n = 0; n < d.e!.length; n++) {
      unEdificio(d.e![n], n);
      if (performance.now() - t0 > 25) { yield; t0 = performance.now(); }
    }
    const material = this.materialEdificios();
    this.c.mallasEdificios = [];
    this.c.capasEdificios = [];
    for (const t of teselas.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
      if (this.volcado) geo.setAttribute('_rasgo', new THREE.Float32BufferAttribute(t.ras, 1));
      geo.setIndex(t.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(t.idx, 1) : new THREE.Uint16BufferAttribute(t.idx, 1));
      this.c.acolchar(geo);
      const malla = new THREE.Mesh(geo, material);
      malla.receiveShadow = true;
      this.c.enCapa('edificios/tesela', malla);
      this.c.mallasEdificios.push(malla);
      this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, t.ids, t.pesos);
      this.c.capasEdificios.push(this.c.capas[this.c.capas.length - 1]);
    }
    if (tejas.size) {
      this.materialTejado();
      for (const t of tejas.values()) {
        if (!t.pos.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
        if (this.volcado) geo.setAttribute('_rasgo', new THREE.Float32BufferAttribute(t.ras, 1));
        geo.setIndex(t.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(t.idx, 1) : new THREE.Uint16BufferAttribute(t.idx, 1));
        this.c.acolchar(geo);
        const malla = new THREE.Mesh(geo, this.c.matTejado);
        malla.receiveShadow = true;
        this.c.enCapa('edificios/tejados de teja', malla);
        this.c.mallasEdificios.push(malla);
        this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, t.ids, t.pesos);
        this.c.capasEdificios.push(this.c.capas[this.c.capas.length - 1]);
      }
    }
    this.armarFachadasPorLotes(pendientes);
  }

  /**
   * Las fachadas se arman en lotes de pocos milisegundos entre fotogramas, no de golpe: así la carga y el cambio de año no se
   * congelan. Un cambio de año cancela el trabajo que quedaba a medias.
   */
  private armarFachadasPorLotes(pendientes: PendienteFachada[]): void {
    const ticket = ++this.trabajoFachadas;
    const mapa = new Map<number, TeselaFachada>();
    let i = 0;
    const paso = () => {
      if (ticket !== this.trabajoFachadas || this.c.destruido) return;
      const t0 = performance.now();
      while (i < pendientes.length && performance.now() - t0 < 5) {
        const p = pendientes[i++];
        // con piso asentado la fachada arranca en él (la puerta al ras de la acera); sin él, en el terreno más bajo del lado
        if (Number.isNaN(p.b.suelo)) p.b.suelo = Math.min(this.c.alturaEn(p.a[0], p.a[1]), this.c.alturaEn(p.c[0], p.c[1])) - 0.3;
        this.agregarFachada(mapa, p.lado, p.b);
      }
      if (i < pendientes.length) { sumarCarga('fachadas (lotes)', t0); setTimeout(paso, 0); }
      else { this.montarFachadas(mapa); sumarCarga('fachadas (lotes)', t0); }
    };
    setTimeout(paso, 0);
  }

  /** Los dos lados más largos del contorno (≥ 5 m), con su normal hacia afuera; ahí se ponen las fachadas. */
  private ladosDeFachada(xs: number[], zs: number[]): LadoFachada[] {
    const cx = xs.reduce((a, v) => a + v, 0) / xs.length, cz = zs.reduce((a, v) => a + v, 0) / zs.length;
    const lados: LadoFachada[] = [];
    for (let i = 0; i < xs.length; i++) {
      const j = (i + 1) % xs.length, largo = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
      if (largo < LARGO_FACHADA_MIN) continue;
      const dx = (xs[j] - xs[i]) / largo, dz = (zs[j] - zs[i]) / largo;
      let nx = dz, nz = -dx;
      if (nx * ((xs[i] + xs[j]) / 2 - cx) + nz * ((zs[i] + zs[j]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      lados.push({ i, j, x0: xs[i], z0: zs[i], dx, dz, nx, nz, largo });
    }
    return lados.sort((a, b) => b.largo - a.largo).slice(0, 2);
  }

  /**
   * Muros libres del catastro ordenado (máscara de bits de scripts/ordenar_viviendas.py): todos los que no son medianera, los más
   * largos primero y hasta LADOS_LIBRES_MAX, más el de la puerta aunque sea corto.
   */
  private ladosLibres(xs: number[], zs: number[], mascara: number, muroPuerta: number): LadoFachada[] {
    const cx = xs.reduce((a, v) => a + v, 0) / xs.length, cz = zs.reduce((a, v) => a + v, 0) / zs.length;
    const lados: LadoFachada[] = [];
    let puerta: LadoFachada | undefined;
    for (let i = 0; i < xs.length && i < 31; i++) {
      if (!(mascara & (1 << i))) continue;
      const j = (i + 1) % xs.length, largo = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
      if (largo < 1) continue;
      const dx = (xs[j] - xs[i]) / largo, dz = (zs[j] - zs[i]) / largo;
      let nx = dz, nz = -dx;
      if (nx * ((xs[i] + xs[j]) / 2 - cx) + nz * ((zs[i] + zs[j]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      const lado = { i, j, x0: xs[i], z0: zs[i], dx, dz, nx, nz, largo };
      if (i === muroPuerta) puerta = lado; else if (largo >= LARGO_LIBRE_MIN) lados.push(lado);
    }
    const otros = lados.sort((a, b) => b.largo - a.largo).slice(0, puerta ? LADOS_LIBRES_MAX - 1 : LADOS_LIBRES_MAX);
    return puerta ? [puerta, ...otros] : otros;
  }

  /**
   * Pone los cuadros de fachada de un edificio: un cuadro por hueco y por piso, con la celda del atlas que le toca. La planta baja
   * de un local comercial es un solo frente con letrero; la de una casa lleva puerta al centro y ventanas con reja.
   */
  private agregarFachada(mapa: Map<number, TeselaFachada>, l: LadoFachada, b: PendienteFachada['b']): void {
    const cx = l.x0 + l.dx * l.largo / 2, cz = l.z0 + l.dz * l.largo / 2;
    const clave = Math.floor((cx + this.c.ancho / 2) / TESELA_FACHADA) + Math.floor((cz + this.c.alto / 2) / TESELA_FACHADA) * 1000;
    let t = mapa.get(clave);
    if (!t) mapa.set(clave, t = { pos: [], uv: [], nor: [], col: [], luz: [], idx: [], ids: [], pesos: [], ras: [], sx: 0, sz: 0, k: 0 });
    t.sx += cx; t.sz += cz; t.k++;
    const pisos = Math.max(1, b.pisos), alto = (b.techo - b.suelo) / pisos, eps = 0.4;
    const nb = Math.max(1, Math.round(l.largo / ANCHO_BAHIA)), w = l.largo / nb;
    // el local comercial abre hacia la vía: con acceso conocido, solo en el muro de la puerta
    const local = b.uso === 1 && b.pisos >= 1 && b.puerta !== -1;
    const estiloAlto = Math.floor(b.hash * 4 * 97) % 4;                       // ventana, balcón, persiana o doble
    const TIPO_ALTO = [3, 4, 5, 6][estiloAlto === 1 && pisos < 2 ? 0 : estiloAlto];
    const TIPO_ALTERNO = TIPO_ALTO === 6 || TIPO_ALTO === 4 ? 3 : 6;
    const arreglo = Math.floor(b.vari * 4);
    // puerta: en el punto de acceso que da a la vía (scripts/ordenar_viviendas.py), ninguna en los demás muros; sin ese dato, al centro
    // (la mitad de las veces) o en una punta. El garaje, si cabe, en la punta más lejana de la puerta.
    const vp = b.vari * 7 % 1;
    const kPuerta = b.puerta === -1 ? -1 : !Number.isNaN(b.puerta) ? Math.min(nb - 1, Math.floor(b.puerta * nb))
      : nb === 1 ? 0 : vp < 0.5 ? Math.floor(nb / 2) : vp < 0.75 ? 0 : nb - 1;
    const kGaraje = kPuerta < 0 || nb < 2 || b.vari * 13 % 1 >= b.garaje ? -1 : kPuerta < nb / 2 ? nb - 1 : 0;
    // oclusión al pie de la fachada (como en los muros) y, de noche, si la ventana de este cuadro está encendida
    const ao = (y: number) => 1 - (1 - AO_PIE) * (1 - THREE.MathUtils.smoothstep(y - b.suelo, 0, 3.2));
    // el muro va en el orden del contorno: si ese orden corre de derecha a izquierda visto desde la calle, la celda se voltea para
    // que el letrero no salga en espejo
    const espejo = l.dx * l.nz - l.dz * l.nx < 0;
    let semillaLuz = b.n * 7.13 + b.hash * 31;
    const cuadro = (u: [number, number, number, number], a: number, c: number, y0: number, y1: number) => {
      const ax = l.x0 + l.dx * a + l.nx * eps, az = l.z0 + l.dz * a + l.nz * eps, bx = l.x0 + l.dx * c + l.nx * eps, bz = l.z0 + l.dz * c + l.nz * eps;
      const v = t!.pos.length / 3;
      t!.pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
      const ua = espejo ? u[2] : u[0], ub = espejo ? u[0] : u[2];
      t!.uv.push(ua, u[1], ub, u[1], ub, u[3], ua, u[3]);
      const k0 = ao(y0), k1 = ao(y1);
      t!.col.push(k0, k0, k0, k0, k0, k0, k1, k1, k1, k1, k1, k1);
      // locales casi siempre encendidos; en las viviendas, algo más de la mitad de las ventanas, con brillo desigual
      semillaLuz = (semillaLuz * 9301 + 49297) % 233280;
      const azar = semillaLuz / 233280, encendida = local && y0 <= b.suelo + 0.1 ? azar < 0.9 : azar < 0.55;
      const luz = encendida ? 0.55 + 0.45 * ((azar * 7.7) % 1) : 0;
      t!.luz.push(luz, luz, luz, luz);
      for (let q = 0; q < 4; q++) { t!.nor.push(l.nx, 0, l.nz); t!.ids.push(b.id); t!.pesos.push(b.peso); if (this.volcado) t!.ras.push(b.rasgo); }
      t!.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
    };
    for (let f = 0; f < pisos; f++) {
      const y0 = b.suelo + f * alto, y1 = y0 + alto;
      if (f === 0 && local) {
        const tipo = Math.floor(b.hash * 12 * 31) % NEGOCIOS_ATLAS.length;
        cuadro(celdaLocal(tipo * 2 + (b.n % 2)), 0, l.largo, y0, y1);
        continue;
      }
      for (let k = 0; k < nb; k++) {
        let tipo: number;
        if (f === 0) tipo = k === kPuerta ? 1 : k === kGaraje ? 2 : 0;
        else if (b.hash * 10 % 1 > 0.88 && k % 2) tipo = 7;
        else switch (arreglo) {
          case 1: tipo = k % 2 ? TIPO_ALTERNO : TIPO_ALTO; break;                 // huecos alternos
          case 2: tipo = k === kPuerta ? 4 : TIPO_ALTO; break;                    // balcón sobre la puerta
          case 3: tipo = f === pisos - 1 && pisos > 2 ? 5 : TIPO_ALTO; break;     // último piso con persianas
          default: tipo = TIPO_ALTO;
        }
        cuadro(celdaBahia(tipo, b.pal), k * w, (k + 1) * w, y0, y1);
      }
    }
  }

  /** Material de las fachadas (atlas de día y ventanas encendidas de noche); uno para todas, también para las teselas (T41). */
  materialFachadas(): THREE.MeshStandardMaterial {
    this.c.atlasFachadas ??= crearAtlasFachadas();
    if (!this.c.matFachadas) {
      this.c.matFachadas = new THREE.MeshStandardMaterial({ map: this.c.atlasFachadas, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      // de noche los vidrios del atlas brillan (máscara uAtlasNoche) en las ventanas encendidas; de día uVentanas es 0
      this.c.matFachadas.onBeforeCompile = sh => {
        sh.uniforms['uVentanas'] = this.c.uVentanas;
        sh.uniforms['uAtlasNoche'] = this.c.uAtlasNoche;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aLuz;\nvarying float vLuz;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLuz = aLuz;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vLuz;\nuniform float uVentanas;\nuniform sampler2D uAtlasNoche;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uVentanas > 0.0) totalEmissiveRadiance += texture2D(uAtlasNoche, vMapUv).rgb * vLuz * uVentanas * 1.6;');
      };
    }
    return this.c.matFachadas!;
  }

  /** Material de las construcciones (color por vértice, caras planas); las teselas de T41 usan el mismo. */
  materialEdificios(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide });
  }

  /** Material de los tejados de teja de barro (textura de tejas, tinte por vértice). */
  materialTejado(): THREE.MeshStandardMaterial {
    return this.c.matTejado ??= new THREE.MeshStandardMaterial({ map: crearTexturaTeja(), vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });
  }

  /** Una malla de fachadas por tesela: solo se dibuja cuando la cámara está cerca. */
  private montarFachadas(mapa: Map<number, TeselaFachada>): void {
    this.c.mallasFachadas = [];
    if (!mapa.size) return;
    this.materialFachadas();
    for (const t of mapa.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
      geo.setAttribute('aLuz', new THREE.Float32BufferAttribute(t.luz, 1));
      if (this.volcado) geo.setAttribute('_rasgo', new THREE.Float32BufferAttribute(t.ras, 1));
      geo.setIndex(t.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(t.idx, 1) : new THREE.Uint16BufferAttribute(t.idx, 1));
      this.c.acolchar(geo);
      const malla = new THREE.Mesh(geo, this.c.matFachadas);
      malla.receiveShadow = true;
      malla.visible = false;
      this.c.enCapa('fachadas/tesela', malla);
      this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, t.ids, t.pesos);
      const capa = this.c.capas[this.c.capas.length - 1];
      this.c.capasEdificios.push(capa);
      // llegan después del cambio de año: si hay veredas levantadas, suben con ellas
      this.c.alzado.forEach((alto, id) => {
        for (const k of capa.porPieza[id] ?? []) capa.atributo.setY(k, capa.base[k] + alto * capa.peso[k]);
      });
      capa.atributo.needsUpdate = true;
      this.c.mallasFachadas.push({ malla, centro: new THREE.Vector3(t.sx / t.k, this.pisoDe(geo), t.sz / t.k) });
    }
    // si ya es de noche (?hora=noche), las luces se arman ahora que existen las construcciones y el atlas
    if (this.c.ambiente.ventanas > 0) this.c.capaAmbiente.prepararLucesNoche();
  }

  /**
   * Nivel más bajo de una tesela: la cámara se mide por su altura sobre él y no sobre el fondo del relieve; si no, en las veredas altas
   * (más de 1.800 m sobre el valle) las fachadas y cercas nunca entraban en la distancia de dibujo.
   */
  private pisoDe(geo: THREE.BufferGeometry): number {
    geo.computeBoundingBox();
    return geo.boundingBox!.min.y;
  }

  /** Las fachadas detalladas solo existen para la cámara que está cerca de la tesela. */
  actualizarFachadas(): void {
    // corre en cada cuadro: distancia al cuadrado y sin Math.hypot de 3 argumentos, que reservaba memoria en cada llamada
    const cam = this.c.camara.position, cx = cam.x, cy = cam.y, cz = cam.z;
    const lim = this.c.perfil.distanciaFachada ?? DISTANCIA_FACHADA, lim2 = lim * lim;
    const fachadas = this.c.mallasFachadas;
    for (let i = 0; i < fachadas.length; i++) {
      const f = fachadas[i], c = f.centro;
      const dx = cx - c.x, dy = (cy - c.y) * 0.5, dz = cz - c.z;
      f.malla.visible = dx * dx + dy * dy + dz * dz < lim2;
    }
  }

  /**
   * Cercas sobre los linderos de los predios del catastro: una cinta vertical con textura recortada (muro con reja, tapia, portón,
   * alambre de púas, madera, malla o cerca viva) que sigue el terreno. Se arman en lotes entre fotogramas y solo se dibujan cerca.
   */
  construirCercas(d: Cercas | null): void {
    if (!d) return;
    this.c.texCercas ??= crearTexturaCercas();
    this.c.matCercas ??= new THREE.MeshStandardMaterial({ map: this.c.texCercas, alphaTest: 0.5, vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide });
    const trabajos: { l: number[]; urbano: boolean; n: number }[] = [
      ...d.u.map((l, n) => ({ l, urbano: true, n })), ...d.r.map((l, n) => ({ l, urbano: false, n: n + 100000 })),
    ];
    const mapa = new Map<number, TeselaCerca>();
    const cache = new Map<number, [number, number]>();
    let i = 0;
    const paso = () => {
      if (this.c.destruido) return;
      const t0 = performance.now();
      while (i < trabajos.length && performance.now() - t0 < 6) {
        const w = trabajos[i++];
        this.agregarCerca(mapa, cache, this.c.desdeDeltas(w.l, d.k, 0), w.urbano, w.n);
      }
      if (i < trabajos.length) { sumarCarga('cercas (lotes)', t0); setTimeout(paso, 0); }
      else { this.montarCercas(mapa); sumarCarga('cercas (lotes)', t0); }
    };
    setTimeout(paso, 0);
  }

  private agregarCerca(mapa: Map<number, TeselaCerca>, cache: Map<number, [number, number]>, linea: [number, number][], urbano: boolean, n: number): void {
    const azar = (((n + 1) * 2654435761) >>> 0) % 1000 / 1000;
    const tipos = urbano ? [0, 0, 1, 1, 2, 3] : [4, 4, 4, 5, 6, 7];   // urbano: muros, rejas y portones; rural: alambre, madera, malla y seto
    const tipo = tipos[Math.floor(azar * tipos.length)];
    const alto = urbano ? 3.4 : tipo === 7 ? 2.2 : 2.6;
    const conMuro = tipo === 0 || tipo === 1 || tipo === 3;
    const tono = conMuro ? CERCA_COLORES[Math.floor(((azar * 7919) % 1) * CERCA_COLORES.length)] : CERCA_BLANCO;
    const [v0, v1] = filaCerca(tipo);
    const paso = urbano ? 5 : 12;
    let t: TeselaCerca | undefined, clave = -1, dist = 0, ant: [number, number, number, number, number] | null = null, corrida = false;
    const punto = (lon: number, lat: number, x: number, z: number): void => {
      const y = this.c.alturaEn(lon, lat);
      const k = Math.floor((x + this.c.ancho / 2) / TESELA_CERCA) + Math.floor((z + this.c.alto / 2) / TESELA_CERCA) * 1000;
      const largo = ant ? Math.hypot(x - ant[0], z - ant[1]) : 0;
      dist += largo;
      const ck = k * 2 + (urbano ? 1 : 0);
      if (ck !== clave) {                                  // la cinta cambia de tesela: se corta y se sigue desde el punto anterior
        clave = ck;
        t = mapa.get(ck) ?? mapa.set(ck, { pos: [], uv: [], col: [], idx: [], ids: [], pesos: [], sx: 0, sz: 0, k: 0, urbano }).get(ck)!;
        corrida = false;
        if (ant) { this.vertCerca(t, cache, ant[0], ant[1], ant[2], alto, (dist - largo) / PERIODO_CERCA, v0, v1, tono, ant[3], ant[4], false); corrida = true; }
      }
      this.vertCerca(t!, cache, x, z, y, alto, dist / PERIODO_CERCA, v0, v1, tono, lon, lat, corrida);
      corrida = true;
      t!.sx += x; t!.sz += z; t!.k++;
      ant = [x, z, y, lon, lat];
    };
    for (let i = 0; i + 1 < linea.length; i++) {
      const [lo0, la0] = linea[i], [lo1, la1] = linea[i + 1];
      const x0 = this.c.aX(lo0), z0 = this.c.aZ(la0), x1 = this.c.aX(lo1), z1 = this.c.aZ(la1);
      const pasos = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / paso));
      for (let s = i === 0 ? 0 : 1; s <= pasos; s++) {
        const f = s / pasos;
        punto(lo0 + (lo1 - lo0) * f, la0 + (la1 - la0) * f, x0 + (x1 - x0) * f, z0 + (z1 - z0) * f);
      }
    }
  }

  /** Dos vértices (pie y remate) de la cinta; si `unir`, también los dos triángulos que la cierran con el par anterior. */
  private vertCerca(t: TeselaCerca, cache: Map<number, [number, number]>, x: number, z: number, y: number, alto: number, u: number, v0: number, v1: number,
    c: THREE.Color, lon: number, lat: number, unir: boolean): void {
    const ck = Math.floor(x / 40) + Math.floor(z / 40) * 100000;
    let ip = cache.get(ck);
    if (!ip) {
      const id = this.c.idEn(lon, lat);
      cache.set(ck, ip = [id, id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0]);
    }
    const a = t.pos.length / 3;
    t.pos.push(x, y - 0.4, z, x, y + alto, z);
    t.uv.push(u, v0, u, v1);
    t.col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    t.ids.push(ip[0], ip[0]); t.pesos.push(ip[1], ip[1]);
    if (unir) t.idx.push(a - 2, a - 1, a + 1, a - 2, a + 1, a);
  }

  private montarCercas(mapa: Map<number, TeselaCerca>): void {
    for (const t of mapa.values()) {
      if (!t.idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
      geo.setIndex(t.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(t.idx, 1) : new THREE.Uint16BufferAttribute(t.idx, 1));
      this.c.acolchar(geo);
      const malla = new THREE.Mesh(geo, this.c.matCercas);
      malla.visible = false;
      this.c.enCapa('cercas/tesela', malla);
      this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, t.ids, t.pesos);
      const capa = this.c.capas[this.c.capas.length - 1];
      this.c.alzado.forEach((alto, id) => {
        for (const k of capa.porPieza[id] ?? []) capa.atributo.setY(k, capa.base[k] + alto * capa.peso[k]);
      });
      capa.atributo.needsUpdate = true;
      this.c.mallasCercas.push({ malla, centro: new THREE.Vector3(t.sx / t.k, this.pisoDe(geo), t.sz / t.k), alcance: t.urbano ? DISTANCIA_CERCA_URBANA : DISTANCIA_CERCA_RURAL });
    }
  }

  /** Las cercas de una tesela solo se dibujan con la cámara cerca. */
  actualizarCercas(): void {
    // como actualizarFachadas: distancia al cuadrado, sin reservar memoria por cuadro
    const cam = this.c.camara.position, cx = cam.x, cy = cam.y, cz = cam.z;
    const cercas = this.c.mallasCercas;
    for (let i = 0; i < cercas.length; i++) {
      const f = cercas[i], c = f.centro;
      const dx = cx - c.x, dy = (cy - c.y) * 0.5, dz = cz - c.z;
      f.malla.visible = dx * dx + dy * dy + dz * dz < f.alcance * f.alcance;
    }
  }

  /** Cuenta los edificios por celda: donde hay muchos juntos es tejido urbano, como lo muestra la foto satelital (techos de teja). */
  private medirDensidad(e: Compacto): void {
    this.celdasUrbanas.clear();
    for (const b of e.e!) {
      const q = this.c.desdeDeltas(b, e.k, 1);
      const c = this.claveUrbana(q.reduce((m, p) => m + p[0], 0) / q.length, q.reduce((m, p) => m + p[1], 0) / q.length);
      this.celdasUrbanas.set(c, (this.celdasUrbanas.get(c) ?? 0) + 1);
    }
  }

  private claveUrbana(lon: number, lat: number): number {
    return Math.floor((this.c.aX(lon) + this.c.ancho / 2) / CELDA_URBANA) * 100003 + Math.floor((this.c.aZ(lat) + this.c.alto / 2) / CELDA_URBANA);
  }

  /** ¿Cae en tejido urbano denso? Suma de la celda y sus vecinas. */
  esUrbano(lon: number, lat: number): boolean {
    const c = this.claveUrbana(lon, lat);
    let n = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += this.celdasUrbanas.get(c + i * 100003 + j) ?? 0;
    return n >= MIN_URBANO;
  }

  /**
   * Quita del catastro lo que queda bajo una fábrica, una subestación, un tanque o un equipamiento con modelo propio, y lo
   * que pisa la calzada. El resultado viene precalculado en `e.q` (T38, utils/sin-industrias.ts): si la firma de las
   * entradas casa, solo se filtra; si no, avisa en la consola y hace el cálculo completo (~2,3 s), que da lo mismo.
   */
  async sinIndustrias(e: Compacto | null, vias: Compacto | null): Promise<Compacto | null> {
    if (!e?.e) return e;
    this.medirDensidad(e);
    const sin = (quedan: boolean[]): Compacto => {
      const f = <T>(a?: T[]) => a?.filter((_, n) => quedan[n]);
      return { ...e, q: undefined, e: f(e.e), p: f(e.p), u: f(e.u), r: f(e.r), n: f(e.n), a: f(e.a), f: f(e.f), s: f(e.s) };
    };
    const precalcular = typeof location !== 'undefined' && new URLSearchParams(location.search).get('precalcular') === 'sin-industrias';
    const firma = this.firmaSinIndustrias(e, vias);
    const motivo = precalcular ? null : precalculoSinIndustrias(e.q, e.e.length, firma);
    if (!precalcular && !motivo) return sin(expandirQuitar(e.q!.quitar, e.e.length));
    if (motivo) console.warn(`[mapa3d] ${motivo}: el catastro se filtra completo (~2,3 s más)`);
    const k = e.k, holgura = this.c.capaVias.holguraVias(vias, true);          // márgenes de 0 y MARGEN_VIA
    const decidir = (b: number[], n: number): boolean => {
      const q = this.c.desdeDeltas(b, k, 1);
      const lon = q.reduce((m, p) => m + p[0], 0) / q.length, lat = q.reduce((m, p) => m + p[1], 0) / q.length;
      const x = this.c.aX(lon), z = this.c.aZ(lat);
      // una construcción del catastro es real: solo se quita si su centro cae sobre la calzada; las demás, si su contorno pisa la calle
      if ((e.p?.[n] ?? 0) > 0 ? holgura(x, z) < 0 : this.c.capaVias.cruzaVia(q, lon, lat, holgura)) return false;
      return this.c.fabricas.every(f => {
        if (!f.cat) return Math.hypot(f.x - x, f.z - z) > f.r + 5;
        // la bodega real de una fábrica la dibuja la fábrica: se quita lo del catastro cuyo centro cae dentro de su contorno
        const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), sn = Math.sin(f.yaw);
        return !enPoligono(dx * c - dz * sn, dx * sn + dz * c, f.cat.poly);
      })
        && !this.c.huellasSub.some(h => enPoligono(x, z, h))                                              // la subestación reemplaza lo del catastro bajo su patio
        && this.c.tanques.every(t => Math.hypot(this.c.aX(t[0]) - x, this.c.aZ(t[1]) - z) > t[2] + 2)      // el tanque reemplaza a su huella circular del catastro
        && !this.c.capaEquipamientos.bajoEquipamiento(x, z);
    };
    // por tandas: cada construcción se compara con vías, fábricas, tanques y equipamientos
    const quedan: boolean[] = [];
    let t0 = performance.now();
    for (let n = 0; n < e.e.length; n++) {
      quedan.push(decidir(e.e[n], n));
      if (performance.now() - t0 > 25) { if (await this.c.ceder()) return e; t0 = performance.now(); }
    }
    if (precalcular) {                                // scripts/precalcular_sin_industrias.py lo lee y lo guarda en el catastro
      const q: SinIndustriasPrecalculado = { v: VERSION_SIN_INDUSTRIAS, n: e.e.length, firma, quitar: comprimirQuitar(quedan) };
      (window as unknown as { __sinIndustrias: SinIndustriasPrecalculado }).__sinIndustrias = q;
      console.info(`[mapa3d] precálculo de industrias: ${e.e.length - quedan.filter(Boolean).length} de ${e.e.length} construcciones se quitan`);
    }
    return sin(quedan);
  }

  /** Firma de todo lo que decide sinIndustrias: si cambia una parte, el precálculo de `e.q` ya no sirve. */
  private firmaSinIndustrias(e: Compacto, vias: Compacto | null): Record<string, string> {
    const catastro = new Firma().num(e.k).lista(e.p);
    for (const b of e.e!) catastro.lista(b);
    const calzada = new Firma().num(this.c.rasante ? 1 : 0);
    if (this.c.rasante) for (const t of this.c.rasante.tramos) calzada.lista(t.x).lista(t.z).lista(t.wa).lista(t.wb);
    else { calzada.num(vias?.k).lista(ANCHO_VIA); for (const v of vias?.v ?? []) calzada.lista(v); }
    const fabricas = new Firma().num(this.c.fabricas.length);
    for (const f of this.c.fabricas) fabricas.num(f.x).num(f.z).num(f.r).num(f.yaw).lista(f.cat?.poly.flat());
    const equipamientos = new Firma().num(this.c.equipamientos.length);
    for (const q of this.c.equipamientos) equipamientos.num(q.x).num(q.z).num(q.r).num(q.yaw).lista(q.datos.modelo.huella);
    const tanques = new Firma().num(this.c.tanques.length);
    for (const t of this.c.tanques) tanques.lista(t);
    const subestaciones = new Firma().num(this.c.huellasSub.length);
    for (const h of this.c.huellasSub) subestaciones.lista(h.flat());
    const proyeccion = new Firma().num(this.c.lon0 * 1e6).num(this.c.lat0 * 1e6).num(this.c.mLon).num(this.c.mLat).num(this.c.ancho).num(this.c.alto)
      .num(MARGEN_VIA).num(CELDA_URBANA).num(MIN_URBANO);
    return Object.fromEntries(Object.entries({ catastro, calzada, fabricas, equipamientos, tanques, subestaciones, proyeccion })
      .map(([k, f]) => [k, f.texto()]));
  }
}
