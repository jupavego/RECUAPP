// T43 · Comprueba con el relieve real que dos teselas vecinas no puedan abrir grietas, sea cual sea su nivel: en todos los
// niveles cada tesela usa TODOS los puntos de su orilla (aristas de una celda), y sus triángulos cubren justo su área, sin
// dejar huecos ni montarse. Usa el mismo src/app/features/mapa3d/utils/rtin.ts del mapa.
// Uso (desde la raíz): node entregables/linea-base-mapas/t43-relieve/comprobar_grietas.mjs
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const paquete = await build({ entryPoints: ['src/app/features/mapa3d/utils/rtin.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { LADO, erroresRtin, indicesRtin } = await import(`data:text/javascript;base64,${Buffer.from(paquete.outputFiles[0].text).toString('base64')}`);
const r = JSON.parse(readFileSync('public/data/mapa3d/relieve-49.json', 'utf8'));
const al = new Int16Array(new Uint8Array(Buffer.from(r.dm, 'base64')).buffer);
const { nx, ny } = r;
const altura = (i, j) => (al[j * nx + i] / 10 - r.min) * 1.6;   // EXAGERACION

let fallos = 0;
const total = {};
for (const maximo of [3, 8]) {
  total[maximo] = 0;
  for (let j0 = 0; j0 < ny - 1; j0 += LADO) {
    for (let i0 = 0; i0 < nx - 1; i0 += LADO) {
      const anchas = Math.min(LADO, nx - 1 - i0), altas = Math.min(LADO, ny - 1 - j0);
      const e = erroresRtin((x, y) => altura(i0 + x, j0 + y), anchas, altas, 3);
      const idx = indicesRtin(e, maximo, anchas, altas, (x, y) => y * (LADO + 1) + x);
      total[maximo] += idx.length / 3;
      const aristas = new Map();
      let area = 0;
      for (let t = 0; t < idx.length; t += 3) {
        const p = [0, 1, 2].map(k => [idx[t + k] % (LADO + 1), Math.floor(idx[t + k] / (LADO + 1))]);
        const doble = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
        if (doble >= 0) fallos++;            // todos con la misma cara hacia arriba y ninguno vacío
        area += -doble / 2;
        for (let k = 0; k < 3; k++) {
          const a = idx[t + k], b = idx[t + (k + 1) % 3], llave = Math.min(a, b) * 65536 + Math.max(a, b);
          aristas.set(llave, (aristas.get(llave) ?? 0) + 1);
        }
      }
      if (area !== anchas * altas) fallos++;
      // las aristas que solo tiene un triángulo son el contorno: deben ser las 2·(anchas+altas) celdas de la orilla
      let orilla = 0;
      for (const [llave, n] of aristas) {
        if (n === 2) continue;
        const [a, b] = [Math.floor(llave / 65536), llave % 65536];
        const p = [a % (LADO + 1), Math.floor(a / (LADO + 1))], q = [b % (LADO + 1), Math.floor(b / (LADO + 1))];
        const enBorde = [0, 1].some(c => p[c] === q[c] && (p[c] === 0 || p[c] === (c ? altas : anchas)));
        if (n !== 1 || !enBorde || Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) !== 1) fallos++;
        orilla++;
      }
      if (orilla !== 2 * (anchas + altas)) fallos++;
    }
  }
}
console.log(`cuadrícula completa: ${(nx - 1) * (ny - 1) * 2} triángulos; nivel de 3 m: ${total[3]}; nivel de 8 m: ${total[8]}`);
console.log(fallos ? `FALLA: ${fallos} problemas` : 'sin grietas: orillas completas y área exacta en todas las teselas y niveles');
process.exit(fallos ? 1 : 0);
