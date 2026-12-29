import { DecimalPipe } from '@angular/common';
import { CargadorComponent } from '../../../../shared/components/cargador/cargador.component';
import { FuentesLicenciasComponent } from '../../../../shared/components/fuentes-licencias/fuentes-licencias.component';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, firstValueFrom, forkJoin, of, switchMap, tap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CieloVolumetrico } from '../../utils/cielo-volumetrico';
import { CumulosValle } from '../../utils/cumulos-valle';
import { AMBIENTES, Ambiente, MOMENTOS, MomentoDia, NOMBRE_MOMENTO, clonarAmbiente } from '../../utils/ambiente';
import { MapaService, Municipio, Zona } from '../../../mapa/services/mapa.service';
import { CATEGORIA, CATEGORIAS } from '../../../mapa/utils/puntos';
import { Aura, COLOR_INDUSTRIA, GLIFO, Icono, SERVICIOS, SERVICIOS_GRUPO, crearAgrupador } from '../../utils/aura';
import type { Balizas } from '../../utils/baliza';
import { AgendaEspaciosService, type AgendaEspacio } from '../../services/agenda-espacios.service';
import { Conduccion } from '../../utils/conduccion';
import { Avioneta } from '../../utils/avioneta';
import type { DatosDesniveles } from '../../utils/desniveles';
import { Rasante } from '../../utils/rasante';
import { CalzadaUnion } from '../../utils/calzada';
import { CalzadaEnHilo } from '../../utils/calzada-hilo';
import { cargarCalzada, cargarRasante } from '../../utils/vias-carga';
import { Cantera, DatosCantera } from '../../utils/cantera';
import { EntornoEspacio } from '../../utils/espacio-publico/espacio';
import { Piscinas } from '../../utils/espacio-publico/piscinas';
import { Canchas } from '../../utils/espacio-publico/canchas';
import { Parcelas } from '../../utils/espacio-publico/parcelas';
import { Jardines } from '../../utils/espacio-publico/jardines';
import { CajaEquipamiento, EdificiosPublicos, SitioEquipamiento } from '../../utils/espacio-publico/edificios-publicos';
import { SIN_SITIOS, SitiosMunicipio } from '../../utils/espacio-publico/sitios';
import { coloresPorMunicipio, hex } from '../../../mapa/utils/paleta';
import { Geometria, decodeGeometria } from '../../../mapa/utils/polyline';
import { DatosJsonService } from '../../../../core/services/datos-json.service';
import { ConsentimientoService } from '../../../../core/services/consentimiento.service';
import { MedirCarga } from '../../utils/medir-carga';
import { urlDatos } from '../../../../core/datos/url-datos';
import { VERSIONES_DATOS } from '../../../../core/datos/versiones-datos.generado';
import { TeselasCintas } from '../../utils/teselas-cintas';
import { ALZA_ELEGIDA, ANIOS_POBLACION, CLASES_TRAFICO, DIRECCIONES, EXAGERACION, LIMITE_POLAR, SECTORES, SOL_DIRECCION, TESELA } from '../../capas/comun';
import type { AjusteIndustria, AutoRed, Avion, Barrios, BloqueArboles, Cauces, Cercas, Compacto, ElementoRed, FabricaMapa, FichaAgenda, Industria, Infraestructura, InstalacionAgua, Nube, PoblacionEdad, PoblacionVeredas, PoseAuto, ProyeccionVereda, ProyectoZona, RedesAgua, RefPin, Rio, Senales, TraficoPeaje, TraficoRed } from '../../capas/tipos';
import { CapaRelieve } from '../../capas/relieve';
import { CapaTerrenoNiveles } from '../../capas/terreno-niveles';
import { cargarIndiceOrtofoto, cargarRelieve, rutaOrtofoto } from '../../utils/niveles-carga';
import { CapaVias } from '../../capas/vias';
import { CapaSenalizacion } from '../../capas/senalizacion';
import { CapaAgua } from '../../capas/agua';
import { CapaEdificios, type AniosPrecalculados } from '../../capas/edificios';
import { CapaIndustrias } from '../../capas/industrias';
import { CapaEquipamientos, EquipamientosUbicados } from '../../capas/equipamientos';
import { CapaVegetacion } from '../../capas/vegetacion';
import { CapaTrafico } from '../../capas/trafico';
import { CapaAmbiente } from '../../capas/ambiente';
import { CapaCielo } from '../../capas/cielo';
import { CapaCamara } from '../../capas/camara';
import { CapaConduccion } from '../../capas/conduccion';
import { CapaRedes } from '../../capas/redes';
import { CapaRotulos } from '../../capas/rotulos';
import { CapaInteraccion } from '../../capas/interaccion';
import { AnaliticaService } from '../../../../core/services/analitica.service';
import { CapaAislamiento } from '../../capas/aislamiento';
import { CapaFichas } from '../../capas/fichas';
import { CapaRendimiento } from '../../capas/rendimiento';
import { CLAVE_CONTEXTO_PERDIDO, detectarPerfil } from '../../utils/perfil-equipo';
import { CapaTeselas3d } from '../../capas/teselas3d';

/** Municipio de la prueba de concepto (mismo id que en public/data/mapa). */
const ID_MUNICIPIO = 49;
/** Ciclos de la textura del agua por segundo (un ciclo ≈ 2 anchos de cauce). */
const VELOCIDAD_AGUA = 0.6;
/** Sin gestos ni movimiento de cámara durante este tiempo (ms), el mapa se dibuja a REPOSO_FPS (T16: batería y CPU). */
const REPOSO_MS = 20000;
const REPOSO_FPS = 10;
/**
 * Ancho (metros del modelo) de la ladera con que sube el borde de una vereda levantada. Con 30 m el corte es
 * casi vertical: la zona sube completa, como una pieza, y solo se retira del límite lo que cabe en una celda.
 */
const RAMPA_BORDE = 30;
/** Código DANE del municipio y años de población con que se fija cuántas viviendas se dibujan en cada vereda. */
const CODIGO_DANE = '05308';
const ANIO_INICIAL = 2025;

/**
 * Suelta la memoria de GPU de todo lo que cuelga de `raiz`: cada geometría, material y textura (las de los mapas del
 * material y las que van en uniforms de un ShaderMaterial), una sola vez aunque se compartan.
 */
function liberarArbol(raiz: THREE.Object3D): void {
  const geometrias = new Set<THREE.BufferGeometry>(), materiales = new Set<THREE.Material>(), texturas = new Set<THREE.Texture>();
  const textura = (v: unknown) => {
    if (v instanceof THREE.Texture) texturas.add(v);
    else if (Array.isArray(v)) for (const x of v) if (x instanceof THREE.Texture) texturas.add(x);
  };
  raiz.traverse(o => {
    const m = o as Partial<THREE.Mesh>;
    if (m.geometry instanceof THREE.BufferGeometry) geometrias.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) materiales.add(mat);
  });
  if (raiz instanceof THREE.Scene) { textura(raiz.background); textura(raiz.environment); }
  for (const mat of materiales) {
    for (const v of Object.values(mat)) textura(v);
    const uniforms = (mat as THREE.ShaderMaterial).uniforms;
    if (uniforms) for (const u of Object.values(uniforms)) textura(u?.value);
  }
  for (const g of geometrias) g.dispose();
  for (const m of materiales) m.dispose();
  for (const t of texturas) t.dispose();
}
/** scripts/generar_vias_meta.py: una fila por vía de vias-<id>.json: [carriles, sentido, superficie, puente, capa, vmax, nombre, andén, tipo]. */
interface ViasMeta { n: string[]; h: string[]; v: number[][] }
/** Repinta de grava o tierra las vías que la red oficial (IGAC) dice que no están pavimentadas (vias-estado-<id>.json). */
const USAR_ESTADO_VIAL = true;

interface Relieve {
  bbox: [number, number, number, number];
  nx: number;
  ny: number;
  min: number;
  max: number;
  /** alturas en decímetros, Int16 little-endian en base64 (relieve-<id>.json) */
  dm?: string;
  /** o ya leídas, si llegó en binario (T43, utils/relieve-binario.ts) */
  alturas?: Int16Array;
}

/** Vértices que suben y bajan con su vereda cuando esta se levanta. */
interface Capa {
  atributo: THREE.BufferAttribute;
  base: Float32Array;
  porPieza: number[][];
  /** 0–1 por vértice: el borde de la vereda sube poco a poco, no de golpe */
  peso: Float32Array;
}
interface Auto extends PoseAuto { calzada: number; s: number; i: number; v: number; carril: number; tipo: number; k: number; }
/** scripts/generar_industrias_catastro.py: bodega real del catastro que ocupa una fábrica (contorno en metros, en un marco con la fachada hacia +z). */
/** scripts/generar_tanques.py: tanques de almacenamiento [lon, lat, radio (m), alto (m)]. */
type Tanque = [number, number, number, number];
/** Renglón de «Lista de lugares» (T20): una vereda (índice de pieza) o un pin. */
interface ItemLista { clave: string; n: string; detalle: string; zona?: number; ref?: RefPin }
interface GrupoLista { id: string; nombre: string; color: string; glifo: string; items: ItemLista[] }

/** Panel lateral derecho de un pin: datos en forma de tooltip, que se irán ampliando. */
interface FichaPin {
  color: string; glifo: string; categoria: string; titulo: string;
  filas: { k: string; v: string }[];
  fuente: string;
  /** parámetros para abrir este punto en el mapa 2D (solo los equipamientos están allí) */
  mapa2d: { punto: string; lat: number; lng: number; desde: '3d' } | null;
  /** la coordenada es aproximada (centro de la vereda o estimada de la dirección) */
  aproximada: boolean;
  /** actividades próximas del espacio (supabase 026), si tiene alguna */
  agenda?: FichaAgenda | null;
}
interface ZonasPlan { fuente: string; zonas: Record<string, ProyectoZona[]>; }

interface FichaFabrica {
  nombre: string; sector: string; direccion: string; resumen: string; combustibles: string; control: string;
  emisiones: { k: string; v: string }[]; flujos: string;
}

interface Pajaro {
  /** posición respecto del guía: a un lado (ox), atrás hacia el sur (oz) y en altura (oy) */
  ox: number; oz: number; oy: number;
  y: number;
  fase: number;
  ritmo: number;
}

interface Neblina {
  /** cuál de las 4 texturas de bocanada usa */
  tex: number;
  /** posición actual y punto de origen al que vuelve a nacer cuando se va muy lejos */
  x: number; y: number; z: number;
  x0: number; z0: number;
  /** altura sobre el suelo */
  dy: number;
  ancho: number;
  fase: number;
}

/** Municipio vecino que asoma en el borde del relieve: muestras (x, y, z) de su parte visible y su rótulo. */
interface Vecino {
  nombre: string;
  geometria: Geometria;
  xs: Float32Array; ys: Float32Array; zs: Float32Array;
  rotulo: HTMLElement;
  medida?: { w: number; h: number };
}

interface Pieza {
  zona: Zona;
  geometria: Geometria;
  /** color de relleno (hex) */
  color: string;
  /** posición del rótulo (lon/lat) */
  rotulo: HTMLElement | null;
}

const TIPOS_ZONA: Record<string, string> = {
  VE: 'Vereda', CM: 'Cabecera municipal', CO: 'Centro poblado', CA: 'Caserío', IN: 'Inspección',
};

@Component({
  selector: 'app-mapa3d',
  standalone: true,
  // en móvil los controles y modos arrancan plegados; al conducir o elegir salida siempre se ven (hay que poder salir)
  host: { '[class.ctl-plegado]': '!controlesAbiertos() && !conduciendo() && !eligiendoSalida()', '[class.conduce]': 'conduciendo()',
    '(document:keydown.escape)': 'alEscape($event)' },
  imports: [DecimalPipe, RouterLink, CargadorComponent, FuentesLicenciasComponent],
  templateUrl: './mapa3d.component.html',
  styleUrl: './mapa3d.component.css',
})
export class Mapa3dComponent implements AfterViewInit {
  @ViewChild('lienzo', { static: true }) lienzo!: ElementRef<HTMLDivElement>;
  @ViewChild('tilt', { static: true }) capaTilt!: ElementRef<HTMLDivElement>;
  /** tilt-shift al acercarse; en false nunca se desenfoca */
  tiltShift = true;
  /** fuerza actual del tilt-shift (0–1, se suaviza hacia la deseada) y desenfoque escrito en el CSS */
  tiltK = 0;
  /** flechas pulsadas para desplazar el mapa, si va con Shift y la velocidad actual (se acelera y frena suave) */
  readonly flechas = new Set<string>();
  flechaRapida = false;
  @ViewChild('rotulos', { static: true }) contenedorRotulos!: ElementRef<HTMLDivElement>;
  @ViewChild('barraLey', { static: true }) private barraLey!: ElementRef<HTMLDivElement>;
  readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly http = inject(HttpClient);
  /** archivos que también leen otras vistas (la portada, la ficha de responsables): se piden una sola vez */
  private readonly datos = inject(DatosJsonService);
  readonly ruta = inject(ActivatedRoute);
  readonly enrutador = inject(Router);
  private readonly mapa = inject(MapaService);
  /** estadísticas de uso anónimas: solo miden con el aviso de privacidad aceptado */
  readonly analitica = inject(AnaliticaService);
  readonly zona = inject(NgZone);
  readonly destroyRef = inject(DestroyRef);
  private readonly consentimiento = inject(ConsentimientoService);

  readonly cargando = signal(true);
  /** avance de la carga, de 0 a 100: descarga de datos (hasta 30) y construcción de la escena por etapas */
  readonly progreso = signal(0);
  avanzar(p: number) { this.progreso.update(a => Math.max(a, Math.min(100, Math.round(p)))); }
  /** Tiempos de cada etapa de la carga (T8): marcas de rendimiento; el resumen solo con ?perf */
  private readonly medir = new MedirCarga();
  readonly error = signal('');
  /** el navegador cerró el contexto WebGL (webglcontextlost): el lienzo queda en negro y se ofrece volver a cargar */
  readonly contextoPerdido = signal(false);
  @ViewChild('btnRecargar') private btnRecargar?: ElementRef<HTMLButtonElement>;
  readonly seleccion = signal<Zona | null>(null);
  readonly pinFicha = signal<FichaPin | null>(null);
  /** Franja inferior de la zona: categorías del acordeón horizontal y la que está desplegada. */
  readonly seccionesDet = [
    { id: 'pob', glifo: '👥', nombre: 'Población y viviendas' },
    { id: 'infra', glifo: '🏛️', nombre: 'Infraestructura' },
    { id: 'proy', glifo: '📋', nombre: 'Proyectos y responsables' },
  ] as const;
  readonly seccionDet = signal(0);
  poblacionActual(anios: readonly { actual: boolean; pob: number }[]): number {
    return (anios.find(a => a.actual) ?? anios[anios.length - 1])?.pob ?? 0;
  }
  /** modo fotografía: sin rótulos, pines ni aros de luz */
  readonly modoFoto = signal(false);
  /** controles (zoom, vista general) y modos (foto, volar, conducir): en pantallas angostas arrancan plegados */
  readonly controlesAbiertos = signal(typeof matchMedia === 'function' ? !matchMedia('(max-width: 640px)').matches : true);
  /** al abrirse una tarjeta o ficha (capa, vereda, lugar, industria, río, red) los controles se pliegan para dejarle el espacio;
   *  se pueden volver a abrir con el botón */
  private readonly plegarAlAbrirFicha = effect(() => {
    const abierta = !!(this.capaInfo() || this.seleccion() || this.pinFicha() || this.fabricaSeleccion() || this.redSeleccion() || this.rioSeleccion());
    if (abierta) this.controlesAbiertos.set(false);
  });
  readonly conduciendo = signal(false);
  /** tras pulsar el carro: el próximo clic en el mapa marca dónde empezar a conducir */
  readonly eligiendoSalida = signal(false);
  readonly cayo = signal(false);
  conduccion?: Conduccion | Avioneta;
  carro?: Conduccion;
  avioneta?: Avioneta;
  /** vehículo elegido: el carro por las vías o la avioneta */
  readonly vehiculo = signal<'carro' | 'avion'>('carro');
  /** distancia al borde de la calzada más cercana (negativa sobre ella), para que el carro suba al asfalto */
  holguraConduccion?: (x: number, z: number) => [number, number, number, number, number];
  /** Ancho y altura de las calles ajustados a las fachadas y al relieve (scripts/asentar_vias_edificios.py); null = vías de ancho fijo. */
  rasante: Rasante | null = null;
  @ViewChild('hudVelocidad') hudVelocidad?: ElementRef<HTMLElement>;
  @ViewChild('hudZona') hudZona?: ElementRef<HTMLElement>;
  @ViewChild('hudAltura') hudAltura?: ElementRef<HTMLElement>;
  readonly anio = signal(ANIO_INICIAL);
  readonly hayPoblacion = signal(false);
  readonly aniosPoblacion = ANIOS_POBLACION;

  renderer!: THREE.WebGLRenderer;
  escena = new THREE.Scene();
  /**
   * T12 · Un grupo con nombre por capa (terreno, calzada, aceras, edificios, árboles…) colgado de la escena: así se puede
   * medir cuánto cuesta cada una (`?capas`) y, más adelante, apagar o simplificar una capa entera. Los grupos están en el
   * origen y sin `renderOrder`, de modo que el orden de dibujo y las posiciones son los mismos que con todo suelto.
   */
  gruposCapa = new Map<string, THREE.Group>();
  /** T13: cintas de todo el municipio partidas en teselas; antes de cada dibujo se deja solo lo que ve la cámara */
  readonly teselasCintas = new TeselasCintas();
  teselar<T extends THREE.Mesh | null | undefined>(m: T): T {
    this.escena.onBeforeRender = (_r, _e, cam) => this.teselasCintas.actualizar(cam);
    return this.teselasCintas.teselar(m);
  }
  /** T46: como `teselar`, cediendo el hilo entre tramos (cintas grandes) */
  teselarPorTramos<T extends THREE.Mesh | null | undefined>(m: T, ceder: () => Promise<void>): Promise<T> {
    this.escena.onBeforeRender = (_r, _e, cam) => this.teselasCintas.actualizar(cam);
    return this.teselasCintas.teselarPorTramos(m, ceder);
  }
  grupoCapa(nombre: string): THREE.Group {
    let g = this.gruposCapa.get(nombre);
    if (!g) { g = new THREE.Group(); g.name = nombre; this.gruposCapa.set(nombre, g); }
    if (g.parent !== this.escena) this.escena.add(g);
    return g;
  }
  /** Cuelga los objetos del grupo de su capa. `ruta` es «capa» o «capa/nombre de la malla»; devuelve el primer objeto. */
  enCapa<T extends THREE.Object3D | null | undefined>(ruta: string, o: T, ...mas: THREE.Object3D[]): T {
    const corte = ruta.indexOf('/');
    const capa = corte < 0 ? ruta : ruta.slice(0, corte), nombre = corte < 0 ? '' : ruta.slice(corte + 1);
    const g = this.grupoCapa(capa);
    for (const x of [o, ...mas]) {
      if (!x) continue;
      x.name = nombre || x.name || capa;
      x.traverse(c => { c.name ||= `${x.name} · ${c.type}`; });     // las piezas sin nombre propio llevan el de su malla
      g.add(x);
    }
    return o;
  }
  resumenCapas(imprimir = true): { capa: string; mallas: number; triangulos: number; trisAhora: number; llamadas: number; llamadasAhora: number; sombra: number; geometriaMB: number }[] { return this.capaRendimiento.resumenCapas(imprimir); }
  camara!: THREE.PerspectiveCamera;
  controles!: OrbitControls;
  terreno!: THREE.Mesh;
  proxy!: THREE.Mesh;
  raycaster = new THREE.Raycaster();
  private animacion = 0;
  vuelo: { t0: number; dur: number; p0: THREE.Vector3; p1: THREE.Vector3; o0: THREE.Vector3; o1: THREE.Vector3 } | null = null;

  // relieve y proyección local (metros, con el norte hacia -z)
  relieve!: Relieve;
  alturas!: Int16Array;
  lon0 = 0;
  lat0 = 0;
  mLon = 1;
  readonly mLat = 110574;
  ancho = 0;
  alto = 0;

  // pintura
  piezas: Pieza[] = [];
  foto: HTMLImageElement | null = null;
  texturaColor!: THREE.CanvasTexture;
  lienzoLimpio!: HTMLCanvasElement;
  lienzoConZonas!: HTMLCanvasElement;
  lienzoIds!: HTMLCanvasElement;
  ctxIds!: CanvasRenderingContext2D;
  texturaResalte!: THREE.CanvasTexture;
  hover = -1;
  bordeClaves = '';
  bordeMunicipio: THREE.Object3D[] = [];
  /** visibilidad de los objetos de marcación antes de entrar al modo fotografía */
  private visiblesAntesFoto = new Map<THREE.Object3D, boolean>();
  bordesHover = new Map<number, THREE.Group>();
  // levantamiento de las veredas
  capas: Capa[] = [];
  /** identificador de vereda + 1 por píxel del croquis (0 = ninguna) */
  mapaIds!: Uint8Array;
  alzado: number[] = [];
  elegida = -1;
  pulsado: { x: number; y: number } | null = null;
  sol!: THREE.DirectionalLight;
  /** momento del día elegido y ambiente que se ve ahora (se mezcla hacia el elegido en ~2,5 s; utils/ambiente) */
  readonly momento = signal<MomentoDia>('dia');
  readonly nombreMomento = NOMBRE_MOMENTO;
  readonly ambiente: Ambiente = clonarAmbiente(AMBIENTES.dia);
  ambienteDesde: Ambiente = clonarAmbiente(AMBIENTES.dia);
  transicionAmbiente = 1;
  /** brillo de ventanas (fachadas) y luces del pueblo, compartido por sus materiales */
  readonly uVentanas = { value: 0 };
  /** cuánto oscurecen las nubes el terreno según el momento del día */
  readonly uSombraNubes = { value: 1 };
  lucesPueblo?: THREE.Points;
  atlasNoche?: THREE.CanvasTexture;
  readonly uAtlasNoche: { value: THREE.Texture | null } = { value: null };
  readonly uSinLuz = { value: 1 };
  // sombras bajo demanda: el mapa solo se repinta cuando algo que proyecta sombra cambió
  sombraTerreno?: THREE.Mesh;
  /** Cantera con bancos escalonados: parche fino que reemplaza al terreno en su rectángulo (ver utils/cantera.ts). */
  cantera: Cantera | null = null;
  sombraCantera?: THREE.Mesh;
  // sombra de las nubes en una textura sobre todo el terreno, repintada cada dos cuadros
  rtNubes!: THREE.WebGLRenderTarget;
  /** cielo de fondo: degradado, sol y cúmulos volumétricos; se dibuja antes que el mapa (utils/cielo-volumetrico) */
  cielo?: CieloVolumetrico;
  /** cúmulos volumétricos sobre el valle; se crean cuando ya existe el relieve grueso (su profundidad los tapa) */
  cumulos?: CumulosValle;
  // normales del terreno: solo se recalculan las de las veredas que se movieron
  capaTerreno!: Capa;
  sombraSucia = true;
  // resolución dinámica: baja mientras la cámara se mueve y la máquina no da abasto
  ratioMax = 1;
  ultimoMovimiento = 0;
  // ritmo de cuadros: 60 por segundo mientras se usa el mapa, 30 tras un segundo quieto, 10 tras 20 s sin nadie (T16)
  // y ninguno si el lienzo no se ve o la pestaña está oculta
  ultimaActividad = 0;
  /**
   * Bandera explícita para no bajar nunca a 10 cuadros por segundo: grabaciones de pantalla, recorridos o mediciones que
   * corren sin tocar el mapa. Se enciende con `?ritmo=pleno` (también la encienden `?perf` y `?capas`) o desde la consola.
   * Los grabadores de video (video-alcaldes, video-territorio) detienen el bucle y dibujan solos: no la necesitan.
   */
  ritmoPleno = typeof location !== 'undefined'
    && (['perf', 'capas'].some(k => new URLSearchParams(location.search).has(k)) || new URLSearchParams(location.search).get('ritmo') === 'pleno');
  /** T47 · Presupuesto según el equipo (utils/perfil-equipo.ts); se decide una vez al abrir el mapa. */
  readonly perfil = detectarPerfil();
  /**
   * Modo ligero (T15, perfiles `medio` y `bajo`): árboles siempre en la versión simple, bosque más ralo, sin cercas (ni se
   * descargan), fachadas detalladas solo de cerca, menos autos y gente. Nada de lo ubicado cambia de sitio.
   */
  readonly ligero = this.perfil.nombre !== 'alto';
  private proximoCuadro = 0;
  private lienzoVisible = true;
  private camaraRitmo = new THREE.Vector3();
  private objetivoRitmo = new THREE.Vector3();
  // último movimiento del cursor sin atender: el hover (pines, rótulos, veredas, ríos) se calcula una vez por cuadro
  moverPendiente: PointerEvent | null = null;
  perf: { el: HTMLElement; acumulado: number; cuadros: number; sombras: number; msActualizar: number; msRender: number } | null = null;
  nubes: Nube[] = [];
  nieblas: Neblina[] = [];
  /** toda la niebla es un solo cuadrado instanciado que mira a la cámara (una llamada de dibujo en vez de un sprite por banda) */
  nieblaInst: { malla: THREE.Mesh; pos: Float32Array; esc: Float32Array; op: Float32Array; tex: Float32Array; atributos: THREE.InstancedBufferAttribute[]; orden: number[]; prof: Float32Array } | null = null;
  /** etiquetas de OSM de cada vía (vias-meta) */
  viasMeta: ViasMeta | null = null;
  /** huellas del catastro, para que las esquinas de los cruces no las pisen */
  catastroVias: Compacto | null = null;
  /** superficie de las vías como una sola unión (scripts/generar_calzada.py); null si no hay o no corresponde a la rasante */
  calzadaUnion: Pick<CalzadaUnion, 'cortes'> | null = null;
  calzadaHilo: CalzadaEnHilo | null = null;
  pintarCalzada: (() => Promise<void>) | null = null;
  /**
   * T42 · Con teselas, el catastro completo (contornos de cada construcción) no se baja al abrir: lo piden las cajas de
   * la cámara y del carro y las luces de noche (capas/teselas3d.ts). Sin teselas, o si el precálculo de años no casa,
   * ya está cargado y esto no hace nada.
   */
  cargarCatastro: () => Promise<void> = () => Promise.resolve();
  mallasSenalizacion: THREE.Mesh[] = [];
  autos: Auto[] = [];
  fabricas: FabricaMapa[] = [];
  anilloFabrica: THREE.Mesh | null = null;
  fabricaHover = -1;
  /** Puntos de interés (colegios, hospitales, canchas...) con el edificio que los representa (SitioEquipamiento). */
  equipamientos: SitioEquipamiento[] = [];
  /**
   * T19a · Espacio público, un módulo por tipo (utils/espacio-publico/), todos con cargar / construir / mostrar / liberar.
   * El componente solo los orquesta: descarga sus datos, les presta el entorno y los construye en su turno.
   */
  readonly edificiosPublicos = new EdificiosPublicos();
  /** T19b · Sitios fijos, fusiones y partes del municipio (public/data/mapa3d/sitios-<id>.json), llegan con los equipamientos. */
  sitios: SitiosMunicipio = SIN_SITIOS;
  private readonly jardines = new Jardines();
  private readonly piscinas = new Piscinas();
  private readonly canchas = new Canchas();
  private readonly parcelas = new Parcelas();
  /** lo que los módulos de espacio público necesitan del componente */
  readonly entornoEspacio: EntornoEspacio = {
    proyeccion: () => ({ lon0: this.lon0, lat0: this.lat0, mLon: this.mLon, mLat: this.mLat }),
    aX: lon => this.aX(lon),
    aZ: lat => this.aZ(lat),
    alturaEn: (lon, lat) => this.alturaEn(lon, lat),
    alturaSuelo: (lon, lat) => this.alturaSuelo(lon, lat),
    alturaXZ: (x, z) => this.alturaXZ(x, z),
    calzadaXZ: (x, z) => this.capaVias.calzadaXZ(x, z),
    distanciaVia: (x, z) => this.rasante?.consultar(x, z)?.d ?? 9,
    idEn: (lon, lat) => this.idEn(lon, lat),
    pesoBorde: (lon, lat, id) => this.pesoBorde(lon, lat, id),
    desdeDeltas: (a, k, desde) => this.desdeDeltas(a, k, desde),
    bajoEquipamiento: (x, z) => this.capaEquipamientos.bajoEquipamiento(x, z),
    bajoHuellaEquipamiento: (x, z) => this.capaEquipamientos.bajoHuellaEquipamiento(x, z),
    claveTesela: (x, z) => this.claveTesela(x, z),
    acolchar: geo => this.acolchar(geo),
    ceder: () => this.ceder(),
    enCapa: (ruta, o) => this.enCapa(ruta, o),
    teselar: m => this.teselar(m),
    registrarCapa: (atributo, ids, pesos) => this.registrarCapa(atributo, ids, pesos),
  };
  inicioEquip: number[] = [];
  iconosEquip: Icono[] = [];
  /** señal roja de los espacios con actividad agendada (026) y a qué ícono de equipamiento se prende cada una */
  balizas: Balizas | null = null;
  readonly agendaEspacios = inject(AgendaEspaciosService);
  agendaPorId = new Map<string, AgendaEspacio>();
  /** pin del mapa (`tipo:índice`) → espacio con agenda: así el clic en el ícono también muestra las actividades */
  readonly espacioDeRef = new Map<string, string>();
  /** íconos de espacios con actividad agendada: se ven aunque su capa de la leyenda esté apagada, con la señal roja en la esquina */
  readonly iconosConAgenda = new Set<Icono>();
  /** tipos de edificio cuyos pines se muestran (la leyenda los deja apagados al inicio) */
  readonly capasActivas = signal<ReadonlySet<string>>(new Set());
  readonly leyenda = [
    ...CATEGORIAS.map(c => ({ id: c.id as string, nombre: c.nombre, color: c.color, glifo: GLIFO[c.id] })),
    { id: 'industria', nombre: 'Industrias', color: COLOR_INDUSTRIA, glifo: GLIFO.industria },
  ];
  /** con una zona elegida solo se ven los pines de esa zona, y solo de los tipos activados en la leyenda */
  readonly pinVisible = (ic: Icono): boolean =>
    !this.modoFoto() && (this.aisladas.size
      // zona aislada (doble clic): salen todos sus iconos, aunque su tipo esté apagado en la leyenda
      ? ic.zona !== undefined && this.aisladas.has(ic.zona)
      : (this.capasActivas().has(ic.cat) || this.iconosConAgenda.has(ic) || (this.subterraneo() && ic.cat.startsWith('srv-'))) && (this.elegida < 0 || ic.zona === this.elegida));

  /** Redes de servicios (alta tensión, subestaciones, plantas): un grupo que la barra de controles enciende y apaga. */
  readonly redesVisibles = signal(false);   // el mapa abre sin capas encendidas
  grupoRedes: THREE.Group | null = null;
  alternarRedes(): void {
    this.capaRedes.soltarRed();
    this.redesVisibles.update(v => !v);
    if (this.grupoRedes) this.grupoRedes.visible = this.redesVisibles();
  }

  alternarCapa(id: string): void {
    const encendida = !this.capasActivas().has(id);
    this.analitica.evento('mapa3d_capa', { nombre: this.leyenda.find(l => l.id === id)?.nombre ?? id, encendida });
    this.capasActivas.update(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  /** Apaga de una vez todos los tipos de iconos encendidos en la leyenda. */
  limpiarCapas(): void {
    this.capasActivas.set(new Set());
    this.capaInfo.set(null);
  }

  // ───────────────── tarjeta de la capa tocada en la barra ─────────────────
  /** capa cuya tarjeta de resumen está abierta y centro horizontal de su ícono dentro de la barra */
  readonly capaInfo = signal<{ id: string; x: number } | null>(null);
  private tCapaInfo = 0;
  nBarrios = 0;

  mostrarCapa(ev: Event, id: string): void {
    clearTimeout(this.tCapaInfo);
    // se llama después de alternar la capa: si quedó apagada no hay nada que resumir
    if (!this.resumenCapa(id).activa) { this.capaInfo.set(null); return; }
    const boton = (ev.currentTarget ?? ev.target) as HTMLElement;
    const caja = boton.getBoundingClientRect(), barra = this.barraLey.nativeElement.getBoundingClientRect();
    this.capaInfo.set({ id, x: caja.left + caja.width / 2 - barra.left });
    // se cierra sola a los 8 s, o al tocar el mapa u otra capa
    clearTimeout(this.tCapaInfo);
    this.tCapaInfo = window.setTimeout(() => this.capaInfo.set(null), 8000);
  }

  /** Resumen de una capa con lo que ya está cargado: cuántos elementos, de qué tipos y de qué fuente salen. */
  resumenCapa(id: string): { nombre: string; glifo: string; color: string; activa: boolean; total: number | null; unidad: string; texto: string; tipos: { t: string; n: number }[]; fuentes: string[] } {
    const contar = (vals: string[]) => {
      const m = new Map<string, number>();
      for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
      return [...m].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => ({ t, n }));
    };
    const unicas = (vals: (string | undefined)[]) => [...new Set(vals.filter((v): v is string => !!v))].slice(0, 3);
    const cat = CATEGORIA.get(id as never) as { nombre: string; color: string } | undefined;
    if (cat) {
      const qs = this.equipamientos.filter(q => q.datos.p.c === id);
      return { nombre: cat.nombre, glifo: GLIFO[id as keyof typeof GLIFO], color: cat.color, activa: this.capasActivas().has(id),
        total: qs.length, unidad: qs.length === 1 ? 'lugar' : 'lugares',
        texto: 'Lugares registrados en el municipio. Toca un pin en el mapa para ver su ficha completa.',
        tipos: contar(qs.map(q => q.datos.p.t)), fuentes: unicas(qs.map(q => q.datos.p.f)) };
    }
    const srv = SERVICIOS.find(s => s.id === id);
    if (srv || id === 'servicios') {
      const es = this.servicios.filter(e => (srv ? e.pin!.cat === id : true));
      const grupo = srv ?? SERVICIOS_GRUPO;
      return { nombre: grupo.nombre, glifo: grupo.glifo, color: grupo.color,
        activa: srv ? this.capasActivas().has(id) : this.serviciosActivos() === this.subtiposServicios.length,
        total: es.length, unidad: es.length === 1 ? 'instalación' : 'instalaciones',
        texto: srv ? 'Instalaciones de este servicio público en el municipio.' : 'Energía, acueducto, alcantarillado, gas y demás instalaciones de servicios públicos.',
        tipos: contar(es.map(e => e.pin!.tipo)), fuentes: unicas(es.map(e => e.pin!.fuente)) };
    }
    switch (id) {
      case 'industria':
        return { nombre: 'Industrias', glifo: GLIFO.industria, color: COLOR_INDUSTRIA, activa: this.capasActivas().has(id),
          total: this.fabricas.length, unidad: this.fabricas.length === 1 ? 'industria' : 'industrias',
          texto: 'Empresas con fuentes fijas de emisión: qué queman, cómo controlan el humo y cuánto emiten al año.',
          tipos: contar(this.fabricas.map(f => SECTORES[f.datos.c] ?? f.datos.c)), fuentes: ['Inventario de emisiones atmosféricas · Corantioquia 2021'] };
      case 'rios':
        return { nombre: 'Ríos y quebradas', glifo: '≈', color: '#ffb300', activa: this.sistemaHidrico(), total: null, unidad: '',
          texto: 'Resalta el río Medellín (Aburrá), las quebradas, los lagos y los embalses, con el nombre de cada uno. Toca un cauce para ver su detalle.',
          tipos: [], fuentes: ['IGAC, drenajes 1:100.000', 'OpenStreetMap'] };
      case 'nombres-rios': {
        const n = this.capaAgua.riosConNombre().length;
        return { nombre: 'Nombres de ríos', glifo: '🏷️', color: '#2c88c8', activa: this.nombresRios(), total: n || null, unidad: n === 1 ? 'río o quebrada' : 'ríos y quebradas',
          texto: 'Pone el nombre sobre cada río y quebrada con nombre registrado; al acercarte aparecen los más pequeños. Los nombres deducidos de la red no se rotulan.',
          tipos: [], fuentes: ['IGAC, drenajes 1:100.000', 'OpenStreetMap'] };
      }
      case 'sub':
        return { nombre: 'Subterráneo', glifo: '🕳️', color: '#a1887f', activa: this.subterraneo() || this.cargandoRedesAgua(),
          total: this.elementosAgua.length || null, unidad: 'tramos y puntos',
          texto: 'Vuelve el terreno transparente para ver las redes de acueducto y alcantarillado bajo el suelo.',
          tipos: contar(this.elementosAgua.map(e => e.detalle.split(' · ')[0])), fuentes: ['Redes de acueducto y alcantarillado de EPM'] };
      case 'barrios':
        return { nombre: 'Barrios', glifo: '🏘️', color: '#ce93d8', activa: this.barriosVisibles() || this.cargandoBarrios(),
          total: this.nBarrios || null, unidad: 'barrios',
          texto: 'Límites de los barrios del casco urbano, con su nombre.',
          tipos: [], fuentes: ['Catastro AMVA (límites)', 'PBOT de Girardota 2020 (nombres)'] };
      case 'trafico': {
        const p = this.datosFlujo?.proy;
        const medio = p?.escenarios['medio'];
        return { nombre: 'Tráfico estimado', glifo: '🚗', color: '#ef6c00', activa: this.flujoVisible() || this.cargandoFlujo(),
          total: this.flujoPeaje() || null, unidad: 'veh/día en el peaje',
          texto: p && medio
            ? `Vehículos por día en cada vía (sin motos), con un modelo calibrado con el conteo del peaje ${p.peaje} en ${p.base.anio}. `
              + `El peaje crece ${(p.modelo.crec_tendencia * 100).toFixed(1)} % al año; en el escenario medio llegaría a `
              + `${(Math.round(medio['2030'].tpd / 100) * 100).toLocaleString('en-US')} veh/día en 2030 y `
            + `${(Math.round(medio['2035'].tpd / 100) * 100).toLocaleString('en-US')} en 2035.`
            : 'Vehículos por día en cada vía (sin motos), con un modelo calibrado con el conteo de un peaje.',
          tipos: this.datosFlujo ? contar(this.datosFlujo.red.tramos.map(t => `confianza ${t.conf}`)) : [],
          fuentes: [p ? `ANI · peaje ${p.peaje}` : 'ANI · peaje', 'Catastro AMVA', 'DANE · proyección 2025', 'Modelo RECUAPP'] };
      }
      default:
        return { nombre: 'Redes', glifo: '🔌', color: '#4db6ac', activa: this.redesVisibles(),
          total: this.elementosEnergia.length || null, unidad: 'elementos',
          texto: 'Líneas de alta tensión, subestaciones y plantas visibles sobre el terreno.',
          tipos: contar(this.elementosEnergia.map(e => e.detalle.split(' · ')[0])), fuentes: ['OpenStreetMap'] };
    }
  }
  auraIndustrias: Aura | null = null;
  agrupadorIconos: ReturnType<typeof crearAgrupador> | null = null;
  equipHover = -1;
  rotuloEquip: HTMLElement | null = null;
  anilloHover: THREE.Mesh | null = null;
  readonly fabricaSeleccion = signal<FichaFabrica | null>(null);
  /** Cápsulas de zona visibles en pantalla, de mayor a menor prioridad: tapan lo que tengan detrás al pasar o hacer clic. */
  cajasRotulos: { id: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  /** todas las bocanadas de humo de las chimeneas: una sola llamada de dibujo en vez de una por bocanada */
  humoInst?: { malla: THREE.Mesh; pos: Float32Array; esc: Float32Array; rot: Float32Array; col: Float32Array; op: Float32Array; atributos: THREE.InstancedBufferAttribute[]; rotAcum: Float32Array };
  geoIndustrias: THREE.BufferGeometry | null = null;
  matIndustrias: THREE.Material | null = null;
  autosRed: AutoRed[] = [];
  /** por tipo de FLOTA: las mallas instanciadas de sus piezas (comparten las matrices) */
  flota: THREE.InstancedMesh[][] = [];
  /**
   * Detalle según la distancia (T14), por tipo de FLOTA: la caja que se dibuja en vez del modelo a más de
   * DISTANCIA_VEHICULO_SIMPLE; la pose de cada vehículo (matriz, en el orden de su `k`) antes de repartirlo entre el
   * modelo completo y la caja; su color de carrocería (o null si el tipo no se pinta) y el radio para el cono de la cámara.
   */
  flotaSimple: (THREE.InstancedMesh | null)[] = [];
  geoAutos: THREE.BufferGeometry[] = [];
  matAutos: THREE.Material[] = [];
  /** por tipo de GENTE: su malla instanciada (solo con las personas que caen dentro del radio de vista) */
  mallasGente: (THREE.InstancedMesh | null)[] = [];
  geoGente: THREE.BufferGeometry[] = [];
  matGente: THREE.Material | null = null;
  pajaros: Pajaro[] = [];
  avion: Avion | null = null;
  brilloLuz: THREE.Texture | null = null;
  /** la estela entera es una sola malla instanciada (una llamada de dibujo en vez de una por bocanada) */
  estelaMalla?: THREE.Mesh;
  nubeAvion: { x: number; y: number; z: number; sprites: THREE.Sprite[] } | null = null;
  texturasConfluencia: THREE.Texture[] = [];
  materialesConfluencia: THREE.Material[] = [];
  rutaPajaros: { x: number; z: number } | null = null;
  tiempoPajaros = 0;
  geosPajaros: THREE.BufferGeometry[] = [];
  materialesPajaros: THREE.Material[] = [];
  /** la bandada entera es una malla instanciada; `iAla` lleva los ángulos de hombro y codo de cada pájaro */
  mallaPajaros: THREE.InstancedMesh | null = null;
  disco: THREE.Sprite | null = null;
  texturasNubes: THREE.Texture[] = [];
  mallasEdificios: THREE.Mesh[] = [];
  mallasFachadas: { malla: THREE.Mesh; centro: THREE.Vector3 }[] = [];
  texCercas?: THREE.CanvasTexture;
  matCercas?: THREE.MeshStandardMaterial;
  mallasCercas: { malla: THREE.Mesh; centro: THREE.Vector3; alcance: number }[] = [];
  matTejado?: THREE.MeshStandardMaterial;
  atlasFachadas?: THREE.CanvasTexture;
  matFachadas?: THREE.MeshStandardMaterial;
  /** árboles del casco urbano (de jardín y de calle) que se suman a la vegetación general */
  arbolesUrbanos: { lon: number; lat: number; x: number; z: number }[] = [];
  /** Cajas de las viviendas por tesela y círculos de los equipamientos: la cámara no los atraviesa. */
  cajasViv = new Map<number, { x0: number; x1: number; z0: number; z1: number; top: number; id: number; poli: number[] }[]>();
  tanques: Tanque[] = [];
  cajasEquip: CajaEquipamiento[] = [];
  // edificios dibujados según la población del año elegido
  edificiosBase: Compacto | null = null;
  poblacion: PoblacionVeredas | null = null;
  /** proyección por sexo y edad de la cabecera y cada vereda (2018–2050) */
  edad: PoblacionEdad | null = null;
  /** año que se está viendo con el deslizador, antes de soltarlo (el mapa se redibuja al soltar) */
  readonly anioVista = signal<number | null>(null);
  zonasPlan: ZonasPlan | null = null;
  capasEdificios: Capa[] = [];
  /** vereda (índice) → población y viviendas del año elegido */
  datosPorVereda = new Map<number, { pob: number; viv: number }>();
  /** un grupo por tesela: con detalle completo y con la versión simple que se usa de lejos */
  teselasArboles: { cerca: THREE.InstancedMesh; medio?: THREE.InstancedMesh; lejos: THREE.InstancedMesh; centro: THREE.Vector3; bloque?: BloqueArboles }[] = [];
  /** bloques de 3 × 3 km con la versión simple de todas sus teselas en una malla: se usan cuando ninguna está cerca */
  bloquesArboles: BloqueArboles[] = [];
  texturaRio: THREE.CanvasTexture | null = null;
  readonly rios = new Map<string, Rio>();
  haloHover: THREE.Mesh | null = null;
  haloElegido: THREE.Mesh | null = null;
  haloSistema: THREE.Mesh | null = null;
  halosLagos: THREE.Mesh[] = [];
  /** Capa de la leyenda que deja resaltados (como seleccionados) todos los ríos y quebradas a la vez. */
  readonly sistemaHidrico = signal(false);
  alternarSistemaHidrico(): void {
    this.sistemaHidrico.update(v => !v);
    this.capaAgua.pintarHalos();
    for (const h of this.halosLagos) h.visible = this.sistemaHidrico();
  }
  /** Capa de la leyenda que rotula con su nombre cada río y quebrada (los deducidos de la red no llevan). */
  readonly nombresRios = signal(false);
  alternarNombresRios(): void { this.nombresRios.update(v => !v); }
  /** Tooltip junto al cursor con lo recolectado del cauce que se señala (null: ninguno). */
  readonly tipRio = signal<{ x: number; y: number; izq: boolean; arriba: boolean; nombre: string; tipo: string;
    filas: { k: string; v: string }[]; nota: string } | null>(null);
  rioHover: string | null = null;
  rioElegido: string | null = null;
  rotuloRio: HTMLElement | null = null;
  /** municipios colindantes que caen dentro del relieve (zonas limítrofes) */
  vecinos: Vecino[] = [];
  /** municipio vecino bajo el cursor (índice en vecinos) o -1 */
  vecinoHover = -1;
  /** croquis de identificadores de los vecinos (rojo = (i + 1) * 30), para saber cuál está bajo el cursor */
  ctxVecinos: CanvasRenderingContext2D | null = null;
  /** cápsulas de vecinos dibujadas en pantalla, para el hover sobre el nombre */
  cajasVecinos: { id: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  readonly rioSeleccion = signal<{ nombre: string; detalle: string } | null>(null);
  /** levantamiento actual de cada vereda para la GPU (los árboles lo leen como uniform) */
  readonly alzadoGpu = new Float32Array(32);
  giroPendiente = 0;
  inclinacionPendiente = 0;
  zoomPendiente = 0;

  ngAfterViewInit(): void {
    this.medir.inicio();
    // T40: con ?perf, los scripts de medición leen el componente en la compilación de producción (sin ng.getComponent)
    if (this.medir.activo || new URLSearchParams(location.search).has('tiles')) (window as unknown as { __mapa3d?: unknown }).__mapa3d = this;
    // la primera visita abre el tutorial (mientras el territorio termina de cargar); después queda en el ícono de ayuda
    let visto = false;
    try { visto = localStorage.getItem('mapa3d-tutorial-visto') === '1'; } catch { /* sin almacenamiento */ }
    // solo cuando el mapa está a la vista: en la portada larga vive entre otras secciones, y abrirlo fuera de
    // pantalla arrastraba la página hasta aquí (quien llegaba por /plan terminaba en el mapa)
    if (!visto) {
      this.tutorialVisto.set(false);
      let reloj: ReturnType<typeof setTimeout> | null = null;
      const obsTuto = new IntersectionObserver(([e]) => {
        if (reloj) { clearTimeout(reloj); reloj = null; }
        if (!e.isIntersecting) return;
        reloj = setTimeout(() => { obsTuto.disconnect(); if (!this.tutorialVisto()) this.abrirTutorial(); }, 600);
      }, { threshold: 0.6 });
      // y después del aviso de privacidad de la primera visita: antes salían los dos a la vez, uno encima del otro
      const cancelarEspera = this.consentimiento.alAceptar(() => obsTuto.observe(this.host.nativeElement));
      this.destroyRef.onDestroy(() => { cancelarEspera(); obsTuto.disconnect(); if (reloj) clearTimeout(reloj); });
    }

    // La leyenda superior puede ocupar una o varias filas: los paneles se ubican debajo de su altura real.
    const obsLey = new ResizeObserver(() =>
      this.host.nativeElement.style.setProperty('--alto-ley', `${this.barraLey.nativeElement.offsetHeight}px`));
    obsLey.observe(this.barraLey.nativeElement);
    this.destroyRef.onDestroy(() => obsLey.disconnect());

    // Si se pide otra sección (menú lateral, enlaces) mientras se vuela, se conduce o se elige el punto de salida, el vehículo se
    // baja solo: antes el candado de la página devolvía el scroll a donde estaba y no dejaba salir del mapa.
    const subNav = this.enrutador.events.subscribe(e => {
      if (!(e instanceof NavigationStart)) return;
      if (this.conduciendo()) this.capaConduccion.salirDeConducir();
      if (this.eligiendoSalida()) this.cancelarSalida();
    });
    this.destroyRef.onDestroy(() => subNav.unsubscribe());

    // T42: con teselas (lo normal; ?tiles=0 vuelve al modo anterior) el catastro, las cercas, el tráfico y las parcelas
    // no se piden ni se arman al abrir: el año sale de un precálculo y lo demás llega cuando la cámara se acerca
    const teselas = this.capaTeselas3d.activa;
    const catastro = () => this.http.get<Compacto>(`data/mapa3d/catastro-ordenado-${ID_MUNICIPIO}.json`).pipe(
      catchError(() => this.http.get<Compacto>(`data/mapa3d/catastro-asentado-${ID_MUNICIPIO}.json`)),
      catchError(() => this.http.get<Compacto>(`data/mapa3d/catastro-${ID_MUNICIPIO}.json`)), catchError(() => of(null)));
    const pedirCercas = () => this.http.get<Cercas>(`data/mapa3d/cercas-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null)));
    const fuentes = {
      // T43: con teselas, el relieve llega en binario y la ortofoto a media resolución (la completa, por partes, de cerca)
      relieve: teselas ? cargarRelieve<Relieve>(this.http, ID_MUNICIPIO) : this.http.get<Relieve>(`data/mapa3d/relieve-${ID_MUNICIPIO}.json`),
      muni: this.mapa.municipios$,
      terr: this.mapa.territorio(ID_MUNICIPIO),
      foto: teselas ? this.cargarFotoPorNiveles() : this.cargarImagen(urlDatos(`data/mapa3d/ortofoto-${ID_MUNICIPIO}.jpg`)),
      vias: this.http.get<Compacto>(`data/mapa3d/vias-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      // T41 (?tiles=1): el repintado por estado vial viene horneado en las teselas
      viasEstado: this.capaTeselas3d.activa ? of(null) : this.http.get<Compacto>(`data/mapa3d/vias-estado-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      // el catastro ordenado (sin duplicados, con muros libres y la puerta de cada casa) sale del asentado, que trae las casas
      // alineadas con su calle y el piso al nivel de la acera; si faltan, el crudo
      edificios: teselas ? of(null) : catastro(),
      // T42: qué construcciones van en cada año, sin el catastro (si no casa con él, se baja el catastro)
      anios: teselas ? this.http.get<AniosPrecalculados>('data/mapa3d/teselas/anios.json').pipe(catchError(() => of(null))) : of(null),
      // T9: .bin (utils/vias-binario.ts) o, si falta, el JSON
      rasante: cargarRasante(this.http, ID_MUNICIPIO),
      // T41 (?tiles=1): la calzada viene horneada en las teselas; su unión no se baja
      calzada: this.capaTeselas3d.activa ? of(null) : cargarCalzada(this.http, ID_MUNICIPIO),
      cauces: this.http.get<Cauces>(`data/mapa3d/cauces-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      industrias: this.http.get<Industria[]>(`data/mapa3d/industrias-${ID_MUNICIPIO}.json`).pipe(catchError(() => of([] as Industria[]))),
      poblacion: this.http.get<PoblacionVeredas>(`data/mapa/poblacion/veredas-${CODIGO_DANE}.geojson`).pipe(catchError(() => of(null))),
      edad: this.datos.obtener<PoblacionEdad>(`data/poblacion/${CODIGO_DANE}-edad.json`).pipe(catchError(() => of(null))),
      puntos: this.mapa.puntos(ID_MUNICIPIO),
      zonasPlan: this.datos.obtener<ZonasPlan>(`data/plan/${CODIGO_DANE}-zonas.json`).pipe(catchError(() => of(null))),
      // T46 (teselas): los jardines llegan horneados en las teselas desde el nivel 3; su JSON (650 KB comprimido) no se baja
      jardines: teselas ? of(null) : this.jardines.cargar(this.http, ID_MUNICIPIO),
      // en modo ligero no hay cercas: ni se descargan
      cercas: this.ligero || teselas ? of(null) : pedirCercas(),
      cantera: this.http.get<DatosCantera>(`data/mapa3d/cantera-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      senales: this.http.get<Senales>(`data/mapa3d/senales-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      desniveles: this.http.get<DatosDesniveles>(`data/mapa3d/desniveles-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      viasMeta: this.http.get<ViasMeta>(`data/mapa3d/vias-meta-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      piscinas: this.piscinas.cargar(this.http, ID_MUNICIPIO),
      canchas: this.canchas.cargar(this.http, ID_MUNICIPIO),
      parcelas: this.parcelas.cargar(this.http, ID_MUNICIPIO),
      industriasCat: this.http.get<Record<string, AjusteIndustria>>(`data/mapa3d/industrias-catastro-${ID_MUNICIPIO}.json`).pipe(catchError(() => of({} as Record<string, AjusteIndustria>))),
      infra: this.http.get<Infraestructura | null>(`data/mapa3d/infraestructura-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))),
      instalaciones: this.http.get<InstalacionAgua[]>(`data/mapa3d/instalaciones-agua-${ID_MUNICIPIO}.json`).pipe(catchError(() => of([] as InstalacionAgua[]))),
      tanques: this.http.get<Tanque[]>(`data/mapa3d/tanques-${ID_MUNICIPIO}.json`).pipe(catchError(() => of([] as Tanque[]))),
      equipamientos: this.edificiosPublicos.cargar(this.http, ID_MUNICIPIO),
      // T46: dónde queda cada equipamiento y lo medido de él (la malla viene horneada en las teselas)
      ubicados: teselas ? this.http.get<EquipamientosUbicados>(`data/mapa3d/equipamientos-ubicados-${ID_MUNICIPIO}.json`).pipe(catchError(() => of(null))) : of(null),
    };
    // cada fuente que termina de descargarse suma al avance (los datos pesan hasta el 30 %)
    let descargadas = 0;
    const total = Object.keys(fuentes).length;
    const contadas = Object.fromEntries(Object.entries(fuentes).map(([k, o]) =>
      [k, (o as Observable<unknown>).pipe(tap({ complete: () => { this.medir.fuente(k); this.avanzar(++descargadas / total * 30); } }))])) as unknown as typeof fuentes;
    // al salir del mapa a media carga, las descargas pendientes se cancelan (antes seguían bajando datos que ya no se usan)
    forkJoin(contadas).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: async ({ relieve, muni, terr, foto, vias, viasEstado, edificios, anios, rasante, calzada, cauces, poblacion, edad, industrias, puntos, zonasPlan, jardines, cercas, cantera, senales, desniveles, viasMeta, piscinas, canchas, parcelas, equipamientos, ubicados, industriasCat, tanques, infra, instalaciones }) => {
        if (this.destruido) return;   // se salió del mapa antes de que terminara la descarga
        this.medir.datos();
        try {
          this.foto = foto;
          this.zonasPlan = zonasPlan;
          this.sitios = equipamientos.sitios;
          this.cantera = cantera ? new Cantera(cantera) : null;   // antes de construir(): alturaEn() ya cuenta el foso
          this.avanzar(32);
          this.medir.hasta('preparar (foto, cantera)');
          // la calzada se va calculando en su propio hilo mientras se arma el resto
          this.proyectar(relieve.bbox);
          this.calzadaUnion = calzada && calzada.cortes?.length === rasante?.datos.v?.length ? calzada : null;
          // T41 (?tiles=1): la calzada llega horneada en las teselas; su hilo ni arranca
          if (calzada && this.calzadaUnion && rasante && !this.capaTeselas3d.activa) {
            const { lon0, lat0, mLon, mLat } = this;
            this.calzadaHilo = new CalzadaEnHilo(calzada, rasante, { lon0, lat0, mLon, mLat }, EXAGERACION);
          }
          if (!(await this.construir(relieve, muni.municipios, terr.v))) return;
          this.avanzar(42);
          this.medir.hasta('terreno (construir) y envío al hilo de calzada');
          // ya hay relieve: el mapa empieza a verse y lo demás llega encima (T10)
          this.dibujable = true;
          // T41 (?tiles=1): las teselas empiezan a bajar ya, mientras se arma lo demás
          void this.capaTeselas3d.iniciar();
          this.presentarCapas('Ubicando colegios y plazas', true);
          if (await this.ceder()) return;
          this.rasante = rasante?.datos.v?.length ? new Rasante(rasante.datos, lon => this.aX(lon), lat => this.aZ(lat), EXAGERACION) : null;
          this.medir.hasta('rasante');
          if (await this.ceder()) return;
          this.fabricas = this.capaIndustrias.ubicarIndustrias(industrias, vias, industriasCat);
          if (await this.ceder()) return;
          this.capaIndustrias.despejarFabricas(this.fabricas);
          this.medir.hasta('industrias (ubicar)');
          this.equipamientos = (teselas ? this.capaEquipamientos.desdePrecalculo(ubicados, puntos) : null)
            ?? await this.capaEquipamientos.ubicarEquipamientos(puntos, vias, equipamientos.ajustes);
          if (this.destruido) return;
          this.medir.hasta('equipamientos (ubicar)');
          this.capaVias.nivelarPlazas();
          this.capaTerrenoNiveles.prepararCorredores();   // ?aplanar: celdas finas bajo las vías, ya con la rasante y las plazas
          if (this.rasante) this.calzadaHilo?.alturas(this.rasante);          // después de nivelar: las plazas bajan la rasante
          this.avanzar(48);
          this.medir.hasta('plazas (nivelar)');
          this.presentarCapas('Tendiendo las vías');
          if (await this.ceder()) return;
          this.viasMeta = viasMeta;
          this.catastroVias = edificios;
          this.capaVias.prepararDesniveles(desniveles);
          if (vias?.v) {
            if (!teselas) { await this.capaVias.construirVias(vias); if (this.destruido) return; }
            this.capaVias.construirEscaleras(vias);
            this.holguraConduccion = this.capaVias.medirVias(vias);
          }
          this.avanzar(56);
          this.medir.hasta('vías');
          this.presentarCapas('Llenando ríos y quebradas', true);
          if (await this.ceder()) return;
          if (USAR_ESTADO_VIAL && viasEstado?.v && !teselas) { await this.capaVias.construirViasEstado(viasEstado); if (this.destruido) return; }
          this.medir.hasta('estado vial');
          if (cauces?.c) { await this.capaAgua.construirCauces(cauces, teselas); if (this.destruido) return; }
          this.avanzar(62);
          this.medir.hasta('cauces');
          this.presentarCapas('Poniendo puentes y señales', true);
          if (await this.ceder()) return;
          this.capaVias.construirEstructurasViales();
          this.capaVias.construirDesniveles();
          this.medir.hasta('estructuras viales');
          if (await this.ceder()) return;
          if (vias?.v && cauces?.c) this.capaVias.construirPuentes(vias, cauces);
          this.medir.hasta('puentes');
          if (await this.ceder()) return;
          this.capaSenalizacion.construirSenalizacion(senales);
          this.medir.hasta('señales');
          if (await this.ceder()) return;
          if (cauces?.c) this.capaCielo.construirPajaros(cauces);
          this.medir.hasta('pájaros');
          // T42: con teselas, el tráfico se arma cuando la cámara se acerca (desde la vista inicial no se ve)
          if (vias?.v && !teselas) void this.capaTrafico.construirTrafico(vias);
          this.avanzar(68);
          this.medir.hasta('tráfico');
          this.presentarCapas('Levantando fábricas y equipamientos');
          if (await this.ceder()) return;
          this.capaIndustrias.construirIndustrias();
          this.medir.hasta('industrias (modelos)');
          if (await this.ceder()) return;
          this.edificiosPublicos.volcado = this.capaTeselas3d.volcando;   // T46: la malla lleva el índice del sitio para el clic en la tesela
          this.capaEquipamientos.construirEquipamientos();
          // T46 · scripts/precalcular_equipamientos.py (con ?tiles=0&precalcular=equipamientos) lo guarda en data/mapa3d/equipamientos-ubicados-<id>.json
          if (!teselas && new URLSearchParams(location.search).get('precalcular') === 'equipamientos') {
            (window as unknown as { __equipamientos: unknown }).__equipamientos = this.capaEquipamientos.precalculo(puntos);
          }
          this.avanzar(72);
          this.medir.hasta('equipamientos (modelos)');
          this.presentarCapas('Instalando tanques y redes');
          if (await this.ceder()) return;
          this.tanques = tanques;
          this.capaRedes.construirTanques();
          this.medir.hasta('tanques');
          if (await this.ceder()) return;
          this.capaRedes.construirInfraestructura(infra);
          this.capaRedes.construirInstalacionesAgua(instalaciones);
          this.medir.hasta('infraestructura e instalaciones de agua');
          if (await this.ceder()) return;
          this.capaRedes.construirPinesServicios();
          void this.capaFichas.construirBalizas();
          this.avanzar(76);
          this.medir.hasta('pines y balizas');
          this.presentarCapas('Ordenando el catastro');
          if (await this.ceder()) return;
          // T42: el catastro completo (cajas de cámara y del carro, luces de noche) se pide bajo demanda; si el precálculo de
          // años no casa con él, se baja ya y todo va como antes
          let cat = edificios;
          const filtrarCatastro = async (e: Compacto | null) => { this.catastroVias = e; this.edificiosBase = await this.capaEdificios.sinIndustrias(e, vias); };
          if (teselas) {
            this.poblacion = poblacion;
            this.edad = edad;
            const motivo = this.capaEdificios.motivoAnios(anios, VERSIONES_DATOS[`data/mapa3d/catastro-ordenado-${ID_MUNICIPIO}.json`]);
            if (motivo) {
              console.warn(`[mapa3d] ${motivo}: se baja el catastro para el año`);
              cat = await firstValueFrom(catastro());
              if (this.destruido) return;
              await filtrarCatastro(cat);
            } else {
              this.capaEdificios.aniosPrecalculados = anios;
              let pedido: Promise<void> | null = null;
              this.cargarCatastro = () => pedido ??= firstValueFrom(catastro()).then(e => (this.destruido ? undefined : filtrarCatastro(e)));
            }
          } else {
            await filtrarCatastro(cat);
            // T42 · scripts/precalcular_anios.py (con ?tiles=0&precalcular=anios) lo guarda en data/mapa3d/teselas/anios.json
            if (new URLSearchParams(location.search).get('precalcular') === 'anios') {
              (window as unknown as { __anios: unknown }).__anios = {
                ...this.capaEdificios.precalculoAnios(), catastro: VERSIONES_DATOS[`data/mapa3d/catastro-ordenado-${ID_MUNICIPIO}.json`] ?? null,
              };
            }
          }
          if (this.destruido) return;
          this.avanzar(80);
          this.medir.hasta('edificios: quitar industrias');
          this.presentarCapas('Levantando los edificios');
          this.poblacion = poblacion;
          this.edad = edad;
          this.hayPoblacion.set(!!((cat?.e || this.capaEdificios.aniosPrecalculados) && poblacion));
          let dibujados: Compacto | null;
          if (teselas) {
            // T41: las construcciones llegan en las teselas; aquí solo qué se ve en el año y las cajas de cada una
            dibujados = null;
            await this.capaTeselas3d.edificios(this.capaEdificios.indicesParaAnio(this.anio()));
            if (this.destruido) return;
            this.capaEdificios.materialFachadas();
            if (this.ambiente.ventanas > 0) this.capaAmbiente.prepararLucesNoche();
          } else if (this.capaTeselas3d.volcando && this.edificiosBase?.e) {
            // T41 (?tiles=volcar): las de todos los años, con las del año inicial primero y en su orden (así cada una lleva el
            // mismo índice que hoy, del que salen sus colores y fachadas); las demás detrás, en el orden del catastro
            const inicial = this.capaEdificios.indicesParaAnio(this.anio())!, ya = new Set(inicial), resto = new Set<number>();
            for (const a of edad?.metadata.anios ?? []) for (const n of this.capaEdificios.indicesParaAnio(a)!) if (!ya.has(n)) resto.add(n);
            dibujados = this.capaEdificios.edificiosParaAnio(this.anio());          // deja los datos de las veredas en el año inicial
            this.capaEdificios.volcado = { techos: new Float32Array(this.edificiosBase.e.length).fill(NaN) };
            await this.capaEdificios.construirEdificiosEnTandas(this.capaEdificios.compactoDe([...inicial, ...[...resto].sort((x, y) => x - y)]));
          } else {
            dibujados = this.capaEdificios.edificiosParaAnio(this.anio());
            if (dibujados?.e) await this.capaEdificios.construirEdificiosEnTandas(dibujados);
          }
          this.avanzar(90);
          this.medir.hasta('edificios (tandas)');
          this.presentarCapas('Cercando jardines y canchas', true);
          if (await this.ceder()) return;
          if (!teselas) await this.jardines.construir(jardines, this.entornoEspacio);
          if (this.destruido) return;
          this.medir.hasta('jardines');
          if (!teselas) this.capaEdificios.construirCercas(cercas);
          this.piscinas.construir(piscinas, this.entornoEspacio);
          this.medir.hasta('piscinas (y cercas: solo programar)');
          this.canchas.construir(canchas, this.entornoEspacio);
          this.medir.hasta('canchas');
          if (!teselas) void this.parcelas.construir(parcelas, this.entornoEspacio);
          // T42: lo que solo se ve de cerca llega cuando la cámara se acerca (capas/teselas3d.ts › alAcercarse)
          if (teselas) {
            this.capaTeselas3d.alAcercarse('tráfico', () => (vias?.v ? this.capaTrafico.construirTrafico(vias, () => this.ceder()) : undefined));
            this.capaTeselas3d.alAcercarse('parcelas', () => this.parcelas.construir(parcelas, this.entornoEspacio, true));
            if (!this.ligero) {
              this.capaTeselas3d.alAcercarse('cercas', () => firstValueFrom(pedirCercas()).then(c => { if (!this.destruido) this.capaEdificios.construirCercas(c); }));
            }
          }
          this.avanzar(94);
          this.medir.hasta('parcelas');
          if (!teselas) {
          this.presentarCapas('Sembrando los árboles');
          if (await this.ceder()) return;
          const deJardin = await this.capaVegetacion.arbolesDeJardin(jardines);
          this.medir.hasta('árboles de jardín (ubicar)');
          const deCalle = await this.capaVegetacion.arbolesDeCalle(vias);
          if (this.destruido) return;
          this.arbolesUrbanos = [...deJardin, ...deCalle];
          this.avanzar(98);
          this.medir.hasta('árboles de calle (ubicar)');
          this.presentarCapas('Sembrando la vegetación');
          if (await this.ceder()) return;
          this.capaVegetacion.construirVegetacion(vias, dibujados, cauces);
          this.medir.hasta('vegetación');
          }
          this.presentarCapas('Pavimentando las calles');
          await this.pintarCalzada?.();
          this.pintarCalzada = null;
          if (this.destruido) return;
          this.avanzar(100);
          this.medir.hasta('calzada (espera del hilo y mallas)');
          this.presentarCapas();
          this.construido = true;
          this.capaFichas.abrirPuntoDeLaRuta();
          // dentro del recorrido la vista ya existe al volver del mapa 2D: el punto llega como un cambio de la dirección
          let primera = true;
          const sub = this.ruta.queryParamMap.subscribe(q => {
            if (primera) { primera = false; return; }
            if (q.get('punto')) this.capaFichas.abrirPuntoDeLaRuta();
          });
          this.destroyRef.onDestroy(() => sub.unsubscribe());
        } catch (e) {
          if (this.destruido) return;   // se salió a media construcción: lo que falle después ya no importa
          console.error(e);
          this.error.set('No se pudo iniciar la vista 3D en este navegador.');
        }
        this.cargando.set(false);
        this.medir.listo();
      },
      error: () => { this.error.set('No se pudieron cargar los datos del territorio.'); this.cargando.set(false); },
    });
    this.destroyRef.onDestroy(() => {
      this.destruido = true; this.calzadaHilo?.cerrar(); this.soltarPagina?.(); this.liberar();
      // después de los demás onDestroy (se registran más tarde y aún usan el renderizador y el lienzo)
      queueMicrotask(() => this.soltarReferencias());
    });
  }

  /**
   * El enrutador de Angular retiene la página que se dejó hasta dos navegaciones después (Router › lastSuccessfulNavigation
   * › previousNavigation › canDeactivateChecks › InicioComponent › … › este componente; medido en F2/T5). Así, al volver
   * al mapa convivían dos escenas completas. Ya liberada la GPU, se sueltan todas las referencias a objetos del
   * componente (escena, mallas, datos, servicios): lo que quede retenido es un cascarón de pocos kB. Las señales y las
   * funciones flecha se quedan; los números y banderas (destruido) también.
   */
  private soltarReferencias(): void {
    const capas = new Set<unknown>([this.capaRelieve, this.capaVias, this.capaSenalizacion, this.capaAgua, this.capaEdificios, this.capaIndustrias, this.capaEquipamientos, this.capaVegetacion, this.capaTrafico, this.capaAmbiente, this.capaCielo, this.capaCamara, this.capaConduccion, this.capaRedes, this.capaRotulos, this.capaInteraccion, this.capaAislamiento, this.capaFichas, this.capaRendimiento, this.capaTeselas3d, this.capaTerrenoNiveles]);
    const soltar = (o: object, salvo: Set<unknown>) => {
      const r = o as Record<string, unknown>;
      for (const k of Object.keys(r)) {
        const v = r[k];
        if (v !== null && typeof v === 'object' && !salvo.has(v)) r[k] = null;
      }
    };
    // T19: los objetos de cada capa se sueltan dentro de ella (antes eran campos del componente); la capa y su `c` se quedan
    for (const capa of capas) soltar(capa as object, new Set<unknown>([this]));
    soltar(this, capas);
  }

  /** la escena ya está completa; hasta entonces se dibuja a pocos cuadros por segundo y no se atienden clics ni hover */
  construido = false;
  /**
   * Ya está el terreno: el bucle empieza a dibujar mientras el resto se construye por tandas (T10). Antes no se veía nada
   * hasta terminar (~24 s); ahora el relieve aparece a los pocos segundos y las capas llegan encima a medida que se arman.
   */
  private dibujable = false;
  /** compilaciones de sombreadores en curso (compileAsync): mientras tanto el bucle no dibuja, para no congelarse */
  private compilando = 0;
  /** momento (rAF) en que la cámara se movió por última vez durante la construcción */
  private movidoEnCarga = 0;
  /** terminó una etapa (y sus sombreadores compilaron): durante la construcción se dibuja un cuadro para mostrarla */
  private cuadroPendiente = false;
  /** ya se dibujó un cuadro con la escena completa (marca «completo» de la medición) */
  private vistaCompleta = false;
  /** momento (rAF) del último cuadro dibujado durante la construcción */
  private ultimoDibujo = 0;
  /** ya se dibujó el primer cuadro: el cargador de pantalla completa da paso al indicador discreto */
  readonly vistaLista = signal(false);
  /** lo que se está armando ahora, para el indicador discreto («Levantando los edificios…») */
  readonly faseCarga = signal('Ubicando colegios y plazas');
  destruido = false;

  /**
   * Al terminar cada etapa de la construcción: compila en paralelo (KHR_parallel_shader_compile) los sombreadores de lo
   * que llegó, para que el primer cuadro con esas capas no se detenga a compilarlos (antes eran ~2,5 s tras el cargador),
   * `fase` es lo que sigue, para el indicador; con `dibujar`, al terminar de compilar se dibuja un cuadro (solo en los hitos que
   * más se ven: terreno, vías, cauces, edificios; cada cuadro sube a la GPU lo nuevo y eso alargaba la carga).
   * La sombra no se repinta aquí: desde la vista inicial solo el relieve proyecta
   * sombra (edificios y árboles, solo de cerca) y repintar el mapa de 4096² en cada etapa alargaba la carga; si la cámara
   * se mueve, actualizarSombras la repinta, y al terminar se repinta con todo durante 4 s.
   */
  private presentarCapas(fase?: string, dibujar = false): void {
    if (fase) this.faseCarga.set(fase);
    if (!this.dibujable || this.destruido || this.contextoPerdido()) return;
    // compilar recorre toda la escena (miles de mallas): solo en los hitos que se dibujan y al terminar (sin `fase`)
    if (!dibujar && fase) return;
    this.compilando++;
    // tope de 3 s: si el navegador no avisara que terminó, el bucle seguiría quieto (y compilaría al dibujar, como antes)
    Promise.race([this.renderer.compileAsync(this.escena, this.camara), new Promise(r => setTimeout(r, 3000))])
      .catch(() => undefined)
      .finally(() => { this.compilando = Math.max(0, this.compilando - 1); if (dibujar) this.cuadroPendiente = true; });
  }

  /**
   * Cede el hilo entre tandas de la construcción: levantar todo el territorio de una vez congelaba la página entera
   * (ni el desplazamiento ni el tutorial respondían). Devuelve true si la vista se destruyó mientras tanto.
   */
  async ceder(): Promise<boolean> {
    await new Promise<void>(r => setTimeout(r, 0));
    return this.destruido;
  }

  /** «Volver a cargar» tras perder el contexto WebGL: la página entera, para empezar con la memoria limpia. */
  recargarMapa(): void {
    location.reload();
  }

  /** Imagen de fondo del terreno; si falta, el terreno queda en un color liso. */
  private cargarImagen(url: string): Observable<HTMLImageElement | null> {
    return new Observable(obs => {
      const img = new Image();
      img.onload = () => { obs.next(img); obs.complete(); };
      img.onerror = () => { obs.next(null); obs.complete(); };
      img.src = url;
      // al cancelar (se salió del mapa) se corta la descarga de la ortofoto
      return () => { img.onload = img.onerror = null; if (!img.complete) img.src = ''; };
    });
  }

  /** T43 · La foto base de la pirámide; si falta, la completa de siempre. */
  private cargarFotoPorNiveles(): Observable<HTMLImageElement | null> {
    const completa = () => this.cargarImagen(urlDatos(`data/mapa3d/ortofoto-${ID_MUNICIPIO}.jpg`));
    return cargarIndiceOrtofoto(this.http, ID_MUNICIPIO).pipe(switchMap(indice => {
      if (!indice) return completa();
      return this.cargarImagen(rutaOrtofoto(ID_MUNICIPIO, indice.base)).pipe(switchMap(img => {
        if (!img) return completa();
        this.capaTerrenoNiveles.usarOrtofoto(ID_MUNICIPIO, indice);
        return of(img);
      }));
    }));
  }

  /** Cierra la industria, el río o la red seleccionados (sus fichas tienen el mismo botón de cerrar). */
  cerrarSeleccion(): void {
    this.capaIndustrias.seleccionarFabrica(-1, false);
    this.capaAgua.seleccionarRio(null, false);
    this.capaRedes.soltarRed();
  }

  // ───────────────────────── accesibilidad (T20): lista de lugares, Escape y foco ─────────────────────────
  @ViewChild('btnLista') private btnLista?: ElementRef<HTMLButtonElement>;
  @ViewChild('buscarLista') private set campoBuscar(c: ElementRef<HTMLInputElement> | undefined) { if (c && this.enfocarBuscar) { this.enfocarBuscar = false; c.nativeElement.focus(); } }
  private enfocarBuscar = false;
  readonly listaAbierta = signal(false);
  readonly filtroLista = signal('');
  /** Veredas y lugares con ficha, agrupados como en la leyenda. Se rearma al abrir la lista y al terminar la carga. */
  private readonly lugaresLista = computed(() => {
    this.cargando();
    return this.listaAbierta() ? untracked(() => this.armarLugares()) : [];
  });
  readonly gruposLista = computed(() => {
    const norma = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = norma(this.filtroLista().trim());
    const grupos = this.lugaresLista();
    if (!q) return grupos;
    return grupos.map(g => ({ ...g, items: g.items.filter(it => norma(`${it.n} ${it.detalle} ${g.nombre}`).includes(q)) })).filter(g => g.items.length);
  });
  readonly totalLista = computed(() => this.gruposLista().reduce((t, g) => t + g.items.length, 0));
  /** Dónde estaba el foco cuando se abrió la ficha: al cerrarla (Escape o ×) vuelve allí. */
  private focoAntesDeFicha: HTMLElement | null = null;
  private habiaFicha = false;
  private readonly hayFicha = computed(() => !!(this.pinFicha() || this.fabricaSeleccion() || this.seleccion() || this.redSeleccion() || this.rioSeleccion()));
  private readonly vigilarFoco = effect(() => {
    const hay = this.hayFicha();
    untracked(() => {
      if (hay && !this.habiaFicha) this.focoAntesDeFicha ??= document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      else if (!hay && this.habiaFicha) this.devolverFoco();
      this.habiaFicha = hay;
    });
  });

  alternarLista(): void { if (this.listaAbierta()) this.cerrarLista(); else { this.enfocarBuscar = true; this.listaAbierta.set(true); } }
  cerrarLista(): void {
    this.listaAbierta.set(false);
    setTimeout(() => this.btnLista?.nativeElement.focus());
  }

  private armarLugares(): GrupoLista[] {
    const grupos = new Map<string, GrupoLista>();
    const poner = (clave: string, nombre: string, color: string, glifo: string, item: ItemLista) => {
      const g = grupos.get(clave) ?? grupos.set(clave, { id: clave, nombre, color, glifo, items: [] }).get(clave)!;
      g.items.push(item);
    };
    this.equipamientos.forEach((e, i) => {
      const p = e.datos.p, cat = CATEGORIA.get(p.c);
      poner(p.c, cat?.nombre ?? p.c, cat?.color ?? '#64748b', GLIFO[p.c] ?? '•', { clave: `equip:${i}`, n: p.n, detalle: p.v ?? '', ref: { tipo: 'equip', i } });
    });
    this.servicios.forEach((e, i) => {
      const info = SERVICIOS.find(x => x.id === e.pin!.cat);
      if (info) poner(info.id, info.nombre, info.color, info.glifo, { clave: `servicio:${i}`, n: e.nombre, detalle: e.pin!.tipo, ref: { tipo: 'servicio', i } });
    });
    this.fabricas.forEach((f, i) => poner('industria', 'Industrias', COLOR_INDUSTRIA, GLIFO.industria, { clave: `fabrica:${i}`, n: f.n, detalle: '', ref: { tipo: 'fabrica', i } }));
    const lugares = [...grupos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    lugares.forEach(g => g.items.sort((a, b) => a.n.localeCompare(b.n, 'es')));
    const zonas: GrupoLista = {
      id: 'zonas', nombre: 'Veredas y zonas', color: '#8CC63F', glifo: '🗺️',
      items: this.piezas.map((p, i) => ({ clave: `zona:${i}`, n: p.zona.n, detalle: this.tipoDe(p.zona), zona: i }))
        .sort((a, b) => a.n.localeCompare(b.n, 'es')),
    };
    return zonas.items.length ? [zonas, ...lugares] : lugares;
  }

  /** Abre la misma ficha que el clic en el 3D, lleva la cámara al sitio y pasa el foco a la ficha. */
  abrirDesdeLista(it: ItemLista): void {
    this.focoAntesDeFicha = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.capaInfo.set(null);
    this.cerrarPin();
    if (it.zona !== undefined) this.elegir(it.zona);
    else if (it.ref) {
      this.cerrarSeleccion();
      this.irAPin(it.ref);
    }
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.pin-panel, .sel-chip')?.focus());
  }

  /** Escape: cierra la ficha abierta (o la lista) y devuelve el foco a donde estaba. La conducción tiene su propio Escape. */
  alEscape(ev: Event): void {
    if (this.conduciendo() || this.eligiendoSalida()) return;
    // el tutorial cierra con su propio Escape cuando tiene el foco; si se abrió solo y el foco quedó fuera, también se cierra aquí
    if (this.tutorialAbierto()) { this.cerrarTutorial(); ev.preventDefault(); return; }
    if (this.pinFicha()) this.cerrarPin();
    else if (this.fabricaSeleccion() || this.redSeleccion() || this.rioSeleccion()) this.cerrarSeleccion();
    else if (this.seleccion()) this.cerrarZona();
    else if (this.listaAbierta()) this.cerrarLista();
    else if (this.capaInfo()) this.capaInfo.set(null);
    else return;
    ev.preventDefault();
    // la ficha de un lugar dentro de una vereda vuelve a la de la vereda: el foco pasa a ella
    if (this.hayFicha()) setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.pin-panel, .sel-chip')?.focus());
  }

  private devolverFoco(): void {
    const el = this.focoAntesDeFicha;
    this.focoAntesDeFicha = null;
    setTimeout(() => {
      const ahora = document.activeElement;
      // si el usuario ya puso el foco en otro sitio (clic en el mapa, otro botón) no se le mueve
      if (ahora && ahora !== document.body && this.host.nativeElement.contains(ahora) && !ahora.closest('.pin-panel, .sel-chip')) return;
      const destino = el?.isConnected && el.getClientRects().length ? el : this.listaAbierta() ? this.btnLista?.nativeElement : this.lienzo.nativeElement;
      destino?.focus({ preventScroll: true });
    });
  }

  // ───────────────────────── tutorial ─────────────────────────
  /** Niveles del tutorial: qué se puede hacer en el mapa y con qué teclas o gestos. */
  readonly pasosTutorial: readonly { emblema: string; color: string; titulo: string; texto: string; controles: { teclas: string[]; accion: string }[] }[] = [
    { emblema: '🗺️', color: '#4F9A35', titulo: 'Bienvenido a Girardota en 3D',
      texto: 'Tu misión: recorrer el municipio y descubrir sus veredas, su gente, sus lugares y lo que el plan de desarrollo promete en cada una.',
      controles: [{ teclas: ['?'], accion: 'Vuelve a este tutorial cuando quieras con el botón de ayuda' }] },
    { emblema: '🖱️', color: '#2C88C8', titulo: 'Muévete por el mapa',
      texto: 'El mapa responde como un juego de estrategia: arrastra, acerca y gira la cámara hasta encontrar el mejor ángulo.',
      controles: [
        { teclas: ['Arrastrar'], accion: 'Desplazarte por el territorio' },
        { teclas: ['W A S D', '↑ ← ↓ →'], accion: 'Desplazarte con el teclado (Shift para ir más rápido)' },
        { teclas: ['Rueda'], accion: 'Acercar y alejar' },
        { teclas: ['Rueda presionada'], accion: 'Girar e inclinar la cámara' },
        { teclas: ['Clic derecho'], accion: 'Inclinar la vista' },
      ] },
    { emblema: '🏞️', color: '#C0841A', titulo: 'Explora las veredas',
      texto: 'Cada vereda guarda su población, su infraestructura y los proyectos del plan que la nombran.',
      controles: [
        { teclas: ['Cursor encima'], accion: 'Resaltar una vereda o un río' },
        { teclas: ['Clic'], accion: 'Abrir su ficha en la franja de abajo' },
        { teclas: ['Doble clic'], accion: 'Aislar la zona y desvanecer el resto' },
      ] },
    { emblema: '🧭', color: '#8E5BB5', titulo: 'Enciende capas',
      texto: 'La barra de íconos de arriba es tu inventario: colegios, salud, parques, ríos, servicios públicos, barrios y redes.',
      controles: [
        { teclas: ['Cursor encima'], accion: 'Ver el nombre de la capa' },
        { teclas: ['Clic'], accion: 'Mostrarla u ocultarla en el mapa' },
        { teclas: ['Clic en un pin'], accion: 'Abrir la ficha de ese lugar' },
      ] },
    { emblema: '🚗', color: '#D84F3F', titulo: 'Modos especiales',
      texto: 'Abajo a la derecha están tus herramientas: toma fotos limpias del paisaje o maneja un carro por las vías del municipio.',
      controles: [
        { teclas: ['📷'], accion: 'Modo foto: oculta rótulos e íconos' },
        { teclas: ['🚗'], accion: 'Conducir: haz clic donde quieras empezar; W A S D o flechas, Shift turbo, Espacio freno, arrastra para mirar, C o 5 recentra la cámara, R reaparecer, Esc salir' },
        { teclas: ['⌂'], accion: 'Vista general: volver a ver todo el municipio' },
      ] },
  ];
  readonly tutorialAbierto = signal(false);
  readonly pasoTutorial = signal(0);
  readonly tutorialVisto = signal(true);
  @ViewChild('cartaTuto') private cartaTuto?: ElementRef<HTMLElement>;

  abrirTutorial(): void {
    this.pasoTutorial.set(0);
    this.tutorialAbierto.set(true);
    setTimeout(() => this.cartaTuto?.nativeElement.focus({ preventScroll: true }));
  }
  cerrarTutorial(): void {
    this.tutorialAbierto.set(false);
    this.tutorialVisto.set(true);
    try { localStorage.setItem('mapa3d-tutorial-visto', '1'); } catch { /* sin almacenamiento: se volverá a ofrecer */ }
  }
  moverTutorial(d: number): void {
    this.pasoTutorial.update(p => Math.min(this.pasosTutorial.length - 1, Math.max(0, p + d)));
  }
  teclaTutorial(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') { this.cerrarTutorial(); ev.stopPropagation(); }
    else if (ev.key === 'ArrowRight') this.moverTutorial(1);
    else if (ev.key === 'ArrowLeft') this.moverTutorial(-1);
  }

  tipoDe(z: Zona): string { return TIPOS_ZONA[z.t ?? 'VE'] ?? 'Zona'; }

  // ───────────────────────── construcción ─────────────────────────

  /** T46: por tramos (cede el hilo entre pasos). Devuelve false si se salió del mapa a medias. */
  private async construir(relieve: Relieve, municipios: Municipio[], veredas: Zona[]): Promise<boolean> {
    this.relieve = relieve;
    if (relieve.alturas) this.alturas = relieve.alturas;
    else {
      const bin = atob(relieve.dm!);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      this.alturas = new Int16Array(bytes.buffer);
    }

    const [o, s, e, n] = relieve.bbox;
    this.proyectar(relieve.bbox);
    this.ancho = (e - o) * this.mLon;
    this.alto = (n - s) * this.mLat;

    const muni = municipios.find(m => m.id === ID_MUNICIPIO)!;
    const tono = coloresPorMunicipio(municipios).get(ID_MUNICIPIO)?.h ?? 140;
    // tonos repartidos por el ángulo áureo: vecinas siempre distintas, y vivos como en un mapa de juego
    this.piezas = veredas.map((z, i) => ({
      zona: z, geometria: decodeGeometria(z.g), color: hex(tono + i * 137.5, 62, 62), rotulo: null,
    }));
    this.alzado = this.piezas.map(() => 0);
    const contorno = decodeGeometria(muni.g);
    this.vecinos = municipios.filter(m => muni.vec?.includes(m.id)).map(m => ({
      nombre: m.n, geometria: decodeGeometria(m.g), xs: new Float32Array(0), ys: new Float32Array(0), zs: new Float32Array(0),
      rotulo: document.createElement('div'),
    }));

    this.iniciarRender();
    if (await this.ceder()) return false;
    this.capaRelieve.pintarTerreno(contorno);
    if (await this.ceder()) return false;
    this.capaRelieve.muestrearVecinos(contorno);
    if (await this.ceder()) return false;
    if (!(await this.capaRelieve.construirTerreno())) return false;
    this.capaRelieve.construirBorde(contorno, tono);
    this.capaAmbiente.construirLuces();
    if (await this.ceder()) return false;
    this.capaCielo.construirNubes();
    this.capaCielo.construirNiebla();
    if (await this.ceder()) return false;
    this.capaCielo.construirAvion();
    this.capaCamara.posicionarCamara();
    if (await this.ceder()) return false;
    this.capaRotulos.crearRotulos();
    this.arrancar();
    return true;
  }

  private iniciarRender(): void {
    const el = this.lienzo.nativeElement;
    this.ratioMax = Math.min(window.devicePixelRatio, this.perfil.ratioMax);
    // con densidad ≥ 1,5 los píxeles ya son tan finos que el suavizado por hardware (MSAA) casi no se nota y
    // multiplica la memoria y el ancho de banda de cada cuadro; solo se pide en pantallas de densidad baja
    this.renderer = new THREE.WebGLRenderer({ antialias: this.perfil.suavizado ?? this.ratioMax < 1.5, alpha: true });
    this.renderer.setPixelRatio(this.ratioMax);
    this.renderer.setSize(el.clientWidth, el.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoftShadowMap ya no existe en three r187 (avisaba y usaba este)
    this.renderer.shadowMap.autoUpdate = false;
    // tone mapping: las luces fuertes (tejados al sol, fachadas blancas) se comprimen como en una foto en vez de quemarse
    // en blanco; es una operación más por píxel al final del mismo shader, sin pasadas. Neutral deja los colores medios
    // (la foto satelital del terreno) casi como estaban.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    el.appendChild(this.renderer.domElement);
    // si el navegador cierra el contexto (teléfono sin memoria, GPU reiniciada) el lienzo queda en negro: se avisa y se
    // deja de dibujar. Al salir del mapa el contexto se suelta a propósito (liberar) y ahí no hay nada que avisar.
    const perdido = (ev: Event) => {
      ev.preventDefault();
      if (this.destruido) return;
      cancelAnimationFrame(this.animacion);
      // T47: al volver a cargar en esta pestaña se abre con el perfil más liviano
      try { sessionStorage.setItem(CLAVE_CONTEXTO_PERDIDO, '1'); } catch { /* almacenamiento bloqueado */ }
      this.zona.run(() => this.contextoPerdido.set(true));
      setTimeout(() => this.btnRecargar?.nativeElement.focus());
    };
    this.renderer.domElement.addEventListener('webglcontextlost', perdido);
    this.destroyRef.onDestroy(() => this.renderer.domElement.removeEventListener('webglcontextlost', perdido));
    if (new URLSearchParams(location.search).has('perf')) this.capaRendimiento.crearPanelPerf(el);
    if (new URLSearchParams(location.search).has('capas')) this.capaRendimiento.resumenCapasAlTerminar();

    this.escena.fog = new THREE.Fog('#dbeaf5', 26000, 56000);
    this.cielo = new CieloVolumetrico(this.renderer, SOL_DIRECCION, matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.cielo.redimensionar(el.clientWidth * this.renderer.getPixelRatio(), el.clientHeight * this.renderer.getPixelRatio());

    this.camara = new THREE.PerspectiveCamera(38, el.clientWidth / el.clientHeight, 200, 90000);
    this.controles = new OrbitControls(this.camara, this.renderer.domElement);
    this.controles.enableDamping = true;
    this.controles.dampingFactor = 0.08;
    this.controles.maxPolarAngle = Math.PI / 2 - LIMITE_POLAR;
    this.controles.minDistance = 35;   // casi a escala de primera persona; el plano cercano se ajusta en ajustarPlanoCercano()
    this.controles.maxDistance = 32000;
    // como en un mapa: la manito arrastra y desplaza; el clic derecho inclina y gira
    this.controles.screenSpacePanning = false;
    // la rueda presionada se maneja aparte (alMover): gira el mapa en horizontal, sin tope
    this.controles.mouseButtons = { LEFT: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controles.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    // la rueda acerca y aleja con la misma suavidad que los botones +/−
    this.controles.enableZoom = false;
    const rueda = (ev: WheelEvent) => {
      ev.preventDefault();
      // al conducir la rueda acerca o aleja la cámara del carro (no se acumula zoom para cuando se sale)
      if (this.conduciendo()) { this.conduccion?.alejar(Math.exp(ev.deltaY * 0.0012)); return; }
      this.vuelo = null;
      this.zoomPendiente += ev.deltaY * 0.0022;
      this.ultimaActividad = performance.now();
    };
    // fuera de Angular: cada evento del ratón dentro de la zona dispararía una revisión de cambios de toda la vista
    // (un ratón de 1000 Hz manda mil por segundo); el bucle de dibujo los atiende una vez por cuadro
    const mover = (ev: PointerEvent) => this.capaInteraccion.alMover(ev);
    this.zona.runOutsideAngular(() => {
      this.renderer.domElement.addEventListener('wheel', rueda, { passive: false });
      el.addEventListener('pointermove', mover);
    });
    this.destroyRef.onDestroy(() => {
      this.renderer.domElement.removeEventListener('wheel', rueda);
      el.removeEventListener('pointermove', mover);
    });

    // flechas y W A S D: desplazan el mapa mientras se mantienen pulsadas (el bucle las gasta cuadro a cuadro). Al conducir las
    // maneja el carro, con el tutorial abierto pasan sus tarjetas y en un campo de texto mueven el cursor.
    // W A S D hacen lo mismo que las flechas (como en los juegos)
    const comoFlecha: Record<string, string> = {
      ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
      KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight',
    };
    const tecla = (ev: KeyboardEvent) => {
      if (/^Shift/.test(ev.code)) { this.flechaRapida = ev.type === 'keydown'; return; }
      const dir = comoFlecha[ev.code];
      if (!dir) return;
      if (ev.type === 'keyup') { this.flechas.delete(dir); return; }
      const t = ev.target as HTMLElement | null;
      if (ev.ctrlKey || ev.metaKey || ev.altKey || this.conduciendo() || this.tutorialAbierto() || !this.lienzoVisible
        || t?.closest?.('input, textarea, select, [contenteditable], .lista-lugares')) return;
      ev.preventDefault();
      this.flechaRapida = ev.shiftKey;
      this.flechas.add(dir);
    };
    const soltarTodo = () => this.flechas.clear();
    this.zona.runOutsideAngular(() => {
      window.addEventListener('keydown', tecla);
      window.addEventListener('keyup', tecla);
      window.addEventListener('blur', soltarTodo);
    });
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('keydown', tecla);
      window.removeEventListener('keyup', tecla);
      window.removeEventListener('blur', soltarTodo);
    });

    const redim = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      this.renderer.setSize(el.clientWidth, el.clientHeight);
      this.cielo?.redimensionar(el.clientWidth * this.renderer.getPixelRatio(), el.clientHeight * this.renderer.getPixelRatio());
      this.cumulos?.redimensionar(el.clientWidth * this.renderer.getPixelRatio(), el.clientHeight * this.renderer.getPixelRatio());
      this.camara.aspect = el.clientWidth / el.clientHeight;
      this.camara.updateProjectionMatrix();
    };
    window.addEventListener('resize', redim);
    // el contenedor también cambia sin que cambie la ventana (p. ej. al plegar o abrir el menú lateral)
    const obsCont = new ResizeObserver(redim);
    obsCont.observe(el);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('resize', redim);
      obsCont.disconnect();
    });
  }

  /** Origen del modelo (centro del relieve) y metros por grado de longitud. */
  private proyectar([o, s, e, n]: number[]): void {
    this.lon0 = (o + e) / 2;
    this.lat0 = (s + n) / 2;
    this.mLon = 111320 * Math.cos(this.lat0 * Math.PI / 180);
  }

  aX(lon: number): number { return (lon - this.lon0) * this.mLon; }
  aZ(lat: number): number { return -(lat - this.lat0) * this.mLat; }

  /** Altura (ya exagerada y relativa al punto más bajo) en una posición lon/lat. */
  alturaEn(lon: number, lat: number): number {
    // sin desestructurar ni cierres: se llama millones de veces en la carga (las cuentas son las mismas)
    const r = this.relieve, bb = r.bbox, o = bb[0], s = bb[1], e = bb[2], n = bb[3], nx = r.nx, ny = r.ny, al = this.alturas;
    const fx = Math.min(Math.max((lon - o) / (e - o), 0), 1) * (nx - 1);
    const fy = Math.min(Math.max((n - lat) / (n - s), 0), 1) * (ny - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(x0 + 1, nx - 1), y1 = Math.min(y0 + 1, ny - 1);
    const tx = fx - x0, ty = fy - y0;
    const v = al[y0 * nx + x0] / 10 * (1 - tx) * (1 - ty) + al[y0 * nx + x1] / 10 * tx * (1 - ty)
      + al[y1 * nx + x0] / 10 * (1 - tx) * ty + al[y1 * nx + x1] / 10 * tx * ty;
    // dentro del rectángulo de la cantera se suma el desnivel de sus bancos (0 en el borde)
    return (v - r.min + (this.cantera ? this.cantera.desnivel(lon, lat) : 0)) * EXAGERACION;
  }

  /**
   * Altura del terreno tal como se dibuja: la mayor entre la interpolación (alturaEn) y el triángulo de la malla que cae ahí
   * (diagonal de b a c, como en construirTerreno). Lo que se pega al suelo con ella no queda ni flotando ni enterrado.
   */
  alturaSuelo(lon: number, lat: number): number {
    if (this.cantera?.contiene(lon, lat)) return this.alturaEn(lon, lat);   // el parche se dibuja con alturaEn, sin diagonales
    const r = this.relieve, bb = r.bbox, o = bb[0], s = bb[1], e = bb[2], n = bb[3], nx = r.nx, ny = r.ny, al = this.alturas;
    const fx = Math.min(Math.max((lon - o) / (e - o), 0), 1) * (nx - 1);
    const fy = Math.min(Math.max((n - lat) / (n - s), 0), 1) * (ny - 1);
    const x0 = Math.min(Math.floor(fx), nx - 2), y0 = Math.min(Math.floor(fy), ny - 2);
    const tx = fx - x0, ty = fy - y0, k = y0 * nx + x0;
    const a = al[k] / 10, b = al[k + 1] / 10, c = al[k + nx] / 10, d = al[k + nx + 1] / 10;
    const tri = tx + ty <= 1 ? a + (b - a) * tx + (c - a) * ty : d + (c - d) * (1 - tx) + (b - d) * (1 - ty);
    return Math.max(this.alturaEn(lon, lat), (tri - r.min) * EXAGERACION);
  }

  /**
   * alturaSuelo en (x, z) del modelo, para millones de puntos (cauces, T37): las mismas cuentas, con las constantes del relieve
   * sacadas fuera y sin llamadas anidadas. Si cambia alturaEn o alturaSuelo, cambiar también esto.
   */
  sueloXZ(): (x: number, z: number) => number {
    const r = this.relieve, bb = r.bbox, o = bb[0], s = bb[1], e = bb[2], n = bb[3], nx = r.nx, ny = r.ny, min = r.min, al = this.alturas;
    const lon0 = this.lon0, lat0 = this.lat0, mLon = this.mLon, mLat = this.mLat, cantera = this.cantera;
    return (x, z) => {
      const lon = lon0 + x / mLon, lat = lat0 - z / mLat;
      if (cantera?.contiene(lon, lat)) return this.alturaEn(lon, lat);
      const fx = Math.min(Math.max((lon - o) / (e - o), 0), 1) * (nx - 1);
      const fy = Math.min(Math.max((n - lat) / (n - s), 0), 1) * (ny - 1);
      // alturaEn (bilineal; la cantera suma 0 fuera de su rectángulo)
      const xe = Math.floor(fx), ye = Math.floor(fy), x1 = Math.min(xe + 1, nx - 1), y1 = Math.min(ye + 1, ny - 1);
      const ux = fx - xe, uy = fy - ye;
      const v = al[ye * nx + xe] / 10 * (1 - ux) * (1 - uy) + al[ye * nx + x1] / 10 * ux * (1 - uy)
        + al[y1 * nx + xe] / 10 * (1 - ux) * uy + al[y1 * nx + x1] / 10 * ux * uy;
      const en = (v - min + (cantera ? cantera.desnivel(lon, lat) : 0)) * EXAGERACION;
      // triángulo de la malla
      const x0 = Math.min(xe, nx - 2), y0 = Math.min(ye, ny - 2);
      const tx = fx - x0, ty = fy - y0, k = y0 * nx + x0;
      const a = al[k] / 10, b = al[k + 1] / 10, c = al[k + nx] / 10, d = al[k + nx + 1] / 10;
      const tri = tx + ty <= 1 ? a + (b - a) * tx + (c - a) * ty : d + (c - d) * (1 - tx) + (b - d) * (1 - ty);
      return Math.max(en, (tri - min) * EXAGERACION);
    };
  }

  /**
   * Cuánto sube un punto cuando su vereda se levanta: 0 en el límite y 1 a RAMPA_BORDE metros adentro,
   * con una curva suave. Así el borde queda como una ladera y no como un acantilado que estira la textura.
   */
  pesoBorde(lon: number, lat: number, id: number): number {
    for (let r = 20; r <= RAMPA_BORDE; r += 20) {
      const dLon = r / this.mLon, dLat = r / this.mLat;
      for (const [cx, cy] of DIRECCIONES) {
        if (this.idEn(lon + cx * dLon, lat + cy * dLat) !== id) {
          const t = (r - 20) / RAMPA_BORDE;
          return t * t * (3 - 2 * t);
        }
      }
    }
    return 1;
  }

  /** Vereda (índice) en una posición lon/lat, o -1. */
  idEn(lon: number, lat: number): number {
    const [o, s, e, n] = this.relieve.bbox;
    const W = this.lienzoIds.width, H = this.lienzoIds.height;
    const x = Math.floor((lon - o) / (e - o) * W), y = Math.floor((n - lat) / (n - s) * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    return this.mapaIds[y * W + x] - 1;
  }

  registrarCapa(atributo: THREE.BufferAttribute, ids: ArrayLike<number>, pesos: ArrayLike<number>): void {
    const porPieza: number[][] = this.piezas.map(() => []);
    const base = new Float32Array(atributo.count), peso = new Float32Array(atributo.count);
    for (let k = 0; k < atributo.count; k++) {
      base[k] = atributo.getY(k);
      peso[k] = pesos[k];
      const id = ids[k];
      if (id >= 0 && id < porPieza.length && peso[k] > 0) porPieza[id].push(k);
    }
    this.capas.push({ atributo, base, porPieza, peso });
  }

  /** Pasa [x0, y0, dx, dy, ...] (desde la posición `desde`) a pares [lon, lat]. */
  desdeDeltas(a: number[], k: number, desde: number): [number, number][] {
    const out: [number, number][] = [];
    let x = a[desde], y = a[desde + 1];
    out.push([x / k, y / k]);
    for (let i = desde + 2; i < a.length; i += 2) {
      x += a[i];
      y += a[i + 1];
      out.push([x / k, y / k]);
    }
    return out;
  }

  alturaXZ(x: number, z: number): number {
    return this.alturaEn(this.lon0 + x / this.mLon, this.lat0 - z / this.mLat);
  }
  animarSemaforos(): void { return this.capaSenalizacion.animarSemaforos(); }

  /** Número entero con punto de miles, como se escribe en Colombia (la app no carga el locale es-CO en Angular). */
  cifra(v: number): string { return Math.round(v).toLocaleString('es-CO'); }

  /** Mientras se arrastra el deslizador solo cambia la ficha; al soltarlo se redibujan las viviendas. */
  verAnio(valor: string, soltar: boolean): void {
    const anio = Number(valor);
    if (!Number.isFinite(anio)) return;
    if (soltar) { this.anioVista.set(null); this.cambiarAnio(anio); }
    else this.anioVista.set(anio);
  }

  /** Población y viviendas dibujadas de una vereda en el año elegido. */
  datosDe(z: Zona): { pob: number; viv: number } | undefined {
    this.anio();
    return this.datosPorVereda.get(this.piezas.findIndex(p => p.zona === z));
  }

  /** Vuelve a dibujar las viviendas con la población del año pedido. */
  cambiarAnio(anio: number): void {
    if (anio === this.anio() || !this.escena) return;
    this.anio.set(anio);
    // T41 (?tiles=1): no se rehace nada; las teselas dejan de dibujar las construcciones que no están en el año
    if (this.capaTeselas3d.activa) { void this.capaTeselas3d.cambiarAnio(this.capaEdificios.indicesParaAnio(anio)); return; }
    const nuevos = this.capaEdificios.edificiosParaAnio(anio);
    if (!nuevos?.e) return;
    if (this.mallasEdificios.length) {
      for (const m of this.mallasEdificios) { m.removeFromParent(); m.geometry.dispose(); }
      for (const f of this.mallasFachadas) { f.malla.removeFromParent(); f.malla.geometry.dispose(); }
      this.mallasFachadas = [];
      (this.mallasEdificios[0].material as THREE.Material).dispose();
      this.capas = this.capas.filter(c => !this.capasEdificios.includes(c));
    }
    this.capaEdificios.construirEdificios(nuevos);
    // las veredas levantadas ya no están a ras de suelo: las mallas nuevas deben subir con ellas
    for (const capa of this.capasEdificios) {
      this.alzado.forEach((alto, id) => {
        for (const k of capa.porPieza[id]) capa.atributo.setY(k, capa.base[k] + alto * capa.peso[k]);
      });
      capa.atributo.needsUpdate = true;
    }
  }
  actualizarFachadas(): void { return this.capaEdificios.actualizarFachadas(); }
  actualizarCercas(): void { return this.capaEdificios.actualizarCercas(); }

  /** Tesela (cuadrícula de TESELA metros) a la que pertenece un punto del modelo. */
  claveTesela(x: number, z: number): number {
    return Math.floor((x + this.ancho / 2) / TESELA) + Math.floor((z + this.alto / 2) / TESELA) * 1000;
  }

  acolchar(geo: THREE.BufferGeometry): void {
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius += ALZA_ELEGIDA + 30;
  }

  /** Pasa al siguiente momento del día (día → atardecer → noche → amanecer). */
  cambiarMomento(): void {
    const i = MOMENTOS.indexOf(this.momento());
    this.irAMomento(MOMENTOS[(i + 1) % MOMENTOS.length]);
  }

  private irAMomento(m: MomentoDia): void {
    this.momento.set(m);
    this.ambienteDesde = clonarAmbiente(this.ambiente);
    this.transicionAmbiente = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.999 : 0;
    if (AMBIENTES[m].ventanas > 0) this.capaAmbiente.prepararLucesNoche();
    this.ultimaActividad = performance.now();
  }
  animarAmbiente(dt: number): void { return this.capaAmbiente.animarAmbiente(dt); }
  animarNiebla(dt: number): void { return this.capaCielo.animarNiebla(dt); }
  animarGente(dt: number): void { return this.capaTrafico.animarGente(dt); }
  animarTrafico(dt: number): void { return this.capaTrafico.animarTrafico(dt); }

  hayRedes = false;

  // ---- selección de tuberías y líneas eléctricas (igual que los ríos: cursor la ilumina, clic la elige y abre su ficha)
  elementosAgua: ElementoRed[] = [];
  elementosEnergia: ElementoRed[] = [];
  redHover: ElementoRed | null = null;
  redElegida: ElementoRed | null = null;
  haloRed: THREE.Group | null = null;
  readonly redSeleccion = signal<{ nombre: string; detalle: string } | null>(null);

  /**
   * Modo subterráneo: la superficie (terreno, edificios, vegetación, vías) se vuelve translúcida y se muestran las redes de
   * acueducto y alcantarillado del geoportal de EPM, enterradas a su profundidad (exagerada para que se lea). Se cargan al primer uso.
   */
  readonly subterraneo = signal(false);
  readonly cargandoRedesAgua = signal(false);
  readonly leyendaRedes = [
    { nombre: 'Línea de alta tensión', nota: '110 a 230 kV · OpenStreetMap', color: '#80878e' },
  ];
  readonly leyendaSub = [
    { nombre: 'Acueducto · primaria', color: '#2f8fff' }, { nombre: 'Acueducto · secundaria', color: '#7fd4ff' },
    { nombre: 'Alcantarillado sanitario', color: '#e0903f' }, { nombre: 'Alcantarillado lluvias', color: '#4cc79a' },
    { nombre: 'Cámaras · tanques · hidrantes', color: '#e5564b' },
  ];
  grupoSub: THREE.Group | null = null;

  /**
   * Barrios del casco urbano (scripts/generar_barrios.py: manzanas del catastro unidas por código de barrio, con los
   * nombres del PBOT 2020). Se cargan al encenderlos: una cinta de color sobre el borde de cada barrio y su nombre encima.
   */
  readonly barriosVisibles = signal(false);
  readonly cargandoBarrios = signal(false);
  grupoBarrios: THREE.Group | null = null;

  alternarBarrios(): void {
    if (!this.grupoBarrios) {
      if (this.cargandoBarrios()) return;
      this.cargandoBarrios.set(true);
      this.http.get<Barrios>(`data/mapa3d/barrios-${ID_MUNICIPIO}.geojson`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: d => { if (this.destruido) return; this.capaRedes.construirBarrios(d); this.cargandoBarrios.set(false); this.barriosVisibles.set(true); },
        error: () => this.cargandoBarrios.set(false),
      });
      return;
    }
    this.barriosVisibles.update(v => !v);
    this.grupoBarrios.visible = this.barriosVisibles();
  }

  /**
   * Tráfico estimado (scripts/estimar_trafico_vias.py y proyectar_trafico_trapiche.py): vehículos por día en cada tramo,
   * de un modelo gravitacional calibrado con el conteo de un peaje (ANI; su nombre viene en el archivo de la proyección). Una cinta sobre la calzada, más
   * gruesa y más roja cuanto más tráfico; al tocarla dice la cifra, su rango entre escenarios y su confianza.
   */
  readonly flujoVisible = signal(false);
  readonly cargandoFlujo = signal(false);
  readonly flujoPeaje = signal(0);
  /** nombre del peaje con que se calibra el tráfico (trafico-trapiche-<id>.json, campo «peaje») */
  readonly nombrePeaje = signal('');
  readonly leyendaFlujo = CLASES_TRAFICO.map(c => ({ nombre: c.nombre, color: c.color, nota: c.nota }));
  grupoFlujo: THREE.Group | null = null;
  elementosFlujo: ElementoRed[] = [];
  private datosFlujo: { red: TraficoRed; proy: TraficoPeaje } | null = null;

  alternarFlujo(): void {
    if (!this.grupoFlujo) {
      if (this.cargandoFlujo()) return;
      this.cargandoFlujo.set(true);
      forkJoin({
        red: this.http.get<TraficoRed>(`data/mapa3d/trafico-${ID_MUNICIPIO}.json`),
        proy: this.http.get<TraficoPeaje>(`data/mapa3d/trafico-trapiche-${ID_MUNICIPIO}.json`),
      }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: d => {
          if (this.destruido) return;
          this.datosFlujo = d;
          this.capaTrafico.construirFlujo(d.red, d.proy);
          this.flujoPeaje.set(d.proy.base.tpd);
          this.nombrePeaje.set(d.proy.peaje);
          this.cargandoFlujo.set(false);
          this.flujoVisible.set(true);
        },
        error: () => this.cargandoFlujo.set(false),
      });
      return;
    }
    this.flujoVisible.update(v => !v);
    this.grupoFlujo.visible = this.flujoVisible();
    if (!this.flujoVisible()) this.capaRedes.soltarRed();
  }

  alternarSubterraneo(): void {
    const activar = !this.subterraneo();
    if (activar && !this.grupoSub) {
      if (this.cargandoRedesAgua()) return;
      this.cargandoRedesAgua.set(true);
      this.http.get<RedesAgua>(`data/mapa3d/redes-agua-${ID_MUNICIPIO}.json`).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: d => { if (this.destruido) return; this.capaRedes.construirRedesAgua(d); this.cargandoRedesAgua.set(false); this.capaRedes.aplicarSubterraneo(true); },
        error: () => this.cargandoRedesAgua.set(false),
      });
      return;
    }
    this.capaRedes.aplicarSubterraneo(activar);
  }

  /** Edificios de servicios públicos con pin (mismo orden que `ref.i` de sus iconos). */
  servicios: ElementoRed[] = [];
  servicioHover = -1;

  /** Leyenda: la categoría «Servicios públicos» se pliega y despliega sus subtipos, cada uno con su pin. */
  readonly grupoServicios = SERVICIOS_GRUPO;
  readonly subtiposServicios = SERVICIOS;
  readonly serviciosAbierto = signal(false);
  serviciosActivos(): number { return SERVICIOS.filter(x => this.capasActivas().has(x.id)).length; }
  alternarServicios(): void {
    const todos = this.serviciosActivos() === SERVICIOS.length;
    this.capasActivas.update(s => { const n = new Set(s); SERVICIOS.forEach(x => todos ? n.delete(x.id) : n.add(x.id)); return n; });
  }

  /** Contorno (m, [x, z]) de cada subestación: el catastro y las torres de alta tensión que caigan dentro los reemplaza su modelo. */
  huellasSub: number[][][] = [];
  marcaciones(): THREE.Object3D[] { return this.capaRedes.marcaciones(); }
  alternarConduccion(tipo: 'carro' | 'avion' = 'carro'): void { return this.capaConduccion.alternarConduccion(tipo); }

  /**
   * Mientras se elige el punto de salida y durante el vuelo o la conducción, las flechas, Espacio y Re Pág / Av Pág son del
   * vehículo y no deben mover la página del recorrido (el mapa es una sección de una página larga). Se frenan en la fase de
   * captura, antes que cualquier otro elemento, y si aun así la página se corre, se devuelve a donde estaba.
   */
  soltarPagina?: () => void;
  empezarEnCentro(): void { return this.capaConduccion.empezarEnCentro(); }
  cancelarSalida(): void { return this.capaConduccion.cancelarSalida(); }

  readonly alTeclaSalida = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') { e.preventDefault(); this.zona.run(() => this.cancelarSalida()); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      this.zona.run(() => { this.cancelarSalida(); this.capaConduccion.empezarAConducir(); });
    }
  };
  reaparecerCarro(): void { return this.capaConduccion.reaparecerCarro(); }
  pulsarTecla(codigo: string, abajo: boolean): void { return this.capaConduccion.pulsarTecla(codigo, abajo); }

  alternarFoto(): void {
    this.modoFoto.update(v => !v);
    const foto = this.modoFoto();
    if (foto) {
      this.cerrarPin();
      this.capaIndustrias.marcarFabricaHover(-1);
      this.capaEquipamientos.marcarEquipHover(-1);
      this.visiblesAntesFoto.clear();
      for (const o of this.marcaciones()) this.visiblesAntesFoto.set(o, o.visible);
    } else {
      this.visiblesAntesFoto.forEach((v, o) => { o.visible = v; });
    }
    // el suelo pierde las zonas dibujadas (velo y límites) y el resalte del cursor
    this.texturaColor.image = foto ? this.lienzoLimpio : this.lienzoConZonas;
    this.texturaColor.needsUpdate = true;
    this.capaRelieve.pintarResalte();
  }
  animarAuras(t: number): void { return this.capaEquipamientos.animarAuras(t); }
  animarHumo(): void { return this.capaIndustrias.animarHumo(); }
  animarPajaros(dt: number): void { return this.capaCielo.animarPajaros(dt); }
  animarEstela(dt: number): void { return this.capaCielo.animarEstela(dt); }
  animarAvion(dt: number): void { return this.capaCielo.animarAvion(dt); }
  animarNubes(dt: number): void { return this.capaCielo.animarNubes(dt); }
  actualizarSombras(): void { return this.capaAmbiente.actualizarSombras(); }
  actualizarArboles(): void { return this.capaVegetacion.actualizarArboles(); }

  /** Repinta el mapa de sombras solo si hace falta; la malla fina del relieve se sustituye por la gruesa. */
  private renderizar(): void {
    this.capaCielo.pintarNubes();
    // T47: si no da abasto, las sombras no se repintan mientras la cámara se mueve (quedan pendientes para al parar)
    const repintar = this.sombraSucia && !this.capaRendimiento.pausarSombras();
    if (repintar) this.sombraSucia = false;
    this.renderer.shadowMap.needsUpdate = repintar;
    if (this.sombraTerreno) this.sombraTerreno.visible = repintar;
    if (this.sombraCantera) this.sombraCantera.visible = repintar;
    if (this.cielo) {
      // primero el cielo (limpia el lienzo), luego el mapa encima sin volver a limpiar
      this.camara.updateMatrixWorld();
      this.cielo.dibujar(this.camara, performance.now() / 1000, this.capaCamara.horizonteMaqueta());
      this.renderer.autoClear = false;
    }
    this.cumulos?.calcular(this.camara, this.escena.fog as THREE.Fog, performance.now() / 1000);
    if (this.cielo) this.renderer.autoClear = false;
    this.renderer.render(this.escena, this.camara);
    this.cumulos?.dibujar();
    this.renderer.autoClear = true;
    if (this.sombraTerreno) this.sombraTerreno.visible = false;
    if (this.sombraCantera) this.sombraCantera.visible = false;
    if (repintar && this.perf) this.perf.sombras++;
  }

  // ───────────────────────── bucle e interacción ─────────────────────────

  private arrancar(): void {
    this.zona.runOutsideAngular(() => {
      let anterior = performance.now();
      let inicio = 0;   // se fija al terminar de construir la escena
      // con el lienzo fuera de la vista (página desplazada, otra pestaña del panel) no se dibuja nada
      const obs = new IntersectionObserver(([e]) => this.lienzoVisible = e.isIntersecting);
      obs.observe(this.lienzo.nativeElement);
      this.destroyRef.onDestroy(() => obs.disconnect());
      // cualquier gesto en la página (también en los paneles: capas, buscador, botones, teclado) cuenta como uso del mapa.
      // Va en captura, antes que los manejadores del mapa; si el mapa estaba en reposo (10 por segundo) el próximo cuadro
      // sale en el siguiente refresco de pantalla, sin esperar el turno del ritmo lento
      const gesto = () => {
        const ahora = performance.now();
        if (ahora - this.ultimaActividad > REPOSO_MS) this.proximoCuadro = 0;
        this.ultimaActividad = ahora;
      };
      const gestos = ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart'] as const;
      for (const k of gestos) document.addEventListener(k, gesto, { capture: true, passive: true });
      this.destroyRef.onDestroy(() => { for (const k of gestos) document.removeEventListener(k, gesto, { capture: true }); });
      const bucle = (t: number) => {
        if (this.contextoPerdido()) return;
        this.animacion = requestAnimationFrame(bucle);
        // se dibuja desde que está el terreno (T10); mientras se compilan los sombreadores de las capas nuevas se espera,
        // para que el cuadro no se congele compilándolos. Con la pestaña oculta no se dibuja (los navegadores ya frenan
        // requestAnimationFrame ahí, pero no todos ni en todo caso)
        if (!this.lienzoVisible || !this.dibujable || this.compilando > 0 || document.hidden) return;
        // durante los primeros segundos la escena aún se completa (capas que llegan después): sombra siempre fresca
        if (!inicio && this.construido) inicio = t;
        const cargando = !!inicio && t - inicio < 4000;
        if (cargando) this.sombraSucia = true;
        // ritmo: 60 cuadros por segundo como tope (en pantallas de 120–144 Hz no se dibuja de más) y 30 cuando nadie
        // toca el mapa desde hace un segundo; nubes, autos y gente se ven igual de fluidos y la GPU trabaja la mitad
        const camaraQuieta = this.camara.position.distanceToSquared(this.camaraRitmo) < 1e-4
          && this.controles.target.distanceToSquared(this.objetivoRitmo) < 1e-4;
        let intervalo: number;
        if (!this.construido) {
          // mientras se construye el resto, el dibujo no debe quitarle tiempo: un solo cuadro al terminar cada etapa (las capas
          // nuevas aparecen de una vez) y nada más, salvo si alguien mueve la cámara, que entonces responde a 30 por segundo.
          // Con cuadros periódicos (2 por segundo) la carga se alargaba ~2 s.
          const moviendo = !camaraQuieta || !!this.vuelo || !!this.pulsado || this.flechas.size > 0
            || this.zoomPendiente !== 0 || this.giroPendiente !== 0 || this.inclinacionPendiente !== 0;
          // (no se usa ultimaActividad: el hover del ratón la renueva y haría dibujar sin que la cámara se mueva)
          if (moviendo) this.movidoEnCarga = t;
          intervalo = 1000 / 30;
          this.camaraRitmo.copy(this.camara.position);
          this.objetivoRitmo.copy(this.controles.target);
          if (!this.cuadroPendiente && t - this.movidoEnCarga >= 600) return;
          if (t - this.ultimoDibujo + 2 < intervalo) return;
          this.cuadroPendiente = false;
          this.ultimoDibujo = this.proximoCuadro = t;
        } else {
          if (!camaraQuieta || this.vuelo || this.conduciendo() || this.moverPendiente || cargando) this.ultimaActividad = t;
          // tras 20 s sin nadie, 10 por segundo: agua, nubes, pájaros y niebla avanzan por tiempo y se ven igual de
          // continuos, y la máquina descansa. No en modo fotografía (capturas y grabaciones de pantalla) ni con `ritmoPleno`
          const quieto = t - this.ultimaActividad;
          intervalo = quieto > REPOSO_MS && !this.ritmoPleno && !this.modoFoto() ? 1000 / REPOSO_FPS
            : quieto > 1000 ? 1000 / 30 : 1000 / 60;
          this.camaraRitmo.copy(this.camara.position);
          this.objetivoRitmo.copy(this.controles.target);
          if (t + 2 < this.proximoCuadro) return;           // 2 ms de holgura: los cuadros de 60 Hz no llegan exactos
          this.proximoCuadro = t - this.proximoCuadro > intervalo ? t + intervalo : this.proximoCuadro + intervalo;
        }
        if (this.construido) this.capaInteraccion.atenderMover();
        else this.moverPendiente = null;                   // a medio construir no hay hover: faltan capas que señalar
        // tope del paso: evita saltos al volver de una pausa; en reposo los cuadros llegan cada ~100–117 ms y no se recortan
        const dt = Math.min(Math.max(0.1, 1.5 * intervalo / 1000), (t - anterior) / 1000);
        anterior = t;
        const t0 = this.perf ? performance.now() : 0;
        if (this.conduciendo()) this.capaConduccion.conducirFotograma(dt);
        else {
          this.capaCamara.desplazarConFlechas(dt);
          if (this.vuelo) this.capaCamara.avanzarVuelo(t);
          this.capaCamara.aplicarGiroYZoom();
          this.controles.update();
          this.capaCamara.limitarDesplazamiento();
          this.capaCamara.mantenerSobreElRelieve();
        }
        this.ajustarPlanoCercano();
        this.animarAmbiente(dt);
        this.ajustarAtmosfera();
        this.capaCamara.ajustarTiltShift(dt);
        this.animarAlzado();
        this.actualizarSombras();
        this.actualizarArboles();
        this.actualizarFachadas();
        this.actualizarCercas();
        this.animarSemaforos();
        this.animarNubes(dt);
        this.animarNiebla(dt);
        this.animarPajaros(dt);
        this.animarAvion(dt);
        this.animarEstela(dt);
        this.animarTrafico(dt);
        this.animarGente(dt);
        this.animarHumo();
        this.animarAuras(t / 1000);
        this.animarConfluencias();
        this.animarColorRio(dt);
        if (this.texturaRio) this.texturaRio.offset.y -= dt * VELOCIDAD_AGUA;   // la corriente avanza
        if (this.construido) this.capaRendimiento.ajustarResolucion(t, dt);   // a pocos cuadros por segundo creería que la GPU no da abasto
        const t1 = this.perf ? performance.now() : 0;
        this.capaTeselas3d.actualizar();   // T41: solo con ?tiles=1
        this.capaTerrenoNiveles.actualizar();   // T43: detalle del terreno y de la ortofoto según la cámara
        this.renderizar();
        if (this.construido && !this.vistaCompleta) { this.vistaCompleta = true; this.medir.completo(); if (this.capaTeselas3d.activa) setTimeout(() => this.capaAgua.completarHalos(), 1500); }
        if (!this.vistaLista()) {
          this.medir.primerCuadro();
          this.zona.run(() => this.vistaLista.set(true));   // ya hay algo en el lienzo: el cargador se vuelve discreto
        }
        if (this.perf) {
          this.perf.msActualizar += t1 - t0;
          this.perf.msRender += performance.now() - t1;
        }
        this.capaRotulos.actualizarRotulos();
        if (this.perf) this.capaRendimiento.mostrarPerf(dt);
      };
      this.animacion = requestAnimationFrame(bucle);
    });
  }
  acercar(factor: number): void { return this.capaCamara.acercar(factor); }
  ajustarPlanoCercano(): void { return this.capaCamara.ajustarPlanoCercano(); }
  ajustarAtmosfera(): void { return this.capaCamara.ajustarAtmosfera(); }
  animarColorRio(dt: number): void { return this.capaAgua.animarColorRio(dt); }
  animarConfluencias(): void { return this.capaAgua.animarConfluencias(); }

  private liberar(): void {
    window.removeEventListener('keydown', this.alTeclaSalida);
    this.capaConduccion.salirDeConducir();
    cancelAnimationFrame(this.animacion);
    this.teselasCintas.liberar();
    this.controles?.dispose();
    this.terreno?.geometry.dispose();
    for (const m of this.mallasSenalizacion) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    for (const f of this.mallasCercas) f.malla.geometry.dispose();
    for (const f of this.mallasFachadas) f.malla.geometry.dispose();
    this.matCercas?.dispose(); this.texCercas?.dispose();
    this.matFachadas?.dispose(); this.atlasFachadas?.dispose(); this.atlasNoche?.dispose();
    this.lucesPueblo?.geometry.dispose(); (this.lucesPueblo?.material as THREE.Material | undefined)?.dispose();
    this.matTejado?.map?.dispose(); this.matTejado?.dispose();
    this.rtNubes?.dispose();
    this.cielo?.liberar();
    this.cumulos?.liberar();
    this.texturasNubes.forEach(t => t.dispose());
    for (const n of this.nubes) for (const b of n.bocanadas) b.sprite.material.dispose();
    this.disco?.material.dispose();
    this.nieblaInst?.malla.geometry.dispose();
    (this.nieblaInst?.malla.material as THREE.Material | undefined)?.dispose();
    this.geoIndustrias?.dispose();
    this.matIndustrias?.dispose();
    for (const ep of [this.edificiosPublicos, this.jardines, this.piscinas, this.canchas, this.parcelas]) ep.liberar();
    this.auraIndustrias?.dispose();
    this.iconosEquip.forEach(ic => ic.dispose());
    this.agrupadorIconos?.dispose();
    this.balizas?.dispose();
    this.humoInst?.malla.geometry.dispose();
    (this.humoInst?.malla.material as THREE.Material | undefined)?.dispose();
    this.geoAutos.forEach(g => g.dispose());
    this.matAutos.forEach(m => m.dispose());
    this.geoGente.forEach(g => g.dispose());
    this.matGente?.dispose();
    this.texturasConfluencia.forEach(t => t.dispose());
    this.materialesConfluencia.forEach(m => m.dispose());
    this.geosPajaros.forEach(g => g.dispose());
    this.mallaPajaros?.dispose();
    this.materialesPajaros.forEach(m => m.dispose());
    this.avion?.grupo.traverse(o => {
      if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      else if (o instanceof THREE.Sprite) o.material.dispose();
    });
    this.brilloLuz?.dispose();
    this.estelaMalla?.geometry.dispose();
    (this.estelaMalla?.material as THREE.Material | undefined)?.dispose();
    for (const s of this.nubeAvion?.sprites ?? []) s.material.dispose();
    // la lista de arriba solo cubre lo que vive fuera de la escena o se creó aparte; lo demás (teselas, árboles, calzada,
    // edificios, bordes, barrios, ríos, puentes, la ortofoto…) se suelta recorriendo la escena, así ninguna capa nueva
    // se queda fuera. dispose() dos veces no hace daño.
    for (const raiz of [this.escena, this.avion?.grupo]) if (raiz) liberarArbol(raiz);
    this.texturaRio?.dispose();
    this.texturaColor?.dispose();
    this.texturaResalte?.dispose();
    this.escena.clear();
    this.capaTeselas3d.liberar();
    this.capaTerrenoNiveles.liberar();
    this.renderer?.dispose();
    // el contexto WebGL no se suelta hasta que el recolector pase por el lienzo; forzarlo devuelve ya la memoria de la GPU
    this.renderer?.forceContextLoss();
    this.renderer?.domElement.remove();
  }
  animarAlzado(): void { return this.capaRelieve.animarAlzado(); }
  alSalir(): void { return this.capaInteraccion.alSalir(); }
  alRatonAbajo(ev: MouseEvent): void { return this.capaInteraccion.alRatonAbajo(ev); }
  alPulsar(ev: PointerEvent): void { return this.capaInteraccion.alPulsar(ev); }
  alSoltar(ev: PointerEvent): void { return this.capaInteraccion.alSoltar(ev); }

  // ── Aislar zonas con doble clic (en su cápsula o en el terreno) ─────────────────────────────────────
  // Con alguna zona aislada, el resto del mapa se desvanece: el terreno, las vías y los cauces quedan como un velo claro, y
  // los edificios, árboles y demás piezas repetidas de afuera ni se dibujan (alivia la GPU). Las
  // cápsulas de todas las zonas siguen a la vista: doble clic en otra la suma, doble clic en una aislada la quita. La
  // máscara se evalúa en la GPU con el mismo croquis de identificadores que usa el cursor, así que no hay que tocar cada
  // capa por separado.
  readonly aisladas = new Set<number>();
  teselas: { malla: THREE.Mesh; i0: number; i1: number; j0: number; j1: number }[] = [];

  deseleccionar(): void {
    if (this.elegida < 0) return;
    this.elegida = -1;
    this.seleccion.set(null);
    this.capaRelieve.pintarResalte();
  }

  elegir(id: number): void {
    this.capaRedes.soltarRed();
    this.capaIndustrias.seleccionarFabrica(-1, false);
    this.capaAgua.seleccionarRio(null, false);
    this.elegida = id;
    this.seleccion.set(this.piezas[id].zona);
    this.analitica.evento('mapa3d_zona', { nombre: this.piezas[id].zona.n });
    this.capaRelieve.pintarResalte();
    const [lat, lon] = this.piezas[id].zona.p;
    const objetivo = new THREE.Vector3(this.aX(lon), this.alturaEn(lon, lat), this.aZ(lat));
    const dir = this.camara.position.clone().sub(this.controles.target).normalize();
    this.capaCamara.volarA(objetivo.clone().add(dir.multiplyScalar(5200)), objetivo);
  }

  /** Abre el panel de un pin desde la lista de la zona y acerca la cámara a él. */
  irAPin(ref: RefPin): void {
    this.abrirPin(ref);
    const q = this.capaRedes.posRef(ref);
    const objetivo = new THREE.Vector3(q.x, this.alturaXZ(q.x, q.z) + 10, q.z);
    this.capaCamara.volarA(objetivo.clone().add(this.camara.position.clone().sub(this.controles.target).normalize().multiplyScalar(ref.tipo === 'fabrica' ? 1200 : ref.tipo === 'servicio' ? 350 : 450)), objetivo);
  }

  cerrarZona(): void { this.deseleccionar(); }
  proyectosDe(z: Zona): ProyectoZona[] { return this.capaFichas.proyectosDe(z); }
  proyeccion(z: Zona): ProyeccionVereda | null { return this.capaFichas.proyeccion(z); }

  cerrarPin(): void { this.pinFicha.set(null); }

  /** Abre el panel con los datos del pin y, si su espacio tiene actividades agendadas, la sección de agenda. */
  abrirPin(ref: RefPin): void {
    this.capaFichas.fichaPin(ref);
    const id = this.espacioDeRef.get(`${ref.tipo}:${ref.i}`);
    const a = id ? this.agendaPorId.get(id) : undefined;
    const ficha = this.pinFicha();
    if (a && ficha) this.pinFicha.set({ ...ficha, agenda: this.capaFichas.fichaAgenda(a) });
    if (ficha) this.analitica.evento('mapa3d_icono', { nombre: ficha.titulo.slice(0, 80), tipo: ficha.categoria.slice(0, 40) });
  }
  vistaGeneral(): void { return this.capaCamara.vistaGeneral(); }

  // ───────── T19: cada capa en su módulo (src/app/features/mapa3d/capas/). Se crean al final: sus campos pueden leer los del
  // componente, ya iniciados. Lo que cada capa usa del componente está en su `Entorno…`.
  readonly capaRelieve: CapaRelieve = new CapaRelieve(this);
  readonly capaVias: CapaVias = new CapaVias(this);
  readonly capaSenalizacion: CapaSenalizacion = new CapaSenalizacion(this);
  readonly capaAgua: CapaAgua = new CapaAgua(this);
  readonly capaEdificios: CapaEdificios = new CapaEdificios(this);
  readonly capaIndustrias: CapaIndustrias = new CapaIndustrias(this);
  readonly capaEquipamientos: CapaEquipamientos = new CapaEquipamientos(this);
  readonly capaVegetacion: CapaVegetacion = new CapaVegetacion(this);
  readonly capaTrafico: CapaTrafico = new CapaTrafico(this);
  readonly capaAmbiente: CapaAmbiente = new CapaAmbiente(this);
  readonly capaCielo: CapaCielo = new CapaCielo(this);
  readonly capaCamara: CapaCamara = new CapaCamara(this);
  readonly capaConduccion: CapaConduccion = new CapaConduccion(this);
  readonly capaRedes: CapaRedes = new CapaRedes(this);
  readonly capaRotulos: CapaRotulos = new CapaRotulos(this);
  readonly capaInteraccion: CapaInteraccion = new CapaInteraccion(this);
  readonly capaAislamiento: CapaAislamiento = new CapaAislamiento(this);
  readonly capaFichas: CapaFichas = new CapaFichas(this);
  readonly capaRendimiento: CapaRendimiento = new CapaRendimiento(this);
  readonly capaTeselas3d: CapaTeselas3d = new CapaTeselas3d(this);
  readonly capaTerrenoNiveles: CapaTerrenoNiveles = new CapaTerrenoNiveles(this);
}
