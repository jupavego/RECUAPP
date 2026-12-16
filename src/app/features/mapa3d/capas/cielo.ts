// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CumulosValle } from '../utils/cumulos-valle';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils/espacio-publico/espacio';
import { urlDatos } from '../../../core/datos/url-datos';
import { DIRECCIONES, EXAGERACION, SOL_DIRECCION } from './comun';
import type { Avion, Cauces, LuzAvion, Nube } from './tipos';
import type { CapaAmbiente } from './ambiente';
import type { CapaCamara } from './camara';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Nubes: cúmulos volumétricos que el viento arrastra (utils/cumulos-valle); cada uno proyecta su sombra sobre el terreno. */
const NUBES = 8;
/** Cada cúmulo vive con su propio nivel de viento (0 calma … 1 ventoso) y su sitio de partida (fracción del mapa). */
const CUMULOS: { nivel: number; x: number; z: number }[] = [
  { nivel: 0.15, x: -0.5, z: -0.35 },
  { nivel: 0.5, x: 0.15, z: 0.4 },
  { nivel: 0.95, x: 0.55, z: -0.15 },
  { nivel: 0.25, x: -0.15, z: 0.85 },
  { nivel: 0.35, x: 0.8, z: 0.6 },
  { nivel: 0.1, x: -0.85, z: 0.25 },
  { nivel: 0.6, x: 0.3, z: -0.8 },
  { nivel: 0.2, x: -0.35, z: -0.95 },
];
/** Fracción del mapa que cubren las nubes en reposo (con ráfaga se abren y aclaran). */
const COBERTURA_NUBES = 0.15;
/** Niebla de valle: cuántos hundimientos del relieve se llenan, y su opacidad máxima (muy sutil). */
const NIEBLA_PUNTOS = 18;
const NIEBLA_OPACIDAD = 0.204;
/** Deriva de la niebla con el viento (m/s del modelo): mucho más lenta que las nubes. */
const VELOCIDAD_NIEBLA = 12;
/** Viento: dirección en planta y velocidad (metros del modelo por segundo; lo bastante rápida para que se note que avanzan). */
const VIENTO = new THREE.Vector2(0.94, 0.34);
const VELOCIDAD_VIENTO = 120;
/** Las nubes salen y entran por fuera del mapa: margen, y distancia en que se funden al cruzar el borde. */
const MARGEN_NUBES = 7000;
const FUNDIDO_BORDE = 5000;
/** Altura de la base de las nubes sobre la cima del relieve: bajas, para que se vean flotar sobre las montañas. */
const ALTURA_NUBES = [700, 1500];
/** Bandada que cruza el Río Medellín de sur a norte: cuántos pájaros, velocidad (m/s del modelo), recorrido total y pausa entre pasadas. */
const PAJAROS = 11;
const VELOCIDAD_PAJAROS = 130;
const RECORRIDO_PAJAROS = 6800;
const PAUSA_PAJAROS = 14;
/**
 * Boeing 787-9 (62,5 m de largo, 59,8 m de envergadura: a escala real, el relieve es lo único que se exagera) que cruza el
 * mapa de El Yarumo a La Holanda: altitud en metros sobre el nivel del mar (se lleva al relieve con la misma exageración, así
 * conserva su holgura sobre las cumbres), velocidad (m/s), pausa entre pasadas y tramo (m) que sigue volando fuera del mapa.
 */
const ALTITUD_AVION = 2850;
/** Ruta en S: cuánto se aparta (m) a cada lado de la recta, y cuánto se exagera la inclinación de las alas en los giros (1 = la física real). */
const AMPLITUD_S_AVION = 2600;
const BANDEO_AVION = 1.6;
const VELOCIDAD_AVION = 110;
const PAUSA_AVION = 30;
const MARGEN_AVION = 3000;
/** Hasta esta distancia a la cámara (m) el avión mide lo real; más allá se agranda en proporción, hasta ESCALA_MAX_AVION veces. */
const DISTANCIA_REAL_AVION = 2500;
/** El avión se dibuja un 25 % más grande que el real (1 = tamaño real). */
const TAMANO_AVION = 1.25;
const ESCALA_MAX_AVION = 5;
/**
 * Estela: una bocanada cada ESTELA_ESPACIO metros por motor (hasta ESTELA_PUFFS en total), que dura ESTELA_VIDA segundos,
 * se ensancha unas 5 veces mientras se disipa y deriva con el viento (m/s). Opacidad máxima. La nube pequeña de la ruta
 * (radio en m) se la traga: dentro de ella la estela casi no se distingue.
 */
const ESTELA_PUFFS = 320;
const ESTELA_VIDA = 24;
const ESTELA_ESPACIO = 26;
const ESTELA_OPACIDAD = 0.3;
const ESTELA_DERIVA = 5;
const NUBE_AVION_RADIO = 480;
/** Salida de los motores (m desde el centro del avión): x, y, z de cada uno. */
const MOTORES_AVION: [number, number, number][] = [[0, 2.8, -9.8], [0, 2.8, 9.8]];
/** Luces del avión (m desde su centro, nariz hacia +x): navegación roja a la izquierda y verde a la derecha, destellos blancos en las puntas de ala y la cola, y baliza roja. */
const LUCES_AVION: { tipo: LuzAvion['tipo']; color: string; pos: [number, number, number]; tam: number }[] = [
  { tipo: 'nav', color: '#ff3a2a', pos: [-12, 8.2, -29.9], tam: 3 },
  { tipo: 'nav', color: '#2aff7a', pos: [-12, 8.2, 29.9], tam: 3 },
  { tipo: 'destello', color: '#f4f8ff', pos: [-12, 8.2, -29.9], tam: 5 },
  { tipo: 'destello', color: '#f4f8ff', pos: [-12, 8.2, 29.9], tam: 5 },
  { tipo: 'destello', color: '#f4f8ff', pos: [-30.8, 7, 0], tam: 5 },
  { tipo: 'baliza', color: '#ff3030', pos: [6, 8.5, 0], tam: 4 },
];
interface PuffEstela {
  /** sitio en la malla instanciada de la estela */
  i: number;
  /** giro en pantalla (rad) y textura de bocanada (0–3), fijos */
  giro: number; tex: number;
  /** segundos de vida; −1 = libre para reutilizarse */
  edad: number;
  x: number; y: number; z: number;
  base: number;
}

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoCielo = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'alto' | 'alturaEn' | 'alturaXZ' | 'ambiente' | 'ancho' | 'avion' | 'brilloLuz' | 'camara' | 
  'capaAmbiente' | 'capaCamara' | 'capaTeselas3d' | 'cielo' | 'cumulos' | 'desdeDeltas' | 'destroyRef' | 'disco' | 'enCapa' | 
  'estelaMalla' | 'geosPajaros' | 'lat0' | 'lon0' | 'mLat' | 'mLon' | 'mallaPajaros' | 'materialesPajaros' | 
  'nieblaInst' | 'nieblas' | 'nubeAvion' | 'nubes' | 'pajaros' | 'relieve' | 'renderer' | 'rtNubes' | 'rutaPajaros' | 
  'sombraTerreno' | 'texturasNubes' | 'tiempoPajaros' | 'uSinLuz'>;

/**
 * T19 · Cielo: nubes y sus sombras, niebla de valle, la bandada de pájaros, el avión con su estela y el viento que los mueve.
 */
export class CapaCielo {
  constructor(private readonly c: EntornoCielo) {}

  private pasoNubes!: { escena: THREE.Scene; camara: THREE.OrthographicCamera };
  private cuadroNubes = 0;
  private tiempoAvion = 0;
  /** T42 · con teselas, el modelo del avión se pide la primera vez que el avión entra en pantalla (antes: a los 5 s) */
  private pedirModeloAvion: (() => void) | null = null;
  private readonly ndcAvion = new THREE.Vector3();
  private estela: PuffEstela[] = [];
  private estelaPosTam?: THREE.InstancedBufferAttribute;
  private estelaOpGiroTex?: THREE.InstancedBufferAttribute;
  private estelaSiguiente = 0;
  private readonly estelaUltima = new THREE.Vector3();
  private alasPajaros: THREE.InstancedBufferAttribute | null = null;
  private readonly matrizPajaro = new THREE.Matrix4();
  private readonly posNiebla = new THREE.Vector3();
  private readonly dirNiebla = new THREE.Vector3();
  private readonly bandasNiebla: { x: number; y: number; z: number; ancho: number; op: number; tex: number }[] = [];
  private readonly vientoVista = new THREE.Vector3();
  private readonly posLuz = new THREE.Vector3();
  /** por nube: x, z de su sombra sobre el terreno, radio y opacidad (el shader del terreno los lee) */
  private readonly sombrasNubes = Array.from({ length: NUBES }, () => new THREE.Vector4(0, 0, 1, 0));

  /**
   * Nubes tipo cúmulo: cada una es un racimo de bocanadas (sprites con ruido fractal, iluminadas desde el sol en la
   * propia textura y teñidas según su altura y su lado). El viento cambia solo, con ráfagas y calmas: con ráfaga la
   * nube se estira a favor de su dirección, se aclara y se deshace; en calma se recoge y las vecinas se atraen.
   */
  construirNubes(): void {
    this.c.texturasNubes = [11, 23, 37, 51].map(s => this.texturaBocanada(s));
    const rnd = mulberry32(2024);
    const techo = (this.c.relieve.max - this.c.relieve.min) * EXAGERACION;
    const limX = this.c.ancho / 2 + MARGEN_NUBES, limZ = this.c.alto / 2 + MARGEN_NUBES;
    const sol = new THREE.Vector2(SOL_DIRECCION.x, SOL_DIRECCION.z).normalize();
    // el tamaño sale de la cobertura: el área visible de un cúmulo ronda 5,5 radios²
    const radioBase = Math.sqrt(COBERTURA_NUBES * this.c.ancho * this.c.alto / NUBES / 5.5);

    for (let i = 0; i < NUBES; i++) {
      const radio = radioBase * (0.78 + rnd() * 0.44);
      const nube: Nube = {
        x: CUMULOS[i].x * (this.c.ancho / 2 + 1500), z: CUMULOS[i].z * (this.c.alto / 2 + 1500),
        y: techo + ALTURA_NUBES[0] + rnd() * (ALTURA_NUBES[1] - ALTURA_NUBES[0]),
        radio, nivel: CUMULOS[i].nivel, dispersion: CUMULOS[i].nivel ** 2, bocanadas: [],
      };
      // ya no hay bocanadas: la nube se dibuja como volumen (utils/cumulos-valle) con la forma que da animarNubes
      this.c.nubes.push(nube);
    }

    // disco solar: un halo aditivo muy lejano que sigue a la cámara, solo se ve al mirar hacia el sol
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,252,240,1)');
    g.addColorStop(0.08, 'rgba(255,244,214,.95)');
    g.addColorStop(0.25, 'rgba(255,226,170,.28)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    const textura = new THREE.CanvasTexture(c);
    textura.colorSpace = THREE.SRGBColorSpace;
    this.c.texturasNubes.push(textura);
    this.c.disco = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textura, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
    }));
    this.c.disco.scale.setScalar(16000);
    this.c.disco.renderOrder = 11;
    this.c.enCapa('cielo/disco solar', this.c.disco);
    this.animarNubes(0);
  }

  /** Bocanada de nube: ruido fractal con borde que se desvanece, y un sombreado hacia la luz (arriba a la izquierda) horneado. */
  private texturaBocanada(semilla: number): THREE.CanvasTexture {
    const N = 192;
    const hash = (x: number, y: number) => {
      let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(semilla, 982451653);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const valor = (x: number, y: number) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
    };
    const fbm = (x: number, y: number) => {
      let a = 0.5, s = 0, f = 1;
      for (let o = 0; o < 5; o++) { s += a * valor(x * f, y * f); f *= 2.03; a *= 0.5; }
      return s;
    };
    const dens = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const px = (i / (N - 1)) * 2 - 1, py = (j / (N - 1)) * 2 - 1;
        const caida = 1 - Math.min(1, Math.max(0, (Math.hypot(px, py) - 0.3) / 0.7));
        const d = Math.min(1, Math.max(0, fbm(px * 2.4 + 7, py * 2.4 + 7) * 2.1 * caida * caida * (3 - 2 * caida) - 0.3));
        dens[j * N + i] = d * d * (3 - 2 * d);
      }
    }
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(N, N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const d = dens[j * N + i];
        const hacia = dens[Math.max(0, j - 6) * N + Math.max(0, i - 4)];     // lo que hay del lado de la luz
        const lum = Math.min(1.05, Math.max(0.74, 0.9 + (d - hacia) * 1.4));
        const k = (j * N + i) * 4;
        img.data[k] = Math.min(255, 255 * lum * (0.93 + 0.07 * lum));
        img.data[k + 1] = Math.min(255, 255 * lum * (0.96 + 0.04 * lum));
        img.data[k + 2] = Math.min(255, 255 * lum);
        img.data[k + 3] = 255 * d;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /**
   * Niebla de valle: busca los hundimientos del relieve (puntos más bajos que su entorno a ~1,5 km) y deja en cada uno
   * unas cuantas bandas muy tenues y planas, a ras de monte. Se espesan y se aclaran despacio, y se apagan al
   * acercarse la cámara para no tapar el detalle.
   */
  construirNiebla(): void {
    const mitX = this.c.ancho / 2 - 800, mitZ = this.c.alto / 2 - 800;
    const altoEn = (x: number, z: number) => this.c.alturaEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
    const candidatos: { x: number; z: number; h: number; hondo: number }[] = [];
    for (let x = -mitX; x <= mitX; x += 400) {
      for (let z = -mitZ; z <= mitZ; z += 400) {
        const h = altoEn(x, z);
        let entorno = 0;
        for (const [cx, cy] of DIRECCIONES) entorno += altoEn(x + cx * 1500, z + cy * 1500);
        candidatos.push({ x, z, h, hondo: entorno / DIRECCIONES.length - h });
      }
    }
    candidatos.sort((a, b) => b.hondo - a.hondo);
    const elegidos: typeof candidatos = [];
    for (const c of candidatos) {
      if (elegidos.length >= NIEBLA_PUNTOS || c.hondo < 40) break;
      if (elegidos.every(e => Math.hypot(e.x - c.x, e.z - c.z) > 2600)) elegidos.push(c);
    }
    // la niebla que caía sobre San Esteban, El Paraíso y Loma de los Ochoa se muda a La Holanda
    const centro = (nombre: string) => this.c.capaCamara.centroDe(nombre);
    const origen = ['San Esteban', 'El Paraíso', 'Loma de los Ochoa'].map(centro).filter((c): c is { x: number; z: number } => !!c);
    const destino = centro('La Holanda');
    if (destino) {
      let mudadas = 0;
      for (const c of elegidos) {
        if (!origen.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 2800)) continue;
        const ang = mudadas++ * 2.4;
        c.x = destino.x + Math.cos(ang) * 700 * Math.min(mudadas - 1, 1);
        c.z = destino.z + Math.sin(ang) * 700 * Math.min(mudadas - 1, 1);
        c.h = altoEn(c.x, c.z);
      }
    }
    const rnd = mulberry32(77);
    for (const c of elegidos) {
      for (let k = 0; k < 6; k++) {
        const tex = Math.floor(rnd() * 4);
        const x = c.x + (rnd() - 0.5) * 1400, z = c.z + (rnd() - 0.5) * 1400;
        const dy = 70 + rnd() * 110;
        this.c.nieblas.push({ tex, x, z, x0: x, z0: z, dy, y: altoEn(x, z) + dy, ancho: 2200 + rnd() * 1800, fase: rnd() * Math.PI * 2 });
      }
    }
    this.crearNieblaInstanciada();
    this.animarNiebla(0);
  }

  /**
   * Las bandas de niebla son instancias de un solo cuadrado que mira a la cámara, con el mismo dibujo que tenían como
   * sprites: color #f1f6fc por su textura de bocanada y su opacidad, niebla de la escena, tono y espacio de color. Cada
   * cuadro se ordenan de atrás hacia adelante, como el renderizador ordenaba los sprites.
   */
  private crearNieblaInstanciada(): void {
    const n = this.c.nieblas.length;
    if (!n) return;
    const pos = new Float32Array(n * 3), esc = new Float32Array(n * 2), op = new Float32Array(n), tex = new Float32Array(n);
    const geo = new THREE.InstancedBufferGeometry();
    geo.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
    geo.deleteAttribute('normal');
    geo.instanceCount = n;
    const atributos = [new THREE.InstancedBufferAttribute(pos, 3), new THREE.InstancedBufferAttribute(esc, 2),
      new THREE.InstancedBufferAttribute(op, 1), new THREE.InstancedBufferAttribute(tex, 1)].map(a => a.setUsage(THREE.DynamicDrawUsage));
    ['iPos', 'iEsc', 'iOp', 'iTex'].forEach((nombre, i) => geo.setAttribute(nombre, atributos[i]));
    // para ordenarse con los demás transparentes (renderOrder 9) cuenta como si estuviera en el centro de sus bandas
    const centro = new THREE.Vector3();
    for (const b of this.c.nieblas) centro.add(new THREE.Vector3(b.x0, b.y, b.z0));
    centro.divideScalar(n);
    geo.boundingSphere = new THREE.Sphere(centro, 1);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), diffuse: { value: new THREE.Color('#f1f6fc') }, uSinLuz: this.c.uSinLuz,
        ...Object.fromEntries([0, 1, 2, 3].map(i => [`t${i}`, { value: this.c.texturasNubes[i] }])),
      },
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        attribute vec3 iPos; attribute vec2 iEsc; attribute float iOp; attribute float iTex;
        varying vec2 vUv; varying float vOp; varying float vTex;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
          mvPosition.xy += position.xy * iEsc;
          gl_Position = projectionMatrix * mvPosition;
          vUv = uv; vOp = iOp; vTex = iTex;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 diffuse;
        uniform float uSinLuz;   // como el color de los sprites, que se atenuaba de noche (registrarSinLuz)
        uniform sampler2D t0, t1, t2, t3;
        #include <common>
        #include <fog_pars_fragment>
        varying vec2 vUv; varying float vOp; varying float vTex;
        void main() {
          // se leen las 4 y se elige una: leer dentro de una rama daría derivadas indefinidas (bordes mal filtrados)
          vec4 a = texture2D(t0, vUv), b = texture2D(t1, vUv), c = texture2D(t2, vUv), d = texture2D(t3, vUv);
          vec4 tx = a * step(vTex, 0.5) + b * step(0.5, vTex) * step(vTex, 1.5) + c * step(1.5, vTex) * step(vTex, 2.5) + d * step(2.5, vTex);
          vec4 diffuseColor = vec4(diffuse * uSinLuz, vOp) * tx;
          gl_FragColor = diffuseColor;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, fog: true,
    });
    const malla = new THREE.Mesh(geo, material);
    malla.frustumCulled = false;
    malla.renderOrder = 9;
    this.c.enCapa('cielo/niebla', malla);
    this.c.nieblaInst = { malla, pos, esc, op, tex, atributos, orden: this.c.nieblas.map((_, i) => i), prof: new Float32Array(n) };
  }

  /**
   * La niebla viaja despacio con el viento y se escurre hacia lo bajo del relieve (sigue el gradiente cuesta abajo).
   * Pegada al suelo, sube y baja con él; se espesa donde el terreno se hunde y se desvanece sobre lomas y cimas.
   * Al alejarse mucho de su origen se funde y vuelve a formarse allí, así que el ciclo no termina.
   */
  animarNiebla(dt: number): void {
    const t = performance.now() / 1000;
    const cam = this.c.camara?.position;
    const { rumbo } = this.vientoEn(t);
    const dx = Math.cos(rumbo), dz = Math.sin(rumbo);
    const mitX = this.c.ancho / 2, mitZ = this.c.alto / 2;
    const alto = (x: number, z: number) => this.c.alturaEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
    const R = 700;
    const ni = this.c.nieblaInst;
    if (!ni) return;
    const { pos, esc, op, tex, orden, prof } = ni;
    const p = this.posNiebla, mira = cam ? this.c.camara.getWorldDirection(this.dirNiebla) : null;
    const bandas: { x: number; y: number; z: number; ancho: number; op: number; tex: number }[] = this.bandasNiebla;
    this.c.nieblas.forEach((n, i) => {
      const h = alto(n.x, n.z);
      const hE = alto(n.x + R, n.z), hO = alto(n.x - R, n.z), hS = alto(n.x, n.z + R), hN = alto(n.x, n.z - R);
      // hacia abajo del relieve (pendiente limitada) más una brisa lenta; en llano solo manda el viento
      const gx = Math.max(-0.6, Math.min(0.6, (hE - hO) / (2 * R))), gz = Math.max(-0.6, Math.min(0.6, (hS - hN) / (2 * R)));
      n.x += (dx * VELOCIDAD_NIEBLA - gx * 70) * dt;
      n.z += (dz * VELOCIDAD_NIEBLA - gz * 70) * dt;
      const lejos = Math.sqrt((n.x - n.x0) ** 2 + (n.z - n.z0) ** 2);
      const salio = Math.abs(n.x) > mitX || Math.abs(n.z) > mitZ;
      if (lejos > 3400 || salio) { n.x = n.x0; n.z = n.z0; }
      p.set(n.x + Math.sin(t * 0.02 + n.fase) * 160, n.y += (h + n.dy - n.y) * Math.min(1, dt * 2) || 0, n.z + Math.cos(t * 0.017 + n.fase * 1.3) * 120);
      // más densa donde el terreno se hunde respecto de su entorno; casi nada sobre lomas
      const hondo = (hE + hO + hS + hN) / 4 - h;
      const valle = Math.min(1, Math.max(0, (hondo + 5) / 45));
      const ciclo = 1 - Math.min(1, Math.max(0, (lejos - 2300) / 1100));      // se funde antes de reiniciarse
      const nace = Math.min(1, lejos / 500);                                    // y se forma poco a poco
      const respira = 0.72 + 0.28 * Math.sin(t * 0.035 + n.fase * 2);
      const cerca = cam ? Math.min(1, Math.max(0, (cam.distanceTo(p) - 1800) / 3500)) : 1;
      const b = bandas[i] ??= { x: 0, y: 0, z: 0, ancho: 0, op: 0, tex: 0 };
      b.x = p.x; b.y = p.y; b.z = p.z; b.ancho = n.ancho; b.tex = n.tex;
      b.op = NIEBLA_OPACIDAD * respira * cerca * (0.25 + 0.75 * valle) * ciclo * Math.max(nace, 0.35);
      // profundidad a lo largo de la mirada: se dibujan de la más lejana a la más cercana, como los sprites
      prof[i] = cam && mira ? (p.x - cam.x) * mira.x + (p.y - cam.y) * mira.y + (p.z - cam.z) * mira.z : 0;
    });
    orden.sort((a, b) => prof[b] - prof[a]);
    orden.forEach((k, j) => {
      const b = bandas[k];
      pos[j * 3] = b.x; pos[j * 3 + 1] = b.y; pos[j * 3 + 2] = b.z;
      esc[j * 2] = b.ancho; esc[j * 2 + 1] = b.ancho * 0.34;
      op[j] = b.op;
      tex[j] = b.tex;
    });
    for (const a of ni.atributos) a.needsUpdate = true;
  }

  /**
   * Bandada de pájaros pequeños en V suelta que cruza el Río Medellín de sur a norte, a la altura de Girardota: se toma
   * el vértice del río más cercano al casco urbano y se vuela en línea recta hacia el norte, siguiendo el relieve.
   * Cada pájaro son dos alas triangulares que aletean con su propio ritmo; entran y salen achicándose, y tras una
   * pausa vuelve a pasar la bandada.
   */
  construirPajaros(cauces: Cauces): void {
    const nombre = cauces.n.findIndex(n => /medell/i.test(n));
    const rios = nombre >= 0 ? cauces.c.filter(c => c[1] === nombre) : [...cauces.c].sort((a, b) => b[0] - a[0]).slice(0, 3);
    if (!rios.length) return;
    const centro = this.c.capaCamara.centroDe('Girardota') ?? { x: 0, z: 0 };
    let punto: { x: number; z: number } | null = null, dmin = Infinity;
    for (const c of rios) {
      for (const q of this.c.desdeDeltas(c, cauces.k, 2)) {
        const x = this.c.aX(q[0]), z = this.c.aZ(q[1]), d = Math.hypot(x - centro.x, z - centro.z);
        if (d < dmin) { dmin = d; punto = { x, z }; }
      }
    }
    if (!punto) return;
    this.c.rutaPajaros = punto;

    // Contorno de un ala en (x hacia afuera, z hacia atrás; el borde de ataque mira al norte, -z). El tramo interior (brazo)
    // llega hasta el codo; el exterior (mano) lleva las plumas primarias en el borde de fuga, escalonadas.
    const plano = (pts: [number, number][], lado: number) =>
      new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(lado * x, -z)))).rotateX(-Math.PI / 2);
    const brazo: [number, number][] = [[0, -9], [6, -10.5], [13, -10], [20, -7.5], [20, -1], [14, 2.5], [7, 4.5], [0, 5]];
    const mano: [number, number][] = [[0, -7.5], [8, -9.5], [17, -9], [26, -6], [34, -1.5], [37, 1.5], [31, 1], [29, 4.5], [23, 2.5], [21, 6], [15, 3.5], [12, 6.5], [6, 4], [0, 0.5]];
    const forma = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => g.translate(x, y, z);
    const cuerpo = forma(new THREE.SphereGeometry(1, 10, 8).scale(3.6, 3.2, 12));
    const cabeza = forma(new THREE.SphereGeometry(2.7, 9, 7), 0, 1.2, -12.5);
    const pico = forma(new THREE.ConeGeometry(1.1, 6.5, 6).rotateX(-Math.PI / 2), 0, 0.7, -18.6);
    const cola = forma(new THREE.ShapeGeometry(new THREE.Shape([[-2.5, 8], [-6.5, 21], [-3.5, 24], [0, 22], [3.5, 24], [6.5, 21], [2.5, 8]].map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2));
    // color y brillo propio de cada pieza (los de los tres materiales de antes: blanco, plumas y pico amarillo)
    const blanco = ['#f6f8fa', '#7a8490'], plumas = ['#e7ecf1', '#6b7480'], amarillo = ['#f2a73b', '#6b4a14'];
    // `parte`: 0 = fija al cuerpo; ±1 = brazo y ±2 = mano del ala izquierda (−) o derecha (+)
    const piezas: [THREE.BufferGeometry, string[], number][] = [
      [cuerpo, blanco, 0], [cabeza, blanco, 0], [pico, amarillo, 0], [cola, plumas, 0],
      ...[-1, 1].flatMap(lado => [[plano(brazo, lado), blanco, lado], [plano(mano, lado), plumas, 2 * lado]] as [THREE.BufferGeometry, string[], number][]),
    ];
    for (const [g, [color, brillo], parte] of piezas) {
      const n = g.getAttribute('position').count, c = new THREE.Color(color), e = new THREE.Color(brillo);
      const col = new Float32Array(n * 3), emi = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c.toArray(col, i * 3); e.toArray(emi, i * 3); }
      g.deleteAttribute('uv');
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('brillo', new THREE.BufferAttribute(emi, 3));
      g.setAttribute('parte', new THREE.BufferAttribute(new Float32Array(n).fill(parte), 1));
    }
    const geo = mergeGeometries(piezas.map(p => p[0]))!;
    piezas.forEach(p => p[0].dispose());
    this.c.geosPajaros.push(geo);
    const alas = new THREE.InstancedBufferAttribute(new Float32Array(PAJAROS * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iAla', alas);
    // Lambert con el color y el brillo por vértice. El ala gira en el hombro (a un lado del cuerpo) y su tramo exterior
    // en el codo (al final del brazo), con los dos ángulos de cada pájaro, como hacían los grupos anidados de antes.
    const material = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', vertexColors: true, side: THREE.DoubleSide });
    material.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float parte; attribute vec2 iAla; attribute vec3 brillo; varying vec3 vBrillo;
          vec3 girarZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
          vec3 alaPajaro(vec3 p, float pivote) {
            float lado = sign(parte), k = abs(parte);
            if (k < 0.5) return p;
            if (k > 1.5) p = vec3(lado * 20.0, 0.0, 0.0) * pivote + girarZ(p, -lado * iAla.y);
            return vec3(lado * 2.5, 0.8, 0.0) * pivote + girarZ(p, -lado * iAla.x);
          }`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = alaPajaro(objectNormal, 0.0);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = alaPajaro(transformed, 1.0); vBrillo = brillo;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBrillo;')
        .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vBrillo;');
    };
    material.customProgramCacheKey = () => 'pajaros-instanciados';
    // su brillo propio (que los deja blancos aun en sombra) se apaga de noche
    this.c.capaAmbiente.registrarSinLuz(material);
    this.c.materialesPajaros.push(material);
    const malla = new THREE.InstancedMesh(geo, material, PAJAROS);
    malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.c.enCapa('pájaros/pájaro', malla);
    this.c.mallaPajaros = malla;
    this.alasPajaros = alas;
    const rnd = mulberry32(5150);
    for (let i = 0; i < PAJAROS; i++) {
      const fila = Math.ceil(i / 2), lado = i % 2 ? 1 : -1;
      this.c.pajaros.push({
        ox: i ? lado * fila * 55 + (rnd() - 0.5) * 40 : 0, oz: i ? fila * 70 + (rnd() - 0.5) * 50 : 0, oy: (rnd() - 0.5) * 50,
        y: this.c.alturaXZ(punto.x, punto.z) + 330, fase: rnd() * Math.PI * 2, ritmo: 7 + rnd() * 3,
      });
    }
    this.c.tiempoPajaros = RECORRIDO_PAJAROS / VELOCIDAD_PAJAROS * 0.3;     // al abrir, la bandada ya va por el mapa
    this.animarPajaros(0);
  }

  animarPajaros(dt: number): void {
    const ruta = this.c.rutaPajaros, malla = this.c.mallaPajaros, alas = this.alasPajaros;
    if (!ruta || !malla || !alas || !this.c.pajaros.length) return;
    const t = performance.now() / 1000;
    this.c.tiempoPajaros += dt;
    const duracion = RECORRIDO_PAJAROS / VELOCIDAD_PAJAROS;
    const fase = this.c.tiempoPajaros % (duracion + PAUSA_PAJAROS);
    const volando = fase < duracion;
    const avance = fase / duracion;
    const suave = (v: number) => { const u = Math.min(1, Math.max(0, v / 0.06)); return u * u * (3 - 2 * u); };
    const escala = suave(avance) * suave(1 - avance);
    const zGuia = ruta.z + RECORRIDO_PAJAROS / 2 - avance * RECORRIDO_PAJAROS;     // de sur (+z) a norte (-z)
    malla.visible = volando && escala > 0.01;
    if (!malla.visible) return;
    const m = this.matrizPajaro;
    this.c.pajaros.forEach((p, i) => {
      const x = ruta.x + p.ox + Math.sin(t * 0.6 + p.fase) * 14, z = zGuia + p.oz;
      p.y += (this.c.alturaXZ(x, z) + 330 + p.oy + Math.sin(t * 1.1 + p.fase) * 8 - p.y) * Math.min(1, dt * 1.5);
      malla.setMatrixAt(i, m.makeScale(escala, escala, escala).setPosition(x, p.y, z));
      // el brazo sube y baja y la mano le sigue con un poco de retraso y más recorrido: el ala se curva en el codo
      alas.setXY(i, Math.sin(t * p.ritmo + p.fase) * 0.55, Math.sin(t * p.ritmo + p.fase - 0.9) * 0.55);
    });
    malla.instanceMatrix.needsUpdate = true;
    alas.needsUpdate = true;
    // la esfera para el descarte por cámara sigue a la bandada; el margen cubre las alas giradas en el shader
    malla.computeBoundingSphere();
    malla.boundingSphere!.radius += 20 * escala;
  }

  /**
   * Boeing 787 (public/data/mapa3d/boeing-787.glb, scripts/optimizar_avion.mjs) en línea recta de El Yarumo a La Holanda,
   * prolongada hasta salir del mapa por ambos lados. Sus luces son sprites que se agrandan con la distancia a la cámara
   * para seguir leyéndose desde lejos (de otro modo, a 9 km, una luz de 30 cm mide menos que un píxel).
   */
  construirAvion(): void {
    const desde = this.c.capaCamara.centroDe('El Yarumo'), hasta = this.c.capaCamara.centroDe('La Holanda');
    if (!desde || !hasta) return;
    const largo = Math.hypot(hasta.x - desde.x, hasta.z - desde.z);
    if (largo < 1) return;
    const dx = (hasta.x - desde.x) / largo, dz = (hasta.z - desde.z) / largo;
    // tramo de la recta que cae dentro del mapa (se entra y se sale por el borde del recuadro), más el margen de cada lado
    let t0 = -Infinity, t1 = Infinity;
    for (const [o, d, mitad] of [[desde.x, dx, this.c.ancho / 2], [desde.z, dz, this.c.alto / 2]]) {
      if (Math.abs(d) < 1e-9) continue;
      const a = (-mitad - o) / d, b = (mitad - o) / d;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    t0 -= MARGEN_AVION;
    t1 += MARGEN_AVION;

    const grupo = new THREE.Group();
    grupo.visible = false;
    grupo.rotation.order = 'YXZ';                              // primero el rumbo (y), luego la inclinación de las alas (x)
    const y = (ALTITUD_AVION - this.c.relieve.min) * EXAGERACION;
    this.c.brilloLuz = this.texturaBrillo();
    const luces = LUCES_AVION.map(l => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.c.brilloLuz, color: l.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
      }));
      sprite.position.set(...l.pos);
      sprite.renderOrder = 10;
      grupo.add(sprite);
      return { sprite, tipo: l.tipo, tam: l.tam };
    });
    this.c.enCapa('avión/avión', grupo);
    this.c.avion = { grupo, luces, x0: desde.x, z0: desde.z, dx, dz, t0, t1, y, amp: AMPLITUD_S_AVION, k: 2 * Math.PI / (t1 - t0) };
    // al abrir, el avión llega al centro del mapa en 20 s (t del punto de la recta más cercano al centro)
    const tCentro = -(desde.x * dx + desde.z * dz);
    this.tiempoAvion = (tCentro - t0) / VELOCIDAD_AVION - 20;

    // el avión tarda ~20 s en llegar: su modelo (3,6 MB) se pide cuando ya terminó de bajar el resto de la escena
    // Al salir del mapa (o de la página) antes de que llegue, la descarga se cancela sin ruido en consola (antes salía
    // «Failed to fetch»); si falla de verdad, el mapa sigue sin el modelo: quedan las luces de navegación y la estela.
    const gestor = new THREE.LoadingManager();
    let cerrado = false;
    const alSalir = () => { cerrado = true; };
    window.addEventListener('pagehide', alSalir);
    const cargar = () => new GLTFLoader(gestor).load(
      urlDatos('data/mapa3d/boeing-787.glb'),
      gltf => { if (!cerrado) grupo.add(gltf.scene); },
      undefined,
      err => { if (!cerrado) console.warn('[mapa3d] no se pudo cargar el modelo del avión:', err); },
    );
    // T42: con teselas, cuando el avión entra en pantalla (animarAvion); con ?tiles=0, a los 5 s como antes
    const pedir = this.c.capaTeselas3d.activa ? null : setTimeout(cargar, 5000);
    if (this.c.capaTeselas3d.activa) this.pedirModeloAvion = () => { this.pedirModeloAvion = null; if (!cerrado) cargar(); };
    this.c.destroyRef.onDestroy(() => {
      cerrado = true; if (pedir) clearTimeout(pedir); this.pedirModeloAvion = null; gestor.abort(); window.removeEventListener('pagehide', alSalir);
    });
    this.construirEstela(tCentro + 1800);
  }

  /** Reserva las bocanadas de la estela y levanta la nube pequeña que esta recorre en la ruta, en el punto tNube de la recta. */
  private construirEstela(tNube: number): void {
    const a = this.c.avion;
    if (!a || !this.c.texturasNubes.length) return;
    const rnd = mulberry32(8087);
    // Partículas instanciadas, como en un juego: cada bocanada es un cuadrado que mira a la cámara (igual que un sprite),
    // con su posición, tamaño, opacidad, giro y textura en atributos. Antes eran 320 sprites: hasta 300 llamadas de dibujo.
    const plano = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plano.index;
    geo.setAttribute('position', plano.getAttribute('position'));
    geo.setAttribute('uv', plano.getAttribute('uv'));
    geo.instanceCount = ESTELA_PUFFS;
    this.estelaPosTam = new THREE.InstancedBufferAttribute(new Float32Array(ESTELA_PUFFS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.estelaOpGiroTex = new THREE.InstancedBufferAttribute(new Float32Array(ESTELA_PUFFS * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPosTam', this.estelaPosTam);
    geo.setAttribute('aOpGiroTex', this.estelaOpGiroTex);
    const tx = (i: number) => this.c.texturasNubes[i % this.c.texturasNubes.length];
    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t0: { value: tx(0) }, t1: { value: tx(1) }, t2: { value: tx(2) }, t3: { value: tx(3) }, uSinLuz: this.c.uSinLuz },
      vertexShader: `
        attribute vec4 aPosTam;
        attribute vec3 aOpGiroTex;
        varying vec2 vUv;
        varying float vOp, vTex;
        #include <fog_pars_vertex>
        void main() {
          vOp = aOpGiroTex.x; vTex = aOpGiroTex.z; vUv = uv;
          if (vOp < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // libre: fuera de pantalla, sin costo
          float c = cos(aOpGiroTex.y), s = sin(aOpGiroTex.y);
          vec4 mvPosition = viewMatrix * vec4(aPosTam.xyz, 1.0);
          mvPosition.xy += vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aPosTam.w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D t0, t1, t2, t3;
        uniform float uSinLuz;   // la estela se apaga con la luz del momento del día
        varying vec2 vUv;
        varying float vOp, vTex;
        #include <fog_pars_fragment>
        void main() {
          vec4 m = vTex < 0.5 ? texture2D(t0, vUv) : vTex < 1.5 ? texture2D(t1, vUv) : vTex < 2.5 ? texture2D(t2, vUv) : texture2D(t3, vUv);
          gl_FragColor = vec4(m.rgb * pow(uSinLuz, 1.6), m.a * vOp);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, fog: true,
    });
    this.c.estelaMalla = new THREE.Mesh(geo, material);
    this.c.estelaMalla.frustumCulled = false;
    this.c.estelaMalla.renderOrder = 8;
    this.c.estelaMalla.userData['sinMascara'] = true;
    this.c.enCapa('avión/estela', this.c.estelaMalla);
    for (let i = 0; i < ESTELA_PUFFS; i++) {
      const p: PuffEstela = { i, giro: rnd() * Math.PI * 2, tex: i % 4, edad: -1, x: 0, y: 0, z: 0, base: 8 + rnd() * 4 };
      this.estelaOpGiroTex.setXYZ(i, 0, p.giro, p.tex);
      this.estela.push(p);
    }

    // la nube: un racimo de bocanadas centrado sobre la S, a la altura del avión
    const lado = a.amp * Math.sin(a.k * (tNube - a.t0));
    const cx = a.x0 + a.dx * tNube - a.dz * lado, cz = a.z0 + a.dz * tNube + a.dx * lado;
    const sprites: THREE.Sprite[] = [];
    for (let i = 0; i < 9; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.c.texturasNubes[i % this.c.texturasNubes.length], color: '#f4f8fc', transparent: true, depthWrite: false,
        opacity: 0.8 + rnd() * 0.15, rotation: rnd() * Math.PI * 2,
      }));
      const ang = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * NUBE_AVION_RADIO * 0.55;
      sprite.position.set(cx + Math.cos(ang) * r, a.y + (rnd() - 0.5) * NUBE_AVION_RADIO * 0.5, cz + Math.sin(ang) * r);
      const t = NUBE_AVION_RADIO * (0.9 + rnd() * 0.7);
      sprite.scale.set(t, t * 0.75, 1);
      sprite.renderOrder = 9;
      this.c.capaAmbiente.registrarSinLuz(sprite.material);
      this.c.enCapa('avión/nube que cruza', sprite);
      sprites.push(sprite);
    }
    this.c.nubeAvion = { x: cx, y: a.y, z: cz, sprites };
  }

  /** Suelta una bocanada por motor cada ESTELA_ESPACIO metros recorridos. */
  private emitirEstela(a: Avion): void {
    const pos = a.grupo.position;
    const recorrido = this.estelaUltima.distanceTo(pos);
    if (recorrido < ESTELA_ESPACIO) return;
    const salto = recorrido > 800;                              // el avión reapareció al inicio de la ruta: no hay tramo que rellenar
    this.estelaUltima.copy(pos);
    if (salto) return;
    for (const m of MOTORES_AVION) {
      const p = this.estela[this.estelaSiguiente];
      this.estelaSiguiente = (this.estelaSiguiente + 1) % this.estela.length;
      this.posLuz.set(...m);
      a.grupo.localToWorld(this.posLuz);
      p.edad = 0;
      p.x = this.posLuz.x; p.y = this.posLuz.y; p.z = this.posLuz.z;
    }
  }

  /** Las bocanadas de la estela envejecen: se ensanchan, se aclaran y derivan con el viento; la nube de la ruta las difumina. */
  animarEstela(dt: number): void {
    if (!this.estela.length) return;
    const cam = this.c.camara.position, nube = this.c.nubeAvion;
    const { rumbo } = this.vientoEn(performance.now() / 1000);
    const vx = Math.cos(rumbo) * ESTELA_DERIVA * dt, vz = Math.sin(rumbo) * ESTELA_DERIVA * dt;
    let cambio = false;
    for (const p of this.estela) {
      if (p.edad < 0) continue;
      cambio = true;
      p.edad += dt;
      const u = p.edad / ESTELA_VIDA;
      if (u >= 1) { p.edad = -1; this.estelaOpGiroTex!.setX(p.i, 0); cambio = true; continue; }
      p.x += vx;
      p.z += vz;
      // de lejos se agranda como el avión, para que la estela siga leyéndose
      const ex = p.x - cam.x, ey = p.y - cam.y, ez = p.z - cam.z, d = Math.sqrt(ex * ex + ey * ey + ez * ez);   // sin Math.hypot: por cuadro
      const f = TAMANO_AVION * Math.min(ESCALA_MAX_AVION, Math.max(1, d / DISTANCIA_REAL_AVION));
      const tam = p.base * (1 + 4 * u) * f;
      let op = ESTELA_OPACIDAD * (1 - u) * Math.min(1, p.edad / 1.2);
      if (nube) {
        const k = Math.min(1, Math.max(0, (NUBE_AVION_RADIO * 1.1 - Math.sqrt((p.x - nube.x) ** 2 + (p.z - nube.z) ** 2)) / (NUBE_AVION_RADIO * 0.7)));
        op *= 1 - 0.92 * k * k * (3 - 2 * k);
      }
      this.estelaPosTam!.setXYZW(p.i, p.x, p.y, p.z, tam);
      this.estelaOpGiroTex!.setX(p.i, op);
    }
    if (cambio) { this.estelaPosTam!.needsUpdate = true; this.estelaOpGiroTex!.needsUpdate = true; }
  }

  /** Brillo suave y redondo, blanco: el sprite lo tiñe del color de cada luz. */
  private texturaBrillo(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.12, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  animarAvion(dt: number): void {
    const a = this.c.avion;
    if (!a) return;
    this.tiempoAvion += dt;
    const duracion = (a.t1 - a.t0) / VELOCIDAD_AVION;
    const fase = this.tiempoAvion % (duracion + PAUSA_AVION);
    a.grupo.visible = fase < duracion;
    if (!a.grupo.visible) return;
    const t = a.t0 + fase * VELOCIDAD_AVION;
    // posición y rumbo sobre la S (la normal a la recta es (−dz, dx)); el rumbo sigue la tangente
    const lateral = (u: number) => a.amp * Math.sin(a.k * (u - a.t0));
    const rumbo = (u: number) => {
      const w = a.amp * a.k * Math.cos(a.k * (u - a.t0));
      return Math.atan2(-(a.dz + a.dx * w), a.dx - a.dz * w);
    };
    const off = lateral(t);
    a.grupo.position.set(a.x0 + a.dx * t - a.dz * off, a.y, a.z0 + a.dz * t + a.dx * off);
    // en un viraje coordinado el avión se inclina atan(v·ω/g): a la izquierda (rumbo creciente) baja el ala izquierda (−z)
    const paso = 40;
    let giro = rumbo(t + paso) - rumbo(t - paso);
    giro -= Math.round(giro / (2 * Math.PI)) * 2 * Math.PI;
    const omega = giro / (2 * paso) * VELOCIDAD_AVION;
    a.grupo.rotation.y = rumbo(t);
    a.grupo.rotation.x = -Math.atan(VELOCIDAD_AVION * omega / 9.81) * BANDEO_AVION;
    const p = this.c.camara.position;
    // a escala real solo se ve de cerca: de lejos (a 9 km mide 2 px) crece con la distancia, hasta ESCALA_MAX_AVION
    const escala = TAMANO_AVION * Math.min(ESCALA_MAX_AVION, Math.max(1, a.grupo.position.distanceTo(p) / DISTANCIA_REAL_AVION));
    a.grupo.scale.setScalar(escala);
    a.grupo.updateMatrixWorld();
    if (this.pedirModeloAvion) {
      const v = this.ndcAvion.copy(a.grupo.position).project(this.c.camara);
      if (v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1) this.pedirModeloAvion();
    }
    this.emitirEstela(a);

    // luces discretas: navegación fija, destello blanco doble cada 1,4 s y baliza roja cada 1,2 s (como en un avión real)
    const s = performance.now() / 1000;
    for (const l of a.luces) {
      const d = l.sprite.getWorldPosition(this.posLuz).distanceTo(p);
      // el destello sube y baja en una fracción de segundo, no se enciende de golpe
      const pulso = (inicio: number, ancho: number, ciclo: number) => {
        const u = ((s % ciclo) - inicio) / ancho;
        return u > 0 && u < 1 ? Math.sin(u * Math.PI) : 0;
      };
      const encendida = l.tipo === 'nav' ? 0.55
        : l.tipo === 'destello' ? Math.max(pulso(0, 0.12, 1.4), pulso(0.2, 0.12, 1.4))
        : 0.9 * pulso(0, 0.35, 1.2);
      l.sprite.material.opacity = encendida;
      l.sprite.visible = encendida > 0.01;
      // tamaño mínimo en pantalla: de lejos la luz sigue leyéndose como un punto que parpadea
      const m = Math.max(l.tam, d * 0.008 * l.tam / 5);
      l.sprite.scale.set(m / escala, m / escala, 1);
    }
  }

  /** Viento del instante t: rumbo en planta (rad) y fuerza 0–1, que cambian despacio, con ráfagas y calmas. */
  vientoEn(t: number): { rumbo: number; fuerza: number } {
    const rumbo = Math.atan2(VIENTO.y, VIENTO.x) + 0.45 * Math.sin(t * 0.021) + 0.2 * Math.sin(t * 0.047 + 1);
    const fuerza = Math.min(1, Math.max(0.05, 0.45 + 0.4 * Math.sin(t * 0.03) * Math.sin(t * 0.0113 + 1.3) + 0.15 * Math.sin(t * 0.09)));
    return { rumbo, fuerza };
  }

  /**
   * Mueve las nubes con el viento y las deja reaccionar a él: con fuerza se alinean y estiran en su dirección, se
   * difuminan y aclaran (cada nube según la ráfaga que la alcanza); en calma se recogen y se atraen entre sí.
   */
  animarNubes(dt: number): void {
    if (!this.c.cumulos && this.c.sombraTerreno && this.c.renderer && this.c.cielo) {
      this.c.sombraTerreno.updateMatrixWorld();
      this.c.cumulos = new CumulosValle(this.c.renderer, SOL_DIRECCION, this.c.sombraTerreno, NUBES);
      this.c.cumulos.ponerAmbiente(this.c.ambiente);
      this.c.cielo.usarRelieve(this.c.sombraTerreno);
      this.c.cumulos.redimensionar(this.c.renderer.domElement.width, this.c.renderer.domElement.height);
      this.c.cielo.alListo = r => this.c.cumulos?.ponerRuido(r);
      if (this.c.cielo.ruido) this.c.cumulos.ponerRuido(this.c.cielo.ruido);
    }
    const t = performance.now() / 1000;
    const { rumbo, fuerza } = this.vientoEn(t);
    const dx = Math.cos(rumbo), dz = Math.sin(rumbo);
    const limX = this.c.ancho / 2 + MARGEN_NUBES, limZ = this.c.alto / 2 + MARGEN_NUBES;
    const cam = this.c.camara?.position;
    const techoNubes = ALTURA_NUBES[1] - ALTURA_NUBES[0];
    // el viento visto desde la cámara: con viento fuerte las bocanadas se alinean con él en pantalla
    let angulo = 0;
    if (cam) {
      this.vientoVista.set(dx, 0, dz).transformDirection(this.c.camara.matrixWorldInverse);
      angulo = Math.atan2(this.vientoVista.y, this.vientoVista.x);
    }

    this.c.nubes.forEach((n, i) => {
      // la ráfaga viaja con el viento: cada nube la siente en un momento distinto
      const racha = 0.5 + 0.5 * Math.sin(t * 0.05 + (n.x * dx + n.z * dz) * 0.0002 + i * 1.7);
      const f = Math.min(1, n.nivel * (0.75 + 0.5 * racha) * (0.8 + 0.4 * fuerza));
      n.dispersion += (f * f - n.dispersion) * Math.min(1, dt * 0.45);
      const vel = VELOCIDAD_VIENTO * (0.2 + 1.6 * f) * (0.85 + 0.3 * (n.y - n.radio) / (techoNubes + 4000));
      n.x += dx * vel * dt;
      n.z += dz * vel * dt;
      // en calma las nubes cercanas se acercan hasta rozarse
      for (const o of this.c.nubes) {
        if (o === n) continue;
        const ex = o.x - n.x, ez = o.z - n.z, d = Math.sqrt(ex * ex + ez * ez);
        const holgura = (n.radio + o.radio) * 2.4;
        if (d < holgura) {                                  // no se amontonan: se apartan si se acercan demasiado
          n.x -= ex / d * (1 - d / holgura) * 40 * dt;
          n.z -= ez / d * (1 - d / holgura) * 40 * dt;
        } else if (d < 7000) {
          const atraccion = (1 - f) * (1 - d / 7000) * 8;
          n.x += ex / d * atraccion * dt;
          n.z += ez / d * atraccion * dt;
        }
      }
      if (n.x > limX) n.x -= 2 * limX; else if (n.x < -limX) n.x += 2 * limX;
      if (n.z > limZ) n.z -= 2 * limZ; else if (n.z < -limZ) n.z += 2 * limZ;
      const borde = Math.max(0, Math.min(1, (limX - Math.abs(n.x)) / FUNDIDO_BORDE, (limZ - Math.abs(n.z)) / FUNDIDO_BORDE));

      // La forma depende del nivel de viento (d: 0 calma … 1 temporal):
      //  calma → cúmulo redondo, alto y apretado; moderado → ladeado a favor del viento, con cola;
      //  temporal → jirones largos, bajos y finos, alineados con el viento.
      const d = n.dispersion;
      const largo = 1 + 2.3 * d;                  // estirado a favor del viento
      const ancho = 1 - 0.4 * d;                  // y más angosto de lado
      const altura = 1.2 - 1.0 * d;               // la calma lo infla hacia arriba; el temporal lo aplasta
      const inclina = 0.15 + 1.9 * d;             // cuánto se tumba la cima en la dirección del viento
      // al acercarse la cámara se funde, para no atravesar un muro blanco
      const cerca = cam ? Math.min(1, Math.max(0, (Math.hypot(cam.x - n.x, cam.y - n.y, cam.z - n.z) - n.radio * 1.6 - 600) / 2500)) : 1;
      const alto = n.radio * 0.8 * Math.max(0.25, altura);
      this.c.cumulos?.forma(i, {
        x: n.x + dx * alto * inclina * 0.3, y: n.y + alto * 0.35, z: n.z + dz * alto * inclina * 0.3,
        largo: n.radio * 1.25 * largo, ancho: n.radio * 1.0 * ancho, alto,
        rumbo, opacidad: borde * cerca * (1 - 0.3 * d), dispersion: d,
      });
      // la sombra cae sobre el terreno siguiendo la dirección de los rayos del sol
      const h = n.y - 800;
      this.sombrasNubes[i].set(
        n.x - SOL_DIRECCION.x / SOL_DIRECCION.y * h, n.z - SOL_DIRECCION.z / SOL_DIRECCION.y * h,
        n.radio * (1.15 + 0.9 * n.dispersion), borde * (1 - 0.45 * n.dispersion),
      );
    });
    if (this.c.disco && cam) {
      this.c.disco.position.copy(cam).addScaledVector(SOL_DIRECCION.clone().normalize(), 60000);
    }
  }

  /**
   * Las manchas de sombra de las nubes se evalúan una vez en una textura de 1024 px que cubre todo el terreno
   * (unos 11 m por texel) en lugar de una vez por píxel de pantalla: el terreno solo la muestrea.
   */
  crearTexturaNubes(): void {
    const w = 1024, h = Math.round(w * this.c.alto / this.c.ancho);
    this.c.rtNubes = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, colorSpace: THREE.NoColorSpace });
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uNubes: { value: this.sombrasNubes },
        uCaja: { value: new THREE.Vector4(-this.c.ancho / 2, -this.c.alto / 2, this.c.ancho, this.c.alto) },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform vec4 uNubes[${NUBES}];
        uniform vec4 uCaja;
        float hashN(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ruidoN(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hashN(i), hashN(i + vec2(1.0, 0.0)), f.x), mix(hashN(i + vec2(0.0, 1.0)), hashN(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 xz = uCaja.xy + vUv * uCaja.zw;
          float despejado = 1.0;
          for (int i = 0; i < ${NUBES}; i++) {
            vec2 q = xz - uNubes[i].xy;
            float d = length(q) / uNubes[i].z;
            float r = ruidoN(q * 0.0007) * 0.6 + ruidoN(q * 0.0022) * 0.4;
            despejado *= 1.0 - smoothstep(1.05, 0.2, d + (r - 0.5) * 0.7) * uNubes[i].w;
          }
          gl_FragColor = vec4(vec3(despejado), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    const escena = new THREE.Scene();
    const cuadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    cuadro.frustumCulled = false;
    escena.add(cuadro);
    this.pasoNubes = { escena, camara: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }

  /** Repinta la textura de sombras de nubes (cada dos cuadros: las nubes se mueven despacio). */
  pintarNubes(): void {
    if ((this.cuadroNubes++ & 1) && this.cuadroNubes > 2) return;
    this.c.renderer.setRenderTarget(this.c.rtNubes);
    this.c.renderer.render(this.pasoNubes.escena, this.pasoNubes.camara);
    this.c.renderer.setRenderTarget(null);
  }
}
