/** Planta real de un edificio: rectángulo de `ancho` × `fondo` (m) girado `yaw` alrededor de su centro. */
export interface Planta { ancho: number; fondo: number; yaw: number }

/** Lo que choca de un equipamiento: su planta si se conoce; si no, el círculo que lo envuelve. */
export interface Obstaculo { x: number; z: number; r: number; planta?: Planta }

/** Distancia (m) de un punto al obstáculo, negativa adentro, y hacia dónde queda la salida más corta (vector unitario). */
export function salidaDe(o: Obstaculo, x: number, z: number): { d: number; ux: number; uz: number } {
  const dx = x - o.x, dz = z - o.z;
  if (!o.planta) {
    const l = Math.hypot(dx, dz);
    return l < 1e-3 ? { d: -o.r, ux: 1, uz: 0 } : { d: l - o.r, ux: dx / l, uz: dz / l };
  }
  const { ancho, fondo, yaw } = o.planta, co = Math.cos(yaw), si = Math.sin(yaw);
  const lx = dx * co - dz * si, lz = dx * si + dz * co;
  const a = Math.abs(lx) - ancho / 2, b = Math.abs(lz) - fondo / 2;
  let vx: number, vz: number, d: number;
  if (a > 0 && b > 0) { d = Math.hypot(a, b); vx = a / d * Math.sign(lx); vz = b / d * Math.sign(lz); }      // frente a una esquina
  else if (a >= b) { d = a; vx = lx < 0 ? -1 : 1; vz = 0; }
  else { d = b; vx = 0; vz = lz < 0 ? -1 : 1; }
  return { d, ux: vx * co + vz * si, uz: -vx * si + vz * co };
}
