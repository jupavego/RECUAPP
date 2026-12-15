// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import { isDevMode } from '@angular/core';
import { of } from 'rxjs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLOR_INDUSTRIA, ItemAura, crearAgrupador, crearAuras, crearIcono } from '../utils/aura';
import { chimeneaParque, colorParque, unidadParque } from '../utils/equipamientos';
import { mulberry32 } from '../utils/espacio-publico/espacio';
import { ALTO_PISO, CONTAMINANTES, DESPEJE, DESPEJE_CORRIDA, ESCALA_ALTURA, SECTORES, prisma } from './comun';
import type { AjusteIndustria, Compacto, FabricaMapa, Industria } from './tipos';
import type { CapaVias } from './vias';
import type { CapaAgua } from './agua';
import type { CapaCielo } from './cielo';
import type { CapaCamara } from './camara';
import type { CapaRedes } from './redes';
import type { CapaAislamiento } from './aislamiento';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

const RADIO_FABRICA = 55;
/** Escalas con que cabe una fábrica en su predio: de la nave completa a la mitad. */
const ESCALAS_FABRICA = [1, 0.85, 0.72, 0.6, 0.5];
const HUMO_BOCANADAS = 28;
const HUMO_CICLO = 34;
const HUMO_ALTURA = 140;
const HUMO_DERIVA = 9;
const HUMO_AUREOLA = 100;
const HUMO_OPACIDAD = 0.7;
/** Área de un polígono (lista de [x, z]). */
function areaPoligono(poly: number[][]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a) / 2;
}
interface Humo {
  x: number; y: number; z: number;
  fase: number;
  /** índice de su primera bocanada en la malla instanciada del humo */
  ini: number;
  puffs: { tex: number; theta: number; giro: number; tam: number; desv: number }[];
}

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoIndustrias = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'agrupadorIconos' | 'alto' | 'alturaXZ' | 'ancho' | 'anilloFabrica' | 'anilloHover' | 'auraIndustrias' | 
  'camara' | 'capaAgua' | 'capaAislamiento' | 'capaCamara' | 'capaCielo' | 'capaRedes' | 'capaVias' | 
  'contenedorRotulos' | 'controles' | 'deseleccionar' | 'enCapa' | 'fabricaHover' | 'fabricaSeleccion' | 'fabricas' | 
  'geoIndustrias' | 'grupoCapa' | 'humoInst' | 'iconosEquip' | 'idEn' | 'lat0' | 'lon0' | 'mLat' | 'mLon' | 
  'matIndustrias' | 'pesoBorde' | 'pinVisible' | 'rasante' | 'raycaster' | 'registrarCapa' | 'renderer' | 'rioElegido' | 
  'rioSeleccion' | 'texturasNubes' | 'uSinLuz'>;

/**
 * T19 · Industrias: ubicación de las fábricas y sus parques, la malla de naves, chimeneas y humo, y su selección y rótulo.
 */
export class CapaIndustrias {
  constructor(private readonly c: EntornoIndustrias) {}

  private mallaIndustrias: THREE.Mesh | null = null;
  private inicioFabrica: number[] = [];
  private fabricaElegida = -1;
  private rotuloFabrica: HTMLElement | null = null;
  private humos: Humo[] = [];

  /**
   * Fábricas del inventario de emisiones de Corantioquia (insumos/ambiente/Base_Datos_Inventario-2021.xlsx, filtradas a
   * Girardota en public/data/mapa3d/industrias-49.json). Se descartan las que caen fuera del mapa o sin coordenadas, y
   * las que no caben ni al 50 % junto a otra ya puesta; si el predio está compartido, la fábrica se encoge para caber.
   */
  ubicarIndustrias(lista: Industria[], vias: Compacto | null, catastro: Record<string, AjusteIndustria> = {}): FabricaMapa[] {
    const holgura = this.c.capaVias.holguraVias(vias);
    const intentos: [number, number][] = [[0, 0]];
    for (const r of [25, 50, 75, 100, 130, 160]) for (let k = 0; k < 12; k++) intentos.push([Math.cos(k * Math.PI / 6) * r, Math.sin(k * Math.PI / 6) * r]);
    const out: FabricaMapa[] = [];
    // las que ocupan una bodega real del catastro (módulos de un parque industrial incluidos) se quedan en ella, con su contorno
    for (const f of lista) {
      const c = catastro[f.n];
      if (!c) continue;
      const x = this.c.aX(c.lon), z = this.c.aZ(c.lat);
      out.push({ x, z, lon: c.lon, lat: c.lat, n: f.n, datos: f, r: Math.hypot(c.largo, c.fondo) / 2 + 3, esc: 1, parque: false, yaw: c.yaw, lider: false, cat: c });
    }
    for (const f of lista) {
      if (catastro[f.n]) continue;
      const x0 = this.c.aX(f.lon), z0 = this.c.aZ(f.lat);
      colocada: for (const [dx, dz] of intentos) {
        const x = x0 + dx, z = z0 + dz;
        if (Math.abs(x) > this.c.ancho / 2 - 150 || Math.abs(z) > this.c.alto / 2 - 150) continue;
        // sin pisar a otra fábrica ni una vía: en el sitio más cercano que dé, y si el predio es estrecho o está compartido,
        // la nave se encoge (hasta ESCALA_MIN_FABRICA) para que quepan todas
        for (const esc of ESCALAS_FABRICA) {
          const r = RADIO_FABRICA * esc;
          if (holgura(x, z) < r || !out.every(o => Math.hypot(o.x - x, o.z - z) > o.r + r + 6)) continue;
          out.push({ x, z, lon: this.c.lon0 + x / this.c.mLon, lat: this.c.lat0 - z / this.c.mLat, n: f.n, datos: f, r, esc, parque: esc < 1, yaw: 0, lider: false });
          break colocada;
        }
      }
    }
    this.armarParques(out);
    return out;
  }

  /**
   * Las fábricas que quedaron encogidas (predio compartido) se ven como un parque industrial: bodegas modulares alineadas
   * en hilera según el eje del grupo, y la primera de cada grupo lleva el pórtico de entrada.
   */
  private armarParques(fab: { x: number; z: number; r: number; parque: boolean; yaw: number; lider: boolean }[]): void {
    const ps = fab.filter(f => f.parque);
    const padre = new Map(ps.map(f => [f, f] as const));
    const raiz = (f: typeof ps[number]): typeof ps[number] => { while (padre.get(f) !== f) f = padre.get(f)!; return f; };
    for (const a of ps) for (const b of ps) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r + 40) padre.set(raiz(a), raiz(b));
    const eje = (g: typeof ps): number | null => {
      if (g.length < 2) return null;
      const mx = g.reduce((t, f) => t + f.x, 0) / g.length, mz = g.reduce((t, f) => t + f.z, 0) / g.length;
      let sxx = 0, szz = 0, sxz = 0;
      for (const f of g) { sxx += (f.x - mx) ** 2; szz += (f.z - mz) ** 2; sxz += (f.x - mx) * (f.z - mz); }
      return -0.5 * Math.atan2(2 * sxz, sxx - szz);               // yaw que alinea el largo de la nave (x local) con el eje
    };
    const global = eje(ps) ?? 0;
    const grupos = new Map<typeof ps[number], typeof ps>();
    for (const f of ps) { const r = raiz(f); grupos.set(r, [...(grupos.get(r) ?? []), f]); }
    for (const g of grupos.values()) {
      const yaw = eje(g) ?? global;
      g.forEach((f, i) => { f.yaw = yaw; f.lider = i === 0; });
    }
  }

  /** Las bodegas de las fábricas (contorno real del catastro o su radio) tampoco pisan la calzada: se corren hasta DESPEJE_CORRIDA m. */
  despejarFabricas(lista: FabricaMapa[]): void {
    if (!this.c.rasante) return;
    const borde = (x: number, z: number) => this.c.rasante!.consultar(x, z)?.d ?? 99;
    const puntos = (f: FabricaMapa): [number, number][] => {
      const cy = Math.cos(f.yaw), sn = Math.sin(f.yaw);
      if (f.cat?.poly) return f.cat.poly.map(([a, b]) => [a * cy + b * sn, -a * sn + b * cy] as [number, number]);
      return Array.from({ length: 12 }, (_, k) => [Math.cos(k * Math.PI / 6) * f.r * 0.6, Math.sin(k * Math.PI / 6) * f.r * 0.6] as [number, number]);
    };
    const corridas: [number, number][] = [];
    for (let r = 2; r <= DESPEJE_CORRIDA; r += 2) for (let k = 0; k < 16; k++) corridas.push([r * Math.cos(k * Math.PI / 8), r * Math.sin(k * Math.PI / 8)]);
    for (const f of lista) {
      const pts = puntos(f);
      // muestras: los vértices y los puntos entre cada vértice y el centro
      const muestras = pts.flatMap(([a, b]) => [[a, b], [a * 0.5, b * 0.5]] as [number, number][]).concat([[0, 0]]);
      const libre = (dx: number, dz: number) => muestras.every(([a, b]) => borde(f.x + dx + a, f.z + dz + b) >= DESPEJE);
      if (libre(0, 0)) continue;
      const c = corridas.find(([dx, dz]) => libre(dx, dz));
      if (!c) { if (isDevMode()) console.info(`[mapa3d] ${f.n}: pisa la calzada y no cabe corriéndola ${DESPEJE_CORRIDA} m`); continue; }
      f.x += c[0]; f.z += c[1];
      f.lon = this.c.lon0 + f.x / this.c.mLon; f.lat = this.c.lat0 - f.z / this.c.mLat;
    }
  }

  /**
   * Cada fábrica: losa de concreto que se asienta en la ladera, nave con techo en diente de sierra (cara inclinada de
   * lámina y cara vertical vidriada), bloque de oficinas con franja de ventanas, portones, silos y una chimenea con
   * bandas rojas y blancas. Todo en una sola malla con color por vértice. Sobre cada chimenea sale un penacho de humo.
   */
  construirIndustrias(): void {
    if (!this.c.fabricas.length) return;
    const rnd = mulberry32(4242);
    const geos: THREE.BufferGeometry[] = [], ids: number[] = [], pesos: number[] = [];
    const paredes = ['#d9d2c3', '#cbbba3', '#bfd0dc', '#e1e4e7', '#d8c3b0'];
    const lechos = new THREE.Matrix4();
    const itemsAura: ItemAura[] = [];

    this.c.fabricas.forEach((f, n) => {
      this.inicioFabrica.push(ids.length);
      const esc = f.esc;
      let largo = 48 + rnd() * 20, fondo = 30 + rnd() * 10, alto = 13 + rnd() * 3;
      if (f.parque) { largo = 50 + (largo - 48) * 0.5; fondo = 32 + (fondo - 30) * 0.4; alto = 10.5 + (alto - 13) * 0.5; }   // bodega modular
      const cat = f.cat;
      if (cat) { largo = cat.largo; fondo = cat.fondo; alto = Math.max(6, cat.pisos * ALTO_PISO * ESCALA_ALTURA); }              // bodega real del catastro
      const yaw = cat ? cat.yaw : f.parque ? f.yaw : rnd() * Math.PI * 2, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const alturas = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => this.c.alturaXZ(f.x + (a * (largo / 2 + 20) * esc) * cos + (b * (fondo / 2 + 15) * esc) * sin, f.z - (a * (largo / 2 + 20) * esc) * sin + (b * (fondo / 2 + 15) * esc) * cos));
      const base = Math.max(...alturas) + 1, minimo = Math.min(...alturas);
      const id = this.c.idEn(f.lon, f.lat), peso = id >= 0 ? this.c.pesoBorde(f.lon, f.lat, id) : 0;
      const pared = paredes[Math.floor(rnd() * paredes.length)];
      /** Pone una pieza (centrada en su origen) en (lx, ly, lz) locales de la fábrica, con su color. */
      const poner = (g: THREE.BufferGeometry, color: string, lx: number, ly: number, lz: number, escalar = true) => {
        const geo = g.index ? g.toNonIndexed() : g;
        geo.translate(lx, ly, lz);
        if (escalar) geo.scale(esc, esc, esc);
        geo.applyMatrix4(lechos.makeRotationY(yaw));
        geo.translate(f.x, base, f.z);
        const c = new THREE.Color(color), cnt = geo.getAttribute('position').count, col = new Float32Array(cnt * 3);
        for (let i = 0; i < cnt; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.deleteAttribute('uv');
        geos.push(geo);
        for (let i = 0; i < cnt; i++) { ids.push(id); pesos.push(peso); }
      };
      const caja = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

      const losa = base - minimo + 3;
      /** Prisma con el contorno real de la bodega, de `grosor` metros de alto desde la altura `y` local. */
      const prisma = (grosor: number, color: string, y: number) =>
        poner(new THREE.ExtrudeGeometry(new THREE.Shape(cat!.poly.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: grosor, bevelEnabled: false }).rotateX(-Math.PI / 2), color, 0, y, 0);
      if (cat) prisma(losa, '#8d939a', -losa);                                                                      // zócalo que se asienta en la ladera
      else if (f.parque) poner(caja((largo + 22) * esc, losa, (fondo + 24) * esc), '#6e747c', 0, -losa / 2, 2 * esc, false);   // plataforma de asfalto del parque
      else poner(caja((largo + 14) * esc, losa, (fondo + 12) * esc), '#9aa0a6', 0, -losa / 2, 0, false);                  // losa que se asienta en la ladera
      let ch: number, cx: number, cz: number;
      if (cat) {
        // módulo de un parque industrial (o nave suelta) con su contorno real: paredes de color corporativo, cubierta a dos aguas si la planta es
        // rectangular, portones y franja de oficinas en la fachada que da a la vía, y la chimenea de la empresa en el fondo
        const col = cat.parque ? colorParque(Math.abs([...f.n].reduce((h, c) => h * 31 + c.charCodeAt(0), 7))) : { pared: pared, acento: '#c4342d' };
        const rect = areaPoligono(cat.poly) / (largo * fondo) > 0.82;
        prisma(alto, col.pared, 0);
        if (rect) {
          const perfil = new THREE.Shape([new THREE.Vector2(-(fondo + 1.2) / 2, 0), new THREE.Vector2((fondo + 1.2) / 2, 0), new THREE.Vector2(0, 3.2)]);
          poner(new THREE.ExtrudeGeometry(perfil, { depth: largo + 1.2, bevelEnabled: false }).translate(0, 0, -(largo + 1.2) / 2).rotateY(Math.PI / 2), '#8a949e', 0, alto, 0);
          poner(caja(largo + 0.4, 1.5, fondo + 0.4), col.acento, 0, alto - 1.65, 0);
          const nP = Math.max(2, Math.round(largo / 12)), w = largo / nP;
          for (let k = 0; k < nP; k++) {
            const x = -largo / 2 + w * (k + 0.5);
            poner(caja(w * 0.62, 5.2, 0.5), '#cdd5da', x, 2.6, fondo / 2 + 0.2);
            poner(caja(w * 0.7, 0.5, 0.6), '#4b5563', x, 5.45, fondo / 2 + 0.25);
            poner(caja(w * 0.7, 0.9, 2), '#9aa0a6', x, 0.45, fondo / 2 + 1.3);
          }
          poner(caja(largo - 4, 1.8, 0.3), '#7fb7d6', 0, 7.3, fondo / 2 + 0.1);
        } else {
          prisma(0.7, '#8a949e', alto);
          prisma(1.2, col.acento, alto - 2.4);
        }
        ch = Math.max(20, Math.min(60, (f.datos.chimenea ?? 14) * 1.8));
        cx = -largo / 2 + 4; cz = -fondo / 2 + 3;
        poner(new THREE.CylinderGeometry(1.1, 1.3, ch, 10), '#8d949b', cx, ch / 2, cz);
        poner(new THREE.CylinderGeometry(1.6, 1.6, 0.8, 10), '#2b2f36', cx, ch + 0.4, cz);
      } else if (f.parque) {
        // fábrica encogida = unidad de un parque industrial: bodega modular, chimenea corta, parqueadero y, la primera, el pórtico
        ({ cx, cz } = chimeneaParque({ largo, fondo }));
        ch = 26 + rnd() * 10;
        const col = colorParque(Math.floor(rnd() * 1e6));
        for (const pz of unidadParque({ largo, fondo, alto, pared: col.pared, acento: col.acento, ch, porteria: f.lider })) poner(pz.g, pz.color, 0, 0, 0);
      } else {
        poner(caja(largo, alto, fondo), pared, 0, alto / 2, 0);                                  // nave
        // techo en diente de sierra: cada diente es un prisma de perfil trapecial con su cara vertical vidriada
        const dientes = Math.max(3, Math.round(fondo / 9)), w = fondo / dientes, h = 6;
        for (let k = 0; k < dientes; k++) {
          const perfil = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(w, 0), new THREE.Vector2(w, h), new THREE.Vector2(0, h * 0.3)]);
          const g = new THREE.ExtrudeGeometry(perfil, { depth: largo, bevelEnabled: false }).rotateY(Math.PI / 2);
          const z0 = fondo / 2 - k * w;
          poner(g, '#8e9aa4', -largo / 2, alto, z0);
          poner(caja(largo - 3, h * 0.7, 0.5), '#8fc4e3', 0, alto + h * 0.5, z0 - w - 0.2);
        }
        // oficinas con franja de ventanas, y portones de carga
        const of = { w: 18, h: alto + 6, d: 24 };
        poner(caja(of.w, of.h, of.d), '#e9e5dc', largo / 2 + of.w / 2, of.h / 2, fondo / 2 - of.d / 2);
        poner(caja(of.w + 0.4, 5, of.d + 0.4), '#7fb7d6', largo / 2 + of.w / 2, of.h - 6, fondo / 2 - of.d / 2);
        poner(caja(of.w + 1.6, 1.2, of.d + 1.6), '#6b7280', largo / 2 + of.w / 2, of.h + 0.6, fondo / 2 - of.d / 2);
        for (let k = 0; k < 3; k++) poner(caja(8, 8, 0.7), '#4b5563', -largo / 2 + 10 + k * 14, 4, fondo / 2 + 0.4);
        // silos / tanques
        const silos = 1 + Math.floor(rnd() * 2);
        for (let k = 0; k < silos; k++) {
          const sx = -largo / 2 + 8 + k * 11, sz = -fondo / 2 - 8, sh = 20 + rnd() * 6;
          poner(new THREE.CylinderGeometry(4.2, 4.2, sh, 14), '#cfd4d9', sx, sh / 2, sz);
          poner(new THREE.ConeGeometry(4.4, 4, 14), '#9aa3ab', sx, sh + 2, sz);
        }
        // chimenea cónica con bandas rojas y blancas, y su aro negro
        ch = 55 + rnd() * 30; cx = -largo / 2 - 7; cz = -fondo / 2 + 6;
        const bandas = 6, seg = ch / bandas;
        for (let k = 0; k < bandas; k++) {
          const r0 = 4.4 - 2 * (k / bandas), r1 = 4.4 - 2 * ((k + 1) / bandas);
          poner(new THREE.CylinderGeometry(r1, r0, seg, 14), k % 2 ? '#d8d8d8' : '#c4342d', cx, seg * (k + 0.5), cz);
        }
        poner(new THREE.CylinderGeometry(2.7, 2.4, 2, 14), '#2b2f36', cx, ch + 1, cz);
      }
      const hx = f.x + (cx * cos + cz * sin) * esc, hz = f.z - (cx * sin + cz * cos) * esc;
      const fase = rnd();
      const puffs: Humo['puffs'] = [];
      for (let k = 0; k < HUMO_BOCANADAS; k++) {
        puffs.push({ tex: Math.floor(rnd() * 4), theta: rnd() * Math.PI * 2, giro: (rnd() - 0.5) * 0.3, tam: 0.8 + rnd() * 0.5, desv: rnd() });
      }
      this.humos.push({ x: hx, y: base + (ch + 2) * esc, z: hz, fase, ini: this.humos.length * HUMO_BOCANADAS, puffs });
      itemsAura.push({ x: f.x, y: base, z: f.z, radio: f.r * 0.95, alto: (alto + 22) * esc, color: COLOR_INDUSTRIA });
      const icono = crearIcono('industria', COLOR_INDUSTRIA, f.x, base + ch * 0.6 * esc, f.z);
      icono.ref = { tipo: 'fabrica', i: n };
      icono.zona = this.c.idEn(f.datos.lon, f.datos.lat);
      this.c.iconosEquip.push(icono);
      this.c.enCapa('pines/industria', icono.sprite);
    });
    this.c.agrupadorIconos ??= crearAgrupador(this.c.iconosEquip, this.c.grupoCapa('pines'), this.c.pinVisible);
    this.crearHumo();

    const geo = mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!geo) return;
    this.c.geoIndustrias = geo;
    this.c.matIndustrias = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
    const malla = new THREE.Mesh(geo, this.c.matIndustrias);
    this.mallaIndustrias = malla;
    malla.castShadow = true;
    malla.receiveShadow = true;
    this.c.enCapa('industrias/fábricas', malla);
    this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, ids, pesos);
    this.c.auraIndustrias = crearAuras(itemsAura);
    this.c.auraIndustrias.resaltar(-1);
    this.c.enCapa('auras/industrias', this.c.auraIndustrias.grupo);
  }

  /**
   * Humo: cada bocanada nace oscura en la boca de la chimenea, sube y se desvía con el viento, y al llegar arriba se
   * asienta: se abre en un anillo plano (aureola) que se aclara y se desvanece. Reutiliza las bocanadas de las nubes.
   */
  animarHumo(): void {
    const h0 = this.c.humoInst;
    if (!h0 || !this.humos.length) return;
    const t = performance.now() / 1000;
    const { rumbo, fuerza } = this.c.capaCielo.vientoEn(t);
    const dx = Math.cos(rumbo), dz = Math.sin(rumbo), cam = this.c.camara.position;
    const suave = (a: number, b: number, v: number) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
    const { pos, esc, col, op, rotAcum } = h0;
    for (const h of this.humos) {
      const ex = h.x - cam.x, ey = h.y - cam.y, ez = h.z - cam.z, dist = Math.sqrt(ex * ex + ey * ey + ez * ez);   // sin Math.hypot: por cuadro
      const lejos = dist > 18000;
      const cerca = Math.min(1, Math.max(0, (dist - 250) / 900));
      h.puffs.forEach((p, k) => {
        const n = h.ini + k;
        if (lejos) { esc[n * 2] = esc[n * 2 + 1] = 0; return; }   // escala 0: no genera fragmentos
        const u = ((t / HUMO_CICLO + h.fase + k / h.puffs.length) % 1 + 1) % 1;
        const subida = Math.min(1, u / 0.55), ease = 1 - (1 - subida) * (1 - subida);
        const asiento = suave(0.45, 1, u);
        const deriva = HUMO_DERIVA * (0.4 + fuerza) * u * HUMO_CICLO;
        const radio = asiento * HUMO_AUREOLA * (0.7 + 0.5 * p.desv);
        pos[n * 3] = h.x + dx * deriva + Math.cos(p.theta) * radio + Math.sin(t * 0.3 + p.theta) * 3;
        pos[n * 3 + 1] = h.y + HUMO_ALTURA * ease - 14 * asiento;
        pos[n * 3 + 2] = h.z + dz * deriva + Math.sin(p.theta) * radio * 0.8;
        const tam = (24 + 52 * subida + 80 * asiento) * p.tam;
        esc[n * 2] = tam * 1.25;
        esc[n * 2 + 1] = tam * (0.9 - 0.45 * asiento);
        rotAcum[n] += p.giro * 0.016;
        const claro = suave(0, 0.8, u);
        col[n * 3] = 0.42 + 0.46 * claro;
        col[n * 3 + 1] = 0.44 + 0.46 * claro;
        col[n * 3 + 2] = 0.47 + 0.45 * claro;
        op[n] = HUMO_OPACIDAD * suave(0, 0.03, u) * (1 - suave(0.6, 1, u)) * cerca;
      });
    }
    for (const a of h0.atributos) a.needsUpdate = true;
  }

  /**
   * Las bocanadas de humo de todas las chimeneas son instancias de un solo cuadrado que mira a la cámara (como un
   * sprite): cada una lleva su posición, tamaño, giro, color, opacidad y cuál de las 4 texturas de bocanada usa.
   */
  private crearHumo(): void {
    const n = this.humos.length * HUMO_BOCANADAS;
    if (!n) return;
    const pos = new Float32Array(n * 3), esc = new Float32Array(n * 2), rot = new Float32Array(n);
    const col = new Float32Array(n * 3), op = new Float32Array(n), tex = new Float32Array(n);
    this.humos.forEach(h => h.puffs.forEach((p, k) => { tex[h.ini + k] = p.tex; }));
    const geo = new THREE.InstancedBufferGeometry();
    geo.copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
    geo.instanceCount = n;
    const atributos = [
      new THREE.InstancedBufferAttribute(pos, 3), new THREE.InstancedBufferAttribute(esc, 2), new THREE.InstancedBufferAttribute(rot, 1),
      new THREE.InstancedBufferAttribute(col, 3), new THREE.InstancedBufferAttribute(op, 1),
    ].map(a => a.setUsage(THREE.DynamicDrawUsage));
    ['iPos', 'iEsc', 'iRot', 'iCol', 'iOp'].forEach((nombre, i) => geo.setAttribute(nombre, atributos[i]));
    geo.setAttribute('iTex', new THREE.InstancedBufferAttribute(tex, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { ...Object.fromEntries([0, 1, 2, 3].map(i => [`t${i}`, { value: this.c.texturasNubes[i] }])), uSinLuz: this.c.uSinLuz },
      vertexShader: `
        attribute vec3 iPos; attribute vec2 iEsc; attribute float iRot; attribute vec3 iCol; attribute float iOp; attribute float iTex;
        varying vec2 vUv; varying vec3 vCol; varying float vOp; varying float vTex;
        void main() {
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          vec2 q = position.xy * iEsc;
          float c = cos(iRot), s = sin(iRot);
          mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          gl_Position = projectionMatrix * mv;
          vUv = uv; vCol = iCol; vOp = iOp; vTex = iTex;
        }`,
      fragmentShader: `
        uniform sampler2D t0, t1, t2, t3;
        uniform float uSinLuz;   // el humo se apaga con la luz del momento del día
        varying vec2 vUv; varying vec3 vCol; varying float vOp; varying float vTex;
        void main() {
          // se leen las 4 y se elige una: leer dentro de una rama daría derivadas indefinidas (bordes mal filtrados)
          vec4 a = texture2D(t0, vUv), b = texture2D(t1, vUv), c = texture2D(t2, vUv), d = texture2D(t3, vUv);
          vec4 tx = a * step(vTex, 0.5) + b * step(0.5, vTex) * step(vTex, 1.5) + c * step(1.5, vTex) * step(vTex, 2.5) + d * step(2.5, vTex);
          gl_FragColor = vec4(vCol * tx.rgb * pow(uSinLuz, 1.6), tx.a * vOp);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    const malla = new THREE.Mesh(geo, material);
    malla.frustumCulled = false;
    malla.renderOrder = 8;
    this.c.enCapa('humo/chimeneas', malla);
    this.c.humoInst = { malla, pos, esc, rot, col, op, atributos, rotAcum: rot };
  }

  actualizarRotuloFabrica(w: number, h: number, escala: number): void {
    const el = this.rotuloFabrica;
    if (!el) return;
    const f = this.c.fabricaHover >= 0 ? this.c.fabricas[this.c.fabricaHover] : null;
    if (!f) { el.style.display = 'none'; return; }
    const v = new THREE.Vector3(f.x, this.c.alturaXZ(f.x, f.z) + 130, f.z).project(this.c.camara);
    const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
    const visible = v.z < 1 && x > 0 && x < w && y > 0 && y < h;
    el.style.display = visible ? '' : 'none';
    if (visible) el.style.transform = `translate(${x - el.offsetWidth / 2}px, ${y - el.offsetHeight - 8}px) scale(${escala})`;
  }

  /** Fábrica bajo el cursor (índice) o -1: se lanza un rayo contra la malla de industrias y se ubica el vértice golpeado. */
  fabricaBajoCursor(ev: PointerEvent): number {
    const malla = this.mallaIndustrias;
    if (!malla) return -1;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    this.c.raycaster.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this.c.camara);
    const hit = this.c.raycaster.intersectObject(malla)[0];
    if (!hit || hit.faceIndex == null) return -1;
    const v = hit.faceIndex * 3;
    let i = this.inicioFabrica.length - 1;
    while (i > 0 && this.inicioFabrica[i] > v) i--;
    const f = this.c.fabricas[i];
    return f && !this.c.capaAislamiento.visibleEnXZ(f.x, f.z) ? -1 : i;
  }

  /** Marca la fábrica bajo el cursor: anillo claro a su alrededor y una cápsula con el nombre de la empresa. */
  marcarFabricaHover(i: number): void {
    this.c.fabricaHover = i;
    this.c.auraIndustrias?.resaltar(i);
    if (this.c.anilloHover) this.c.anilloHover.visible = false;
    if (i < 0) {
      if (this.rotuloFabrica) this.rotuloFabrica.style.display = 'none';
      return;
    }
    if (!this.c.anilloHover) {
      this.c.anilloHover = new THREE.Mesh(
        new THREE.RingGeometry(RADIO_FABRICA - 3, RADIO_FABRICA, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
      );
      this.c.anilloHover.renderOrder = 11;
      this.c.enCapa('marcaciones/anillo bajo el cursor', this.c.anilloHover);
    }
    const f = this.c.fabricas[i];
    this.c.anilloHover.position.set(f.x, this.c.alturaXZ(f.x, f.z) + 5, f.z);
    this.c.anilloHover.scale.setScalar(f.esc);
    this.c.anilloHover.visible = true;
    if (!this.rotuloFabrica) {
      this.rotuloFabrica = document.createElement('div');
      this.rotuloFabrica.className = 'rot fabrica';
      this.rotuloFabrica.append(document.createElement('i'), document.createElement('span'));
      this.c.contenedorRotulos.nativeElement.appendChild(this.rotuloFabrica);
    }
    (this.rotuloFabrica.firstElementChild as HTMLElement).style.background = COLOR_INDUSTRIA;
    this.rotuloFabrica.lastElementChild!.textContent = f.datos.n;
    this.rotuloFabrica.style.display = '';
  }

  /** Elige (o suelta, con -1) una fábrica: muestra su ficha, la marca con un anillo y, si `volar`, encuadra la cámara. */
  seleccionarFabrica(i: number, volar = true): void {
    this.fabricaElegida = i;
    if (this.c.anilloFabrica) this.c.anilloFabrica.visible = false;
    if (i < 0) { this.c.fabricaSeleccion.set(null); return; }
    this.c.deseleccionar();
    this.c.capaRedes.soltarRed();
    this.c.rioElegido = null;
    this.c.rioSeleccion.set(null);
    this.c.capaAgua.pintarHalos();
    const f = this.c.fabricas[i], d = f.datos;
    const num = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)).replace('.', ',');
    const lista = (a?: string[]) => (a?.length ? a.join(', ') : '');
    const emisiones = CONTAMINANTES.filter(([k]) => d.em?.[k]).map(([k, n]) => ({ k: n, v: `${num(d.em![k])} Mg/año` }));
    const flujos = Object.entries(d.kgh ?? {}).map(([k, v]) => `${k} ${num(v)} kg/h`).join(' · ');
    this.c.fabricaSeleccion.set({
      nombre: d.n,
      sector: SECTORES[d.c] ?? d.c,
      direccion: (d.dir ?? '').replace(/\s+/g, ' ').trim(),
      resumen: `${d.fuentes ?? 0} fuente${d.fuentes === 1 ? '' : 's'} fija${d.fuentes === 1 ? '' : 's'}${d.chimenea ? ` · chimenea hasta ${num(d.chimenea)} m` : ''}`,
      combustibles: lista(d.combustibles) || 'sin dato',
      control: lista(d.control) || 'sin sistema de control reportado',
      emisiones, flujos,
    });
    if (!this.c.anilloFabrica) {
      this.c.anilloFabrica = new THREE.Mesh(
        new THREE.RingGeometry(RADIO_FABRICA - 4, RADIO_FABRICA, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#ffb81f', transparent: true, opacity: 0.9, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
      );
      this.c.anilloFabrica.renderOrder = 12;
      this.c.enCapa('marcaciones/anillo de fábrica', this.c.anilloFabrica);
    }
    this.c.anilloFabrica.position.set(f.x, this.c.alturaXZ(f.x, f.z) + 6, f.z);
    this.c.anilloFabrica.scale.setScalar(f.esc);
    this.c.anilloFabrica.visible = true;
    if (volar) {
      const objetivo = new THREE.Vector3(f.x, this.c.alturaXZ(f.x, f.z) + 40, f.z);
      this.c.capaCamara.volarA(objetivo.clone().add(this.c.camara.position.clone().sub(this.c.controles.target).normalize().multiplyScalar(1900)), objetivo);
    }
  }
}
