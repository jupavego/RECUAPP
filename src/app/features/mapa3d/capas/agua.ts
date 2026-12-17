// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { CaucesPrecalculados, aplicarMovimientos, precalculoValido, topesAgua } from '../utils/cauces-cintas';
import { cedente } from '../utils/ceder';
import { mulberry32 } from '../utils/espacio-publico/espacio';
import { ANCHO_MIN_CAUCE, COLUMNAS_CAUCE, FACTOR_ANCHO_CAUCE, SOBRE_TERRENO_AGUA } from './comun';
import type { Cauces, GrupoCinta, Rio } from './tipos';
import type { CapaRelieve } from './relieve';
import type { CapaVias } from './vias';
import type { CapaIndustrias } from './industrias';
import type { CapaAmbiente } from './ambiente';
import type { CapaCamara } from './camara';
import type { CapaRedes } from './redes';
import type { CapaRotulos } from './rotulos';
import type { CapaAislamiento } from './aislamiento';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Cuánto vira el agua del Río Medellín a su color propio, #AF9447 con ondas azules (0 = azul, 1 = pleno). */
const TINTE_MEDELLIN = 1.0;
/**
 * Colores del Río Medellín según el caudal y el clima. El color general va pasando, despacio y al azar, entre los tres
 * primeros; los dos últimos son vertimientos locales que tiñen solo el tramo junto a una industria cercana al río.
 */
const COLORES_MEDELLIN = ['#A0683B', '#4A3324', '#5B7A51'];
   // terracota (caudal ordinario), café lodoso (lluvias), verde oliva (tramo alto)
const COLOR_VERTIMIENTO_TEXTIL = '#1E3F8A';
                   // azul añil
const COLOR_VERTIMIENTO_COLORANTE = '#9B2242';
                // rojo carmín
/** Segundos que tarda el río en pasar de un color al siguiente, y que se queda en cada uno. */
const CAMBIO_COLOR_RIO = 40;
const REPOSO_COLOR_RIO = 25;
/** Una industria tiñe el río si queda a menos de esto (m) de su cauce; la mancha se extiende este alcance a lo largo del río. */
const ALCANCE_CERCA_RIO = 260;
const ALCANCE_MANCHA = 230;
/** Distancia (píxeles) a la que el cursor "toca" un cauce: de lejos son líneas finísimas. */
const TOLERANCIA_CAUCE_PX = 9;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoAgua = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'aisladas' | 'alturaEn' | 'alturaXZ' | 'camara' | 'capaAislamiento' | 'capaAmbiente' | 'capaCamara' | 
  'capaIndustrias' | 'capaRedes' | 'capaRelieve' | 'capaRotulos' | 'capaVias' | 'conduciendo' | 'contenedorRotulos' | 
  'controles' | 'desdeDeltas' | 'elegida' | 'enCapa' | 'fabricas' | 'geosPajaros' | 'haloElegido' | 'haloHover' | 
  'haloSistema' | 'halosLagos' | 'idEn' | 'lat0' | 'lienzo' | 'lon0' | 'mLat' | 'mLon' | 'materialesConfluencia' | 
  'pesoBorde' | 'piezas' | 'rasante' | 'registrarCapa' | 'renderer' | 'rioElegido' | 'rioHover' | 'rioSeleccion' | 
  'rios' | 'rotuloRio' | 'seleccion' | 'sistemaHidrico' | 'teselar' | 'texturaRio' | 'texturasConfluencia' | 'tipRio' | 
  'uSinLuz' | 'ceder' | 'destruido' | 'teselarPorTramos'>;

/**
 * T19 · Ríos y cauces: la lámina de agua drapeada sobre el relieve (precálculo de T37), los halos y la selección de un río, las confluencias, el color del agua que corre y la ficha flotante del río.
 */
export class CapaAgua {
  constructor(private readonly c: EntornoAgua) {}

  /** color vivo del Río Medellín (lineal): el shader del agua lo lee cada cuadro */
  private readonly uniformsRio = {
    uRio: { value: new THREE.Color(COLORES_MEDELLIN[0]) },
    uAnil: { value: new THREE.Color(COLOR_VERTIMIENTO_TEXTIL) },
    uCarmin: { value: new THREE.Color(COLOR_VERTIMIENTO_COLORANTE) },
    uT: { value: 0 },
  };
  private colorRio = { de: 0, a: 0, t: 0 };
  private bocas: { x: number; z: number; dx: number; dz: number }[] = [];
  /** T44: las confluencias son dos mallas instanciadas (mezcla y espuma), no 2 mallas por boca: ~56 llamadas de dibujo menos */
  private confluencias: { x: number; y: number; z: number; yaw: number; largo: number; ancho: number; fase: number }[] = [];
  private espumas: THREE.InstancedMesh | null = null;
  private readonly mConf = new THREE.Matrix4();
  private readonly pConf = new THREE.Vector3();
  private readonly qConf = new THREE.Quaternion();
  private readonly eConf = new THREE.Vector3();
  private readonly ejeY = new THREE.Vector3(0, 1, 0);
  private aguaPos: THREE.BufferAttribute | null = null;
  riosConNombre(): Rio[] {
    return [...this.c.rios.values()].filter(r => !r.derivado && r.nombre !== 'Cauce sin nombre registrado').sort((a, b) => b.largo - a.largo);
  }
  private veredasDeRio = new Map<string, string[]>();
  private pantallaCauces = new Float32Array(0);

  /**
   * Ríos, quebradas y lagos. Cada cauce se dibuja con su ancho: el real que trae OpenStreetMap (Río Medellín, 30 m)
   * o el estimado por la cuenca de drenaje, multiplicado por FACTOR_ANCHO_CAUCE para que se lea a esta escala.
   * Los tramos soterrados van tenues, para que el cauce no parezca cortado donde pasa bajo una calle.
   *
   * T46 · `horneado` (modo normal, con teselas): el agua, su orilla y los tramos soterrados llegan en las teselas (scripts/
   * hornear_teselas.mjs) y aquí solo quedan los datos que la interacción necesita: los ríos seleccionables (`rios`), el eje
   * del agua (`aguaPos`, para el cursor), las confluencias y los lagos. Los halos (drapeados sobre el relieve: lo más caro)
   * se arman al terminar la carga (`completarHalos`) o en cuanto alguien toca un río, lo que llegue primero.
   */
  async construirCauces(d: Cauces, horneado = false): Promise<void> {
    const ceder = cedente();   // T46: tramos de 10 ms; era una tarea de 1,2–1,7 s en el teléfono
    const agua = this.c.capaVias.nuevoGrupo(), soterrado = this.c.capaVias.nuevoGrupo();
    let sinNombre = 0;
    const lineasMedellin: [number, number][][] = [];      // trazado (x, z) de los tramos del Medellín
    const afluentes: { p: [number, number]; ancho: number }[] = [];   // extremos de los demás cauces
    const medellin: [number, number][] = [];     // vértices de la cinta de agua que son del Río Medellín
    const entradas: [number[], boolean][] = [
      ...d.c.map(c => [c, false] as [number[], boolean]),
      ...(d.i ?? []).map(c => [c, true] as [number[], boolean]),
    ];
    // el trazado se parte cada PASO_CAUCE m: con vértices a 90 m la cinta iba recta y plana entre ellos y, donde el terreno
    // baja en medio (el corredor tallado bajo una vía, la cantera), la orilla quedaba flotando como una cuña clara
    const PASO_CAUCE = 6;
    const densa = (l: [number, number][]): [number, number][] => {
      const out: [number, number][] = [];
      for (let i = 0; i < l.length; i++) {
        if (i) {
          const [a0, a1] = l[i - 1], [b0, b1] = l[i];
          const n = Math.ceil(Math.hypot((b0 - a0) * this.c.mLon, (b1 - a1) * this.c.mLat) / PASO_CAUCE);
          for (let s = 1; s < n; s++) out.push([a0 + (b0 - a0) * s / n, a1 + (b1 - a1) * s / n]);
        }
        out.push(l[i]);
      }
      return out;
    };
    for (const [c, igac] of entradas) {
      await ceder();
      const linea = densa(this.c.desdeDeltas(c, d.k, 2));
      const visual = Math.max(ANCHO_MIN_CAUCE, c[0] * FACTOR_ANCHO_CAUCE);
      const par0 = agua.pos.length / 6;
      this.c.capaVias.agregarCinta(agua, linea, visual, visual * 1.8);
      const pares = agua.pos.length / 6 - par0;
      if (!pares) continue;
      // todos los tramos de un mismo nombre forman un solo río seleccionable
      const texto = c[1] >= 0 ? d.n[c[1]] : c[1] <= -2 ? d.d?.[-2 - c[1]] : undefined;
      const clave = c[1] >= 0 ? `n${c[1]}` : `s${sinNombre++}`;
      const xz = linea.map(q => [this.c.aX(q[0]), this.c.aZ(q[1])] as [number, number]);
      if (texto && /medell/i.test(texto)) {
        medellin.push([par0 * 2, (par0 + pares) * 2]);
        lineasMedellin.push(xz);
      } else {
        afluentes.push({ p: xz[0], ancho: c[0] }, { p: xz[xz.length - 1], ancho: c[0] });
      }
      let rio = this.c.rios.get(clave);
      if (!rio) {
        rio = { clave, nombre: texto ? this.c.capaRotulos.nombreLegible(texto) : 'Cauce sin nombre registrado', ancho: c[0], tramos: [], largo: 0, ancla: linea[0], anclaLargo: 0, igac, derivado: c[1] <= -2 };
        this.c.rios.set(clave, rio);
      }
      rio.igac = rio.igac && igac;
      const largo = linea.reduce((t, q, i) => t + (i ? Math.hypot((q[0] - linea[i - 1][0]) * this.c.mLon, (q[1] - linea[i - 1][1]) * this.c.mLat) : 0), 0);
      rio.tramos.push({ ini: par0, n: pares });
      rio.largo += largo;
      rio.ancho = Math.max(rio.ancho, c[0]);
      if (largo > rio.anclaLargo) { rio.anclaLargo = largo; rio.ancla = linea[Math.floor(linea.length / 2)]; }
    }
    if (!horneado) for (const c of d.t ?? []) {
      await ceder();
      const visual = Math.max(ANCHO_MIN_CAUCE * 0.7, c[0] * FACTOR_ANCHO_CAUCE * 0.5);
      this.c.capaVias.agregarCinta(soterrado, densa(this.c.desdeDeltas(c, d.k, 2)), visual, visual * 1.8);
    }
    // el cauce se dibuja más ancho que el real (FACTOR_ANCHO_CAUCE) y plano de orilla a orilla: donde una vía a nivel corre al
    // lado, el agua y la orilla quedaban como una tabla clara encima de la calzada. Sus bordes se detienen en el borde de la vía
    // las consultas a la rasante de apartarDeVias y drapearCinta vienen precalculadas en cauces-<id>.json (T37,
    // utils/cauces-cintas.ts); si el precálculo no casa con los datos, se hace el cálculo completo, que da lo mismo
    const motivo = this.c.rasante ? precalculoValido(d.p, agua.pos, this.c.rasante) : 'sin rasante';
    const pre = motivo ? null : d.p!;
    if (motivo && this.c.rasante) console.warn(`[mapa3d] ${motivo}: los cauces se calculan completos (~2,5 s más)`);
    await this.c.ceder();
    if (this.c.destruido) return;
    agua.pos = pre ? this.apartarPrecalculado(agua.pos, pre) : this.c.capaVias.apartarDeVias(agua.pos);
    if (horneado) {
      this.c.texturaRio = this.texturaDelAgua();       // la misma textura (y la misma corriente) que lleva el agua de las teselas
      this.aguaPos = new THREE.BufferAttribute(new Float32Array(agua.pos), 3);
      this.c.registrarCapa(this.aguaPos, agua.ids, agua.pesos);
      this.halosPendientes = { agua, dh: pre?.dh };
      this.construirConfluencias(lineasMedellin, afluentes);
    } else {
    // agua, orilla y halos siguen el terreno de orilla a orilla (COLUMNAS_CAUCE vértices por corte): planos, los cauces
    // anchos quedaban cortados en línea recta donde la ladera sube por encima de la lámina
    await this.c.ceder();
    const aguaD = pre ? this.c.capaVias.drapearPrecalculado(agua, SOBRE_TERRENO_AGUA, pre.da) : this.c.capaVias.drapearCinta(agua, SOBRE_TERRENO_AGUA);
    // orilla clara: los mismos puntos del agua 0,3 m más abajo y una columna más a cada lado hasta su borde (1,35 veces más
    // ancha). Con puntos propios, en las laderas empinadas la orilla iba recta por encima del quiebre del agua y asomaba.
    // De la orilla drapeada solo se usan las dos columnas de borde
    await this.c.ceder();
    const bordes = pre
      ? this.c.capaVias.drapearPrecalculado({ ...agua, pos: aplicarMovimientos(this.c.capaVias.ensanchar(agua.pos, 1.35), pre.bm) }, SOBRE_TERRENO_AGUA - 0.65, pre.db, true)
      : this.c.capaVias.drapearCinta({ ...agua, pos: this.c.capaVias.apartarDeVias(this.c.capaVias.ensanchar(agua.pos, 1.35), true) }, SOBRE_TERRENO_AGUA - 0.65);
    const K = COLUMNAS_CAUCE, KO = K + 2, filas = agua.pos.length / 6;
    const orilla: GrupoCinta = {
      // arreglos tipados donde van decimales (ver drapearPrecalculado)
      pos: new Float64Array(filas * KO * 3) as unknown as number[], idx: new Uint32Array((agua.idx.length / 6) * (KO - 1) * 6) as unknown as number[],
      ids: new Int32Array(filas * KO) as unknown as number[], uv: new Float64Array(filas * KO * 2) as unknown as number[], pesos: new Float64Array(filas * KO) as unknown as number[],
    };
    for (let r = 0; r < filas; r++) {
      if (!(r & 0xff)) await ceder();
      const o = r * KO * 3, b0 = r * K * 3, b1 = (r * K + K - 1) * 3, op = orilla.pos;
      op[o] = bordes.pos[b0]; op[o + 1] = bordes.pos[b0 + 1]; op[o + 2] = bordes.pos[b0 + 2];
      for (let c = 0; c < K; c++) {
        const w = (r * K + c) * 3, v = o + (c + 1) * 3;
        op[v] = aguaD.pos[w]; op[v + 1] = aguaD.pos[w + 1] - 0.3; op[v + 2] = aguaD.pos[w + 2];
      }
      const u = o + (KO - 1) * 3;
      op[u] = bordes.pos[b1]; op[u + 1] = bordes.pos[b1 + 1]; op[u + 2] = bordes.pos[b1 + 2];
      op[o + 1] = Math.min(op[o + 1], op[o + 4]);                    // el borde nunca por encima del agua junto a él
      op[o + KO * 3 - 2] = Math.min(op[o + KO * 3 - 2], op[o + KO * 3 - 5]);
      for (let c = 0; c < KO; c++) {
        const v = r * KO + c;
        orilla.ids[v] = agua.ids[r * 2]; orilla.pesos[v] = agua.pesos[r * 2]; orilla.uv[v * 2] = c / (KO - 1); orilla.uv[v * 2 + 1] = agua.uv[r * 4 + 1];
      }
    }
    for (let k = 0, j = 0; k + 5 < agua.idx.length; k += 6) {
      const r1 = agua.idx[k] / 2 + 1;
      for (let c = 0; c < KO - 1; c++, j += 6) {
        const a = (r1 - 1) * KO + c, b = r1 * KO + c, oi = orilla.idx;
        oi[j] = a; oi[j + 1] = b; oi[j + 2] = a + 1; oi[j + 3] = a + 1; oi[j + 4] = b; oi[j + 5] = b + 1;
      }
    }
    await this.c.ceder();
    if (this.c.destruido) return;
    this.c.enCapa('ríos/orilla', await this.c.teselarPorTramos(this.c.capaVias.crearCinta(orilla, '#d3e2a6', 0, 0), ceder));                                                     // orilla clara
    this.c.enCapa('ríos/tramo soterrado', await this.c.teselarPorTramos(this.c.capaVias.crearCinta(soterrado, '#7fbfe6', 0, 1, undefined, 0.5), ceder));
    this.c.texturaRio = this.texturaDelAgua();
    const malla = this.c.enCapa('ríos/agua', this.c.capaVias.crearCinta(aguaD, '', 0, 2, this.c.texturaRio));
    // el eje de cada par (selección con el cursor, veredas por donde pasa) se toma de la cinta de dos columnas
    this.aguaPos = new THREE.BufferAttribute(new Float32Array(agua.pos), 3);
    this.c.registrarCapa(this.aguaPos, agua.ids, agua.pesos);              // sube con su vereda, como la malla
    await this.c.ceder();
    this.crearHalos(agua, pre?.dh);
    await this.c.ceder();
    this.construirConfluencias(lineasMedellin, afluentes);
    if (malla) this.teñirAgua(malla, medellin.map(([a, b]) => [a / 2 * COLUMNAS_CAUCE, b / 2 * COLUMNAS_CAUCE] as [number, number]));
    await this.c.teselarPorTramos(malla, ceder);                                            // después del tinte, que cambia su material
    }

    // lagos: superficie plana al nivel medio de su orilla
    for (const l of d.l ?? []) {
      await ceder();
      const ring = this.c.desdeDeltas(l, d.k, 1);
      const xs = ring.map(q => this.c.aX(q[0])), zs = ring.map(q => this.c.aZ(q[1]));
      const y = ring.reduce((s, q) => s + this.c.alturaEn(q[0], q[1]), 0) / ring.length + 2;
      const cLon = ring.reduce((s, q) => s + q[0], 0) / ring.length, cLat = ring.reduce((s, q) => s + q[1], 0) / ring.length;
      const id = this.c.idEn(cLon, cLat), peso = id >= 0 ? this.c.pesoBorde(cLon, cLat, id) : 0;
      const pos: number[] = [], ids: number[] = [], pesos: number[] = [], idx: number[] = [];
      ring.forEach((_, i) => { pos.push(xs[i], y, zs[i]); ids.push(id); pesos.push(peso); });
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring.map((_, i) => new THREE.Vector2(xs[i], zs[i])), [])) idx.push(a, b, c);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: '#4db3e6', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
      m.renderOrder = 2;
      this.c.enCapa('ríos/lago', m);
      this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, ids, pesos);
      this.c.capaAmbiente.registrarSinLuz(m.material);
      // marco ámbar de la capa «Ríos y quebradas»: el mismo contorno, agrandado desde su centro, asoma bajo el agua
      const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cz = zs.reduce((a, b) => a + b, 0) / zs.length;
      const radio = Math.max(10, Math.sqrt(xs.reduce((a, x, i) => a + (x - cx) ** 2 + (zs[i] - cz) ** 2, 0) / xs.length));
      const f = 1 + 5 / radio, posH: number[] = [];
      ring.forEach((_, i) => posH.push(cx + (xs[i] - cx) * f, y - 0.1, cz + (zs[i] - cz) * f));
      const geoH = new THREE.BufferGeometry();
      geoH.setAttribute('position', new THREE.Float32BufferAttribute(posH, 3));
      geoH.setIndex(idx);
      const h = new THREE.Mesh(geoH, new THREE.MeshBasicMaterial({
        color: '#ffb300', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }));
      h.renderOrder = 1;
      h.visible = this.c.sistemaHidrico();
      h.frustumCulled = false;
      this.c.halosLagos.push(h);
      this.c.enCapa('halos de ríos/marco de lago', h);
      this.c.registrarCapa(geoH.getAttribute('position') as THREE.BufferAttribute, ids, pesos);
    }
  }

  /** apartarDeVias con los bordes y los techos ya resueltos en planta (cauces-<id>.json, T37); las alturas, como allí. */
  private apartarPrecalculado(pos: number[], pre: CaucesPrecalculados): number[] {
    const out = aplicarMovimientos(pos, pre.am), tope = topesAgua(this.c.rasante!, out, pre.at);
    const BAJO_VIA = 0.5;
    const suelo = (x: number, z: number) => this.c.alturaEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
    for (let p = 0; p < tope.length; p++) {
      if (!Number.isFinite(tope[p])) continue;
      const i = p * 6, n = Math.max(2, Math.ceil(Math.hypot(out[i + 3] - out[i], out[i + 5] - out[i + 2]) / 4));
      let piso = -Infinity;
      for (let s = 0; s <= n; s++) piso = Math.max(piso, suelo(out[i] + (out[i + 3] - out[i]) * s / n, out[i + 2] + (out[i + 5] - out[i + 2]) * s / n));
      for (const o of [1, 4]) out[i + o] = Math.min(out[i + o], Math.max(tope[p] - BAJO_VIA, piso + 0.15));
    }
    return out;
  }

  /** T46: halos que faltan por armar (modo con teselas): la cinta de dos columnas y su drapeado precalculado. */
  private halosPendientes: { agua: GrupoCinta; dh?: number[] } | null = null;

  /** Arma los halos de los ríos si aún no están (al terminar la carga, o antes si alguien toca un río). */
  completarHalos(): void {
    const p = this.halosPendientes;
    if (!p) return;
    this.halosPendientes = null;
    this.crearHalos(p.agua, p.dh);
    this.pintarHalos();
  }

  private crearHalos(agua: GrupoCinta, precalculado?: number[]): void {
    const geo = new THREE.BufferGeometry();
    const ancha = { ...agua, pos: this.c.capaVias.ensanchar(agua.pos, 2.4) };
    const halo = precalculado ? this.c.capaVias.drapearPrecalculado(ancha, SOBRE_TERRENO_AGUA - 0.1, precalculado) : this.c.capaVias.drapearCinta(ancha, SOBRE_TERRENO_AGUA - 0.1);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(halo.pos, 3));
    const atributo = geo.getAttribute('position') as THREE.BufferAttribute;
    this.c.registrarCapa(atributo, halo.ids, halo.pesos);
    const hacer = (color: string, opacidad: number, orden: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', atributo);
      g.setIndex([]);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: opacidad, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
      m.renderOrder = orden;
      m.frustumCulled = false;
      this.c.enCapa('halos de ríos/halo', m);
      this.c.capaAmbiente.registrarSinLuz(m.material);
      return m;
    };
    this.c.haloHover = hacer('#fff2a6', 0.85, 1);
    this.c.haloElegido = hacer('#ffb300', 0.95, 1);
    this.c.haloSistema = hacer('#ffb300', 0.85, 1);
  }

  /** Triángulos de las cintas que pertenecen a un río (mismo orden de vértices que agregarCinta). */
  private indicesDeRio(clave: string | null): number[] {
    const rio = clave ? this.c.rios.get(clave) : null;
    const idx: number[] = [];
    for (const t of rio?.tramos ?? []) {
      for (let p = 1; p < t.n; p++) {
        for (let c = 0; c < COLUMNAS_CAUCE - 1; c++) {
          const a = (t.ini + p - 1) * COLUMNAS_CAUCE + c, b = a + COLUMNAS_CAUCE;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    return idx;
  }

  pintarHalos(): void {
    this.completarHalos();
    this.c.haloHover?.geometry.setIndex(this.c.rioHover && this.c.rioHover !== this.c.rioElegido ? this.indicesDeRio(this.c.rioHover) : []);
    this.c.haloElegido?.geometry.setIndex(this.indicesDeRio(this.c.rioElegido));
    this.c.haloSistema?.geometry.setIndex(this.c.sistemaHidrico() ? [...this.c.rios.keys()].flatMap(k => this.indicesDeRio(k)) : []);
  }

  /**
   * Cauce bajo el cursor. Se mide en pantalla (distancia del cursor a la línea del cauce, con tolerancia) porque
   * de lejos un arroyo mide menos de un píxel y no se podría tocar con un rayo.
   */
  rioBajoCursor(ev: PointerEvent): string | null {
    const pos = this.aguaPos;
    if (!pos || !this.c.rios.size) return null;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const n = pos.count / 2;
    if (this.pantallaCauces.length !== n * 3) this.pantallaCauces = new Float32Array(n * 3);
    const pc = this.pantallaCauces, v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.set((pos.getX(2 * k) + pos.getX(2 * k + 1)) / 2, (pos.getY(2 * k) + pos.getY(2 * k + 1)) / 2, (pos.getZ(2 * k) + pos.getZ(2 * k + 1)) / 2).project(this.c.camara);
      pc[3 * k] = (v.x * 0.5 + 0.5) * r.width;
      pc[3 * k + 1] = (-v.y * 0.5 + 0.5) * r.height;
      pc[3 * k + 2] = v.z < 1 ? 1 : 0;
    }
    let mejor: string | null = null, mejorD = TOLERANCIA_CAUCE_PX;
    for (const rio of this.c.rios.values()) {
      for (const t of rio.tramos) {
        for (let p = 1; p < t.n; p++) {
          const a = (t.ini + p - 1) * 3, b = (t.ini + p) * 3;
          if (!pc[a + 2] || !pc[b + 2]) continue;
          if (this.c.aisladas.size && !this.c.capaAislamiento.visibleEnXZ(pos.getX(2 * (t.ini + p)), pos.getZ(2 * (t.ini + p)))) continue;
          const dx = pc[b] - pc[a], dy = pc[b + 1] - pc[a + 1];
          const l2 = dx * dx + dy * dy;
          const u = l2 ? Math.max(0, Math.min(1, ((mx - pc[a]) * dx + (my - pc[a + 1]) * dy) / l2)) : 0;
          const d = Math.hypot(mx - (pc[a] + dx * u), my - (pc[a + 1] + dy * u));
          if (d < mejorD) { mejorD = d; mejor = rio.clave; }
        }
      }
    }
    return mejor;
  }

  /** Elige (o suelta, con null) un río: marca todos sus tramos, muestra su nombre y encuadra la cámara. */
  seleccionarRio(clave: string | null, volar = true): void {
    if (clave) { this.c.capaIndustrias.seleccionarFabrica(-1, false); this.c.capaRedes.soltarRed(); }
    this.c.rioElegido = clave;
    const rio = clave ? this.c.rios.get(clave) : null;
    if (!rio) {
      this.c.rioSeleccion.set(null);
      this.pintarHalos();
      return;
    }
    // un río y una vereda no se eligen a la vez
    this.c.elegida = -1;
    this.c.seleccion.set(null);
    this.c.capaRelieve.pintarResalte();
    this.c.rioSeleccion.set({
      nombre: rio.nombre,
      detalle: `${rio.ancho >= 10 ? 'Río' : 'Quebrada'} · ancho ≈ ${Math.round(rio.ancho)} m · ${(rio.largo / 1000).toFixed(1)} km en el mapa${rio.igac ? ' · trazado IGAC 1:100.000' : ''}${rio.derivado ? ' · nombre deducido de la red' : ''}`,
    });
    if (!this.c.rotuloRio) {
      this.c.rotuloRio = document.createElement('div');
      this.c.rotuloRio.className = 'rot agua activo';
      this.c.rotuloRio.append(document.createElement('i'), document.createElement('span'));
      this.c.contenedorRotulos.nativeElement.appendChild(this.c.rotuloRio);
    }
    this.c.rotuloRio.lastElementChild!.textContent = rio.nombre;
    this.pintarHalos();
    if (volar) {
      const [lon, lat] = rio.ancla;
      const objetivo = new THREE.Vector3(this.c.aX(lon), this.c.alturaEn(lon, lat), this.c.aZ(lat));
      const dir = this.c.camara.position.clone().sub(this.c.controles.target).normalize();
      this.c.capaCamara.volarA(objetivo.clone().add(dir.multiplyScalar(Math.min(9000, Math.max(3500, rio.largo * 0.6 + 2500)))), objetivo);
    }
  }

  /**
   * Confluencias: donde un cauce termina contra el Río Medellín se pone una mancha que difumina el azul del afluente
   * en el café del río y, encima, una espuma de burbujas que se estira río abajo y titila. Se buscan los extremos de los
   * demás cauces que quedan a menos de ~48 m del eje del Medellín.
   */
  private construirConfluencias(med: [number, number][][], afluentes: { p: [number, number]; ancho: number }[]): void {
    if (!med.length || !afluentes.length) return;
    type Cand = { d: number; px: number; pz: number; tx: number; tz: number; ex: number; ez: number; ancho: number };
    const cand: Cand[] = [];
    // solo cuenta el segmento más cercano si está a menos de 48 m: cada segmento va en las celdas que toca su recuadro ampliado
    // 49 m, y cada extremo recorre solo los de su celda, en el mismo orden (gana el primero entre iguales, como antes)
    const CELDA = 64, celdas = new Map<number, number[]>();
    med.forEach((l, k) => {
      for (let i = 1; i < l.length; i++) {
        const i0 = Math.floor((Math.min(l[i - 1][0], l[i][0]) - 49) / CELDA), i1 = Math.floor((Math.max(l[i - 1][0], l[i][0]) + 49) / CELDA);
        const j0 = Math.floor((Math.min(l[i - 1][1], l[i][1]) - 49) / CELDA), j1 = Math.floor((Math.max(l[i - 1][1], l[i][1]) + 49) / CELDA);
        for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
          const c = a * 100003 + b;
          (celdas.get(c) ?? celdas.set(c, []).get(c)!).push(k, i);
        }
      }
    });
    for (const a of afluentes) {
      let mejor: Cand | null = null;
      const lista = celdas.get(Math.floor(a.p[0] / CELDA) * 100003 + Math.floor(a.p[1] / CELDA)) ?? [];
      for (let q = 0; q < lista.length; q += 2) {
        const l = med[lista[q]], i = lista[q + 1];
        {
          const [ax, az] = l[i - 1], [bx, bz] = l[i];
          const sx = bx - ax, sz = bz - az, ll = sx * sx + sz * sz;
          if (ll < 1e-6) continue;
          const t = Math.min(1, Math.max(0, ((a.p[0] - ax) * sx + (a.p[1] - az) * sz) / ll));
          const px = ax + sx * t, pz = az + sz * t, ex = a.p[0] - px, ez = a.p[1] - pz;
          // descarte rápido (sin Math.hypot) de lo que no puede quedar más cerca que el mejor hasta ahora
          if (mejor && ex * ex + ez * ez > mejor.d * mejor.d * 1.000001) continue;
          const d = Math.hypot(ex, ez);
          if (!mejor || d < mejor.d) { const lg = Math.sqrt(ll); mejor = { d, px, pz, tx: sx / lg, tz: sz / lg, ex: a.p[0], ez: a.p[1], ancho: a.ancho }; }
        }
      }
      if (mejor && mejor.d < 48) cand.push(mejor);
    }
    cand.sort((u, v) => u.d - v.d);
    const elegidas: Cand[] = [];
    for (const c of cand) if (elegidas.every(o => Math.hypot(o.px - c.px, o.pz - c.pz) > 70)) elegidas.push(c);
    if (!elegidas.length) return;
    const lienzo = () => { const c = document.createElement('canvas'); c.width = c.height = 256; return c; };
    const ver = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.c.texturasConfluencia.push(t); return t; };
    // mezcla: elipse que va del azul del afluente al café del río y se desvanece hacia el borde
    const cm = lienzo(), xm = cm.getContext('2d')!;
    xm.translate(128, 128);
    xm.scale(1, 0.62);
    const gm = xm.createRadialGradient(-20, 0, 0, 0, 0, 126);
    gm.addColorStop(0, 'rgba(77,179,230,.8)');         // el azul de siempre; hacia el borde solo se aclara y se desvanece
    gm.addColorStop(0.45, 'rgba(150,208,238,.42)');
    gm.addColorStop(1, 'rgba(190,225,245,0)');
    xm.fillStyle = gm;
    xm.fillRect(-128, -128, 256, 256);
    // espuma: burbujas blancas, más densas en la boca del afluente y esparcidas río abajo
    const ce = lienzo(), xe = ce.getContext('2d')!;
    const rnd = mulberry32(31337);
    // manchones de espuma blanda (se leen desde lejos) y, encima, las burbujas finas
    for (let i = 0; i < 46; i++) {
      const u = Math.pow(rnd(), 1.3), ang = rnd() * Math.PI * 2;
      const x = 128 + Math.cos(ang) * u * 90, y = 128 + Math.sin(ang) * u * 46, r = 12 + rnd() * 16;
      const g = xe.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${0.5 + rnd() * 0.3})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      xe.fillStyle = g;
      xe.beginPath();
      xe.arc(x, y, r, 0, Math.PI * 2);
      xe.fill();
    }
    for (let i = 0; i < 700; i++) {
      const u = Math.pow(rnd(), 1.6), ang = rnd() * Math.PI * 2;
      const x = 128 + Math.cos(ang) * u * 96, y = 128 + Math.sin(ang) * u * 52;
      const r = 3.5 + rnd() * (9 - u * 4);
      const g = xe.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${0.4 + rnd() * 0.35})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      xe.fillStyle = g;
      xe.beginPath();
      xe.arc(x, y, r, 0, Math.PI * 2);
      xe.fill();
    }
    // se desenfoca la espuma para que se funda con el agua en vez de verse como burbujas sueltas
    const cb = lienzo(), xb = cb.getContext('2d')!;
    xb.filter = 'blur(4px)';
    xb.drawImage(ce, 0, 0);
    xb.filter = 'none';
    const texMezcla = ver(cm), texEspuma = ver(cb);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.c.geosPajaros.push(geo);          // se libera junto con las demás geometrías sueltas
    const matriz = (map: THREE.Texture, alto: number) => {
      const m = new THREE.MeshBasicMaterial({
        map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 - alto, polygonOffsetUnits: -6 - alto,
      });
      this.c.materialesConfluencia.push(m);
      this.c.capaAmbiente.registrarSinLuz(m);
      return m;
    };
    const matMezcla = matriz(texMezcla, 0), matEspuma = matriz(texEspuma, 1);
    for (const c of elegidas) {
      const largo = Math.min(190, 130 + c.ancho * 8), ancho = largo * 0.6;
      // la boca: justo donde termina el azul del afluente (su último punto)
      const bx = c.ex, bz = c.ez;
      // río abajo = hacia donde baja el terreno; la espuma se estira hacia allá
      const flujo = this.c.alturaXZ(c.px + c.tx * 80, c.pz + c.tz * 80) <= this.c.alturaXZ(c.px - c.tx * 80, c.pz - c.tz * 80) ? 1 : -1;
      const yaw = Math.atan2(-c.tz * flujo, c.tx * flujo);
      // la espuma se centra exactamente en la boca; solo su estela se orienta río abajo
      this.bocas.push({ x: bx, z: bz, dx: c.tx * flujo, dz: c.tz * flujo });
      const x = bx, z = bz;
      const y = this.c.alturaXZ(x, z) + 4;
      this.confluencias.push({ x, y, z, yaw, largo, ancho, fase: Math.random() * Math.PI * 2 });
    }
    // dos mallas instanciadas (una llamada de dibujo cada una): la mezcla fija y la espuma, que titila en animarConfluencias
    const n = this.confluencias.length;
    const mezclas = new THREE.InstancedMesh(geo, matMezcla, n), espumas = new THREE.InstancedMesh(geo, matEspuma, n);
    mezclas.renderOrder = 3;
    espumas.renderOrder = 4;
    for (const m of [mezclas, espumas]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.espumas = espumas;
    this.confluencias.forEach((c, i) => { mezclas.setMatrixAt(i, this.matrizConfluencia(c, 0, 1)); });
    this.actualizarEspumas(1);
    this.c.enCapa('ríos/confluencia', mezclas);
    this.c.enCapa('ríos/confluencia', espumas);
  }

  /** La espuma titila y se estira apenas río abajo; comparten material, así que pulsan juntas. */
  /** El color del Río Medellín pasa despacio de uno de sus tonos al siguiente (elegido al azar), con un reposo entre cambios. */
  animarColorRio(dt: number): void {
    const c = this.colorRio, u = this.uniformsRio;
    u.uT.value += dt;
    c.t += dt / (CAMBIO_COLOR_RIO + REPOSO_COLOR_RIO);
    if (c.t >= 1) {
      c.t = 0;
      c.de = c.a;
      c.a = (c.a + 1 + Math.floor(Math.random() * (COLORES_MEDELLIN.length - 1))) % COLORES_MEDELLIN.length;
    }
    const k = Math.min(1, c.t * (CAMBIO_COLOR_RIO + REPOSO_COLOR_RIO) / CAMBIO_COLOR_RIO);
    u.uRio.value.set(COLORES_MEDELLIN[c.de]).lerp(new THREE.Color(COLORES_MEDELLIN[c.a]), k * k * (3 - 2 * k));
  }

  /** Matriz de una confluencia: en su boca, girada río abajo, con el largo (estirado por `estira`) y el ancho de siempre. */
  private matrizConfluencia(c: { x: number; y: number; z: number; yaw: number; largo: number; ancho: number }, dy: number, estira: number): THREE.Matrix4 {
    this.pConf.set(c.x, c.y + dy, c.z);
    this.qConf.setFromAxisAngle(this.ejeY, c.yaw);
    this.eConf.set(c.largo * estira, 1, c.ancho);
    return this.mConf.compose(this.pConf, this.qConf, this.eConf);
  }

  private actualizarEspumas(t: number): void {
    const e = this.espumas;
    if (!e) return;
    this.confluencias.forEach((c, i) => e.setMatrixAt(i, this.matrizConfluencia(c, 0.4, 1 + 0.05 * Math.sin(t * 0.9 + c.fase))));
    e.instanceMatrix.needsUpdate = true;
  }

  animarConfluencias(): void {
    if (!this.espumas) return;
    const t = performance.now() / 1000;
    (this.espumas.material as THREE.MeshBasicMaterial).opacity = 0.75 + 0.25 * Math.sin(t * 1.4);
    this.actualizarEspumas(t);
  }

  /**
   * Color propio del Río Medellín, #AF9447 (en lineal: 0.429, 0.296, 0.063), con las ondas de la corriente en azul. Cada
   * vértice de la cinta lleva un `tinte` 0–1; el shader mezcla la textura hacia ese color y sus hebras claras hacia el azul.
   */
  private teñirAgua(malla: THREE.Mesh, rangos: [number, number][]): void {
    if (!rangos.length) return;
    const pos = malla.geometry.getAttribute('position');
    const n = pos.count;
    const tinte = new Float32Array(n), esMedellin = new Uint8Array(n);
    for (const [a, b] of rangos) { tinte.fill(1, a, Math.min(n, b)); esMedellin.fill(1, a, Math.min(n, b)); }
    // degradado en cada confluencia: el Medellín se aclara hacia el azul justo después de la boca y recupera su café río
    // abajo; el afluente, a su vez, vira de azul a café en sus últimos ~100 m. La interpolación entre vértices lo suaviza.
    // se lee el arreglo de posiciones directamente y se descarta por distancia al cuadrado antes de Math.hypot (mismo resultado)
    const arr = pos.array as Float32Array;
    // recuadro de cada tanda de vértices: se saltan las tandas enteras que quedan lejos
    const tandas = (cuantos: number, lista: number[] | null, T = 256) => {
      const out: { a: number; b: number; x0: number; x1: number; z0: number; z1: number }[] = [];
      for (let a = 0; a < cuantos; a += T) {
        const b = Math.min(cuantos, a + T);
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let q = a; q < b; q++) { const i = lista ? lista[q] : q; x0 = Math.min(x0, arr[i * 3]); x1 = Math.max(x1, arr[i * 3]); z0 = Math.min(z0, arr[i * 3 + 2]); z1 = Math.max(z1, arr[i * 3 + 2]); }
        out.push({ a, b, x0, x1, z0, z1 });
      }
      return out;
    };
    const lejosDe = (t: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => {
      const dx = Math.max(t.x0 - x, 0, x - t.x1), dz = Math.max(t.z0 - z, 0, z - t.z1);
      return dx * dx + dz * dz;
    };
    const tandasTodos = tandas(n, null);
    for (const b of this.bocas) {
      for (const tanda of tandasTodos) {
        if (lejosDe(tanda, b.x, b.z) > 40000.04) continue;
        for (let i = tanda.a; i < tanda.b; i++) {
          const rx = arr[i * 3] - b.x, rz = arr[i * 3 + 2] - b.z;
          if (rx * rx + rz * rz > 40000.04) continue;
          const d = Math.hypot(rx, rz);
          if (d > 200) continue;
          if (esMedellin[i]) {
            const along = rx * b.dx + rz * b.dz;
            if (along < -25 || Math.abs(rx * b.dz - rz * b.dx) > 75) continue;      // aguas arriba de la boca sigue café
            const t = Math.min(1, (along + 25) / 190);
            tinte[i] = Math.min(tinte[i], 1 - 0.8 * Math.pow(1 - t, 1.4));
          } else if (d < 100) {
            tinte[i] = Math.max(tinte[i], Math.pow(1 - d / 100, 1.3));
          }
        }
      }
    }
    malla.geometry.setAttribute('tinte', new THREE.BufferAttribute(tinte, 1));
    // vertimientos: cada industria a menos de ALCANCE_CERCA_RIO del Medellín deja una mancha (azul añil o rojo carmín) en
    // el tramo vecino, que aparece y se disipa sola. Por vértice: peso, tipo (0 añil · 1 carmín) y fase.
    const mancha = new Float32Array(n * 3);
    const rnd = mulberry32(8128);
    const delMedellin: number[] = [];
    for (let i = 0; i < n; i++) if (esMedellin[i]) delMedellin.push(i);
    const tandasMed = tandas(delMedellin.length, delMedellin);
    for (const f of this.c.fabricas) {
      // el vértice más cercano: primero por distancia al cuadrado y luego Math.hypot solo entre los que empatan con él
      let d2 = Infinity;
      const cercanas = tandasMed.map(t => [lejosDe(t, f.x, f.z), t] as const).sort((a, b) => a[0] - b[0]);   // las cercanas primero
      for (const [lejosT, t] of cercanas) {
        if (lejosT > d2) break;
        for (let q = t.a; q < t.b; q++) { const i = delMedellin[q], dx = arr[i * 3] - f.x, dz = arr[i * 3 + 2] - f.z; d2 = Math.min(d2, dx * dx + dz * dz); }
      }
      let cerca = Infinity;
      for (const t of tandasMed) {
        if (lejosDe(t, f.x, f.z) > d2 * 1.000001) continue;
        for (let q = t.a; q < t.b; q++) {
          const i = delMedellin[q], dx = arr[i * 3] - f.x, dz = arr[i * 3 + 2] - f.z;
          if (dx * dx + dz * dz <= d2 * 1.000001) cerca = Math.min(cerca, Math.hypot(dx, dz));
        }
      }
      const tipo = rnd() < 0.6 ? 0 : 1, fase = rnd() * Math.PI * 2;
      if (cerca > ALCANCE_CERCA_RIO) continue;
      const lejos = (cerca + ALCANCE_MANCHA) ** 2 * 1.000001;    // más allá, el peso es 0
      for (const t of tandasMed) if (lejosDe(t, f.x, f.z) <= lejos) for (let q = t.a; q < t.b; q++) {
        const i = delMedellin[q], dx = arr[i * 3] - f.x, dz = arr[i * 3 + 2] - f.z;
        if (dx * dx + dz * dz > lejos) continue;
        const peso = Math.pow(Math.max(0, 1 - Math.hypot(dx, dz) / (cerca + ALCANCE_MANCHA)), 1.3);
        if (peso > mancha[i * 3]) { mancha[i * 3] = peso; mancha[i * 3 + 1] = tipo; mancha[i * 3 + 2] = fase; }
      }
    }
    malla.geometry.setAttribute('mancha', new THREE.BufferAttribute(mancha, 3));
    this.enlazarTinte(malla.material as THREE.MeshBasicMaterial);
  }

  /**
   * T46 · El agua que llega en las teselas ya trae los atributos `tinte` y `mancha` calculados (teñirAgua los guarda en el
   * volcado); su material solo necesita el sombreador y los uniformes vivos del color del Río Medellín.
   */
  materialAgua(base: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
    this.enlazarTinte(base);
    return base;
  }

  private enlazarTinte(material: THREE.MeshBasicMaterial): void {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniformsRio);
      shader.uniforms['uSinLuz'] = this.c.uSinLuz;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float tinte;
          attribute vec3 mancha;
          varying float vTinte;
          varying vec3 vMancha;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vTinte = tinte;
          vMancha = mancha;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vTinte;
          varying vec3 vMancha;
          uniform vec3 uRio, uAnil, uCarmin;
          uniform float uT, uSinLuz;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          // las hebras de la corriente son lo claro de la textura (mucho rojo); ahí el río va azul y en el resto, su color
          float onda = smoothstep(0.25, 0.7, diffuseColor.r);
          vec3 medellin = mix(uRio, vec3(0.06, 0.36, 0.78), onda * 0.7);
          float activa = smoothstep(-0.15, 0.6, sin(uT * 0.05 + vMancha.z));
          vec3 tinta = mix(uAnil, uCarmin, vMancha.y) * (0.85 + 0.3 * onda);
          medellin = mix(medellin, tinta, clamp(vMancha.x * 1.4, 0.0, 1.0) * activa * 0.92);
          // el color propio se atenúa con la luz del momento del día (el resto ya viene atenuado en el color del material)
          diffuseColor.rgb = mix(diffuseColor.rgb, medellin * pow(uSinLuz, 1.6), vTinte * ${TINTE_MEDELLIN.toFixed(2)});`);
    };
    material.needsUpdate = true;
  }

  /** Textura del agua: azul con corriente clara. Se repite a lo largo del cauce y se desplaza para animarla. */
  /** La textura del agua (una sola, con la corriente animada): la de las teselas y la de la malla armada aquí. */
  texturaDelAgua(): THREE.CanvasTexture {
    return this.c.texturaRio ??= this.texturaAgua();
  }

  private texturaAgua(): THREE.CanvasTexture {
    const W = 64, H = 128;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#2c88c8');
    g.addColorStop(0.5, '#4db3e6');
    g.addColorStop(1, '#2c88c8');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,255,255,.85)';
    x.lineWidth = 4;
    x.lineCap = 'round';
    // hebras de corriente; las que cruzan el borde se dibujan también desplazadas para que el tramo repita sin costura
    for (const [px, py, l] of [[16, 6, 30], [46, 30, 26], [24, 56, 32], [50, 82, 28], [14, 104, 20]]) {
      for (const dy of [0, -H]) {
        x.beginPath();
        x.moveTo(px, py + dy);
        x.bezierCurveTo(px + 5, py + dy + l / 3, px - 5, py + dy + 2 * l / 3, px, py + dy + l);
        x.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.name = 'rio-agua';                 // así la reconocen las teselas (scripts/hornear_teselas.mjs → capas/teselas3d.ts)
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.c.renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  /** Veredas por las que pasa un cauce, de la que más recorre a la que menos (se muestrea la línea y se guarda el resultado). */
  private veredasPorDondePasa(rio: Rio): string[] {
    const hecho = this.veredasDeRio.get(rio.clave);
    if (hecho) return hecho;
    const pos = this.aguaPos, cuenta = new Map<string, number>();
    if (pos) {
      for (const t of rio.tramos) {
        const paso = Math.max(1, Math.floor(t.n / 14));
        for (let p = 0; p < t.n; p += paso) {
          const k = 2 * (t.ini + p);
          const x = (pos.getX(k) + pos.getX(k + 1)) / 2, z = (pos.getZ(k) + pos.getZ(k + 1)) / 2;
          const id = this.c.idEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
          if (id >= 0) { const n = this.c.piezas[id].zona.n; cuenta.set(n, (cuenta.get(n) ?? 0) + 1); }
        }
      }
    }
    const lista = [...cuenta].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    this.veredasDeRio.set(rio.clave, lista);
    return lista;
  }

  /** Muestra o esconde el tooltip del cauce bajo el cursor, con los datos que se recogieron de él. */
  actualizarTipRio(ev: PointerEvent): void {
    const rio = this.c.rioHover ? this.c.rios.get(this.c.rioHover) : null;
    if (!rio || this.c.conduciendo()) { if (this.c.tipRio()) this.c.tipRio.set(null); return; }
    const caja = this.c.lienzo.nativeElement.getBoundingClientRect();
    const x = ev.clientX - caja.left, y = ev.clientY - caja.top;
    const previo = this.c.tipRio();
    if (previo && previo.nombre === rio.nombre && Math.abs(previo.x - x) < 2 && Math.abs(previo.y - y) < 2) return;
    const sinNombre = rio.nombre === 'Cauce sin nombre registrado';
    const veredas = this.veredasPorDondePasa(rio);
    const filas = [
      { k: 'Ancho', v: `≈ ${Math.round(rio.ancho)} m` },
      { k: 'Longitud en el mapa', v: `${(rio.largo / 1000).toFixed(1)} km` },
      { k: 'Pasa por', v: veredas.length ? veredas.slice(0, 3).join(', ') + (veredas.length > 3 ? ` y ${veredas.length - 3} más` : '') : '—' },
      { k: 'Fuente', v: rio.igac ? 'IGAC 1:100.000' : 'OpenStreetMap' },
    ];
    const nota = /medell/i.test(rio.nombre)
      ? 'Río principal del valle de Aburrá. Su color cambia junto a las industrias cercanas que vierten sobre él.'
      : rio.derivado ? 'El nombre se dedujo de la red de drenaje (afluente de otro cauce); no es un nombre oficial.'
      : sinNombre ? 'La fuente no registra un nombre para este cauce.' : 'Haz clic para seleccionarlo y ver su detalle completo.';
    this.c.tipRio.set({ x, y, izq: x > caja.width - 290, arriba: y > caja.height - 190, nombre: rio.nombre,
      tipo: /^r[ií]o/i.test(rio.nombre) ? 'Río' : /^(quebrada|arroyo|ca[ñn]o|zanj)/i.test(rio.nombre) ? 'Quebrada' : rio.ancho >= 10 ? 'Río' : 'Quebrada', filas, nota });
  }
}
