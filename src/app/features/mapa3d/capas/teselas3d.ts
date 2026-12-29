import * as THREE from 'three';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';
import { urlDatos } from '../../../core/datos/url-datos';
import { VERSIONES_DATOS } from '../../../core/datos/versiones-datos.generado';
import { DISTANCIA_SOMBRAS } from './ambiente';
import { enderezarFachadas } from '../utils/fachadas';
import { Caras, Faldones, MallaVia, pasosFaldones, tipoVia } from '../utils/faldones';

/**
 * T41 · Mapa 3D desde teselas OGC 3D Tiles 1.1 + glTF (fase F9). Sucede a la prueba de T50 (`?tiles=poc`).
 *
 * T42 · Es el modo normal: sin parámetro el mapa carga por teselas. `?tiles=0` vuelve al modo anterior (todo se arma en el
 * navegador; 3d-tiles-renderer ni se descarga), como salida de emergencia mientras se prueba.
 * - `?tiles=volcar`: la escena se arma como siempre (las construcciones, con la unión de todos los años y las del año
 *   inicial primero: ver mapa3d.component) y, al terminar, `enviarVolcado()` manda las mallas tal como las armó el
 *   navegador, enteras y de todo el municipio, a scripts/t41_volcar.py, que las guarda para scripts/hornear_teselas.mjs.
 * - sin parámetro (o `?tiles=1`): las capas horneadas (vías, calzada, aceras y rayas; edificios, tejados y fachadas; árboles) **no se
 *   arman**: llegan del árbol de teselas `data/mapa3d/teselas/tileset.json` con 3d-tiles-renderer, por niveles de detalle
 *   según la distancia. Lo demás (terreno, ríos, equipamientos, jardines…) se arma como hoy.
 *
 * Lo que se reconecta en cada tesela que llega: el material de la app por su descripción (nodo › extras.material: el del
 * glTF es solo un color de reserva para otros visores), las sombras de cerca de edificios y árboles, el filtro del año
 * (el rasgo de cada vértice, `_FEATURE_ID_0`, es el índice de la construcción en `edificiosBase`) y los colores de las
 * instancias de los árboles.
 */

/** grupos de capa (T12) que se vuelcan, en el orden de T40 (los ríos se vuelcan para medir; aún se arman en la app) */
export const GRUPOS_VOLCAR = ['calzada', 'aceras', 'franjas', 'vías', 'edificios', 'fachadas', 'árboles', 'jardines', 'ríos', 'equipamientos'] as const;
/** grupos que con ?tiles=1 llegan en teselas (y no se arman) */
export const GRUPOS_TESELAS = ['calzada', 'aceras', 'franjas', 'vías', 'edificios', 'fachadas', 'árboles', 'jardines', 'ríos'] as const;

type Modo = 'teselas' | 'volcar' | null;

export type EntornoTeselas3d = Pick<Mapa3dComponent,
  'ambiente' | 'aX' | 'aZ' | 'camara' | 'capaAgua' | 'capaAmbiente' | 'capaEdificios' | 'capaRendimiento' | 'capaVegetacion' | 'capaVias' | 'cargarCatastro' | 'ceder' | 'conduciendo' | 'construido' |
  'controles' | 'destruido' | 'edificiosPublicos' | 'eligiendoSalida' | 'enCapa' | 'edificiosBase' | 'gruposCapa' | 'perfil' | 'rasante' | 'relieve' | 'renderer' | 'sombraSucia' | 'sueloXZ' | 'terreno' | 'ultimaActividad'>;

/** T47 · Con el ajuste en marcha en el escalón 2 o más, se acepta este múltiplo del error en pantalla del perfil. */
const ERROR_AL_AJUSTAR = 1.6;

/**
 * T42 · Distancia de la cámara a su objetivo (m) por debajo de la cual se pide lo que solo se ve de cerca (tráfico, cercas,
 * parcelas, el catastro para las cajas). Desde la vista inicial (~9,5 km) y la general (~8 km) no hace falta nada de eso;
 * la vista de la cantera (~1,5 km) y la de noche (~1,7 km) ya lo piden. 3 km da margen: el nivel 3 entra a ~1,8 km.
 */
export const DISTANCIA_CERCA = 3000;

/**
 * T42 · Esperas (ms) antes de volver a pedir las teselas que fallaron (red caída un momento). El cargador las da por
 * perdidas y no insiste solo: sin esto quedaba un hueco en el mapa hasta recargar la página.
 */
const REINTENTOS_MS = [2000, 5000, 15000, 30000, 60000];

/** Cómo se dibuja una malla horneada: lo que hace falta para rehacer el material de la app (nodo › extras.material). */
export interface DescripcionMaterial {
  tipo: string; color: string | null; textura: string | null; colorVertices: boolean; planas: boolean;
  transparente: boolean; opacidad: number; escribeProfundidad: boolean; doble: boolean; desfase: number | null;
  alphaHash: boolean; orden: number; rol: string | null;
}

/** Lo que el generador deja junto al tileset para las construcciones (edificios.json). */
interface DatosEdificios { base: number; techos: (number | null)[] }

/** Cifras de la carga por teselas (con ?perf se leen desde window.__mapa3d.capaTeselas3d.cifras). */
export interface CifrasTeselas {
  inicio: number; tileset: number; primeraTesela: number; todas: number;
  teselas: number; bytes: number; peticiones: number; triangulos: number; instancias: number; llamadas: number; geometriaMB: number;
  reconectarMs: number; filtrarMs: number;
}

/** Carpeta del tileset del municipio (scripts/hornear_teselas.mjs). */
const CARPETA = 'data/mapa3d/teselas/';
/** Los modelos de árbol, una sola vez para todas las teselas (scripts/compartir_arboles.mjs). */
const MODELOS_ARBOLES = 'arboles.glb';

/** Cierra los bordes de calzadas y andenes con bordillo, canto y talud (utils/faldones.ts). ?faldones=0 los apaga. */
const CON_FALDONES = typeof location !== 'undefined' && new URLSearchParams(location.search).get('faldones') !== '0';
/** ms por cuadro para armarlos */
const MS_FALDONES = 5;
const FALDON = 'faldón de vía';

export class CapaTeselas3d {
  constructor(private readonly c: EntornoTeselas3d) {}

  readonly modo: Modo = (() => {
    const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('tiles');
    return v === 'volcar' ? 'volcar' : v === '0' ? null : 'teselas';
  })();

  /** lo normal (sin ?tiles=0): las capas horneadas no se arman, llegan en teselas */
  get activa(): boolean { return this.modo === 'teselas'; }
  /** ?tiles=volcar */
  get volcando(): boolean { return this.modo === 'volcar'; }

  private tiles: import('3d-tiles-renderer/three').TilesRenderer | null = null;
  /** material de la app por firma de su descripción (compartido entre teselas: nunca lo libera el cargador) */
  private readonly materiales = new Map<string, THREE.Material>();
  /** geometría de cada modelo de árbol por su id, compartida entre teselas (null: aún no llega; nunca la libera el cargador) */
  private modelosArboles: Map<string, THREE.BufferGeometry> | null = null;
  private pidiendoModelos = false;
  /** árboles de teselas que llegaron antes que los modelos */
  private readonly sinModelo = new Set<THREE.InstancedMesh>();
  /** mallas que proyectan sombra solo de cerca, como hoy (ambiente.ts › actualizarSombras) */
  private readonly sombraDeCerca = new Set<THREE.Mesh>();
  /** mallas de construcciones de las teselas cargadas: su índice se filtra por el año */
  private readonly conRasgo = new Set<THREE.Mesh>();
  /** T46: mallas horneadas de los edificios públicos (su rasgo es el índice del sitio, no de una construcción) */
  private readonly equipMallas = new Set<THREE.Mesh>();
  /** se dibujan solo si la app usó la ubicación precalculada (`usarEquipamientos`) y la leyenda los deja ver */
  private equipDecidido = false;
  private equipLeyenda = true;
  /** construcción visible en el año elegido, por su índice en `edificiosBase` (null: todas) */
  private visibles: Uint8Array | null = null;
  private datosEdificios: Promise<DatosEdificios | null> | null = null;
  /** las construcciones del año que se dibujan (para armar sus cajas cuando llegue edificios.json) */
  private indicesAnio: number[] | null = null;
  /** se pidieron las cajas de las construcciones (catastro + edificios.json): de noche, de cerca o al conducir */
  private cajasPedidas = false;
  /** lo que se arma cuando la cámara se acerca por primera vez (T42), por nombre */
  private readonly deCerca = new Map<string, () => unknown>();
  private reintento = 0;          // temporizador pendiente
  private fallidosSeguidos = 0;
  /** teselas cuya descarga falló, por volver a pedir */
  private readonly fallidas = new Set<object>();
  private readonly alVolverLaRed = () => { this.fallidosSeguidos = 0; this.reintentar(); };
  /** nombre y momento (ms desde iniciar) de lo que ya se pidió al acercarse, para ?perf */
  readonly pedidosDeCerca: { nombre: string; ms: number }[] = [];
  cifras: CifrasTeselas | null = null;

  // ───────────────────────── ?tiles=1 ─────────────────────────

  /**
   * Empieza a cargar el árbol de teselas. Se llama apenas hay relieve (T10): las teselas bajan y se decodifican mientras el
   * navegador arma el resto de capas.
   */
  async iniciar(): Promise<void> {
    if (!this.activa || this.tiles) return;
    const t0 = performance.now();
    this.cifras = { inicio: t0, tileset: 0, primeraTesela: 0, todas: 0, teselas: 0, bytes: 0, peticiones: 0, triangulos: 0, instancias: 0, llamadas: 0, geometriaMB: 0, reconectarMs: 0, filtrarMs: 0 };
    const [{ TilesRenderer }, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
      import('3d-tiles-renderer/three'),
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ]);
    if (this.c.destruido) return;
    const tiles = new TilesRenderer(new URL(CARPETA + 'tileset.json', document.baseURI).href);
    // T11 · caché permanente: los GLB llevan la huella de su contenido en el nombre y se piden con la del tileset en ?v=
    // (así caen en la regla «immutable» de /data/ con ?v=); solo tileset.json y edificios.json van en el manifiesto
    const huella = VERSIONES_DATOS[CARPETA + 'tileset.json'];
    if (huella) tiles.registerPlugin({ name: 'VERSION_DATOS', preprocessURL: (url: string) => (/[?&]v=/.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}v=${huella}`) });
    const cargador = new GLTFLoader(tiles.manager);
    cargador.setMeshoptDecoder(MeshoptDecoder);
    tiles.manager.addHandler(/\.(gltf|glb)$/g, cargador);
    // el tileset va en Z arriba (3D Tiles); el cargador gira el glTF (Y arriba) +90° en X: el grupo lo devuelve a la escena
    tiles.group.rotation.x = -Math.PI / 2;
    tiles.group.updateMatrixWorld(true);
    tiles.setCamera(this.c.camara);
    tiles.setResolutionFromRenderer(this.c.camara, this.c.renderer);
    // T42/T47: error en pantalla (px) y caché LRU según el perfil. Por encima de minMB se sueltan las teselas que la cámara
    // ya no usa; maxMB es el tope duro. El error de cada nivel se calculó para 16 px en 900 px de alto.
    const p = this.c.perfil;
    tiles.errorTarget = p.errorTarget;
    tiles.lruCache.minBytesSize = p.minMB * 1048576;
    tiles.lruCache.maxBytesSize = p.maxMB * 1048576;
    // el tope lo dan los bytes: el número de teselas no limita (el municipio entero son 1.188)
    tiles.lruCache.minSize = 0;
    tiles.lruCache.maxSize = 10000;
    tiles.addEventListener('load-tileset', () => { if (!this.cifras!.tileset) this.cifras!.tileset = performance.now() - t0; });
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D; tile?: { geometricError?: number } }) => {
      const r0 = performance.now();
      this.reconectar(e.scene);
      // solo las hojas (de cerca): más lejos el hueco mide un par de píxeles
      if (CON_FALDONES && e.tile?.geometricError === 0) this.sinFaldones.add(e.scene);
      const k = this.cifras!;
      k.reconectarMs += performance.now() - r0;
      k.teselas++;
      this.fallidosSeguidos = 0;
      if (!k.primeraTesela) k.primeraTesela = performance.now() - t0;
      this.pedirCuadro();
    });
    tiles.addEventListener('dispose-model', (e: { scene: THREE.Object3D }) => this.desconectar(e.scene));
    tiles.addEventListener('tiles-load-end', () => {
      this.cifras!.todas = performance.now() - t0;
      this.pedirCuadro();
    });
    tiles.addEventListener('load-error', (e: { tile: object | null }) => {
      if (e.tile) this.fallidas.add(e.tile);
      this.programarReintento();
    });
    window.addEventListener('online', this.alVolverLaRed);
    this.c.enCapa('teselas 3d/municipio', tiles.group);
    this.tiles = tiles;
    void this.pedirModelos();
    this.pedirCuadro();
  }

  /** Los modelos de árbol. Las teselas no los esperan: si llegan antes, sus árboles aparecen en cuanto estén los modelos. */
  private async pedirModelos(): Promise<void> {
    if (this.modelosArboles || this.pidiendoModelos) return;
    this.pidiendoModelos = true;
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js'),
      ]);
      const cargador = new GLTFLoader();
      cargador.setMeshoptDecoder(MeshoptDecoder);
      const { scene } = await cargador.loadAsync(urlDatos(CARPETA + MODELOS_ARBOLES));
      const modelos = new Map<string, THREE.BufferGeometry>(), intermedios = new Map<string, THREE.BufferGeometry>();
      scene.traverse(o => {
        const m = o as THREE.Mesh, { modelo, sustituye } = m.userData as { modelo?: string; sustituye?: string };
        if (!m.isMesh || !modelo) return;
        if (sustituye) intermedios.set(sustituye, m.geometry);
        else modelos.set(modelo, m.geometry);
      });
      // a media distancia, los de scripts/arbol_intermedio.mjs en lugar de la versión media; con ?arbolmedio=0, la de antes
      if (new URLSearchParams(location.search).get('arbolmedio') !== '0') for (const [id, g] of intermedios) modelos.set(id, g);
      if (!this.tiles) { for (const g of modelos.values()) g.dispose(); return; }     // se salió del mapa entretanto
      this.modelosArboles = modelos;
      for (const im of this.sinModelo) this.ponerModelo(im);
      this.sinModelo.clear();
      this.pedirCuadro();
    } catch {
      if (this.tiles) this.programarReintento();
    } finally {
      this.pidiendoModelos = false;
    }
  }

  /**
   * Cambia el triángulo sin área con que llega el árbol por la geometría compartida de su modelo. El cargador ya anotó el
   * triángulo como lo que tiene que liberar con la tesela, así que la compartida sigue viva al soltarla.
   */
  private ponerModelo(im: THREE.InstancedMesh): void {
    const id = (im.userData as { modelo?: string }).modelo;
    if (!id) return;
    if (!this.modelosArboles) { this.sinModelo.add(im); return; }
    const g = this.modelosArboles.get(id);
    if (!g) { console.warn(`[teselas3d] falta el modelo de árbol ${id}: hay que correr scripts/compartir_arboles.mjs`); return; }
    im.geometry = g;
    im.boundingSphere = null;     // se calculan de nuevo con el modelo
    im.boundingBox = null;
  }

  private programarReintento(): void {
    const espera = REINTENTOS_MS[this.fallidosSeguidos];
    if (this.reintento || espera === undefined) return;
    this.fallidosSeguidos++;
    this.reintento = window.setTimeout(() => this.reintentar(), espera);
  }

  private reintentar(): void {
    window.clearTimeout(this.reintento);
    this.reintento = 0;
    if (!this.tiles) return;
    void this.pedirModelos();
    // las fallidas siguen en la caché, y lo que está en la caché no se vuelve a pedir: hay que sacarlas
    for (const t of this.fallidas) this.tiles.lruCache.remove(t);
    this.fallidas.clear();
    // con el contador en cero, resetFailedTiles solo repone la raíz (tileset.json): su recorrido de las demás se rompe en las
    // ramas aún sin preparar (3d-tiles-renderer)
    (this.tiles as unknown as { stats: { failed: number } }).stats.failed = 0;
    this.tiles.resetFailedTiles();
    this.pedirCuadro();
  }

  /** En cada cuadro, antes de dibujar: el árbol decide qué cargar y qué mostrar; la sombra de cerca como hoy. */
  actualizar(): void {
    if (!this.tiles) return;
    this.tiles.setResolutionFromRenderer(this.c.camara, this.c.renderer);
    this.tiles.errorTarget = this.c.perfil.errorTarget * (this.c.capaRendimiento.escalon >= 2 ? ERROR_AL_AJUSTAR : 1);
    this.tiles.update();
    const distancia = this.c.camara.position.distanceTo(this.c.controles.target);
    if (this.sinFaldones.size || this.faldonEnCurso) this.avanzarFaldones();
    const cerca = distancia < DISTANCIA_SOMBRAS;
    for (const m of this.sombraDeCerca) m.castShadow = cerca;
    // T42: lo que hace falta de cerca, de noche o al conducir se pide la primera vez que hace falta
    if (!this.c.construido) return;
    const acercandose = distancia < DISTANCIA_CERCA || this.c.conduciendo() || this.c.eligiendoSalida();
    if (!this.cajasPedidas && (acercandose || this.c.ambiente.ventanas > 0)) this.pedirCajas();
    if (acercandose && this.deCerca.size) {
      const ms = Math.round(performance.now() - (this.cifras?.inicio ?? 0));
      const tareas = [...this.deCerca];
      this.deCerca.clear();
      for (const [nombre] of tareas) this.pedidosDeCerca.push({ nombre, ms });
      void this.armarDeCerca(tareas.map(([, armar]) => armar));
    }
  }

  /**
   * T42 · Lo de cerca se arma una cosa después de otra y soltando el hilo entre ellas: todo en el mismo cuadro dejaba la
   * cámara quieta más de un segundo justo al acercarse.
   */
  private async armarDeCerca(tareas: (() => unknown)[]): Promise<void> {
    for (const armar of tareas) {
      if (await this.c.ceder()) return;
      await armar();
      this.pedirCuadro();
    }
  }

  /**
   * T42 · Arma algo la primera vez que la cámara se acerca a menos de DISTANCIA_CERCA (o al conducir). Si ya está cerca,
   * en el próximo cuadro.
   */
  alAcercarse(nombre: string, armar: () => unknown): void {
    if (!this.activa) { void armar(); return; }
    this.deCerca.set(nombre, armar);
  }

  /** Las cajas de las construcciones: el catastro (contornos) y edificios.json (techos), solo la primera vez. */
  private pedirCajas(): void {
    this.cajasPedidas = true;
    this.pedidosDeCerca.push({ nombre: 'catastro y cajas', ms: Math.round(performance.now() - (this.cifras?.inicio ?? 0)) });
    void this.armarCajas();
  }

  /** hojas cargadas a las que les faltan los faldones, y la que se está armando (por partes, para no trabar la cámara) */
  private readonly sinFaldones = new Set<THREE.Object3D>();
  private faldonEnCurso: { escena: THREE.Object3D; pasos: Generator<void, Faldones> } | null = null;
  private matBordillo: THREE.MeshBasicMaterial | null = null;
  readonly cifrasFaldones = { teselas: 0, triangulos: 0, ms: 0, tramoMax: 0 };
  /** hojas con los faldones por armar, para las pruebas */
  faldonesPendientes(): number { return this.sinFaldones.size + (this.faldonEnCurso ? 1 : 0); }

  private avanzarFaldones(): void {
    if (!this.c.construido || !this.c.terreno) return;       // la rasante y las plazas ya están niveladas
    const t0 = performance.now();
    while (performance.now() - t0 < MS_FALDONES) {
      if (!this.faldonEnCurso) {
        // primero las que se están viendo
        let escena: THREE.Object3D | undefined;
        for (const s of this.sinFaldones) { if (s.parent) { escena = s; break; } escena ??= s; }
        if (!escena) break;
        this.sinFaldones.delete(escena);
        this.faldonEnCurso = { escena, pasos: pasosFaldones(viasDe(escena), { suelo: this.c.sueloXZ(), ras: this.c.rasante }) };
      }
      const r = this.faldonEnCurso.pasos.next();
      if (!r.done) continue;
      this.ponerFaldones(this.faldonEnCurso.escena, r.value);
      this.faldonEnCurso = null;
    }
    const ms = performance.now() - t0;
    this.cifrasFaldones.ms += ms;
    this.cifrasFaldones.tramoMax = Math.max(this.cifrasFaldones.tramoMax, ms);
    this.pedirCuadro();
  }

  private ponerFaldones(escena: THREE.Object3D, f: Faldones): void {
    const malla = (c: Caras, mat: THREE.Material): void => {
      if (!c.idx.length) return;
      const g = new THREE.BufferGeometry(), n = c.pos.length / 3;
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
      if (c.color.length) g.setAttribute('color', new THREE.Float32BufferAttribute(c.color, 3));
      else {
        // el talud usa el material del terreno: la misma foto, luz y sombra de nubes
        const [o, s, e, no] = this.c.relieve.bbox, x0 = this.c.aX(o), z0 = this.c.aZ(no), ancho = this.c.aX(e) - x0, alto = this.c.aZ(s) - z0;
        const uv = new Float32Array(n * 2);
        for (let k = 0; k < n; k++) { uv[k * 2] = (c.pos[k * 3] - x0) / ancho; uv[k * 2 + 1] = 1 - (c.pos[k * 3 + 2] - z0) / alto; }
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setAttribute('aCavidad', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
      }
      g.setIndex(c.idx);
      if (!c.color.length) {
        // la normal se acerca a la vertical: el terreno de al lado es más plano y, con la luz rasante, el talud saldría de otro color
        g.computeVertexNormals();
        const nor = g.getAttribute('normal');
        for (let k = 0; k < n; k++) {
          const x = nor.getX(k), y = Math.abs(nor.getY(k)) + 2, z = nor.getZ(k), l = Math.hypot(x, y, z);
          nor.setXYZ(k, x / l, y / l, z / l);
        }
      }
      const m = new THREE.Mesh(g, mat);
      m.name = FALDON;
      m.receiveShadow = true;
      m.raycast = () => undefined;       // el clic sigue siendo del terreno y las construcciones
      escena.add(m);
      this.cifrasFaldones.triangulos += c.idx.length / 3;
    };
    if (!this.matBordillo) {
      this.matBordillo = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
      this.c.capaAmbiente.registrarSinLuz(this.matBordillo);
    }
    malla(f.bordillo, this.matBordillo);
    malla(f.talud, this.c.terreno.material as THREE.Material);
    escena.updateMatrixWorld(true);
    this.cifrasFaldones.teselas++;
  }

  private pedirCuadro(): void {
    this.c.ultimaActividad = performance.now();
    this.c.sombraSucia = true;
  }

  private cargarDatosEdificios(): Promise<DatosEdificios | null> {
    return this.datosEdificios ??= fetch(urlDatos(CARPETA + 'edificios.json'))
      .then(r => (r.ok ? r.json() as Promise<DatosEdificios> : null))
      .catch(() => null);
  }

  /**
   * Las construcciones del año, sin armar mallas: qué rasgos se dibujan y las cajas de cada una (cámara, conducción y luces
   * de noche), con el techo que dejó el generador. `indices`: las de `edificiosBase` que se dibujan, en orden.
   */
  async edificios(indices: number[] | null): Promise<void> {
    if (!indices) return;
    this.indicesAnio = indices;
    this.ponerAnio(indices);
    // si ya se pidieron (de noche, de cerca), las cajas se arman ya
    if (this.cajasPedidas) void this.armarCajas();
  }

  /** Las cajas de las construcciones del año (y las luces de noche, que salen de ellas), con el techo de edificios.json. */
  private async armarCajas(): Promise<void> {
    if (!this.indicesAnio) return;
    const [datos] = await Promise.all([this.cargarDatosEdificios(), this.c.cargarCatastro()]);
    // en otra tanda que la de leer el catastro, para no dejar la cámara quieta
    if (await this.c.ceder() || !datos || !this.indicesAnio) return;
    const base = this.c.edificiosBase?.e?.length ?? 0;
    if (datos.base !== base) console.warn(`[teselas3d] el catastro tiene ${base} construcciones y las teselas ${datos.base}: hay que volver a hornear`);
    this.c.capaEdificios.cajasDesdeTechos(this.indicesAnio, datos.techos);
    if (this.c.ambiente.ventanas > 0) this.c.capaAmbiente.prepararLucesNoche();
    this.pedirCuadro();
  }

  /** El deslizador de año: se filtran las construcciones de las teselas ya cargadas (y de las que lleguen). */
  async cambiarAnio(indices: number[] | null): Promise<void> {
    if (!indices) return;
    this.indicesAnio = indices;
    this.ponerAnio(indices);
    // las cajas se rehacen si ya se pidieron; si no, salen con el año nuevo cuando hagan falta
    if (this.cajasPedidas) await this.armarCajas();
    this.pedirCuadro();
  }

  private ponerAnio(indices: number[]): void {
    const n = Math.max(this.c.edificiosBase?.e?.length ?? this.c.capaEdificios.aniosPrecalculados?.base ?? 0, ...indices.slice(-1).map(i => i + 1));
    const v = new Uint8Array(n);
    for (const i of indices) v[i] = 1;
    this.visibles = v;
    const t0 = performance.now();
    for (const m of this.conRasgo) this.filtrar(m);
    if (this.cifras) this.cifras.filtrarMs += performance.now() - t0;
  }

  /**
   * Deja en el índice de la malla solo los triángulos de las construcciones visibles en el año, en el mismo arreglo (al
   * frente) y con el rango de dibujo recortado: sin búferes nuevos en la GPU. El índice completo queda en userData.
   */
  private filtrar(m: THREE.Mesh): void {
    const geo = m.geometry, idx = geo.index;
    const f = rasgosDe(m);
    if (!f || !idx) return;
    const ud = m.userData as { indiceCompleto?: Uint16Array | Uint32Array };
    const completo = ud.indiceCompleto ??= (idx.array as Uint16Array | Uint32Array).slice();
    const destino = idx.array as Uint16Array | Uint32Array, vis = this.visibles;
    let k = 0;
    for (let t = 0; t < completo.length; t += 3) {
      const a = completo[t];
      if (vis && f[a] !== SIN_ANIO && !vis[f[a]]) continue;     // SIN_ANIO: jardines en la primitiva de los edificios
      destino[k] = a; destino[k + 1] = completo[t + 1]; destino[k + 2] = completo[t + 2];
      k += 3;
    }
    idx.needsUpdate = true;
    geo.setDrawRange(0, k);
  }

  /** Material de la app para una malla horneada (uno por descripción, compartido entre teselas). */
  private materialPara(clave: string, d: DescripcionMaterial, sinUV = false): THREE.Material | null {
    const firma = clave.split('/')[0] + '|' + JSON.stringify(d) + (sinUV ? '|sin uv' : '');
    const hecho = this.materiales.get(firma);
    if (hecho) return hecho;
    const grupo = clave.split('/')[0];
    let mat: THREE.Material | null = null;
    if (grupo === 'edificios' && d.textura === 'teja') mat = this.c.capaEdificios.materialTejado();
    else if (grupo === 'edificios') mat = this.c.capaEdificios.materialEdificios();
    else if (grupo === 'fachadas') mat = this.c.capaEdificios.materialFachadas();
    else if (grupo === 'árboles') {
      const m = this.c.capaVegetacion.materialesArboles();
      mat = d.rol === 'materialBajas' ? m.materialBajas : d.rol === 'veladoUnaCara' ? m.veladoUnaCara : d.rol === 'veladoBajas' ? m.veladoBajas : m.material;
    } else if (grupo === 'equipamientos') {
      mat = this.c.edificiosPublicos.crearMaterial();     // T46: con el ladrillo de la catedral (aLadrillo viene como atributo propio)
    } else if (grupo === 'jardines') {
      // T46 · capas de utils/espacio-publico/jardines.ts: césped, patio y matas con el color de cada vértice
      mat = new THREE.MeshStandardMaterial({ vertexColors: d.colorVertices, flatShading: d.planas, roughness: 1, side: d.doble ? THREE.DoubleSide : THREE.FrontSide });
    } else if (d.tipo === 'MeshBasicMaterial') {
      // las cintas (capas/vias.ts › crearCinta): sin luz propia, con desfase de profundidad por orden y atenuadas de noche
      // en el nivel 1 las cintas con textura llegan sin coordenadas: a esa distancia la textura se ve en su mip más chico, que
      // es su color medio
      const tex = d.textura ? this.textura(d.textura) : null, textura = sinUV ? null : tex;
      const b = new THREE.MeshBasicMaterial({
        vertexColors: d.colorVertices,   // T46: la orilla de los ríos y las aceras locales comparten primitiva, con su color por vértice
        color: textura ? '#ffffff' : tex ? colorMedio(tex) : (d.color ?? '#ffffff'), map: textura, side: d.doble ? THREE.DoubleSide : THREE.FrontSide,
        transparent: d.transparente, opacity: d.opacidad, depthWrite: d.escribeProfundidad,
        polygonOffset: d.desfase !== null, polygonOffsetFactor: d.desfase ?? 0, polygonOffsetUnits: d.desfase ?? 0,
      });
      this.c.capaAmbiente.registrarSinLuz(b);
      // T46: el agua lleva los atributos `tinte` y `mancha` del Río Medellín y su sombreador (capas/agua.ts)
      mat = clave === 'ríos/agua' ? this.c.capaAgua.materialAgua(b) : b;
    }
    if (mat) this.materiales.set(firma, mat);
    return mat;
  }

  private readonly texturas = new Map<string, THREE.Texture>();
  private textura(nombre: string): THREE.Texture | null {
    const hecha = this.texturas.get(nombre);
    if (hecha) return hecha;
    const v = this.c.capaVias;
    const t = nombre === 'via-principal' ? v.texturaVia('principal') : nombre === 'via-local' ? v.texturaVia('local')
      : nombre === 'escalera' ? v.texturaEscalera() : nombre === 'sin-pavimento-mixta' ? v.texturaViaSinPavimento('mixta')
      : nombre === 'sin-pavimento-tierra' ? v.texturaViaSinPavimento('tierra')
      : nombre === 'rio-agua' ? this.c.capaAgua.texturaDelAgua() : null;
    if (t) this.texturas.set(nombre, t);
    return t;
  }

  /** Lo que se reconecta en cada tesela que llega. */
  private reconectar(escena: THREE.Object3D): void {
    escena.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const ud = m.userData as { clave?: string; material?: DescripcionMaterial; sombra?: [boolean, boolean]; atributos?: Record<string, string> };
      if (!ud.clave || !ud.material) return;
      // las escaleras horneadas (2 m, sin pasamanos) las reemplaza la app (capas/vias.ts › construirEscaleras)
      if (ud.clave === 'vías/senda escalera') { m.visible = false; return; }
      // atributos propios: glTF exige _NOMBRE y GLTFLoader los pasa a minúsculas (_aluz → aLuz de las fachadas)
      for (const [gl, nombre] of Object.entries(ud.atributos ?? {})) {
        const a = m.geometry.getAttribute(gl);
        if (a) { m.geometry.setAttribute(nombre, a); m.geometry.deleteAttribute(gl); }
      }
      const mat = this.materialPara(ud.clave, ud.material, !m.geometry.getAttribute('uv'));
      if (mat) m.material = mat;      // el del glTF se queda en el registro del cargador y se libera con la tesela
      m.renderOrder = ud.material.orden;
      const grupo = ud.clave.split('/')[0];
      if (ud.sombra) { m.castShadow = ud.sombra[0]; m.receiveShadow = ud.sombra[1]; }
      if (grupo === 'fachadas') enderezarFachadas(m.geometry);
      if (grupo === 'edificios' || grupo === 'árboles' || grupo === 'equipamientos') this.sombraDeCerca.add(m);
      if (grupo === 'equipamientos') {
        this.equipMallas.add(m); m.visible = this.equipDecidido && this.equipLeyenda;
        this.corregirNormales(m);
      }
      const im = m as THREE.InstancedMesh;
      if (im.isInstancedMesh) this.ponerModelo(im);
      if (im.isInstancedMesh && im.instanceColor && im.instanceColor.itemSize !== 3) {
        // los colores de las instancias llegan en RGBA de 8 bits (alineados a 4 bytes): el sombreador de three los lee como RGB
        const c = im.instanceColor, n = im.count, rgb = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { rgb[i * 3] = c.getX(i); rgb[i * 3 + 1] = c.getY(i); rgb[i * 3 + 2] = c.getZ(i); }
        im.instanceColor = new THREE.InstancedBufferAttribute(rgb, 3);
      }
      if (m.geometry.getAttribute('_feature_id_0') && (grupo === 'edificios' || grupo === 'fachadas')) {
        this.conRasgo.add(m);
        if (this.visibles) this.filtrar(m);
      }
    });
  }

  /**
   * Al soltar una tesela (LRU o al salir): las geometrías y los materiales del glTF los libera el cargador. Los búferes de
   * instancias (matrices y colores de los árboles) no son de la geometría: el cargador no los suelta y quedarían en la GPU
   * hasta perder el contexto, así que se sueltan aquí (InstancedMesh.dispose).
   */
  private desconectar(escena: THREE.Object3D): void {
    this.sinFaldones.delete(escena);
    if (this.faldonEnCurso?.escena === escena) this.faldonEnCurso = null;
    // los faldones los puso la app: el cargador no los conoce y no los libera (el material sí es compartido y se queda)
    for (const o of escena.children.filter(h => h.name === FALDON)) { escena.remove(o); (o as THREE.Mesh).geometry.dispose(); }
    escena.traverse(o => {
      this.sombraDeCerca.delete(o as THREE.Mesh);
      this.conRasgo.delete(o as THREE.Mesh);
      this.equipMallas.delete(o as THREE.Mesh);
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) { im.dispose(); this.sinModelo.delete(im); }
      const ud = o.userData as { indiceCompleto?: unknown; rasgos?: unknown };
      ud.indiceCompleto = undefined;
      ud.rasgos = undefined;
    });
    this.descargadas++;
  }
  /** teselas soltadas por la caché (o al salir), para ?perf */
  descargadas = 0;

  /** Construcción de las teselas bajo el rayo: su índice en `edificiosBase`, o null (clic por `_FEATURE_ID_0`). */
  edificioEnTeselas(rayo: THREE.Raycaster): { indice: number; distancia: number; punto: THREE.Vector3 } | null {
    if (!this.tiles) return null;
    const hit = rayo.intersectObject(this.tiles.group, true).find(h => (h.object as THREE.Mesh).geometry?.getAttribute('_feature_id_0') && !this.equipMallas.has(h.object as THREE.Mesh) && h.face && rasgosDe(h.object as THREE.Mesh)![h.face.a] !== SIN_ANIO);
    if (!hit || !hit.face) return null;
    const f = rasgosDe(hit.object as THREE.Mesh)![hit.face.a];
    return { indice: f, distancia: hit.distance, punto: hit.point };
  }

  /** T46 · Edificios públicos horneados: el sitio bajo el rayo por su rasgo (`_FEATURE_ID_0` = índice en `equipamientos`), o null. */
  equipEnTeselas(rayo: THREE.Raycaster): { i: number; distancia: number; punto: THREE.Vector3 } | null {
    if (!this.tiles || !this.equipDecidido || !this.equipMallas.size) return null;
    const hit = rayo.intersectObject(this.tiles.group, true).find(h => this.equipMallas.has(h.object as THREE.Mesh) && h.face && rasgosDe(h.object as THREE.Mesh));
    if (!hit || !hit.face) return null;
    return { i: rasgosDe(hit.object as THREE.Mesh)![hit.face.a], distancia: hit.distance, punto: hit.point };
  }

  /**
   * T46 · La cuantización de posiciones deja una escala de nodo distinta en cada eje (p. ej. 0,1 · 0,05 · 0,1) y three lleva las normales al mundo con la
   * inversa traspuesta de esa escala: las normales guardadas en metros reales se tuercen en toda cara que no esté alineada con un eje (paredes giradas,
   * losas con borde, cilindros) y la luz sale distinta de la malla armada en el navegador. Se guardan ya premultiplicadas por la escala (n' ∝ s·n): al
   * aplicarles la inversa traspuesta vuelven a ser las verdaderas. Cuesta una pasada por los vértices de cada malla.
   */
  private corregirNormales(m: THREE.Mesh): void {
    const N = m.geometry.getAttribute('normal');
    if (!N) return;
    const s = new THREE.Vector3().setFromMatrixScale(m.matrix);
    if (Math.max(s.x, s.y, s.z) / Math.min(s.x, s.y, s.z) < 1.001) return;
    const f = new Float32Array(N.count * 3);
    for (let i = 0; i < N.count; i++) {
      const x = N.getX(i) * s.x, y = N.getY(i) * s.y, z = N.getZ(i) * s.z, l = Math.hypot(x, y, z) || 1;
      f[i * 3] = x / l; f[i * 3 + 1] = y / l; f[i * 3 + 2] = z / l;
    }
    m.geometry.setAttribute('normal', new THREE.BufferAttribute(f, 3));
  }

  /** La app usó la ubicación precalculada de los equipamientos: se dibujan los horneados (si no, quedan ocultos y la app arma los suyos). */
  usarEquipamientos(v: boolean): void { this.equipDecidido = v; this.aplicarEquip(); }
  /** Capa de equipamientos encendida o apagada en la leyenda. */
  mostrarEquipamientos(v: boolean): void { this.equipLeyenda = v; this.aplicarEquip(); }
  private aplicarEquip(): void { for (const m of this.equipMallas) m.visible = this.equipDecidido && this.equipLeyenda; }

  /** Triángulos, llamadas, instancias y memoria de geometría de las teselas visibles, y bytes bajados. */
  medirCarga(): CifrasTeselas | null {
    if (!this.tiles || !this.cifras) return null;
    let tri = 0, llamadas = 0, bytes = 0, inst = 0;
    const vistas = new Set<THREE.BufferAttribute | THREE.InterleavedBuffer>();
    this.tiles.group.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      let p: THREE.Object3D | null = m;
      while (p) { if (!p.visible) return; p = p.parent; }
      const geo = m.geometry, im = m as THREE.InstancedMesh;
      const t = (geo.index ? Math.min(geo.index.count, geo.drawRange.count) : geo.getAttribute('position').count) / 3;
      tri += im.isInstancedMesh ? t * im.count : t;
      if (im.isInstancedMesh) inst += im.count;
      llamadas++;
      for (const a of Object.values(geo.attributes) as (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[]) {
        const k = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : a as THREE.BufferAttribute;
        if (vistas.has(k)) continue;
        vistas.add(k);
        bytes += k.array.byteLength;
      }
      if (geo.index && !vistas.has(geo.index)) { vistas.add(geo.index); bytes += geo.index.array.byteLength; }
      if (im.isInstancedMesh) bytes += im.instanceMatrix.array.byteLength + (im.instanceColor?.array.byteLength ?? 0);
    });
    const recursos = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(r => r.name.includes('/' + CARPETA));
    this.cifras.bytes = recursos.reduce((s, r) => s + (r.encodedBodySize || r.transferSize), 0);
    this.cifras.peticiones = recursos.length;
    Object.assign(this.cifras, { triangulos: tri, instancias: inst, llamadas, geometriaMB: +(bytes / 1048576).toFixed(2) });
    return this.cifras;
  }

  /** Al salir del mapa (T6): el cargador suelta todas las teselas (geometrías, materiales, instancias) y las descargas. */
  liberar(): void {
    window.clearTimeout(this.reintento);
    window.removeEventListener('online', this.alVolverLaRed);
    this.fallidas.clear();
    this.sinFaldones.clear();
    this.faldonEnCurso = null;
    this.matBordillo?.dispose();
    this.tiles?.dispose();
    this.tiles = null;
    for (const g of this.modelosArboles?.values() ?? []) g.dispose();
    this.modelosArboles = null;
    this.sinModelo.clear();
    this.sombraDeCerca.clear();
    this.conRasgo.clear();
    this.deCerca.clear();
    for (const t of this.texturas.values()) t.dispose();
    this.texturas.clear();
    for (const m of this.materiales.values()) m.dispose();
    this.materiales.clear();
    this.datosEdificios = null;
    this.indicesAnio = null;
    this.visibles = null;
  }

  /** Memoria de la caché del cargador (bytes como los cuenta 3d-tiles-renderer) y teselas cargadas, para ?perf y las pruebas. */
  memoria(): { cacheMB: number; topeMB: number; minMB: number; teselas: number; descargadas: number } | null {
    if (!this.tiles) return null;
    const lru = this.tiles.lruCache;
    return {
      cacheMB: +(lru.cachedBytes / 1048576).toFixed(1), topeMB: lru.maxBytesSize / 1048576, minMB: lru.minBytesSize / 1048576,
      teselas: (this.tiles as unknown as { stats: { inCache: number } }).stats.inCache, descargadas: this.descargadas,
    };
  }

  // ───────────────────────── ?tiles=volcar ─────────────────────────

  /**
   * Manda a scripts/t41_volcar.py (solo en esta máquina) las mallas de GRUPOS_VOLCAR tal como las armó el navegador: un
   * trozo binario por arreglo (Float32 por atributo, Uint32 por índice, matrices y colores de instancias) y al final el
   * manifiesto. Las geometrías y matrices compartidas (las tres versiones de los árboles) van una vez.
   */
  async enviarVolcado(url = 'http://127.0.0.1:4239'): Promise<{ mallas: number; bytes: number }> {
    let bytes = 0;
    const mandar = async (a: Float32Array | Uint32Array): Promise<number> => {
      const r = await fetch(`${url}/parte`, { method: 'POST', body: a.slice().buffer });
      bytes += a.byteLength;
      return ((await r.json()) as { desde: number }).desde;
    };
    const arbol = this.c.capaVegetacion.materialesArboles();
    const rolArbol = new Map<THREE.Material, string>(Object.entries(arbol).map(([k, v]) => [v as THREE.Material, k]));
    const geometrias = new Map<unknown, number>(), listaGeo: object[] = [];
    const instancias = new Map<unknown, number>(), listaInst: object[] = [];
    const mallas: object[] = [];
    const atributos = async (geo: THREE.BufferGeometry, ignorar: string[] = []) => {
      const out: Record<string, object> = {};
      for (const [nombre, attr] of Object.entries(geo.attributes) as [string, THREE.BufferAttribute][]) {
        if (ignorar.includes(nombre) || (attr as unknown as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
        const n = attr.itemSize, datos = new Float32Array(attr.count * n);
        for (let v = 0; v < attr.count; v++) for (let q = 0; q < n; q++) datos[v * n + q] = attr.getComponent(v, q);
        out[nombre] = { n, desde: await mandar(datos), cuenta: attr.count };
      }
      const idx = geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : Uint32Array.from({ length: geo.getAttribute('position').count }, (_, i) => i);
      return { atributos: out, indice: { desde: await mandar(idx), cuenta: idx.length } };
    };
    for (const g of GRUPOS_VOLCAR) {
      const lista: THREE.Mesh[] = [];
      this.c.gruposCapa.get(g)?.traverse(o => { if ((o as THREE.Mesh).isMesh) lista.push(o as THREE.Mesh); });
      for (const m of lista) {
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
        const desc: DescripcionMaterial = {
          tipo: mat.type, color: mat.color ? '#' + mat.color.getHexString() : null, textura: mat.map ? (mat.map.name || (mat === this.c.capaEdificios.materialTejado() ? 'teja' : '?')) : null,
          colorVertices: !!mat.vertexColors, planas: !!mat.flatShading, transparente: mat.transparent, opacidad: mat.opacity,
          escribeProfundidad: mat.depthWrite, doble: mat.side === THREE.DoubleSide, desfase: mat.polygonOffset ? mat.polygonOffsetFactor : null,
          alphaHash: !!mat.alphaHash, orden: m.renderOrder, rol: rolArbol.get(mat) ?? null,
        };
        const base = { grupo: g, nombre: m.name, clave: `${g}/${m.name}`, material: desc, sombra: [m.castShadow, m.receiveShadow] };
        const im = m as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
          if (m.name === 'bloque lejano') continue;          // copia de las teselas lejanas (las mismas instancias)
          const posArr = m.geometry.getAttribute('position').array;
          let gi = geometrias.get(posArr);
          if (gi === undefined) {
            gi = listaGeo.length;
            geometrias.set(posArr, gi);
            listaGeo.push(await atributos(m.geometry, ['aZona', 'aPeso']));
          }
          let ii = instancias.get(im.instanceMatrix.array);
          if (ii === undefined) {
            ii = listaInst.length;
            instancias.set(im.instanceMatrix.array, ii);
            const matrices = (im.instanceMatrix.array as Float32Array).subarray(0, im.count * 16);
            const colores = im.instanceColor ? (im.instanceColor.array as Float32Array).subarray(0, im.count * 3) : null;
            listaInst.push({ cuenta: im.count, matrices: await mandar(matrices), colores: colores ? await mandar(colores) : null });
          }
          mallas.push({ ...base, tipo: 'instancias', geometria: gi, instancias: ii, nivel: m.name.replace('tesela ', '') });
        } else {
          mallas.push({ ...base, tipo: 'malla', ...(await atributos(m.geometry)) });
        }
      }
    }
    const datosEdif = this.c.capaEdificios.volcado;
    const manifiesto = {
      grupos: GRUPOS_VOLCAR, mallas, geometrias: listaGeo, instancias: listaInst,
      edificios: { base: this.c.edificiosBase?.e?.length ?? 0, techos: datosEdif ? Array.from(datosEdif.techos, t => (Number.isFinite(t) ? Math.round(t * 100) / 100 : null)) : [] },
      volcado: new Date().toISOString(),
    };
    await fetch(`${url}/volcado.json`, { method: 'POST', body: JSON.stringify(manifiesto) });
    return { mallas: mallas.length, bytes };
  }
}

/**
 * Rasgo de cada vértice (`_FEATURE_ID_0`, Uint16): llega en un búfer intercalado (glTF alinea cada elemento a 4 bytes),
 * así que se copia una vez a un arreglo propio, guardado en la malla.
 */
/** rasgo de los vértices que no son construcciones (jardines horneados con los edificios) */
const SIN_ANIO = 65535;

function rasgosDe(m: THREE.Mesh): Uint16Array | null {
  const ud = m.userData as { rasgos?: Uint16Array };
  if (ud.rasgos) return ud.rasgos;
  const a = m.geometry.getAttribute('_feature_id_0');
  if (!a) return null;
  const out = new Uint16Array(a.count);
  for (let i = 0; i < a.count; i++) out[i] = a.getX(i);
  return ud.rasgos = out;
}

/** Identidad estable de un edificio público: categoría y nombre del punto (no su posición en el arreglo). */
export function claveEquip(e: { datos: { p: { c: string; n: string } } }): string {
  return `${e.datos.p.c}|${e.datos.p.n}`;
}

/** Color medio de una textura de lienzo (lo que da su mip más chico), en el espacio de color de la textura. */
function colorMedio(t: THREE.Texture): THREE.Color {
  const img = t.image as HTMLCanvasElement;
  const g = img.getContext('2d', { willReadFrequently: true });
  let r = 0.5, v = 0.5, b = 0.5;
  if (g) {
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let sr = 0, sv = 0, sb = 0;
    for (let i = 0; i < d.length; i += 4) { sr += d[i]; sv += d[i + 1]; sb += d[i + 2]; }
    const n = (d.length / 4) * 255;
    r = sr / n; v = sv / n; b = sb / n;
  }
  return new THREE.Color().setRGB(r, v, b, t.colorSpace === THREE.SRGBColorSpace ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
}

/** Las mallas de vías de una hoja (y el agua, que los faldones no deben tapar), en metros de la escena. */
function viasDe(escena: THREE.Object3D): MallaVia[] {
  const out: MallaVia[] = [], v = new THREE.Vector3(), mat = new THREE.Matrix4();
  escena.traverse(o => {
    const m = o as THREE.Mesh, clave = (m.userData as { clave?: string }).clave;
    if (!m.isMesh || !clave || !tipoVia(clave) || !m.geometry.index) return;
    // hasta la escena de la tesela, sin su giro a Z arriba: ahí las coordenadas son las del mapa
    mat.identity();
    for (let p: THREE.Object3D | null = m; p && p !== escena; p = p.parent) { p.updateMatrix(); mat.premultiply(p.matrix); }
    const P = m.geometry.getAttribute('position'), C = m.geometry.getAttribute('color'), I = m.geometry.index, pos = new Float32Array(P.count * 3);
    for (let k = 0; k < P.count; k++) v.fromBufferAttribute(P, k).applyMatrix4(mat).toArray(pos, k * 3);
    let idx: ArrayLike<number> = I.array;
    if (C && clave === 'aceras/acera local') {
      // la orilla de los ríos viene fundida con las aceras locales, con otro color: no es andén
      const gris = (k: number) => Math.abs(C.getX(k) - C.getY(k)) < 0.03 && Math.abs(C.getY(k) - C.getZ(k)) < 0.04, q: number[] = [];
      for (let k = 0; k < I.count; k += 3) if (gris(I.getX(k))) q.push(I.getX(k), I.getX(k + 1), I.getX(k + 2));
      idx = q;
    }
    out.push({ clave, pos, idx });
  });
  return out;
}
