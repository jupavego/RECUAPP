// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import type { CapaRelieve } from './relieve';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Capa de la cámara que nunca se dibuja: ahí van los objetos que caen enteros fuera de las zonas aisladas. */
const CAPA_FUERA = 5;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoAislamiento = Pick<Mapa3dComponent,
  'aisladas' | 'alto' | 'ancho' | 'anilloFabrica' | 'anilloHover' | 'avion' | 'bordeClaves' | 'bordesHover' | 
  'capaRelieve' | 'disco' | 'elegida' | 'escena' | 'flota' | 'flotaSimple' | 'grupoBarrios' | 'haloElegido' | 
  'haloHover' | 'haloRed' | 'haloSistema' | 'idEn' | 'lat0' | 'lienzoIds' | 'lon0' | 'mLat' | 'mLon' | 'mallaPajaros' | 
  'mallasGente' | 'mapaIds' | 'nieblaInst' | 'nubes' | 'piezas' | 'relieve' | 'seleccion' | 'sombraSucia' | 'teselas'>;

/**
 * T19 · Veredas aisladas: la máscara que apaga lo que queda fuera de las veredas elegidas, en cada material.
 */
export class CapaAislamiento {
  constructor(private readonly c: EntornoAislamiento) {}

  private readonly uMascara = { uMasc: { value: null as THREE.Texture | null }, uMascCaja: { value: new THREE.Vector4() }, uMascOn: { value: 0 } };
  private readonly parcheados = new WeakSet<THREE.Material>();

  /** ¿Lo que está en (x, z) del modelo se ve? Siempre, salvo que esté en una zona oculta por el aislamiento. */
  visibleEnXZ(x: number, z: number): boolean {
    return !this.c.aisladas.size || this.c.aisladas.has(this.c.idEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat));
  }

  alternarAislada(id: number): void {
    if (this.c.aisladas.has(id)) {
      this.c.aisladas.delete(id);
      if (id === this.c.elegida) {
        const otra = this.c.aisladas.values().next().value;
        if (otra === undefined) { this.c.elegida = -1; this.c.seleccion.set(null); }
        else { this.c.elegida = otra; this.c.seleccion.set(this.c.piezas[otra].zona); }
      }
    } else {
      this.c.aisladas.add(id);
    }
    this.aplicarAislamiento();
    this.c.capaRelieve.pintarResalte();
  }

  aplicarAislamiento(): void {
    const activo = this.c.aisladas.size > 0;
    if (activo) this.prepararMascara();
    this.uMascara.uMascOn.value = activo ? 1 : 0;
    // la neblina de las cañadas no pasa por la máscara: sobre la bruma clara se vería como manchas grises
    if (this.c.nieblaInst) this.c.nieblaInst.malla.visible = !activo;
    this.descartarFuera(activo);
    this.c.bordeClaves = '';
    this.c.sombraSucia = true;
  }

  private readonly descartados = new Set<THREE.Object3D>();
  private readonly zonasDeObjeto = new WeakMap<THREE.Object3D, Set<number>>();

  /**
   * Lo que cae entero fuera de las zonas aisladas (teselas de árboles, edificios, cercas, fachadas…) se pasa a una capa
   * que la cámara no ve: ni se envía a la GPU, ni proyecta sombra, ni se puede tocar con el cursor. Lo que cruza una zona
   * aislada se queda y la máscara del sombreado lava su parte de afuera. El terreno sigue como velo, y lo que se mueve
   * por todo el mapa (tráfico, gente, avión, pájaros, nubes) no se toca porque su caja de hoy no vale mañana.
   */
  private descartarFuera(activo: boolean): void {
    for (const o of this.descartados) o.layers.set(0);
    this.descartados.clear();
    if (!activo) return;
    const fijos = new Set<THREE.Object3D>();
    const todo = (o: THREE.Object3D | null | undefined) => o?.traverse(c => { fijos.add(c); });
    for (const t of this.c.teselas) fijos.add(t.malla);
    for (const m of [...this.c.flota.flat(), ...this.c.flotaSimple]) if (m) fijos.add(m);
    for (const m of this.c.mallasGente) if (m) fijos.add(m);
    todo(this.c.mallaPajaros);
    todo(this.c.avion?.grupo);
    todo(this.c.grupoBarrios);
    // nubes y disco solar cruzan todo el mapa; la neblina ya se apaga aparte. El humo de las chimeneas sí se descarta
    for (const nube of this.c.nubes) for (const b of nube.bocanadas) fijos.add(b.sprite);
    if (this.c.nieblaInst) fijos.add(this.c.nieblaInst.malla);
    if (this.c.disco) fijos.add(this.c.disco);
    const caja = new THREE.Box3();
    this.c.escena.updateMatrixWorld();
    this.c.escena.traverse(o => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (!g || fijos.has(o) || o.userData['sinMascara'] || !o.layers.isEnabled(0)) return;
      let zonas = this.zonasDeObjeto.get(o);
      if (!zonas) {
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
          if (!im.count) return;
          im.computeBoundingBox();
          caja.copy(im.boundingBox!);
        } else {
          if (!g.boundingBox) g.computeBoundingBox();
          caja.copy(g.boundingBox!);
        }
        zonas = this.zonasEnCaja(caja.applyMatrix4(o.matrixWorld));
        this.zonasDeObjeto.set(o, zonas);
      }
      for (const z of zonas) if (this.c.aisladas.has(z)) return;
      o.layers.set(CAPA_FUERA);
      this.descartados.add(o);
    });
  }

  /** Zonas que toca una caja del modelo, leídas en el croquis de identificadores (a lo sumo unas 40 mil celdas). */
  private zonasEnCaja(caja: THREE.Box3): Set<number> {
    const [o, s, e, n] = this.c.relieve.bbox;
    const W = this.c.lienzoIds.width, H = this.c.lienzoIds.height;
    const px = (x: number) => (this.c.lon0 + x / this.c.mLon - o) / (e - o) * W;
    const py = (z: number) => (n - (this.c.lat0 - z / this.c.mLat)) / (n - s) * H;
    const x0 = Math.max(0, Math.floor(px(caja.min.x))), x1 = Math.min(W - 1, Math.ceil(px(caja.max.x)));
    const y0 = Math.max(0, Math.floor(py(caja.min.z))), y1 = Math.min(H - 1, Math.ceil(py(caja.max.z)));
    const zonas = new Set<number>();
    if (x1 < x0 || y1 < y0) return zonas;
    const paso = Math.max(1, Math.floor(Math.sqrt((x1 - x0 + 1) * (y1 - y0 + 1) / 40000)));
    for (let y = y0; y <= y1; y += paso) {
      for (let x = x0; x <= x1; x += paso) {
        const id = this.c.mapaIds[y * W + x] - 1;
        if (id >= 0) zonas.add(id);
      }
    }
    return zonas;
  }

  /** Textura de una banda con 255 donde hay una zona aislada (mismas filas que el croquis de identificadores) y parche de los materiales. */
  private prepararMascara(): void {
    const W = this.c.lienzoIds.width, H = this.c.lienzoIds.height;
    const tabla = new Uint8Array(257);
    for (const id of this.c.aisladas) tabla[id + 1] = 255;
    let tex = this.uMascara.uMasc.value as THREE.DataTexture | null;
    const datos = tex ? (tex.image.data as Uint8Array) : new Uint8Array(W * H);
    for (let q = 0; q < W * H; q++) datos[q] = tabla[this.c.mapaIds[q]];
    if (!tex) {
      tex = new THREE.DataTexture(datos, W, H, THREE.RedFormat, THREE.UnsignedByteType);
      tex.minFilter = tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.unpackAlignment = 1;
      this.uMascara.uMasc.value = tex;
    }
    tex.needsUpdate = true;
    this.uMascara.uMascCaja.value.set(-this.c.ancho / 2, -this.c.alto / 2, this.c.ancho, this.c.alto);
    // lo que marca (halos, anillos, muros de borde) se dibuja siempre
    for (const o of [this.c.anilloHover, this.c.anilloFabrica, this.c.haloHover, this.c.haloElegido, this.c.haloSistema, this.c.haloRed]) o?.traverse(c => { c.userData['sinMascara'] = true; });
    for (const g of this.c.bordesHover.values()) g.traverse(c => { c.userData['sinMascara'] = true; });
    this.c.escena.traverse(o => {
      if (o.userData['sinMascara'] || !(o instanceof THREE.Mesh || o instanceof THREE.Line)) return;
      const m = o.material as THREE.Material | THREE.Material[];
      for (const mat of Array.isArray(m) ? m : [m]) this.parchearMaterial(mat);
    });
  }

  /** Añade a un material (conservando su propio onBeforeCompile) el descarte por zona: por instancia en las mallas instanciadas, por fragmento en el resto. */
  private parchearMaterial(m: THREE.Material): void {
    if (this.parcheados.has(m)) return;
    this.parcheados.add(m);
    const tipo = m as unknown as { isShaderMaterial?: boolean; isSpriteMaterial?: boolean; isPointsMaterial?: boolean };
    if (tipo.isShaderMaterial || tipo.isSpriteMaterial || tipo.isPointsMaterial) return;
    const previo = m.onBeforeCompile, clavePrevia = m.customProgramCacheKey();
    const decl = `uniform sampler2D uMasc; uniform vec4 uMascCaja; uniform float uMascOn; varying vec3 vMascW;
      float mascaraEn(vec3 w) { return texture2D(uMasc, clamp((w.xz - uMascCaja.xy) / uMascCaja.zw, 0.0, 1.0)).r; }`;
    m.onBeforeCompile = (sh, r) => {
      previo.call(m, sh, r);
      // el material puede haber reescrito project_vertex (los árboles): entonces se ancla en la línea que fija gl_Position
      const ancla = sh.vertexShader.includes('#include <project_vertex>') ? '#include <project_vertex>' : 'gl_Position = projectionMatrix * mvPosition;';
      if (!sh.vertexShader.includes(ancla) || !sh.fragmentShader.includes('void main() {')) return;
      sh.uniforms['uMasc'] = this.uMascara.uMasc;
      sh.uniforms['uMascCaja'] = this.uMascara.uMascCaja;
      sh.uniforms['uMascOn'] = this.uMascara.uMascOn;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${decl}`)
        .replace(ancla, `${ancla}
          #ifdef USE_INSTANCING
            vMascW = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;   // la pieza entera según su centro
            // edificios, árboles y demás piezas repetidas de las zonas excluidas no se dibujan: es lo que más pesa en la GPU
            if (uMascOn > 0.5 && mascaraEn(vMascW) < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #else
            vMascW = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #endif`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${decl}`);
      // fuera de las zonas aisladas el terreno, las vías y los cauces se lavan hacia una bruma clara: queda un velo muy tenue del contexto
      const lavar = `if (uMascOn > 0.5 && mascaraEn(vMascW) < 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.93, 0.95, 0.97), 0.9);`;
      sh.fragmentShader = sh.fragmentShader.includes('#include <dithering_fragment>')
        ? sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${lavar}`)
        : sh.fragmentShader.replace('void main() {', 'void main() {\nif (uMascOn > 0.5 && mascaraEn(vMascW) < 0.5) discard;');
    };
    m.customProgramCacheKey = () => `${clavePrevia}|mascara3`;
    m.needsUpdate = true;
  }
}
