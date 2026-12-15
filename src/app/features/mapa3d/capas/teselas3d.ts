import * as THREE from 'three';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/**
 * T50 · Prueba de concepto de OGC 3D Tiles 1.1 + glTF dentro de la escena del mapa 3D (fase F9, antes del generador T41).
 *
 * Solo con `?tiles=…` en la dirección; sin el parámetro esta capa no hace nada y 3d-tiles-renderer ni se descarga.
 * - `?tiles=volcar`: la escena se arma como siempre y, al terminar, `volcar()` toma las mallas ya armadas de las capas que
 *   T40 manda hornear primero (vías, calzada, aceras, franjas, edificios, fachadas, edificios públicos) dentro de la ZONA
 *   (parque principal y manzanas alrededor) y las entrega crudas (JSON + binario) a scripts/t50_recibir_volcado.py, que
 *   las guarda para scripts/hornear_teselas_poc.mjs (glTF-Transform → GLB con meshopt + tileset.json).
 * - `?tiles=poc`: igual que hoy, pero dentro de la ZONA esas mallas se «degeneran» (sus triángulos quedan de área cero, sin
 *   mover índices ni rangos, así T13, el alzado y los rangos de los edificios públicos siguen valiendo) y en su lugar se
 *   cargan las teselas horneadas con 3d-tiles-renderer. Lo que no se horneó (terreno, jardines, árboles, señales, cercas…)
 *   sigue igual: así se ve si encaja.
 *
 * El criterio de la zona es el mismo al volcar y al ocultar (centro del triángulo dentro de la caja): no hay costuras.
 */

/** centro de la zona de prueba: el parque principal (public/data/mapa3d/sitios-49.json) */
export const ZONA_CENTRO = { lon: -75.446118, lat: 6.377512 };
/** media anchura de la zona (m de escena): 400 × 400 m, partida en 2 × 2 teselas de 200 m */
export const ZONA_RADIO = 200;
/** grupos de capa (T12) que se hornean, en el orden de T40 */
export const GRUPOS_HORNEAR = ['calzada', 'aceras', 'franjas', 'vías', 'edificios', 'fachadas', 'equipamientos'] as const;

type Modo = 'poc' | 'volcar' | null;

export type EntornoTeselas3d = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'acolchar' | 'alzado' | 'camara' | 'capas' | 'construido' | 'destruido' | 'enCapa' | 'equipamientos' |
  'gruposCapa' | 'inicioEquip' | 'mallasEdificios' | 'piezas' | 'registrarCapa' | 'renderer' | 'sombraSucia' | 'ultimaActividad'>;

/** Rasgo (objeto con identidad) de las teselas: su índice va en el atributo _FEATURE_ID_0 de cada vértice. */
export interface RasgoTesela { tipo: 'equip'; clave: string; nombre: string; categoria: string; sitio: string | null }

/** Cifras de la carga de la zona horneada (para el README de T50; con ?perf se leen desde window.__mapa3d). */
export interface CifrasTeselas {
  inicio: number; tileset: number; primeraTesela: number; todas: number;
  teselas: number; bytes: number; triangulos: number; llamadas: number; geometriaMB: number;
  ocultados: number; ocultarMs: number; reconectarMs: number;
  /** cada tesela: cuándo terminó de bajar (resource timing) y cuándo quedó lista en la escena, ms desde `inicio` */
  porTesela: { uri: string; bajada: number; lista: number }[];
}

const enZona = (x: number, z: number, cx: number, cz: number) => Math.abs(x - cx) < ZONA_RADIO && Math.abs(z - cz) < ZONA_RADIO;

export class CapaTeselas3d {
  constructor(private readonly c: EntornoTeselas3d) {}

  readonly modo: Modo = (() => {
    const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('tiles');
    return v === 'poc' || v === 'volcar' ? v : null;
  })();

  private tiles: import('3d-tiles-renderer/three').TilesRenderer | null = null;
  private rasgos: RasgoTesela[] = [];
  /** material de la app para cada clave «grupo/malla» (los de las mallas originales: niebla, sombras, noche, foto…) */
  private readonly materiales = new Map<string, THREE.Material>();
  /** entradas del alzado de veredas (capas del componente) que trajo cada tesela, para quitarlas al soltarla */
  private readonly capasDeTesela = new Map<THREE.Object3D, unknown[]>();
  private readonly ocultadas = new WeakSet<THREE.BufferGeometry>();
  /** mallas de edificios de las teselas: proyectan sombra solo de cerca, como las originales (ambiente.ts, actualizarSombras) */
  private readonly sombraDeEdificio = new Set<THREE.Mesh>();
  private cuadros = 0;
  cifras: CifrasTeselas | null = null;

  /** centro de la zona en la escena */
  centro(): { x: number; z: number } {
    return { x: this.c.aX(ZONA_CENTRO.lon), z: this.c.aZ(ZONA_CENTRO.lat) };
  }

  // ───────────────────────── ?tiles=poc ─────────────────────────

  /** Al terminar de construir: oculta lo horneado dentro de la zona y empieza a cargar las teselas. */
  async iniciar(): Promise<void> {
    if (this.modo !== 'poc' || this.tiles) return;
    const t0 = performance.now();
    this.cifras = { inicio: t0, tileset: 0, primeraTesela: 0, todas: 0, teselas: 0, bytes: 0, triangulos: 0, llamadas: 0, geometriaMB: 0, ocultados: 0, ocultarMs: 0, reconectarMs: 0, porTesela: [] };
    this.registrarMateriales();
    this.ocultarOriginales();
    this.cifras.ocultarMs = performance.now() - t0;
    const [{ TilesRenderer }, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
      import('3d-tiles-renderer/three'),
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ]);
    if (this.c.destruido) return;
    const url = new URL('data/mapa3d/teselas-poc/tileset.json', document.baseURI).href;
    const tiles = new TilesRenderer(url);
    const cargador = new GLTFLoader(tiles.manager);
    cargador.setMeshoptDecoder(MeshoptDecoder);
    tiles.manager.addHandler(/\.(gltf|glb)$/g, cargador);
    // el tileset va en Z arriba (3D Tiles); el cargador gira el glTF (Y arriba) +90° en X: el grupo lo devuelve a la escena
    tiles.group.rotation.x = -Math.PI / 2;
    tiles.group.updateMatrixWorld(true);
    tiles.setCamera(this.c.camara);
    tiles.setResolutionFromRenderer(this.c.camara, this.c.renderer);
    // el error geométrico del tileset ya está calculado para este umbral (scripts/hornear_teselas_poc.mjs)
    tiles.errorTarget = 16;
    tiles.addEventListener('load-tileset', () => {
      if (!this.cifras!.tileset) this.cifras!.tileset = performance.now() - t0;
      const extras = (tiles.rootTileset as { extras?: { rasgos?: RasgoTesela[] } } | null)?.extras;
      this.rasgos = extras?.rasgos ?? [];
    });
    tiles.addEventListener('load-model', (e: { scene: THREE.Object3D; tile: { content?: { uri?: string } } }) => {
      const r0 = performance.now();
      this.reconectar(e.scene);
      const k = this.cifras!;
      k.reconectarMs += performance.now() - r0;
      const uri = e.tile.content?.uri ?? '';
      const red = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).find(r => r.name.includes('/teselas-poc/' + uri));
      k.porTesela.push({ uri, bajada: red ? red.responseEnd - t0 : -1, lista: performance.now() - t0 });
      k.teselas++;
      if (!k.primeraTesela) k.primeraTesela = performance.now() - t0;
      this.pedirCuadro();
    });
    tiles.addEventListener('dispose-model', (e: { scene: THREE.Object3D }) => this.desconectar(e.scene));
    tiles.addEventListener('tiles-load-end', () => {
      // la última vez que la cola queda vacía (la primera llega con solo el tileset)
      this.cifras!.todas = performance.now() - t0;
      this.medirCarga();
      this.pedirCuadro();
    });
    this.c.enCapa('teselas 3d/zona de prueba T50', tiles.group);
    this.tiles = tiles;
    this.pedirCuadro();
  }

  /** En cada cuadro, antes de dibujar: el árbol de teselas decide qué cargar y qué mostrar. */
  actualizar(): void {
    if (!this.tiles) return;
    this.tiles.setResolutionFromRenderer(this.c.camara, this.c.renderer);
    this.tiles.update();
    const cerca = this.c.mallasEdificios[0]?.castShadow ?? false;
    for (const m of this.sombraDeEdificio) m.castShadow = cerca;
    // las fachadas se arman por lotes y los edificios se rehacen al cambiar de año: lo nuevo también se oculta en la zona
    if (++this.cuadros % 60 === 0) this.ocultarOriginales();
  }

  private pedirCuadro(): void {
    this.c.ultimaActividad = performance.now();
    this.c.sombraSucia = true;
  }

  /** La clave de material es «grupo/nombre de la malla» (T12); el primero que aparece manda. */
  private registrarMateriales(): void {
    for (const g of GRUPOS_HORNEAR) {
      this.c.gruposCapa.get(g)?.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
        const clave = `${g}/${m.name}`;
        if (!this.materiales.has(clave)) this.materiales.set(clave, Array.isArray(m.material) ? m.material[0] : m.material);
      });
    }
  }

  /**
   * Deja en área cero los triángulos de las capas horneadas cuyo centro cae en la zona. Con índice se repite el primer
   * vértice (a, a, a); sin índice (edificios públicos) los otros dos toman la x/z del primero, así el alzado (que solo
   * toca la Y) no los vuelve a abrir. No se mueve ningún índice, rango ni atributo de lugar.
   */
  private ocultarOriginales(): void {
    const { x: cx, z: cz } = this.centro();
    let n = 0;
    for (const g of GRUPOS_HORNEAR) {
      this.c.gruposCapa.get(g)?.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
        const geo = m.geometry;
        if (this.ocultadas.has(geo)) return;
        this.ocultadas.add(geo);
        const pos = geo.getAttribute('position') as THREE.BufferAttribute, p = pos.array as Float32Array;
        const idx = geo.index?.array as Uint16Array | Uint32Array | undefined;
        const nt = idx ? idx.length / 3 : pos.count / 3;
        let cambio = false;
        for (let t = 0; t < nt; t++) {
          const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, d = idx ? idx[t * 3 + 2] : t * 3 + 2;
          const x = (p[a * 3] + p[b * 3] + p[d * 3]) / 3, z = (p[a * 3 + 2] + p[b * 3 + 2] + p[d * 3 + 2]) / 3;
          if (!enZona(x, z, cx, cz)) continue;
          if (idx) { idx[t * 3 + 1] = a; idx[t * 3 + 2] = a; }
          else for (const v of [b, d]) { p[v * 3] = p[a * 3]; p[v * 3 + 2] = p[a * 3 + 2]; }
          cambio = true; n++;
        }
        if (!cambio) return;
        if (idx) geo.index!.needsUpdate = true; else pos.needsUpdate = true;
      });
    }
    if (this.cifras) this.cifras.ocultados += n;
    if (n) this.c.sombraSucia = true;
  }

  /**
   * Lo que hay que reconectar en cada tesela que llega: material de la app (no el del glTF), nombres de los atributos
   * propios, sombras y orden, y el alzado de veredas (sus vértices se registran como una capa más del componente).
   */
  private reconectar(escena: THREE.Object3D): void {
    escena.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const ud = m.userData as { clave?: string; atributos?: Record<string, string>; sombra?: [boolean, boolean]; orden?: number };
      const mat = ud.clave ? this.materiales.get(ud.clave) : undefined;
      if (mat) m.material = mat;      // el del glTF se queda en el registro del cargador y se libera con la tesela
      const geo = m.geometry;
      for (const [gl, nombre] of Object.entries(ud.atributos ?? {})) {
        const a = geo.getAttribute(gl);
        if (a) { geo.setAttribute(nombre, a); geo.deleteAttribute(gl); }
      }
      if (ud.sombra) { m.castShadow = ud.sombra[0]; m.receiveShadow = ud.sombra[1]; }
      // la sombra de los edificios se enciende y se apaga con la distancia: el valor del volcado no sirve
      if (ud.clave?.startsWith('edificios/')) this.sombraDeEdificio.add(m);
      if (ud.orden) m.renderOrder = ud.orden;
      const pieza = geo.getAttribute('_pieza') as THREE.BufferAttribute | undefined;
      const peso = geo.getAttribute('_peso') as THREE.BufferAttribute | undefined;
      if (pieza && peso) {
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        this.c.registrarCapa(pos, pieza.array as Float32Array, peso.array as Float32Array);
        const capa = this.c.capas[this.c.capas.length - 1];
        // si hay veredas levantadas, la tesela llega a su altura (como las fachadas que llegan tarde)
        this.c.alzado.forEach((alto, id) => {
          if (!alto) return;
          for (const k of capa.porPieza[id] ?? []) pos.setY(k, capa.base[k] + alto * capa.peso[k]);
        });
        pos.needsUpdate = true;
        const lista = this.capasDeTesela.get(escena) ?? [];
        lista.push(capa);
        this.capasDeTesela.set(escena, lista);
        geo.deleteAttribute('_pieza');
        geo.deleteAttribute('_peso');
      }
      this.c.acolchar(geo);
    });
  }

  /** Al soltar una tesela (LRU o al salir): sus vértices dejan de estar en el alzado; lo demás lo libera el cargador. */
  private desconectar(escena: THREE.Object3D): void {
    escena.traverse(o => this.sombraDeEdificio.delete(o as THREE.Mesh));
    const lista = this.capasDeTesela.get(escena);
    if (!lista) return;
    this.c.capas = this.c.capas.filter(k => !lista.includes(k));
    this.capasDeTesela.delete(escena);
  }

  /**
   * Edificio público bajo el rayo en las teselas: índice en `equipamientos` (por la clave estable del rasgo, no por la
   * posición en el arreglo) y distancia, o null.
   */
  equipEnTeselas(rayo: THREE.Raycaster): { i: number; distancia: number; punto: THREE.Vector3 } | null {
    if (!this.tiles) return null;
    const hit = rayo.intersectObject(this.tiles.group, true).find(h => (h.object as THREE.Mesh).geometry?.getAttribute('_feature_id_0'));
    if (!hit || !hit.face) return null;
    const fid = (hit.object as THREE.Mesh).geometry.getAttribute('_feature_id_0').getX(hit.face.a);
    const r = this.rasgos[Math.round(fid)];
    if (!r) return null;
    const i = this.c.equipamientos.findIndex(e => claveEquip(e) === r.clave);
    return i < 0 ? null : { i, distancia: hit.distance, punto: hit.point };
  }

  /** Triángulos, llamadas y memoria de geometría de las teselas visibles (para comparar con la zona armada hoy). */
  medirCarga(): CifrasTeselas | null {
    if (!this.tiles || !this.cifras) return null;
    let tri = 0, llamadas = 0, bytes = 0;
    this.tiles.group.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const geo = m.geometry;
      tri += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
      llamadas++;
      for (const a of Object.values(geo.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength;
      if (geo.index) bytes += geo.index.array.byteLength;
    });
    const recursos = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    this.cifras.bytes = recursos.filter(r => r.name.includes('/teselas-poc/')).reduce((s, r) => s + (r.encodedBodySize || r.transferSize), 0);
    Object.assign(this.cifras, { triangulos: tri, llamadas, geometriaMB: +(bytes / 1048576).toFixed(2) });
    return this.cifras;
  }

  liberar(): void {
    this.tiles?.dispose();
    this.tiles = null;
    this.capasDeTesela.clear();
    this.sombraDeEdificio.clear();
    this.materiales.clear();
  }

  // ───────────────────────── ?tiles=volcar ─────────────────────────

  /**
   * Las mallas de la zona tal como las armó el navegador, crudas: un manifiesto y un binario (Float32 por atributo,
   * Uint32 para el índice). La Y sale sin alzado (la base del componente). Cada malla de cada tesela (2 × 2) va aparte.
   */
  volcar(): { manifiesto: object; binario: ArrayBuffer } {
    const { x: cx, z: cz } = this.centro();
    const trozos: ArrayBuffer[] = [];
    let largo = 0;
    const guardar = (a: Float32Array | Uint32Array) => {
      const desde = largo;
      trozos.push(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength) as ArrayBuffer);
      largo += a.byteLength;
      return desde;
    };
    const rasgos: RasgoTesela[] = [], rasgoDe = new Map<string, number>();
    const mallas: object[] = [];
    const capaDe = new Map(this.c.capas.map(k => [k.atributo, k]));
    for (const g of GRUPOS_HORNEAR) {
      this.c.gruposCapa.get(g)?.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
        const geo = m.geometry, pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const idx = geo.index;
        const nt = idx ? idx.count / 3 : pos.count / 3;
        const capa = capaDe.get(pos);
        const pieza = capa ? new Float32Array(pos.count).fill(-1) : null;
        if (capa) capa.porPieza.forEach((ks, id) => { for (const k of ks) pieza![k] = id; });
        // rasgo (edificio público) de cada vértice: los rangos `inicioEquip` de la malla sin índice
        let rasgoV: Float32Array | null = null;
        if (g === 'equipamientos' && this.c.inicioEquip.length) {
          rasgoV = new Float32Array(pos.count);
          let i = 0;
          for (let k = 0; k < pos.count; k++) {
            while (i + 1 < this.c.inicioEquip.length && this.c.inicioEquip[i + 1] <= k) i++;
            const e = this.c.equipamientos[i];
            const clave = e ? claveEquip(e) : '';
            let f = rasgoDe.get(clave);
            if (f === undefined) {
              f = rasgos.length;
              rasgoDe.set(clave, f);
              rasgos.push({ tipo: 'equip', clave, nombre: e?.datos.p.n ?? '', categoria: e?.datos.p.c ?? '', sitio: e?.sitio ?? null });
            }
            rasgoV[k] = f;
          }
        }
        // triángulos de cada tesela (0: x<cx z<cz, 1: x≥cx, 2: z≥cz, 3: ambos)
        const porCelda: number[][] = [[], [], [], []];
        for (let t = 0; t < nt; t++) {
          const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, d = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          const x = (pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3;
          if (!enZona(x, z, cx, cz)) continue;
          porCelda[(x >= cx ? 1 : 0) + (z >= cz ? 2 : 0)].push(a, b, d);
        }
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        porCelda.forEach((vs, celda) => {
          if (!vs.length) return;
          const nuevo = new Map<number, number>(), orden: number[] = [];
          const indice = new Uint32Array(vs.length);
          vs.forEach((v, j) => {
            let w = nuevo.get(v);
            if (w === undefined) { w = orden.length; nuevo.set(v, w); orden.push(v); }
            indice[j] = w;
          });
          const atributos: Record<string, object> = {};
          for (const [nombre, attr] of Object.entries(geo.attributes) as [string, THREE.BufferAttribute][]) {
            const n = attr.itemSize, datos = new Float32Array(orden.length * n);
            orden.forEach((v, j) => {
              for (let q = 0; q < n; q++) datos[j * n + q] = attr.getComponent(v, q);
              if (nombre === 'position' && capa) datos[j * n + 1] = capa.base[v];
            });
            atributos[nombre] = { n, normalizado: attr.normalized, desde: guardar(datos), cuenta: orden.length };
          }
          if (capa && pieza) {
            atributos['_pieza'] = { n: 1, desde: guardar(Float32Array.from(orden, v => pieza[v])), cuenta: orden.length };
            atributos['_peso'] = { n: 1, desde: guardar(Float32Array.from(orden, v => capa.peso[v])), cuenta: orden.length };
          }
          if (rasgoV) atributos['_feature_id_0'] = { n: 1, desde: guardar(Float32Array.from(orden, v => rasgoV![v])), cuenta: orden.length };
          const color = (mat as THREE.MeshStandardMaterial).color;
          mallas.push({
            grupo: g, nombre: m.name, clave: `${g}/${m.name}`, celda,
            material: {
              tipo: mat.type, color: color ? '#' + color.getHexString() : null, mapa: !!(mat as THREE.MeshStandardMaterial).map,
              colorVertices: !!(mat as THREE.MeshStandardMaterial).vertexColors, transparente: mat.transparent, opacidad: mat.opacity,
              doble: mat.side === THREE.DoubleSide,
            },
            sombra: [m.castShadow, m.receiveShadow], orden: m.renderOrder,
            atributos, indice: { desde: guardar(indice), cuenta: indice.length },
          });
        });
      });
    }
    const binario = new Uint8Array(largo);
    let o = 0;
    for (const t of trozos) { binario.set(new Uint8Array(t), o); o += t.byteLength; }
    const manifiesto = {
      zona: { centro: ZONA_CENTRO, radio: ZONA_RADIO, escena: { x: cx, z: cz } },
      grupos: GRUPOS_HORNEAR, rasgos, mallas,
      volcado: new Date().toISOString(),
    };
    return { manifiesto, binario: binario.buffer };
  }

  /** Manda el volcado a scripts/t50_recibir_volcado.py (solo en desarrollo, en esta máquina). */
  async enviarVolcado(url = 'http://127.0.0.1:4239'): Promise<{ mallas: number; bytes: number }> {
    const { manifiesto, binario } = this.volcar();
    await fetch(`${url}/volcado.json`, { method: 'POST', body: JSON.stringify(manifiesto) });
    await fetch(`${url}/volcado.bin`, { method: 'POST', body: binario });
    return { mallas: (manifiesto as { mallas: unknown[] }).mallas.length, bytes: binario.byteLength };
  }
}

/** Identidad estable de un edificio público: categoría y nombre del punto (no su posición en el arreglo). */
export function claveEquip(e: { datos: { p: { c: string; n: string } } }): string {
  return `${e.datos.p.c}|${e.datos.p.n}`;
}
