/**
 * Cantera de Girardota (junto a la Planta Corona): un parche fino del relieve con bancos escalonados.
 *
 * La malla del mapa es de 25 m: un banco de cantera (7 m de alto, taludes de 2-3 m) no cabe. El parche tiene celdas de 2,5 m,
 * cubre un rectángulo alineado con la malla base y guarda solo el DESNIVEL respecto a ella (m reales, ya sin exagerar): en el
 * borde del rectángulo vale 0, así empalma con el terreno y sigue cualquier nivelación posterior. Se genera con
 * `scripts/generar_cantera.py` (public/data/mapa3d/cantera-49.json).
 */

export interface DatosCantera {
  /** [oeste, sur, este, norte] del rectángulo, alineado con nodos de la malla base. */
  bbox: [number, number, number, number];
  /** Celdas de la malla base que cubre (índices de columna y fila; el mapa deja ese hueco en el terreno). */
  i0: number; j0: number; i1: number; j1: number;
  /** Celdas del parche por celda de la malla base. */
  f: number;
  nx: number; ny: number;
  /** Desnivel en dm (int16 little-endian, base64), fila 0 = norte. */
  dm: string;
  agua: { nivel: number; poligono: [number, number][] };
  /** Contornos de lo alterado (foso, corte y plataforma): ahí no se siembran árboles. */
  alterada: [number, number][][];
}

export class Cantera {
  /** Desnivel (m reales) de cada nodo del parche. */
  readonly desn: Float32Array;
  readonly nx: number;
  readonly ny: number;
  readonly bbox: [number, number, number, number];

  constructor(readonly datos: DatosCantera) {
    const bin = atob(datos.dm);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dm = new Int16Array(bytes.buffer);
    this.desn = Float32Array.from(dm, v => v / 10);
    this.nx = datos.nx;
    this.ny = datos.ny;
    this.bbox = datos.bbox;
  }

  /** ¿Cae el punto dentro del rectángulo del parche? */
  contiene(lon: number, lat: number): boolean {
    const [o, s, e, n] = this.bbox;
    return lon >= o && lon <= e && lat >= s && lat <= n;
  }

  /** Desnivel (m reales, bilineal) en un punto: 0 fuera del rectángulo. */
  desnivel(lon: number, lat: number): number {
    // sin desestructurar: se consulta en cada cuadro (niebla, alturaEn) y la desestructuración reservaba memoria
    const bb = this.bbox, o = bb[0], s = bb[1], e = bb[2], n = bb[3];
    if (lon < o || lon > e || lat < s || lat > n) return 0;
    const fx = (lon - o) / (e - o) * (this.nx - 1), fy = (n - lat) / (n - s) * (this.ny - 1);
    const x0 = Math.min(Math.floor(fx), this.nx - 2), y0 = Math.min(Math.floor(fy), this.ny - 2);
    const tx = fx - x0, ty = fy - y0, d = this.desn, w = this.nx;
    return d[y0 * w + x0] * (1 - tx) * (1 - ty) + d[y0 * w + x0 + 1] * tx * (1 - ty)
      + d[(y0 + 1) * w + x0] * (1 - tx) * ty + d[(y0 + 1) * w + x0 + 1] * tx * ty;
  }

  /** ¿La celda (i, j) de la malla base queda dentro del hueco que ocupa el parche? */
  hueco(i: number, j: number, paso = 1): boolean {
    const { i0, i1, j0, j1 } = this.datos;
    return i >= i0 && i + paso <= i1 && j >= j0 && j + paso <= j1;
  }
}
