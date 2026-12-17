// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { SALTO_ID } from './comun';
import type { CapaRelieve } from './relieve';
import type { CapaAgua } from './agua';
import type { CapaIndustrias } from './industrias';
import type { CapaEquipamientos } from './equipamientos';
import type { CapaCamara } from './camara';
import type { CapaConduccion } from './conduccion';
import type { CapaRedes } from './redes';
import type { CapaAislamiento } from './aislamiento';
import type { CapaFichas } from './fichas';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoInteraccion = Pick<Mapa3dComponent,
  'abrirPin' | 'agrupadorIconos' | 'analitica' | 'aisladas' | 'alturaXZ' | 'balizas' | 'cajasRotulos' | 'cajasVecinos' | 'camara' | 
  'cancelarSalida' | 'capaAgua' | 'capaAislamiento' | 'capaCamara' | 'capaConduccion' | 'capaEquipamientos' | 
  'capaFichas' | 'capaIndustrias' | 'capaRedes' | 'capaRelieve' | 'conduccion' | 'conduciendo' | 'construido' | 
  'controles' | 'ctxIds' | 'ctxVecinos' | 'deseleccionar' | 'elegida' | 'elegir' | 'eligiendoSalida' | 'equipHover' | 
  'fabricaHover' | 'giroPendiente' | 'hover' | 'inclinacionPendiente' | 'irAPin' | 'lienzo' | 'lienzoIds' | 
  'moverPendiente' | 'piezas' | 'proxy' | 'pulsado' | 'raycaster' | 'redElegida' | 'redHover' | 'renderer' | 
  'rioElegido' | 'rioHover' | 'servicioHover' | 'tipRio' | 'ultimaActividad' | 'vecinoHover' | 'vecinos' | 'vuelo' | 
  'zona'>;

/**
 * T19 · Interacción con el puntero: qué hay bajo el cursor (vereda, vecino, rótulo, pin, baliza), el hover y los clics.
 */
export class CapaInteraccion {
  constructor(private readonly c: EntornoInteraccion) {}

  private tFabricaHover = 0;
  private tEquipHover = 0;
  private tRedHover = 0;

  private idBajoCursor(ev: PointerEvent): number {
    if (!this.c.proxy) return -1;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    this.c.raycaster.setFromCamera(ndc, this.c.camara);
    const hit = this.c.raycaster.intersectObject(this.c.proxy)[0];
    if (!hit?.uv) return -1;
    const x = Math.floor(hit.uv.x * this.c.lienzoIds.width), y = Math.floor((1 - hit.uv.y) * this.c.lienzoIds.height);
    const d = this.c.ctxIds.getImageData(x, y, 1, 1).data;
    if (d[1] || d[2] || d[0] % SALTO_ID) return this.c.hover;   // píxel de borde: conserva el anterior
    const id = d[0] / SALTO_ID - 1;
    return id < this.c.piezas.length ? id : -1;
  }

  /** Municipio vecino bajo el cursor: su cápsula o su terreno (fuera de Girardota). -1 si no hay. */
  private vecinoBajoCursor(ev: PointerEvent): number {
    const r = this.c.renderer.domElement.getBoundingClientRect();
    const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
    const caja = this.c.cajasVecinos.find(b => cx >= b.x0 && cx <= b.x1 && cy >= b.y0 && cy <= b.y1);
    if (caja) return caja.id;
    if (!this.c.proxy || !this.c.ctxVecinos) return -1;
    const ndc = new THREE.Vector2((cx / r.width) * 2 - 1, -(cy / r.height) * 2 + 1);
    this.c.raycaster.setFromCamera(ndc, this.c.camara);
    const hit = this.c.raycaster.intersectObject(this.c.proxy)[0];
    if (!hit?.uv) return -1;
    const c = this.c.ctxVecinos.canvas;
    const d = this.c.ctxVecinos.getImageData(Math.floor(hit.uv.x * c.width), Math.floor((1 - hit.uv.y) * c.height), 1, 1).data;
    if (d[1] || d[2] || d[0] % 30) return d[0] ? this.c.vecinoHover : -1;   // píxel de borde: conserva el anterior
    const id = d[0] / 30 - 1;
    return id >= 0 && id < this.c.vecinos.length ? id : -1;
  }

  private marcarVecinoHover(id: number): void {
    if (id === this.c.vecinoHover) return;
    this.c.vecinoHover = id;
    this.c.capaRelieve.pintarResalte();
  }

  /** Zona cuya cápsula de nombre está bajo el cursor (o -1). Los rótulos son HTML sin eventos, así que se buscan en pantalla. */
  private rotuloBajoCursor(ev: PointerEvent): number {
    const r = this.c.renderer.domElement.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const c = this.c.cajasRotulos.find(b => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    return c ? c.id : -1;
  }

  /** Los pines flotan sobre la escena y no se pueden "tocar" con el rayo: se buscan en pantalla y tienen prioridad sobre lo que haya detrás. */
  private pinBajoCursor(ev: PointerEvent) {
    const r = this.c.renderer.domElement.getBoundingClientRect();
    return this.c.agrupadorIconos?.bajoCursor(this.c.camara, ev.clientX - r.left, ev.clientY - r.top, r.width, r.height) ?? null;
  }

  /** Llega fuera de Angular con cada evento del ratón; solo acumula. El hover se resuelve en el bucle, una vez por cuadro. */
  alMover(ev: PointerEvent): void {
    this.c.ultimaActividad = performance.now();
    if (this.c.conduciendo()) {                  // al conducir, arrastrar (cualquier botón) mira alrededor del carro
      if (ev.buttons) this.c.conduccion?.mirar(ev.movementX, ev.movementY);
      return;
    }
    if (ev.buttons & 4) {                      // rueda presionada: gira e inclina el mapa (los giros se suman, no se descartan)
      this.c.vuelo = null;
      // sentido invertido a pedido del usuario (2026-12-01): el mapa sigue al ratón en vez de oponerse
      this.c.giroPendiente += ev.movementX * 0.006;
      this.c.inclinacionPendiente -= ev.movementY * 0.006;
      return;
    }
    if (ev.buttons) return;
    this.c.moverPendiente = ev;
  }

  /** Atiende el último movimiento del cursor dentro de Angular, para que la vista refleje el hover. */
  atenderMover(): void {
    const ev = this.c.moverPendiente;
    if (!ev) return;
    this.c.moverPendiente = null;
    this.c.zona.run(() => { this.resolverHover(ev); this.c.capaAgua.actualizarTipRio(ev); });
  }

  private resolverHover(ev: PointerEvent): void {
    if (this.balizaBajoCursor(ev)) { this.c.lienzo.nativeElement.style.cursor = 'pointer'; return; }
    const pin = this.pinBajoCursor(ev);
    if (pin) {                                           // un pin tapa todo lo que tenga detrás (ríos, veredas, edificios)
      const ref = pin.icono?.ref;
      const fab = ref?.tipo === 'fabrica' ? ref.i : -1, eq = ref?.tipo === 'equip' ? ref.i : -1;
      if (fab !== this.c.fabricaHover) this.c.capaIndustrias.marcarFabricaHover(fab);
      if (eq !== this.c.equipHover) this.c.capaEquipamientos.marcarEquipHover(eq);
      const sv = ref?.tipo === 'servicio' ? ref.i : -1;
      if (sv !== this.c.servicioHover) this.c.capaRedes.marcarServicioHover(sv);
      if (this.c.hover !== -1) { this.c.hover = -1; this.c.capaRelieve.pintarResalte(); }
      this.marcarVecinoHover(-1);
      if (this.c.rioHover) { this.c.rioHover = null; this.c.capaAgua.pintarHalos(); }
      this.c.lienzo.nativeElement.style.cursor = 'pointer';
      return;
    }
    if (this.c.servicioHover >= 0) this.c.capaRedes.marcarServicioHover(-1);
    const rot = this.rotuloBajoCursor(ev);
    if (rot >= 0) {                                      // la cápsula de una zona tapa ríos y edificios que tenga detrás
      this.marcarVecinoHover(-1);
      if (this.c.fabricaHover >= 0) this.c.capaIndustrias.marcarFabricaHover(-1);
      if (this.c.equipHover >= 0) this.c.capaEquipamientos.marcarEquipHover(-1);
      if (this.c.rioHover) { this.c.rioHover = null; this.c.capaAgua.pintarHalos(); }
      if (rot !== this.c.hover) { this.c.hover = rot; this.c.capaRelieve.pintarResalte(); }
      this.c.lienzo.nativeElement.style.cursor = 'pointer';
      return;
    }
    // las fábricas van primero: son pequeñas y están sobre las veredas y los cauces
    const ahora = performance.now();
    if (ahora - this.tFabricaHover > 40) {
      this.tFabricaHover = ahora;
      const fab = this.c.capaIndustrias.fabricaBajoCursor(ev);
      if (fab !== this.c.fabricaHover) this.c.capaIndustrias.marcarFabricaHover(fab);
    }
    if (this.c.fabricaHover >= 0) {
      if (this.c.hover !== -1) { this.c.hover = -1; this.c.capaRelieve.pintarResalte(); }
      this.marcarVecinoHover(-1);
      if (this.c.rioHover) { this.c.rioHover = null; this.c.capaAgua.pintarHalos(); }
      this.c.lienzo.nativeElement.style.cursor = 'pointer';
      return;
    }
    if (ahora - this.tEquipHover > 40) {
      this.tEquipHover = ahora;
      const eq = this.c.capaEquipamientos.equipBajoCursor(ev);
      if (eq !== this.c.equipHover) this.c.capaEquipamientos.marcarEquipHover(eq);
    }
    if (this.c.equipHover >= 0) {
      if (this.c.hover !== -1) { this.c.hover = -1; this.c.capaRelieve.pintarResalte(); }
      this.marcarVecinoHover(-1);
      if (this.c.rioHover) { this.c.rioHover = null; this.c.capaAgua.pintarHalos(); }
      this.c.lienzo.nativeElement.style.cursor = 'pointer';
      return;
    }
    // tuberías y líneas eléctricas, antes que los cauces y las veredas
    if (ahora - this.tRedHover > 40) {
      this.tRedHover = ahora;
      const red = this.c.capaRedes.redBajoCursor(ev);
      if (red !== this.c.redHover) { this.c.redHover = red; this.c.capaRedes.pintarHalosRed(); }
    }
    if (this.c.redHover) {
      if (this.c.hover !== -1) { this.c.hover = -1; this.c.capaRelieve.pintarResalte(); }
      this.marcarVecinoHover(-1);
      if (this.c.rioHover) { this.c.rioHover = null; this.c.capaAgua.pintarHalos(); }
      this.c.lienzo.nativeElement.style.cursor = 'pointer';
      return;
    }
    // los cauces tienen prioridad sobre la vereda que los rodea
    const rio = this.c.capaAgua.rioBajoCursor(ev);
    if (rio !== this.c.rioHover) { this.c.rioHover = rio; this.c.capaAgua.pintarHalos(); }
    if (rio) {
      if (this.c.hover !== -1) { this.c.hover = -1; this.c.capaRelieve.pintarResalte(); }
      this.marcarVecinoHover(-1);
      this.c.lienzo.nativeElement.style.cursor = 'pointer';
      return;
    }
    let id = this.idBajoCursor(ev);
    if (this.c.aisladas.size && !this.c.aisladas.has(id)) id = -1;
    if (id !== this.c.hover) { this.c.hover = id; this.c.capaRelieve.pintarResalte(); }
    // fuera de Girardota: el municipio vecino se resalta igual que una vereda (solo con el cursor; no tiene ficha)
    this.marcarVecinoHover(id < 0 && !this.c.aisladas.size ? this.vecinoBajoCursor(ev) : -1);
    this.c.lienzo.nativeElement.style.cursor = id >= 0 ? 'pointer' : 'grab';
  }

  alSalir(): void {
    this.c.moverPendiente = null;                          // un movimiento atrasado no debe volver a encender el hover
    this.c.capaRedes.marcarServicioHover(-1);
    this.c.capaIndustrias.marcarFabricaHover(-1);
    this.c.capaEquipamientos.marcarEquipHover(-1);
    this.c.hover = -1;
    this.c.vecinoHover = -1;
    this.c.rioHover = null;
    this.c.tipRio.set(null);
    if (this.c.redHover) { this.c.redHover = null; this.c.capaRedes.pintarHalosRed(); }
    this.c.capaAgua.pintarHalos();
    this.c.capaRelieve.pintarResalte();
  }

  /** Evita el autodesplazamiento de la página al pulsar la rueda del ratón. */
  alRatonAbajo(ev: MouseEvent): void {
    if (ev.button === 1) ev.preventDefault();
  }

  alPulsar(ev: PointerEvent): void {
    this.c.pulsado = { x: ev.clientX, y: ev.clientY };
    this.c.vuelo = null;                                   // si el usuario toma el mapa, se cancela el vuelo
    this.c.lienzo.nativeElement.style.cursor = 'grabbing';
  }

  alSoltar(ev: PointerEvent): void {
    const p = this.c.pulsado;
    this.c.pulsado = null;
    this.c.lienzo.nativeElement.style.cursor = 'grab';
    if (!p || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 5) return;
    if (!this.c.construido) return;                        // a medio construir solo se mueve la cámara: faltan capas que elegir
    if (this.c.eligiendoSalida()) {                        // eligiendo dónde conducir: el clic solo marca la salida
      const s = this.c.capaConduccion.sueloBajoCursor(ev);
      if (s) { this.c.cancelarSalida(); this.c.capaConduccion.empezarAConducir(s); }
      return;
    }
    // el segundo clic de un doble clic en una zona va primero: tras el primero la cámara vuela y lo que quede bajo el
    // cursor (un río, un pin) ya no es la zona
    const doble = this.zonaDobleClic(ev);
    if (doble >= 0) {
      this.c.analitica.evento('mapa3d_aislar', { nombre: this.c.piezas[doble]?.zona.n ?? String(doble), aisla: !this.c.aisladas.has(doble) });
      this.c.capaAislamiento.alternarAislada(doble);
      return;
    }
    const bal = this.balizaBajoCursor(ev);
    if (bal) { this.c.capaFichas.abrirBaliza(bal); return; }           // clic en la señal roja de un espacio con agenda
    const pin = this.pinBajoCursor(ev);
    if (pin?.grupo) {                                    // clic en un grupo: la cámara se acerca para separarlo
      const objetivo = new THREE.Vector3(pin.x, this.c.alturaXZ(pin.x, pin.z) + 10, pin.z);
      const dir = this.c.camara.position.clone().sub(this.c.controles.target).normalize();
      const dist = Math.max(450, this.c.camara.position.distanceTo(objetivo) * 0.45);
      this.c.capaCamara.volarA(objetivo.clone().add(dir.multiplyScalar(dist)), objetivo);
      return;
    }
    if (pin?.icono?.ref) {                               // clic en un pin: se abre su panel y la cámara se acerca
      const ref = pin.icono.ref;
      this.c.abrirPin(ref);
      const q = this.c.capaRedes.posRef(ref);
      const objetivo = new THREE.Vector3(q.x, this.c.alturaXZ(q.x, q.z) + 10, q.z);
      this.c.capaCamara.volarA(objetivo.clone().add(this.c.camara.position.clone().sub(this.c.controles.target).normalize().multiplyScalar(ref.tipo === 'fabrica' ? 1200 : ref.tipo === 'servicio' ? 350 : 450)), objetivo);
      return;
    }
    const rot = this.rotuloBajoCursor(ev);
    if (rot >= 0) {                                      // clic en la cápsula de una zona: manda sobre lo que haya detrás
      this.c.capaIndustrias.seleccionarFabrica(-1);
      this.anotarClic(ev, rot);                          // por si llega el segundo clic de un doble clic
      // con zonas aisladas, un clic en la cápsula de una zona desvanecida espera al segundo clic
      if (this.c.aisladas.size && !this.c.aisladas.has(rot)) return;
      if (rot === this.c.elegida) { this.c.deseleccionar(); this.c.capaAgua.seleccionarRio(null); } else this.c.elegir(rot);
      return;
    }
    // clic en el edificio (no en su pin): abre el mismo panel y acerca la cámara
    const fab = this.c.capaIndustrias.fabricaBajoCursor(ev);
    if (fab >= 0) { this.c.irAPin({ tipo: 'fabrica', i: fab }); return; }
    const eq = this.c.capaEquipamientos.equipBajoCursor(ev);
    if (eq >= 0) { this.c.irAPin({ tipo: 'equip', i: eq }); return; }
    const red = this.c.capaRedes.redBajoCursor(ev);
    if (red) {                                           // clic en una tubería o línea eléctrica: la elige; otro clic en la misma, la suelta
      this.c.capaRedes.seleccionarRed(red === this.c.redElegida ? null : red);
      return;
    }
    const rio = this.c.capaAgua.rioBajoCursor(ev);
    if (rio) {                                           // clic en un cauce: lo elige; otro clic en el mismo, lo suelta
      this.c.capaAgua.seleccionarRio(rio === this.c.rioElegido ? null : rio);
      return;
    }
    this.c.capaIndustrias.seleccionarFabrica(-1);
    this.c.capaRedes.soltarRed();
    const id = this.idBajoCursor(ev);
    this.anotarClic(ev, id);
    if (this.c.aisladas.size && !this.c.aisladas.has(id)) return;   // con zonas aisladas, lo desvanecido solo responde al doble clic
    // un clic en la zona ya elegida, o fuera de toda zona, la deselecciona y la baja
    if (id < 0 || id === this.c.elegida) {
      this.c.deseleccionar();
      this.c.capaAgua.seleccionarRio(null);
    } else {
      this.c.elegir(id);
    }
  }
  private ultimoClic = { id: -1, t: 0, x: 0, y: 0 };

  /**
   * Si este clic completa un doble clic sobre una zona, devuelve la zona del primero (su cápsula pudo moverse entre
   * ambos, porque el primer clic elige la zona y la cámara vuela hacia ella); si no, devuelve -1.
   */
  private zonaDobleClic(ev: PointerEvent): number {
    const u = this.ultimoClic;
    this.ultimoClic = { id: -1, t: 0, x: 0, y: 0 };
    return u.id >= 0 && performance.now() - u.t < 500 && Math.hypot(ev.clientX - u.x, ev.clientY - u.y) < 14 ? u.id : -1;
  }

  /** Anota un clic sobre una zona (su cápsula o su terreno) para reconocer el doble clic. */
  private anotarClic(ev: PointerEvent, id: number): void {
    this.ultimoClic = { id, t: performance.now(), x: ev.clientX, y: ev.clientY };
  }

  private balizaBajoCursor(ev: PointerEvent): string | null {
    if (!this.c.balizas?.cantidad) return null;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    return this.c.balizas.bajoCursor(this.c.camara, ev.clientX - r.left, ev.clientY - r.top, r.width, r.height);
  }
}
