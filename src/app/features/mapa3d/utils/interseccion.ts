/**
 * Contorno de una intersección (en el plano x, z del modelo) a partir de las vías que llegan: en vez de un disco del ancho de la
 * vía mayor, cada esquina entre dos vías vecinas lleva un bordillo curvo (radio de giro) tangente a los bordes de ambas, y el
 * lado de una vía que sigue derecho no cambia. Sirve para la calzada (semiancho w) y para el andén (semiancho a, con el radio
 * aumentado en lo que el andén sobresale de la calzada).
 */
export interface Brazo {
  /** rumbo de la vía hacia afuera del cruce, atan2(dz, dx) */
  ang: number;
  /** semiancho (m) a ese lado y al otro de su eje */
  w: number;
}

type P = [number, number];

const TAU = Math.PI * 2;
const norm = (a: number): number => ((a % TAU) + TAU) % TAU;
const D_MAX = 12;               // m: tanto como se corre hacia afuera el punto de tangencia de un bordillo
const ANGULO_AGUDO = 0.6;       // rad
const AGUDO_MAX = 14;           // m: hasta dónde se acepta la esquina viva entre dos vías muy juntas
const CORTE_MIN = 3;            // m: largo mínimo de la boca de cada vía

/** Une brazos casi iguales (dos vías encimadas), los ordena por rumbo y deja el semiancho mayor. */
export function limpiarBrazos(b: Brazo[]): Brazo[] {
  const orden = [...b].sort((p, q) => norm(p.ang) - norm(q.ang));
  const out: Brazo[] = [];
  for (const x of orden) {
    const u = out[out.length - 1];
    if (u && norm(x.ang) - norm(u.ang) < 0.18) u.w = Math.max(u.w, x.w);
    else out.push({ ang: norm(x.ang), w: x.w });
  }
  if (out.length > 1 && out[0].ang + TAU - out[out.length - 1].ang < 0.18) { out[0].w = Math.max(out[0].w, out.pop()!.w); }
  return out;
}

/**
 * Contorno cerrado (sin repetir el primer punto) del cruce en (cx, cz) con los brazos dados (ya limpios y ordenados por rumbo),
 * con bordillos de radio `radio`. Con `cortesMin`, la boca de cada brazo queda al menos a esa distancia (así la calzada y la acera
 * de un cruce pueden compartir bocas). Si se pasa `cortesOut`, deja ahí, por brazo, la distancia (m) del centro a la boca de la vía; con `brazoOut`, por punto del contorno, el brazo al que pertenece (los dos de su boca) o -1 si es de una esquina. Con un solo brazo devuelve null (es un fin de vía: media luna).
 */
export function contornoCruce(cx: number, cz: number, brazos: Brazo[], radio: number, cortesOut?: number[], brazoOut?: number[], cortesMin?: number[]): P[] | null {
  const n = brazos.length;
  if (n < 2) return null;
  const u = brazos.map(b => [Math.cos(b.ang), Math.sin(b.ang)] as P);
  const l = u.map(([x, z]) => [-z, x] as P);            // a su izquierda: hacia el brazo siguiente (rumbo creciente)
  type Esquina = { pts: P[]; t1: number; t2: number };
  const esquinas: Esquina[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const fi = norm(brazos[j].ang - brazos[i].ang) || TAU;          // separación hacia el brazo siguiente
    const wi = brazos[i].w, wj = brazos[j].w;
    if (fi < ANGULO_AGUDO) {
      // vías casi encimadas (menos de ~35°): sus bordes se cortan lejos y un bordillo curvo sería una aguja; esquina viva si cae cerca
      const rx = -l[j][0] * wj - l[i][0] * wi, rz = -l[j][1] * wj - l[i][1] * wi;
      const det = -u[i][0] * u[j][1] + u[j][0] * u[i][1];
      const t = (-rx * u[j][1] + u[j][0] * rz) / det;
      if (t > 0 && t <= AGUDO_MAX) {
        const K: P = [cx + l[i][0] * wi + u[i][0] * t, cz + l[i][1] * wi + u[i][1] * t];
        esquinas.push({ pts: [K], t1: t, t2: (K[0] - cx) * u[j][0] + (K[1] - cz) * u[j][1] });
      } else esquinas.push({ pts: [], t1: CORTE_MIN, t2: CORTE_MIN });
    } else if (fi < Math.PI - 0.17) {
      // los bordes se cortan: borde izquierdo de i y derecho de j. P = c + l_i·wi + u_i·t = c − l_j·wj + u_j·s
      const rx = -l[j][0] * wj - l[i][0] * wi, rz = -l[j][1] * wj - l[i][1] * wi;
      const det = -u[i][0] * u[j][1] + u[j][0] * u[i][1];
      const t = (-rx * u[j][1] + u[j][0] * rz) / det;
      const K: P = [cx + l[i][0] * wi + u[i][0] * t, cz + l[i][1] * wi + u[i][1] * t];
      const d = Math.min(D_MAX, radio / Math.tan(fi / 2));
      const R = d * Math.tan(fi / 2);                                  // el radio efectivo si se recortó d
      const bis: P = [u[i][0] + u[j][0], u[i][1] + u[j][1]];
      const lb = Math.hypot(bis[0], bis[1]) || 1;
      const O: P = [K[0] + bis[0] / lb * R / Math.sin(fi / 2), K[1] + bis[1] / lb * R / Math.sin(fi / 2)];
      const T1: P = [K[0] + u[i][0] * d, K[1] + u[i][1] * d], T2: P = [K[0] + u[j][0] * d, K[1] + u[j][1] * d];
      const a1 = Math.atan2(T1[1] - O[1], T1[0] - O[0]), a2 = Math.atan2(T2[1] - O[1], T2[0] - O[0]);
      let da = a2 - a1;
      while (da > Math.PI) da -= TAU;
      while (da < -Math.PI) da += TAU;
      const pts: P[] = [];
      const pasos = Math.max(3, Math.ceil(Math.abs(da) / 0.25));
      for (let s = 0; s <= pasos; s++) { const a = a1 + da * s / pasos; pts.push([O[0] + Math.cos(a) * R, O[1] + Math.sin(a) * R]); }
      esquinas.push({ pts, t1: t + d, t2: ((K[0] - cx) * u[j][0] + (K[1] - cz) * u[j][1]) + d });
    } else {
      // los bordes no se cortan (la vía sigue derecho o hay una vuelta abierta): arco alrededor del centro de borde a borde
      const a0 = brazos[i].ang + Math.PI / 2;
      const ri = wi, rj = wj;
      const pts: P[] = [];
      const span = fi - Math.PI;
      const pasos = Math.max(1, Math.ceil(span / 0.3));
      for (let s = 0; s <= pasos; s++) {
        const a = a0 + (span > 0 ? span * s / pasos : 0), r = ri + (rj - ri) * s / pasos;
        pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
      }
      esquinas.push({ pts, t1: CORTE_MIN, t2: CORTE_MIN });
    }
  }
  const contorno: P[] = [];
  for (let i = 0; i < n; i++) {
    const previa = esquinas[(i + n - 1) % n], actual = esquinas[i];
    const corte = Math.max(CORTE_MIN, previa.t2, actual.t1, cortesMin?.[i] ?? 0);
    const w = brazos[i].w;
    if (cortesOut) cortesOut[i] = corte;
    // boca de la vía i: del borde derecho al izquierdo, a la misma distancia
    contorno.push([cx - l[i][0] * w + u[i][0] * corte, cz - l[i][1] * w + u[i][1] * corte]);
    contorno.push([cx + l[i][0] * w + u[i][0] * corte, cz + l[i][1] * w + u[i][1] * corte]);
    contorno.push(...actual.pts);
    if (brazoOut) { brazoOut.push(i, i); for (let q = 0; q < actual.pts.length; q++) brazoOut.push(-1); }
  }
  return contorno;
}
