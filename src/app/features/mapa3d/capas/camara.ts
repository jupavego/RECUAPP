// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';

import { LIMITE_POLAR, SOL_DIRECCION, TESELA } from './comun';
import type { CapaRelieve } from './relieve';
import type { CapaAgua } from './agua';
import type { CapaIndustrias } from './industrias';
import type { CapaAislamiento } from './aislamiento';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

const TAMANO = new THREE.Vector2();   // T46: para leer el tamaño del lienzo sin tocar el diseño de la página

/** Distancia mínima (metros del modelo) entre la cámara y el relieve que tiene debajo. */
const MARGEN_CAMARA_RELIEVE = 320;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoCamara = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'aisladas' | 'alto' | 'alturaEn' | 'alzado' | 'ambiente' | 'ancho' | 'barriosVisibles' | 'cajasEquip' | 
  'cajasViv' | 'camara' | 'capaAgua' | 'capaAislamiento' | 'capaIndustrias' | 'capaRelieve' | 'capaTilt' | 
  'capasActivas' | 'cerrarPin' | 'cielo' | 'conduciendo' | 'controles' | 'elegida' | 'escena' | 'fabricaSeleccion' | 
  'flechaRapida' | 'flechas' | 'flujoVisible' | 'giroPendiente' | 'inclinacionPendiente' | 'lat0' | 'lon0' | 'mLat' | 
  'mLon' | 'nombresRios' | 'piezas' | 'pinFicha' | 'redSeleccion' | 'renderer' | 'rioSeleccion' | 'seleccion' | 
  'sistemaHidrico' | 'subterraneo' | 'terreno' | 'tiltK' | 'tiltShift' | 'vuelo' | 'zoomPendiente'>;

/**
 * T19 · Cámara y controles: posición inicial, flechas, giro y zoom, límites (sobre el relieve, sin atravesar edificios, dentro del mapa), plano cercano, atmósfera, tilt-shift, vuelos y el factor de detalle por distancia.
 */
export class CapaCamara {
  constructor(private readonly c: EntornoCamara) {}

  private tiltPx = 0;
  private readonly velFlechas = new THREE.Vector2();
  /** niebla que se acerca al bajar la cámara (perspectiva atmosférica); en false queda el rango fijo de siempre */
  atmosfera = true;
  private readonly dirCamara = new THREE.Vector3();
  private limitesMaqueta?: THREE.Box3;
  private readonly dirHorizonte = new THREE.Vector3();
  private vistaInicial = { pos: new THREE.Vector3(), objetivo: new THREE.Vector3() };

  /**
   * Cuánto más grande (> 1) o más chico se ve un objeto en pantalla que con el lienzo de referencia de T14 (900 px de alto
   * y 38° de campo vertical): las distancias de detalle se multiplican por esto, para cambiar de nivel al mismo tamaño en
   * píxeles en cualquier ventana.
   */
  factorDetalle(): number {
    // T46: el alto que guarda el renderizador (el mismo que se le dio en setSize); domElement.clientHeight obligaba al navegador a
    // recalcular el diseño de la página en cada llamada, y se llama varias veces por cuadro (árboles, tráfico)
    const alto = this.c.renderer?.getSize(TAMANO).y || 900;
    return (alto / 900) * Math.tan(THREE.MathUtils.degToRad(19)) / Math.tan(THREE.MathUtils.degToRad(this.c.camara.fov / 2));
  }

  /**
   * Ángulo (radianes, negativo = bajo la horizontal) con que la cámara ve el borde de la maqueta en la dirección en que
   * mira: ahí termina el mundo y ahí se asienta el horizonte del cielo, para que los cúmulos asomen tras las montañas
   * del fondo en la vista normal (mirando el valle desde arriba) y no solo al inclinar la cámara al máximo.
   */
  horizonteMaqueta(): number {
    if (!this.c.terreno) return 0;
    if (!this.limitesMaqueta) {
      this.c.terreno.geometry.computeBoundingBox();
      this.limitesMaqueta = this.c.terreno.geometry.boundingBox!.clone().applyMatrix4(this.c.terreno.matrixWorld);
    }
    const b = this.limitesMaqueta, p = this.c.camara.position;
    const f = this.c.camara.getWorldDirection(this.dirHorizonte).setY(0);
    if (f.lengthSq() < 1e-6) return 0;
    f.normalize();
    // distancia en planta hasta donde el rayo sale de la caja de la maqueta
    const sale = (o: number, d: number, lo: number, hi: number) => d > 1e-6 ? (hi - o) / d : d < -1e-6 ? (lo - o) / d : Infinity;
    const dist = Math.max(500, Math.min(sale(p.x, f.x, b.min.x, b.max.x), sale(p.z, f.z, b.min.z, b.max.z)));
    // el borde visible no es el nivel cero: las montañas del contorno rondan un tercio de la altura máxima
    const alturaBorde = b.min.y + (b.max.y - b.min.y) * 0.35;
    return THREE.MathUtils.clamp(-Math.atan2(p.y - alturaBorde, dist), -0.6, 0);
  }

  /** Centro (x, z del modelo) de una zona por su nombre, o null si no existe. */
  centroDe(nombre: string): { x: number; z: number } | null {
    const norma = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const pieza = this.c.piezas.find(p => norma(p.zona.n) === norma(nombre));
    const anillo = pieza?.geometria.map(g => g[0]).sort((u, v) => v.length - u.length)[0];
    if (!anillo?.length) return null;
    const lat = anillo.reduce((m, q) => m + q[0], 0) / anillo.length, lon = anillo.reduce((m, q) => m + q[1], 0) / anillo.length;
    return { x: this.c.aX(lon), z: this.c.aZ(lat) };
  }

  /**
   * Vista inicial: sobre Girardota, mirando hacia el este (el Río Medellín cruza de frente), con la cámara
   * baja (unos 32° sobre el horizonte) para que se lean el relieve y las veredas de ambos lados.
   */
  posicionarCamara(): void {
    const c = this.centroDe('Girardota') ?? { x: 0, z: 0 };
    const suelo = this.c.alturaEn(this.c.lon0 + c.x / this.c.mLon, this.c.lat0 - c.z / this.c.mLat);
    const objetivo = new THREE.Vector3(c.x, suelo, c.z);
    const dist = 9500, polar = 58 * Math.PI / 180;
    const pos = objetivo.clone().add(new THREE.Vector3(-dist * Math.sin(polar), dist * Math.cos(polar), 0));
    this.c.camara.position.copy(pos);
    this.c.controles.target.copy(objetivo);
    this.c.controles.update();
    this.vistaInicial = { pos: pos.clone(), objetivo: objetivo.clone() };
    this.c.cielo?.orientar(objetivo.clone().sub(pos));
  }

  /**
   * Desplaza cámara y punto de mira sobre el suelo según las flechas, en el sentido en que mira la cámara (↑ avanza
   * hacia el fondo de la pantalla). La velocidad crece con la distancia al punto de mira, así de lejos se cruza el
   * municipio en pocos segundos y de cerca se recorre la cuadra con precisión; arranca y frena con suavidad.
   */
  desplazarConFlechas(dt: number): void {
    const f = this.c.flechas;
    let ax = (f.has('ArrowRight') ? 1 : 0) - (f.has('ArrowLeft') ? 1 : 0);
    let ay = (f.has('ArrowUp') ? 1 : 0) - (f.has('ArrowDown') ? 1 : 0);
    if (ax && ay) { ax *= Math.SQRT1_2; ay *= Math.SQRT1_2; }
    const t = this.c.controles.target, p = this.c.camara.position;
    const rapidez = Math.max(60, p.distanceTo(t) * 0.5) * (this.c.flechaRapida ? 2.5 : 1);
    this.velFlechas.lerp(new THREE.Vector2(ax * rapidez, ay * rapidez), Math.min(1, dt * 8));
    if (this.velFlechas.lengthSq() < 1) { this.velFlechas.set(0, 0); return; }
    if (ax || ay) this.c.vuelo = null;   // tomar el mando corta un vuelo en curso
    // adelante = hacia donde mira la cámara, aplanado sobre el suelo; derecha = perpendicular
    const fx = t.x - p.x, fz = t.z - p.z, l = Math.hypot(fx, fz) || 1;
    const adX = fx / l, adZ = fz / l;
    const dx = (adX * this.velFlechas.y - adZ * this.velFlechas.x) * dt;
    const dz = (adZ * this.velFlechas.y + adX * this.velFlechas.x) * dt;
    t.x += dx; t.z += dz;
    p.x += dx; p.z += dz;
  }

  /** Gasta poco a poco el giro y el zoom acumulados por la rueda, para que se sienta suave. */
  aplicarGiroYZoom(): void {
    if (Math.abs(this.c.giroPendiente) > 1e-4) {
      const a = this.c.giroPendiente * 0.2;
      this.c.giroPendiente -= a;
      // gira la cámara alrededor del eje vertical que pasa por el punto de mira: 360° sin tope
      const d = this.c.camara.position.clone().sub(this.c.controles.target);
      d.applyAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      this.c.camara.position.copy(this.c.controles.target).add(d);
    }
    if (Math.abs(this.c.inclinacionPendiente) > 1e-4) {
      const a = this.c.inclinacionPendiente * 0.2;
      this.c.inclinacionPendiente -= a;
      // sube o baja la cámara sobre su esfera: de mirar desde arriba hasta casi a ras del mapa, sin pasar por debajo
      const d = this.c.camara.position.clone().sub(this.c.controles.target);
      const r = d.length();
      const phi = Math.min(Math.PI / 2 - LIMITE_POLAR, Math.max(LIMITE_POLAR, Math.acos(d.y / r) - a));
      const theta = Math.atan2(d.x, d.z);
      d.set(r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.cos(theta));
      this.c.camara.position.copy(this.c.controles.target).add(d);
    }
    if (Math.abs(this.c.zoomPendiente) > 1e-4) {
      const a = this.c.zoomPendiente * 0.2;
      this.c.zoomPendiente -= a;
      this.acercar(Math.exp(a));
    }
  }

  /** Multiplica la distancia de la cámara al punto de mira (< 1 acerca, > 1 aleja), dentro de los límites. */
  acercar(factor: number): void {
    const d = this.c.camara.position.clone().sub(this.c.controles.target);
    const largo = Math.min(this.c.controles.maxDistance, Math.max(this.c.controles.minDistance, d.length() * factor));
    this.c.camara.position.copy(this.c.controles.target).add(d.setLength(largo));
  }

  /** Evita que el punto de mira se salga del terreno al desplazarse. */
  /**
   * La cámara nunca baja de la superficie del terreno que tiene debajo: se toma la cota más alta alrededor suyo
   * (para no rozar una loma de frente) y un margen que cubre las veredas levantadas. Si el usuario intenta bajar
   * más, la cámara se queda a ras de esa cota y sigue orbitando desde ahí.
   */
  mantenerSobreElRelieve(): void {
    const p = this.c.camara.position;
    let techo = -Infinity;
    // el radio de muestreo y el margen se achican al acercarse, hasta casi la altura de una persona
    const dist = p.distanceTo(this.c.controles.target);
    const k = Math.min(1, dist / 6000);
    const radio = 400 * k, margen = 12 + (MARGEN_CAMARA_RELIEVE - 12) * k;
    for (const [cx, cz] of [[0, 0], [radio, 0], [-radio, 0], [0, radio], [0, -radio]]) {
      techo = Math.max(techo, this.c.alturaEn(this.c.lon0 + (p.x + cx) / this.c.mLon, this.c.lat0 - (p.z + cz) / this.c.mLat));
    }
    const minimo = techo + margen;
    let cambio = false;
    if (p.y < minimo) { p.y = minimo; cambio = true; }
    if (this.evitarEdificios(p)) cambio = true;
    if (cambio) this.c.camara.lookAt(this.c.controles.target);
  }

  /** El plano cercano baja con la distancia al punto de mira para poder acercarse mucho sin perder precisión de profundidad de lejos. */
  ajustarPlanoCercano(): void {
    const near = Math.min(200, Math.max(1.5, this.c.camara.position.distanceTo(this.c.controles.target) / 25));
    if (Math.abs(near - this.c.camara.near) / near < 0.05) return;
    this.c.camara.near = near;
    this.c.camara.updateProjectionMatrix();
  }

  /**
   * Perspectiva atmosférica: con la cámara cerca del suelo la niebla empieza a pocos kilómetros, así las lomas
   * del otro lado del valle pierden contraste y se lee la distancia; al alejarse vuelve al rango de la vista
   * general. Solo mueve dos números de la niebla que ya existe: no añade pasadas ni cambia los materiales.
   */
  ajustarAtmosfera(): void {
    const niebla = this.c.escena.fog as THREE.Fog;
    // la bruma toma el color del sol cuando se mira hacia él y queda fría de espaldas (como el aire de verdad al
    // trasluz). Es solo el color de la niebla que ya existe, según el rumbo de la cámara: no cuesta nada a la GPU.
    this.c.camara.getWorldDirection(this.dirCamara);
    const sol = SOL_DIRECCION, hs = Math.hypot(sol.x, sol.z), hc = Math.hypot(this.dirCamara.x, this.dirCamara.z);
    const frente = hs > 1 && hc > 1e-3 ? Math.max(0, (this.dirCamara.x * sol.x + this.dirCamara.z * sol.z) / (hs * hc)) : 0;
    // con el sol alto apenas se nota; rasante, mucho
    const rasante = 1 - THREE.MathUtils.smoothstep(sol.y / sol.length(), 0.15, 0.85);
    niebla.color.copy(this.c.ambiente.niebla).lerp(this.c.ambiente.nieblaSol, frente * frente * (0.35 + 0.65 * rasante));
    const d = this.c.camara.position.distanceTo(this.c.controles.target);
    if (!this.atmosfera) { niebla.near = 26000; niebla.far = 56000; return; }
    const s = THREE.MathUtils.smoothstep(d, 400, 12000);
    // de cerca la bruma empieza a 800 m; en la vista general, a 9 km (solo se aclaran las montañas del otro lado del valle)
    const near = 800 + 8200 * s, far = 14000 + 30000 * s;
    if (Math.abs(far - niebla.far) / far < 0.01) return;
    niebla.near = near;
    niebla.far = far;
  }

  /**
   * Tilt-shift tipo maqueta: entra al acercarse (pleno por debajo de 1,2 km del punto de mira, nada por encima de
   * 4,5 km) y solo con la cámara mirando hacia abajo; casi a ras del horizonte se desvanece. Mientras se inspecciona
   * algo (ficha abierta, capa encendida, vuelo, conducción) la imagen queda nítida. Las transiciones son suaves y el
   * CSS solo se toca cuando el desenfoque cambia de verdad.
   */
  ajustarTiltShift(dt: number): void {
    const inspeccionando = !!this.c.vuelo || this.c.conduciendo() || !!this.c.seleccion() || !!this.c.pinFicha()
      || !!this.c.fabricaSeleccion() || !!this.c.rioSeleccion() || !!this.c.redSeleccion() || this.c.capasActivas().size > 0
      || this.c.sistemaHidrico() || this.c.nombresRios() || this.c.barriosVisibles() || this.c.flujoVisible() || this.c.subterraneo();
    let meta = 0;
    if (this.c.tiltShift && !inspeccionando) {
      const d = this.c.camara.position.distanceTo(this.c.controles.target);
      const polar = this.c.controles.getPolarAngle() * 180 / Math.PI;
      meta = (1 - THREE.MathUtils.smoothstep(d, 1200, 4500)) * (1 - THREE.MathUtils.smoothstep(polar, 66, 80));
    }
    this.c.tiltK += (meta - this.c.tiltK) * Math.min(1, dt * 5);
    const px = Math.round(this.c.tiltK * 3.5 * 10) / 10;
    if (px === this.tiltPx) return;
    this.tiltPx = px;
    const el = this.c.capaTilt.nativeElement;
    el.style.display = px > 0 ? 'block' : 'none';
    el.style.setProperty('--tilt', `${px}px`);
  }

  /** Si la cámara quedó dentro de un edificio (o más baja que su techo sobre él), la saca por el lado más cercano. */
  private evitarEdificios(p: THREE.Vector3): boolean {
    if (p.distanceTo(this.c.controles.target) > 3000) return false;
    const m = 6;
    let movido = false;
    const cx = Math.floor((p.x + this.c.ancho / 2) / TESELA), cz = Math.floor((p.z + this.c.alto / 2) / TESELA);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const c of this.c.cajasViv.get(cx + a + (cz + b) * 1000) ?? []) {
          const top = c.top + (this.c.alzado[c.id] ?? 0) + m;
          if (p.y >= top || p.x < c.x0 - m || p.x > c.x1 + m || p.z < c.z0 - m || p.z > c.z1 + m) continue;
          const dx0 = p.x - (c.x0 - m), dx1 = c.x1 + m - p.x, dz0 = p.z - (c.z0 - m), dz1 = c.z1 + m - p.z;
          const mn = Math.min(dx0, dx1, dz0, dz1);
          if (mn === dx0) p.x = c.x0 - m; else if (mn === dx1) p.x = c.x1 + m;
          else if (mn === dz0) p.z = c.z0 - m; else p.z = c.z1 + m;
          movido = true;
        }
      }
    }
    for (const e of this.c.cajasEquip) {
      const top = e.top + (this.c.alzado[e.id] ?? 0) + m, rr = e.r + m;
      const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
      if (p.y >= top || d >= rr) continue;
      const f = d < 1e-3 ? 1 : rr / d;
      p.x = e.x + (d < 1e-3 ? rr : dx * f);
      p.z = e.z + (d < 1e-3 ? 0 : dz * f);
      movido = true;
    }
    return movido;
  }

  limitarDesplazamiento(): void {
    const t = this.c.controles.target;
    const x = Math.min(this.c.ancho / 2, Math.max(-this.c.ancho / 2, t.x));
    const z = Math.min(this.c.alto / 2, Math.max(-this.c.alto / 2, t.z));
    if (x === t.x && z === t.z) return;
    this.c.camara.position.x += x - t.x;
    this.c.camara.position.z += z - t.z;
    t.x = x;
    t.z = z;
  }

  vistaGeneral(): void {
    this.c.cerrarPin();
    this.c.capaIndustrias.seleccionarFabrica(-1, false);
    this.c.capaAgua.seleccionarRio(null, false);
    this.c.elegida = -1;
    this.c.seleccion.set(null);
    this.c.aisladas.clear();
    this.c.capaAislamiento.aplicarAislamiento();
    this.c.capaRelieve.pintarResalte();
    this.volarA(this.vistaInicial.pos, this.vistaInicial.objetivo);
  }

  volarA(pos: THREE.Vector3, objetivo: THREE.Vector3): void {
    this.c.vuelo = {
      t0: performance.now(), dur: 1100,
      p0: this.c.camara.position.clone(), p1: pos.clone(),
      o0: this.c.controles.target.clone(), o1: objetivo.clone(),
    };
  }

  avanzarVuelo(ahora: number): void {
    const v = this.c.vuelo!;
    const t = Math.min((ahora - v.t0) / v.dur, 1);
    const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    this.c.camara.position.lerpVectors(v.p0, v.p1, k);
    this.c.controles.target.lerpVectors(v.o0, v.o1, k);
    if (t >= 1) this.c.vuelo = null;
  }
}
