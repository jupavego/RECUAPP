// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { Conduccion } from '../utils/conduccion';
import { salidaDe } from '../utils/choque';
import { Avioneta } from '../utils/avioneta';
import { TESELA } from './comun';
import type { Tablero } from './vias';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoConduccion = Pick<Mapa3dComponent,
  'alTeclaSalida' | 'alternarFoto' | 'alto' | 'alturaEn' | 'alturaXZ' | 'alzado' | 'ancho' | 'avioneta' | 'cajasEquip' | 
  'cajasViv' | 'camara' | 'capaVias' | 'carro' | 'cayo' | 'cerrarPin' | 'conduccion' | 'conduciendo' | 'controles' | 
  'eligiendoSalida' | 'enCapa' | 'fabricas' | 'holguraConduccion' | 'hudAltura' | 'hudVelocidad' | 'hudZona' | 'idEn' | 
  'lat0' | 'lon0' | 'mLat' | 'mLon' | 'modoFoto' | 'piezas' | 'proxy' | 'rasante' | 'raycaster' | 'renderer' | 
  'soltarPagina' | 'tipoDe' | 'vehiculo' | 'vuelo' | 'zona'>;

/**
 * T19 · Conducir y volar: elegir la salida, el carro por las vías y la avioneta, el tablero, las teclas y la cámara que los sigue.
 */
export class CapaConduccion {
  constructor(private readonly c: EntornoConduccion) {}

  /** si el modo foto lo encendió la conducción (para apagarlo al salir) */
  private fotoPorConducir = false;
  private antesDeConducir?: { pos: THREE.Vector3; objetivo: THREE.Vector3; fov: number };
  private hudAcumulado = 0;

  /**
   * El botón del carro no arranca de una vez: primero se elige dónde empezar con un clic en el mapa (se puede seguir
   * moviendo la cámara para buscar el sitio). Enter arranca en el centro de la pantalla y Esc cancela.
   */
  alternarConduccion(tipo: 'carro' | 'avion' = 'carro'): void {
    if (this.c.conduciendo()) { this.salirDeConducir(); return; }
    if (this.c.eligiendoSalida()) {
      if (this.c.vehiculo() === tipo) { this.cancelarSalida(); return; }
      this.c.vehiculo.set(tipo);                 // cambió de vehículo mientras elegía: sigue eligiendo el punto
      return;
    }
    this.c.vehiculo.set(tipo);
    this.c.vuelo = null;
    this.c.cerrarPin();
    this.c.eligiendoSalida.set(true);
    window.addEventListener('keydown', this.c.alTeclaSalida);
    this.fijarPagina();
  }

  private fijarPagina(): void {
    this.c.soltarPagina?.();
    const y = window.scrollY;
    const teclaPagina = (e: KeyboardEvent): void => {
      if (!/^(Arrow(Up|Down|Left|Right)|Space|Page(Up|Down)|Home|End)$/.test(e.code)) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
    };
    const alDesplazar = (): void => { if (window.scrollY !== y) window.scrollTo({ top: y, behavior: 'instant' }); };
    window.addEventListener('keydown', teclaPagina, { capture: true });
    window.addEventListener('scroll', alDesplazar, { passive: true });
    this.c.soltarPagina = () => {
      window.removeEventListener('keydown', teclaPagina, { capture: true });
      window.removeEventListener('scroll', alDesplazar);
      this.c.soltarPagina = undefined;
    };
  }

  empezarEnCentro(): void { this.empezarAConducir(); }

  cancelarSalida(): void {
    window.removeEventListener('keydown', this.c.alTeclaSalida);
    this.c.eligiendoSalida.set(false);
    if (!this.c.conduciendo()) this.c.soltarPagina?.();
  }

  /** Punto del suelo bajo el cursor (x, z del modelo), o null si el clic cae fuera del terreno. */
  sueloBajoCursor(ev: PointerEvent): { x: number; z: number } | null {
    if (!this.c.proxy) return null;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    this.c.raycaster.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this.c.camara);
    const hit = this.c.raycaster.intersectObject(this.c.proxy)[0];
    return hit ? { x: hit.point.x, z: hit.point.z } : null;
  }

  /**
   * Arranca la conducción en (x, z) o, sin punto, en el punto de mira. Si hay una vía cerca (120 m del clic, 80 m del
   * punto de mira) el carro aparece sobre ella, mirando en el sentido más parecido al de la cámara.
   */
  empezarAConducir(punto?: { x: number; z: number }): void {
    const suelo = (x: number, z: number): number => {
      if (Math.abs(x) > this.c.ancho / 2 || Math.abs(z) > this.c.alto / 2) return -Infinity;
      const h = this.c.alturaEn(this.c.lon0 + x / this.c.mLon, this.c.lat0 - z / this.c.mLat);
      // con rasante, el carro va sobre la superficie real de la calzada o la acera (con su peralte y su bordillo)
      if (this.c.rasante) {
        const t = this.tablero(x, z);
        if (t) return t.d <= t.media ? t.y : t.y + t.kerb;
        return this.c.rasante.altura(x, z) ?? h;
      }
      // sin ella, la calzada es una cinta plana a 3 m sobre el terreno de su eje (en laderas, su borde queda aún más alto que el
      // suelo de al lado): sobre ella el carro va a esa altura, y fuera sube o baja por una rampa de 4 m
      const [d, qx, qz] = this.c.holguraConduccion?.(x, z) ?? [Infinity, x, z, 0, 1];
      if (d >= 4) return h;
      const calzada = this.c.alturaXZ(qx, qz) + 3;
      return Math.max(h, h + (calzada - h) * Math.min(1, 1 - d / 4));
    };
    const obstaculo = (p: THREE.Vector3, r: number): boolean => this.empujarCarro(p, r);
    if (this.c.vehiculo() === 'avion') this.c.conduccion = this.c.avioneta ??= new Avioneta(suelo, obstaculo);
    else this.c.conduccion = this.c.carro ??= new Conduccion(suelo, obstaculo);
    this.c.vuelo = null;
    this.c.cerrarPin();
    const t = this.c.controles.target, p = this.c.camara.position;
    this.antesDeConducir = { pos: p.clone(), objetivo: t.clone(), fov: this.c.camara.fov };
    if (!this.c.conduccion.objeto.parent) this.c.enCapa('vehículo/conducido', this.c.conduccion.objeto);
    this.c.conduccion.teclas.clear();
    const o = punto ?? { x: t.x, z: t.z };
    const [dVia, vx, vz, tx, tz] = this.c.holguraConduccion?.(o.x, o.z) ?? [Infinity, o.x, o.z, 0, 1];
    const sobre = dVia < (punto ? 120 : 80);
    // mira la vía en el sentido más parecido al de la cámara
    const mx = t.x - p.x, mz = t.z - p.z, sentido = mx * tx + mz * tz < 0 ? -1 : 1;
    this.c.conduccion.aparecer(sobre ? vx : o.x, sobre ? vz : o.z, sobre ? Math.atan2(tx * sentido, tz * sentido) : Math.atan2(mx, mz));
    this.c.controles.enabled = false;
    this.c.camara.fov = 62;
    this.c.camara.updateProjectionMatrix();
    this.c.cayo.set(false);
    // al conducir la vista queda limpia (modo foto), pero conserva los nombres de las zonas para orientarse
    this.fotoPorConducir = !this.c.modoFoto();
    if (this.fotoPorConducir) this.c.alternarFoto();
    this.c.conduciendo.set(true);
    window.addEventListener('keydown', this.alTecla);
    window.addEventListener('keyup', this.alTecla);
    window.addEventListener('blur', this.alPerderFoco);
    this.fijarPagina();
  }

  salirDeConducir(): void {
    window.removeEventListener('keydown', this.alTecla);
    window.removeEventListener('keyup', this.alTecla);
    window.removeEventListener('blur', this.alPerderFoco);
    this.c.soltarPagina?.();
    if (!this.c.conduciendo()) return;
    this.c.conduccion?.ocultar();
    this.c.conduccion?.teclas.clear();
    const a = this.antesDeConducir;
    if (a) {
      this.c.camara.position.copy(a.pos);
      this.c.controles.target.copy(a.objetivo);
      this.c.camara.fov = a.fov;
      this.c.camara.updateProjectionMatrix();
    }
    this.c.controles.enabled = true;
    this.c.controles.update();
    if (this.fotoPorConducir && this.c.modoFoto()) this.c.alternarFoto();
    this.fotoPorConducir = false;
    this.c.conduciendo.set(false);
    this.c.cayo.set(false);
  }

  reaparecerCarro(): void {
    this.c.conduccion?.reaparecer();
    this.c.cayo.set(false);
  }

  pulsarTecla(codigo: string, abajo: boolean): void {
    if (abajo) this.c.conduccion?.teclas.add(codigo); else this.c.conduccion?.teclas.delete(codigo);
  }

  private readonly alTecla = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
    if (e.type === 'keydown') {
      if (e.code === 'Escape') { this.c.zona.run(() => this.salirDeConducir()); return; }
      if (e.code === 'KeyR') { this.c.zona.run(() => this.reaparecerCarro()); return; }
      if (e.code === 'KeyC' || e.code === 'Digit5' || e.code === 'Numpad5') { e.preventDefault(); this.c.conduccion?.recentrar(); return; }
    }
    if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right))$/.test(e.code)) {
      e.preventDefault();
      this.pulsarTecla(e.code, e.type === 'keydown');
    }
  };

  private readonly alPerderFoco = (): void => this.c.conduccion?.teclas.clear();

  conducirFotograma(dt: number): void {
    const c = this.c.conduccion!;
    c.actualizar(dt);
    c.seguir(this.c.camara, dt);
    this.acercarCamaraAlCarro(this.c.camara.position, c.posicion);
    this.c.camara.lookAt(c.posicion.x, c.posicion.y + 2, c.posicion.z);
    this.c.controles.target.copy(c.posicion);
    this.hudAcumulado += dt;
    if (this.hudAcumulado > 0.1) {
      this.hudAcumulado = 0;
      const el = this.c.hudVelocidad?.nativeElement;
      if (el) el.textContent = String(Math.round(c.kmh));
      const ea = this.c.hudAltura?.nativeElement;
      if (ea && c instanceof Avioneta) ea.textContent = String(Math.round(c.agl));
      const dz = this.c.hudZona?.nativeElement;
      if (dz) {
        const p = c.posicion, id = this.c.idEn(this.c.lon0 + p.x / this.c.mLon, this.c.lat0 - p.z / this.c.mLat);
        dz.textContent = id >= 0 ? `${this.c.tipoDe(this.c.piezas[id].zona)} · ${this.c.piezas[id].zona.n}` : 'Fuera de las zonas del municipio';
      }
    }
    if (c.cayo !== this.c.cayo()) this.c.zona.run(() => this.c.cayo.set(c.cayo));
  }

  /** La cámara de persecución no atraviesa edificios: si uno se interpone entre ella y el carro, se acerca hasta justo antes. */
  private acercarCamaraAlCarro(cam: THREE.Vector3, carro: THREE.Vector3): void {
    const PASOS = 16, m = 0.5;
    const dentro = (x: number, y: number, z: number): boolean => {
      const cx = Math.floor((x + this.c.ancho / 2) / TESELA), cz = Math.floor((z + this.c.alto / 2) / TESELA);
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          for (const c of this.c.cajasViv.get(cx + a + (cz + b) * 1000) ?? []) {
            if (y >= c.top + (this.c.alzado[c.id] ?? 0) || x < c.x0 - m || x > c.x1 + m || z < c.z0 - m || z > c.z1 + m) continue;
            // dentro del contorno real (no de su caja envolvente)
            const q = c.poli;
            let en = false;
            for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
              if ((q[j + 1] > z) !== (q[i + 1] > z) && x < (q[i] - q[j]) * (z - q[j + 1]) / (q[i + 1] - q[j + 1]) + q[j]) en = !en;
            }
            if (en) return true;
          }
        }
      }
      return this.c.cajasEquip.some(e => y < e.top + (this.c.alzado[e.id] ?? 0) && Math.hypot(x - e.x, z - e.z) < e.r + m && salidaDe(e, x, z).d < m);
    };
    const dx = cam.x - carro.x, dy = cam.y - (carro.y + 2), dz = cam.z - carro.z;
    for (let i = 1; i <= PASOS; i++) {
      const t = i / PASOS;
      if (!dentro(carro.x + dx * t, carro.y + 2 + dy * t, carro.z + dz * t)) continue;
      const u = Math.max(0.3, (i - 1) / PASOS);
      cam.set(carro.x + dx * u, carro.y + 2 + dy * u + 1.5 * (1 - u), carro.z + dz * u);
      return;
    }
  }

  /**
   * El tablero del puente en (x, z), salvo que el vehículo venga por debajo de él. Se decide por la altura del vehículo y no por la vía
   * más cercana: junto a un cruce o en una curva la más cercana puede ser otra.
   */
  private tablero(x: number, z: number): Tablero | null {
    const en = (a: number, b: number): Tablero | null => { const t = this.c.capaVias.tableroEn(a, b, 0, 0, 6); return t && t.d <= t.media + 1.5 ? t : null; };
    const t = en(x, z), p = this.c.conduccion?.posicion;
    if (!t || !p || Math.hypot(p.x - x, p.z - z) > 15) return t;       // aparece ahí: sobre el puente
    const suyo = en(p.x, p.z);
    return (suyo ? p.y < suyo.y - 0.7 : p.y < t.y - 1.5) ? null : t;
  }

  /** Saca al carro de conducción (círculo de radio `r`) de los edificios, equipamientos y fábricas que pisa; true si chocó. */
  private empujarCarro(p: THREE.Vector3, r: number): boolean {
    let choco = false;
    // la baranda del puente no se atraviesa: el carro (1,7 m de medio ancho, con holgura) se desliza a lo largo de ella
    const t = this.c.vehiculo() === 'carro' ? this.tablero(p.x, p.z) : null;
    if (t && p.y < t.y + 1.5 && t.d > t.baranda - 1.7) {
      const k = (t.baranda - 1.7) / t.d;
      p.x = t.qx + (p.x - t.qx) * k;
      p.z = t.qz + (p.z - t.qz) * k;
    }
    // sobre el tablero no hay edificios: el círculo que envuelve a un vecino alcanza a pisarlo y dejaría el carro trabado
    if (t && t.d <= t.media && p.y > t.y - 1) return false;
    // los predios del catastro a veces se montan sobre la calzada: mientras va por la calzada solo cuenta lo que lo roza
    // (hasta su borde: pedir 1,5 m más adentro dejaba por fuera las calles angostas del casco, donde rebotaba yendo por el eje)
    const enCalzada = (this.c.holguraConduccion?.(p.x, p.z)[0] ?? 1) < 0;
    const cx = Math.floor((p.x + this.c.ancho / 2) / TESELA), cz = Math.floor((p.z + this.c.alto / 2) / TESELA);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const c of this.c.cajasViv.get(cx + a + (cz + b) * 1000) ?? []) {
          if (p.y >= c.top + (this.c.alzado[c.id] ?? 0) - 0.5 || p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) continue;
          // contra el contorno real del edificio (la caja que lo envuelve sobra en las esquinas de los predios en diagonal)
          const q = c.poli;
          let minD = Infinity, qx = 0, qz = 0, dentro = false;
          for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
            const ax = q[j], az = q[j + 1], bx = q[i], bz = q[i + 1];
            if ((az > p.z) !== (bz > p.z) && p.x < (bx - ax) * (p.z - az) / (bz - az) + ax) dentro = !dentro;
            const sx = bx - ax, sz = bz - az, ll = sx * sx + sz * sz;
            const t = ll > 0 ? Math.min(1, Math.max(0, ((p.x - ax) * sx + (p.z - az) * sz) / ll)) : 0;
            const px = ax + sx * t, pz = az + sz * t, d = Math.hypot(p.x - px, p.z - pz);
            if (d < minD) { minD = d; qx = px; qz = pz; }
          }
          const rad = enCalzada ? r * 0.4 : r;
          if (enCalzada ? dentro || minD >= rad : !dentro && minD >= rad) continue;
          const ux = dentro ? qx - p.x : p.x - qx, uz = dentro ? qz - p.z : p.z - qz, ul = Math.hypot(ux, uz);
          if (ul < 1e-6) { p.x = qx + rad; } else { p.x = qx + ux / ul * rad; p.z = qz + uz / ul * rad; }
          choco = true;
        }
      }
    }
    // equipamientos y fábricas: contra su planta real. El círculo que envuelve al que no la tiene pisa a veces la calle de al lado,
    // donde no hay edificio (el de la catedral cerraba la suya): desde la calzada no cuenta. Al avión le estorban como siempre
    const carro = this.c.vehiculo() === 'carro';
    const otros = [...this.c.cajasEquip.map(e => ({ ...e, r: carro ? e.nucleo ?? e.r : e.r, planta: carro ? e.planta : undefined, top: e.top + (this.c.alzado[e.id] ?? 0) })), ...this.c.fabricas.map(f => ({ x: f.x, z: f.z, r: f.r, top: Infinity, planta: undefined, sobreVia: false }))];
    for (const e of otros) {
      if (p.y >= e.top - 0.5 || Math.hypot(p.x - e.x, p.z - e.z) >= Math.max(e.r, e.planta ? Math.hypot(e.planta.ancho, e.planta.fondo) / 2 : 0) + r) continue;
      if (carro && (e.sobreVia || (enCalzada && !e.planta))) continue;
      const s = salidaDe(e, p.x, p.z), rad = carro && enCalzada ? r * 0.4 : r;
      if (s.d >= rad) continue;
      p.x += s.ux * (rad - s.d);
      p.z += s.uz * (rad - s.d);
      choco = true;
    }
    return choco;
  }
}
