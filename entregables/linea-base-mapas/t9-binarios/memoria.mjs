// T9 · Memoria de rasante y calzada en V8, por camino (JSON de antes / .bin), aislada del resto del mapa (cuyo pico de
// ~1,1 GB tapa la diferencia en la medición del navegador). Simula lo que hace el mapa:
//   json: texto de la respuesta → JSON.parse (principal) → structuredClone de rasante + unión (la copia que recibe el hilo)
//   bin:  ArrayBuffer comprimido → descomprimir y decodificar la rasante y los cortes (principal); copia del .bin de la
//         rasante y el de la calzada transferido → decodificar rasante + polígonos (hilo)
// Cada camino en su propio proceso (node --expose-gc .../memoria.mjs json|bin). Pico = máximo de heapUsed + arrayBuffers
// medido tras cada paso sin recolectar; retenido = lo que queda vivo al final tras gc().
// Uso: node entregables/linea-base-mapas/t9-binarios/memoria.mjs [salida.json]   (lanza los dos caminos, 3 veces cada uno)
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const AQUI = fileURLToPath(import.meta.url);
const RAIZ = resolve(dirname(AQUI), '../../..');
const DATOS = resolve(RAIZ, 'public/data/mapa3d');
const modo = process.argv[2];

if (modo !== 'json' && modo !== 'bin') {
  const res = { json: [], bin: [] };
  for (let i = 0; i < 3; i++) for (const m of ['json', 'bin'])
    res[m].push(JSON.parse(execFileSync(process.execPath, ['--expose-gc', AQUI, m], { encoding: 'utf8' })));
  const med = (m, k) => res[m].map(r => r[k]).sort((a, b) => a - b)[1];
  const resumen = Object.fromEntries(['json', 'bin'].map(m => [m, Object.fromEntries(Object.keys(res[m][0]).map(k => [k, med(m, k)]))]));
  console.log(JSON.stringify(resumen, null, 1));
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ medianas: resumen, corridas: res }, null, 1));
  process.exit(0);
}

const paquete = await build({
  stdin: { contents: `export * from './utils/vias-binario';`, resolveDir: resolve(RAIZ, 'src/app/features/mapa3d'), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning',
});
const b = await import('data:text/javascript;base64,' + Buffer.from(paquete.outputFiles[0].text).toString('base64'));
const gunzip = u => new Uint8Array(zlib.gunzipSync(u));
const ab = u => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);

// lo que llega por la red, ya en memoria antes de medir (en el navegador lo tiene la pila de red)
const textos = modo === 'json' ? ['rasante', 'calzada'].map(n => readFileSync(resolve(DATOS, `${n}-49.json`), 'latin1')) : null;
const bins = modo === 'bin' ? ['rasante', 'calzada'].map(n => ab(readFileSync(resolve(DATOS, `${n}-49.bin`)))) : null;
const MB = 2 ** 20;
const uso = () => { const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };
global.gc(); global.gc();
const base = uso();
let pico = 0;
const paso = () => { pico = Math.max(pico, uso() - base); };
const t0 = performance.now();
// cada lado en su función: al volver, lo que no se devuelve queda libre
function lado() {
  if (modo === 'json') {
    // HttpClient: responseText (cadena) y JSON.parse
    let [tr, tc] = textos.map(t => (' ' + t).slice(1)); paso();
    const ras = JSON.parse(tr); paso();
    const cal = JSON.parse(tc); paso();
    tr = tc = null;
    const hilo = structuredClone({ ras, cal }); paso();   // postMessage sin transferencia: copia completa
    return { principal: { ras, cal }, hilo };   // el principal guardaba la unión (calzadaUnion) para el respaldo
  }
  const [r, c] = bins.map(x => x.slice(0)); paso();   // la respuesta de HttpClient (ArrayBuffer)
  const ras = b.decodificarRasante(gunzip(b.bloquesDe(r, 'R')[0])); paso();
  const cortes = b.decodificarCortes(gunzip(b.bloquesDe(c, 'C')[0])); paso();
  const copia = r.slice(0); paso();   // copia del .bin de la rasante para el hilo; el de la calzada se transfiere (c)
  const hilo = (() => {
    const rasH = b.decodificarRasante(gunzip(b.bloquesDe(copia, 'R')[0])); paso();
    const [bc, bp] = b.bloquesDe(c, 'C');
    return { rasH, cal: b.decodificarPoligonos(gunzip(bp), b.decodificarCortes(gunzip(bc))) };
  })(); paso();
  return { principal: { ras, cortes, r }, hilo };
}
let { principal, hilo } = lado();
const ms = performance.now() - t0;
global.gc(); global.gc();
const retenido = uso() - base;
// separar principal / hilo: se suelta el hilo y se vuelve a medir
hilo = null; global.gc(); global.gc();
const soloPrincipal = uso() - base;
console.log(JSON.stringify({ pico_mb: +(pico / MB).toFixed(1), retenido_mb: +(retenido / MB).toFixed(1),
  principal_mb: +(soloPrincipal / MB).toFixed(1), hilo_mb: +((retenido - soloPrincipal) / MB).toFixed(1), ms: Math.round(ms),
  vivos: !!principal }));
