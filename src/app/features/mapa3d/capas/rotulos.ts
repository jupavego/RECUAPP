// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import type { CapaAgua } from './agua';
import type { CapaIndustrias } from './industrias';
import type { CapaEquipamientos } from './equipamientos';
import type { CapaAislamiento } from './aislamiento';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Inclinación (radianes desde la vertical) a partir de la cual se ocultan los nombres: ~77°. */
const ANGULO_OCULTAR_NOMBRES = 1.35;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoRotulos = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'aisladas' | 'alturaEn' | 'alzado' | 'cajasRotulos' | 'cajasVecinos' | 'camara' | 'capaAgua' | 
  'capaAislamiento' | 'capaEquipamientos' | 'capaIndustrias' | 'contenedorRotulos' | 'controles' | 'elegida' | 
  'equipHover' | 'fabricaHover' | 'hover' | 'idEn' | 'lienzo' | 'nombresRios' | 'pesoBorde' | 'piezas' | 'rioElegido' | 
  'rios' | 'rotuloRio' | 'servicioHover' | 'sistemaHidrico' | 'vecinoHover' | 'vecinos'>;

/**
 * T19 · Rótulos: nombres de veredas, vecinos y ríos sobre el lienzo, repartidos para que no se pisen.
 */
export class CapaRotulos {
  constructor(private readonly c: EntornoRotulos) {}

  private miraTmp = new THREE.Vector3();
  private firmaRotulos: (number | string | null)[] = [];
  private cuadrosRotulos = 0;
  private medidasRotulos: ({ w: number; h: number } | undefined)[] = [];
  private rotulosRios = new Map<string, HTMLElement>();
  private medidasRios = new Map<string, { w: number; h: number }>();

  /**
   * Nombre de cada municipio vecino en el centro de la parte que se ve de él: se proyectan sus muestras y se elige la
   * visible más cercana al promedio (así no cae fuera en una zona cóncava). Cede el lugar a los nombres de las veredas.
   */
  private actualizarVecinos(w: number, h: number, escala: number, ocupados: { x0: number; y0: number; x1: number; y1: number }[]): void {
    const v = new THREE.Vector3(), margen = 36;
    this.c.cajasVecinos = [];
    for (const [id, vec] of this.c.vecinos.entries()) {
      const el = vec.rotulo;
      el.classList.toggle('activo', id === this.c.vecinoHover);
      const sx: number[] = [], sy: number[] = [];
      for (let q = 0; q < vec.xs.length; q++) {
        v.set(vec.xs[q], vec.ys[q], vec.zs[q]).project(this.c.camara);
        const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
        if (v.z < 1 && x > margen && x < w - margen && y > margen && y < h - margen) { sx.push(x); sy.push(y); }
      }
      if (sx.length < 4) { el.style.display = 'none'; continue; }
      const mx = sx.reduce((a, b) => a + b, 0) / sx.length, my = sy.reduce((a, b) => a + b, 0) / sy.length;
      let mejor = 0, dm = Infinity;
      for (let q = 0; q < sx.length; q++) { const d = (sx[q] - mx) ** 2 + (sy[q] - my) ** 2; if (d < dm) { dm = d; mejor = q; } }
      el.style.display = '';
      if (!vec.medida && el.offsetWidth) vec.medida = { w: el.offsetWidth, h: el.offsetHeight };
      const ancho = (vec.medida?.w ?? 90) * escala, alto = (vec.medida?.h ?? 26) * escala;
      // la cápsula entera queda en pantalla y por debajo de la barra de capas
      const x = Math.min(Math.max(sx[mejor], ancho / 2 + 8), w - ancho / 2 - 8), y = Math.min(Math.max(sy[mejor], 110), h - alto - 8);
      let caja = { x0: 0, y0: 0, x1: 0, y1: 0 }, libre = false, dy = 0;
      for (const k of [0, -1, 1, -2, 2]) {
        dy = k * (alto + 2);
        caja = { x0: x - ancho / 2, y0: y - alto / 2 + dy, x1: x + ancho / 2, y1: y + alto / 2 + dy };
        libre = caja.y0 >= 90 && caja.y1 <= h - 4 && !ocupados.some(o => caja.x0 < o.x1 && caja.x1 > o.x0 && caja.y0 < o.y1 && caja.y1 > o.y0);
        if (libre) break;
      }
      if (!libre) { el.style.display = 'none'; continue; }
      ocupados.push(caja);
      this.c.cajasVecinos.push({ id, ...caja });
      el.style.transform = `translate(${x - (vec.medida?.w ?? 0) / 2}px, ${y - (vec.medida?.h ?? 0) / 2 + dy}px) scale(${escala})`;
    }
  }

  crearRotulos(): void {
    for (const p of this.c.piezas) {
      const el = document.createElement('div');
      el.className = p.zona.t === 'CM' ? 'rot cabecera' : 'rot';
      const punto = document.createElement('i');
      punto.style.background = p.color;
      const texto = document.createElement('span');
      texto.textContent = this.nombreLegible(p.zona.n);
      el.append(punto, texto);
      this.c.contenedorRotulos.nativeElement.appendChild(el);
      p.rotulo = el;
    }
  }

  /** "LOMA DE LOS OCHOA" / "Loma De Los Ochoa" → "Loma de los Ochoa". */
  nombreLegible(n: string): string {
    const menores = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
    return n.toLowerCase().split(' ').map((w, i) => (i && menores.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  }

  actualizarRotulos(): void {
    const w = this.c.lienzo.nativeElement.clientWidth, h = this.c.lienzo.nativeElement.clientHeight;
    if (!this.rotulosCambiaron(w, h)) return;
    const ocupados: { x0: number; y0: number; x1: number; y1: number }[] = [];
    this.c.cajasRotulos = [];
    const v = new THREE.Vector3();
    // vista casi a ras del mapa: los nombres quedarían sobre la pared frontal de la maqueta, así que se ocultan
    const mira = this.miraTmp.copy(this.c.camara.position).sub(this.c.controles.target);
    if (Math.acos(mira.y / mira.length()) > ANGULO_OCULTAR_NOMBRES) {
      for (const p of this.c.piezas) p.rotulo!.style.display = 'none';
      if (this.c.rotuloRio) this.c.rotuloRio.style.display = 'none';
      for (const el of this.rotulosRios.values()) el.style.display = 'none';
      for (const vec of this.c.vecinos) vec.rotulo.style.display = 'none';
      return;
    }
    // los rótulos se encogen al alejar la cámara para que quepan todos, y crecen al acercarse
    const dist = this.c.camara.position.distanceTo(this.c.controles.target);
    const escala = Math.min(1.25, Math.max(0.58, 1.25 - (dist - 3000) / 22000));
    const orden = this.c.piezas.map((_, i) => i).sort((a, b) => this.prioridad(b) - this.prioridad(a));
    for (const id of orden) {
      const p = this.c.piezas[id], el = p.rotulo!;
      const [lat, lon] = p.zona.p;
      v.set(this.c.aX(lon), this.c.alturaEn(lon, lat) + this.c.alzado[id] + 60, this.c.aZ(lat)).project(this.c.camara);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      const activo = id === this.c.elegida || id === this.c.hover;
      // el tamaño de cada rótulo se lee una sola vez: leerlo en cada cuadro, tras cambiar estilos, obliga al navegador a recalcular el diseño
      let medida = this.medidasRotulos[id];
      if (!medida && el.offsetWidth) this.medidasRotulos[id] = medida = { w: el.offsetWidth, h: el.offsetHeight };
      const ancho = (medida?.w || p.zona.n.length * 6) * escala, alto = (medida?.h || 16) * escala;
      // el rótulo queda sobre el punto, con su colita apuntándolo
      const dentro = v.z < 1 && x > 0 && x < w && y > 0 && y < h;
      // si choca con otro rótulo, se prueba desplazarlo un poco hacia arriba o abajo antes de ocultarlo
      let dy = 0, caja = { x0: 0, y0: 0, x1: 0, y1: 0 }, libre = false;
      for (const k of [0, -1, 1, -2, 2]) {
        dy = k * (alto + 2);
        caja = { x0: x - ancho / 2, y0: y - alto - 8 + dy, x1: x + ancho / 2, y1: y - 6 + dy };
        libre = !ocupados.some(o => caja.x0 < o.x1 && caja.x1 > o.x0 && caja.y0 < o.y1 && caja.y1 > o.y0);
        if (libre || activo) break;
      }
      const visible = dentro && (libre || activo);
      el.style.display = visible ? '' : 'none';
      if (!visible) continue;
      if (!medida && el.offsetWidth) this.medidasRotulos[id] = medida = { w: el.offsetWidth, h: el.offsetHeight };
      ocupados.push(caja);
      this.c.cajasRotulos.push({ id, ...caja });
      el.classList.toggle('activo', activo);
      el.style.transform = `translate(${x - (activo ? el.offsetWidth : medida?.w ?? 0) / 2}px, ${y - (activo ? el.offsetHeight : medida?.h ?? 0) - 8 + dy}px) scale(${escala})`;
    }
    this.actualizarVecinos(w, h, Math.max(0.8, escala), ocupados);
    this.actualizarNombresRios(w, h, Math.max(0.9, escala), ocupados);
    this.actualizarRotuloRio(w, h, Math.max(0.9, escala));
    this.c.capaIndustrias.actualizarRotuloFabrica(w, h, Math.max(0.9, escala));
    this.c.capaEquipamientos.actualizarRotuloEquip(w, h, Math.max(0.9, escala));
  }

  /**
   * Con la cámara quieta y sin cambios de selección, los rótulos ya están donde deben: se salta ordenarlos, proyectarlos
   * y reescribir sus estilos. Durante el primer segundo se recalcula siempre, mientras se miden y se completa la escena.
   */
  private rotulosCambiaron(w: number, h: number): boolean {
    const f = this.firmaRotulos, m = this.c.camara.matrixWorld.elements, p = this.c.camara.projectionMatrix.elements;
    const estado = [w, h, p[0], p[5], this.c.elegida, this.c.hover, this.c.vecinoHover, this.c.fabricaHover, this.c.equipHover, this.c.servicioHover, this.c.rioElegido, this.c.nombresRios() || this.c.sistemaHidrico() ? 1 : 0];
    let igual = this.cuadrosRotulos++ > 60 && f.length === 16 + estado.length;
    for (let i = 0; i < 16 && igual; i++) if (f[i] !== m[i]) igual = false;
    for (let i = 0; i < estado.length && igual; i++) if (f[16 + i] !== estado[i]) igual = false;
    if (igual) return false;
    for (let i = 0; i < 16; i++) f[i] = m[i];
    estado.forEach((v, i) => f[16 + i] = v);
    return true;
  }

  /** Con "Nombres de ríos" o "Ríos y quebradas" encendida, cada río con nombre lleva su rótulo (los más largos primero; si chocan, se omite el menor). */
  private actualizarNombresRios(w: number, h: number, escala: number, ocupados: { x0: number; y0: number; x1: number; y1: number }[]): void {
    if (!this.c.nombresRios() && !this.c.sistemaHidrico()) { for (const el of this.rotulosRios.values()) el.style.display = 'none'; return; }
    if (!this.rotulosRios.size) {
      for (const rio of this.c.capaAgua.riosConNombre()) {
        const el = document.createElement('div');
        el.className = 'rot agua';
        el.style.display = 'none';
        const nombre = document.createElement('span');
        nombre.textContent = rio.nombre;
        el.append(document.createElement('i'), nombre);
        this.c.contenedorRotulos.nativeElement.appendChild(el);
        this.rotulosRios.set(rio.clave, el);
      }
    }
    const v = new THREE.Vector3();
    for (const [clave, el] of this.rotulosRios) {
      const rio = this.c.rios.get(clave)!;
      if (clave === this.c.rioElegido) { el.style.display = 'none'; continue; }   // el río elegido ya lleva su propio rótulo
      const [lon, lat] = rio.ancla;
      const px = this.c.aX(lon), pz = this.c.aZ(lat);
      if (this.c.aisladas.size && !this.c.capaAislamiento.visibleEnXZ(px, pz)) { el.style.display = 'none'; continue; }
      const id = this.c.idEn(lon, lat);
      const alza = id >= 0 ? this.c.alzado[id] * this.c.pesoBorde(lon, lat, id) : 0;
      v.set(px, this.c.alturaEn(lon, lat) + alza + 30, pz).project(this.c.camara);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      if (!(v.z < 1 && x > 0 && x < w && y > 0 && y < h)) { el.style.display = 'none'; continue; }
      let m = this.medidasRios.get(clave);
      if (!m) {
        el.style.display = '';
        if (!el.offsetWidth) { el.style.display = 'none'; continue; }
        this.medidasRios.set(clave, m = { w: el.offsetWidth, h: el.offsetHeight });
      }
      const ancho = m.w * escala, alto = m.h * escala;
      const caja = { x0: x - ancho / 2, y0: y - alto - 8, x1: x + ancho / 2, y1: y - 6 };
      if (ocupados.some(o => caja.x0 < o.x1 && caja.x1 > o.x0 && caja.y0 < o.y1 && caja.y1 > o.y0)) { el.style.display = 'none'; continue; }
      ocupados.push(caja);
      el.style.display = '';
      el.style.transform = `translate(${x - m.w / 2}px, ${y - m.h - 8}px) scale(${escala})`;
    }
  }

  /** Nombre del río elegido: solo ese; los cauces no llevan rótulo mientras nadie los toca. */
  private actualizarRotuloRio(w: number, h: number, escala: number): void {
    const el = this.c.rotuloRio;
    if (!el) return;
    const rio = this.c.rioElegido ? this.c.rios.get(this.c.rioElegido) : null;
    if (!rio) { el.style.display = 'none'; return; }
    const [lon, lat] = rio.ancla;
    const id = this.c.idEn(lon, lat);
    const alza = id >= 0 ? this.c.alzado[id] * this.c.pesoBorde(lon, lat, id) : 0;
    const v = new THREE.Vector3(this.c.aX(lon), this.c.alturaEn(lon, lat) + alza + 30, this.c.aZ(lat)).project(this.c.camara);
    const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
    const visible = v.z < 1 && x > 0 && x < w && y > 0 && y < h;
    el.style.display = visible ? '' : 'none';
    if (visible) el.style.transform = `translate(${x - el.offsetWidth / 2}px, ${y - el.offsetHeight - 8}px) scale(${escala})`;
  }
  private prioridad(id: number): number {
    return id === this.c.elegida ? 3 : id === this.c.hover ? 2 : this.c.piezas[id].zona.t === 'CM' ? 1 : 0;
  }
}
