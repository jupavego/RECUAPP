import * as THREE from 'three';

/**
 * T13 · Teselas de las cintas que cubren todo el municipio (aceras, calzada, franjas, orilla y agua de los ríos, parcelas).
 *
 * Cada cinta era una sola malla de 12,8 × 16,1 km: el cono de visión nunca la descartaba y se dibujaba entera en cualquier
 * encuadre. Aquí sus triángulos se reordenan por tesela (LADO_TESELA m de lado, recorridas en orden de Hilbert para que las
 * teselas vecinas queden seguidas en el índice), sin copiar ni mover un solo vértice: la malla, sus atributos y su memoria
 * son los mismos y no puede haber costuras. Antes de cada dibujo (`actualizar`, desde `escena.onBeforeRender`) se prueba la
 * caja de cada tesela contra el cono de la cámara y la malla dibuja solo los tramos del índice que caen dentro, como grupos
 * de un material compartido (`material = [material]`). Los tramos vecinos se unen si el hueco entre ellos es pequeño y
 * nunca pasan de MAX_TRAMOS por malla, para no cambiar triángulos por llamadas de dibujo. En la vista general todo cae
 * dentro y queda un solo tramo: la misma llamada de antes.
 */
export const LADO_TESELA = 500;
/** llamadas de dibujo como máximo por cinta */
export const MAX_TRAMOS = 3;
/** un hueco de menos triángulos que esto (o del 2 % de la cinta) se dibuja con sus vecinos en vez de partir el tramo */
const HUECO_MIN = 15000;

interface Tesela { inicio: number; cuenta: number; caja: THREE.Box3; }
interface Teselada { malla: THREE.Mesh; teselas: Tesela[]; total: number; hueco: number; }

/** Posición de la celda (x, y) en la curva de Hilbert de un cuadrado de n × n (n potencia de 2). */
function hilbert(n: number, x: number, y: number): number {
  let d = 0;
  for (let s = n >> 1; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
      const t = x; x = y; y = t;
    }
  }
  return d;
}

export class TeselasCintas {
  private lista: Teselada[] = [];
  private readonly cono = new THREE.Frustum();
  private readonly vista = new THREE.Matrix4();
  private readonly ultima = new THREE.Matrix4();
  private sucio = true;

  /**
   * Reordena el índice de la malla por tesela y le deja un material de un solo elemento (el mismo objeto) para dibujarla
   * por grupos. La malla debe estar en el origen (las capas lo están) y tener índice. Devuelve la misma malla.
   */
  teselar<T extends THREE.Mesh | null | undefined>(malla: T): T {
    for (const _ of this.pasos(malla)) { /* de un tirón */ }
    return malla;
  }

  /** T46: lo mismo por tramos: cede el hilo (`ceder`) cada cierto número de triángulos. En el teléfono las cintas de ríos eran 1 s de una tarea. */
  async teselarPorTramos<T extends THREE.Mesh | null | undefined>(malla: T, ceder: () => Promise<void>): Promise<T> {
    for (const _ of this.pasos(malla)) await ceder();
    return malla;
  }

  /** El trabajo de `teselar`, con un `yield` en cada punto donde se puede ceder el hilo. */
  private *pasos(malla: THREE.Mesh | null | undefined): Generator<void> {
    if (!malla) return;
    const geo = malla.geometry as THREE.BufferGeometry, indice = geo.index;
    if (!indice || Array.isArray(malla.material)) return;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute, p = pos.array as ArrayLike<number>;
    const idx = indice.array as Uint16Array | Uint32Array, nt = Math.floor(idx.length / 3);
    if (nt < 2) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let v = 0; v < pos.count; v++) { if (!(v & 0xffff)) yield; const x = p[v * 3], z = p[v * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const nx = Math.max(1, Math.ceil((x1 - x0) / LADO_TESELA)), nz = Math.max(1, Math.ceil((z1 - z0) / LADO_TESELA));
    let n = 1;
    while (n < Math.max(nx, nz)) n <<= 1;
    // tesela de cada triángulo por su centro; orden estable dentro de cada tesela (la superposición dentro de ella no cambia)
    const clave = new Uint32Array(nt), conteo = new Uint32Array(n * n + 1);
    for (let t = 0; t < nt; t++) {
      if (!(t & 0x7fff)) yield;
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const cx = Math.min(nx - 1, Math.max(0, Math.floor(((p[a] + p[b] + p[c]) / 3 - x0) / LADO_TESELA)));
      const cz = Math.min(nz - 1, Math.max(0, Math.floor(((p[a + 2] + p[b + 2] + p[c + 2]) / 3 - z0) / LADO_TESELA)));
      const k = hilbert(n, cx, cz);
      clave[t] = k;
      conteo[k + 1]++;
    }
    for (let k = 0; k < n * n; k++) conteo[k + 1] += conteo[k];
    const lugar = conteo.slice(0, n * n), nuevo = new (idx.constructor as Uint32ArrayConstructor)(idx.length);
    for (let t = 0; t < nt; t++) {
      if (!(t & 0x7fff)) yield;
      const d = lugar[clave[t]]++ * 3;
      nuevo[d] = idx[t * 3]; nuevo[d + 1] = idx[t * 3 + 1]; nuevo[d + 2] = idx[t * 3 + 2];
    }
    const teselas: Tesela[] = [], punto = new THREE.Vector3();
    for (let k = 0; k < n * n; k++) {
      if (!(k & 0x3f)) yield;
      const ini = conteo[k], fin = conteo[k + 1];
      if (fin === ini) continue;
      // caja exacta de sus triángulos (los que cruzan el borde de la tesela la agrandan: nunca se descarta algo visible)
      const caja = new THREE.Box3();
      for (let q = ini * 3; q < fin * 3; q++) { const v = nuevo[q] * 3; caja.expandByPoint(punto.set(p[v], p[v + 1], p[v + 2])); }
      teselas.push({ inicio: ini * 3, cuenta: (fin - ini) * 3, caja });
    }
    geo.setIndex(new THREE.BufferAttribute(nuevo, 1));
    geo.clearGroups();
    geo.addGroup(0, nuevo.length, 0);
    malla.material = [malla.material];
    this.lista.push({ malla, teselas, total: nuevo.length, hueco: Math.max(HUECO_MIN * 3, nuevo.length * 0.02) });
    this.sucio = true;
  }

  /** Deja en cada cinta solo los tramos del índice cuyas teselas ve la cámara. Barato si la cámara no se movió. */
  actualizar(cam: THREE.Camera): void {
    this.vista.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (!this.sucio && this.vista.equals(this.ultima)) return;
    this.ultima.copy(this.vista);
    this.sucio = false;
    this.cono.setFromProjectionMatrix(this.vista);
    for (const c of this.lista) {
      const tramos: [number, number][] = [];       // [inicio, fin) en el índice
      for (const t of c.teselas) {
        if (!this.cono.intersectsBox(t.caja)) continue;
        const ultimo = tramos[tramos.length - 1];
        if (ultimo && t.inicio - ultimo[1] <= c.hueco) ultimo[1] = t.inicio + t.cuenta;
        else tramos.push([t.inicio, t.inicio + t.cuenta]);
      }
      // demasiados tramos: se unen los separados por el hueco más chico
      while (tramos.length > MAX_TRAMOS) {
        let mejor = 1;
        for (let i = 2; i < tramos.length; i++) if (tramos[i][0] - tramos[i - 1][1] < tramos[mejor][0] - tramos[mejor - 1][1]) mejor = i;
        tramos[mejor - 1][1] = tramos[mejor][1];
        tramos.splice(mejor, 1);
      }
      const geo = c.malla.geometry;
      geo.clearGroups();
      for (const [a, b] of tramos) geo.addGroup(a, b - a, 0);
    }
  }

  /** Triángulos que la malla dibuja ahora (null si no es una cinta teselada). */
  triangulosAhora(malla: THREE.Object3D): number | null {
    if (!this.lista.some(c => c.malla === malla)) return null;
    return (malla as THREE.Mesh).geometry.groups.reduce((s, g) => s + g.count, 0) / 3;
  }

  /** Olvida las mallas (la escena las suelta aparte). */
  liberar(): void {
    this.lista = [];
    this.sucio = true;
  }
}
