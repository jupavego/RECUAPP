// T9 · Rasante y calzada del mapa 3D en binario: public/data/mapa3d/rasante-<id>.json y calzada-<id>.json →
// rasante-<id>.bin y calzada-<id>.bin (formato en src/app/features/mapa3d/utils/vias-binario.ts, que se compila aquí con
// esbuild: el mismo código codifica y decodifica). SIN PÉRDIDA: tras escribir, decodifica los .bin y los compara entero a
// entero con los JSON; si algo no casa, falla. El mapa pide los .bin y, si faltan o el navegador no tiene
// DecompressionStream, cae a los JSON (avisa en la consola). Los JSON siguen siendo la fuente: los escriben los scripts de la
// malla vial y los leen precalcular_cauces.mjs y generar_calzada.py.
//
// ORDEN de los datos de la malla vial (este va justo después de generar_calzada; los precálculos van al final):
//     (nivelar_plataformas) → asentar_vias_edificios → tallar_corredores → asentar_vias_edificios → red_vial_estado
//     → ordenar_viviendas → generar_cercas → corregir_pisos_imposibles → aplicar_pisos_locales
//     → generar_calzada → binarizar_rasante_calzada.mjs (este) → precalcular_cauces.mjs → precalcular_sin_industrias.py
// Cualquier script que reescriba rasante-<id>.json o calzada-<id>.json obliga a correr este. El «prebuild» lo corre con
// --comprobar: si los .bin no dicen lo mismo que los JSON, el build falla con el aviso.
//
// Uso:  node scripts/binarizar_rasante_calzada.mjs [id_municipio=49] [--comprobar]      (~3 s, un proceso, <500 MB)
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const COMPROBAR = args.includes('--comprobar');
const ID = args.find(a => !a.startsWith('--')) ?? '49';
const DATOS = resolve(RAIZ, 'public/data/mapa3d');

const paquete = await build({
  stdin: { contents: `export * from './utils/vias-binario';`, resolveDir: resolve(RAIZ, 'src/app/features/mapa3d'), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning',
});
const b = await import('data:text/javascript;base64,' + Buffer.from(paquete.outputFiles[0].text).toString('base64'));

const leer = n => JSON.parse(readFileSync(resolve(DATOS, n), 'utf8'));
// gzip con el byte del sistema operativo fijo (0xff, «desconocido»): el mismo archivo en Windows y en Linux
const gzip = u => { const g = zlib.gzipSync(u, { level: 9 }); g[9] = 0xff; return new Uint8Array(g); };
const gunzip = u => new Uint8Array(zlib.gunzipSync(u));

/** Compara dos estructuras de enteros (arrays, Int32Array, objetos, null) sin tolerancia; devuelve la primera diferencia. */
function diferencia(a, b, ruta = '') {
  const esLista = x => Array.isArray(x) || ArrayBuffer.isView(x);
  if (esLista(a) || esLista(b)) {
    if (!esLista(a) || !esLista(b)) return `${ruta}: uno es lista y el otro no`;
    if (a.length !== b.length) return `${ruta}: largo ${a.length} ≠ ${b.length}`;
    for (let i = 0; i < a.length; i++) { const d = diferencia(a[i], b[i], `${ruta}[${i}]`); if (d) return d; }
    return null;
  }
  if (a && typeof a === 'object' && b && typeof b === 'object') {
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    if (ka.join() !== kb.join()) return `${ruta}: claves ${ka} ≠ ${kb}`;
    for (const k of ka) { const d = diferencia(a[k], b[k], `${ruta}.${k}`); if (d) return d; }
    return null;
  }
  return a === b ? null : `${ruta}: ${a} ≠ ${b}`;
}

const ab = u => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
const leerRasante = archivo => b.decodificarRasante(gunzip(b.bloquesDe(ab(archivo), 'R')[0]));
const leerCalzada = archivo => {
  const [c, p] = b.bloquesDe(ab(archivo), 'C');
  return b.decodificarPoligonos(gunzip(p), b.decodificarCortes(gunzip(c)));
};
const kb = n => `${(n / 1024).toFixed(0)} KB`;
const pesos = u => `${kb(u.length)} (gzip ${kb(zlib.gzipSync(u, { level: 9 }).length)}, brotli ${kb(zlib.brotliCompressSync(u).length)})`;

let fallos = 0;
for (const [nombre, tipo, codificar, decodificar] of [
  ['rasante', 'R', d => [b.codificarRasante(d)], leerRasante],
  ['calzada', 'C', d => b.codificarCalzada(d), leerCalzada],
]) {
  const rutaJson = resolve(DATOS, `${nombre}-${ID}.json`), rutaBin = resolve(DATOS, `${nombre}-${ID}.bin`);
  const json = leer(`${nombre}-${ID}.json`);
  if (!COMPROBAR) {
    const archivo = b.armarArchivo(tipo, codificar(json).map(gzip));
    writeFileSync(rutaBin, archivo);
  }
  if (!existsSync(rutaBin)) {
    console.error(`FALTA ${nombre}-${ID}.bin: corre «node scripts/binarizar_rasante_calzada.mjs ${ID}»`);
    fallos++; continue;
  }
  const bin = readFileSync(rutaBin);
  let d;
  try { d = diferencia(json, decodificar(bin)); } catch (e) { d = String(e?.message ?? e); }
  if (d) {
    console.error(`${nombre}-${ID}.bin NO dice lo mismo que ${nombre}-${ID}.json (${d}): corre «node scripts/binarizar_rasante_calzada.mjs ${ID}»`);
    fallos++; continue;
  }
  console.log(`${nombre}-${ID}.bin = ${nombre}-${ID}.json (sin pérdida)` + (COMPROBAR ? '' : `: JSON ${pesos(readFileSync(rutaJson))} → bin ${kb(bin.length)}`));
}
process.exit(fallos ? 1 : 0);
