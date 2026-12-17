// T43 · Mallado RTIN («Martini», de Vladimir Agafonkin) de una tesela del relieve: triángulos rectángulos que se parten
// por la mitad solo donde el terreno se aparta más que el error permitido. Los vértices son los de la cuadrícula del
// relieve (no se crean nuevos), así que cada nivel de detalle es solo otra lista de índices.
//
// Sin grietas por construcción: el borde de cada tesela conserva todos sus vértices en todos los niveles, de modo que dos
// vecinas de distinto nivel comparten exactamente la misma orilla (no hacen falta faldones).

/** celdas por lado de la tesela (potencia de 2) */
export const LADO = 64;
const PUNTOS = LADO + 1;
const TRIANGULOS = LADO * LADO * 2 - 2;
const CON_HIJOS = TRIANGULOS - LADO * LADO;

/** Extremos de la hipotenusa de cada triángulo del árbol binario (ax, ay, bx, by). */
let coordenadas: Uint16Array | null = null;

function calcularCoordenadas(): Uint16Array {
  const c = new Uint16Array(TRIANGULOS * 4);
  for (let t = 0; t < TRIANGULOS; t++) {
    let id = t + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = LADO; else ax = ay = cy = LADO;
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
      cx = mx; cy = my;
    }
    c.set([ax, ay, bx, by], t * 4);
  }
  return c;
}

/**
 * Error de cada punto: cuánto se aparta el terreno si no se parte ahí. `altura(x, y)` en metros de la escena; `anchas` y
 * `altas` son las celdas que de verdad existen (menos de LADO en las teselas del borde este y sur del relieve).
 * `pesoArriba` cuenta de más lo que la malla gruesa levantaría por encima del terreno, que taparía vías y cauces.
 */
export function erroresRtin(altura: (x: number, y: number) => number, anchas: number, altas: number, pesoArriba: number): Float32Array {
  const c = coordenadas ??= calcularCoordenadas();
  const h = new Float32Array(PUNTOS * PUNTOS), errores = new Float32Array(PUNTOS * PUNTOS);
  for (let y = 0; y <= LADO; y++) for (let x = 0; x <= LADO; x++) h[y * PUNTOS + x] = altura(Math.min(x, anchas), Math.min(y, altas));
  for (let t = TRIANGULOS - 1; t >= 0; t--) {
    const ax = c[t * 4], ay = c[t * 4 + 1], bx = c[t * 4 + 2], by = c[t * 4 + 3];
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx;
    const m = my * PUNTOS + mx;
    const sobra = (h[ay * PUNTOS + ax] + h[by * PUNTOS + bx]) / 2 - h[m];
    let error = sobra > 0 ? sobra * pesoArriba : -sobra;
    if (mx === 0 || my === 0 || mx === anchas || my === altas) error = Infinity;    // la orilla, completa
    if (error > errores[m]) errores[m] = error;
    if (t < CON_HIJOS) {
      errores[m] = Math.max(errores[m], errores[((ay + cy) >> 1) * PUNTOS + ((ax + cx) >> 1)], errores[((by + cy) >> 1) * PUNTOS + ((bx + cx) >> 1)]);
    }
  }
  return errores;
}

/** Índices del nivel con ese error máximo; `vertice(x, y)` da el índice del punto en la cuadrícula completa. */
export function indicesRtin(errores: Float32Array, maximo: number, anchas: number, altas: number, vertice: (x: number, y: number) => number): Uint32Array {
  const salida: number[] = [];
  const partir = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && errores[my * PUNTOS + mx] > maximo) {
      partir(cx, cy, ax, ay, mx, my);
      partir(bx, by, cx, cy, mx, my);
    } else if (ax <= anchas && bx <= anchas && cx <= anchas && ay <= altas && by <= altas && cy <= altas) {
      salida.push(vertice(ax, ay), vertice(bx, by), vertice(cx, cy));
    }
  };
  partir(0, 0, LADO, LADO, LADO, 0);
  partir(LADO, LADO, 0, 0, 0, LADO);
  return Uint32Array.from(salida);
}
