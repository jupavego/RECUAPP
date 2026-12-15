// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CategoriaServicio, SERVICIOS, crearAgrupador, crearIcono } from '../utils/aura';
import type { Barrios, ElementoRed, Infraestructura, InstalacionAgua, RedesAgua, RefPin } from './tipos';
import { enPoligono, engrosar, prisma } from './comun';
import type { CapaAgua } from './agua';
import type { CapaIndustrias } from './industrias';
import type { CapaEquipamientos } from './equipamientos';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

const TOLERANCIA_RED_PX = 8;
const NOMBRE_TUBERIA: Record<string, string> = {
  a1: 'Acueducto · red primaria', a2: 'Acueducto · red secundaria', rs: 'Alcantarillado sanitario', rl: 'Alcantarillado de aguas lluvias',
};
/** Casetas de control reales (lon, lat) vistas en imagen satelital; el resto de subestaciones la pone en su lado oeste. */
const CASETA_SUB: Record<string, [number, number]> = { Girardota: [-75.45537, 6.38309] };

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoRedes = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'agrupadorIconos' | 'alto' | 'alturaEn' | 'alturaXZ' | 'ancho' | 'anilloFabrica' | 'anilloHover' | 
  'bordeMunicipio' | 'camara' | 'capaAgua' | 'capaEquipamientos' | 'capaIndustrias' | 'deseleccionar' | 'elementosAgua' | 
  'elementosEnergia' | 'elementosFlujo' | 'enCapa' | 'equipHover' | 'equipamientos' | 'escena' | 'fabricas' | 
  'flujoVisible' | 'grupoBarrios' | 'grupoCapa' | 'grupoRedes' | 'grupoSub' | 'haloElegido' | 'haloHover' | 'haloRed' | 
  'haloSistema' | 'hayRedes' | 'huellasSub' | 'iconosEquip' | 'idEn' | 'lat0' | 'lon0' | 'mLat' | 'mLon' | 'nBarrios' | 
  'pesoBorde' | 'pinVisible' | 'redElegida' | 'redHover' | 'redSeleccion' | 'redesVisibles' | 'registrarCapa' | 
  'renderer' | 'rotuloEquip' | 'servicioHover' | 'servicios' | 'subterraneo' | 'tanques'>;

/**
 * T19 · Redes y servicios: infraestructura eléctrica y subestaciones, redes e instalaciones de agua, tanques, barrios, la vista subterránea, los pines de servicios y la selección de un elemento de red.
 */
export class CapaRedes {
  constructor(private readonly c: EntornoRedes) {}

  /**
   * Tanques de almacenamiento (patio de tanques del Parque Industrial del Norte): cilindros blancos de lámina sobre una base de
   * concreto, con la tapa gris y un anillo de refuerzo a media altura. Una sola malla con color por vértice.
   */
  construirTanques(): void {
    if (!this.c.tanques.length) return;
    const CUERPOS = ['#e8ebee', '#dfe3e6', '#eef0f2', '#d3d9de'].map(c => new THREE.Color(c));
    const geos: THREE.BufferGeometry[] = [], ids: number[] = [], pesos: number[] = [];
    this.c.tanques.forEach(([lon, lat, r, h], n) => {
      const x = this.c.aX(lon), z = this.c.aZ(lat);
      const alturas = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => this.c.alturaXZ(x + a * r, z + b * r));
      const base = Math.max(...alturas) + 0.3, minimo = Math.min(...alturas);
      const id = this.c.idEn(lon, lat), peso = id >= 0 ? this.c.pesoBorde(lon, lat, id) : 0;
      const poner = (g: THREE.BufferGeometry, color: THREE.Color, y: number) => {
        const geo = g.index ? g.toNonIndexed() : g;
        geo.translate(x, y, z);
        const cnt = geo.getAttribute('position').count, col = new Float32Array(cnt * 3);
        for (let i = 0; i < cnt; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.deleteAttribute('uv');
        geos.push(geo);
        for (let i = 0; i < cnt; i++) { ids.push(id); pesos.push(peso); }
      };
      const prof = base - minimo + 1.5, seg = 28;
      poner(new THREE.CylinderGeometry(r + 0.8, r + 0.8, prof + 0.5, seg).translate(0, -prof / 2 + 0.25, 0), new THREE.Color('#9aa0a6'), base);   // base de concreto
      poner(new THREE.CylinderGeometry(r, r, h, seg).translate(0, h / 2, 0), CUERPOS[n % CUERPOS.length], base);
      poner(new THREE.CylinderGeometry(r * 0.96, r, 0.7, seg).translate(0, h + 0.35, 0), new THREE.Color('#aab2b8'), base);                         // tapa
      poner(new THREE.CylinderGeometry(r + 0.15, r + 0.15, 0.35, seg).translate(0, h * 0.55, 0), new THREE.Color('#b4bcc3'), base);                // anillo de refuerzo
    });
    const geo = mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!geo) return;
    const malla = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
    malla.castShadow = true;
    malla.receiveShadow = true;
    this.c.enCapa('tanques/tanques de agua', malla);
    this.mallaTanques = malla;
    this.c.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, ids, pesos);
  }
  private mallaTanques: THREE.Mesh | null = null;

  /** Elementos que se pueden señalar ahora: las tuberías en modo subterráneo y las líneas eléctricas cuando se ven. */
  private elementosActivos(): ElementoRed[] {
    if (this.c.subterraneo()) return this.c.elementosAgua;
    const energia = this.c.grupoRedes?.visible ? this.c.elementosEnergia : [];
    return this.c.flujoVisible() ? [...energia, ...this.c.elementosFlujo] : energia;
  }

  /** Elemento más cercano al cursor, medido en pantalla porque de lejos una tubería mide menos de un píxel. */
  redBajoCursor(ev: PointerEvent): ElementoRed | null {
    const lista = this.elementosActivos();
    if (!lista.length) return null;
    const r = this.c.renderer.domElement.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top, v = new THREE.Vector3();
    const pantalla = (p: THREE.Vector3): [number, number, boolean] => {
      v.copy(p).project(this.c.camara);
      return [(v.x * 0.5 + 0.5) * r.width, (-v.y * 0.5 + 0.5) * r.height, v.z < 1];
    };
    let mejor: ElementoRed | null = null, mejorD = TOLERANCIA_RED_PX;
    for (const e of lista) {
      if (e.pts.length === 1) {
        const [x, y, ok] = pantalla(e.pts[0]);
        const d = ok ? Math.hypot(mx - x, my - y) - 6 : Infinity;
        if (d < mejorD) { mejorD = d; mejor = e; }
        continue;
      }
      let [ax, ay, aok] = pantalla(e.pts[0]);
      for (let i = 1; i < e.pts.length; i++) {
        const [bx, by, bok] = pantalla(e.pts[i]);
        if (aok && bok) {
          const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
          const u = l2 ? Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / l2)) : 0;
          const d = Math.hypot(mx - (ax + dx * u), my - (ay + dy * u));
          if (d < mejorD) { mejorD = d; mejor = e; }
        }
        ax = bx; ay = by; aok = bok;
      }
    }
    return mejor;
  }

  /** Geometría que ilumina un elemento: un tubo más grueso que él, o un haz vertical para un equipo. */
  private geometriaHalo(e: ElementoRed): THREE.BufferGeometry {
    if (e.pts.length === 1) {
      const p = e.pts[0];
      return new THREE.CylinderGeometry(e.radio, e.radio, 90, 24, 1, true).translate(p.x, p.y + 25, p.z);
    }
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i < e.pts.length - 1; i++) prisma(e.pts[i], e.pts[i + 1], e.radio * 1.9 + 0.5, pos, idx);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  pintarHalosRed(): void {
    if (!this.c.haloRed) {
      this.c.haloRed = new THREE.Group();
      for (const [color, opacidad] of [['#fff2a6', 0.8], ['#ffb300', 0.95]] as const) {
        const m = new THREE.Mesh(new THREE.BufferGeometry(), engrosar(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacidad, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), 0.0028, 40));
        m.renderOrder = 6;
        m.frustumCulled = false;
        this.c.haloRed.add(m);
      }
      this.c.enCapa('marcaciones/halos de red', this.c.haloRed);
    }
    const [hover, elegido] = this.c.haloRed.children as THREE.Mesh[];
    hover.geometry.dispose();
    elegido.geometry.dispose();
    hover.geometry = this.c.redHover && this.c.redHover !== this.c.redElegida ? this.geometriaHalo(this.c.redHover) : new THREE.BufferGeometry();
    elegido.geometry = this.c.redElegida ? this.geometriaHalo(this.c.redElegida) : new THREE.BufferGeometry();
  }

  seleccionarRed(e: ElementoRed | null): void {
    if (e) {
      this.c.capaIndustrias.seleccionarFabrica(-1, false);
      this.c.capaAgua.seleccionarRio(null, false);
      this.c.deseleccionar();
    }
    this.c.redElegida = e;
    this.c.redSeleccion.set(e ? { nombre: e.nombre, detalle: e.detalle } : null);
    this.pintarHalosRed();
  }

  soltarRed(): void {
    if (this.c.redElegida || this.c.redHover) { this.c.redHover = null; this.seleccionarRed(null); }
  }

  /**
   * Redes de servicios públicos con la geografía real de OpenStreetMap: torres y conductores de las líneas de alta tensión (con
   * flecha entre torres), subestaciones con patio y transformadores, la central hidroeléctrica, la planta de tratamiento y los
   * tanques de agua. Acueducto y alcantarillado aún no: sus trazados son de EPM.
   */
  construirInfraestructura(d: Infraestructura | null): void {
    if (!d) return;
    const mitadX = this.c.ancho / 2, mitadZ = this.c.alto / 2;
    const dentro = (x: number, z: number) => Math.abs(x) < mitadX && Math.abs(z) < mitadZ;
    const grupo = new THREE.Group();
    this.c.huellasSub = d.subs.map(([, , ps]) => ps.map(([lon, lat]) => [this.c.aX(lon), this.c.aZ(lat)]));
    // --- líneas: una torre cada ~160 m y tres conductores con flecha de catenaria
    const cond: number[] = [], torres: { x: number; y: number; z: number; ang: number; alto: number }[] = [];
    for (const [kv, ps, circuitos] of d.lineas) {
      const alto = kv >= 200 ? 42 : 30, sep = kv >= 200 ? 7 : 4.5, vano = 160;
      const pts = ps.map(([lon, lat]) => new THREE.Vector2(this.c.aX(lon), this.c.aZ(lat)));
      if (pts.reduce((l, p, i) => l + (i ? p.distanceTo(pts[i - 1]) : 0), 0) < 60) continue;       // barras internas de una subestación
      const puestos: { x: number; z: number; ang: number }[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], largo = a.distanceTo(b), ang = Math.atan2(b.x - a.x, b.y - a.y);
        const n = Math.max(1, Math.round(largo / vano));
        for (let k = 0; k < n; k++) puestos.push({ x: a.x + (b.x - a.x) * k / n, z: a.y + (b.y - a.y) * k / n, ang });
      }
      const u = pts[pts.length - 1];
      if (pts.length > 1) puestos.push({ x: u.x, z: u.y, ang: puestos[puestos.length - 1].ang });
      const ts = puestos.filter(p => dentro(p.x, p.z)).map(p => ({ ...p, y: this.c.alturaXZ(p.x, p.z), alto: this.c.huellasSub.some(h => enPoligono(p.x, p.z, h)) ? 12 : alto }));
      ts.forEach(t => torres.push(t));
      if (ts.length > 1) {
        this.c.elementosEnergia.push({
          nombre: `Línea de transmisión · ${kv} kV`,
          detalle: `Red eléctrica aérea · ${circuitos ?? 1} circuito${(circuitos ?? 1) > 1 ? 's' : ''} · torre cada ~160 m · OpenStreetMap`,
          pts: ts.map(t => new THREE.Vector3(t.x, t.y + t.alto, t.z)), radio: 1.6,
        });
      }
      for (let i = 0; i < ts.length - 1; i++) {
        const a = ts[i], b = ts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
        if (L > vano * 2.5) continue;       // un salto largo es un tramo que sale del mapa
        const nx = Math.cos(a.ang), nz = -Math.sin(a.ang);
        for (const lado of [-1, 0, 1]) {
          const ox = nx * sep * lado, oz = nz * sep * lado, ha = a.alto - (lado === 0 ? 0 : 3), hb = b.alto - (lado === 0 ? 0 : 3);
          let px = a.x + ox, py = a.y + ha, pz = a.z + oz;
          for (let s = 1; s <= 8; s++) {
            const f = s / 8, x = a.x + (b.x - a.x) * f + ox, z = a.z + (b.z - a.z) * f + oz;
            const y = a.y + ha + (b.y + hb - a.y - ha) * f - Math.sin(f * Math.PI) * Math.min(L * 0.025, 6);
            cond.push(px, py, pz, x, y, z);
            px = x; py = y; pz = z;
          }
        }
      }
    }
    if (cond.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(cond, 3));
      grupo.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x80878e, transparent: true, opacity: 0.9 })));
    }
    if (torres.length) {
      // torre de celosía barata: cuatro caras de un tronco de pirámide y dos láminas de cruceta con la trama dibujada en una textura calada
      // (patas, anillos y diagonales en X); 8 + 4 triángulos por torre en vez de cientos de barras
      const trama = (dibujar: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number): THREE.CanvasTexture => {
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const g = cv.getContext('2d')!;
        g.strokeStyle = '#fff'; g.lineCap = 'square';
        dibujar(g, w, h);
        const tx = new THREE.CanvasTexture(cv);
        tx.anisotropy = 4;
        return tx;
      };
      const texCuerpo = trama((g, w, h) => {
        const NIV = 7;
        g.lineWidth = 9; g.beginPath(); g.moveTo(5, h); g.lineTo(5, 0); g.moveTo(w - 5, h); g.lineTo(w - 5, 0); g.stroke();
        g.lineWidth = 5;
        for (let k = 0; k <= NIV; k++) { const y = (h * k) / NIV; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        for (let k = 0; k < NIV; k++) {
          const y0 = (h * k) / NIV, y1 = (h * (k + 1)) / NIV;
          g.beginPath(); g.moveTo(5, y0); g.lineTo(w - 5, y1); g.moveTo(w - 5, y0); g.lineTo(5, y1); g.stroke();
        }
      }, 64, 256);
      const texBrazo = trama((g, w, h) => {
        // cruceta triangulada (de -1 a 1 m, y de -0,7 a 1,9 m): cordones inferior y superior hacia la punta, montantes y diagonales
        const tip = h * 0.73, c = w / 2;
        g.lineWidth = 7;
        g.beginPath();
        for (const [x, lado] of [[0, 1], [w, -1]] as const) {
          g.moveTo(c + lado * -w * 0.06, h * 0.96); g.lineTo(x, tip);
          g.moveTo(c + lado * -w * 0.06, h * 0.04); g.lineTo(x, tip);
        }
        g.stroke();
        g.lineWidth = 4;
        g.beginPath();
        for (const f of [0.18, 0.34]) {
          for (const x of [c - c * (1 - f) , c + c * (1 - f)]) { g.moveTo(x, tip - (tip - h * 0.04) * f * 0.0 - (tip - h * 0.04) * (1 - f) * 0.9); g.lineTo(x, tip + (h * 0.96 - tip) * (1 - f) * 0.9); }
        }
        g.moveTo(c * 0.4, h * 0.2); g.lineTo(c * 0.7, h * 0.6); g.moveTo(w - c * 0.4, h * 0.2); g.lineTo(w - c * 0.7, h * 0.6);
        g.stroke();
      }, 128, 64);
      const wb = 2.2, wt = 0.5, pos4: number[] = [], uv4: number[] = [], idx4: number[] = [];
      const esq: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      esq.forEach(([x0, z0], i) => {
        const [x1, z1] = esq[(i + 1) % 4], o = pos4.length / 3;
        pos4.push(x0 * wb, 0, z0 * wb, x1 * wb, 0, z1 * wb, x1 * wt, 1, z1 * wt, x0 * wt, 1, z0 * wt);
        uv4.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx4.push(o, o + 1, o + 2, o, o + 2, o + 3);
      });
      const cuerpo = new THREE.BufferGeometry();
      cuerpo.setAttribute('position', new THREE.Float32BufferAttribute(pos4, 3));
      cuerpo.setAttribute('uv', new THREE.Float32BufferAttribute(uv4, 2));
      cuerpo.setIndex(idx4);
      cuerpo.computeVertexNormals();
      // cruceta: lámina vertical (vista de frente) y otra horizontal con la misma trama (vista desde arriba), para que se lea desde cualquier ángulo
      const cruceta = mergeGeometries([new THREE.PlaneGeometry(2, 2.6).translate(0, 0.6, 0), new THREE.PlaneGeometry(2, 1.8).rotateX(-Math.PI / 2).translate(0, 0.2, 0)], false);
      const matCuerpo = new THREE.MeshStandardMaterial({ color: 0xb4bac0, map: texCuerpo, alphaTest: 0.5, roughness: 0.7, metalness: 0.5, side: THREE.DoubleSide });
      const mat = new THREE.MeshStandardMaterial({ color: 0xb4bac0, map: texBrazo, alphaTest: 0.5, roughness: 0.7, metalness: 0.5, side: THREE.DoubleSide });
      const im = new THREE.InstancedMesh(cuerpo, matCuerpo, torres.length), ic = new THREE.InstancedMesh(cruceta, mat, torres.length * 2);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Vector3(), pos = new THREE.Vector3();
      torres.forEach((t, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.ang);
        im.setMatrixAt(i, m.compose(pos.set(t.x, t.y, t.z), q, e.set(1, t.alto, 1)));
        const brazo = (t.alto > 36 ? 16 : 10) / 2;
        ic.setMatrixAt(i * 2, m.compose(pos.set(t.x, t.y + t.alto, t.z), q, e.set(brazo, 1, 1)));
        ic.setMatrixAt(i * 2 + 1, m.compose(pos.set(t.x, t.y + t.alto - 3, t.z), q, e.set(brazo * 0.7, 1, 1)));
      });
      // cadenas de aisladores colgando de las cuatro puntas de cruceta de cada torre
      const matAis = new THREE.MeshStandardMaterial({ color: 0xcdb9a3, roughness: 0.5 });
      const ia = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 6).translate(0, -1.2, 0), matAis, torres.length * 4);
      const puntaLocal = new THREE.Vector3();
      torres.forEach((t, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.ang);
        const brazo = (t.alto > 36 ? 16 : 10) / 2;
        let k = 0;
        for (const [dy, f] of [[0, 1], [-3, 0.7]] as const) for (const lado of [-1, 1]) {
          puntaLocal.set(lado * brazo * f, 0, 0).applyQuaternion(q);
          ia.setMatrixAt(i * 4 + k++, m.compose(pos.set(t.x + puntaLocal.x, t.y + t.alto + dy, t.z + puntaLocal.z), new THREE.Quaternion(), e.set(1, 1, 1)));
        }
      });
      for (const o of [im, ic, ia]) { o.castShadow = true; grupo.add(o); }
    }
    // --- subestaciones: patio de grava, transformadores y aisladores
    for (const [nombreSub, kvSub, ps] of d.subs) {
      const xz = ps.map(([lon, lat]) => [this.c.aX(lon), this.c.aZ(lat)]);
      const cx = xz.reduce((s, p) => s + p[0], 0) / xz.length, cz = xz.reduce((s, p) => s + p[1], 0) / xz.length;
      if (!dentro(cx, cz)) continue;
      this.c.elementosEnergia.push({
        nombre: /subestaci/i.test(nombreSub) ? nombreSub : `Subestación ${nombreSub}`,
        detalle: `Subestación eléctrica${kvSub ? ` · ${kvSub} kV` : ''} · OpenStreetMap`,
        pts: [new THREE.Vector3(cx, this.c.alturaXZ(cx, cz) + 4, cz)], radio: 18,
        pin: { cat: 'srv-subestacion', tipo: `Subestación eléctrica${kvSub ? ` de ${kvSub} kV` : ''}`, estado: 'En operación', fuente: 'OpenStreetMap', aprox: false, alto: 9 },
      });
      this.construirSubestacion(grupo, nombreSub, xz);
    }
    // --- plantas y tanques
    const COLOR: Record<string, number> = { hidro: 0x5f8fb4, ptap: 0x4aa3a8, tanque: 0xdfe6ea };
    for (const [tipo, nombrePlanta, ps] of d.plantas) {
      const xz = ps.map(([lon, lat]) => [this.c.aX(lon), this.c.aZ(lat)]);
      const cx = xz.reduce((s, p) => s + p[0], 0) / xz.length, cz = xz.reduce((s, p) => s + p[1], 0) / xz.length;
      if (!dentro(cx, cz)) continue;
      this.c.elementosEnergia.push({
        nombre: nombrePlanta,
        detalle: `${{ hidro: 'Central hidroeléctrica', ptap: 'Planta de tratamiento de agua', tanque: 'Tanque de agua' }[tipo] ?? 'Instalación'} · OpenStreetMap`,
        pts: [new THREE.Vector3(cx, this.c.alturaXZ(cx, cz) + 4, cz)], radio: 14,
        pin: {
          cat: ({ hidro: 'srv-central', ptap: 'srv-tratamiento', tanque: 'srv-tanque' } as Record<string, CategoriaServicio>)[tipo] ?? 'srv-tanque',
          tipo: ({ hidro: 'Central hidroeléctrica', ptap: 'Planta de tratamiento de agua', tanque: 'Tanque de agua' } as Record<string, string>)[tipo] ?? 'Instalación',
          estado: 'En operación', fuente: 'OpenStreetMap', aprox: false, alto: tipo === 'hidro' ? 20 : 11,
        },
      });
      const mat = new THREE.MeshStandardMaterial({ color: tipo === 'hidro' ? 0xd6d3ca : COLOR[tipo] ?? 0xcccccc, roughness: 0.6, metalness: 0.2 });
      const hs = xz.map(p => this.c.alturaXZ(p[0], p[1])), base = Math.min(...hs) - 0.5, tope = Math.max(...hs);
      let obj: THREE.Mesh;
      if (xz.length >= 3) {
        // casa de máquinas: muros asentados en la ladera (desde el punto más bajo) y cubierta aparte
        const forma = new THREE.Shape(xz.map(p => new THREE.Vector2(p[0] - cx, -(p[1] - cz))));
        const alto = tipo === 'hidro' ? 9 : 8, cuerpo = tope - base + alto;
        obj = new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: cuerpo, bevelEnabled: false }).rotateX(-Math.PI / 2), mat);
        if (tipo === 'hidro') {
          const techo = new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: 0.7, bevelEnabled: false }).rotateX(-Math.PI / 2).scale(1.03, 1, 1.03), new THREE.MeshStandardMaterial({ color: 0x4f6f8a, roughness: 0.7 }));
          techo.position.set(cx, tope + alto + 0.1, cz);
          techo.castShadow = true;
          grupo.add(techo);
        }
      } else {
        obj = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 7, 20).translate(0, 3.5, 0), mat);     // nodo: tanque / planta pequeña
      }
      obj.position.set(cx, xz.length >= 3 ? base : tope, cz);
      obj.castShadow = obj.receiveShadow = true;
      grupo.add(obj);
    }
    this.c.grupoRedes = grupo;
    this.c.hayRedes = true;
    grupo.visible = this.c.redesVisibles();
    this.c.enCapa('redes/infraestructura eléctrica', grupo);
  }
  private superficieOriginal = new Map<THREE.Material, { transparent: boolean; opacity: number; depthWrite: boolean }>();

  construirBarrios(d: Barrios): void {
    this.c.nBarrios = d.features.length;
    const grupo = new THREE.Group();
    const PASO = 8, ALTO = 10;                // m entre muestras del borde sobre el relieve · alto de la cinta
    d.features.forEach((f, i) => {
      const { nombre, rotulo } = f.properties;
      const color = nombre ? new THREE.Color().setHSL((i * 0.618034) % 1, 0.75, 0.5) : new THREE.Color('#8a9099');
      const cinta: number[] = [], borde: number[] = [];
      const poligonos = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const anillo of poligonos.map(p => p[0])) {
        const puntos: THREE.Vector3[] = [];
        for (let k = 0; k < anillo.length - 1; k++) {
          const [lo0, la0] = anillo[k], [lo1, la1] = anillo[k + 1];
          const L = Math.hypot((lo1 - lo0) * this.c.mLon, (la1 - la0) * this.c.mLat), n = Math.max(1, Math.ceil(L / PASO));
          for (let s = 0; s < n; s++) {
            const lo = lo0 + (lo1 - lo0) * s / n, la = la0 + (la1 - la0) * s / n;
            puntos.push(new THREE.Vector3(this.c.aX(lo), this.c.alturaEn(lo, la) + 0.5, this.c.aZ(la)));
          }
        }
        puntos.push(puntos[0]);
        for (let k = 0; k < puntos.length - 1; k++) {
          const a = puntos[k], b = puntos[k + 1];
          cinta.push(a.x, a.y, a.z, b.x, b.y, b.z, b.x, b.y + ALTO, b.z, a.x, a.y, a.z, b.x, b.y + ALTO, b.z, a.x, a.y + ALTO, a.z);
          borde.push(a.x, a.y + ALTO, a.z, b.x, b.y + ALTO, b.z);
        }
      }
      const gc = new THREE.BufferGeometry();
      gc.setAttribute('position', new THREE.Float32BufferAttribute(cinta, 3));
      const mc = new THREE.Mesh(gc, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }));
      mc.renderOrder = 3;
      grupo.add(mc);
      const gb = new THREE.BufferGeometry();
      gb.setAttribute('position', new THREE.Float32BufferAttribute(borde, 3));
      grupo.add(new THREE.LineSegments(gb, new THREE.LineBasicMaterial({ color })));
      if (nombre && rotulo) grupo.add(this.rotuloBarrio(nombre, color, rotulo, true));
    });
    grupo.visible = true;
    this.c.grupoBarrios = grupo;
    this.c.enCapa('barrios/barrios', grupo);
  }

  /** Nombre del barrio en una etiqueta que mira a la cámara, sobre su punto interior; no la tapan los techos. */
  rotuloBarrio(nombre: string, color: THREE.Color, [lon, lat]: [number, number], sutil = false): THREE.Sprite {
    const c = document.createElement('canvas'), x = c.getContext('2d')!;
    // sutil (barrios): más pequeña, translúcida y de borde fino, para distinguirla de las cápsulas de las veredas
    const fuente = sutil ? '600 40px system-ui, sans-serif' : '600 44px system-ui, sans-serif';
    x.font = fuente;
    const w = Math.ceil(x.measureText(nombre).width) + (sutil ? 36 : 44), h = sutil ? 60 : 72;
    c.width = w; c.height = h;
    x.font = fuente;
    x.fillStyle = sutil ? 'rgba(255,255,255,.62)' : 'rgba(255,255,255,.92)';
    x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, sutil ? 30 : 18); x.fill();
    x.lineWidth = sutil ? 3 : 5; x.strokeStyle = `#${color.getHexString()}`; x.stroke();
    x.fillStyle = sutil ? 'rgba(31,45,58,.85)' : '#1f2d3a'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(nombre, w / 2, h / 2 + 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    // tamaño fijo en pantalla (sin perspectiva): se lee igual de lejos que de cerca
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
    const alto = sutil ? 0.017 : 0.026;       // fracción del alto de la vista
    s.scale.set(alto * w / h, alto, 1);
    s.position.set(this.c.aX(lon), this.c.alturaEn(lon, lat) + 15, this.c.aZ(lat));
    const material = s.material;
    if (sutil) {
      // siempre a la vista como las veredas, pero más tenue de lejos para no saturar (de 6 km a 2 km sube de 55 % a 100 %)
      s.onBeforeRender = (_r, _e, cam) => {
        material.opacity = Math.min(1, Math.max(0.55, 0.55 + 0.45 * (6000 - cam.position.distanceTo(s.position)) / 4000));
      };
    } else {
      // de lejos los nombres se montan unos sobre otros: aparecen al acercarse (de 2,6 km a 1,6 km de la cámara)
      s.onBeforeRender = (_r, _e, cam) => {
        material.opacity = Math.min(1, Math.max(0, (2600 - cam.position.distanceTo(s.position)) / 1000));
      };
    }
    s.renderOrder = 12;
    return s;
  }

  aplicarSubterraneo(activar: boolean): void {
    this.soltarRed();
    this.c.subterraneo.set(activar);
    if (this.c.grupoSub) this.c.grupoSub.visible = activar;
    if (this.c.grupoRedes) this.c.grupoRedes.visible = activar || this.c.redesVisibles();      // en el subterráneo siguen a la vista los modelos de agua y electricidad
    if (activar) {
      this.c.escena.traverse(o => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Points) || this.dentroDe(o, this.c.grupoSub) || this.dentroDe(o, this.c.grupoRedes) || o === this.mallaTanques) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (m instanceof THREE.ShaderMaterial || this.superficieOriginal.has(m)) continue;
          this.superficieOriginal.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
          m.transparent = true;
          m.opacity = 0.17;
          m.depthWrite = false;
          m.needsUpdate = true;
        }
      });
    } else {
      this.superficieOriginal.forEach((v, m) => { m.transparent = v.transparent; m.opacity = v.opacity; m.depthWrite = v.depthWrite; m.needsUpdate = true; });
      this.superficieOriginal.clear();
    }
  }

  private dentroDe(o: THREE.Object3D, grupo: THREE.Object3D | null): boolean {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === grupo) return true;
    return false;
  }

  construirRedesAgua(d: RedesAgua): void {
    const mitadX = this.c.ancho / 2, mitadZ = this.c.alto / 2;
    const dentro = (x: number, z: number) => Math.abs(x) < mitadX && Math.abs(z) < mitadZ;
    const COLOR: Record<string, THREE.Color> = {
      a1: new THREE.Color('#2f8fff'), a2: new THREE.Color('#7fd4ff'), rs: new THREE.Color('#e0903f'), rl: new THREE.Color('#4cc79a'),
    };
    const PROF: Record<string, number> = { a1: 2.5, a2: 1.8, rs: 3, rl: 3 };
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (const [tipo, diam, prof, ps, material, estado, circuito] of d.t) {
      const r = 0.25 + diam / 1000 * 1.2, c = COLOR[tipo] ?? COLOR['a2'];
      const hondo = Math.max(1.5, (prof > 0 ? prof : PROF[tipo] ?? 2) * 1.8);
      const puntos = ps.map(([lon, lat]) => { const x = this.c.aX(lon), z = this.c.aZ(lat); return new THREE.Vector3(x, this.c.alturaXZ(x, z) - hondo, z); });
      const visibles = puntos.filter(p => dentro(p.x, p.z));
      for (let i = 0; i < puntos.length - 1; i++) {
        const a = puntos[i], b = puntos[i + 1];
        if (dentro(a.x, a.z) && dentro(b.x, b.z)) prisma(a, b, r, pos, idx, col, c);
      }
      if (visibles.length > 1) {
        const cap = tipo === 'a1' || tipo === 'a2' ? 'Red subterránea de acueducto' : 'Red subterránea de alcantarillado';
        this.c.elementosAgua.push({
          nombre: `${NOMBRE_TUBERIA[tipo] ?? 'Tubería'}${diam ? ` · Ø ${Math.round(diam)} mm` : ''}`,
          detalle: [cap, material.toLowerCase(), prof ? `a ${prof.toFixed(1).replace('.', ',')} m de profundidad` : '', estado.toLowerCase(), circuito ? circuito.toLowerCase() : '', 'geoportal EPM'].filter(Boolean).join(' · '),
          pts: visibles, radio: r,
        });
      }
    }
    const grupo = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tubos = new THREE.Mesh(geo, engrosar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1, emissive: 0x334455, emissiveIntensity: 0.9, side: THREE.DoubleSide }), 0.003, 34));
    tubos.frustumCulled = false;
    grupo.add(tubos);
    // puntos: cámaras (pozo vertical hasta la superficie), válvulas, hidrantes, descargas y tanques
    const por = (t: string) => d.p.filter(p => p[0] === t).map(([, lon, lat, dato]) => { const x = this.c.aX(lon), z = this.c.aZ(lat); return { x, z, y: this.c.alturaXZ(x, z), dato }; }).filter(p => dentro(p.x, p.z));
    const instanciar = (g: THREE.BufferGeometry, color: number, items: { x: number; y: number; z: number }[], dy: (i: { y: number }) => number, escala?: (i: { dato?: number }) => number) => {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: 0.25 }), items.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Vector3(1, 1, 1);
      items.forEach((p, i) => { const s = escala ? escala(p as { dato?: number }) : 1; im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, dy(p), p.z), q, e.set(s, 1, s))); });
      im.frustumCulled = false;
      grupo.add(im);
    };
    instanciar(new THREE.CylinderGeometry(0.9, 0.9, 3.4, 8).translate(0, 1.7, 0), 0xb9763a, por('cm'), p => p.y - 3.2);
    instanciar(new THREE.CylinderGeometry(0.35, 0.4, 1.3, 6).translate(0, 0.65, 0), 0xe5564b, por('hd'), p => p.y);
    instanciar(new THREE.BoxGeometry(1.6, 1.6, 1.6), 0x2f8fff, por('vl'), p => p.y - 2.2);
    instanciar(new THREE.ConeGeometry(1.6, 3, 8).translate(0, 1.5, 0), 0xe0903f, por('ds'), p => p.y);
    for (const t of por('tq')) {
      const r = Math.min(18, Math.max(4, Math.sqrt((t.dato || 200) / (Math.PI * 6)))), alto = 7;
      const tq = new THREE.Mesh(new THREE.CylinderGeometry(r, r, alto, 28), new THREE.MeshStandardMaterial({ color: 0x9ed8ff, roughness: 0.4, emissive: 0x2f8fff, emissiveIntensity: 0.3 }));
      tq.position.set(t.x, t.y + alto / 2 - 1, t.z);
      grupo.add(tq);
    }
    // el modo subterráneo se pinta después de la superficie translúcida, sin quedar tapado por ella
    grupo.traverse(o => { o.renderOrder = 2; });
    this.c.grupoSub = grupo;
    this.c.enCapa('redes de agua/subterráneo', grupo);
  }

  /**
   * Instalaciones de agua del PBOT: bocatomas (caja de captación con mástil azul para ubicarlas de lejos), sistemas de tratamiento rural
   * (dos tanques circulares y caseta), y las áreas proyectadas de la PTAR urbana y de la ECA (huella translúcida, aún sin construir).
   * Van en el grupo de redes y se eligen como el resto.
   */
  construirInstalacionesAgua(items: InstalacionAgua[]): void {
    if (!items.length) return;
    if (!this.c.grupoRedes) { this.c.grupoRedes = new THREE.Group(); this.c.grupoRedes.visible = this.c.redesVisibles(); this.c.enCapa('redes/infraestructura eléctrica', this.c.grupoRedes); this.c.hayRedes = true; }
    const grupo = this.c.grupoRedes;
    const mat = (c: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, ...extra });
    const concreto = mat(0xb9bdc0), azul = mat(0x2f8fff, { emissive: 0x1d5fb0, emissiveIntensity: 0.5 }), teal = mat(0x4aa3a8), caseta = mat(0xd9d4c7), techo = mat(0x7d6f63);
    const ROTULO: Record<string, string> = {
      bocatoma: 'Bocatoma de acueducto veredal', ptar_rural: 'Sistema de tratamiento de agua residual rural',
      ptar_urbana: 'Área para la PTAR urbana', eca: 'Estación de clasificación y aprovechamiento (ECA)',
    };
    const poner = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      grupo.add(Object.assign(o, { name: 'instalación de agua' }));
    };
    for (const [tipo, nombre, lon, lat, estado, radio] of items) {
      const x = this.c.aX(lon), z = this.c.aZ(lat), y = this.c.alturaXZ(x, z);
      if (Math.abs(x) > this.c.ancho / 2 || Math.abs(z) > this.c.alto / 2) continue;
      if (tipo === 'bocatoma') {
        const vivo = mat(0xffd23f, { emissive: 0xffa800, emissiveIntensity: 0.6 });
        poner(new THREE.CylinderGeometry(8, 8, 0.5, 28), vivo, x, y + 0.3, z);                       // plataforma amarilla visible desde lejos
        poner(new THREE.TorusGeometry(8, 0.5, 6, 32).rotateX(Math.PI / 2), azul, x, y + 0.7, z);
        poner(new THREE.BoxGeometry(4, 2.4, 3.2), concreto, x, y + 1.2, z);
        poner(new THREE.BoxGeometry(4.6, 0.4, 3.8), techo, x, y + 2.6, z);
        poner(new THREE.CylinderGeometry(0.35, 0.35, 14, 8), azul, x, y + 7, z);
        poner(new THREE.SphereGeometry(1.1, 12, 8), azul, x, y + 14.4, z);
      } else if (tipo === 'ptar_rural') {
        for (const dx of [-5.5, 5.5]) poner(new THREE.CylinderGeometry(4, 4, 3, 20), teal, x + dx, y + 1.5, z);
        poner(new THREE.BoxGeometry(5, 3.4, 4), caseta, x, y + 1.7, z + 7);
        poner(new THREE.BoxGeometry(5.6, 0.5, 4.6), techo, x, y + 3.6, z + 7);
        poner(new THREE.CylinderGeometry(0.35, 0.35, 12, 8), mat(0x4aa3a8, { emissive: 0x2a7a7f, emissiveIntensity: 0.5 }), x, y + 6, z - 6);
      } else {
        const color = tipo === 'eca' ? 0xe0903f : 0x2bb3bf;
        const disco = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, 0.6, 40), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.4, roughness: 1, depthWrite: false }));
        disco.position.set(x, y + 0.6, z);
        grupo.add(Object.assign(disco, { name: 'área de instalación' }));
        const aro = new THREE.Mesh(new THREE.TorusGeometry(radio, 0.7, 6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
        aro.position.set(x, y + 0.9, z);
        grupo.add(Object.assign(aro, { name: 'borde del área de instalación' }));
      }
      this.c.elementosEnergia.push({
        nombre,
        detalle: `${ROTULO[tipo] ?? 'Instalación'} · ${estado === 'proyecto' ? 'proyecto, aún no construida' : 'en operación'} · PBOT de Girardota (ubicación aproximada)`,
        pts: [new THREE.Vector3(x, y + 4, z)], radio: Math.max(14, radio * 0.6),
        pin: {
          cat: ({ bocatoma: 'srv-bocatoma', ptar_rural: 'srv-tratamiento', ptar_urbana: 'srv-ptar', eca: 'srv-eca' } as Record<string, CategoriaServicio>)[tipo] ?? 'srv-tratamiento',
          tipo: ROTULO[tipo] ?? 'Instalación', estado: estado === 'proyecto' ? 'Proyecto, aún no construida' : 'En operación',
          fuente: 'PBOT de Girardota, revisión 2022 (Figura 2-78)', aprox: true, alto: tipo === 'bocatoma' ? 18 : tipo === 'ptar_rural' ? 12 : 8,
        },
      });
    }
  }

  construirPinesServicios(): void {
    this.c.servicios = this.c.elementosEnergia.filter(e => e.pin);
    this.c.servicios.forEach((e, i) => {
      const p = e.pin!, c = e.pts[0], info = SERVICIOS.find(x => x.id === p.cat)!;
      const icono = crearIcono(p.cat, info.color, c.x, c.y - 4 + p.alto, c.z);
      icono.ref = { tipo: 'servicio', i };
      icono.zona = this.c.idEn(this.c.lon0 + c.x / this.c.mLon, this.c.lat0 - c.z / this.c.mLat);
      this.c.iconosEquip.push(icono);
      this.c.enCapa('pines/servicio', icono.sprite);
    });
    this.c.agrupadorIconos ??= crearAgrupador(this.c.iconosEquip, this.c.grupoCapa('pines'), this.c.pinVisible);
  }

  /** Cápsula con el nombre de un edificio de servicios públicos al pasar el cursor por su pin. */
  marcarServicioHover(i: number): void {
    this.c.servicioHover = i;
    if (i < 0) {
      if (this.c.equipHover < 0 && this.c.rotuloEquip) this.c.rotuloEquip.style.display = 'none';
      return;
    }
    const el = this.c.capaEquipamientos.asegurarRotuloEquip(), e = this.c.servicios[i];
    (el.firstElementChild as HTMLElement).style.background = SERVICIOS.find(x => x.id === e.pin!.cat)?.color ?? '';
    el.lastElementChild!.textContent = e.nombre;
    el.style.display = '';
  }

  /** Posición (m) del edificio que señala un pin. */
  posRef(ref: RefPin): { x: number; z: number } {
    if (ref.tipo === 'servicio') { const c = this.c.servicios[ref.i].pts[0]; return { x: c.x, z: c.z }; }
    return ref.tipo === 'fabrica' ? this.c.fabricas[ref.i] : this.c.equipamientos[ref.i];
  }

  /**
   * Subestación eléctrica a partir de su contorno de OpenStreetMap: patio de grava con cerca perimetral, caseta de control larga con
   * su anexo, pórticos de barras, filas de seccionadores e interruptores con sus aisladores, y tres transformadores de potencia con
   * radiadores y bujes. Todo gira con la arista más larga del patio (así lo orienta la de Girardota, vista en imagen satelital).
   */
  private construirSubestacion(grupo: THREE.Group, nombre: string, xz: number[][]): void {
    const n = xz.length - (xz[0][0] === xz[xz.length - 1][0] && xz[0][1] === xz[xz.length - 1][1] ? 1 : 0);
    const ps = xz.slice(0, n);
    const cx = ps.reduce((s, p) => s + p[0], 0) / n, cz = ps.reduce((s, p) => s + p[1], 0) / n;
    const alturas = ps.map(p => this.c.alturaXZ(p[0], p[1]));
    const y0 = Math.max(...alturas) + 0.2;
    // patio de grava asentado en la ladera
    const forma = new THREE.Shape(ps.map(p => new THREE.Vector2(p[0], -p[1])));
    const prof = Math.max(0.5, y0 - Math.min(...alturas) + 0.5);
    const patio = new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: prof, bevelEnabled: false }).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xa8a393, roughness: 1 }));
    patio.position.y = y0 - prof;
    patio.receiveShadow = true;
    grupo.add(patio);
    // marco del patio: u sigue la arista más larga (hacia el este), v es su perpendicular
    let largo = 0, ang = 0;
    for (let i = 0; i < n; i++) {
      const a = ps[i], b = ps[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > largo) { largo = l; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
    }
    if (Math.cos(ang) < 0) ang += Math.PI;
    const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux, giro = Math.atan2(-uz, ux);
    const aMundo = (lu: number, lv: number): [number, number] => [cx + lu * ux + lv * vx, cz + lu * uz + lv * vz];
    const aLocal = (x: number, z: number): [number, number] => [(x - cx) * ux + (z - cz) * uz, (x - cx) * vx + (z - cz) * vz];
    const loc = ps.map(p => aLocal(p[0], p[1]));
    const minU = Math.min(...loc.map(p => p[0])), maxU = Math.max(...loc.map(p => p[0])), minV = Math.min(...loc.map(p => p[1])), maxV = Math.max(...loc.map(p => p[1]));
    const distBorde = (x: number, z: number): number => {
      let m = Infinity;
      for (let i = 0; i < n; i++) {
        const a = ps[i], b = ps[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
        const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
        m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
      }
      return m;
    };
    // caseta de control: larga en v, junto al lado oeste (o donde se vio en la imagen)
    const real = CASETA_SUB[nombre.replace(/^Subestación\s+/i, '')];
    const [cbx, cbz] = real ? [this.c.aX(real[0]), this.c.aZ(real[1])] : aMundo(minU + 12, (minV + maxV) / 2);
    const [cbu, cbv] = aLocal(cbx, cbz);
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), giro);
    const poner = (g: THREE.BufferGeometry, color: number, lu: number, lv: number, dy: number, rough = 0.7) => {
      const [x, z] = aMundo(lu, lv);
      const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: rough }));
      o.position.set(x, y0 + dy, z);
      o.rotation.y = giro;
      o.castShadow = o.receiveShadow = true;
      grupo.add(o);
    };
    poner(new THREE.BoxGeometry(13, 5.5, 42), 0xe6e3da, cbu, cbv, 2.75);                  // caseta
    poner(new THREE.BoxGeometry(13.8, 0.6, 42.8), 0xb4b8ba, cbu, cbv, 5.8);            // cubierta oscura
    poner(new THREE.BoxGeometry(7, 4, 7), 0xe0ddd2, cbu, cbv + 25, 2);                 // anexo
    poner(new THREE.BoxGeometry(7.6, 0.5, 7.6), 0xb4b8ba, cbu, cbv + 25, 4.2);
    const enCaseta = (lu: number, lv: number) => Math.abs(lu - cbu) < 13 && lv > cbv - 25 && lv < cbv + 32;
    // equipo de patio: pórticos, seccionadores, interruptores, barras (instanciados)
    const postes: THREE.Matrix4[] = [], vigas: THREE.Matrix4[] = [], aislad: THREE.Matrix4[] = [], cajas: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4(), uno = new THREE.Vector3(1, 1, 1);
    const ponerInst = (lista: THREE.Matrix4[], lu: number, lv: number, dy: number, sx = 1, sy = 1, sz = 1) => {
      const [x, z] = aMundo(lu, lv);
      lista.push(m.clone().compose(new THREE.Vector3(x, y0 + dy, z), quat, uno.clone().set(sx, sy, sz)));
    };
    const ruido = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
    let fila = 0;
    for (let lu = minU + 5; lu < maxU - 4; lu += 6, fila++) {
      for (let lv = minV + 7; lv < maxV - 6; lv += 14) {
        const [x, z] = aMundo(lu, lv);
        if (distBorde(x, z) < 5 || !enPoligono(x, z, ps) || enCaseta(lu, lv) || ruido(fila, lv) < 0.18) continue;
        const tipo = fila % 3;
        if (tipo === 0) {                                                  // pórtico: dos postes y la viga de barras
          ponerInst(postes, lu, lv - 6, 7.5, 1, 1.35, 1); ponerInst(postes, lu, lv + 6, 7.5, 1, 1.35, 1);
          ponerInst(vigas, lu, lv, 14.6, 0.9, 0.8, 13);
        } else if (tipo === 1) {                                           // tres columnas de aisladores y su interruptor
          for (const d of [-4, 0, 4]) { ponerInst(aislad, lu, lv + d, 2.2); ponerInst(cajas, lu, lv + d, 0.6, 1, 1, 1); }
          ponerInst(vigas, lu, lv, 4.6, 0.35, 0.35, 9);
        } else {                                                           // barra tubular baja
          ponerInst(vigas, lu, lv, 6.2, 0.3, 0.3, 12);
          ponerInst(postes, lu, lv - 5, 3.1, 0.6, 0.55, 0.6); ponerInst(postes, lu, lv + 5, 3.1, 0.6, 0.55, 0.6);
        }
      }
    }
    const instancias = (g: THREE.BufferGeometry, color: number, lista: THREE.Matrix4[], metal = 0.4) => {
      if (!lista.length) return;
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: metal }), lista.length);
      lista.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = true;
      im.frustumCulled = false;
      grupo.add(im);
    };
    instancias(new THREE.BoxGeometry(0.95, 11, 0.95), 0xb9b8b0, postes, 0.05);
    instancias(new THREE.BoxGeometry(1, 1, 1), 0xa3a6a6, vigas);
    instancias(new THREE.CylinderGeometry(0.28, 0.34, 4.2, 8), 0xcdb9a3, aislad, 0.1);
    instancias(new THREE.BoxGeometry(1.8, 1.2, 1.4), 0x7c8a96, cajas);
    // tres transformadores de potencia en el lado este del patio
    for (const f of [0.22, 0.5, 0.78]) {
      const lu = maxU - 11, lv = minV + (maxV - minV) * f;
      const [x, z] = aMundo(lu, lv);
      if (distBorde(x, z) < 6 || !enPoligono(x, z, ps) || enCaseta(lu, lv)) continue;
      poner(new THREE.BoxGeometry(7, 5.5, 5), 0x6d7f8c, lu, lv, 2.75, 0.45);
      poner(new THREE.BoxGeometry(1.4, 4.5, 4.4), 0x5d6e7a, lu - 4.4, lv, 2.4);
      poner(new THREE.BoxGeometry(1.4, 4.5, 4.4), 0x5d6e7a, lu + 4.4, lv, 2.4);
      for (const d of [-1.6, 0, 1.6]) poner(new THREE.CylinderGeometry(0.3, 0.38, 2.6, 8), 0xcdb9a3, lu, lv + d, 6.9, 0.2);
    }
    // cerca perimetral: postes cada 3 m y tres hilos
    const cercaPos: number[] = [], cercaM: THREE.Matrix4[] = [];
    for (let i = 0; i < n; i++) {
      const a = ps[i], b = ps[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / 3));
      for (let t = 0; t <= k; t++) {
        const x = a[0] + (b[0] - a[0]) * t / k, z = a[1] + (b[1] - a[1]) * t / k, y = this.c.alturaXZ(x, z);
        cercaM.push(m.clone().compose(new THREE.Vector3(x, Math.max(y, y0 - 0.2) + 1.2, z), new THREE.Quaternion(), uno.clone().set(1, 1, 1)));
        if (t < k) {
          const x2 = a[0] + (b[0] - a[0]) * (t + 1) / k, z2 = a[1] + (b[1] - a[1]) * (t + 1) / k;
          for (const h of [0.5, 1.3, 2.3]) cercaPos.push(x, Math.max(y, y0 - 0.2) + h, z, x2, Math.max(this.c.alturaXZ(x2, z2), y0 - 0.2) + h, z2);
        }
      }
    }
    instancias(new THREE.BoxGeometry(0.16, 2.5, 0.16), 0x595f66, cercaM, 0.2);
    const gc = new THREE.BufferGeometry();
    gc.setAttribute('position', new THREE.Float32BufferAttribute(cercaPos, 3));
    grupo.add(new THREE.LineSegments(gc, new THREE.LineBasicMaterial({ color: 0x4a5057 })));
  }

  /** El neón pulsa y los iconos flotan sin tapar su edificio. */
  /** Objetos 3D de marcación que el modo fotografía esconde (anillos, halos de río y el borde del municipio). */
  marcaciones(): THREE.Object3D[] {
    return [this.c.anilloHover, this.c.anilloFabrica, this.c.haloHover, this.c.haloElegido, this.c.haloSistema, this.c.haloRed, ...this.c.bordeMunicipio].filter((o): o is THREE.Object3D => !!o);
  }
}
