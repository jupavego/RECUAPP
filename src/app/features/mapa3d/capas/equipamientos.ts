// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import { isDevMode } from '@angular/core';
import * as THREE from 'three';
import { Punto } from '../../mapa/services/mapa.service';
import { CATEGORIA } from '../../mapa/utils/puntos';
import { Aura, crearAgrupador } from '../utils/aura';
import { cedente } from '../utils/ceder';
import { Modelo, modelarEquipamiento } from '../utils/equipamientos';
import { mulberry32 } from '../utils/espacio-publico/espacio';
import { AjusteCatastro } from '../utils/espacio-publico/edificios-publicos';
import { DESPEJE, DESPEJE_CORRIDA, DESPEJE_MIN, DESPEJE_MIN_FIJO } from './comun';
import { VERSIONES_DATOS } from '../../../core/datos/versiones-datos.generado';
import { Firma } from '../utils/sin-industrias';
import type { SitioEquipamiento, ValoresSitio } from '../utils/espacio-publico/edificios-publicos';
import type { Compacto } from './tipos';
import type { CapaVias } from './vias';
import type { CapaAislamiento } from './aislamiento';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Dos equipamientos pueden acercarse hasta esta fracción de la suma de sus radios (1 = sin tocarse), para que queden junto a su coordenada. */
const SOLAPE_EQUIPAMIENTOS = 0.75;
/** Las canchas y placas de una misma manzana están pegadas: entre ellas pueden acercarse más. */
const SOLAPE_DEPORTE = 0.4;
/** Las canchas y placas están pegadas a la calle en las manzanas angostas: piden menos holgura a las vías (fracción de su radio) que el resto. */
const HOLGURA_DEPORTE = 0.3;
/** Canchas y placas de un mismo conjunto: distancia máxima entre ellas (m), holgura a la calle y separación entre una y otra. */
const CONJUNTO_DEPORTE = 60, ORILLA_DEPORTE = 4, SEPARACION_DEPORTE = 4;

/**
 * T46 · Ubicación de los equipamientos precalculada (public/data/mapa3d/equipamientos-ubicados-<id>.json).
 * Con teselas, la malla de los edificios públicos viene horneada: la app no busca el hueco de cada sitio (~2 s en el teléfono), no arma sus
 * piezas ni las une (~2 s), y solo levanta cajas, neón e iconos con lo guardado aquí. `firma` junta las huellas de los datos de los que
 * depende y las fábricas ya ubicadas: si no casa (o cambió la lógica: subir VERSION_EQUIPAMIENTOS), la app avisa en la consola, oculta
 * la malla horneada y ubica y arma todo como antes (se ve igual, ~4 s más en el teléfono).
 * Se regenera con scripts/precalcular_equipamientos.py (abre `?tiles=0&precalcular=equipamientos`).
 */
export const VERSION_EQUIPAMIENTOS = 2;

/** Archivos de los que depende dónde queda cada equipamiento y a qué altura (relieve, vías, calzada y lo que nivela plazas o aparta sitios). */
const DATOS_UBICACION = ['data/mapa/puntos/49.json', ...[
  'sitios', 'equipamientos-catastro', 'vias', 'vias-meta', 'rasante', 'relieve', 'calzada', 'industrias', 'industrias-catastro', 'cantera',
  'canchas', 'piscinas', 'parcelas', 'tanques', 'infraestructura', 'instalaciones-agua', 'cauces',
].flatMap(n => ['json', 'bin'].map(e => `data/mapa3d/${n}-49.${e}`))];

export interface EquipamientoGuardado {
  /** índice del punto en la lista de puntos de interés */
  pi: number;
  /** texto de la ficha cuando suma el de sitios incluidos (el punto de la lista no lo trae) */
  ficha?: string;
  x: number; z: number; lon: number; lat: number; r: number; yaw?: number;
  pin?: SitioEquipamiento['pin']; sitio?: string;
  /** del modelo solo lo que usan las demás capas (sin las piezas: vienen horneadas) */
  modelo: { radio: number; losa?: [number, number]; huella?: [number, number]; sobreVia?: boolean; plaza?: [number, number][] };
  valor: ValoresSitio;
}
export interface EquipamientosUbicados { v: number; firma: string; sitios: EquipamientoGuardado[] }

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoEquipamientos = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'agrupadorIconos' | 'alto' | 'alturaXZ' | 'ancho' | 'auraIndustrias' | 'balizas' | 'cajasEquip' | 
  'camara' | 'capaAislamiento' | 'capaTeselas3d' | 'capaVias' | 'ceder' | 'contenedorRotulos' | 'edificiosPublicos' | 'enCapa' | 
  'entornoEspacio' | 'equipHover' | 'equipamientos' | 'fabricas' | 'grupoCapa' | 'iconosEquip' | 'inicioEquip' | 'lat0' | 
  'lon0' | 'mLat' | 'mLon' | 'marcaciones' | 'modoFoto' | 'pinVisible' | 'rasante' | 'raycaster' | 'renderer' | 
  'rotuloEquip' | 'servicioHover' | 'servicios' | 'sitios' | 'destruido'>;

/**
 * T19 · Equipamientos (los 124 sitios de espacio público): dónde va cada uno (sitios fijos de T19b, conjuntos deportivos, despeje de vías), su construcción con los módulos de T19a, el neón y los iconos, y su selección y rótulo.
 */
export class CapaEquipamientos {
  constructor(private readonly c: EntornoEquipamientos) {}

  private mallaEquip: THREE.Mesh | null = null;
  /** T46: lo precalculado que se está usando (la malla viene horneada en las teselas) */
  private ubicados: EquipamientosUbicados | null = null;

  /** Firma de lo que determina la ubicación: huellas de los datos, fábricas ya ubicadas, proyección y constantes. */
  firmaUbicacion(): string {
    const f = new Firma().num(this.c.lon0).num(this.c.lat0).num(this.c.mLon).num(this.c.mLat).num(DESPEJE).num(DESPEJE_CORRIDA).num(DESPEJE_MIN).num(DESPEJE_MIN_FIJO);
    for (const q of this.c.fabricas) f.num(q.x).num(q.z).num(q.r);
    const datos = DATOS_UBICACION.map(k => VERSIONES_DATOS[k] ?? '-').join(',');
    return `${VERSION_EQUIPAMIENTOS}|${datos}|${f.texto()}`;
  }

  /** Lo que guarda el precálculo, con la escena armada como siempre (?tiles=0). */
  precalculo(puntos: Punto[]): EquipamientosUbicados {
    const valores = this.c.edificiosPublicos.valores;
    return {
      v: VERSION_EQUIPAMIENTOS, firma: this.firmaUbicacion(),
      sitios: this.c.equipamientos.map((q, i) => {
        const { radio, losa, huella, sobreVia, plaza } = q.datos.modelo;
        const pin = q.pin ? { x: q.pin.x, z: q.pin.z, alto: q.pin.alto, ...(q.pin.nivel ? { nivel: q.pin.nivel } : {}), ...(q.pin.base != null ? { base: q.pin.base } : {}) } : undefined;
        return { pi: puntos.indexOf(q.datos.p) >= 0 ? puntos.indexOf(q.datos.p) : puntos.findIndex(u => u.n === q.n), ...(puntos.indexOf(q.datos.p) < 0 ? { ficha: q.datos.p.x } : {}), x: q.x, z: q.z, lon: q.lon, lat: q.lat, r: q.r, ...(q.yaw != null ? { yaw: q.yaw } : {}), ...(pin ? { pin } : {}),
          ...(q.sitio ? { sitio: q.sitio } : {}), modelo: { radio, ...(losa ? { losa } : {}), ...(huella ? { huella } : {}), ...(sobreVia ? { sobreVia } : {}), ...(plaza ? { plaza } : {}) }, valor: valores[i] };
      }),
    };
  }

  /** Los equipamientos del precálculo, o null (y por qué, en la consola) si no sirve y hay que ubicarlos como antes. */
  desdePrecalculo(pre: EquipamientosUbicados | null | undefined, puntos: Punto[]): typeof this.c.equipamientos | null {
    const motivo = !pre ? 'sin precálculo de equipamientos (correr scripts/precalcular_equipamientos.py)'
      : pre.v !== VERSION_EQUIPAMIENTOS ? `precálculo de equipamientos de otra versión (${pre.v})`
      : pre.firma !== this.firmaUbicacion() ? 'cambiaron los datos de los equipamientos desde el precálculo'
      : pre.sitios.some(s => !puntos[s.pi]) ? 'la lista de puntos de interés cambió' : null;
    if (motivo) { console.info(`[mapa3d] ${motivo}: se ubican y arman los equipamientos como antes (~4 s más)`); return null; }
    this.ubicados = pre!;
    return pre!.sitios.map(s => ({
      x: s.x, z: s.z, lon: s.lon, lat: s.lat, n: puntos[s.pi].n, r: s.r, yaw: s.yaw, pin: s.pin ? { ...s.pin } : undefined, sitio: s.sitio,
      datos: { p: s.ficha != null ? { ...puntos[s.pi], x: s.ficha } : puntos[s.pi], modelo: { ...s.modelo, piezas: [] } },
    }));
  }
  /** neón en el círculo de cada equipamiento y su icono flotante */
  private auraEquip: Aura | null = null;

  /** Si el punto cae dentro de la huella (rectángulo girado) de un equipamiento que reemplaza al catastro, como un parque o un parqueadero. */
  bajoHuellaEquipamiento(x: number, z: number): boolean {
    return this.c.equipamientos.some(q => {
      const h = q.datos.modelo.huella;
      if (!h) return false;
      const dx = x - q.x, dz = z - q.z, yaw = q.yaw ?? 0;
      return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) <= h[0] / 2 && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) <= h[1] / 2;
    });
  }

  /**
   * Puntos de interés del municipio (colegios, salud, canchas, sitios arqueológicos...), cada uno con su edificio. Se corren
   * hasta un sitio libre cerca de su coordenada: sin pisar una vía, una fábrica ni otro equipamiento. Los sitios fijos, las
   * fusiones y las partes de un edificio compartido salen de sitios-<municipio>.json (T19b).
   */
  async ubicarEquipamientos(lista: Punto[], vias: Compacto | null, ajustes: Record<string, AjusteCatastro> = {}): Promise<typeof this.c.equipamientos> {
    const holgura = this.c.capaVias.holguraVias(vias);
    const intentos: [number, number][] = [[0, 0]];
    for (let r = 5; r <= 160; r += 5) {                  // anillos cada 5 m, con un punto cada ~6 m: en las esquinas angostas el hueco útil es pequeño
      const n = Math.max(8, Math.ceil(2 * Math.PI * r / 6));
      for (let k = 0; k < n; k++) intentos.push([Math.cos(k * 2 * Math.PI / n) * r, Math.sin(k * 2 * Math.PI / n) * r]);
    }
    const out: typeof this.c.equipamientos = [];
    const previos = (x: number, z: number, r: number, deporte: boolean) =>
      this.c.fabricas.every(f => Math.hypot(f.x - x, f.z - z) > f.r + r + 4)
      && out.every(o => Math.hypot(o.x - x, o.z - z) > (o.r + r) * (deporte && o.datos.p.c === 'deporte' ? SOLAPE_DEPORTE : SOLAPE_EQUIPAMIENTOS));
    const conjuntos = this.conjuntosDeporte(lista, holgura);
    const { fijos, fusiones, partes: partesDe } = this.c.sitios;
    // un punto que es parte de otro sitio («fusiones») no lleva edificio propio: su ficha se suma a la del sitio
    const incluidos = new Map<string, Punto[]>();
    const ocupadas: { x: number; z: number; yaw: number; dim: [number, number] }[] = [];   // huellas de los sitios fijos ya puestos
    for (const p of lista) { const sitio = fusiones.get(p.n); if (sitio) incluidos.set(sitio, [...(incluidos.get(sitio) ?? []), p]); }
    // partes de un edificio compartido («partes»): se ponen al final, sobre el modelo de su sitio, cada una con su icono
    const partes: Punto[] = [];
    const sitiosPuestos = new Map<string, { x: number; z: number; yaw: number; f: number }>();
    const enSitio = (s: { x: number; z: number; yaw: number; f: number }, lx: number, lz: number) => {
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      return { x: s.x + (lx * c + lz * sn) * s.f, z: s.z + (-lx * sn + lz * c) * s.f };
    };
    const colocar = (p: Punto, i: number): void => {
      if (p.lat == null || p.lng == null || fusiones.has(p.n)) return;
      const parte = partesDe.get(p.n);
      if (parte && parte.sitio !== p.n) { partes.push(p); return; }
      const c = conjuntos.get(p);
      if (c) {
        out.push({ x: c.x, z: c.z, lon: this.c.lon0 + c.x / this.c.mLon, lat: this.c.lat0 - c.z / this.c.mLat, n: p.n, r: c.modelo.radio, yaw: c.yaw, datos: { p, modelo: c.modelo } });
        return;
      }
      const fijo = fijos.get(p.n);
      // el modelo especial que pide el archivo de sitios, a la medida de su huella
      const modelo = modelarEquipamiento(p.c, p.t, p.n, mulberry32(9100 + i), 1, fijo?.modelo ? { modelo: fijo.modelo, medidas: fijo.dim } : undefined);
      if (fijo) {
        let px = this.c.aX(fijo.lng), pz = this.c.aZ(fijo.lat);
        if (fijo.dim) {
          // a la medida real del lugar: la huella ocupa su sitio y reemplaza al catastro que caiga dentro
          const [lw, ld] = modelo.losa ?? [modelo.radio * 2, modelo.radio * 2];
          // sin tapar vías: si la huella toca una calzada (o queda a menos de 1,5 m) se corre hasta 30 m y, si no basta, se reduce de a 5 %
          const x0 = px, z0 = pz, cy = Math.cos(fijo.yaw), sn = Math.sin(fijo.yaw);
          const libre = (f: number, ox: number, oz: number): boolean => {
            for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
              const a = i / 6 * fijo.dim![0] / 2 * f, b = j / 6 * fijo.dim![1] / 2 * f;
              const wx = x0 + ox + a * cy + b * sn, wz = z0 + oz - a * sn + b * cy;
              if (holgura(wx, wz) < 1.5) return false;
              // ni pisar a otro sitio fijo: el punto, en los ejes de ese sitio, no cae dentro de su huella (con 2 m de margen)
              if (ocupadas.some(o => {
                const dx = wx - o.x, dz = wz - o.z, lx = dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw), lz = dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw);
                return Math.abs(lx) < o.dim[0] / 2 + 2 && Math.abs(lz) < o.dim[1] / 2 + 2;
              })) return false;
            }
            return true;
          };
          const desplazamientos: [number, number][] = [[0, 0]];
          for (const r of [8, 16, 24, 30]) for (let k = 0; k < 12; k++) desplazamientos.push([r * Math.cos(k * Math.PI / 6), r * Math.sin(k * Math.PI / 6)]);
          let ajuste = 1;
          // lo que va sobre la vía (un peaje) se queda donde está: ocupar la calzada es su oficio
          for (; ajuste > 0.5 && !modelo.sobreVia; ajuste -= 0.05) {
            const d = desplazamientos.find(([ox, oz]) => libre(ajuste, ox, oz));
            if (d) { px += d[0]; pz += d[1]; break; }
          }
          const dim: [number, number] = [fijo.dim[0] * ajuste, fijo.dim[1] * ajuste];
          const sx = dim[0] / lw, sz = dim[1] / ld, sy = Math.max(0.8, Math.min(1.3, Math.min(sx, sz)));
          modelo.piezas.forEach(pz => pz.g.scale(sx, sy, sz));
          modelo.radio *= Math.max(sx, sz);
          modelo.losa = dim;
          modelo.huella = dim;
          ocupadas.push({ x: px, z: pz, yaw: fijo.yaw, dim });
          if (isDevMode() && (ajuste < 1 || px !== x0)) console.info(`[mapa3d] ${p.n}: huella al ${Math.round(ajuste * 100)} % y corrida ${Math.round(Math.hypot(px - x0, pz - z0))} m para no tapar vías`);
        }
        const dentro = incluidos.get(p.n) ?? [];
        const ficha: Punto = dentro.length ? { ...p, x: [p.x, ...dentro.map(q => `${q.n}: ${q.x ?? q.t}`)].filter(Boolean).join(' · ') } : p;
        // el modelo se arma a la medida de `dim`: si el ajustador lo redujo, las partes se acercan en la misma proporción
        const puesto = { x: px, z: pz, yaw: fijo.yaw, f: fijo.dim ? (modelo.losa?.[0] ?? fijo.dim[0]) / fijo.dim[0] : 1 };
        sitiosPuestos.set(p.n, puesto);
        const pin = parte ? { ...enSitio(puesto, parte.x, parte.z), alto: parte.alto, nivel: parte.nivel } : undefined;
        out.push({ x: px, z: pz, lon: this.c.lon0 + px / this.c.mLon, lat: this.c.lat0 - pz / this.c.mLat, n: p.n, r: modelo.radio, yaw: fijo.yaw, pin, sitio: parte?.sitio, datos: { p: ficha, modelo } });
        return;
      }
      const aj = ajustes[p.n];
      if (aj) {
        // el edificio simbólico se asienta en el terreno que ocupa en el catastro, con la fachada hacia la vía, a la medida del lote y de sus pisos
        const [lw, ld] = modelo.losa ?? [modelo.radio * 2, modelo.radio * 2];
        const f = Math.max(0.3, Math.min(1.15, aj.ancho / lw, aj.fondo / ld));
        const tope = modelo.piezas.reduce((m, pz) => { pz.g.computeBoundingBox(); const t = pz.g.boundingBox!.max.y; return t <= 16 ? Math.max(m, t) : m; }, 0);
        const sy = /emisora/i.test(p.t) || !tope ? 1 : Math.max(0.8, Math.min(1.6, aj.pisos / Math.max(1, Math.round(tope / 3.6))));
        modelo.piezas.forEach(pz => pz.g.scale(f, f * sy, f));
        modelo.radio *= f;
        modelo.losa = [lw * f, ld * f];
        modelo.huella = [aj.ancho, aj.fondo];
        out.push({ x: this.c.aX(aj.lon), z: this.c.aZ(aj.lat), lon: aj.lon, lat: aj.lat, n: p.n, r: modelo.radio, yaw: aj.yaw, datos: { p, modelo } });
        return;
      }
      const x0 = this.c.aX(p.lng), z0 = this.c.aZ(p.lat);
      for (const [dx, dz] of intentos) {
        const x = x0 + dx, z = z0 + dz;
        if (Math.abs(x) > this.c.ancho / 2 - 150 || Math.abs(z) > this.c.alto / 2 - 150) continue;
        if (holgura(x, z) < modelo.radio * (p.c === 'deporte' ? HOLGURA_DEPORTE : 0.7) || !previos(x, z, modelo.radio, p.c === 'deporte')) continue;
        out.push({ x, z, lon: this.c.lon0 + x / this.c.mLon, lat: this.c.lat0 - z / this.c.mLat, n: p.n, r: modelo.radio, datos: { p, modelo } });
        return;
      }
    };
    // por tandas de pocos sitios: cada uno busca su hueco libre de vías y el conjunto entero congelaba la página varios segundos
    const cede = cedente();
    for (let i = 0; i < lista.length; i++) {
      colocar(lista[i], i);
      await cede();
      if (this.c.destruido) return out;
    }
    await this.despejarDeVias(out, holgura);
    if (this.c.destruido) return out;
    // sin edificio propio: el modelo del sitio ya las dibuja; van al final para que el clic sobre la malla no las confunda con el sitio
    for (const p of partes) {
      const parte = partesDe.get(p.n)!, s = sitiosPuestos.get(parte.sitio);
      if (!s) continue;
      const { x, z } = enSitio(s, parte.x, parte.z);
      out.push({ x, z, lon: this.c.lon0 + x / this.c.mLon, lat: this.c.lat0 - z / this.c.mLat, n: p.n, r: 8, yaw: s.yaw, pin: { x, z, alto: parte.alto, nivel: parte.nivel }, sitio: parte.sitio,
        datos: { p, modelo: { piezas: [], radio: 8 } } });
    }
    return out;
  }

  /**
   * Canchas y placas que comparten punto (a menos de CONJUNTO_DEPORTE m): se acomodan una al lado de la otra, alineadas con las
   * calles, dentro de la manzana. Se mide cuánto espacio libre de calles hay desde el centro del conjunto, se busca el eje más
   * largo y se reduce la escala de los modelos hasta que quepan en fila con una separación entre ellos.
   */
  private conjuntosDeporte(lista: Punto[], holgura: (x: number, z: number) => number): Map<Punto, { x: number; z: number; yaw: number; modelo: Modelo }> {
    const res = new Map<Punto, { x: number; z: number; yaw: number; modelo: Modelo }>();
    const { fijos, partes } = this.c.sitios;
    const dep = lista.map((p, i) => ({ p, i })).filter(({ p }) => p.c === 'deporte' && p.lat != null && p.lng != null && !fijos.has(p.n) && !partes.has(p.n));
    const pos = (p: Punto) => [this.c.aX(p.lng!), this.c.aZ(p.lat!)];
    const visto = new Set<Punto>();
    for (const a of dep) {
      if (visto.has(a.p)) continue;
      const grupo = dep.filter(b => !visto.has(b.p) && Math.hypot(pos(a.p)[0] - pos(b.p)[0], pos(a.p)[1] - pos(b.p)[1]) < CONJUNTO_DEPORTE);
      grupo.forEach(g => visto.add(g.p));
      if (grupo.length < 2) continue;
      let cx = grupo.reduce((m, g) => m + pos(g.p)[0], 0) / grupo.length, cz = grupo.reduce((m, g) => m + pos(g.p)[1], 0) / grupo.length;
      // espacio libre desde un punto en una dirección, hasta topar con una calle
      const libre = (x: number, z: number, ang: number) => {
        let d = 0;
        while (d < 160 && holgura(x + Math.cos(ang) * d, z + Math.sin(ang) * d) >= ORILLA_DEPORTE) d += 2;
        return d;
      };
      if (holgura(cx, cz) < ORILLA_DEPORTE) continue;          // el centro cae en una calle: se deja el reparto de siempre
      let mejor = 0, largo = 0;
      for (let k = 0; k < 18; k++) {
        const ang = k * Math.PI / 18, l = libre(cx, cz, ang) + libre(cx, cz, ang + Math.PI);
        if (l > largo) { largo = l; mejor = ang; }
      }
      // se centra en el hueco, en el eje largo y en el transversal
      for (const ang of [mejor, mejor + Math.PI / 2]) {
        const dif = (libre(cx, cz, ang) - libre(cx, cz, ang + Math.PI)) / 2;
        cx += Math.cos(ang) * dif; cz += Math.sin(ang) * dif;
      }
      const ancho = libre(cx, cz, mejor) + libre(cx, cz, mejor + Math.PI), fondo = libre(cx, cz, mejor + Math.PI / 2) + libre(cx, cz, mejor - Math.PI / 2);
      const modelos = grupo.map(g => ({ ...g, modelo: modelarEquipamiento(g.p.c, g.p.t, g.p.n, mulberry32(9100 + g.i)) }));
      modelos.sort((m, n) => (n.modelo.losa?.[0] ?? 0) - (m.modelo.losa?.[0] ?? 0));
      const medidas = modelos.map(m => m.modelo.losa ?? [m.modelo.radio * 2, m.modelo.radio * 2]);
      const sumaAncho = medidas.reduce((t, m) => t + m[0], 0) + SEPARACION_DEPORTE * (modelos.length - 1), maxFondo = Math.max(...medidas.map(m => m[1]));
      const esc = Math.max(0.35, Math.min(1, (ancho - 2 * ORILLA_DEPORTE) / sumaAncho, (fondo - 2 * ORILLA_DEPORTE) / maxFondo));
      const yaw = -mejor, ux = Math.cos(mejor), uz = Math.sin(mejor);
      let desde = -(sumaAncho * esc) / 2;
      modelos.forEach((m, k) => {
        m.modelo.piezas.forEach(pz => pz.g.scale(esc, esc, esc));
        m.modelo.radio *= esc;
        if (m.modelo.losa) m.modelo.losa = [m.modelo.losa[0] * esc, m.modelo.losa[1] * esc];
        const mitad = medidas[k][0] * esc / 2, t = desde + mitad;
        res.set(m.p, { x: cx + ux * t, z: cz + uz * t, yaw, modelo: m.modelo });
        desde += medidas[k][0] * esc + SEPARACION_DEPORTE * esc;
      });
    }
    return res;
  }

  /**
   * Ningún equipamiento pisa la calzada: se revisa su huella girada (losa del modelo) contra la vía con la misma medida que dibuja
   * el mapa (Rasante.consultar, con puntas y codos redondos). Si la pisa, se corre hasta DESPEJE_CORRIDA m hacia donde quepa y, si
   * no basta, se achica de a 5 % hasta DESPEJE_MIN. Los sitios fijos (medidos en la realidad) no se corren: solo se achican sobre
   * su centro, hasta DESPEJE_MIN_FIJO; los que comparten edificio con otros lugares («partes») no se tocan, para no mover sus pines.
   */
  private async despejarDeVias(out: typeof this.c.equipamientos, holgura: (x: number, z: number) => number): Promise<void> {
    const ceder = cedente();   // T46: tramos de 10 ms (hecho de un tirón era una tarea de 3 s en el teléfono)
    const borde = (x: number, z: number) => this.c.rasante ? (this.c.rasante.consultar(x, z)?.d ?? 99) : holgura(x, z);
    const conPartes = new Set([...this.c.sitios.partes.values()].map(p => p.sitio));
    // T46: ¿toda la huella está a DESPEJE o más de la calzada? Se detiene en el primer punto que no (antes calculaba los 121 puntos
    // para quedarse con el mínimo, y casi todos los intentos fallan pronto): mismo resultado, una fracción de las consultas
    const despejada = (x: number, z: number, yaw: number, w: number, d: number): boolean => {
      const cy = Math.cos(yaw), sn = Math.sin(yaw);
      for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
        const a = i / 5 * w / 2, b = j / 5 * d / 2;
        if (!(borde(x + a * cy + b * sn, z - a * sn + b * cy) >= DESPEJE)) return false;
      }
      return true;
    };
    const corridas: [number, number][] = [[0, 0]];
    for (let r = 2; r <= DESPEJE_CORRIDA; r += 2) for (let k = 0; k < 16; k++) corridas.push([r * Math.cos(k * Math.PI / 8), r * Math.sin(k * Math.PI / 8)]);
    let arreglados = 0;
    const sinArreglo: string[] = [];
    for (const o of out) {
      await ceder();
      const m = o.datos.modelo;
      if (!m.piezas.length || m.sobreVia || m.plaza || conPartes.has(o.n)) continue;
      const [w, d] = m.losa ?? m.huella ?? [m.radio * 2, m.radio * 2], yaw = o.yaw ?? 0;
      if (despejada(o.x, o.z, yaw, w, d)) continue;
      const fijo = this.c.sitios.fijos.has(o.n);
      let hecho: [number, number, number] | null = null;
      for (let f = 1; f >= (fijo ? DESPEJE_MIN_FIJO : DESPEJE_MIN) - 1e-6 && !hecho; f -= 0.05) {
        for (const [dx, dz] of fijo ? [[0, 0] as [number, number]] : corridas) {
          if (despejada(o.x + dx, o.z + dz, yaw, w * f, d * f)) { hecho = [dx, dz, f]; break; }
        }
      }
      if (!hecho) { sinArreglo.push(o.n); continue; }
      const [dx, dz, f] = hecho;
      if (f < 1) {
        m.piezas.forEach(pz => pz.g.scale(f, 1, f));
        m.radio *= f;
        if (m.losa) m.losa = [m.losa[0] * f, m.losa[1] * f];
        if (m.huella) m.huella = [m.huella[0] * f, m.huella[1] * f];
        o.r *= f;
      }
      o.x += dx; o.z += dz;
      o.lon = this.c.lon0 + o.x / this.c.mLon; o.lat = this.c.lat0 - o.z / this.c.mLat;
      arreglados++;
    }
    if (isDevMode() && (arreglados || sinArreglo.length)) console.info(`[mapa3d] equipamientos despejados de la calzada: ${arreglados}${sinArreglo.length ? `; sin arreglo: ${sinArreglo.join(', ')}` : ''}`);
  }

  /** Quita los edificios de OpenStreetMap que quedarían debajo de una fábrica o de un equipamiento (dentro de su radio). */
  /** ¿El punto (x, z) cae donde un equipamiento pone su propio modelo? Ahí no se dibuja lo del catastro (casa, piscina ni cancha). */
  bajoEquipamiento(x: number, z: number): boolean {
    return this.c.equipamientos.some(q => {
      const h = q.datos.modelo.huella;
      if (!h) return Math.hypot(q.x - x, q.z - z) <= q.r + 3;
      // con huella real (los sitios fijos) solo se reemplaza lo que cae dentro de ese rectángulo girado, no lo que hay alrededor
      const dx = x - q.x, dz = z - q.z, yaw = q.yaw ?? 0;
      return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) <= h[0] / 2 + 1 && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) <= h[1] / 2 + 1;
    });
  }

  /**
   * Los edificios de los equipamientos (utils/espacio-publico/edificios-publicos.ts, con el modelo de cada categoría): una sola
   * malla, su neón y sus iconos. Aquí solo se enganchan al resto del mapa: selección, cámara, pines y modo foto.
   */
  construirEquipamientos(): void {
    if (!this.c.equipamientos.length) return;
    const ep = this.c.edificiosPublicos;
    if (this.ubicados) {
      ep.construirHorneado(this.c.equipamientos, this.ubicados.sitios.map(s => s.valor), this.c.entornoEspacio);
      const q = this.c.equipamientos[0], h0 = this.ubicados.sitios[0].valor.h;
      if (isDevMode() && Math.abs(this.c.alturaXZ(q.x, q.z) - h0) > 0.05) console.warn('[mapa3d] el terreno en los equipamientos cambió desde el precálculo: rehacer scripts/precalcular_equipamientos.py');
    } else ep.construir(this.c.equipamientos, this.c.entornoEspacio);
    this.c.inicioEquip = ep.inicio;
    this.c.cajasEquip = ep.cajas;
    this.c.iconosEquip.push(...ep.iconos);
    ep.mostrarHorneado = this.ubicados ? v => this.c.capaTeselas3d.mostrarEquipamientos(v) : null;
    this.c.capaTeselas3d.usarEquipamientos(!!this.ubicados);
    if (!ep.malla && !this.ubicados) return;
    this.mallaEquip = ep.malla;
    this.auraEquip = ep.aura;
    for (const ic of this.c.iconosEquip) this.c.enCapa('pines/equipamiento', ic.sprite);
    this.c.agrupadorIconos ??= crearAgrupador(this.c.iconosEquip, this.c.grupoCapa('pines'), this.c.pinVisible);
  }

  asegurarRotuloEquip(): HTMLElement {
    if (!this.c.rotuloEquip) {
      this.c.rotuloEquip = document.createElement('div');
      this.c.rotuloEquip.className = 'rot fabrica';
      this.c.rotuloEquip.append(document.createElement('i'), document.createElement('span'));
      this.c.contenedorRotulos.nativeElement.appendChild(this.c.rotuloEquip);
    }
    return this.c.rotuloEquip;
  }

  animarAuras(t: number): void {
    const foto = this.c.modoFoto();
    if (foto) for (const o of this.c.marcaciones()) o.visible = false;
    if (this.auraEquip) this.auraEquip.grupo.visible = !foto;
    if (this.c.auraIndustrias) this.c.auraIndustrias.grupo.visible = !foto;
    this.auraEquip?.animar(t);
    this.c.auraIndustrias?.animar(t);
    this.c.agrupadorIconos?.animar(t, this.c.camara);
    this.c.balizas?.animar(t, this.c.camara, !foto);
  }

  /** Equipamiento bajo el cursor (índice) o -1, igual que con las fábricas. */
  equipBajoCursor(ev: PointerEvent): number {
    const malla = this.mallaEquip;
    if (!malla && !this.ubicados) return -1;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    this.c.raycaster.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this.c.camara);
    const hit = malla ? this.c.raycaster.intersectObject(malla)[0] : undefined;
    // edificio público en una tesela, por su rasgo (_FEATURE_ID_0), como en la prueba de T50; en T41 no se hornean (da null)
    const enTesela = this.c.capaTeselas3d.equipEnTeselas(this.c.raycaster);
    let i: number, punto: THREE.Vector3;
    if (enTesela && (!hit || enTesela.distancia < hit.distance)) { i = enTesela.i; punto = enTesela.punto; }
    else {
      if (!hit || hit.faceIndex == null) return -1;
      const v = hit.faceIndex * 3;
      i = this.c.inicioEquip.length - 1;
      while (i > 0 && this.c.inicioEquip[i] > v) i--;
      punto = hit.point;
    }
    // edificio compartido («partes» de sitios-<municipio>.json): se abre la parte del piso tocado; si ninguna lo cubre, la de icono más cercano
    const sitio = this.c.equipamientos[i]?.sitio;
    if (sitio) {
      let d = Infinity;
      this.c.equipamientos.forEach((e, k) => {
        if (e.sitio !== sitio || !e.pin) return;
        const h = punto.y - (e.pin.base ?? punto.y), enPiso = e.pin.nivel && h >= e.pin.nivel[0] && h < e.pin.nivel[1];
        const dk = Math.hypot(e.pin.x - punto.x, e.pin.z - punto.z) - (enPiso ? 1e4 : 0);
        if (dk < d) { d = dk; i = k; }
      });
    }
    const q = this.c.equipamientos[i];
    return q && !this.c.capaAislamiento.visibleEnXZ(q.x, q.z) ? -1 : i;
  }

  /** Cápsula con el nombre del lugar y el color de su categoría sobre el equipamiento señalado. */
  marcarEquipHover(i: number): void {
    this.c.equipHover = i;
    this.auraEquip?.resaltar(i);
    if (i < 0) {
      if (this.c.rotuloEquip) this.c.rotuloEquip.style.display = 'none';
      return;
    }
    if (!this.c.rotuloEquip) {
      this.c.rotuloEquip = document.createElement('div');
      this.c.rotuloEquip.className = 'rot fabrica';
      this.c.rotuloEquip.append(document.createElement('i'), document.createElement('span'));
      this.c.contenedorRotulos.nativeElement.appendChild(this.c.rotuloEquip);
    }
    const p = this.c.equipamientos[i].datos.p;
    (this.c.rotuloEquip.firstElementChild as HTMLElement).style.background = CATEGORIA.get(p.c)?.color ?? '';
    this.c.rotuloEquip.lastElementChild!.textContent = p.n;
    this.c.rotuloEquip.style.display = '';
  }

  actualizarRotuloEquip(w: number, h: number, escala: number): void {
    const el = this.c.rotuloEquip;
    const q = this.c.equipHover >= 0 ? this.c.equipamientos[this.c.equipHover] : null;
    const sv = this.c.servicioHover >= 0 ? this.c.servicios[this.c.servicioHover] : null;
    if (!el) return;
    if (!q && !sv) { el.style.display = 'none'; return; }
    const v = (q ? new THREE.Vector3(q.x, this.c.alturaXZ(q.x, q.z) + q.r * 0.9, q.z) : sv!.pts[0].clone().add(new THREE.Vector3(0, sv!.pin!.alto, 0))).project(this.c.camara);
    const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
    const visible = v.z < 1 && x > 0 && x < w && y > 0 && y < h;
    el.style.display = visible ? '' : 'none';
    if (visible) el.style.transform = `translate(${x - el.offsetWidth / 2}px, ${y - el.offsetHeight - 8}px) scale(${escala})`;
  }
}
