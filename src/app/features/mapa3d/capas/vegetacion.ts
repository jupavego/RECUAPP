// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { modelarEquipamiento } from '../utils/equipamientos';
import { mulberry32 } from '../utils/espacio-publico/espacio';
import { DatosJardines } from '../utils/espacio-publico/jardines';
import { ALZA_ELEGIDA, ANCHO_MIN_CAUCE, ANCHO_VIA, EXAGERACION, FACTOR_ANCHO_CAUCE } from './comun';
import type { BloqueArboles, Cauces, Compacto } from './tipos';
import type { CapaVias } from './vias';
import type { CapaEdificios } from './edificios';
import type { CapaEquipamientos } from './equipamientos';
import type { CapaCamara } from './camara';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Separación media entre árboles, en metros. */
const PASO_ARBOLES = 38;
const OPACIDAD_ARBOLES = 0.72;
const MARGEN_TRANSPARENCIA = 9;
      // m: los árboles a menos de esto de una construcción se ven semitransparentes
/** Altitud (m) desde la que el pino empieza a aparecer entre las demás especies, y a partir de la cual es el único árbol. */
const PINO_DESDE = 1900, PINO_TOTAL = 2100;
/** Cantidad de guayacanes amarillos en todo el territorio. */
const GUAYACANES = 62;
/** Semilla del sorteo de los árboles urbanos (especie, tono y altura): fija para que no dependa de la ortofoto. */
const SEMILLA_URBANOS = 1293120752;
/** Especies de zona baja: nombre en el catálogo, altura (m) con que se siembra, color de la copa en la versión lejana. */
const ESPECIES_BAJAS: { nombre: string; alto: number; copa: string }[] = [
  { nombre: 'Samán', alto: 17, copa: '#3f8a3c' },
  { nombre: 'Yarumo', alto: 17, copa: '#86b56f' },
  { nombre: 'Ceiba', alto: 30, copa: '#4f9a45' },
  { nombre: 'Guayacán', alto: 17, copa: '#f2c316' },
];
/** lado (m) de las teselas de árboles: más chicas que TESELA para que la GPU descarte los que quedan fuera del encuadre */
const TESELA_ARBOL = 750;
/**
 * teselas por lado de un bloque de árboles lejanos (4 × 750 m = 3 km). Cuando todo el bloque queda lejos se dibuja con
 * una sola malla simple por especie en vez de una por tesela: unas 16 veces menos llamadas de dibujo en la vista general.
 */
const TESELAS_POR_BLOQUE = 4;
/**
 * de más lejos que esto los árboles se dibujan con una versión simple. A 10 km la vista inicial (a ~9,5 km) dibujaba
 * casi todos completos: 14 millones de triángulos para árboles de 2 o 3 píxeles. A 3,5 km un árbol mide ~5 píxeles
 * y la copa simple no se distingue del modelo completo.
 */
const DISTANCIA_ARBOL_SIMPLE = 3500;
/**
 * Detalle según la distancia (T14). Entre DISTANCIA_ARBOL_MEDIO y DISTANCIA_ARBOL_SIMPLE, samán, yarumo, ceiba y guayacán
 * se dibujan con el mismo modelo del catálogo armado con la mitad de lados (DETALLE_ARBOL_MEDIO: cúpulas de 8 en vez de 16,
 * ramas de 3 en vez de 6), unas 3,5 veces menos triángulos. Medido al centro de la tesela de 750 m, el árbol más cercano en
 * versión media queda a ~1.000 m, donde la copa mide ~25 píxeles y la diferencia de facetas no pasa de un píxel. El pino
 * del bosque ya es liviano (~56 triángulos) y no tiene versión media.
 * Las distancias de T14 son para un lienzo de 900 px de alto con el campo de visión normal (38°); `factorDetalle()` las
 * ajusta al tamaño real en pantalla (más lejos en una pantalla alta, más cerca con el gran angular de la conducción).
 */
const DISTANCIA_ARBOL_MEDIO = 1400;
const DETALLE_ARBOL_MEDIO = 0.5;
/** Geometría nueva que reutiliza los buffers de `g` (posición, normal, color, índice): cada tesela añade solo sus atributos por instancia. */
function compartirGeometria(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const nueva = new THREE.BufferGeometry();
  for (const nombre of Object.keys(g.attributes)) nueva.setAttribute(nombre, g.getAttribute(nombre));
  if (g.index) nueva.setIndex(g.index);
  return nueva;
}
/** Arbolado de calle: separación media entre árboles (m) a cada lado y fracción de sitios que se siembran. */
const PASO_ARBOL_CALLE = 20, FRACCION_ARBOL_CALLE = 0.4;
/**
 * Oclusión ambiental horneada en el color por vértice de un árbol: abajo (el tronco, el vientre de la copa) llega menos
 * cielo y queda más oscuro; arriba, el color de siempre. Se hace una vez al armar la geometría: no cuesta nada al dibujar.
 * `y0`–`y1`: alturas entre las que se aclara (por defecto, la caja del modelo).
 */
function ocluirPorAltura(g: THREE.BufferGeometry, y0?: number, y1?: number, minimo = 0.58): THREE.BufferGeometry {
  const pos = g.getAttribute('position'), col = g.getAttribute('color');
  if (!col) return g;
  if (y0 === undefined || y1 === undefined) { g.computeBoundingBox(); y0 ??= g.boundingBox!.min.y; y1 ??= g.boundingBox!.max.y; }
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - y0) / (y1 - y0 || 1), 0, 1);
    const k = minimo + (1 - minimo) * Math.sqrt(t);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  col.needsUpdate = true;
  return g;
}

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoVegetacion = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'alto' | 'alturaEn' | 'alzadoGpu' | 'ancho' | 'arbolesUrbanos' | 'bloquesArboles' | 'cajasViv' | 
  'camara' | 'cantera' | 'capaCamara' | 'capaEdificios' | 'capaEquipamientos' | 'capaVias' | 'ceder' | 'desdeDeltas' | 
  'enCapa' | 'equipamientos' | 'fabricas' | 'foto' | 'huellasSub' | 'idEn' | 'lat0' | 'ligero' | 'lon0' | 'mLat' | 'perfil' | 
  'mLon' | 'pesoBorde' | 'rasante' | 'relieve' | 'teselasArboles'>;

/**
 * T19 · Vegetación: árboles del territorio por especie y altitud, de jardines y de calle, con su detalle por distancia (T14) y la transparencia junto a las construcciones.
 */
export class CapaVegetacion {
  constructor(private readonly c: EntornoVegetacion) {}

  private materiales: { material: THREE.MeshStandardMaterial; materialBajas: THREE.MeshStandardMaterial; veladoUnaCara: THREE.MeshStandardMaterial; veladoBajas: THREE.MeshStandardMaterial } | null = null;

  /**
   * Materiales de los árboles (uno para todas las teselas): el de una cara (pino y versiones lejanas), el de dos caras de
   * las especies bajas y sus copias veladas para los árboles junto a construcciones. T41 los toma por su papel.
   */
  materialesArboles(): { material: THREE.MeshStandardMaterial; materialBajas: THREE.MeshStandardMaterial; veladoUnaCara: THREE.MeshStandardMaterial; veladoBajas: THREE.MeshStandardMaterial } {
    if (this.materiales) return this.materiales;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
    // al levantar una vereda los árboles suben con ella: el desplazamiento se aplica en la GPU
    material.onBeforeCompile = shader => {
      shader.uniforms['uAlza'] = { value: this.c.alzadoGpu };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aZona;
          attribute float aPeso;
          uniform float uAlza[32];`)
        .replace('#include <project_vertex>', `vec4 mvPosition = vec4( transformed, 1.0 );
          mvPosition = instanceMatrix * mvPosition;
          mvPosition.y += uAlza[int(aZona + 0.5)] * aPeso;
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`);
    };
    // especies de zona baja: se arman con los mismos modelos del catálogo, ya a su altura de siembra (en metros)
    const materialBajas = material.clone();
    materialBajas.side = THREE.DoubleSide;                           // las copas son medias esferas abiertas por debajo
    materialBajas.onBeforeCompile = material.onBeforeCompile;
    // copias semitransparentes (alphaHash: punteado estocástico, sin ordenar ni perder el z-buffer) para los árboles junto a construcciones
    const velada = (m: THREE.MeshStandardMaterial) => { const v = m.clone(); v.alphaHash = true; v.opacity = OPACIDAD_ARBOLES; v.onBeforeCompile = m.onBeforeCompile; return v; };
    // La versión lejana se dibuja por una sola cara: el cono del pino y la elipsoide de las demás especies son cerrados o
    // nunca se ven por dentro. Las copas cercanas del catálogo son medias esferas abiertas y siguen por las dos caras.
    const veladoUnaCara = velada(material);
    const veladoBajas = velada(materialBajas);
    return this.materiales = { material, materialBajas, veladoUnaCara, veladoBajas };
  }


  /** Árboles de los patios: puntos ya calculados con el catastro. */
  async arbolesDeJardin(d: DatosJardines | null): Promise<{ lon: number; lat: number; x: number; z: number }[]> {
    const res: { lon: number; lat: number; x: number; z: number }[] = [];
    let n = 0;
    for (const a of d?.a ?? []) {
      if (++n % 120 === 0 && await this.c.ceder()) return res;   // por tandas: son miles de árboles y cada uno se compara con los equipamientos
      for (let i = 0; i < a.length; i += 2) {
        const lon = a[i] / d!.k, lat = a[i + 1] / d!.k;
        const x = this.c.aX(lon), z = this.c.aZ(lat);
        if (!this.c.capaEquipamientos.bajoHuellaEquipamiento(x, z)) res.push({ lon, lat, x, z });
      }
    }
    return res;
  }

  /** Arbolado de calle: a ambos lados de las vías del tejido urbano, con huecos, sin pisar edificios, calzadas ni equipamientos. */
  async arbolesDeCalle(vias: Compacto | null): Promise<{ lon: number; lat: number; x: number; z: number }[]> {
    if (!vias?.v) return [];
    const holgura = this.c.capaVias.holguraVias(vias, true), rnd = mulberry32(777);
    // cuadrícula de 40 m con las cajas de los edificios para saber rápido si un punto cae sobre uno
    const CELDA = 40, rejilla = new Map<number, { x0: number; x1: number; z0: number; z1: number }[]>();
    for (const cajas of this.c.cajasViv.values()) {
      for (const c of cajas) {
        for (let i = Math.floor(c.x0 / CELDA); i <= Math.floor(c.x1 / CELDA); i++) {
          for (let j = Math.floor(c.z0 / CELDA); j <= Math.floor(c.z1 / CELDA); j++) (rejilla.get(i * 100003 + j) ?? rejilla.set(i * 100003 + j, []).get(i * 100003 + j)!).push(c);
        }
      }
    }
    const sobreEdificio = (x: number, z: number, m: number) =>
      (rejilla.get(Math.floor(x / CELDA) * 100003 + Math.floor(z / CELDA)) ?? []).some(c => x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m);
    const res: { lon: number; lat: number; x: number; z: number }[] = [];
    let nv = 0;
    for (const v of vias.v) {
      if (++nv % 25 === 0 && await this.c.ceder()) return res;
      if (v[0] > 1) continue;
      const pts = this.c.desdeDeltas(v, vias.k, 1).map(q => [this.c.aX(q[0]), this.c.aZ(q[1])]);
      const lado = ANCHO_VIA[v[0]] / 2 + 2.6;
      let falta = rnd() * PASO_ARBOL_CALLE;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], largo = Math.hypot(bx - ax, bz - az);
        if (!largo) continue;
        const nx = -(bz - az) / largo, nz = (bx - ax) / largo;
        let t = falta;
        for (; t < largo; t += PASO_ARBOL_CALLE * (0.75 + rnd() * 0.5)) {
          for (const sg of [-1, 1]) {
            if (rnd() > FRACCION_ARBOL_CALLE) continue;
            let l = lado;
            if (this.c.rasante) {
              // con rasante, a mitad de la acera de ese lado; si la acera es muy angosta para un árbol, no va
              const px = ax + (bx - ax) * t / largo, pz = az + (bz - az) * t / largo;
              const w = this.c.rasante.anchos(px, pz, (bx - ax) / largo, (bz - az) / largo);
              if (!w) continue;
              const [cal, ace] = sg > 0 ? [w[0], w[2]] : [w[1], w[3]];
              if (ace - cal < 1.6) continue;
              l = (cal + ace) / 2;
            }
            const x = ax + (bx - ax) * t / largo + nx * l * sg, z = az + (bz - az) * t / largo + nz * l * sg;
            const lon = this.c.lon0 + x / this.c.mLon, lat = this.c.lat0 - z / this.c.mLat;
            if (!this.c.capaEdificios.esUrbano(lon, lat) || holgura(x, z) < (this.c.rasante ? 0.5 : 2) || sobreEdificio(x, z, this.c.rasante ? 0.8 : 1.5)) continue;
            if (this.c.fabricas.some(f => Math.hypot(f.x - x, f.z - z) < f.r + 4) || this.c.equipamientos.some(q => Math.hypot(q.x - x, q.z - z) < q.r + 3)) continue;
            res.push({ lon, lat, x, z });
          }
        }
        falta = t - largo;
      }
    }
    return res;
  }

  /**
   * De lejos cada tesela de árboles usa la versión simple; a media distancia, la media (T14); de cerca, la completa. Si
   * ninguna tesela de un bloque puede estar cerca (su punto más próximo queda más allá del umbral), el bloque entero se
   * dibuja con una sola malla.
   */
  actualizarArboles(): void {
    const cam = this.c.camara.position;
    const medio = DISTANCIA_ARBOL_MEDIO * this.c.capaCamara.factorDetalle();
    for (const b of this.c.bloquesArboles) b.lejos.visible = cam.distanceTo(b.centro) - b.radio > DISTANCIA_ARBOL_SIMPLE;
    for (const t of this.c.teselasArboles) {
      if (t.bloque?.lejos.visible) {
        t.cerca.visible = t.lejos.visible = false;
        if (t.medio) t.medio.visible = false;
        continue;
      }
      const d = cam.distanceTo(t.centro);
      const lejos = d > DISTANCIA_ARBOL_SIMPLE, enMedio = !lejos && !!t.medio && d > medio;
      t.cerca.visible = !lejos && !enMedio;
      if (t.medio) t.medio.visible = enMedio;
      t.lejos.visible = lejos;
    }
  }

  /**
   * Árboles repartidos según la foto satelital: donde el verde es oscuro hay bosque, donde es claro (potreros)
   * apenas unos pocos. Se evitan las vías, los cauces y los edificios. Van como una sola malla instanciada.
   */
  construirVegetacion(vias: Compacto | null, edificios: Compacto | null, cauces: Cauces | null): void {
    if (!this.c.foto) return;
    const [o, s, e, n] = this.c.relieve.bbox;
    const W = 1536, H = Math.round(W * this.c.alto / this.c.ancho);
    const lienzo = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return [c, c.getContext('2d', { willReadFrequently: true })!];
    };
    const aPx = (lon: number, lat: number): [number, number] => [(lon - o) / (e - o) * W, (n - lat) / (n - s) * H];

    const [, xf] = lienzo();
    xf.drawImage(this.c.foto, 0, 0, W, H);
    const foto = xf.getImageData(0, 0, W, H).data;

    // máscara de lo que no admite árboles: vías, cauces y edificios
    const [, xm] = lienzo();
    xm.fillStyle = xm.strokeStyle = '#fff';
    xm.lineCap = xm.lineJoin = 'round';
    for (const v of vias?.v ?? []) {
      if (v[0] === 2) continue;                          // senderos: pueden cruzar el bosque
      xm.lineWidth = [5, 4, 0][v[0]] ?? 0;
      xm.beginPath();
      this.c.desdeDeltas(v, vias!.k, 1).forEach(([lo, la], i) => { const [px, py] = aPx(lo, la); if (i) xm.lineTo(px, py); else xm.moveTo(px, py); });
      xm.stroke();
    }
    for (const c of [...(cauces?.c ?? []), ...(cauces?.i ?? [])]) {   // los cauces ocupan su ancho dibujado más un margen
      xm.lineWidth = Math.max(ANCHO_MIN_CAUCE, c[0] * FACTOR_ANCHO_CAUCE) / (this.c.ancho / W) + 3;
      xm.beginPath();
      this.c.desdeDeltas(c, cauces!.k, 2).forEach(([lo, la], i) => { const [px, py] = aPx(lo, la); if (i) xm.lineTo(px, py); else xm.moveTo(px, py); });
      xm.stroke();
    }
    for (const l of cauces?.l ?? []) {
      xm.lineWidth = 6;
      xm.beginPath();
      this.c.desdeDeltas(l, cauces!.k, 1).forEach(([lo, la], i) => { const [px, py] = aPx(lo, la); if (i) xm.lineTo(px, py); else xm.moveTo(px, py); });
      xm.closePath();
      xm.fill();
      xm.stroke();
    }
    xm.lineWidth = 3;
    for (const b of edificios?.e ?? []) {
      xm.beginPath();
      this.c.desdeDeltas(b, edificios!.k, 1).forEach(([lo, la], i) => { const [px, py] = aPx(lo, la); if (i) xm.lineTo(px, py); else xm.moveTo(px, py); });
      xm.closePath();
      xm.fill();
      xm.stroke();
    }
    for (const f of this.c.fabricas) {                          // ni árboles dentro de una fábrica
      const [px, py] = aPx(f.lon, f.lat);
      xm.beginPath();
      xm.arc(px, py, (f.r + 4) / (this.c.ancho / W), 0, Math.PI * 2);
      xm.fill();
    }
    for (const q of this.c.equipamientos) {                     // ni dentro de un equipamiento
      const [px, py] = aPx(q.lon, q.lat);
      xm.beginPath();
      xm.arc(px, py, (q.r + 3) / (this.c.ancho / W), 0, Math.PI * 2);
      xm.fill();
    }
    for (const poli of this.c.cantera?.datos.alterada ?? []) {  // ni árboles dentro de la cantera (foso, corte y plataforma) ni a ~12 m de su borde
      xm.lineWidth = 12 / (this.c.ancho / W) + 1;
      xm.beginPath();
      poli.forEach(([lo, la], i) => { const [px, py] = aPx(lo, la); if (i) xm.lineTo(px, py); else xm.moveTo(px, py); });
      xm.closePath();
      xm.fill();
      xm.stroke();
    }
    for (const h of this.c.huellasSub) {                        // ni árboles dentro del patio de una subestación (más un margen)
      xm.lineWidth = 8;
      xm.beginPath();
      h.forEach(([x, z], i) => { const [px, py] = aPx(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat); if (i) xm.lineTo(px, py); else xm.moveTo(px, py); });
      xm.closePath();
      xm.fill();
      xm.stroke();
    }
    const urbano = xm.getImageData(0, 0, W, H).data;
    // zona de construcciones y su margen: los árboles que caen ahí se dibujan semitransparentes para no tapar edificios y casas
    const [, xc] = lienzo();
    xc.fillStyle = xc.strokeStyle = '#fff';
    xc.lineJoin = 'round';
    xc.lineWidth = 2 * MARGEN_TRANSPARENCIA / (this.c.ancho / W);
    for (const b of edificios?.e ?? []) {
      xc.beginPath();
      this.c.desdeDeltas(b, edificios!.k, 1).forEach(([lo, la], i) => { const [px, py] = aPx(lo, la); if (i) xc.lineTo(px, py); else xc.moveTo(px, py); });
      xc.closePath();
      xc.fill();
      xc.stroke();
    }
    for (const q of [...this.c.fabricas.map(f => ({ lon: f.lon, lat: f.lat, r: f.r })), ...this.c.equipamientos.map(e2 => ({ lon: e2.lon, lat: e2.lat, r: e2.r }))]) {
      const [px, py] = aPx(q.lon, q.lat);
      xc.beginPath();
      xc.arc(px, py, (q.r + MARGEN_TRANSPARENCIA) / (this.c.ancho / W), 0, Math.PI * 2);
      xc.fill();
    }
    const junto = xc.getImageData(0, 0, W, H).data;
    // tinte de cada árbol según el verde de la foto satelital en su sitio: más oscuro y azulado donde el bosque es denso, más claro y amarillento en potreros y rastrojo
    const tinteFoto = (lon: number, lat: number): [number, number, number] => {
      const [px, py] = aPx(lon, lat);
      if (px < 0 || py < 0 || px >= W || py >= H) return [1, 1, 1];
      const q = (Math.floor(py) * W + Math.floor(px)) * 4;
      const r = foto[q], g = foto[q + 1], b = foto[q + 2];
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const claro = Math.min(1, Math.max(0, (lum - 55) / 90));                 // 0 bosque denso … 1 vegetación clara
      const amarillo = Math.min(1, Math.max(0, (r / (g + 1) - 0.62) / 0.3));  // 0 verde puro … 1 verde amarillento
      const brillo = 0.72 + claro * 0.5;
      return [brillo * (0.88 + amarillo * 0.32), brillo * (1 + claro * 0.04), brillo * (0.95 - amarillo * 0.25)];
    };
    const cercaDeConstruccion = (lon: number, lat: number): boolean => {
      const [px, py] = aPx(lon, lat);
      return px >= 0 && py >= 0 && px < W && py < H && junto[(Math.floor(py) * W + Math.floor(px)) * 4 + 3] > 0;
    };

    // colocación
    let semilla = 20251028;
    const azar = () => {            // mulberry32: mismo bosque en cada carga
      semilla = (semilla + 0x6D2B79F5) | 0;
      let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const lista: { x: number; y: number; z: number; sxz: number; sy: number; tono: number; id: number; peso: number; elev: number; especie: number; junto?: boolean; tinte?: [number, number, number] }[] = [];
    let sembrados = 0;
    for (let zm = -this.c.alto / 2; zm < this.c.alto / 2; zm += PASO_ARBOLES) {
      for (let xm2 = -this.c.ancho / 2; xm2 < this.c.ancho / 2; xm2 += PASO_ARBOLES) {
        const x = xm2 + (azar() - 0.5) * PASO_ARBOLES * 0.9, z = zm + (azar() - 0.5) * PASO_ARBOLES * 0.9;
        const lon = this.c.lon0 + x / this.c.mLon, lat = this.c.lat0 - z / this.c.mLat;
        const [px, py] = aPx(lon, lat);
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const q = (Math.floor(py) * W + Math.floor(px)) * 4;
        if (urbano[q + 3] > 0) continue;
        const r = foto[q], g = foto[q + 1], b = foto[q + 2];
        if (!(g > r + 6 && g > b + 8)) continue;       // no es vegetación
        const lum = 0.3 * r + 0.59 * g + 0.11 * b;
        if (azar() > (lum < 78 ? 1 : lum < 120 ? 0.35 : 0.08)) continue;
        if (this.c.perfil.pasoBosque > 1 && ++sembrados % this.c.perfil.pasoBosque) continue;   // modo ligero: bosque más ralo
        const id = this.c.idEn(lon, lat);
        lista.push({
          x, z, y: this.c.alturaEn(lon, lat) - 1, sxz: 10 + azar() * 6, sy: 17 + azar() * 9, tono: azar(),
          id, peso: id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0,
          elev: this.c.alturaEn(lon, lat) / EXAGERACION + this.c.relieve.min, especie: 0, junto: cercaDeConstruccion(lon, lat), tinte: tinteFoto(lon, lat),
        });
      }
    }
    if (!lista.length) return;

    // biomas por altitud: el pino (especie 0) manda en lo alto y se va entremezclando hacia abajo; en las zonas bajas se
    // revuelven samán (1), yarumo (2) y ceiba (3), y entre ellos van exactamente GUAYACANES guayacanes amarillos (4)
    const bajos: number[] = [];
    lista.forEach((a, i) => {
      const pino = a.elev >= PINO_TOTAL || (a.elev > PINO_DESDE && azar() < (a.elev - PINO_DESDE) / (PINO_TOTAL - PINO_DESDE));
      if (pino) return;
      a.especie = 1 + Math.floor(azar() * 3);
      if (a.elev < PINO_DESDE) bajos.push(i);
    });
    for (let k = bajos.length - 1; k > 0; k--) {                 // se sortean sin repetir con un barajado parcial
      const j = Math.floor(azar() * (k + 1));
      [bajos[k], bajos[j]] = [bajos[j], bajos[k]];
    }
    bajos.slice(0, GUAYACANES).forEach(i => lista[i].especie = 4);
    // árboles del casco urbano (patios y calles): más bajos que los del bosque; samán, yarumo y algún guayacán florecido (la ceiba, que es enorme, no)
    // el sorteo de los urbanos arranca de una semilla fija: si dependiera de cuántos árboles salieron de la foto, al cambiar
    // la ortofoto cambiarían las especies (y los guayacanes amarillos del parque saldrían verdes). Es el estado que tenía el
    // sorteo con la ortofoto de EOX, así que cada árbol urbano conserva la especie, el tono y la altura de antes (T2)
    semilla = SEMILLA_URBANOS;
    for (const u of this.c.arbolesUrbanos) {
      const id = this.c.idEn(u.lon, u.lat), r = azar();
      lista.push({
        x: u.x, z: u.z, y: this.c.alturaEn(u.lon, u.lat) - 1, sxz: 8, sy: 11 + azar() * 5, tono: azar(),
        id, peso: id >= 0 ? this.c.pesoBorde(u.lon, u.lat, id) : 0,
        elev: this.c.alturaEn(u.lon, u.lat) / EXAGERACION + this.c.relieve.min, especie: r < 0.4 ? 1 : r < 0.8 ? 2 : 4, junto: cercaDeConstruccion(u.lon, u.lat), tinte: tinteFoto(u.lon, u.lat),
      });
    }

    // árbol de dibujo animado: tronco y dos conos de copa, de altura unitaria ~1,9
    const parte = (g: THREE.BufferGeometry, y: number, color: string) => {
      g.translate(0, y, 0);
      const c = new THREE.Color(color), n2 = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n2 }, () => [c.r, c.g, c.b]).flat(), 3));
      return g;
    };
    const arbol = ocluirPorAltura(mergeGeometries([
      parte(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 5), 0.25, '#6d4c33'),
      parte(new THREE.ConeGeometry(0.95, 1.15, 6), 0.35 + 0.575, '#4f9a45'),
      parte(new THREE.ConeGeometry(0.68, 0.95, 6), 0.98 + 0.475, '#5cae4d'),
    ])!);
    // versión simple para cuando se ve de lejos: un solo cono (de unos 3 píxeles no se distingue del dibujo completo)
    const simple = ocluirPorAltura(parte(new THREE.ConeGeometry(0.85, 1.6, 5, 1, true), 0.35 + 0.8, '#57a249'), 0, 1.95);
    const { material, materialBajas, veladoUnaCara, veladoBajas } = this.materialesArboles();
    const especies: { cerca: THREE.BufferGeometry; medio?: THREE.BufferGeometry; lejos: THREE.BufferGeometry; material: THREE.Material; velado: THREE.Material; matLejos: THREE.Material; veladoLejos: THREE.Material }[] = [
      { cerca: arbol, lejos: simple, material, velado: veladoUnaCara, matLejos: material, veladoLejos: veladoUnaCara },
    ];
    // el modelo del catálogo en una sola geometría con color por vértice (con `detalle` < 1, la versión media de T14)
    const armar = (nombre: string, detalle: number) => {
      const partes = modelarEquipamiento('naturaleza', 'Vegetación', nombre, () => 0.5, detalle).piezas.map(({ g, color }) => {
        const geo = g.index ? g.toNonIndexed() : g.clone();
        geo.deleteAttribute('uv');
        const c = new THREE.Color(color), cnt = geo.getAttribute('position').count;
        geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: cnt }, () => [c.r, c.g, c.b]).flat(), 3));
        g.dispose();
        return geo;
      });
      const geo = mergeGeometries(partes)!;
      partes.forEach(g => g.dispose());
      return geo;
    };
    for (const e of ESPECIES_BAJAS) {
      const completo = armar(e.nombre, 1);
      completo.computeBoundingBox();
      const caja = completo.boundingBox!, escala = e.alto / caja.max.y;
      completo.scale(escala, escala, escala);
      ocluirPorAltura(completo);
      // versión media (T14): la misma escala y el mismo sombreado por altura que la completa, para que no salte al cambiar
      const medio = this.c.ligero ? undefined : armar(e.nombre, DETALLE_ARBOL_MEDIO);
      if (medio) {
        medio.scale(escala, escala, escala);
        ocluirPorAltura(medio, caja.min.y * escala, caja.max.y * escala);
      }
      // versión lejana: una elipsoide baja con el color de la copa, sobre la parte alta del árbol
      const al = e.alto, ancho = (caja.max.x - caja.min.x) * escala;
      const copa = new THREE.SphereGeometry(0.5, 6, 4).scale(ancho * 0.9, al * 0.5, ancho * 0.9).translate(0, al * 0.65, 0).toNonIndexed();
      copa.deleteAttribute('uv');
      const cc = new THREE.Color(e.copa), n3 = copa.getAttribute('position').count;
      copa.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n3 }, () => [cc.r, cc.g, cc.b]).flat(), 3));
      ocluirPorAltura(copa, 0, al);
      especies.push({ cerca: completo, medio, lejos: copa, material: materialBajas, velado: veladoBajas, matLejos: material, veladoLejos: veladoUnaCara });
    }

    // una malla instanciada por tesela, por especie y por nivel de detalle: la GPU descarta las que no se ven
    const porTesela = new Map<number, typeof lista>();
    for (const a of lista) {
      const celda = Math.floor((a.x + this.c.ancho / 2) / TESELA_ARBOL) + Math.floor((a.z + this.c.alto / 2) / TESELA_ARBOL) * 1000;
      const clave = (celda * 8 + a.especie) * 2 + (a.junto ? 1 : 0);
      if (!porTesela.has(clave)) porTesela.set(clave, []);
      porTesela.get(clave)!.push(a);
    }
    const m4 = new THREE.Matrix4(), color = new THREE.Color();
    const eje = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), p = new THREE.Vector3(), esc = new THREE.Vector3();
    this.c.teselasArboles = [];
    const porBloque = new Map<number, { geo: THREE.BufferGeometry; mat: THREE.Material; hijos: number[]; zona: Float32Array[]; peso: Float32Array[] }>();
    for (const grupo of porTesela.values()) {
      const sp = especies[grupo[0].especie];
      const aZona = new Float32Array(grupo.length), aPeso = new Float32Array(grupo.length);
      const mat = grupo[0].junto ? sp.velado : sp.material;
      const matLejos = grupo[0].junto ? sp.veladoLejos : sp.matLejos;
      // modo ligero: también de cerca la versión simple (el árbol completo del catálogo pesa varias veces más)
      const cerca = this.c.ligero ? new THREE.InstancedMesh(compartirGeometria(sp.lejos), matLejos, grupo.length)
        : new THREE.InstancedMesh(compartirGeometria(sp.cerca), mat, grupo.length);
      grupo.forEach((a, i) => {
        // el pino conserva su escala; las demás especies se escalan parejo (con la variación de tamaño del pino)
        if (a.especie === 0) esc.set(a.sxz, a.sy, a.sxz); else esc.setScalar(a.sy / 21);
        m4.compose(p.set(a.x, a.y, a.z), q.setFromAxisAngle(eje, azar() * 6.28), esc);
        cerca.setMatrixAt(i, m4);
        // variación de verdes entre árboles (el guayacán se queda amarillo: sin tinte)
        cerca.setColorAt(i, a.especie === 4 ? color.setRGB(1, 1, 1) : color.setRGB(a.tinte![0] * (0.94 + a.tono * 0.12), a.tinte![1] * (0.96 + a.tono * 0.08), a.tinte![2] * (0.94 + (1 - a.tono) * 0.12)));
        aZona[i] = a.id >= 0 ? a.id : 31;
        aPeso[i] = a.peso;
      });
      const atributos = [new THREE.InstancedBufferAttribute(aZona, 1), new THREE.InstancedBufferAttribute(aPeso, 1)];
      cerca.geometry.setAttribute('aZona', atributos[0]);
      cerca.geometry.setAttribute('aPeso', atributos[1]);
      // la versión simple comparte matrices, colores y atributos con la completa
      const lejos = new THREE.InstancedMesh(compartirGeometria(sp.lejos), matLejos, grupo.length);
      lejos.instanceMatrix = cerca.instanceMatrix;
      lejos.instanceColor = cerca.instanceColor;
      lejos.geometry.setAttribute('aZona', atributos[0]);
      lejos.geometry.setAttribute('aPeso', atributos[1]);
      // la versión media (T14), con el material de la completa y las mismas matrices, colores y atributos
      let medio: THREE.InstancedMesh | undefined;
      if (sp.medio) {
        medio = new THREE.InstancedMesh(compartirGeometria(sp.medio), mat, grupo.length);
        medio.instanceMatrix = cerca.instanceMatrix;
        medio.instanceColor = cerca.instanceColor;
        medio.geometry.setAttribute('aZona', atributos[0]);
        medio.geometry.setAttribute('aPeso', atributos[1]);
      }
      for (const m of [cerca, medio, lejos]) {
        if (!m) continue;
        m.receiveShadow = true;
        m.computeBoundingSphere();
        m.boundingSphere!.radius += ALZA_ELEGIDA + 30;
        this.c.enCapa(m === cerca ? 'árboles/tesela cercana' : m === medio ? 'árboles/tesela media' : 'árboles/tesela lejana', m);
      }
      lejos.visible = false;
      if (medio) medio.visible = false;
      this.c.teselasArboles.push({ cerca, medio, lejos, centro: cerca.boundingSphere!.center.clone() });
      // la tesela cae entera dentro de un bloque (los dos parten del mismo borde y 3 km es múltiplo de 750 m)
      const tx = Math.floor((grupo[0].x + this.c.ancho / 2) / TESELA_ARBOL), tz = Math.floor((grupo[0].z + this.c.alto / 2) / TESELA_ARBOL);
      const claveBloque = ((Math.floor(tx / TESELAS_POR_BLOQUE) + Math.floor(tz / TESELAS_POR_BLOQUE) * 1000) * 8 + grupo[0].especie) * 2 + (grupo[0].junto ? 1 : 0);
      const b = porBloque.get(claveBloque) ?? porBloque.set(claveBloque, { geo: sp.lejos, mat: matLejos, hijos: [], zona: [], peso: [] }).get(claveBloque)!;
      b.hijos.push(this.c.teselasArboles.length - 1);
      b.zona.push(aZona);
      b.peso.push(aPeso);
    }

    // bloques: copian (en orden) matrices, colores y atributos de sus teselas en una sola malla simple
    this.c.bloquesArboles = [];
    for (const b of porBloque.values()) {
      if (b.hijos.length < 2) continue;                    // un bloque de una sola tesela no ahorra nada
      const hijos = b.hijos.map(i => this.c.teselasArboles[i]);
      const total = hijos.reduce((s, t) => s + t.cerca.count, 0);
      const malla = new THREE.InstancedMesh(compartirGeometria(b.geo), b.mat, total);
      const matrices = malla.instanceMatrix.array as Float32Array;
      const colores = new Float32Array(total * 3), zona = new Float32Array(total), peso = new Float32Array(total);
      let k = 0;
      hijos.forEach((t, j) => {
        matrices.set(t.cerca.instanceMatrix.array as Float32Array, k * 16);
        colores.set(t.cerca.instanceColor!.array as Float32Array, k * 3);
        zona.set(b.zona[j], k);
        peso.set(b.peso[j], k);
        k += t.cerca.count;
      });
      malla.instanceColor = new THREE.InstancedBufferAttribute(colores, 3);
      malla.geometry.setAttribute('aZona', new THREE.InstancedBufferAttribute(zona, 1));
      malla.geometry.setAttribute('aPeso', new THREE.InstancedBufferAttribute(peso, 1));
      malla.receiveShadow = true;
      malla.computeBoundingSphere();
      malla.boundingSphere!.radius += ALZA_ELEGIDA + 30;
      malla.visible = false;
      this.c.enCapa('árboles/bloque lejano', malla);
      const bloque: BloqueArboles = { lejos: malla, centro: malla.boundingSphere!.center.clone(), radio: malla.boundingSphere!.radius };
      for (const t of hijos) t.bloque = bloque;
      this.c.bloquesArboles.push(bloque);
    }
  }
}
