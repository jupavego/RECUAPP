// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import { isDevMode } from '@angular/core';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ESCALA_ACTIVOS } from '../utils/escala';
import { COLORES_RURALES, Modelo, modelarEquipamiento } from '../utils/equipamientos';
import { mulberry32 } from '../utils/espacio-publico/espacio';
import type { AutoRed, Compacto, PoseAuto, TraficoPeaje, TraficoRed } from './tipos';
import { CLASES_TRAFICO, engrosar, prisma } from './comun';
import type { CapaVias } from './vias';
import type { CapaCamara } from './camara';
import type { CapaRedes } from './redes';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/**
 * Vehículos (T14): a menos de esto de la cámara, el modelo completo del catálogo; más lejos (un auto de 4,5 m mide menos
 * de ~10 píxeles) una caja con sus medidas y el color de su carrocería. Los que caen fuera del cono de la cámara no se
 * dibujan (antes se dibujaban todos: 1,18 M de triángulos en cualquier vista cercana).
 */
const DISTANCIA_VEHICULO_SIMPLE = 600;
/** Desfase lateral (m) del carril de cada auto: en una calzada de un solo sentido, uno de dos carriles de 3,5 m. */
const CARRILES_UNICO = [-1.75, 1.75];
/** En una vía de doble sentido, el auto va por el centro de su carril derecho. */
const CARRIL_DERECHO = 1.75;
/** Tráfico de la doble calzada: velocidad de los autos (m/s del modelo), metros entre autos por calzada y su paleta. */
const TRAFICO_VELOCIDAD = [13, 23].map(v => v * ESCALA_ACTIVOS);
   // 47–83 km/h reales
const TRAFICO_ESPACIO = 200;
/** Largo aproximado de un vehículo (m del modelo): distancia mínima que guardan entre sí en la red del pueblo. */
const LARGO_AUTO = 5.5 * ESCALA_ACTIVOS;
/** Pueblo: radio (m) alrededor del centro de Girardota donde las vías forman una red, y metros de vía por auto. */
const RADIO_PUEBLO = 2600;
const TRAFICO_ESPACIO_PUEBLO = 227;
const COLORES_AUTOS = ['#ff2d2d', '#ff8a00', '#ffd400', '#00d26a', '#00c2ff', '#2f6bff', '#e040fb', '#ff4fa3'];
/**
 * Vehículos del tráfico (modelos del catálogo): el auto es el único que cambia de color; el camión y el bus solo van por
 * vías principales, el campero FJ solo por veredas, y el taxi por cualquier vía.
 */
const FLOTA = ['Auto', 'Taxi', 'Campero FJ', 'Bus', 'Camión con tráiler', 'Moto'];
const [AUTO, TAXI, FJ, BUS, CAMION, MOTO] = [0, 1, 2, 3, 4, 5];
/** Parte de la flota que se reparte entre los tipos que la vía permite; el resto son autos. */
const MEZCLA_FLOTA: [number, number][] = [[CAMION, 0.1], [BUS, 0.04], [TAXI, 0.15], [FJ, 0.2], [MOTO, 0.3]];
/** Color de la carrocería del auto en su modelo: las piezas de este color toman el del vehículo. */
const COLOR_CARROCERIA_AUTO = '#ff2d2d';
/** Color de la carrocería del campero FJ en su modelo: toma uno de COLORES_RURALES (rojo con techo blanco, azul, verde...), distintos a los de los autos. */
const COLOR_CARROCERIA_FJ = '#d8c9a0';
/** Camperos de ruta que salen de cada central de transporte veredal (los sitios con «rutasVeredales» en sitios-<municipio>.json). */
const CAMPEROS_POR_CENTRAL = 12;
/**
 * Gente a pie (modelos "Personas" del catálogo): camina por las aceras de la red del pueblo, a la misma escala exagerada de los
 * vehículos. Solo se dibuja la que está a menos de GENTE_RADIO metros del punto que se mira, y solo si la cámara está a menos
 * de GENTE_DISTANCIA_MAX de él: fuera de ahí ni se mueve ni se pinta. Velocidad en m/s del modelo.
 */
const GENTE = ['Hombre', 'Mujer', 'Niño escolar', 'Campesino'];
const [HOMBRE, MUJER, NINO, CAMPESINO] = [0, 1, 2, 3];
const MEZCLA_GENTE: [number, number][] = [[CAMPESINO, 0.12], [NINO, 0.15], [MUJER, 0.35]];
const TINTES_GENTE = ['#ffffff', '#f4e6d8', '#e8d2bb', '#d9bd9f', '#cfae90'];
const GENTE_ESCALA = ESCALA_ACTIVOS;
const GENTE_ESPACIO = 60;
const GENTE_MAX = 3000;
const GENTE_RADIO = 350;
const GENTE_DISTANCIA_MAX = 1000;
/** con la cámara más lejos que esto del centro de la vista, los autos (de menos de un píxel) ni se mueven ni se dibujan */
const TRAFICO_DISTANCIA_MAX = 4000;
/** T42 · duración de cada tanda al armar el tráfico con el mapa ya en pantalla */
const TANDA_MS = 12;
const GENTE_VELOCIDAD = [1.3, 2.1].map(v => v * ESCALA_ACTIVOS);
   // paso real de 4,7 a 7,5 km/h
/** Distancia de la acera al eje de la vía (justo fuera de su calzada, de ANCHO_VIA / 2): en vías principales y en calles locales. */
const GENTE_ACERA = [19.5, 8.5];
/** Tumbos al caminar: cuánto se ladea (rad) y cuánto se inclina hacia adelante en cada paso. */
const GENTE_TUMBO = 0.13, GENTE_CABECEO = 0.04;
/** Une las piezas de un modelo del catálogo en una sola geometría, con el color de cada pieza en sus vértices. */
function fusionarColoreado(piezas: Modelo['piezas']): THREE.BufferGeometry | null {
  if (!piezas.length) return null;
  const c = new THREE.Color(), hayMov = piezas.some(p => p.mov);
  const gs = piezas.map(p => {
    const g = p.g.index ? p.g.toNonIndexed() : p.g;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.getAttribute('position').count, col = new Float32Array(n * 3);
    c.set(p.color);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (hayMov) {
      const mv = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) mv.set(p.mov ?? [0, 0, 0], i * 3);
      g.setAttribute('miembro', new THREE.BufferAttribute(mv, 3));
    }
    return g;
  });
  return mergeGeometries(gs, false);
}
/** Polilínea de tráfico. Con rasante, por punto: media calzada y borde de acera a la izquierda (`lp`, `ap`) y a la derecha (`ln`, `an`) del sentido del trazado. */
interface Calzada { x: number[]; z: number[]; y: number[]; cum: number[]; largo: number; lp?: number[]; ln?: number[]; ap?: number[]; an?: number[]; }
/** Tramo de vía entre dos cruces de la red del pueblo; `unico` = solo se circula de `ini` a `fin`; `rural` = cae en una vereda. */
interface Arista extends Calzada { unico: boolean; vf: number; ini: string; fin: string; rural: boolean; }
/** Persona a pie: `tipo` = índice en GENTE, `lado` = distancia (con signo) de la acera al eje de la vía, `tinte` = índice en TINTES_GENTE. */
interface Peaton { ancla?: boolean; arista: number; s: number; i: number; dir: 1 | -1; v: number; lado: number; tipo: number; tinte: number; fase: number; }

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoTrafico = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'alzado' | 'autos' | 'autosRed' | 'camara' | 'capaCamara' | 'capaRedes' | 'capaVias' | 'conduciendo' | 
  'controles' | 'desdeDeltas' | 'elementosFlujo' | 'enCapa' | 'flota' | 'flotaSimple' | 'geoAutos' | 'geoGente' | 
  'grupoFlujo' | 'idEn' | 'lat0' | 'lon0' | 'perfil' | 'mLat' | 'mLon' | 'mallasGente' | 'matAutos' | 'matGente' | 
  'pesoBorde' | 'piezas' | 'rasante' | 'sitios' | 'viasMeta'>;

/**
 * T19 · Tráfico y gente: la flota por la red vial (con el aforo del peaje y las rutas veredales), los peatones, y la capa de flujo del peaje.
 */
export class CapaTrafico {
  constructor(private readonly c: EntornoTrafico) {}

  private calzadas: Calzada[] = [];
  /** Objetos de trabajo de los animadores de gente y tráfico: se reutilizan en cada cuadro para no generar basura. */
  private readonly tmpGente = {
    m4: new THREE.Matrix4(), q: new THREE.Quaternion(), pos: new THREE.Vector3(), escala: new THREE.Vector3(),
    arriba: new THREE.Vector3(0, 1, 0), adelante: new THREE.Vector3(0, 0, 1), derecha: new THREE.Vector3(1, 0, 0),
    tinte: new THREE.Color(), ladeo: new THREE.Quaternion(),
  };
  private readonly cuentaGente: number[] = [];
  private readonly tmpTrafico = {
    m4: new THREE.Matrix4(), q: new THREE.Quaternion(), qz: new THREE.Quaternion(),
    arriba: new THREE.Vector3(0, 1, 0), lateral: new THREE.Vector3(0, 0, 1), pos: new THREE.Vector3(), escala: new THREE.Vector3(1, 1, 1),
  };
  private aristas: Arista[] = [];
  private nodos = new Map<string, number[]>();
  private posesFlota: Float32Array[] = [];
  private coloresFlota: (Float32Array | null)[] = [];
  private radioFlota: number[] = [];
  private readonly conoTrafico = { cono: new THREE.Frustum(), m: new THREE.Matrix4(), esfera: new THREE.Sphere() };
  /** por tipo de FLOTA: las aristas de la red del pueblo por donde puede circular */
  private viasPermitidas: number[][] = [];
  private gente: Peaton[] = [];
  private gentePintada = false;
  private traficoVisible = true;

  /**
   * Tráfico: autos de colores que circulan por las vías principales y, en el pueblo, por todas sus calles.
   *  - Doble calzada: tramos de vía principal con otro tramo paralelo en sentido contrario (OSM dibuja cada calzada en su
   *    sentido de marcha). Fuera del pueblo los autos dan vueltas por cada calzada, uno cada ~200 m, en tres carriles.
   *  - Pueblo: en un radio alrededor de Girardota las vías forman una red (se parten en los puntos que comparten). Cada
   *    auto avanza por una arista y, al llegar a un cruce, elige por dónde seguir; en la doble calzada solo en su sentido,
   *    y en las demás vías en ambos, por el carril derecho. Así entran desde la autopista y recorren las calles.
   * Los vehículos son los modelos del catálogo (auto, taxi, campero FJ, bus y camión con tráiler), repartidos entre los autos
   * de siempre: el camión solo va por vías principales, el FJ solo por veredas y el resto por cualquier vía. Cada tipo va en
   * mallas instanciadas propias.
   *
   * T42 · Con `ceder` (se arma con el mapa ya en pantalla, al acercarse) va por tandas de pocos milisegundos para que la cámara
   * no se quede quieta; sin él no suelta el hilo (modo ?tiles=0, detrás del cargador). Los animadores no ven nada a medias:
   * el tráfico espera a `flota` y la gente se llena de una sola vez en construirGente.
   */
  async construirTrafico(vias: Compacto, ceder?: () => Promise<boolean>): Promise<void> {
    let desde = performance.now();
    /** suelta el hilo si la tanda ya duró; true: el mapa se cerró entretanto */
    const pausa = async (): Promise<boolean> => {
      if (performance.now() - desde < TANDA_MS) return false;
      const cerrado = await ceder!();
      desde = performance.now();
      return cerrado;
    };
    type Muestra = { x: number; z: number; tx: number; tz: number; p: number };
    const polis: [number, number][][] = [];
    const locales: [number, number][][] = [];
    const capaDe = new Map<[number, number][], number>();       // nivel OSM (0 a nivel, 1 sobre un puente) de cada polilínea
    if (this.c.rasante) {
      // con rasante, el tráfico va por el mismo eje suavizado y partido en los cruces en T que dibujan las cintas
      for (const t of this.c.rasante.tramos) {
        if (t.clase > 1 || t.x.length < 2) continue;
        const l = t.x.map((x, i) => [x, t.z[i]] as [number, number]);
        capaDe.set(l, t.capa);
        (t.clase === 0 ? polis : locales).push(l);
      }
    } else for (const [idx, v] of vias.v!.entries()) {
      if (v[0] > 1) continue;
      const l = this.c.desdeDeltas(v, vias.k, 1).map(q => [this.c.aX(q[0]), this.c.aZ(q[1])] as [number, number]);
      if (l.length < 2) continue;
      capaDe.set(l, this.c.viasMeta?.v[idx]?.[4] ?? 0);
      (v[0] === 0 ? polis : locales).push(l);
    }
    // muestras cada ~30 m con su tangente, agrupadas en celdas de 100 m
    const celdas = new Map<number, Muestra[]>();
    const porPoli: Muestra[][] = polis.map(() => []);
    const clave = (x: number, z: number) => Math.floor(x / 100) * 100003 + Math.floor(z / 100);
    polis.forEach((l, p) => {
      for (let i = 1; i < l.length; i++) {
        const dx = l[i][0] - l[i - 1][0], dz = l[i][1] - l[i - 1][1], largo = Math.hypot(dx, dz);
        if (largo < 1e-6) continue;
        const n = Math.max(1, Math.ceil(largo / 30));
        for (let j = 0; j < n; j++) {
          const m: Muestra = { x: l[i - 1][0] + dx * j / n, z: l[i - 1][1] + dz * j / n, tx: dx / largo, tz: dz / largo, p };
          porPoli[p].push(m);
          const k = clave(m.x, m.z);
          (celdas.get(k) ?? celdas.set(k, []).get(k)!).push(m);
        }
      }
    });
    // doble calzada = la mayor parte del tramo tiene vecino a 6–80 m en sentido contrario
    const dobles = new Set<number>();
    porPoli.forEach((ms, p) => {
      if (ms.length < 8) return;
      let hits = 0;
      for (const m of ms) {
        const ci = Math.floor(m.x / 100), cj = Math.floor(m.z / 100);
        let hay = false;
        for (let di = -1; di <= 1 && !hay; di++) {
          for (let dj = -1; dj <= 1 && !hay; dj++) {
            for (const o of celdas.get((ci + di) * 100003 + cj + dj) ?? []) {
              if (o.p === p) continue;
              const d = Math.hypot(o.x - m.x, o.z - m.z);
              if (d >= 6 && d <= 80 && m.tx * o.tx + m.tz * o.tz < -0.6) { hay = true; break; }
            }
          }
        }
        if (hay) hits++;
      }
      if (hits / ms.length > 0.5) dobles.add(p);
    });

    /** Una polilínea densificada (un punto cada ~15 m) con la altura de la vía en cada uno. */
    const densificar = (l: [number, number][], capa = 0) => {
      const x: number[] = [], z: number[] = [], y: number[] = [], cum: number[] = [];
      let recorrido = 0;
      const enTablero: ReturnType<typeof this.c.capaVias.tableroEn>[] = [];
      const agregar = (px: number, pz: number, tablero: (typeof enTablero)[number]) => {
        enTablero.push(tablero);
        if (x.length) recorrido += Math.hypot(px - x[x.length - 1], pz - z[z.length - 1]);
        x.push(px); z.push(pz); y.push(tablero?.y ?? this.c.capaVias.calzadaXZ(px, pz, capa)); cum.push(recorrido);
      };
      for (let i = 1; i < l.length; i++) {
        const [ax, az] = l[i - 1], ux = l[i][0] - ax, uz = l[i][1] - az, L = Math.hypot(ux, uz) || 1;
        const tablero = (t: number) => this.c.capaVias.tableroEn(ax + ux * t, az + uz * t, ux / L, uz / L, 3, capa);
        let n = Math.max(1, Math.ceil(L / 15));
        // sobre un puente se va por su tablero, que sube y baja: puntos cada ~4 m
        for (let j = 0; j <= 2 * n; j++) if (tablero(j / (2 * n))) { n = Math.max(1, Math.ceil(L / 4)); break; }
        for (let j = i === 1 ? 0 : 1; j <= n; j++) agregar(ax + ux * j / n, az + uz * j / n, tablero(j / n));
      }
      const c: Calzada = { x, z, y, cum, largo: recorrido };
      if (this.c.rasante) {
        // anchos por punto: los carriles y las aceras se acomodan a la calle angosta
        c.lp = []; c.ln = []; c.ap = []; c.an = [];
        for (let i = 0; i < x.length; i++) {
          const a = Math.max(0, i - 1), b = Math.min(x.length - 1, i + 1), L = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
          const w = this.c.rasante.anchos(x[i], z[i], (x[b] - x[a]) / L, (z[b] - z[a]) / L, capa);
          const p = enTablero[i];
          if (p) { c.lp.push(p.media); c.ln.push(p.media); c.ap.push(2 * p.pasoIzq - p.media); c.an.push(2 * p.pasoDer - p.media); continue; }
          c.lp.push(w?.[0] ?? Infinity); c.ln.push(w?.[1] ?? Infinity); c.ap.push(w?.[2] ?? Infinity); c.an.push(w?.[3] ?? Infinity);
        }
      }
      return c;
    };

    // ── red del pueblo ──
    const centro = this.c.capaCamara.centroDe('Girardota') ?? { x: 0, z: 0 };
    const enPueblo = (l: [number, number][]) => l.some(q => Math.hypot(q[0] - centro.x, q[1] - centro.z) < RADIO_PUEBLO);
    const red: { l: [number, number][]; unico: boolean; vf: number; poli: number }[] = [];
    polis.forEach((l, p) => { if (enPueblo(l)) red.push({ l, unico: dobles.has(p), vf: 1, poli: p }); });
    for (const l of locales) if (enPueblo(l)) red.push({ l, unico: false, vf: 0.55, poli: -1 });
    const llave = (q: [number, number]) => `${Math.round(q[0])},${Math.round(q[1])}`;
    const uso = new Map<string, number>();
    for (const r of red) for (const q of r.l) uso.set(llave(q), (uso.get(llave(q)) ?? 0) + 1);
    // cada vía se parte en los vértices que comparten con otra (los cruces) y en sus extremos
    for (const r of red) {
      if (ceder && await pausa()) return;
      let desde = 0;
      for (let i = 1; i < r.l.length; i++) {
        if (i < r.l.length - 1 && (uso.get(llave(r.l[i])) ?? 0) < 2) continue;
        const tramo = r.l.slice(desde, i + 1);
        desde = i;
        if (tramo.length < 2) continue;
        const d = densificar(tramo, capaDe.get(r.l) ?? 0);
        if (d.largo < 5) continue;
        const idx = this.aristas.length;
        const ini = llave(tramo[0]), fin = llave(tramo[tramo.length - 1]);
        const mitad = d.x.length >> 1;
        this.aristas.push({ ...d, unico: r.unico, vf: r.vf, ini, fin, rural: this.esRural(d.x[mitad], d.z[mitad]) });
        for (const k of new Set([ini, fin])) (this.nodos.get(k) ?? this.nodos.set(k, []).get(k)!).push(idx);
      }
    }

    if (ceder && await pausa()) return;
    this.construirGente();
    if (ceder && await pausa()) return;

    // ── autos ──
    const rnd = mulberry32(900);
    const porTipo = FLOTA.map(() => 0);
    /** Tipo de vehículo para una vía: el camión solo en principales y el FJ solo en veredas; el resto va por cualquiera. */
    const elegir = (principal: boolean, rural: boolean): number => {
      let r = rnd();
      for (const [t, p] of MEZCLA_FLOTA) {
        if (((t === CAMION || t === BUS) && !principal) || (t === FJ && !rural)) continue;
        if (r < p) return t;
        r -= p;
      }
      return AUTO;
    };
    // fuera del pueblo, las calzadas dobles dan vueltas por su propio tramo (todas son vías principales)
    const enRed = new Set(red.filter(r => r.poli >= 0).map(r => r.poli));
    for (const p of dobles) {
      if (ceder && await pausa()) return;
      if (enRed.has(p)) continue;
      const d = densificar(polis[p], capaDe.get(polis[p]) ?? 0);
      if (d.largo < 150) continue;
      this.calzadas.push(d);
      // el FJ solo la recorre si casi todo su trazado pasa por veredas
      let veredales = 0;
      for (let i = 0; i < d.x.length; i += 4) if (this.esRural(d.x[i], d.z[i])) veredales++;
      const rural = veredales / Math.ceil(d.x.length / 4) > 0.7;
      const n = Math.max(1, Math.round(d.largo / (TRAFICO_ESPACIO * this.c.perfil.factorTrafico)));
      for (let a = 0; a < n; a++) {
        const tipo = elegir(true, rural);
        this.c.autos.push({
          calzada: this.calzadas.length - 1, s: rnd() * d.largo, i: 0,
          v: TRAFICO_VELOCIDAD[0] + rnd() * (TRAFICO_VELOCIDAD[1] - TRAFICO_VELOCIDAD[0]),
          carril: CARRILES_UNICO[Math.floor(rnd() * 2)], tipo, k: porTipo[tipo]++,
        });
      }
    }
    this.viasPermitidas = FLOTA.map((_, t) => this.aristas.flatMap((e, i) => this.admite(t, e) ? [i] : []));
    // en el pueblo, autos repartidos por las aristas según su largo
    const total = this.aristas.reduce((t, e) => t + e.largo, 0);
    const nRed = Math.round(total / (TRAFICO_ESPACIO_PUEBLO * this.c.perfil.factorTrafico));
    const acumulado: number[] = [];
    this.aristas.reduce((t, e, i) => (acumulado[i] = t + e.largo), 0);
    for (let a = 0; a < nRed; a++) {
      const q = rnd() * total;
      const arista = Math.max(0, acumulado.findIndex(c => c >= q));
      const e = this.aristas[arista];
      const tipo = elegir(e.vf === 1, e.rural);
      this.c.autosRed.push({
        arista, s: rnd() * e.largo, i: 0, dir: e.unico || rnd() < 0.5 ? 1 : -1,
        v: TRAFICO_VELOCIDAD[0] + rnd() * (TRAFICO_VELOCIDAD[1] - TRAFICO_VELOCIDAD[0]), carril: CARRILES_UNICO[Math.floor(rnd() * 2)],
        tipo, k: porTipo[tipo]++,
      });
    }
    if (await this.crearRutasVeredales(rnd, porTipo, ceder && pausa)) return;
    if (ceder && await pausa()) return;
    if (!this.c.autos.length && !this.c.autosRed.length) return;

    // un juego de mallas instanciadas por tipo de vehículo, con los modelos del catálogo (color por vértice); en el auto,
    // la carrocería es una malla aparte que toma el color de cada auto
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
    this.c.matAutos = [material];
    this.c.geoAutos = [];
    const color = new THREE.Color();
    this.c.flotaSimple = [];
    this.posesFlota = [];
    this.coloresFlota = [];
    this.radioFlota = [];
    this.c.flota = FLOTA.map((nombre, t) => {
      const cuenta = porTipo[t];
      if (!cuenta) return [];
      const piezas = modelarEquipamiento('vehiculos', 'Vehículo', nombre, () => 0.5).piezas;
      const tinta = t === AUTO ? COLOR_CARROCERIA_AUTO : t === FJ ? COLOR_CARROCERIA_FJ : '';
      const paleta = t === FJ ? COLORES_RURALES : COLORES_AUTOS;
      const pintadas = tinta ? piezas.filter(p => p.color === tinta).map(p => ({ ...p, color: '#ffffff' })) : [];
      const fijas = tinta ? piezas.filter(p => p.color !== tinta) : piezas;
      // color de la caja lejana (T14): el de la carrocería si se pinta; si no, el de la pieza más grande (furgón, bus, taxi)
      let dominante = '#ffffff', mayor = -1;
      if (!tinta) for (const p of fijas) {
        p.g.computeBoundingBox();
        const v = p.g.boundingBox!.getSize(this.tmpTrafico.pos);
        if (v.x * v.y * v.z > mayor) { mayor = v.x * v.y * v.z; dominante = p.color; }
      }
      const caja = new THREE.Box3();
      const mallas = [pintadas, fijas].flatMap(grupo => {
        const g = fusionarColoreado(grupo);
        if (!g) return [];
        this.c.geoAutos.push(g);
        g.computeBoundingBox();
        caja.union(g.boundingBox!);
        const malla = new THREE.InstancedMesh(g, material, cuenta);
        malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        malla.frustumCulled = false;
        if (grupo === pintadas) {
          for (let i = 0; i < cuenta; i++) malla.setColorAt(i, color.set(paleta[Math.floor(rnd() * paleta.length)]));
          malla.instanceColor!.setUsage(THREE.DynamicDrawUsage);
        }
        this.c.enCapa('tráfico/vehículos', malla);
        return [malla];
      });
      // las piezas de un vehículo comparten sus matrices; el color de cada auto (la carrocería pintada es la primera malla)
      // queda aparte, porque al repartirlos por distancia cambian de casilla
      for (const m of mallas.slice(1)) m.instanceMatrix = mallas[0].instanceMatrix;
      const colores = mallas[0]?.instanceColor ? (mallas[0].instanceColor.array as Float32Array).slice() : null;
      const tam = caja.getSize(new THREE.Vector3()), centro = caja.getCenter(new THREE.Vector3());
      const geo = new THREE.BoxGeometry(tam.x, tam.y, tam.z).translate(centro.x, centro.y, centro.z).toNonIndexed();
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
      color.set(dominante);
      const nv = geo.getAttribute('position').count, col = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) col.set([color.r, color.g, color.b], i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.c.geoAutos.push(geo);
      const simple = new THREE.InstancedMesh(geo, material, cuenta);
      simple.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      simple.frustumCulled = false;
      if (colores) {
        simple.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cuenta * 3), 3);
        simple.instanceColor.setUsage(THREE.DynamicDrawUsage);
      }
      simple.count = 0;
      this.c.enCapa('tráfico/vehículos lejanos', simple);
      this.c.flotaSimple[t] = simple;
      this.posesFlota[t] = new Float32Array(cuenta * 16);
      this.coloresFlota[t] = colores;
      this.radioFlota[t] = caja.getBoundingSphere(new THREE.Sphere()).radius;
      return mallas;
    });
    this.animarTrafico(0);
  }

  /**
   * Reparte la gente por las aceras de la red del pueblo (menos la doble calzada), unas 60 m de vía por persona, con un tope.
   * Cada tipo de persona va en una malla instanciada propia; `animarGente` solo llena las de la zona que se mira.
   */
  private construirGente(): void {
    const aceras = this.aristas.flatMap((e, i) => e.unico ? [] : [i]);
    if (!aceras.length || new URLSearchParams(location.search).has('singente')) return;   // ?singente: para medir el costo de la gente
    const rnd = mulberry32(1700);
    const total = aceras.reduce((t, i) => t + this.aristas[i].largo, 0);
    const acumulado: number[] = [];
    aceras.reduce((t, i, k) => (acumulado[k] = t + this.aristas[i].largo), 0);
    const porTipo = GENTE.map(() => 0);
    for (let a = 0, n = Math.min(GENTE_MAX, Math.round(total / (GENTE_ESPACIO * this.c.perfil.factorTrafico))); a < n; a++) {
      const q = rnd() * total;
      const arista = aceras[Math.max(0, acumulado.findIndex(c => c >= q))];
      const e = this.aristas[arista];
      let r = rnd(), tipo = HOMBRE;
      for (const [t, p] of MEZCLA_GENTE) {
        if (r < p) { tipo = t; break; }
        r -= p;
      }
      porTipo[tipo]++;
      this.gente.push({
        arista, s: rnd() * e.largo, i: 0, dir: rnd() < 0.5 ? 1 : -1,
        v: GENTE_VELOCIDAD[0] + rnd() * (GENTE_VELOCIDAD[1] - GENTE_VELOCIDAD[0]),
        lado: (rnd() < 0.5 ? -1 : 1) * GENTE_ACERA[e.vf < 1 ? 1 : 0],
        tipo, tinte: Math.floor(rnd() * TINTES_GENTE.length), fase: rnd() * Math.PI * 2,
      });
    }
    // concentración de gente en los sitios con «gente» (la plaza de mercado, las centrales de transporte): recorre las aceras vecinas sin alejarse de ellas
    const campesino = GENTE.indexOf('Campesino');
    for (const f of this.c.sitios.fijos.values()) {
      const cuantos = f.gente;
      if (!cuantos) continue;
      const fx = this.c.aX(f.lng), fz = this.c.aZ(f.lat);
      const cerca: [number, number][] = [];
      for (const i of aceras) {
        const e = this.aristas[i];
        let m = Infinity, kq = 0;
        for (let q = 0; q < e.x.length; q++) { const d = Math.hypot(e.x[q] - fx, e.z[q] - fz); if (d < m) { m = d; kq = q; } }
        if (m < 55) cerca.push([i, e.cum[kq]]);
      }
      for (let a = 0; cerca.length && a < cuantos; a++) {
        const [arista, s0] = cerca[Math.floor(rnd() * cerca.length)], e = this.aristas[arista];
        let r = rnd(), tipo = r < 0.4 && campesino >= 0 ? campesino : HOMBRE;
        if (tipo === HOMBRE) for (const [t, p] of MEZCLA_GENTE) { if (r < p) { tipo = t; break; } r -= p; }
        porTipo[tipo]++;
        this.gente.push({
          ancla: true, arista, s: Math.min(e.largo, Math.max(0, s0 + (rnd() - 0.5) * 40)), i: 0, dir: rnd() < 0.5 ? 1 : -1,
          v: (GENTE_VELOCIDAD[0] + rnd() * (GENTE_VELOCIDAD[1] - GENTE_VELOCIDAD[0])) * 0.6,
          lado: (rnd() < 0.5 ? -1 : 1) * GENTE_ACERA[e.vf < 1 ? 1 : 0],
          tipo, tinte: Math.floor(rnd() * TINTES_GENTE.length), fase: rnd() * Math.PI * 2,
        });
      }
    }
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    this.c.matGente = material;
    // piernas y brazos se balancean en el vértice (atributo `miembro` del modelo, fase por persona): la GPU lo hace gratis
    material.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 miembro;
          attribute float aFase;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          if (miembro.x != 0.0) {
            float angN = miembro.x * sin(aFase) * miembro.z, cN = cos(angN), sN = sin(angN);
            objectNormal = vec3(objectNormal.x, objectNormal.y * cN - objectNormal.z * sN, objectNormal.y * sN + objectNormal.z * cN);
          }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (miembro.x != 0.0) {
            float ang = miembro.x * sin(aFase) * miembro.z, c = cos(ang), s = sin(ang), dy = transformed.y - miembro.y;
            transformed.y = miembro.y + dy * c - transformed.z * s;
            transformed.z = dy * s + transformed.z * c;
          }`);
    };
    this.c.mallasGente = GENTE.map((nombre, t) => {
      const g = porTipo[t] ? fusionarColoreado(modelarEquipamiento('gente', 'Persona', nombre, () => 0.5).piezas) : null;
      if (!g) return null;
      this.c.geoGente.push(g);
      g.setAttribute('aFase', new THREE.InstancedBufferAttribute(new Float32Array(porTipo[t]), 1).setUsage(THREE.DynamicDrawUsage));
      const malla = new THREE.InstancedMesh(g, material, porTipo[t]);
      malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      malla.setColorAt(0, new THREE.Color('#ffffff'));
      malla.frustumCulled = false;
      malla.count = 0;
      this.c.enCapa('gente/peatones', malla);
      return malla;
    });
  }

  /**
   * Camina a la gente por las aceras y pinta solo la que está dentro de GENTE_RADIO del punto que se mira (al borde del radio
   * se encoge hasta desaparecer). Si la cámara está lejos de ese punto no se mueve ni se pinta a nadie.
   */
  animarGente(dt: number): void {
    if (!this.gente.length) return;
    const centro = this.c.controles.target;
    if (this.c.camara.position.distanceTo(centro) > GENTE_DISTANCIA_MAX) {
      if (this.gentePintada) for (const m of this.c.mallasGente) if (m) m.count = 0;
      this.gentePintada = false;
      return;
    }
    this.gentePintada = true;
    const { m4, q, pos, escala, arriba, adelante, derecha, tinte, ladeo } = this.tmpGente;
    escala.set(0, 0, 0);
    const cuenta = this.cuentaGente;
    cuenta.length = this.c.mallasGente.length;
    cuenta.fill(0);
    const borde = GENTE_RADIO * 0.25, t = performance.now() / 1000;
    for (const a of this.gente) {
      let e = this.aristas[a.arista];
      a.s += a.dir * a.v * dt;
      if (a.s > e.largo || a.s < 0) {
        // llegó a un cruce: sigue por cualquier acera que salga de él, o da la vuelta si no hay
        const nodo = a.s > e.largo ? e.fin : e.ini;
        const opciones: [number, 1 | -1][] = [];
        for (const j of this.nodos.get(nodo) ?? []) {
          const o = this.aristas[j];
          if (j === a.arista || o.unico) continue;
          if (o.ini === nodo) opciones.push([j, 1]);
          if (o.fin === nodo) opciones.push([j, -1]);
        }
        if (opciones.length && !a.ancla) {
          const [j, d] = opciones[Math.floor(Math.random() * opciones.length)];
          a.arista = j;
          a.dir = d;
          a.s = d > 0 ? 0 : this.aristas[j].largo;
          a.i = 0;
          e = this.aristas[j];
        } else {
          a.dir = a.dir > 0 ? -1 : 1;
          a.s = Math.min(e.largo, Math.max(0, a.s));
        }
      }
      let i = a.i;
      while (i > 0 && a.s < e.cum[i]) i--;
      while (i < e.cum.length - 2 && a.s > e.cum[i + 1]) i++;
      a.i = i;
      const seg = e.cum[i + 1] - e.cum[i] || 1, k = Math.min(1, Math.max(0, (a.s - e.cum[i]) / seg));
      const tx = a.dir * (e.x[i + 1] - e.x[i]) / seg, tz = a.dir * (e.z[i + 1] - e.z[i]) / seg;
      // con rasante, camina por la mitad de la acera de su lado (la que cabe entre la calzada y la fachada), un bordillo más arriba
      let lado = a.lado, sobre = 0;
      if (e.lp) {
        const izq = a.lado * a.dir > 0, w = izq ? e.lp[i] : e.ln![i], ac = izq ? e.ap![i] : e.an![i];
        if (Number.isFinite(w) && Number.isFinite(ac)) { lado = Math.sign(a.lado) * (w + ac) / 2; sobre = this.c.rasante!.bordillo; }
      }
      const x = e.x[i] + (e.x[i + 1] - e.x[i]) * k - tz * lado, z = e.z[i] + (e.z[i + 1] - e.z[i]) * k + tx * lado;
      const dx = x - centro.x, dz = z - centro.z, d2 = dx * dx + dz * dz;
      if (d2 > GENTE_RADIO * GENTE_RADIO) continue;
      let y = e.y[i] + (e.y[i + 1] - e.y[i]) * k + sobre;
      const lon = this.c.lon0 + x / this.c.mLon, lat = this.c.lat0 - z / this.c.mLat, id = this.c.idEn(lon, lat);
      if (id >= 0 && this.c.alzado[id] > 0.5) y += this.c.alzado[id] * this.c.pesoBorde(lon, lat, id);
      // el paso: rebote al apoyar cada pie y tumbo de lado a lado, sin animar piernas (solo cambia la matriz de la instancia)
      const fase = t * a.v * 0.9 + a.fase, tumbo = Math.sin(fase);
      y += Math.abs(tumbo) * 0.04 * ESCALA_ACTIVOS;
      const tam = GENTE_ESCALA * Math.min(1, (GENTE_RADIO - Math.sqrt(d2)) / borde);
      q.setFromAxisAngle(arriba, Math.atan2(tx, tz));
      q.multiply(ladeo.setFromAxisAngle(adelante, tumbo * GENTE_TUMBO));
      q.multiply(ladeo.setFromAxisAngle(derecha, Math.abs(Math.cos(fase)) * GENTE_CABECEO));
      m4.compose(pos.set(x, y, z), q, escala.set(tam, tam, tam));
      const malla = this.c.mallasGente[a.tipo]!, n = cuenta[a.tipo]++;
      malla.setMatrixAt(n, m4);
      malla.setColorAt(n, tinte.set(TINTES_GENTE[a.tinte]));
      (malla.geometry.getAttribute('aFase') as THREE.InstancedBufferAttribute).setX(n, fase);
    }
    this.c.mallasGente.forEach((m, k) => {
      if (!m) return;
      m.count = cuenta[k];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.geometry.getAttribute('aFase').needsUpdate = true;
    });
  }

  private centrales: { x: number; z: number; nodo: string }[] = [];
  private destinosVeredales: string[] = [];
  private proximoDestino = 0;

  /** Cruce de la red más cercano a un punto. */
  private cruceCerca(x: number, z: number): string {
    let mejor = '', d2 = Infinity;
    for (const e of this.aristas) for (const [k, i] of [[e.ini, 0], [e.fin, e.x.length - 1]] as [string, number][]) {
      const d = (e.x[i] - x) ** 2 + (e.z[i] - z) ** 2;
      if (d < d2) { d2 = d; mejor = k; }
    }
    return mejor;
  }

  /** Camino más corto (por largo de vía) entre dos cruces, respetando las vías de un solo sentido; null si no hay. */
  private rutaEntre(desde: string, hasta: string): [number, 1 | -1][] | null {
    if (desde === hasta) return [];
    const dist = new Map<string, number>([[desde, 0]]), previo = new Map<string, [string, number, 1 | -1]>();
    const abiertos = new Set<string>([desde]), hechos = new Set<string>();
    while (abiertos.size) {
      let n = '', dn = Infinity;
      for (const k of abiertos) { const d = dist.get(k)!; if (d < dn) { dn = d; n = k; } }
      if (n === hasta) break;
      abiertos.delete(n);
      hechos.add(n);
      for (const j of this.nodos.get(n) ?? []) {
        const o = this.aristas[j];
        const pasos: [string, 1 | -1][] = [];
        if (o.ini === n) pasos.push([o.fin, 1]);
        if (o.fin === n && !o.unico) pasos.push([o.ini, -1]);
        for (const [m, d] of pasos) {
          if (hechos.has(m)) continue;
          const nd = dn + o.largo;
          if (nd < (dist.get(m) ?? Infinity)) { dist.set(m, nd); previo.set(m, [n, j, d]); abiertos.add(m); }
        }
      }
    }
    if (!previo.has(hasta)) return null;
    const ruta: [number, 1 | -1][] = [];
    for (let k = hasta; k !== desde;) { const [p, j, d] = previo.get(k)!; ruta.unshift([j, d]); k = p; }
    return ruta;
  }

  /** Al terminar su trayecto: el campero que llegó a una vereda vuelve a su central y el que llegó a la central sale hacia otra vereda. */
  private siguienteTramo(a: AutoRed, nodo: string): [number, 1 | -1] | undefined {
    const base = this.centrales[a.central ?? 0]?.nodo;
    let ruta: [number, 1 | -1][] | null = null;
    if (a.ida && base) { a.ida = false; ruta = this.rutaEntre(nodo, base); }
    else if (this.destinosVeredales.length) {
      a.ida = true;
      for (let i = 0; i < 4 && !ruta; i++) ruta = this.rutaEntre(nodo, this.destinosVeredales[this.proximoDestino++ % this.destinosVeredales.length]);
    }
    a.ruta = ruta ?? undefined;
    return a.ruta?.shift();
  }

  /**
   * Camperos de ruta: salen de las centrales de transporte veredal (los sitios con «rutasVeredales») hacia una vereda tras otra, por el
   * camino más corto de la red, y regresan. Cada vereda con vías es un destino; se reparten de a una por viaje.
   */
  private async crearRutasVeredales(rnd: () => number, porTipo: number[], pausa?: () => Promise<boolean>): Promise<boolean> {
    const sitios = [...this.c.sitios.fijos.values()].filter(f => f.rutasVeredales).map(f => ({ x: this.c.aX(f.lng), z: this.c.aZ(f.lat) }));
    if (!sitios.length || !this.aristas.length) return false;
    const porVereda = new Map<number, string[]>();
    for (const e of this.aristas) {
      if (!e.rural || e.largo < 40) continue;
      const m = e.x.length >> 1, id = this.c.idEn(this.c.lon0 + e.x[m] / this.c.mLon, this.c.lat0 - e.z[m] / this.c.mLat);
      if (id >= 0) (porVereda.get(id) ?? porVereda.set(id, []).get(id)!).push(e.fin);
    }
    const destinos = [...porVereda.values()].map(l => l[Math.floor(rnd() * l.length)]);
    for (let i = destinos.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [destinos[i], destinos[j]] = [destinos[j], destinos[i]]; }
    this.destinosVeredales = destinos;
    this.centrales = sitios.map(c => ({ ...c, nodo: this.cruceCerca(c.x, c.z) }));
    let salieron = 0;
    for (const [central, c] of this.centrales.entries()) {
      const salidas = (this.nodos.get(c.nodo) ?? []).filter(j => this.aristas[j].ini === c.nodo || !this.aristas[j].unico);
      for (let n = 0; salidas.length && n < CAMPEROS_POR_CENTRAL; n++) {
        if (pausa && await pausa()) return true;
        const j = salidas[n % salidas.length], o = this.aristas[j], dir: 1 | -1 = o.ini === c.nodo ? 1 : -1;
        const t = 6 + rnd() * Math.min(o.largo * 0.7, 70);
        const ruta = this.rutaEntre(dir > 0 ? o.fin : o.ini, destinos[this.proximoDestino++ % Math.max(1, destinos.length)] ?? c.nodo);
        if (!ruta) continue;
        this.c.autosRed.push({
          arista: j, s: dir > 0 ? Math.min(t, o.largo) : Math.max(0, o.largo - t), i: 0, dir,
          v: TRAFICO_VELOCIDAD[0] + rnd() * (TRAFICO_VELOCIDAD[1] - TRAFICO_VELOCIDAD[0]), carril: CARRILES_UNICO[Math.floor(rnd() * 2)],
          tipo: FJ, k: porTipo[FJ]++, ruta, central, ida: true,
        });
        salieron++;
      }
    }
    if (isDevMode()) console.info(`[mapa3d] camperos de ruta: ${salieron} en ${this.centrales.length} centrales, ${destinos.length} veredas de destino`);
    return false;
  }

  /** Si un vehículo de ese tipo puede circular por la vía: el camión solo en principales y el FJ solo en veredas. */
  private admite(tipo: number, e: Arista): boolean {
    return tipo === CAMION || tipo === BUS ? e.vf === 1 : tipo === FJ ? e.rural : true;
  }

  /** Si el punto cae en una vereda (no en una cabecera, centro poblado, caserío ni inspección). */
  private esRural(x: number, z: number): boolean {
    const id = this.c.idEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
    return id >= 0 && (this.c.piezas[id].zona.t ?? 'VE') === 'VE';
  }

  animarTrafico(dt: number): void {
    if (!this.c.flota.length) return;
    // de lejos los autos miden menos de un píxel: se apagan y se congela su recorrido (al acercarse siguen donde iban)
    const visible = this.c.conduciendo() || this.c.camara.position.distanceTo(this.c.controles.target) < TRAFICO_DISTANCIA_MAX;
    if (visible !== this.traficoVisible) {
      this.traficoVisible = visible;
      for (const m of [...this.c.flota.flat(), ...this.c.flotaSimple]) if (m) m.visible = visible;
    }
    if (!visible) return;
    const { m4, q, qz, arriba, lateral, pos, escala } = this.tmpTrafico;
    escala.set(1, 1, 1);
    /**
     * Coloca el auto n sobre la polilínea `c` a `s` metros, mirando en el sentido `dir`, a `carril` metros a su derecha.
     * La pose real sigue a la del trazado con un retraso corto: así los giros en los cruces, el cambio de carril y la vuelta
     * en U salen como arcos y no como quiebres, y el auto mira hacia donde de verdad se mueve.
     */
    const colocar = (a: PoseAuto, tipo: number, n: number, c: Pick<Calzada, 'x' | 'z' | 'y' | 'cum' | 'lp' | 'ln'>, indice: number, s: number, dir: number, carril: number): number => {
      let i = indice;
      while (i > 0 && s < c.cum[i]) i--;
      while (i < c.cum.length - 2 && s > c.cum[i + 1]) i++;
      // en una calle angosta el carril se corre hacia el eje para que el carro (≈1,6 m de medio ancho a escala) no pise la acera
      if (c.lp && carril) {
        const lim = (carril * dir > 0 ? c.lp[i] : c.ln![i]) - 0.9 * ESCALA_ACTIVOS;
        carril = Math.sign(carril) * Math.max(0, Math.min(Math.abs(carril), lim));
      }
      const seg = c.cum[i + 1] - c.cum[i] || 1, t = Math.min(1, Math.max(0, (s - c.cum[i]) / seg));
      const tx = dir * (c.x[i + 1] - c.x[i]) / seg, tz = dir * (c.z[i + 1] - c.z[i]) / seg;
      const ox = c.x[i] + (c.x[i + 1] - c.x[i]) * t - tz * carril, oz = c.z[i] + (c.z[i + 1] - c.z[i]) * t + tx * carril;
      let oy = c.y[i] + (c.y[i + 1] - c.y[i]) * t;
      // si la vereda se levanta, el auto sube con ella
      const lon = this.c.lon0 + ox / this.c.mLon, lat = this.c.lat0 - oz / this.c.mLat, id = this.c.idEn(lon, lat);
      if (id >= 0 && this.c.alzado[id] > 0.5) oy += this.c.alzado[id] * this.c.pesoBorde(lon, lat, id);
      const yawVia = Math.atan2(-tz, tx);
      let x = ox, z = oz, yaw = yawVia;
      if (a.vivo && dt > 0) {
        const k = 1 - Math.exp(-dt * (6 + (a.vi ?? 0) * 0.22));
        const px = a.px!, pz = a.pz!;
        x = px + (ox - px) * k;
        z = pz + (oz - pz) * k;
        const mueve = Math.hypot(x - px, z - pz);
        // rumbo: hacia donde se mueve (si avanza) o el de la vía; se gira por el lado corto
        const objetivo = mueve > 0.02 * (a.vi ?? 1) * dt ? Math.atan2(-(z - pz), x - px) : yawVia;
        let dy = objetivo - a.yaw!;
        dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
        yaw = a.yaw! + dy * (1 - Math.exp(-dt * 12));
      }
      a.px = x; a.pz = z; a.yaw = yaw; a.vivo = true;
      q.setFromAxisAngle(arriba, yaw).multiply(qz.setFromAxisAngle(lateral, Math.atan(dir * (c.y[i + 1] - c.y[i]) / seg)));
      m4.compose(pos.set(x, oy, z), q, escala);
      m4.toArray(this.posesFlota[tipo], n * 16);
      return i;
    };
    /** Acelera o frena suavemente hacia la velocidad que pide el tramo. */
    const mover = (a: PoseAuto, objetivo: number, vmax: number): number => {
      a.vi ??= vmax;
      a.vi += Math.max(-50 * dt, Math.min(22 * dt, objetivo - a.vi));
      return a.vi;
    };

    this.c.autos.forEach(a => {
      const c = this.calzadas[a.calzada];
      a.s += mover(a, a.v, a.v) * dt;
      if (a.s >= c.largo) { a.s -= c.largo; a.i = 0; a.vivo = false; }
      a.i = colocar(a, a.tipo, a.k, c, a.i, a.s, 1, a.carril);
    });

    // cada auto de la red mira al que va adelante en su carril: si lo tiene cerca, no lo pasa por encima
    const filas = new Map<number, AutoRed[]>();
    for (const a of this.c.autosRed) {
      const e = this.aristas[a.arista];
      const carril = e.unico ? Math.round(a.carril / 8) + 1 : 3;
      const clave = a.arista * 8 + (a.dir > 0 ? 0 : 4) + carril;
      (filas.get(clave) ?? filas.set(clave, []).get(clave)!).push(a);
    }
    for (const [clave, fila] of filas) {
      const sentido = (clave & 4) ? -1 : 1;
      fila.sort((p, o) => sentido * (o.s - p.s));          // el primero es el que va más adelante
      fila.forEach((a, j) => { a.lider = j ? fila[j - 1] : undefined; });
    }

    this.c.autosRed.forEach(a => {
      let e = this.aristas[a.arista];
      // velocidad: la de la vía, más lenta al acercarse a un cruce o a un final de calle, y sin alcanzar al auto de adelante
      const aFin = a.dir > 0 ? e.largo - a.s : a.s;
      let objetivo = a.v * e.vf * (e.unico ? 1 : 0.45 + 0.55 * Math.min(1, aFin / 35));
      if (a.lider && a.lider.arista === a.arista) {
        const hueco = Math.abs(a.lider.s - a.s) - LARGO_AUTO;
        const vl = a.lider.vi ?? objetivo;
        if (hueco < 1.5 * LARGO_AUTO) objetivo = Math.min(objetivo, hueco <= 0.3 * LARGO_AUTO ? 0 : vl * Math.min(1, (hueco - 0.3 * LARGO_AUTO) / LARGO_AUTO));
      }
      a.s += a.dir * mover(a, objetivo, a.v * e.vf) * dt;
      if (a.s > e.largo || a.s < 0) {
        // llegó a un cruce: elige entre las vías que salen de él (en la doble calzada, solo en su sentido)
        const nodo = a.s > e.largo ? e.fin : e.ini;
        const paso = a.ruta ? a.ruta.shift() ?? this.siguienteTramo(a, nodo) : undefined;      // el campero de ruta sigue su trayecto
        const opciones: [number, 1 | -1][] = [];
        if (!paso) for (const j of this.nodos.get(nodo) ?? []) {
          if (j === a.arista) continue;
          const o = this.aristas[j];
          if (!this.admite(a.tipo, o)) continue;
          if (o.ini === nodo) opciones.push([j, 1]);
          if (o.fin === nodo && !o.unico) opciones.push([j, -1]);
        }
        if (paso || opciones.length) {
          const [j, d] = paso ?? opciones[Math.floor(Math.random() * opciones.length)];
          const resto = Math.abs(a.s > e.largo ? a.s - e.largo : a.s);       // lo que sobró del paso, para no perder el avance
          a.arista = j;
          a.dir = d;
          a.s = d > 0 ? Math.min(resto, this.aristas[j].largo) : Math.max(0, this.aristas[j].largo - resto);
          a.i = 0;
          a.carril = CARRILES_UNICO[Math.floor(Math.random() * 2)];
        } else if (!e.unico) {
          a.dir = a.dir > 0 ? -1 : 1;                       // calle sin salida: da la vuelta
          a.s = Math.min(e.largo, Math.max(0, a.s));
        } else {
          const lista = this.viasPermitidas[a.tipo];                    // calzada que se acaba: reaparece en otra vía permitida
          a.arista = lista[Math.floor(Math.random() * lista.length)];
          a.dir = 1;
          a.s = 0;
          a.i = 0;
          a.vivo = false;
        }
        e = this.aristas[a.arista];
      }
      // en las vías de doble sentido va por el carril derecho; en la doble calzada, en el que le tocó
      a.i = colocar(a, a.tipo, a.k, e, a.i, a.s, a.dir, e.unico ? a.carril : CARRIL_DERECHO);
    });
    this.repartirFlota();
  }

  /**
   * Detalle según la distancia (T14): cada vehículo dentro del cono de la cámara va al modelo completo si está a menos de
   * DISTANCIA_VEHICULO_SIMPLE (ajustada al tamaño en pantalla) y a la caja si está más lejos; los de fuera del cono no se
   * dibujan. Las mallas se llenan desde la primera casilla y `count` dice cuántos van; su color de carrocería los sigue.
   */
  private repartirFlota(): void {
    const cam = this.c.camara, { cono, m, esfera } = this.conoTrafico;
    cam.updateMatrixWorld();
    cono.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const lim = DISTANCIA_VEHICULO_SIMPLE * this.c.capaCamara.factorDetalle(), lim2 = lim * lim;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const subir = (a: THREE.BufferAttribute | null | undefined, n: number, ancho: number) => {
      if (!a || !n) return;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * ancho);
      a.needsUpdate = true;
    };
    this.c.flota.forEach((mallas, t) => {
      const simple = this.c.flotaSimple[t];
      if (!mallas.length || !simple) return;
      const poses = this.posesFlota[t], colores = this.coloresFlota[t], radio = this.radioFlota[t];
      const matC = mallas[0].instanceMatrix.array as Float32Array, matS = simple.instanceMatrix.array as Float32Array;
      const colC = colores ? mallas[0].instanceColor!.array as Float32Array : null;
      const colS = colores ? simple.instanceColor!.array as Float32Array : null;
      let nc = 0, ns = 0;
      for (let k = 0, total = poses.length / 16; k < total; k++) {
        const o = k * 16, x = poses[o + 12], y = poses[o + 13], z = poses[o + 14];
        esfera.center.set(x, y, z);
        esfera.radius = radio;
        if (!cono.intersectsSphere(esfera)) continue;
        const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
        if (d2 < lim2) {
          matC.set(poses.subarray(o, o + 16), nc * 16);
          if (colC) colC.set(colores!.subarray(k * 3, k * 3 + 3), nc * 3);
          nc++;
        } else {
          matS.set(poses.subarray(o, o + 16), ns * 16);
          if (colS) colS.set(colores!.subarray(k * 3, k * 3 + 3), ns * 3);
          ns++;
        }
      }
      for (const malla of mallas) {
        malla.count = nc;
        malla.visible = nc > 0;
      }
      simple.count = ns;
      simple.visible = ns > 0;
      subir(mallas[0].instanceMatrix, nc, 16);
      subir(mallas[0].instanceColor, colC ? nc : 0, 3);
      subir(simple.instanceMatrix, ns, 16);
      subir(simple.instanceColor, colS ? ns : 0, 3);
    });
  }

  construirFlujo(d: TraficoRed, p: TraficoPeaje): void {
    const PASO = 12;                                       // m entre muestras sobre la calzada
    const fmt = (n: number) => Math.round(n).toLocaleString('en-US');      // como el pipe `number` del resto de la app
    // una malla por clase: de lejos cada una engorda distinto, para que la jerarquía se lea en la vista general
    const mallas = new Map(CLASES_TRAFICO.map(c => [c.c, { pos: [] as number[], idx: [] as number[], col: [] as number[] }]));
    for (const t of d.tramos) {
      const cl = CLASES_TRAFICO.find(c => c.c === t.c) ?? CLASES_TRAFICO[CLASES_TRAFICO.length - 1];
      const color = new THREE.Color(cl.color);
      const { pos, idx, col } = mallas.get(cl.c)!;
      const pts: THREE.Vector3[] = [];
      const punto = (lo: number, la: number) => {
        const x = this.c.aX(lo), z = this.c.aZ(la);
        return new THREE.Vector3(x, this.c.capaVias.calzadaXZ(x, z) + cl.radio + 0.6, z);
      };
      for (let k = 0; k < t.g.length - 1; k++) {
        const [lo0, la0] = t.g[k], [lo1, la1] = t.g[k + 1];
        const n = Math.max(1, Math.ceil(Math.hypot((lo1 - lo0) * this.c.mLon, (la1 - la0) * this.c.mLat) / PASO));
        for (let s = 0; s < n; s++) pts.push(punto(lo0 + (lo1 - lo0) * s / n, la0 + (la1 - la0) * s / n));
      }
      pts.push(punto(...t.g[t.g.length - 1]));
      for (let k = 0; k < pts.length - 1; k++) prisma(pts[k], pts[k + 1], cl.radio, pos, idx, col, color);
      this.c.elementosFlujo.push({
        nombre: `≈ ${fmt(t.vd)} vehículos por día`,
        detalle: t.conf === 'medida'
          ? `Conteo del peaje ${p.peaje} · ANI ${d.anio} · ambas calzadas`
          : `Tráfico ${t.c} estimado · rango ${fmt(t.min)}–${fmt(t.max)} · confianza ${t.conf}${t.dc ? ' · suma de ambas calzadas' : ''}`,
        pts, radio: cl.radio,
      });
    }
    const grupo = new THREE.Group();
    // de menos a más tráfico: las cintas gruesas se pintan encima de las delgadas en los cruces
    [...CLASES_TRAFICO].reverse().forEach((cl, orden) => {
      const { pos, idx, col } = mallas.get(cl.c)!;
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const malla = new THREE.Mesh(g, engrosar(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }), cl.lejos, 30));
      malla.renderOrder = 4 + orden * 0.01;
      malla.frustumCulled = false;
      grupo.add(malla);
    });
    grupo.add(this.c.capaRedes.rotuloBarrio(`Peaje ${p.peaje} · ${fmt(p.base.tpd)} veh/día`, new THREE.Color('#d32f2f'), [p.lon, p.lat]));
    grupo.visible = true;
    this.c.grupoFlujo = grupo;
    this.c.enCapa('flujo vehicular/flujo y peaje', grupo);
  }
}
