// Mapa 3D liviano del submódulo «Malla vial»: relieve e imagen satelital (los mismos del mapa 3D), ríos, casas como bloques
// y las vías dibujadas como calles. Solo dibuja cuando algo cambia (cámara, filtro o resalte).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { MallaVial, ModoVias, colorDe, piso } from './malla-vial.datos';

const EXAG = 1.6;

export interface RelieveMalla {
  bbox: [number, number, number, number];
  nx: number;
  ny: number;
  min: number;
  dm?: string;
  alturas?: Int16Array;
}

/** estación de una vía: punto del eje, su normal, la cota de la sección (plana a lo ancho) y el recorrido */
interface Estacion { x: number; z: number; nx: number; nz: number; y: number; s: number }

const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;

export class EscenaMallaVial {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly escena = new THREE.Scene();
  private readonly camara = new THREE.PerspectiveCamera(42, 1, 5, 90000);
  private readonly controles: OrbitControls;
  private readonly observador: ResizeObserver;
  private readonly alturas: Int16Array;
  private readonly ancho: number;
  private readonly alto: number;
  private terreno!: THREE.Mesh;
  private casas!: THREE.InstancedMesh;
  private casasXZ!: Int16Array;
  /** sombreado de la zona en análisis, pintado sobre el mismo relieve */
  private sombra!: THREE.Mesh;
  private readonly lienzoZona = document.createElement('canvas');
  private vias!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private rangos: [number, number][] = [];
  private detalles: THREE.Mesh[] = [];
  private readonly lineas: LineMaterial[] = [];
  private capaZona: THREE.Object3D[] = [];
  private capaSeleccion: THREE.Object3D[] = [];
  private capaSobre: THREE.Object3D[] = [];
  private vuelo: { t: number; de: THREE.Vector3; a: THREE.Vector3; deC: THREE.Vector3; aC: THREE.Vector3 } | null = null;
  private cuadro = 0;
  private fuera = false;

  constructor(
    lienzo: HTMLCanvasElement,
    private readonly caja: HTMLElement,
    private readonly datos: MallaVial,
    private readonly relieve: RelieveMalla,
    urlFoto: string,
    alCargar: () => void,
    alTocar: (tramo: number) => void,
  ) {
    const [o, s, e, n] = relieve.bbox;
    this.ancho = (e - o) * datos.geo[2];
    this.alto = (n - s) * datos.geo[3];
    this.alturas = relieve.alturas ?? new Int16Array(bytes(relieve.dm!));

    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.escena.fog = new THREE.Fog(0xc4dbee, 9000, 30000);
    this.controles = new OrbitControls(this.camara, lienzo);
    this.controles.maxPolarAngle = 1.42;
    this.controles.minDistance = 60;
    this.controles.maxDistance = 22000;
    this.controles.screenSpacePanning = false;
    this.controles.addEventListener('change', () => this.pedirCuadro());
    this.controles.addEventListener('start', () => { this.vuelo = null; });

    this.cielo();
    this.construirTerreno(urlFoto, alCargar);
    this.construirSombra();
    this.construirRios();
    this.construirCasas();
    this.construirVias();
    this.escucharToques(lienzo, alTocar);
    this.observador = new ResizeObserver(() => this.ajustar());
    this.observador.observe(caja);
    this.ajustar();
  }

  // ───────────── escenario ─────────────

  private cielo(): void {
    this.escena.add(new THREE.HemisphereLight(0xeaf4ff, 0x5b6a4a, 1.5));
    const sol = new THREE.DirectionalLight(0xfff0d8, 1.7);
    sol.position.set(-6000, 7000, 4000);
    this.escena.add(sol);
    this.escena.add(new THREE.Mesh(new THREE.SphereGeometry(60000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <logdepthbuf_pars_fragment>
        varying vec3 p; void main(){
        #include <logdepthbuf_fragment>
        float h = clamp(normalize(p).y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.77,0.86,0.93), vec3(0.30,0.55,0.86), h), 1.0); }`,
    })));
  }

  private cota(i: number, j: number): number {
    return (this.alturas[j * this.relieve.nx + i] / 10 - this.relieve.min) * EXAG;
  }

  /** altura del terreno dibujado en (x, z) del modelo */
  private suelo(x: number, z: number): number {
    const { nx, ny } = this.relieve;
    const fx = Math.min(Math.max(x / this.ancho + 0.5, 0), 1) * (nx - 1), fy = Math.min(Math.max(z / this.alto + 0.5, 0), 1) * (ny - 1);
    const x0 = Math.min(Math.floor(fx), nx - 2), y0 = Math.min(Math.floor(fy), ny - 2), tx = fx - x0, ty = fy - y0;
    const h = (i: number, j: number) => this.cota(i, j);
    return tx + ty <= 1
      ? h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * tx + (h(x0, y0 + 1) - h(x0, y0)) * ty
      : h(x0 + 1, y0 + 1) + (h(x0, y0 + 1) - h(x0 + 1, y0 + 1)) * (1 - tx) + (h(x0 + 1, y0) - h(x0 + 1, y0 + 1)) * (1 - ty);
  }

  private construirTerreno(urlFoto: string, alCargar: () => void): void {
    const { nx, ny } = this.relieve;
    const geo = new THREE.PlaneGeometry(this.ancho, this.alto, nx - 1, ny - 1);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes['position'];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) p.setY(j * nx + i, this.cota(i, j));
    geo.computeVertexNormals();
    const foto = new THREE.TextureLoader().load(urlFoto, () => {
      if (this.fuera) return;
      alCargar();
      this.pedirCuadro();
    }, undefined, () => { if (!this.fuera) alCargar(); });
    foto.colorSpace = THREE.SRGBColorSpace;
    foto.anisotropy = 8;
    this.terreno = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: foto }));
    this.escena.add(this.terreno);
  }

  private construirSombra(): void {
    this.lienzoZona.width = 2048;
    this.lienzoZona.height = Math.round(2048 * this.alto / this.ancho);
    const textura = new THREE.CanvasTexture(this.lienzoZona);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.anisotropy = 8;
    this.sombra = new THREE.Mesh(this.terreno.geometry, new THREE.MeshBasicMaterial({
      map: textura, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }));
    this.sombra.position.y = 0.4;
    this.sombra.visible = false;
    this.escena.add(this.sombra);
  }

  /** deja clara y teñida la zona, con su borde, y oscurece lo demás */
  private pintarSombra(contornos: number[][]): void {
    const c = this.lienzoZona.getContext('2d')!, w = this.lienzoZona.width, h = this.lienzoZona.height;
    const trazar = () => {
      c.beginPath();
      for (const p of contornos) {
        for (let i = 0; i < p.length; i += 2) {
          const x = (p[i] / this.ancho + 0.5) * w, y = (p[i + 1] / this.alto + 0.5) * h;
          if (i) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.closePath();
      }
    };
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(8, 18, 32, 0.5)';
    c.fillRect(0, 0, w, h);
    trazar();
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    c.fill();
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(45, 212, 191, 0.2)';
    c.fill();
    (this.sombra.material as THREE.MeshBasicMaterial).map!.needsUpdate = true;
  }

  /** nombre de la zona flotando sobre ella, del mismo tamaño en pantalla a cualquier distancia */
  private rotulo(texto: string, x: number, z: number): THREE.Sprite {
    const lienzo = document.createElement('canvas'), c = lienzo.getContext('2d')!, letra = '600 30px Inter, system-ui, sans-serif';
    c.font = letra;
    lienzo.width = Math.ceil(c.measureText(texto).width) + 40;
    lienzo.height = 52;
    c.font = letra;
    c.fillStyle = 'rgba(8, 47, 45, 0.92)';
    c.beginPath();
    c.roundRect(0, 0, lienzo.width, 52, 26);
    c.fill();
    c.fillStyle = '#ffffff';
    c.textBaseline = 'middle';
    c.fillText(texto, 20, 27);
    const textura = new THREE.CanvasTexture(lienzo);
    textura.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: textura, sizeAttenuation: false, depthTest: false, depthWrite: false, fog: false }));
    s.center.set(0.5, -0.6);
    s.scale.set(0.00064 * lienzo.width, 0.00064 * 52, 1);
    s.position.set(x, this.suelo(x, z) + 8, z);
    s.renderOrder = 40;
    this.escena.add(s);
    return s;
  }

  /** las casas de fuera de la zona se apagan */
  private atenuarCasas(contornos: number[][] | null): void {
    const tonos = [0xe9e2d6, 0xd9cfc0, 0xf2ede4, 0xc98f74, 0xbfc4c9], c = new THREE.Color(), sombra = new THREE.Color(0x27313f);
    const dentro = (x: number, z: number) => contornos!.some(p => {
      let si = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) si = !si;
      }
      return si;
    });
    for (let i = 0; i < this.casas.count; i++) {
      c.setHex(tonos[(i * 7) % tonos.length]);
      if (contornos && !dentro(this.casasXZ[i * 6], this.casasXZ[i * 6 + 1])) c.lerp(sombra, 0.65);
      this.casas.setColorAt(i, c);
    }
    this.casas.instanceColor!.needsUpdate = true;
  }

  private construirRios(): void {
    const pos: number[] = [];
    for (const r of this.datos.rios) {
      const est = this.estaciones(r.slice(1), Math.max(r[0], 2.5), 20);
      this.franja(pos, est, -Math.max(r[0], 2.5), Math.max(r[0], 2.5), 1.2);
    }
    this.malla(pos, new THREE.MeshBasicMaterial({ color: 0x4aa3d8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
  }

  private construirCasas(): void {
    const bin = new Int16Array(bytes(this.datos.casas)), n = bin.length / 6;
    this.casasXZ = bin;
    this.casas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const [x, z, w, d, ang, alt] = bin.subarray(i * 6, i * 6 + 6);
      const h = alt / 10;
      o.position.set(x, this.suelo(x, z) + h / 2 - 0.3, z);
      o.rotation.y = -ang / 1000;
      o.scale.set(w / 10, h, d / 10);
      o.updateMatrix();
      this.casas.setMatrixAt(i, o.matrix);
    }
    this.atenuarCasas(null);
    this.escena.add(this.casas);
  }

  // ───────────── vías ─────────────

  /** puntos cada ~`paso` m de una línea plana [x0, z0, x1, z1…] */
  private estaciones(plano: number[], medio: number, paso = 8): Estacion[] {
    const pts: [number, number][] = [[plano[0], plano[1]]];
    for (let i = 2; i < plano.length; i += 2) {
      const [ax, az] = pts[pts.length - 1], bx = plano[i], bz = plano[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / paso));
      for (let t = 1; t <= n; t++) pts.push([ax + (bx - ax) * t / n, az + (bz - az) * t / n]);
    }
    let s = 0;
    return pts.map(([x, z], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      if (i) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      return { x, z, nx, nz, s, y: Math.max(this.suelo(x, z), this.suelo(x + nx * medio, z + nz * medio), this.suelo(x - nx * medio, z - nz * medio)) };
    });
  }

  /** franja entre dos desplazamientos laterales (m desde el eje); `tramo` = [desde, hasta] en m recorridos */
  private franja(pos: number[], est: Estacion[], de: number, a: number, alza: number, tramo?: [number, number]): void {
    const v = (e: Estacion, d: number) => [e.x + e.nx * d, e.y + alza, e.z + e.nz * d];
    for (let i = 1; i < est.length; i++) {
      let p = est[i - 1], q = est[i];
      if (tramo) {
        const s0 = Math.max(p.s, tramo[0]), s1 = Math.min(q.s, tramo[1]);
        if (s1 <= s0) continue;
        const u = p, w = q;
        const corta = (s: number): Estacion => {
          const k = (s - u.s) / (w.s - u.s || 1), m = (c: keyof Estacion) => u[c] + (w[c] - u[c]) * k;
          return { x: m('x'), z: m('z'), y: m('y'), nx: m('nx'), nz: m('nz'), s };
        };
        [p, q] = [corta(s0), corta(s1)];
      }
      pos.push(...v(p, de), ...v(q, de), ...v(p, a), ...v(p, a), ...v(q, de), ...v(q, a));
    }
  }

  /** disco del ancho de la vía: cierra las esquinas y redondea los fondos de calle */
  private disco(pos: number[], e: Estacion, radio: number, alza: number): void {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2;
      pos.push(e.x, e.y + alza, e.z, e.x + Math.cos(b) * radio, e.y + alza, e.z + Math.sin(b) * radio, e.x + Math.cos(a) * radio, e.y + alza, e.z + Math.sin(a) * radio);
    }
  }

  private malla(pos: number[], material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, material);
    this.escena.add(m);
    return m;
  }

  private construirVias(): void {
    const calzada: number[] = [], anden: number[] = [], blanca: number[] = [], amarilla: number[] = [];
    for (const t of this.datos.tramos) {
      const ini = calzada.length / 3, m = t.w / 2;
      const est = this.estaciones(t.p, m + t.an), L = est[est.length - 1].s;
      const alza = t.j === 3 ? 1.55 : 1.8 - t.j * 0.04;
      if (piso(t) === 'huellas') for (const lado of [-1, 1]) this.franja(calzada, est, lado * m * 0.25, lado * m * 0.75, alza);
      else {
        this.franja(calzada, est, -m, m, alza);
        this.disco(calzada, est[0], m, alza - 0.02);
        this.disco(calzada, est[est.length - 1], m, alza - 0.02);
      }
      this.rangos.push([ini, calzada.length / 3]);
      if (t.an > 0.5) for (const lado of [-1, 1]) this.franja(anden, est, lado * m, lado * (m + t.an), 1.6);
      if (t.j === 3 || piso(t) !== 'pavimentada' || t.obs?.lineas === false) continue;
      // la demarcación se detiene antes de cada cruce
      const corte = Math.min(7, L * 0.2), tramo: [number, number] = [corte, L - corte];
      const punteada = (pos: number[]) => {
        for (let s = tramo[0]; s < tramo[1]; s += 8) this.franja(pos, est, -0.11, 0.11, 2.05, [s, Math.min(s + 3, tramo[1])]);
      };
      if (t.j < 2) for (const lado of [-1, 1]) this.franja(blanca, est, lado * (m - 0.65), lado * (m - 0.4), 2.05, tramo);
      if (t.sen) { if (t.car >= 2 || t.j === 0) punteada(blanca); }
      else if (t.j < 2) for (const lado of [-1, 1]) this.franja(amarilla, est, lado * 0.12, lado * 0.32, 2.05, tramo);
      else if (t.w >= 5.5 || t.obs?.lineas) punteada(amarilla);
    }
    const plano = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    this.detalles = [this.malla(anden, plano(0xc9c6bd)), this.malla(blanca, plano(0xf2f4f5)), this.malla(amarilla, plano(0xf2c230))];
    this.vias = this.malla(calzada, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })) as typeof this.vias;
    this.vias.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(calzada.length), 3));
  }

  /** color de cada tramo según la vista; `propios` = los del filtro (null: todos) */
  pintar(modo: ModoVias, propios: Set<number> | null, senderos: boolean): void {
    const col = this.vias.geometry.attributes['color'], c = new THREE.Color(), gris = new THREE.Color('#6d7681');
    const real = modo === 'real';
    for (const m of this.detalles) m.visible = real;
    this.datos.tramos.forEach((t, i) => {
      c.set(colorDe(t, modo));
      if (!real && propios && !propios.has(i)) c.lerp(gris, 0.8);
      if (!real && t.j === 3 && !senderos) c.lerp(gris, 0.6);
      for (let v = this.rangos[i][0]; v < this.rangos[i][1]; v++) col.setXYZ(v, c.r, c.g, c.b);
    });
    col.needsUpdate = true;
    this.pedirCuadro();
  }

  verCasas(si: boolean): void {
    this.casas.visible = si;
    this.pedirCuadro();
  }

  // ───────────── resaltes ─────────────

  /** líneas de ancho fijo en pantalla (se ven también de lejos) */
  private resalte(planos: number[][], color: number, grosor: number, alza: number, opacidad = 1, encima = true): LineSegments2 | null {
    const pos: number[] = [];
    for (const p of planos) {
      let ax = p[0], az = p[1];
      for (let i = 2; i < p.length; i += 2) {
        const n = Math.max(1, Math.ceil(Math.hypot(p[i] - ax, p[i + 1] - az) / 15)), sx = (p[i] - ax) / n, sz = (p[i + 1] - az) / n;
        for (let t = 0; t < n; t++) {
          const x0 = ax + sx * t, z0 = az + sz * t, x1 = x0 + sx, z1 = z0 + sz;
          pos.push(x0, this.suelo(x0, z0) + alza, z0, x1, this.suelo(x1, z1) + alza, z1);
        }
        ax = p[i]; az = p[i + 1];
      }
    }
    if (!pos.length) return null;
    const g = new LineSegmentsGeometry();
    g.setPositions(pos);
    const m = new LineMaterial({ color, linewidth: grosor, transparent: true, opacity: opacidad, depthTest: !encima, depthWrite: false, fog: false });
    m.resolution.set(this.caja.clientWidth, this.caja.clientHeight);
    this.lineas.push(m);
    const l = new LineSegments2(g, m);
    l.renderOrder = 10 + grosor;
    this.escena.add(l);
    return l;
  }

  private quitar(capa: THREE.Object3D[]): void {
    for (const o of capa.splice(0)) {
      const m = o as THREE.Mesh;
      this.escena.remove(m);
      if (!(o instanceof THREE.Sprite)) m.geometry.dispose();   // los rótulos comparten la geometría de three
      const material = m.material as THREE.Material;
      material.dispose();
      const k = this.lineas.indexOf(material as LineMaterial);
      if (k >= 0) this.lineas.splice(k, 1);
    }
  }

  private poner(capa: THREE.Object3D[], ...objetos: (THREE.Object3D | null)[]): void {
    for (const o of objetos) if (o) capa.push(o);
    this.pedirCuadro();
  }

  zona(z: number | null): void {
    for (const o of this.capaZona) (o as Partial<THREE.Sprite>).material?.map?.dispose();
    this.quitar(this.capaZona);
    const zona = z === null ? null : this.datos.zonas[z];
    this.sombra.visible = !!zona;
    this.atenuarCasas(zona?.c ?? null);
    if (!zona) { this.pedirCuadro(); return; }
    this.pintarSombra(zona.c);
    // el nombre va sobre el contorno más grande
    const mayor = zona.c.reduce((a, b) => b.length > a.length ? b : a);
    let x = 0, zz = 0;
    for (let i = 0; i < mayor.length; i += 2) { x += mayor[i]; zz += mayor[i + 1]; }
    const n = mayor.length / 2;
    this.poner(this.capaZona, this.resalte(zona.c, 0x5eead4, 3.5, 4, 0.95, false), this.rotulo(`${zona.t === 'b' ? 'Barrio' : 'Vereda'} ${zona.n}`, x / n, zz / n));
  }

  /** velo sobre la calzada (la vía se sigue viendo) y sus dos bordes encendidos */
  seleccion(indices: number[]): void {
    this.quitar(this.capaSeleccion);
    this.quitar(this.capaSobre);
    if (!indices.length) { this.pedirCuadro(); return; }
    const velo: number[] = [], bordes: number[][] = [];
    for (const i of indices) {
      const t = this.datos.tramos[i], m = t.w / 2 + 0.5, est = this.estaciones(t.p, t.w / 2 + t.an, 6);
      this.franja(velo, est, -m, m, 2.2);
      for (const lado of [-1, 1]) bordes.push(est.flatMap(e => [e.x + e.nx * lado * m, e.z + e.nz * lado * m]));
    }
    const v = this.malla(velo, new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    v.renderOrder = 5;
    this.poner(this.capaSeleccion, v, this.resalte(bordes, 0xff2bd6, 12, 2.4, 0.22), this.resalte(bordes, 0xff2bd6, 3, 2.5));
  }

  sobre(i: number | null): void {
    this.quitar(this.capaSobre);
    this.poner(this.capaSobre, i === null ? null : this.resalte([this.datos.tramos[i].p], 0xffffff, 5, 3, 0.9));
  }

  // ───────────── cámara ─────────────

  /** vuela hasta encuadrar las líneas dadas; `inmediato` para la vista de arranque */
  volarA(planos: number[][], minimo = 260, inmediato = false): void {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of planos) for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]);
    }
    if (!Number.isFinite(x0)) return;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, radio = Math.max(Math.hypot(x1 - x0, z1 - z0) / 2, minimo / 2);
    const centro = new THREE.Vector3(cx, this.suelo(cx, cz), cz);
    const dist = radio / Math.sin(this.camara.fov * Math.PI / 360) * (this.camara.aspect < 1 ? 1 / this.camara.aspect : 1) * 1.05;
    const pos = new THREE.Vector3().setFromSphericalCoords(dist, 0.78, this.controles.getAzimuthalAngle()).add(centro);
    const quieto = inmediato || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (quieto) {
      this.camara.position.copy(pos);
      this.controles.target.copy(centro);
      this.vuelo = null;
      this.controles.update();
    } else this.vuelo = { t: performance.now(), de: this.camara.position.clone(), a: pos, deC: this.controles.target.clone(), aC: centro };
    this.pedirCuadro();
  }

  private escucharToques(lienzo: HTMLCanvasElement, alTocar: (tramo: number) => void): void {
    const rayo = new THREE.Raycaster();
    let abajo: [number, number] | null = null;
    lienzo.addEventListener('pointerdown', e => { abajo = [e.clientX, e.clientY]; });
    lienzo.addEventListener('pointerup', e => {
      if (!abajo || Math.hypot(e.clientX - abajo[0], e.clientY - abajo[1]) > 5) return;
      const r = lienzo.getBoundingClientRect();
      rayo.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), this.camara);
      const golpe = rayo.intersectObject(this.terreno)[0];
      if (!golpe) return;
      const { x, z } = golpe.point;
      let mejor = -1, dm = Math.max(20, golpe.distance * 0.012);
      this.datos.tramos.forEach((t, i) => {
        const p = t.p;
        for (let k = 0; k + 3 < p.length; k += 2) {
          const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
          const u = Math.max(0, Math.min(1, ((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1)));
          const d = Math.hypot(x - p[k] - dx * u, z - p[k + 1] - dz * u);
          if (d < dm) { dm = d; mejor = i; }
        }
      });
      if (mejor >= 0) alTocar(mejor);
    });
  }

  // ───────────── dibujo ─────────────

  private ajustar(): void {
    const w = this.caja.clientWidth, h = this.caja.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camara.aspect = w / h;
    this.camara.updateProjectionMatrix();
    for (const m of this.lineas) m.resolution.set(w, h);
    this.pedirCuadro();
  }

  private pedirCuadro(): void {
    if (!this.cuadro && !this.fuera) this.cuadro = requestAnimationFrame(() => this.dibujar());
  }

  private dibujar(): void {
    this.cuadro = 0;
    if (this.vuelo) {
      const v = this.vuelo, k = Math.min(1, (performance.now() - v.t) / 1100), s = k * k * (3 - 2 * k);
      this.camara.position.lerpVectors(v.de, v.a, s);
      this.controles.target.lerpVectors(v.deC, v.aC, s);
      this.controles.update();
      if (k === 1) this.vuelo = null; else this.pedirCuadro();
    }
    const d = this.camara.position.distanceTo(this.controles.target), niebla = this.escena.fog as THREE.Fog;
    niebla.near = Math.max(4000, d * 1.3);
    niebla.far = niebla.near + 22000;
    this.renderer.render(this.escena, this.camara);
  }

  destruir(): void {
    this.fuera = true;
    cancelAnimationFrame(this.cuadro);
    this.observador.disconnect();
    this.controles.dispose();
    this.escena.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const material = m.material as THREE.MeshLambertMaterial | undefined;
      material?.map?.dispose();
      material?.dispose();
    });
    this.casas.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
