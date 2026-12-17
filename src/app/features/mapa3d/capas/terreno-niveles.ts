// T43 · Relieve y ortofoto por niveles (fase F9). El mapa abre con la ortofoto a media resolución; las teselas a
// resolución completa se piden cuando la cámara las ve de cerca y se pintan encima, en el mismo croquis del terreno (así
// siguen valiendo las veredas, los vecinos, el modo foto y la cantera). De lejos, cada tesela del terreno se dibuja con
// menos triángulos (utils/rtin.ts). Con ?tiles=0 no hace nada: todo va como antes.
import * as THREE from 'three';
import { EXAGERACION } from './comun';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';
import { IndiceOrtofoto, TeselaOrtofoto, rutaOrtofoto } from '../utils/niveles-carga';
import { LADO, erroresRtin, indicesRtin } from '../utils/rtin';
import { Corredor, ajustarCorredor, geometriaCorredor, indiceSinCeldas } from '../utils/corredor-vias';

/** Lo que la capa toma del mapa. */
export type EntornoTerrenoNiveles = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'alturas' | 'camara' | 'cantera' | 'capaRelieve' | 'capaTeselas3d' | 'enCapa' | 'ligero' | 'lienzoConZonas' | 'rasante' |
  'relieve' | 'renderer' | 'teselas' | 'terreno' | 'texturaColor'>;

/**
 * ?aplanar=1 (o 2, 4): celdas del terreno partidas en 4×4 (o 2×2) bajo las vías, ajustadas a la rasante (utils/corredor-vias.ts).
 * Vale solo con el terreno por niveles; sin el parámetro no cambia nada.
 */
function factorAplanar(): number {
  if (typeof location === 'undefined') return 0;
  const v = Number(new URLSearchParams(location.search).get('aplanar'));
  return v === 1 || v === 4 ? 4 : v === 2 ? 2 : 0;
}

/** Error (m de la escena) de cada nivel del terreno; el 0 es la cuadrícula completa, la de siempre. */
const ERRORES = [0, 3, 8];
/** Cuántas veces cuenta lo que una malla gruesa levantaría sobre el terreno frente a lo que hundiría. */
const PESO_ARRIBA = 3;
/** Píxeles de desvío aceptados en el terreno y de ampliación de la foto base antes de pedir la completa. */
const TERRENO_PX = { escritorio: 1, ligero: 1.6 };
const FOTO_PX = { escritorio: 1.6, ligero: 2.4 };
/** Hasta qué distancia (m) se dibuja el corredor fino de las vías; más lejos la brecha mide un par de píxeles. */
const RADIO_CORREDOR = 800;
const A_LA_VEZ = 4;
const CADA_MS = 200;
const ESPERAS_S = [2, 5, 15, 30, 60];

interface Trozo {
  malla: THREE.Mesh;
  niveles: (THREE.BufferGeometry | null)[];
  errores: Float32Array | null;
  i0: number;
  j0: number;
  anchas: number;
  altas: number;
  /** malla fina del corredor de las vías (se arma al acercarse; null si la tesela no tiene vías) y la completa con su hueco */
  parche?: THREE.Mesh | null;
  hueco?: THREE.BufferGeometry;
}

interface Foto {
  t: TeselaOrtofoto;
  caja: THREE.Box3;
  estado: 'sin pedir' | 'pedida' | 'lista' | 'puesta';
  imagen?: ImageBitmap;
  fallos: number;
  desde: number;
  distancia: number;
}

export class CapaTerrenoNiveles {
  constructor(private readonly c: EntornoTerrenoNiveles) {}

  /** null hasta que llega, o si la pirámide falta: entonces la foto completa ya está puesta. */
  indice: IndiceOrtofoto | null = null;
  private id: number | string = '';
  private trozos: Trozo[] | null = null;
  private fotos: Foto[] | null = null;
  private readonly corte = new AbortController();
  private ultima = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly matriz = new THREE.Matrix4();
  /** para las mediciones (?perf) */
  readonly cifras = { pedidas: 0, puestas: 0, bytes: 0, triangulos: 0, porNivel: [0, 0, 0], corredor: null as { celdas: number; muestras: number; ms: number; triangulos: number; teselas: number } | null };
  private corredor: Corredor | null = null;

  usarOrtofoto(id: number | string, indice: IndiceOrtofoto): void {
    this.id = id;
    this.indice = indice;
  }

  /** Teselas de la foto pedidas o por pintar. */
  pendientes(): number {
    return this.fotos?.filter(f => f.estado === 'pedida' || f.estado === 'lista').length ?? 0;
  }

  /** En cada cuadro, antes de dibujar. */
  actualizar(): void {
    if (!this.c.capaTeselas3d.activa || !this.c.terreno) return;
    this.pintarUna();
    const ahora = performance.now();
    if (ahora - this.ultima < CADA_MS) return;
    this.ultima = ahora;
    const alto = this.c.renderer.domElement.clientHeight || 1;
    /** metros que mide un píxel a un metro de la cámara */
    const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(this.c.camara.fov) / 2) / this.c.camara.zoom / alto;
    this.nivelarTerreno(pixel);
    if (this.indice) this.pedirFotos(pixel, ahora);
  }

  // ───────────────────────── terreno ─────────────────────────

  private prepararTrozos(): Trozo[] {
    const filas = this.c.relieve.nx;
    return this.c.teselas
      // donde la cantera abre su hueco, el terreno queda completo: su borde casa con el parche fino
      .filter(t => !this.tieneHueco(t.i0, t.i1, t.j0, t.j1) && filas > 1)
      .map(t => ({ malla: t.malla, niveles: [t.malla.geometry, null, null], errores: null, i0: t.i0, j0: t.j0, anchas: t.i1 - t.i0, altas: t.j1 - t.j0 }));
  }

  /**
   * ?aplanar: parte las celdas que cruzan las vías y deja cada tesela con su hueco (nivel 0) y su parche fino. Se llama cuando la
   * rasante ya está (y las plazas, niveladas); no cambia el relieve, solo lo que se dibuja de cerca.
   */
  prepararCorredores(): void {
    const factor = factorAplanar();
    if (!factor || this.corredor || !this.c.rasante || !this.c.terreno || !this.c.capaTeselas3d.activa || !this.c.teselas.length) return;
    this.trozos ??= this.prepararTrozos();
    const { nx, ny, bbox } = this.c.relieve;
    const X0 = this.c.aX(bbox[0]), Z0 = this.c.aZ(bbox[3]);
    const g = this.c.terreno.geometry;
    const posicion = g.getAttribute('position') as THREE.BufferAttribute;
    const y = new Float32Array(posicion.count);
    for (let k = 0; k < y.length; k++) y[k] = posicion.getY(k);
    const cantera = this.c.cantera;
    const co = ajustarCorredor({
      nx, ny, X0, Z0, dx: (this.c.aX(bbox[2]) - X0) / (nx - 1), dz: (this.c.aZ(bbox[1]) - Z0) / (ny - 1), y, tramos: this.c.rasante.tramos, factor,
      excluida: cantera ? (i, j) => cantera.hueco(i, j) : undefined,
    });
    if (!co) return;
    this.corredor = co;
    this.cifras.corredor = { celdas: co.celdas, muestras: co.muestras, ms: Math.round(co.ms), triangulos: 0, teselas: 0 };
    console.info('[mapa3d] corredores de vías', this.cifras.corredor);
  }

  /** Arma, la primera vez que la tesela se ve de cerca, su parche fino y la malla completa con el hueco. */
  private armarParche(t: Trozo): void {
    const co = this.corredor!, g = this.c.terreno.geometry;
    const posicion = g.getAttribute('position') as THREE.BufferAttribute;
    const parche = geometriaCorredor(co, {
      posicion, normal: g.getAttribute('normal') as THREE.BufferAttribute, uv: g.getAttribute('uv') as THREE.BufferAttribute,
      cavidad: g.getAttribute('aCavidad') as THREE.BufferAttribute,
    }, t.i0, t.i0 + t.anchas, t.j0, t.j0 + t.altas);
    if (!parche) { t.parche = null; return; }
    const completa = t.niveles[0]!, cantera = this.c.cantera;
    const hueco = new THREE.BufferGeometry();
    for (const nombre of Object.keys(completa.attributes)) hueco.setAttribute(nombre, completa.getAttribute(nombre));
    hueco.setIndex(indiceSinCeldas(co, t.i0, t.i0 + t.anchas, t.j0, t.j0 + t.altas, cantera ? (i, j) => cantera.hueco(i, j) : undefined));
    hueco.boundingSphere = completa.boundingSphere;
    t.hueco = hueco;
    const malla = new THREE.Mesh(parche, t.malla.material);
    malla.receiveShadow = true;
    malla.visible = false;
    this.c.enCapa('terreno/parche de vías', malla);
    t.parche = malla;
    if (this.cifras.corredor) {
      this.cifras.corredor.triangulos += parche.index!.count / 3;
      this.cifras.corredor.teselas++;
    }
  }

  private tieneHueco(i0: number, i1: number, j0: number, j1: number): boolean {
    const cantera = this.c.cantera;
    if (!cantera) return false;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (cantera.hueco(i, j)) return true;
    return false;
  }

  private nivelarTerreno(pixel: number): void {
    const trozos = this.trozos ??= this.prepararTrozos();
    const permitido = pixel * (this.c.ligero ? TERRENO_PX.ligero : TERRENO_PX.escritorio);
    const caja = new THREE.Box3();
    let triangulos = 0;
    const porNivel = [0, 0, 0];
    for (const t of trozos) {
      const completa = t.niveles[0]!;
      completa.boundingSphere!.getBoundingBox(caja);
      // distancia a la esfera que encierra la tesela: nunca mayor que la real, así que de cerca siempre va completa
      const distancia = Math.max(0, completa.boundingSphere!.distanceToPoint(this.c.camara.position));
      let nivel = 0;
      while (nivel + 1 < ERRORES.length && ERRORES[nivel + 1] <= distancia * permitido) nivel++;
      // ?aplanar: de cerca, la malla completa con el hueco de las celdas de las vías y, encima, el parche fino
      const cerca = nivel === 0 && !!this.corredor && distancia < RADIO_CORREDOR;
      if (cerca && t.parche === undefined) this.armarParche(t);
      const g = cerca && t.parche ? t.hueco! : (t.niveles[nivel] ??= this.mallarNivel(t, nivel));
      if (t.malla.geometry !== g) t.malla.geometry = g;
      triangulos += g.index!.count / 3;
      porNivel[nivel]++;
      if (t.parche) {
        t.parche.visible = cerca;
        if (cerca) triangulos += t.parche.geometry.index!.count / 3;
      }
    }
    this.cifras.triangulos = triangulos;
    this.cifras.porNivel = porNivel;
  }

  private mallarNivel(t: Trozo, nivel: number): THREE.BufferGeometry {
    const completa = t.niveles[0]!, filas = this.c.relieve.nx;
    const posicion = completa.getAttribute('position');
    const vertice = (x: number, y: number) => (t.j0 + y) * filas + t.i0 + x;
    t.errores ??= erroresRtin((x, y) => posicion.getY(vertice(x, y)), t.anchas, t.altas, PESO_ARRIBA);
    const g = new THREE.BufferGeometry();
    for (const nombre of Object.keys(completa.attributes)) g.setAttribute(nombre, completa.getAttribute(nombre));
    g.setIndex(new THREE.BufferAttribute(indicesRtin(t.errores, ERRORES[nivel], t.anchas, t.altas, vertice), 1));
    g.boundingSphere = completa.boundingSphere;
    return g;
  }

  // ───────────────────────── ortofoto ─────────────────────────

  private prepararFotos(indice: IndiceOrtofoto): Foto[] {
    const { nx, ny, min, bbox: [o, s, e, n] } = this.c.relieve;
    const al = this.c.alturas;
    return indice.teselas.map(t => {
      const [x, y, w, h] = t.zona;
      const u0 = x / indice.ancho, u1 = (x + w) / indice.ancho, v0 = y / indice.alto, v1 = (y + h) / indice.alto;
      let bajo = Infinity, alto = -Infinity;
      for (let j = Math.floor(v0 * (ny - 1)); j <= Math.min(ny - 1, Math.ceil(v1 * (ny - 1))); j += 4) {
        for (let i = Math.floor(u0 * (nx - 1)); i <= Math.min(nx - 1, Math.ceil(u1 * (nx - 1))); i += 4) {
          const a = al[j * nx + i];
          if (a < bajo) bajo = a;
          if (a > alto) alto = a;
        }
      }
      const caja = new THREE.Box3(
        new THREE.Vector3(this.c.aX(o + u0 * (e - o)), (bajo / 10 - min) * EXAGERACION, this.c.aZ(n - v0 * (n - s))),
        new THREE.Vector3(this.c.aX(o + u1 * (e - o)), (alto / 10 - min) * EXAGERACION, this.c.aZ(n - v1 * (n - s))));
      return { t, caja, estado: 'sin pedir', fallos: 0, desde: 0, distancia: 0 };
    });
  }

  /** Pide, de la más cercana a la más lejana, las teselas en cuadro donde la foto base ya se vería ampliada. */
  private pedirFotos(pixel: number, ahora: number): void {
    const indice = this.indice!;
    const fotos = this.fotos ??= this.prepararFotos(indice);
    let enCurso = fotos.filter(f => f.estado === 'pedida').length;
    if (enCurso >= A_LA_VEZ) return;
    const [o, , e] = this.c.relieve.bbox;
    const texel = Math.abs(this.c.aX(e) - this.c.aX(o)) / indice.base.ancho;
    const alcance = texel / (pixel * (this.c.ligero ? FOTO_PX.ligero : FOTO_PX.escritorio));
    this.c.camara.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matriz.multiplyMatrices(this.c.camara.projectionMatrix, this.c.camara.matrixWorldInverse));
    const candidatas: Foto[] = [];
    for (const f of fotos) {
      if (f.estado !== 'sin pedir' || ahora < f.desde) continue;
      f.distancia = f.caja.distanceToPoint(this.c.camara.position);
      if (f.distancia < alcance && this.frustum.intersectsBox(f.caja)) candidatas.push(f);
    }
    candidatas.sort((a, b) => a.distancia - b.distancia);
    for (const f of candidatas) {
      if (enCurso++ >= A_LA_VEZ) break;
      void this.pedir(f);
    }
  }

  private async pedir(f: Foto): Promise<void> {
    f.estado = 'pedida';
    this.cifras.pedidas++;
    try {
      const r = await fetch(new URL(rutaOrtofoto(this.id, f.t), document.baseURI), { signal: this.corte.signal });
      if (!r.ok) throw new Error(`${r.status}`);
      const datos = await r.blob();
      this.cifras.bytes += datos.size;
      f.imagen = await createImageBitmap(datos);
      if (this.corte.signal.aborted) { f.imagen.close(); return; }
      f.estado = 'lista';
    } catch (e) {
      if (this.corte.signal.aborted) return;
      // se reintenta más tarde; entre tanto ahí queda la foto base
      console.warn(`[mapa3d] ortofoto ${f.t.archivo}:`, e);
      f.estado = 'sin pedir';
      f.desde = performance.now() + ESPERAS_S[Math.min(f.fallos++, ESPERAS_S.length - 1)] * 1000;
    }
  }

  /** Una por cuadro: pinta la tesela sobre el croquis y sube a la GPU solo ese rectángulo. */
  private pintarUna(): void {
    const f = this.fotos?.find(x => x.estado === 'lista');
    if (!f) return;
    const indice = this.indice!, W = this.c.lienzoConZonas.width, H = this.c.lienzoConZonas.height;
    const sx = W / indice.ancho, sy = H / indice.alto;
    const [x, y, w, h] = f.t.zona, [rx, ry] = f.t.recorte, imagen = f.imagen!;
    const x0 = Math.round(x * sx), y0 = Math.round(y * sy);
    const zona = { x: x0, y: y0, w: Math.round((x + w) * sx) - x0, h: Math.round((y + h) * sy) - y0 };
    this.c.capaRelieve.ponerFoto(imagen, (x - rx) * sx, (y - ry) * sy, imagen.width * sx, imagen.height * sy, zona);
    imagen.close();
    f.imagen = undefined;
    f.estado = 'puesta';
    this.cifras.puestas++;

    const parche = document.createElement('canvas');
    parche.width = zona.w;
    parche.height = zona.h;
    // el croquis que se está viendo (con zonas o el limpio del modo foto)
    parche.getContext('2d')!.drawImage(this.c.texturaColor.image as HTMLCanvasElement, zona.x, zona.y, zona.w, zona.h, 0, 0, zona.w, zona.h);
    const textura = new THREE.CanvasTexture(parche);
    textura.colorSpace = THREE.SRGBColorSpace;
    // la textura del terreno va volteada: su fila 0 es la de abajo del croquis
    this.c.renderer.copyTextureToTexture(textura, this.c.texturaColor, null, new THREE.Vector2(zona.x, H - zona.y - zona.h));
    textura.dispose();
  }

  liberar(): void {
    this.corte.abort();
    for (const f of this.fotos ?? []) f.imagen?.close();
    // las mallas de cada nivel que no están puestas en la escena: nadie más las suelta
    for (const t of this.trozos ?? []) { for (const g of t.niveles) g?.dispose(); t.parche?.geometry.dispose(); t.hueco?.dispose(); }
    this.trozos = this.fotos = null;
  }
}
