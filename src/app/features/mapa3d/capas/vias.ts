// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Punto } from '../../mapa/services/mapa.service';
import { Rasante, TramoRasante } from '../utils/rasante';
import { Malla } from '../utils/calzada';
import { techosDrapeado } from '../utils/cauces-cintas';
import { Brazo, contornoCruce, limpiarBrazos } from '../utils/interseccion';
import { Cruce, estructurasElevadas } from '../utils/senalizacion';
import { DatosDesniveles, armarDesniveles, ladosLibres, leerDesniveles, pasosPeatonales } from '../utils/desniveles';
import { ANCHO_MIN_CAUCE, ANCHO_VIA, COLUMNAS_CAUCE, EXAGERACION, FACTOR_ANCHO_CAUCE, MARGEN_VIA, SOBRE_TERRENO_AGUA, puntoEnPoligono } from './comun';
import type { Cauces, Compacto, GrupoCinta } from './tipos';
import type { CapaEdificios } from './edificios';
import type { CapaAmbiente } from './ambiente';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Senderos de OSM por clase: ancho (m) y color. footway/pedestrian pavimentados = andén peatonal; path = sendero de tierra; track = camino. */
const SENDAS: Record<string, { ancho: number; color: string }> = {
  peatonal: { ancho: 2.2, color: '#bdb9ae' }, escalera: { ancho: 2.0, color: '#ffffff' }, ciclorruta: { ancho: 2.4, color: '#b4503e' },
  sendero: { ancho: 1.5, color: '#a98f66' }, camino: { ancho: 3.0, color: '#9c8560' }, caminoAfirmado: { ancho: 3.0, color: '#6f7276' },
};
function tipoSenda(tipo: string, superficie: number): string {
  if (tipo === 'steps') return 'escalera';
  if (tipo === 'cycleway') return 'ciclorruta';
  if (tipo === 'footway' || tipo === 'pedestrian') return superficie === 3 ? 'sendero' : 'peatonal';
  if (tipo === 'track') return superficie === 1 ? 'caminoAfirmado' : 'camino';
  return 'sendero';     // path, bridleway
}
/** Puentes: solo donde el cauce dibujado mide al menos esto (metros del modelo); tablero, barandas y su amarillo. */
const ANCHO_MIN_PUENTE = 20;
/**
 * Medidas (m) de los puentes genéricos: a escala de carros y personas, con la calzada del mismo ancho que su vía. ?puentes=lejos
 * vuelve a las anteriores, pensadas para verse desde lejos (a la altura de un carro, su baranda medía tres pisos).
 */
const PUENTE_LEJOS = { acera: 2.4, kerb: 1.2, pasamanos: [8.2, 2.4], travesano: [4.2, 1.8], poste: [2.6, 9.4], cada: 24 };
const PUENTE_ESCALA = { acera: 1.5, kerb: 0.24, pasamanos: [1.3, 0.18], travesano: [0.7, 0.12], poste: [0.2, 1.3], cada: 4 };
/** Un punto sobre el tablero de un puente a escala (CapaVias.tableroEn). */
export interface Tablero {
  y: number; media: number; baranda: number; kerb: number; qx: number; qz: number; d: number;
  /** del eje al centro del paso peatonal a la izquierda (-tz, tx) y a la derecha de quien consulta; negativo: ese lado no tiene y se va por el otro */
  pasoIzq: number; pasoDer: number;
}
const A_ESCALA = typeof location !== 'undefined' && new URLSearchParams(location.search).get('puentes') !== 'lejos';
const COLOR_BARANDA = '#f6c312';
/** Escaleras peatonales (highway=steps): ancho libre supuesto entre las casas y sus pasamanos (alto y separación de postes, m). */
const ANCHO_ESCALERA = 4.5, ALTO_PASAMANOS = 1.1, PASO_POSTES = 3;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoVias = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'alturaEn' | 'alturaSuelo' | 'alturaXZ' | 'alturas' | 'calzadaHilo' | 'calzadaUnion' | 'capaAmbiente' | 
  'capaEdificios' | 'capaTerreno' | 'catastroVias' | 'ceder' | 'desdeDeltas' | 'destruido' | 'enCapa' | 'equipamientos' | 
  'escena' | 'idEn' | 'lat0' | 'lon0' | 'mLat' | 'mLon' | 'mallasSenalizacion' | 'pesoBorde' | 'pintarCalzada' | 
  'rasante' | 'registrarCapa' | 'relieve' | 'renderer' | 'sueloXZ' | 'terreno' | 'teselar' | 'viasMeta'>;

/**
 * T19 · Vías y calzada: cintas de calzada, aceras y franjas sobre la rasante (T9), cruces, escaleras, vías sin pavimentar, puentes y estructuras viales, y las medidas de holgura a la vía que usan las demás capas.
 */
export class CapaVias {
  constructor(private readonly c: EntornoVias) {}

  /** puntos (x, z) de las vías que OSM marca como puente o viaducto, con su estructura ya dibujada */
  private puentesOsm: [number, number][] = [];
  /** cuántos puentes genéricos sobre cauces dibujó construirPuentes (para revisar en lote) */
  private puentesCauce = 0;
  /** tableros de los puentes a escala: eje, altura de la calzada y media calzada (m) */
  private readonly tableros: {
    pts: [number, number][]; y: number[]; media: number; caja: [number, number, number, number];
    /** solo en los intercambios perfilados: pasos peatonales de cada lado y dónde se puede salir por el costado */
    pasos?: [number, number]; libre?: boolean[];
  }[] = [];
  /** intercambios perfilados a mano (desniveles-<id>.json) y las filas de la rasante que dibujan */
  private desniveles: DatosDesniveles | null = null;
  private filasDesnivel: ReadonlySet<number> = new Set();

  /**
   * Tablero del puente genérico que pasa por (x, z) en la dirección (tx, tz), o null. La dirección descarta las vías que lo cruzan
   * por debajo; con (0, 0) no se mira. `baranda` = distancia del eje a la baranda (infinita donde no hay);
   * (qx, qz) = punto del eje más cercano y `d` = distancia a él. `alcance` = hasta dónde del eje se busca (m). `capa` = nivel OSM de la vía
   * que consulta: una a nivel no sube a un intercambio perfilado aunque pase por debajo casi en su mismo rumbo.
   */
  tableroEn(x: number, z: number, tx: number, tz: number, alcance = 3, capa = 1): Tablero | null {
    let mejor: Tablero | null = null, d2 = alcance * alcance;
    for (const { pts, y, media, caja, pasos, libre } of this.tableros) {
      if (pasos && capa < 1) continue;
      if (x < caja[0] - alcance || x > caja[1] + alcance || z < caja[2] - alcance || z > caja[3] + alcance) continue;
      for (let k = 1; k < pts.length; k++) {
        const [ax, az] = pts[k - 1], ux = pts[k][0] - ax, uz = pts[k][1] - az, l2 = ux * ux + uz * uz;
        if (l2 < 1e-6) continue;
        const t = ((x - ax) * ux + (z - az) * uz) / l2;
        if (t < 0 || t > 1) continue;
        const e = (x - ax - ux * t) ** 2 + (z - az - uz * t) ** 2;
        if (e >= d2 || ((tx || tz) && Math.abs(ux * tx + uz * tz) < 0.8 * Math.sqrt(l2))) continue;
        d2 = e;
        const [a, b] = pasos ?? [media + PUENTE_ESCALA.acera * 0.25, media + PUENTE_ESCALA.acera * 0.25], igual = ux * tx + uz * tz >= 0;
        const baranda = !pasos ? media + PUENTE_ESCALA.acera * 0.55 : libre?.[t < 0.5 ? k - 1 : k] ? Infinity : media + 0.7;
        mejor = { y: y[k - 1] + (y[k] - y[k - 1]) * t, media, pasoIzq: igual ? a : b, pasoDer: igual ? b : a, baranda, kerb: PUENTE_ESCALA.kerb, qx: ax + ux * t, qz: az + uz * t, d: Math.sqrt(e) };
      }
    }
    return mejor;
  }

  nuevoGrupo(): GrupoCinta {
    return { pos: [], idx: [], ids: [], uv: [], pesos: [] };
  }

  /**
   * Agrega al grupo una cinta de `ancho` metros (el ancho total) pegada al relieve a lo largo de la línea
   * [lon, lat]. `periodo` es el largo de un ciclo de la textura a lo largo de la cinta.
   */
  agregarCinta(g: GrupoCinta, linea: [number, number][], ancho: number, periodo: number, sobreRasante = false, alSuelo = false): void {
    // las líneas que cruzan el borde del terreno se recortan: fuera de él quedarían flotando
    const [bo, bs, be, bn] = this.c.relieve.bbox;
    const crudo = linea.filter(q => q[0] >= bo && q[0] <= be && q[1] >= bs && q[1] <= bn);
    if (crudo.length < 2) return;
    // se densifica (un punto cada ~30 m; cada ~6 m si va pegada al suelo) para que la cinta siga el relieve
    const paso = alSuelo ? 6 : 30;
    const pts: [number, number][] = [crudo[0]];
    for (let i = 1; i < crudo.length; i++) {
      const a = crudo[i - 1], b = crudo[i];
      const pasos = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * this.c.mLon, (b[1] - a[1]) * this.c.mLat) / paso));
      for (let t = 1; t <= pasos; t++) pts.push([a[0] + (b[0] - a[0]) * t / pasos, a[1] + (b[1] - a[1]) * t / pasos]);
    }
    const mitad = ancho / 2;
    const xs = pts.map(q => this.c.aX(q[0])), zs = pts.map(q => this.c.aZ(q[1]));
    const ini = g.pos.length / 3;
    let recorrido = 0;
    pts.forEach((q, i) => {
      const a = Math.max(0, i - 1), b = Math.min(pts.length - 1, i + 1);
      let dx = xs[b] - xs[a], dz = zs[b] - zs[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      // en las curvas cerradas el borde se corre hacia afuera (inglete) para que la cinta no se estreche
      let ancho1 = mitad;
      if (i > 0 && i < pts.length - 1) {
        const ex = xs[i] - xs[i - 1], ez = zs[i] - zs[i - 1], el = Math.hypot(ex, ez) || 1;
        ancho1 = mitad / Math.max(0.6, (dx * ex + dz * ez) / el);
      }
      // pegada al suelo (senderos): cada borde a 40 cm sobre el terreno dibujado; si no, 3 m sobre el terreno del eje
      let ya = this.c.alturaEn(q[0], q[1]) + 3, yb = ya, ma = ancho1, mb = ancho1;
      if (alSuelo) {
        const sl = (x: number, z: number) => this.c.alturaSuelo(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat) + 0.4;
        const centro = sl(xs[i], zs[i]);
        ya = Math.max(centro, sl(xs[i] - dz * ma, zs[i] + dx * ma));
        yb = Math.max(centro, sl(xs[i] + dz * mb, zs[i] - dx * mb));
      }
      // encima de una vía de la rasante (estado del pavimento): su mismo ancho y su misma superficie, apenas por encima
      const c = sobreRasante ? this.c.rasante?.consultar(xs[i], zs[i]) : null;
      if (c && c.d < 3) {
        const mismo = dx * c.tx + dz * c.tz >= 0, eje = this.c.rasante!.alturaEje(c);
        ma = Math.min(ancho1, mismo ? c.wa : c.wb);
        mb = Math.min(ancho1, mismo ? c.wb : c.wa);
        ya = (this.c.rasante!.altura(xs[i] - dz * ma, zs[i] + dx * ma) ?? eje) + 0.05;
        yb = (this.c.rasante!.altura(xs[i] + dz * mb, zs[i] - dx * mb) ?? eje) + 0.05;
      }
      const id = this.c.idEn(q[0], q[1]);
      g.pos.push(xs[i] - dz * ma, ya, zs[i] + dx * ma, xs[i] + dz * mb, yb, zs[i] - dx * mb);
      g.ids.push(id, id);
      const peso = id >= 0 ? this.c.pesoBorde(q[0], q[1], id) : 0;
      g.pesos.push(peso, peso);
      if (i) recorrido += Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
      g.uv.push(0, recorrido / periodo, 1, recorrido / periodo);
      if (i) {
        const a0 = ini + (i - 1) * 2;
        g.idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
      }
    });
  }

  /**
   * Calzada y aceras de un tramo de la rasante: la calzada va de borde a borde con su peralte (cada borde a su altura y a su
   * ancho, el que cabe entre las fachadas) y cada acera es una franja aparte, del borde de la calzada (un bordillo más arriba)
   * al borde de la acera, que sube con el terreno hacia la fachada.
   */
  private agregarCintaRasante(calzada: GrupoCinta, acera: GrupoCinta, t: TramoRasante): void {
    const n = t.x.length, periodo = ANCHO_VIA[t.clase] * 1.8, bord = this.c.rasante!.bordillo;
    const ini = calzada.pos.length / 3, iniA = acera.pos.length / 3;
    // bajo una plaza que va sobre la vía (el peaje) la cinta se corta: la dibuja el pavimento de la plaza, con sus carriles
    // (solo dentro del contorno de su pavimento, que se angosta hacia los extremos: las vías vecinas que pasan al lado se conservan)
    const plazas = this.c.equipamientos.filter(q => q.datos.modelo.sobreVia && q.datos.modelo.plaza).map(q => {
      const c = q.datos.modelo.plaza!, f = 0.97;                  // 3 % hacia adentro: el borde de la cinta queda bajo el pavimento
      return { x: q.x, z: q.z, yaw: q.yaw ?? 0, xs: c.map(p => p[0] * f), zs: c.map(p => p[1] * f) };
    });
    const bajoPlaza = (x: number, z: number) => plazas.some(q => {
      const dx = x - q.x, dz = z - q.z;
      return puntoEnPoligono(dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw), dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw), q.xs, q.zs);
    });
    const fuera = t.x.map((x, i) => !bajoPlaza(x, t.z[i]));
    let recorrido = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = t.x[b] - t.x[a], dz = t.z[b] - t.z[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      // inglete en las curvas, como en agregarCinta
      let f = 1;
      if (i > 0 && i < n - 1) {
        const ex = t.x[i] - t.x[i - 1], ez = t.z[i] - t.z[i - 1], el = Math.hypot(ex, ez) || 1;
        f = 1 / Math.max(0.6, (dx * ex + dz * ez) / el);
      }
      const id = this.c.idEn(t.lon[i], t.lat[i]), peso = id >= 0 ? this.c.pesoBorde(t.lon[i], t.lat[i], id) : 0;
      const nx = -dz * f, nz = dx * f;          // lado a
      const x = t.x[i], z = t.z[i];
      calzada.pos.push(x + nx * t.wa[i], t.ya[i], z + nz * t.wa[i], x - nx * t.wb[i], t.yb[i], z - nz * t.wb[i]);
      calzada.ids.push(id, id);
      calzada.pesos.push(peso, peso);
      if (i) recorrido += Math.hypot(x - t.x[i - 1], z - t.z[i - 1]);
      calzada.uv.push(0, recorrido / periodo, 1, recorrido / periodo);
      // aceras: [interior a, exterior a, interior b, exterior b]
      acera.pos.push(
        x + nx * t.wa[i], t.ya[i] + bord, z + nz * t.wa[i], x + nx * t.aa[i], t.yaa[i], z + nz * t.aa[i],
        x - nx * t.wb[i], t.yb[i] + bord, z - nz * t.wb[i], x - nx * t.ab[i], t.yab[i], z - nz * t.ab[i]);
      for (let k = 0; k < 4; k++) { acera.ids.push(id); acera.pesos.push(peso); acera.uv.push(0.5, 0.5); }
      if (i && (fuera[i] || fuera[i - 1])) {
        const c0 = ini + (i - 1) * 2, a0 = iniA + (i - 1) * 4;
        calzada.idx.push(c0, c0 + 2, c0 + 1, c0 + 1, c0 + 2, c0 + 3);
        acera.idx.push(a0, a0 + 4, a0 + 1, a0 + 1, a0 + 4, a0 + 5, a0 + 2, a0 + 6, a0 + 3, a0 + 3, a0 + 6, a0 + 7);
      }
    }
  }

  /**
   * Plazas que van sobre la vía (el peaje): se nivelan como en la obra. La plaza queda plana a la cota de la calzada en su centro;
   * el terreno bajo su pavimento se rebaja a esa cota y, hasta NIVELA m afuera, empalma suave con el de siempre (si no, el
   * césped de la ladera asoma por encima del pavimento). Las vías que llegan bajan con el mismo empalme para entrar a ras de la
   * plaza. Se cambian el relieve (que usa alturaEn), la malla del terreno y la rasante, antes de dibujar vías y edificios.
   */
  nivelarPlazas(): void {
    const NIVELA = 40;
    const suave = (d: number) => { const t = Math.min(1, d / NIVELA); return t * t * (3 - 2 * t); };
    let cambio = false;
    for (const q of this.c.equipamientos) {
      const m = q.datos.modelo;
      if (!m.sobreVia || !m.plaza || !m.losa) continue;
      const yaw = q.yaw ?? 0, co = Math.cos(yaw), si = Math.sin(yaw), ld = m.losa[1];
      const cota = Math.max(...[-ld / 4, -ld / 8, ld / 8, ld / 4].map(b => this.calzadaXZ(q.x + b * si, q.z + b * co))) + 0.05;
      q.cota = cota;
      const xs = m.plaza.map(p => p[0]), zs = m.plaza.map(p => p[1]);
      // distancia (m) de un punto del modelo al pavimento de la plaza: 0 adentro
      const afuera = (x: number, z: number): number => {
        const dx = x - q.x, dz = z - q.z, lx = dx * co - dz * si, lz = dx * si + dz * co;
        if (puntoEnPoligono(lx, lz, xs, zs)) return 0;
        let d = Infinity;
        for (let i = 0; i < xs.length; i++) {
          const j = (i + 1) % xs.length, sx = xs[j] - xs[i], sz = zs[j] - zs[i], ll = sx * sx + sz * sz;
          const t = Math.max(0, Math.min(1, ((lx - xs[i]) * sx + (lz - zs[i]) * sz) / ll));
          d = Math.min(d, Math.hypot(lx - xs[i] - sx * t, lz - zs[i] - sz * t));
        }
        return d;
      };
      const bajar = (y: number, d: number, piso: number) => Math.min(y, piso + (y - piso) * suave(d));
      // relieve y malla del terreno: un vértice de la malla por punto del relieve (k = j·nx + i)
      const { nx, ny, bbox: [o, s, e, n], min } = this.c.relieve;
      const alcance = m.radio + NIVELA + 30, pos = this.c.capaTerreno.atributo, base = this.c.capaTerreno.base;
      const lon0 = this.c.lon0 + (q.x - alcance) / this.c.mLon, lon1 = this.c.lon0 + (q.x + alcance) / this.c.mLon;
      const lat0 = this.c.lat0 - (q.z + alcance) / this.c.mLat, lat1 = this.c.lat0 - (q.z - alcance) / this.c.mLat;
      const i0 = Math.max(0, Math.floor((lon0 - o) / (e - o) * (nx - 1))), i1 = Math.min(nx - 1, Math.ceil((lon1 - o) / (e - o) * (nx - 1)));
      const j0 = Math.max(0, Math.floor((n - lat1) / (n - s) * (ny - 1))), j1 = Math.min(ny - 1, Math.ceil((n - lat0) / (n - s) * (ny - 1)));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * nx + i, x = pos.getX(k), z = pos.getZ(k), d = afuera(x, z);
          if (d >= NIVELA) continue;
          const y = pos.getY(k), nuevo = bajar(y, d, cota - 0.35);
          if (nuevo >= y) continue;
          pos.setY(k, nuevo);
          base[k] = nuevo;
          this.c.alturas[k] = Math.round((nuevo / EXAGERACION + min) * 10);
          cambio = true;
        }
      }
      // vías de la rasante que llegan: mismo empalme, a ras de la plaza
      for (const t of this.c.rasante?.tramos ?? []) {
        for (let i = 0; i < t.x.length; i++) {
          if (Math.abs(t.x[i] - q.x) > alcance || Math.abs(t.z[i] - q.z) > alcance) continue;
          const d = afuera(t.x[i], t.z[i]);
          if (d >= NIVELA) continue;
          t.ya[i] = bajar(t.ya[i], d, cota + 0.05); t.yb[i] = bajar(t.yb[i], d, cota + 0.05);
          t.yaa[i] = bajar(t.yaa[i], d, cota + 0.2); t.yab[i] = bajar(t.yab[i], d, cota + 0.2);
        }
      }
    }
    if (!cambio) return;
    this.c.capaTerreno.atributo.needsUpdate = true;
    this.c.terreno.geometry.computeVertexNormals();
    (this.c.terreno.geometry.getAttribute('normal') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Altura de la calzada en (x, z) del modelo: la de la rasante si hay una vía ahí, o 3 m sobre el terreno como antes. */
  calzadaXZ(x: number, z: number, capa = 0): number {
    const c = this.c.rasante?.consultar(x, z, capa);
    return c && c.d < 3 ? this.c.rasante!.alturaEje(c) : this.c.alturaXZ(x, z) + 3;
  }

  /** Malla de un grupo de cintas; `bajar` la hunde unos metros (para bordes) y `orden` decide qué se pinta encima. */
  crearCinta(g: GrupoCinta, color: string, bajar: number, orden: number, textura?: THREE.Texture, opacidad = 1): THREE.Mesh | null {
    if (!g.pos.length) return null;
    const pos = new Float32Array(g.pos.length);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = g.pos[i]; pos[i + 1] = g.pos[i + 1] - bajar; pos[i + 2] = g.pos[i + 2]; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.setIndex(Array.isArray(g.idx) ? g.idx : new THREE.BufferAttribute(g.idx as Uint32Array, 1));   // tipado: cauces (T37)
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: textura ? '#ffffff' : color, map: textura ?? null, side: THREE.DoubleSide,
      transparent: opacidad < 1, opacity: opacidad, depthWrite: opacidad >= 1,
      polygonOffset: true, polygonOffsetFactor: -3 - orden, polygonOffsetUnits: -3 - orden,
    }));
    m.renderOrder = orden;
    this.c.escena.add(m);
    this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, g.ids, g.pesos);
    this.c.capaAmbiente.registrarSinLuz(m.material);
    return m;
  }

  /** Prueba «este punto cae dentro de una huella del catastro» con una grilla de 40 m; sin catastro, nunca. */
  private crearTestHuellas(): (x: number, z: number) => boolean {
    const cat = this.c.catastroVias;
    if (!cat?.e) return () => false;
    const polis: { px: number[]; pz: number[]; x0: number; x1: number; z0: number; z1: number }[] = [];
    const celdas = new Map<number, number[]>();
    for (const e of cat.e) {
      if (e.length < 7) continue;
      const pts = this.c.desdeDeltas(e, cat.k, 1);
      const px = pts.map(q => this.c.aX(q[0])), pz = pts.map(q => this.c.aZ(q[1]));
      const a = { px, pz, x0: Math.min(...px), x1: Math.max(...px), z0: Math.min(...pz), z1: Math.max(...pz) };
      const k = polis.push(a) - 1;
      for (let i = Math.floor(a.x0 / 40); i <= Math.floor(a.x1 / 40); i++)
        for (let j = Math.floor(a.z0 / 40); j <= Math.floor(a.z1 / 40); j++) {
          const kk = i * 100003 + j;
          (celdas.get(kk) ?? celdas.set(kk, []).get(kk)!).push(k);
        }
    }
    return (x, z) => (celdas.get(Math.floor(x / 40) * 100003 + Math.floor(z / 40)) ?? []).some(k => {
      const a = polis[k];
      return x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && puntoEnPoligono(x, z, a.px, a.pz);
    });
  }

  /** Contornos (calzada y acera) de un cruce con vías que llegan, y a qué distancia del centro queda la boca de cada una; null si no los lleva. */
  private contornosNodo(n: { x: number; z: number; cierre: number | null; brazos: number[] }, ras: Rasante, enHuella?: (x: number, z: number) => boolean):
    { calzada: Brazo[]; cCalzada: [number, number][]; cAcera: [number, number][]; cortes: number[]; brazoPunto: number[]; brazoAcera: number[]; anden: number } | null {
    const c = ras.consultar(n.x, n.z);
    if (!c || n.cierre !== null || n.brazos.length < 2) return null;
    const medidas = n.brazos.map(ang => {
      const q = ras.consultar(n.x + Math.cos(ang) * 6, n.z + Math.sin(ang) * 6);
      return q && q.d < 2 ? { ang, w: (q.wa + q.wb) / 2, a: (q.aa + q.ab) / 2 } : { ang, w: c.wa, a: c.aa };
    });
    const calzada = limpiarBrazos(medidas.map(m => ({ ang: m.ang, w: m.w } as Brazo)));
    const aceras = limpiarBrazos(medidas.map(m => ({ ang: m.ang, w: Math.max(m.a, m.w) } as Brazo)));
    const wMin = Math.min(...calzada.map(b => b.w)), radio = Math.min(7, Math.max(3.5, wMin * 1.3));
    const dAcera = aceras.reduce((t, b) => t + b.w, 0) / aceras.length - calzada.reduce((t, b) => t + b.w, 0) / calzada.length;
    // el radio de las esquinas baja (hasta 2 m) mientras alguna esquina del asfalto o de la acera caiga sobre una construcción
    let r = radio;
    for (let intento = 0; ; intento++) {
      // primero cada contorno con sus propias bocas; luego los dos con la boca más lejana de cada vía: si la acera cortara más
      // afuera que el asfalto, la franja entre ambos saldría en diagonal desde la boca y quedaría como una cuña clara
      const cC: number[] = [], cA: number[] = [], rA = r + Math.max(0, dAcera);
      if (!contornoCruce(n.x, n.z, calzada, r, cC) || !contornoCruce(n.x, n.z, aceras, rA, cA) || cC.length !== cA.length) return null;
      const comun = cC.map((v, i) => Math.max(v, cA[i]));
      const cortes: number[] = [], brazoPunto: number[] = [], brazoAcera: number[] = [];
      const cCalzada = contornoCruce(n.x, n.z, calzada, r, cortes, brazoPunto, comun), cAcera = contornoCruce(n.x, n.z, aceras, rA, undefined, brazoAcera, comun);
      if (!cCalzada || !cAcera) return null;
      const pisa = enHuella && (cCalzada.some((q, i) => brazoPunto[i] < 0 && enHuella(q[0], q[1])) || cAcera.some((q, i) => brazoAcera[i] < 0 && enHuella(q[0], q[1])));
      // lo más ancho que puede quedar la acera del cruce: la mayor que traen las vías (sin acera propia, el cruce tampoco la pone)
      const anden = Math.max(0, ...aceras.map((b, i) => b.w - (calzada[i]?.w ?? b.w)));
      if (!pisa || r <= 2.05 || intento >= 4) return { calzada, cCalzada, cAcera, cortes, brazoPunto, brazoAcera, anden };
      r = Math.max(2, r * 0.7);
    }
  }

  /** El tramo sin los `ini` m del principio y los `fin` m del final (con puntos interpolados en los nuevos extremos); null si no queda nada. */
  private recortarTramo(t: TramoRasante, ini: number, fin: number): TramoRasante | null {
    if (ini <= 0 && fin <= 0) return t;
    const n = t.x.length, s = [0];
    for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(t.x[i] - t.x[i - 1], t.z[i] - t.z[i - 1]));
    const largo = s[n - 1], a = Math.min(Math.max(ini, 0), largo * 0.45), b = largo - Math.min(Math.max(fin, 0), largo * 0.45);
    if (b - a < 1) return null;
    const campos = ['x', 'z', 'lon', 'lat', 'wa', 'wb', 'aa', 'ab', 'ya', 'yb', 'yaa', 'yab'] as const;
    const salida: Record<string, number[]> = {};
    for (const c of campos) salida[c] = [];
    const poner = (d: number, i: number) => {       // punto a distancia d, dentro del segmento i-1..i
      const f = s[i] === s[i - 1] ? 0 : (d - s[i - 1]) / (s[i] - s[i - 1]);
      for (const c of campos) salida[c].push(t[c][i - 1] + (t[c][i] - t[c][i - 1]) * f);
    };
    let k = 1;
    while (k < n - 1 && s[k] <= a) k++;
    poner(a, k);
    for (let i = 0; i < n; i++) if (s[i] > a + 0.01 && s[i] < b - 0.01) for (const c of campos) salida[c].push(t[c][i]);
    let m = n - 1;
    while (m > 1 && s[m - 1] >= b) m--;
    poner(b, m);
    return { ...t, ...salida } as TramoRasante;
  }

  /** Vías como cintas pegadas al relieve: principales con borde oscuro, locales claras, senderos finos. */
  async construirVias(d: Compacto): Promise<void> {
    let t0 = performance.now();   // por tandas de ~25 ms, para no congelar la página
    const grupos = [this.nuevoGrupo(), this.nuevoGrupo(), this.nuevoGrupo()];
    const ras = this.c.rasante;
    const aceraP = this.nuevoGrupo(), aceraL = this.nuevoGrupo();
    // senderos por tipo de OSM (andén o sendero peatonal, escalera, ciclorruta, sendero de tierra, camino): cada uno con su ancho y su cara
    const sendas = new Map<string, GrupoCinta>();
    for (const [idx, v] of d.v!.entries()) {
      if (performance.now() - t0 > 25) { if (await this.c.ceder()) return; t0 = performance.now(); }
      // con rasante, las principales y locales salen de ella (ancho entre fachadas y altura asentada); los senderos, de siempre
      if (v[0] > 2 || (ras && v[0] < 2)) continue;
      if (v[0] === 2) {
        const m = this.c.viasMeta?.v[idx], tipo = m ? this.c.viasMeta!.h[m[8]] : 'path';
        const clase = tipoSenda(tipo, m?.[2] ?? 0);
        if (clase === 'escalera') continue;          // las arma construirEscaleras, también con teselas
        if (!sendas.has(clase)) sendas.set(clase, this.nuevoGrupo());
        const ancho = SENDAS[clase].ancho;
        this.agregarCinta(sendas.get(clase)!, this.c.desdeDeltas(v, d.k, 1), ancho, clase === 'escalera' ? 1.6 : ancho * 1.8, false, true);
        continue;
      }
      this.agregarCinta(grupos[v[0]], this.c.desdeDeltas(v, d.k, 1), ANCHO_VIA[v[0]], ANCHO_VIA[v[0]] * 1.8, false, v[0] === 2);
    }
    // cruces con contorno propio: las vías que llegan se recortan en la boca del contorno, que cubre el resto (una vía que remata en
    // T no debe seguir hasta el eje de la otra: su acera atravesaría el asfalto del cruce)
    const nodos = this.nodosViales(ras ? { ...ras.datos, v: ras.datos.v.filter((_, i) => !this.filasDesnivel.has(i)) } : d);
    const enHuella = this.crearTestHuellas();
    const contornos = new Map<string, { cortes: number[]; angs: number[] }>();
    const claveNodo = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
    // superficie por unión (scripts/generar_calzada.py): sus vías ya no llevan acera propia ni cruces con contorno; su cinta solo
    // pone las rayas (recortada donde empieza el cruce) y la unión pone calzada, esquinas curvas y acera
    const union = ras ? this.c.calzadaUnion : null;
    const nudosUnion = new Set<string>();
    const sinAcera = this.nuevoGrupo();
    if (union && ras) ras.tramos.forEach((t, i) => {
      if (!union.cortes[i]) return;
      nudosUnion.add(claveNodo(t.x[0], t.z[0]));
      nudosUnion.add(claveNodo(t.x[t.x.length - 1], t.z[t.z.length - 1]));
    });
    if (ras) for (const n of nodos) {
      if (nudosUnion.has(claveNodo(n.x, n.z))) continue;
      const c = this.contornosNodo(n, ras, enHuella);
      if (c) contornos.set(claveNodo(n.x, n.z), { cortes: c.cortes, angs: c.calzada.map(b => b.ang) });
    }
    if (ras) for (const [it, t] of ras.tramos.entries()) {
      if (performance.now() - t0 > 25) { if (await this.c.ceder()) return; t0 = performance.now(); }
      if (this.filasDesnivel.has(it)) continue;            // la arma construirDesniveles, también con teselas
      const cu = union?.cortes[it];
      if (cu) {
        const tr = t.x.length >= 2 ? this.recortarTramo(t, cu[0] / 10, cu[1] / 10) : t;
        if (tr) this.agregarCintaRasante(grupos[t.clase], sinAcera, tr);
        continue;
      }
      const corte = (i: number, j: number): number => {
        const c = contornos.get(claveNodo(t.x[i], t.z[i]));
        if (!c) return 0;
        const ang = Math.atan2(t.z[j] - t.z[i], t.x[j] - t.x[i]);
        let mejor = 0, dm = Infinity;
        c.angs.forEach((a, k) => { const dd = Math.abs(Math.atan2(Math.sin(a - ang), Math.cos(a - ang))); if (dd < dm) { dm = dd; mejor = k; } });
        return dm < 0.5 ? c.cortes[mejor] : 0;
      };
      const n = t.x.length;
      const tr = n >= 2 ? this.recortarTramo(t, corte(0, 1), corte(n - 1, n - 2)) : t;
      if (tr) this.agregarCintaRasante(grupos[t.clase], t.clase === 0 ? aceraP : aceraL, tr);
    }
    const [principal, local, sendero] = grupos;
    // remates: un disco de asfalto en cada cruce (une las cintas que llegan con distinto rumbo) y una media luna que cierra
    // cada vía sin salida; el mismo disco, más ancho y debajo, hace de acera
    const asfaltoP = this.nuevoGrupo(), asfaltoL = this.nuevoGrupo();
    for (const n of nodos) {
      if (performance.now() - t0 > 25) { if (await this.c.ceder()) return; t0 = performance.now(); }
      if (nudosUnion.has(claveNodo(n.x, n.z))) continue;           // lo cubre la unión
      const [dest, acera] = n.clase === 0 ? [asfaltoP, aceraP] : [asfaltoL, aceraL];
      const a0 = n.cierre === null ? 0 : n.cierre - Math.PI / 2, a1 = n.cierre === null ? Math.PI * 2 : n.cierre + Math.PI / 2;
      const c = ras?.consultar(n.x, n.z);
      if (ras && c) {
        // el cruce toma el ancho de las calles que llegan y se pega a su superficie, no a una cota fija sobre el terreno
        const centro = ras.alturaEje(c), altura = (x: number, z: number) => ras.altura(x, z) ?? centro;
        // intersección con bordillos curvos: el contorno sale de las vías que llegan (su semiancho a 6 m del cruce)
        const cn = this.contornosNodo(n, ras, enHuella);
        if (cn) {
          const { cCalzada, cAcera } = cn;
          if (cCalzada && cAcera) {
            // un poco por encima de las cintas que llegan: así tapa sus rayas de carril dentro del cruce (si no, se cruzan y titilan)
            this.agregarContornoCruce(dest, n.x, n.z, cCalzada, (x, z) => altura(x, z) + 0.06);
            // andén: una franja entre el contorno del asfalto y el de la acera, solo en las esquinas (no en la boca de cada vía): así no
            // hay triángulos de acera que crucen el asfalto y asomen como astillas
            // solo si los dos contornos tienen la misma estructura (mismos puntos de boca y de esquina, en el mismo orden): si no, las
            // franjas se cruzarían en cuñas; en ese caso el cruce queda sin acera propia (las de las vías llegan hasta su boca)
            if (cn.anden >= 0.4 && cn.brazoPunto.length === cn.brazoAcera.length && cn.brazoPunto.every((v, i) => v === cn.brazoAcera[i])) {
              {
                const px = cCalzada.map(q => q[0]), pz = cCalzada.map(q => q[1]);
                this.agregarFranjaAcera(acera, cCalzada, cAcera, cn.brazoPunto, Math.min(4.5, cn.anden * 1.5 + 0.5), (x, z) => altura(x, z) + ras.bordillo,
                  (x, z) => puntoEnPoligono(x, z, px, pz) || (ras.consultar(x, z)?.d ?? 1) < -0.1);
              }
            }
            continue;
          }
        }
        this.agregarDisco(dest, n.x, n.z, Math.max(c.wa, c.wb) * 1.02, a0, a1, (x, z) => altura(x, z) + 0.06);
        this.agregarDisco(acera, n.x, n.z, Math.max(c.aa, c.ab), a0, a1, (x, z) => altura(x, z) - 0.05);
        continue;
      }
      const r = ANCHO_VIA[n.clase] / 2;
      this.agregarDisco(dest, n.x, n.z, r * 1.02, a0, a1);
      this.agregarDisco(acera, n.x, n.z, r * (n.clase === 0 ? 1.3 : 1.35), a0, a1);
    }
    if (union && ras) {
      // la unión va justo debajo de las cintas (que ponen las rayas encima) y pegada a la rasante
      // se dibuja al final de la carga: mientras su hilo termina, el mapa arma lo demás
      this.c.pintarCalzada = async () => {
        const m = await this.c.calzadaHilo!.mallas(ras, () => this.c.ceder());
        if (!m || this.c.destruido) return;
        const uP = this.nuevoGrupo(), uL = this.nuevoGrupo();
        this.agregarMalla(uP, m.principal);
        if (await this.c.ceder()) return;
        this.agregarMalla(uL, m.local);
        if (await this.c.ceder()) return;
        this.agregarMalla(aceraL, m.acera);
        this.c.enCapa('calzada/calzada principal', this.c.teselar(this.crearCinta(uP, '#3e4146', 0, 0.6)));
        this.c.enCapa('calzada/calzada local', this.c.teselar(this.crearCinta(uL, '#55585d', 0, 0.5)));
        this.c.enCapa('aceras/acera local', this.c.teselar(this.crearCinta(aceraL, '#b4b5b2', 0, 0)));       // la de las cintas y cruces más la de la unión
        this.c.calzadaHilo = null;
      };
    }
    if (ras) {
      // aceras: franjas propias a cada lado, un bordillo por encima de la calzada
      this.c.enCapa('aceras/acera principal', this.c.teselar(this.crearCinta(aceraP, '#a9aaa8', 0, 0)));
      if (!union) this.c.enCapa('aceras/acera local', this.c.teselar(this.crearCinta(aceraL, '#b4b5b2', 0, 0)));
    } else {
      // acera / cuneta: la misma cinta, más ancha y apenas por debajo, en gris claro
      this.c.enCapa('aceras/cuneta principal', this.c.teselar(this.crearCinta({ ...principal, pos: this.ensanchar(principal.pos, 1.3) }, '#a9aaa8', 1, 0)));
      this.c.enCapa('aceras/cuneta local', this.c.teselar(this.crearCinta({ ...local, pos: this.ensanchar(local.pos, 1.35) }, '#b4b5b2', 1, 0)));
      this.c.enCapa('aceras/acera principal', this.c.teselar(this.crearCinta(aceraP, '#a9aaa8', 1, 0)));
      this.c.enCapa('aceras/acera local', this.c.teselar(this.crearCinta(aceraL, '#b4b5b2', 1, 0)));
    }
    // asfalto con sus rayas
    this.c.enCapa('franjas/carriles principales con rayas', this.c.teselar(this.crearCinta(principal, '', 0, 1, this.texturaVia('principal'))));
    this.c.enCapa('franjas/carriles locales con rayas', this.c.teselar(this.crearCinta(local, '', 0, 1, this.texturaVia('local'))));
    // el cruce de una principal queda por encima del de una local: si dos cruces vecinos se traslapan con el mismo desfase de
    // profundidad, los dos grises se pelean píxel a píxel y salen astillas
    this.c.enCapa('calzada/cruces principales', this.c.teselar(this.crearCinta(asfaltoP, '#3e4146', 0, 2)));
    this.c.enCapa('calzada/cruces locales', this.c.teselar(this.crearCinta(asfaltoL, '#55585d', 0, 1.5)));
    this.c.enCapa('vías/sendero', this.crearCinta(sendero, '#a98f66', 0, 1));
    for (const [clase, g] of sendas) this.c.enCapa(`vías/senda ${clase}`, this.crearCinta(g, SENDAS[clase].color, 0, 1));
  }

  /**
   * Escaleras peatonales: peldaños de lado a lado del corredor y pasamanos amarillos en los dos bordes, como son en los
   * barrios de ladera. No van en las teselas (grupo «senderos»): son pocas y se arman en la app en los dos modos.
   */
  construirEscaleras(d: Compacto): void {
    const meta = this.c.viasMeta;
    if (!meta) return;
    const g = this.nuevoGrupo();
    const postes: THREE.Matrix4[] = [], tubos: THREE.Matrix4[] = [];
    const eje = new THREE.Vector3(0, 0, 1), giro = new THREE.Quaternion(), recto = new THREE.Quaternion();
    const caja = (a: THREE.Vector3, b: THREE.Vector3, grueso: number) => {
      const dir = b.clone().sub(a), largo = dir.length();
      giro.setFromUnitVectors(eje, dir.normalize());
      return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), giro, new THREE.Vector3(grueso, grueso, largo));
    };
    for (const [idx, v] of d.v!.entries()) {
      const m = meta.v[idx];
      if (v[0] !== 2 || !m || meta.h[m[8]] !== 'steps') continue;
      // el trazo de OSM llega hasta el eje de la calle: cada tramo se corta en el borde de la calzada
      for (const tramo of this.fueraDeCalzada(this.c.desdeDeltas(v, d.k, 1))) {
        const desde = g.pos.length / 3;
        this.agregarCinta(g, tramo, ANCHO_ESCALERA, 1.6, false, true);
        const hasta = g.pos.length / 3;
        // cada corte de la cinta son dos vértices: uno por borde
        for (const lado of [0, 1]) {
          let antes: THREE.Vector3 | null = null;
          for (let k = desde; k < hasta; k += 2) {
            const punto = (n: number) => new THREE.Vector3().fromArray(g.pos, n * 3).lerp(new THREE.Vector3().fromArray(g.pos, (n ^ 1) * 3), 0.05);
            const aqui = punto(k + lado);
            const partes = antes ? Math.max(1, Math.round(antes.distanceTo(aqui) / PASO_POSTES)) : 1;
            for (let t = antes ? 1 : partes; t <= partes; t++) {
              const p = antes ? antes.clone().lerp(aqui, t / partes) : aqui;
              postes.push(new THREE.Matrix4().compose(p.clone().setY(p.y + ALTO_PASAMANOS / 2), recto, new THREE.Vector3(0.22, ALTO_PASAMANOS, 0.22)));
            }
            if (antes) tubos.push(caja(antes.clone().setY(antes.y + ALTO_PASAMANOS), aqui.clone().setY(aqui.y + ALTO_PASAMANOS), 0.26));
            antes = aqui;
          }
        }
      }
    }
    if (!postes.length) return;
    this.c.enCapa('senderos/escaleras', this.crearCinta(g, '#ffffff', 0, 1, this.texturaEscalera()));
    const barandas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: COLOR_BARANDA, roughness: 0.6 }), postes.length + tubos.length);
    [...postes, ...tubos].forEach((mat, i) => barandas.setMatrixAt(i, mat));
    this.c.enCapa('senderos/pasamanos', barandas);
  }

  /** Los tramos de una línea (lon, lat) que no pisan la calzada, con los cortes a menos de 1 m de su borde. */
  private fueraDeCalzada(linea: [number, number][]): [number, number][][] {
    const tramos: [number, number][][] = [];
    let tramo: [number, number][] = [];
    const cerrar = () => { if (tramo.length > 1) tramos.push(tramo); tramo = []; };
    for (let i = 1; i < linea.length; i++) {
      const a = linea[i - 1], b = linea[i];
      const pasos = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * this.c.mLon, (b[1] - a[1]) * this.c.mLat)));
      for (let t = i === 1 ? 0 : 1; t <= pasos; t++) {
        const q: [number, number] = [a[0] + (b[0] - a[0]) * t / pasos, a[1] + (b[1] - a[1]) * t / pasos];
        const via = this.c.rasante?.consultar(this.c.aX(q[0]), this.c.aZ(q[1]));
        if (via && via.d < 0.3) cerrar(); else tramo.push(q);
      }
    }
    cerrar();
    return tramos;
  }

  /** Escalera: peldaños de concreto, dos por ciclo, con la huella clara y la contrahuella sombreada. */
  texturaEscalera(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#b3afa4'; x.fillRect(0, 0, 32, 64);
    x.fillStyle = '#7c786f';
    x.fillRect(0, 0, 32, 5); x.fillRect(0, 32, 32, 5);
    x.fillStyle = '#d0ccc1';
    x.fillRect(0, 5, 32, 4); x.fillRect(0, 37, 32, 4);
    x.fillStyle = '#6a665e'; x.fillRect(0, 0, 2, 64); x.fillRect(30, 0, 2, 64);
    const t = new THREE.CanvasTexture(c);
    t.name = 'escalera';   // T41: las teselas piden la textura por su nombre
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  /**
   * Cruces y extremos de las vías principales y locales: un vértice compartido por dos o más trazos es un cruce (`cierre` nulo,
   * disco completo, con el radio de la vía más ancha) y el extremo de un solo trazo es un fin de vía (`cierre` = rumbo hacia
   * afuera, media luna). Los vértices de una curva, que solo aparecen una vez, no cuentan, ni el punto donde OSM solo corta una vía
   * en dos que siguen derecho (en una caseta de peaje, un puente o un cambio de nombre): ahí no hay cruce y el disco sería una mancha.
   */
  private nodosViales(d: Compacto): { x: number; z: number; clase: number; cierre: number | null; brazos: number[] }[] {
    const [bo, bs, be, bn] = this.c.relieve.bbox;
    const acc = new Map<string, { x: number; z: number; clase: number; n: number; cierre: number | null; brazos: number[] }>();
    for (const v of d.v!) {
      if (v[0] > 1) continue;
      const l = this.c.desdeDeltas(v, d.k, 1);
      if (l.length < 2) continue;
      l.forEach((q, i) => {
        const extremo = i === 0 || i === l.length - 1;
        if (q[0] < bo || q[0] > be || q[1] < bs || q[1] > bn) return;
        const x = this.c.aX(q[0]), z = this.c.aZ(q[1]), k = `${Math.round(x / 2)},${Math.round(z / 2)}`;
        let cierre: number | null = null;
        if (extremo) {
          const o = l[i === 0 ? 1 : i - 1];
          cierre = Math.atan2(z - this.c.aZ(o[1]), x - this.c.aX(o[0]));
        }
        // rumbo de cada brazo que sale del vértice por esta vía
        const brazos = [i - 1, i + 1].filter(j => j >= 0 && j < l.length).map(j => Math.atan2(this.c.aZ(l[j][1]) - z, this.c.aX(l[j][0]) - x));
        const previo = acc.get(k);
        if (previo) {
          previo.n++;
          previo.clase = Math.min(previo.clase, v[0]);
          previo.cierre = null;
          previo.brazos.push(...brazos);
        } else acc.set(k, { x, z, clase: v[0], n: 1, cierre, brazos });
      });
    }
    // dos brazos casi opuestos (±25°): la misma vía que sigue, cortada en dos trazos
    const sigue = (b: number[]) => b.length === 2 && Math.abs(Math.abs(Math.atan2(Math.sin(b[0] - b[1]), Math.cos(b[0] - b[1]))) - Math.PI) < 0.44;
    // un vértice de curva (n = 1 y no es extremo) no es nodo; el extremo suelto sí, como cierre
    return [...acc.values()].filter(a => a.cierre !== null || (a.n > 1 && !sigue(a.brazos)));
  }

  /**
   * Superficie del cruce desde su centro hasta su contorno (utils/interseccion.ts), pegada a lo que da `altura`. Va en anillos
   * concéntricos y no en un solo abanico: con triángulos largos de un vértice central a uno lejano, en una vía que sube o baja
   * el plano pasa por encima de la calzada y asoma como una cuña.
   */
  private agregarContornoCruce(g: GrupoCinta, cx: number, cz: number, contornoBruto: [number, number][], altura: (x: number, z: number) => number): void {
    // los lados rectos del contorno traen solo dos puntos: se parten cada ~2 m para que la altura (sobre todo el hundido de la
    // acera bajo el asfalto) cambie en la frontera y no en un triángulo largo que corta en diagonal
    const contorno: [number, number][] = [];
    contornoBruto.forEach((a, i) => {
      const b = contornoBruto[(i + 1) % contornoBruto.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let j = 0; j < k; j++) contorno.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
    });
    const ini = g.pos.length / 3, m = contorno.length, ANILLOS = 6;
    const punto = (px: number, pz: number) => {
      const lon = this.c.lon0 + px / this.c.mLon, lat = this.c.lat0 - pz / this.c.mLat;
      const id = this.c.idEn(lon, lat);
      g.pos.push(px, altura(px, pz), pz);
      g.ids.push(id);
      g.pesos.push(id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0);
      g.uv.push(0.5, 0.5);
    };
    punto(cx, cz);
    for (let r = 1; r <= ANILLOS; r++) {
      const f = r / ANILLOS;
      for (const [x, z] of contorno) punto(cx + (x - cx) * f, cz + (z - cz) * f);
    }
    const v = (r: number, i: number) => ini + 1 + (r - 1) * m + (i % m);
    for (let i = 0; i < m; i++) g.idx.push(ini, v(1, i), v(1, i + 1));
    for (let r = 1; r < ANILLOS; r++) {
      for (let i = 0; i < m; i++) g.idx.push(v(r, i), v(r + 1, i), v(r + 1, i + 1), v(r, i), v(r + 1, i + 1), v(r, i + 1));
    }
  }

  /**
   * Franja de acera entre el contorno del asfalto de un cruce y el de su acera (mismos puntos, mismo orden): solo los tramos de las
   * esquinas; el que une los dos puntos de la boca de una misma vía queda abierto, ahí sigue la calzada.
   */
  private agregarFranjaAcera(g: GrupoCinta, interior: [number, number][], exterior: [number, number][], brazo: number[], ancho: number, altura: (x: number, z: number) => number, cubierto: (x: number, z: number) => boolean): void {
    const m = interior.length;
    const ini = g.pos.length / 3;
    const punto = (px: number, pz: number, y: number) => {
      const lon = this.c.lon0 + px / this.c.mLon, lat = this.c.lat0 - pz / this.c.mLat;
      const id = this.c.idEn(lon, lat);
      g.pos.push(px, y, pz);
      g.ids.push(id);
      g.pesos.push(id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0);
      g.uv.push(0.5, 0.5);
    };
    // el borde exterior sigue al interior (el bordillo del asfalto) y apenas sube hacia la fachada: si tomara la altura de lo que
    // tenga debajo (otra calle, el terreno de un corte), la franja quedaría inclinada metros y se vería como una cuña clara
    for (let i = 0; i < m; i++) {
      const yi = altura(interior[i][0], interior[i][1]);
      punto(interior[i][0], interior[i][1], yi);
      punto(exterior[i][0], exterior[i][1], Math.min(yi + 0.3, Math.max(yi - 0.05, altura(exterior[i][0], exterior[i][1]))));
    }
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      if (brazo[i] >= 0 && brazo[i] === brazo[j]) continue;       // la boca de la vía
      // el lado recto que va de una boca lejana (una Y, una vía que sigue derecho) a su esquina: la vía real se curva en esos
      // metros y una franja recta se separa de su borde y se mete en el asfalto
      if ((brazo[i] >= 0 || brazo[j] >= 0) && Math.hypot(interior[i][0] - interior[j][0], interior[i][1] - interior[j][1]) > 6) continue;
      // la franja no puede ser más ancha que la acera de las vías que llegan (`ancho`): en una esquina muy cerrada los dos
      // contornos se separan mucho y saldría una cuña que se mete en el asfalto o queda suelta junto a una fachada
      if (Math.hypot(interior[i][0] - exterior[i][0], interior[i][1] - exterior[i][1]) > ancho
        || Math.hypot(interior[j][0] - exterior[j][0], interior[j][1] - exterior[j][1]) > ancho) continue;
      // un trozo con alguna parte sobre asfalto (el del cruce o la calzada de otra vía que pasa cerca, como en una Y cuya boca
      // queda lejos del centro) no se dibuja: se prueban seis puntos repartidos por dentro, no solo el centro
      let tapa = false;
      for (const s of [0.25, 0.5, 0.75]) {
        for (const t of [0.3, 0.7]) {
          const x = (1 - t) * ((1 - s) * interior[i][0] + s * interior[j][0]) + t * ((1 - s) * exterior[i][0] + s * exterior[j][0]);
          const z = (1 - t) * ((1 - s) * interior[i][1] + s * interior[j][1]) + t * ((1 - s) * exterior[i][1] + s * exterior[j][1]);
          if (cubierto(x, z)) { tapa = true; break; }
        }
        if (tapa) break;
      }
      if (tapa) continue;
      g.idx.push(ini + i * 2, ini + i * 2 + 1, ini + j * 2, ini + j * 2, ini + i * 2 + 1, ini + j * 2 + 1);
    }
  }

  /** Suma al grupo una malla de la superficie unificada (utils/calzada.ts); donde no hay rasante, la altura sale del terreno. */
  private agregarMalla(g: GrupoCinta, { pos, idx }: Malla): void {
    const ini = g.pos.length / 3;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      g.pos.push(x, Number.isNaN(y) ? this.c.alturaXZ(x, z) + 0.3 : y, z);
      g.ids.push(-1); g.pesos.push(0); g.uv.push(0.5, 0.5);
    }
    for (let i = 0; i < idx.length; i++) g.idx.push(ini + idx[i]);
  }

  /** Abanico plano pegado al relieve: sector de círculo de `radio` m entre los ángulos `a0` y `a1` (un círculo si abarcan 2π). */
  private agregarDisco(g: GrupoCinta, x: number, z: number, radio: number, a0: number, a1: number, altura?: (x: number, z: number) => number): void {
    const ini = g.pos.length / 3, pasos = Math.max(6, Math.round(24 * (a1 - a0) / (Math.PI * 2)));
    const punto = (px: number, pz: number) => {
      const lon = this.c.lon0 + px / this.c.mLon, lat = this.c.lat0 - pz / this.c.mLat;
      const id = this.c.idEn(lon, lat);
      g.pos.push(px, altura ? altura(px, pz) : this.c.alturaEn(lon, lat) + 3, pz);
      g.ids.push(id);
      g.pesos.push(id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0);
      g.uv.push(0.5, 0.5);
    };
    punto(x, z);
    for (let i = 0; i <= pasos; i++) {
      const a = a0 + (a1 - a0) * i / pasos;
      punto(x + Math.cos(a) * radio, z + Math.sin(a) * radio);
      if (i) g.idx.push(ini, ini + i, ini + i + 1);
    }
  }

  /**
   * Estado oficial de la superficie: sobre el asfalto de las vías que el IGAC marca como mixtas (afirmado con tramos
   * pavimentados) o sin pavimentar se pinta grava o tierra, con su cuneta. Mismo trazado y ancho que la vía de abajo.
   */
  async construirViasEstado(d: Compacto): Promise<void> {
    let t0 = performance.now();
    const porEstado = new Map<number, GrupoCinta>();
    for (const v of d.v!) {
      if (performance.now() - t0 > 25) { if (await this.c.ceder()) return; t0 = performance.now(); }
      const [estado, clase] = v;
      if (!porEstado.has(estado)) porEstado.set(estado, this.nuevoGrupo());
      this.agregarCinta(porEstado.get(estado)!, this.c.desdeDeltas(v, d.k, 2), ANCHO_VIA[clase], ANCHO_VIA[clase] * 1.8, true);
    }
    const colores: Record<number, string> = { 1: '#a8996f', 2: '#7a5c3a' };      // cuneta: afirmado / tierra
    for (const [estado, g] of porEstado) {
      this.c.enCapa('vías/cuneta sin pavimento', this.crearCinta({ ...g, pos: this.ensanchar(g.pos, 1.3) }, colores[estado], 0, 2));
      this.c.enCapa('vías/vía sin pavimento', this.crearCinta(g, '', 0, 3, this.texturaViaSinPavimento(estado === 1 ? 'mixta' : 'tierra')));
    }
  }

  /** Grava con parches de asfalto (código IGAC 3306) o tierra con huellas y pasto al centro (3350). */
  texturaViaSinPavimento(tipo: 'mixta' | 'tierra'): THREE.CanvasTexture {
    const W = 64, H = 128;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d')!;
    x.fillStyle = tipo === 'mixta' ? '#b8a47e' : '#8a6a45';
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 320; i++) {        // piedrilla / terrones
      x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},.07)`;
      x.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    x.fillStyle = tipo === 'mixta' ? '#9b8862' : '#6e5233';      // huellas de las llantas
    x.fillRect(W * 0.22, 0, 7, H);
    x.fillRect(W * 0.78 - 7, 0, 7, H);
    if (tipo === 'mixta') {
      x.fillStyle = '#c9b98f';             // grava clara entre los rieles
      x.fillRect(W * 0.38, 0, W * 0.24, H);
      for (const x0 of [4, W - 4 - 22]) {  // placa huella: dos rieles de concreto con juntas y piedra incrustada
        x.fillStyle = '#bdbbb4';
        x.fillRect(x0, 0, 22, H);
        x.fillStyle = '#8f8d86';
        for (let y = 0; y < H; y += 16) x.fillRect(x0, y, 22, 1.5);
        x.fillStyle = '#8a8478';
        for (const [dx, dy] of [[5, 6], [15, 22], [8, 40], [16, 56], [6, 72], [14, 90], [9, 108], [17, 120]]) x.fillRect(x0 + dx, dy, 3, 3);
      }
    } else {
      x.fillStyle = '#6f8f4e';             // pasto entre las huellas
      x.fillRect(W / 2 - 4, 0, 8, H);
    }
    const t = new THREE.CanvasTexture(c);
    t.name = `sin-pavimento-${tipo}`;   // T41: las teselas piden la textura por su nombre
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.c.renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  /**
   * Puentes: donde una vía principal o local cruza un cauce ancho se levanta un puente que sigue el trazado real de la
   * vía (con sus curvas) y el perfil del terreno: sube desde la orilla, salva el cauce por encima y baja a la otra
   * orilla, enrasado con la vía en ambos extremos. Lleva asfalto, aceras, vigas de concreto por debajo y barandas
   * amarillas (pasamanos, travesaño y postes). Cada puente sube con su vereda cuando esta se levanta.
   */
  construirPuentes(vias: Compacto, cauces: Cauces): void {
    const CELDA = 300;
    type Punto = [number, number];
    type Seg = { a: Punto; b: Punto; ancho: number };
    const rios = new Map<number, Seg[]>();
    const celdas = (a: Punto, b: Punto, f: (k: number) => void) => {
      const i0 = Math.floor(Math.min(a[0], b[0]) / CELDA), i1 = Math.floor(Math.max(a[0], b[0]) / CELDA);
      const j0 = Math.floor(Math.min(a[1], b[1]) / CELDA), j1 = Math.floor(Math.max(a[1], b[1]) / CELDA);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) f(i * 100003 + j);
    };
    const aXZ = (q: Punto): Punto => [this.c.aX(q[0]), this.c.aZ(q[1])];
    for (const c of cauces.c) {
      const visual = Math.max(ANCHO_MIN_CAUCE, c[0] * FACTOR_ANCHO_CAUCE);
      if (visual < ANCHO_MIN_PUENTE) continue;
      const l = this.c.desdeDeltas(c, cauces.k, 2).map(aXZ);
      for (let i = 1; i < l.length; i++) {
        const seg: Seg = { a: l[i - 1], b: l[i], ancho: visual };
        celdas(seg.a, seg.b, k => (rios.get(k) ?? rios.set(k, []).get(k)!).push(seg));
      }
    }

    // cruces: punto del cruce sobre la vía (segmento i), su trazado completo y el ancho de ambos
    type Cruce = { x: number; z: number; ruta: Punto[]; i: number; ancho: number; anchoVia: number };
    const cruces: Cruce[] = [];
    const rutas: Punto[][] = [];
    for (const v of vias.v!) {
      if (v[0] > 1) continue;
      const l = this.c.desdeDeltas(v, vias.k, 1).map(aXZ);
      rutas.push(l);
      for (let i = 1; i < l.length; i++) {
        const p = l[i - 1], q = l[i];
        const rx = q[0] - p[0], rz = q[1] - p[1], largo = Math.hypot(rx, rz);
        if (largo < 1e-6) continue;
        const vistos = new Set<Seg>();
        celdas(p, q, k => {
          for (const sg of rios.get(k) ?? []) {
            if (vistos.has(sg)) continue;
            vistos.add(sg);
            const sx = sg.b[0] - sg.a[0], sz = sg.b[1] - sg.a[1];
            const den = rx * sz - rz * sx;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((sg.a[0] - p[0]) * sz - (sg.a[1] - p[1]) * sx) / den;
            const u = ((sg.a[0] - p[0]) * rz - (sg.a[1] - p[1]) * rx) / den;
            if (t < 0 || t > 1 || u < 0 || u > 1) continue;
            if (Math.abs(den) / (largo * Math.hypot(sx, sz)) < 0.4) continue;      // vías casi paralelas al cauce: no lo cruzan
            cruces.push({ x: p[0] + t * rx, z: p[1] + t * rz, ruta: l, i, ancho: sg.ancho, anchoVia: ANCHO_VIA[v[0]] });
          }
        });
      }
    }
    // un puente por cruce: se queda el del cauce más ancho y se descartan los vecinos a menos de 40 m
    cruces.sort((a, b) => b.ancho - a.ancho);
    const puentes: Cruce[] = [];
    // también donde OSM marca un puente: su estructura (construirEstructurasViales) va casi a ras del terreno, porque el relieve de
    // ~25 m no tiene el cañón del cauce, y sola se leía como una calle más sobre el agua. Este puente queda encima y la tapa
    for (const c of cruces) if (puentes.every(o => Math.hypot(o.x - c.x, o.z - c.z) > 40)) puentes.push(c);
    this.puentesCauce = puentes.length;
    if (!puentes.length) return;

    // extremos de cada vía, para continuar por la vía que empalma cuando una se acaba (el tramo que cruza el río es corto)
    const EMPALME = 8;
    const extremos = new Map<number, { ruta: Punto[]; inicio: boolean }[]>();
    const clave = (x: number, z: number) => Math.floor(x / EMPALME) * 100003 + Math.floor(z / EMPALME);
    for (const r of rutas) {
      for (const inicio of [true, false]) {
        const q = inicio ? r[0] : r[r.length - 1], k = clave(q[0], q[1]);
        (extremos.get(k) ?? extremos.set(k, []).get(k)!).push({ ruta: r, inicio });
      }
    }

    /**
     * Camina por el trazado de la vía desde el cruce, `total` metros en un sentido, dejando un punto cada `paso`.
     * Al terminarse la vía salta a la que empalma en su extremo y mejor sigue la misma dirección.
     */
    const caminar = (b: Cruce, sentido: 1 | -1, total: number, paso: number): Punto[] => {
      const out: Punto[] = [];
      let ruta = b.ruta, dir = sentido;
      let cur: Punto = [b.x, b.z];
      let idx = sentido > 0 ? b.i : b.i - 1;
      let falta = paso, recorrido = 0, saltos = 0;
      while (recorrido < total) {
        if (idx < 0 || idx >= ruta.length) {
          const fin = ruta[idx < 0 ? 0 : ruta.length - 1], previo = ruta[idx < 0 ? 1 : ruta.length - 2] ?? fin;
          const ux = fin[0] - previo[0], uz = fin[1] - previo[1], ul = Math.hypot(ux, uz) || 1;
          let mejor: { ruta: Punto[]; inicio: boolean } | null = null, mejorDot = 0.3;
          const ci = Math.floor(fin[0] / EMPALME), cj = Math.floor(fin[1] / EMPALME);
          for (let di = -1; di <= 1; di++) {
            for (let dj = -1; dj <= 1; dj++) {
              for (const e of extremos.get((ci + di) * 100003 + cj + dj) ?? []) {
                if (e.ruta === ruta) continue;
                const q = e.inicio ? e.ruta[0] : e.ruta[e.ruta.length - 1], r = e.inicio ? e.ruta[1] : e.ruta[e.ruta.length - 2];
                if (!r || Math.hypot(q[0] - fin[0], q[1] - fin[1]) > EMPALME) continue;
                const dot = (ux * (r[0] - q[0]) + uz * (r[1] - q[1])) / (ul * (Math.hypot(r[0] - q[0], r[1] - q[1]) || 1));
                if (dot > mejorDot) { mejorDot = dot; mejor = e; }
              }
            }
          }
          if (!mejor || ++saltos > 6) break;
          ruta = mejor.ruta;
          dir = mejor.inicio ? 1 : -1;
          idx = mejor.inicio ? 1 : ruta.length - 2;
          cur = fin;
          continue;
        }
        const dst = ruta[idx];
        const d = Math.hypot(dst[0] - cur[0], dst[1] - cur[1]);
        if (d >= falta) {
          cur = [cur[0] + (dst[0] - cur[0]) * falta / d, cur[1] + (dst[1] - cur[1]) * falta / d];
          out.push(cur);
          recorrido += paso;
          falta = paso;
        } else {
          falta -= d;
          cur = dst;
          idx += dir;
        }
      }
      return out;
    };

    type Grupo = { geos: THREE.BufferGeometry[]; ids: number[]; pesos: number[] };
    const nuevo = (): Grupo => ({ geos: [], ids: [], pesos: [] });
    const concreto = nuevo(), asfalto = nuevo(), amarillo = nuevo();
    const periodo = ANCHO_VIA[0] * 1.8;
    const PASO = 8;

    for (const b of puentes) {
      const largoTotal = Math.min(340, b.ancho * 1.4 + 70);
      const mitad = largoTotal / 2;
      const atras = caminar(b, -1, mitad, PASO).reverse(), adelante = caminar(b, 1, mitad, PASO);
      const pts: Punto[] = [...atras, [b.x, b.z], ...adelante];
      if (pts.length < 5) continue;
      const n = pts.length;
      const lon = this.c.lon0 + b.x / this.c.mLon, lat = this.c.lat0 - b.z / this.c.mLat;
      const id = this.c.idEn(lon, lat), peso = id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0;

      // eje: tangente en cada muestra y metros recorridos
      const tx: number[] = [], tz: number[] = [], arco: number[] = [0];
      for (let k = 0; k < n; k++) {
        const a = pts[Math.max(0, k - 1)], c = pts[Math.min(n - 1, k + 1)];
        const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
        tx.push(dx / l);
        tz.push(dz / l);
        if (k) arco.push(arco[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      }

      // perfil: de la cota de la vía en una orilla a la de la otra, siempre sobre el terreno que cruza; se suaviza
      const suelo = pts.map(q => this.c.alturaXZ(q[0], q[1]));
      // los extremos quedan enrasados con la calzada de la vía (la de la rasante, o 3 m sobre el terreno sin ella)
      const enrase = pts.map((q, k) => (k < 2 || k > n - 3) ? this.calzadaXZ(q[0], q[1]) + 0.2 : suelo[k] + 3.2);
      const y0 = enrase[0], y1 = enrase[n - 1];
      let perfil = pts.map((_, k) => Math.max(y0 + (y1 - y0) * (arco[k] / arco[n - 1]), suelo[k] + 3.2 + 2.5 * Math.sin(Math.PI * arco[k] / arco[n - 1])));
      for (let pasada = 0; pasada < 4; pasada++) {
        const previo = perfil;
        perfil = previo.map((v, k) => (k < 2 || k > n - 3) ? v : (previo[k - 1] + 2 * v + previo[k + 1]) / 4);
      }
      perfil = perfil.map((v, k) => (k < 2 || k > n - 3) ? enrase[k] : Math.max(v, suelo[k] + 3.2));

      const M = A_ESCALA ? PUENTE_ESCALA : PUENTE_LEJOS, { acera, kerb } = M, viga = 4.5;
      const ancho = A_ESCALA ? b.anchoVia + 2 * acera : b.anchoVia * 1.15;
      if (A_ESCALA) {
        const xs = pts.map(q => q[0]), zs = pts.map(q => q[1]);
        this.tableros.push({ pts, y: perfil, media: b.anchoVia / 2, caja: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] });
      }
      /** Cinta que sigue el eje: de (lat0, h0) a (lat1, h1), con la altura relativa al perfil. */
      const cinta = (g: Grupo, lat0: number, h0: number, lat1: number, h1: number, uv = false) => {
        const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
        for (let k = 0; k < n; k++) {
          const nx = -tz[k], nz = tx[k];
          pos.push(pts[k][0] + nx * lat0, perfil[k] + h0, pts[k][1] + nz * lat0, pts[k][0] + nx * lat1, perfil[k] + h1, pts[k][1] + nz * lat1);
          uvs.push(0, arco[k] / periodo, 1, arco[k] / periodo);
          if (k) { const a = (k - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv ? uvs : new Array(n * 4).fill(0), 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        g.geos.push(geo);
        for (let k = 0; k < n * 2; k++) { g.ids.push(id); g.pesos.push(peso); }
      };
      /** Barra de sección cuadrada que sigue el eje, centrada en el lateral `lat` y a la altura `h` sobre el perfil. */
      const barra = (lat: number, h: number, grosor: number) => {
        const m = grosor / 2;
        cinta(amarillo, lat - m, h + m, lat + m, h + m);       // arriba
        cinta(amarillo, lat - m, h - m, lat + m, h - m);       // abajo
        cinta(amarillo, lat - m, h - m, lat - m, h + m);       // lado interior
        cinta(amarillo, lat + m, h - m, lat + m, h + m);       // lado exterior
      };

      const calzada = ancho / 2 - acera, base = A_ESCALA ? 0 : 0.25;
      cinta(asfalto, -calzada, base, calzada, base, true);                         // asfalto con sus rayas
      for (const lado of [-1, 1]) {
        cinta(concreto, lado * calzada, kerb, lado * ancho / 2, kerb);             // acera
        cinta(concreto, lado * calzada, base, lado * calzada, kerb);               // bordillo
        cinta(concreto, lado * ancho / 2, kerb, lado * ancho / 2, -viga);          // viga lateral
        const lat = lado * (ancho / 2 - acera * 0.45);
        barra(lat, kerb + M.pasamanos[0], M.pasamanos[1]);                                               // pasamanos
        barra(lat, kerb + M.travesano[0], M.travesano[1]);                                               // travesaño
      }
      cinta(concreto, -ancho / 2, -viga, ancho / 2, -viga);                        // fondo del tablero

      // postes: repartidos a lo largo del eje y orientados con él
      const m4 = new THREE.Matrix4(), porTramo = PASO / M.cada;
      for (let q = 0; q <= Math.floor((n - 1) * porTramo); q++) {
        const r = q / porTramo, k = Math.floor(r), f = r - k, k1 = Math.min(n - 1, k + 1), mezcla = (u: number, v: number) => u + (v - u) * f;
        const px = mezcla(pts[k][0], pts[k1][0]), pz = mezcla(pts[k][1], pts[k1][1]), py = mezcla(perfil[k], perfil[k1]), ex = mezcla(tx[k], tx[k1]), ez = mezcla(tz[k], tz[k1]);
        for (const lado of [-1, 1]) {
          const lat = lado * (ancho / 2 - acera * 0.45);
          const g = new THREE.BoxGeometry(M.poste[0], M.poste[1], M.poste[0]);
          g.applyMatrix4(m4.compose(
            new THREE.Vector3(px - ez * lat, py + kerb + M.poste[1] / 2, pz + ex * lat),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-ez, ex)), new THREE.Vector3(1, 1, 1),
          ));
          amarillo.geos.push(g);
          const cuenta = g.getAttribute('position').count;
          for (let w = 0; w < cuenta; w++) { amarillo.ids.push(id); amarillo.pesos.push(peso); }
        }
      }
    }

    const malla = (g: Grupo, material: THREE.Material) => {
      if (!g.geos.length) return;
      // las cintas no traen uv útil salvo el asfalto, pero todas las piezas llevan los mismos atributos para poder unirse
      const geo = mergeGeometries(g.geos, false);
      g.geos.forEach(x => x.dispose());
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.c.enCapa('puentes/puente', mesh);
      this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, g.ids, g.pesos);
    };
    const doble = THREE.DoubleSide;
    malla(concreto, new THREE.MeshStandardMaterial({ color: '#c9c7c0', roughness: 0.9, side: doble }));
    malla(asfalto, new THREE.MeshStandardMaterial({ map: this.texturaVia('principal'), roughness: 0.95, side: doble }));
    malla(amarillo, new THREE.MeshStandardMaterial({ color: COLOR_BARANDA, roughness: 0.6, side: doble }));
  }

  /** Registra una geometría suelta en las capas de veredas (sube con su vereda): id y peso de borde de cada vértice. */
  registrarLibre(geo: THREE.BufferGeometry): void {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const ids: number[] = [], pesos: number[] = [];
    for (let k = 0; k < pos.count; k++) {
      const lon = this.c.lon0 + pos.getX(k) / this.c.mLon, lat = this.c.lat0 - pos.getZ(k) / this.c.mLat;
      const id = this.c.idEn(lon, lat);
      ids.push(id);
      pesos.push(id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0);
    }
    this.c.registrarCapa(pos, ids, pesos);
  }

  /** Malla suelta de la señalización: se agrega a la escena y a las capas, y se guarda para liberarla. */
  agregarMallaVial(geo: THREE.BufferGeometry, material: THREE.Material, sombra = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = sombra;
    m.receiveShadow = sombra;
    this.c.enCapa('señalización', m);
    this.registrarLibre(geo);
    this.c.mallasSenalizacion.push(m);
    return m;
  }

  /**
   * Obras de las vías elevadas que dice OSM (puentes y viaductos) y de los accesos que suben a un paso a desnivel
   * (scripts/asentar_vias_edificios.py): vigas de borde, fondo de tablero, pilas, muros de contención y barandas de concreto.
   */
  construirEstructurasViales(): void {
    if (!this.c.rasante) return;
    const e = estructurasElevadas(this.c.rasante, (x, z) => this.c.alturaSuelo(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat), this.filasDesnivel);
    this.puentesOsm = e.puentes;
    if (e.concreto) this.c.enCapa('estructuras viales/concreto', this.agregarMallaVial(e.concreto, new THREE.MeshStandardMaterial({ color: '#c9c7c0', roughness: 0.9, side: THREE.DoubleSide })));
  }

  /** Qué filas de la rasante son de un intercambio perfilado. Va antes de construirVias. */
  prepararDesniveles(d: DatosDesniveles | null): void {
    this.desniveles = this.c.rasante && d?.obras?.length ? d : null;
    this.filasDesnivel = new Set(this.desniveles?.filas ?? []);
  }

  /** Intercambios perfilados (utils/desniveles.ts): no van en las teselas; son una obra de pocas mallas que se arma en la app en los dos modos. */
  construirDesniveles(): void {
    const d = this.desniveles, ras = this.c.rasante;
    if (!d || !ras) return;
    const suelo = (x: number, z: number) => this.c.alturaSuelo(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
    const obras = leerDesniveles(d, lon => this.c.aX(lon), lat => this.c.aZ(lat), EXAGERACION);
    for (const o of obras) {
      this.tableros.push({
        pts: o.x.map((x, i): [number, number] => [x, o.z[i]]), y: o.y, media: o.w, pasos: pasosPeatonales(o), libre: ladosLibres(o, suelo),
        caja: [Math.min(...o.x), Math.max(...o.x), Math.min(...o.z), Math.max(...o.z)],
      });
    }
    const m = armarDesniveles(obras, suelo, ras, this.filasDesnivel);
    // calzada y pintura, sin luz propia y con el mismo desfase de profundidad que las cintas (crearCinta)
    for (const [nombre, geo, orden] of [['calzada', m.asfalto, 1], ['pintura', m.pintura, 3]] as const) {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 - orden, polygonOffsetUnits: -3 - orden });
      this.c.capaAmbiente.registrarSinLuz(mat);
      this.c.enCapa(`estructuras viales/desnivel ${nombre}`, this.agregarMallaVial(geo, mat, false)).renderOrder = orden;
    }
    this.c.enCapa('estructuras viales/desnivel obra', this.agregarMallaVial(m.obra, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })));
  }

  /** Textura de asfalto con rayas: u cruza la vía y v avanza a lo largo (un ciclo por repetición). */
  texturaVia(tipo: 'principal' | 'local'): THREE.CanvasTexture {
    const W = 64, H = 128;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d')!;
    x.fillStyle = tipo === 'principal' ? '#3e4146' : '#55585d';
    x.fillRect(0, 0, W, H);
    // granito sutil del asfalto
    for (let i = 0; i < 260; i++) {
      x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},.05)`;
      x.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    if (tipo === 'principal') {
      x.fillStyle = 'rgba(255,255,255,.85)';          // líneas de borde
      x.fillRect(4, 0, 3, H);
      x.fillRect(W - 7, 0, 3, H);
      x.fillStyle = '#f2c230';                          // raya central discontinua
      x.fillRect(W / 2 - 1.5, 6, 3, 52);
      x.fillRect(W / 2 - 1.5, 70, 3, 52);
    } else {
      x.fillStyle = 'rgba(255,255,255,.55)';
      x.fillRect(W / 2 - 1, 10, 2, 40);
      x.fillRect(W / 2 - 1, 74, 2, 40);
    }
    const t = new THREE.CanvasTexture(c);
    t.name = `via-${tipo}`;   // T41: las teselas piden la textura por su nombre
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.c.renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  /**
   * Dos capas que marcan un río: una clara para el cursor y otra ámbar para el elegido. Comparten la geometría
   * de una cinta más ancha que el agua (así suben con su vereda) y solo dibujan los tramos del río marcado.
   */
  /**
   * Cinta de pares (izquierda, derecha) → cinta de COLUMNAS_CAUCE vértices por corte, cada uno `sobre` m sobre el terreno
   * tal como se dibuja. Un vértice a menos de 6 m de una vía o un puente baja por debajo de su calzada (el agua pasa por
   * debajo); los demás del mismo corte no, para que la ladera no atraviese el agua. Las filas se unen donde la cinta
   * original las unía.
   */
  drapearCinta(g: GrupoCinta, sobre: number): GrupoCinta {
    const K = COLUMNAS_CAUCE, filas = g.pos.length / 6, ras = this.c.rasante;
    const bajo = 0.5 + (SOBRE_TERRENO_AGUA - sobre);       // la orilla y el halo quedan bajo el agua también junto a la vía
    const techo = (x: number, z: number) => {
      let h = Infinity;
      for (const capa of [0, 1]) {
        const q = ras?.consultar(x, z, capa);
        if (q && q.d < 6) h = Math.min(h, ras!.alturaCalzada(q) - bajo);
      }
      return h;
    };
    const out: GrupoCinta = { pos: [], idx: [], ids: [], uv: [], pesos: [] };
    for (let r = 0; r < filas; r++) {
      const i = r * 6;
      for (let c = 0; c < K; c++) {
        const t = c / (K - 1);
        const x = g.pos[i] + (g.pos[i + 3] - g.pos[i]) * t, z = g.pos[i + 2] + (g.pos[i + 5] - g.pos[i + 2]) * t;
        const suelo = this.c.alturaSuelo(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
        out.pos.push(x, Math.min(suelo + sobre, techo(x, z)), z);
        out.ids.push(g.ids[r * 2]);
        out.pesos.push(g.pesos[r * 2]);
        out.uv.push(t, g.uv[r * 4 + 1]);
      }
    }
    for (let k = 0; k + 5 < g.idx.length; k += 6) {
      const r1 = g.idx[k] / 2 + 1;                       // agregarCinta: a0 = 2·(fila − 1), a0 + 2, a0 + 1, ...
      for (let c = 0; c < K - 1; c++) {
        const a = (r1 - 1) * K + c, b = r1 * K + c;
        out.idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return out;
  }

  /**
   * drapearCinta con el techo de cada vértice ya resuelto en planta (cauces-<id>.json, T37): el mismo resultado sin consultar
   * la rasante. Con `soloBordes` calcula solo la primera y la última columna (la orilla no usa las demás) y no arma índices.
   */
  drapearPrecalculado(g: GrupoCinta, sobre: number, techos: number[], soloBordes = false): GrupoCinta {
    const K = COLUMNAS_CAUCE, filas = g.pos.length / 6;
    const bajo = 0.5 + (SOBRE_TERRENO_AGUA - sobre);
    const cols = soloBordes ? [0, K - 1] : Array.from({ length: K }, (_, c) => c);
    // arreglos tipados donde van decimales: un number[] de millones de ceros se copia entero al recibir el primer decimal
    const out: GrupoCinta = { pos: new Float64Array(filas * K * 3) as unknown as number[], idx: [], ids: [], uv: [], pesos: [] };
    const pos = out.pos, suelo = this.c.sueloXZ();
    for (let r = 0; r < filas; r++) {
      const i = r * 6;
      for (const c of cols) {
        const t = c / (K - 1), w = (r * K + c) * 3;
        const x = g.pos[i] + (g.pos[i + 3] - g.pos[i]) * t, z = g.pos[i + 2] + (g.pos[i + 5] - g.pos[i + 2]) * t;
        pos[w] = x;
        pos[w + 1] = suelo(x, z) + sobre;
        pos[w + 2] = z;
      }
    }
    techosDrapeado(this.c.rasante!, g.pos, K, cols, techos, (v, h) => {
      const r = Math.floor(v / cols.length), w = (r * K + cols[v - r * cols.length]) * 3 + 1;
      pos[w] = Math.min(pos[w], h - bajo);
    });
    if (soloBordes) return out;
    const ids = out.ids = new Int32Array(filas * K) as unknown as number[], pesos = out.pesos = new Float64Array(filas * K) as unknown as number[];
    const uv = out.uv = new Float64Array(filas * K * 2) as unknown as number[], idx = out.idx = new Uint32Array((g.idx.length / 6) * (K - 1) * 6) as unknown as number[];
    for (let r = 0; r < filas; r++) {
      for (let c = 0; c < K; c++) {
        const v = r * K + c;
        ids[v] = g.ids[r * 2];
        pesos[v] = g.pesos[r * 2];
        uv[v * 2] = c / (K - 1);
        uv[v * 2 + 1] = g.uv[r * 4 + 1];
      }
    }
    for (let k = 0, j = 0; k + 5 < g.idx.length; k += 6) {
      const r1 = g.idx[k] / 2 + 1;
      for (let c = 0; c < K - 1; c++, j += 6) {
        const a = (r1 - 1) * K + c, b = r1 * K + c;
        idx[j] = a; idx[j + 1] = b; idx[j + 2] = a + 1; idx[j + 3] = a + 1; idx[j + 4] = b; idx[j + 5] = b + 1;
      }
    }
    return out;
  }

  /** Aleja cada par de vértices de una cinta de su eje: mismas posiciones centrales, más ancha. */
  /**
   * Corre hacia el eje cada borde de una cinta (pares izquierda/derecha) que cae sobre una vía a nivel de la rasante, hasta el
   * borde de su calzada. Si el eje mismo está sobre la vía (un puente que cruza el cauce) el par queda igual. Con `alSuelo`,
   * cada borde baja además hasta 0,2 m sobre su terreno cuando este queda más abajo (la orilla no flota sobre un corredor).
   */
  apartarDeVias(pos: number[], alSuelo = false): number[] {
    const ras = this.c.rasante;
    if (!ras) return pos;
    const out = pos.slice();
    const sobreVia = (x: number, z: number) => {
      const c = ras.consultar(x, z);
      if (!c || c.d > 0.5) return false;
      const t = ras.tramos[c.tramo];
      return t.puente === 0 && t.capa === 0 && t.levante < 0.3;
    };
    for (let i = 0; i + 5 < out.length; i += 6) {
      const cx = (out[i] + out[i + 3]) / 2, cz = (out[i + 2] + out[i + 5]) / 2;
      const ejeEnVia = sobreVia(cx, cz);
      for (const o of [0, 3]) {
        let ex = out[i + o], ez = out[i + o + 2];
        // la primera vía del eje hacia afuera, buscada cada ~3 m (una calle angosta no se salta)
        const n = ejeEnVia ? 0 : Math.max(2, Math.ceil(Math.hypot(ex - cx, ez - cz) / 3));
        let s = 1;
        while (s <= n && !sobreVia(cx + (ex - cx) * s / n, cz + (ez - cz) * s / n)) s++;
        if (s <= n) {
          let a = (s - 1) / n, b = s / n;                    // a: fuera de la vía, b: sobre ella
          for (let k = 0; k < 8; k++) {
            const m = (a + b) / 2;
            if (sobreVia(cx + (ex - cx) * m, cz + (ez - cz) * m)) b = m; else a = m;
          }
          ex = cx + (ex - cx) * a;
          ez = cz + (ez - cz) * a;
          out[i + o] = ex;
          out[i + o + 2] = ez;
        }
        if (alSuelo) out[i + o + 1] = Math.min(out[i + o + 1], this.c.alturaEn(this.c.lon0 + ex / this.c.mLon, this.c.lat0 - ez / this.c.mLat) + 0.2 + 1);
      }
    }
    // El agua se dibuja 3 m sobre el terreno de su eje y los puentes van al nivel de sus estribos: el agua tapaba el tablero
    // (78 de 90 puentes) y las vías por las que pasa un caño sin puente en OSM. Donde la cinta (su corte o el que va hacia el
    // par siguiente) toca una vía o un puente, el par baja hasta quedar BAJO_VIA por debajo de su superficie.
    const BAJO_VIA = 0.5;
    const techo = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
      let h = Infinity;
      for (let s = 0; s <= n; s++) {
        const x = ax + (bx - ax) * s / n, z = az + (bz - az) * s / n;
        for (const capa of [0, 1]) {
          const c = ras.consultar(x, z, capa);
          if (c && c.d < 0.3) h = Math.min(h, ras.alturaCalzada(c));
        }
      }
      return h;
    };
    const tope = new Float64Array(out.length / 6).fill(Infinity);
    for (let p = 0; p < tope.length; p++) {
      const i = p * 6;
      tope[p] = Math.min(tope[p], techo(out[i], out[i + 2], out[i + 3], out[i + 5]));
      const j = i + 6;
      if (j + 5 >= out.length) continue;
      const ci = [(out[i] + out[i + 3]) / 2, (out[i + 2] + out[i + 5]) / 2], cj = [(out[j] + out[j + 3]) / 2, (out[j + 2] + out[j + 5]) / 2];
      if (Math.hypot(ci[0] - cj[0], ci[1] - cj[1]) > 15) continue;          // el par siguiente es de otro tramo
      const h = techo((out[i] + out[j]) / 2, (out[i + 2] + out[j + 2]) / 2, (out[i + 3] + out[j + 3]) / 2, (out[i + 5] + out[j + 5]) / 2);
      tope[p] = Math.min(tope[p], h);
      tope[p + 1] = Math.min(tope[p + 1], h);
    }
    // nunca por debajo del terreno más alto de su propio corte: con celdas de ~25 m el terreno atravesaba el agua bajada y
    // dejaba cuñas grises junto a los puentes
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

  ensanchar(pos: number[], f: number): number[] {
    const out = pos.slice();
    for (let i = 0; i + 5 < out.length; i += 6) {
      // el centro se toma antes de mover ningún borde: si no, el segundo lado se ensanchaba más que el primero
      const cx = (out[i] + out[i + 3]) / 2, cz = (out[i + 2] + out[i + 5]) / 2;
      for (const o of [0, 3]) {
        out[i + o] = cx + (out[i + o] - cx) * f;
        out[i + o + 2] = cz + (out[i + o + 2] - cz) * f;
      }
    }
    return out;
  }

  /** Función (x, z) → distancia al borde de la vía más cercana (principales y locales; los senderos no cuentan). */
  holguraVias(vias: Compacto | null, soloCerca = false): (x: number, z: number) => number {
    // primero la rejilla fina (compara con muchas menos vías); solo si no hay calzada cerca se repite en la amplia.
    // Con celdas de FINA m ve todo tramo a menos de FINA m del punto, así que un resultado ≤ FINA - SEMIANCHO es el exacto.
    // `soloCerca`: quien solo compara con márgenes de pocos metros no necesita la distancia exacta cuando la calzada queda lejos
    const FINA = 50, SEMIANCHO = 10;   // la calzada más ancha tiene 7,6 m a cada lado
    const fina = this.medirVias(vias, FINA);
    let amplia: ReturnType<typeof this.medirVias> | null = null;
    return (x, z) => {
      const d = fina(x, z)[0];
      return soloCerca || d <= FINA - SEMIANCHO ? d : (amplia ??= this.medirVias(vias))(x, z)[0];
    };
  }

  /** Para un punto: [distancia al borde de la calzada más cercana (negativa encima), x y z del punto del eje más próximo, y el rumbo (tx, tz) del eje ahí]. */
  medirVias(vias: Compacto | null, REJ = 200): (x: number, z: number) => [number, number, number, number, number] {
    const segs = new Map<number, number[][]>();
    // [ax, az, bx, bz, media calzada del lado a (-sz, sx), la del otro lado]: con rasante, el ancho que cabe entre fachadas
    const lista: number[][] = [];
    if (this.c.rasante) {
      for (const t of this.c.rasante.tramos) {
        for (let i = 1; i < t.x.length; i++) lista.push([t.x[i - 1], t.z[i - 1], t.x[i], t.z[i], (t.wa[i - 1] + t.wa[i]) / 2, (t.wb[i - 1] + t.wb[i]) / 2]);
      }
    } else {
      for (const v of vias?.v ?? []) {
        if (v[0] > 1) continue;                      // principales y locales; los senderos no cuentan
        const l = this.c.desdeDeltas(v, vias!.k, 1).map(q => [this.c.aX(q[0]), this.c.aZ(q[1])]);
        for (let i = 1; i < l.length; i++) lista.push([l[i - 1][0], l[i - 1][1], l[i][0], l[i][1], ANCHO_VIA[v[0]] / 2, ANCHO_VIA[v[0]] / 2]);
      }
    }
    for (const sg of lista) {
      const i0 = Math.floor(Math.min(sg[0], sg[2]) / REJ), i1 = Math.floor(Math.max(sg[0], sg[2]) / REJ);
      const j0 = Math.floor(Math.min(sg[1], sg[3]) / REJ), j1 = Math.floor(Math.max(sg[1], sg[3]) / REJ);
      for (let a = i0; a <= i1; a++) for (let c = j0; c <= j1; c++) (segs.get(a * 100003 + c) ?? segs.set(a * 100003 + c, []).get(a * 100003 + c)!).push(sg);
    }
    return (x: number, z: number) => {
      let m = Infinity, qx = x, qz = z, tx = 0, tz = 1;
      const ci = Math.floor(x / REJ), cj = Math.floor(z / REJ);
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          for (const [ax, az, bx, bz, wa, wb] of segs.get((ci + di) * 100003 + cj + dj) ?? []) {
            const sx = bx - ax, sz = bz - az, ll = sx * sx + sz * sz;
            const t = ll > 0 ? Math.min(1, Math.max(0, ((x - ax) * sx + (z - az) * sz) / ll)) : 0;
            const ex = x - ax - sx * t, ez = z - az - sz * t;
            const d = Math.hypot(ex, ez) - (ex * -sz + ez * sx >= 0 ? wa : wb);
            if (d < m) { m = d; qx = ax + sx * t; qz = az + sz * t; const l = Math.sqrt(ll) || 1; tx = sx / l; tz = sz / l; }
          }
        }
      }
      return [m, qx, qz, tx, tz];
    };
  }

  /** En el tejido urbano, un edificio cuyo contorno pisa la calle o su acera (a menos de MARGEN_VIA de la calzada) no se dibuja. */
  cruzaVia(anillo: number[][], lon: number, lat: number, holgura: (x: number, z: number) => number): boolean {
    if (!this.c.capaEdificios.esUrbano(lon, lat)) return false;
    const p = anillo.map(q => [this.c.aX(q[0]), this.c.aZ(q[1])]);
    if (holgura((p.reduce((m, q) => m + q[0], 0)) / p.length, (p.reduce((m, q) => m + q[1], 0)) / p.length) < MARGEN_VIA) return true;
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5));
      for (let t = 0; t < n; t++) if (holgura(ax + (bx - ax) * t / n, az + (bz - az) * t / n) < MARGEN_VIA) return true;
    }
    return false;
  }
}
