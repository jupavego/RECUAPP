// Cauces precalculados del mapa 3D (T37): agrega a public/data/mapa3d/cauces-<id>.json la clave «p» con lo que antes se
// calculaba al cargar (~2,5 s): cuánto se corre cada borde del agua y de la orilla para no montarse en una vía a nivel, y qué
// tramo de vía fija el techo de cada vértice del agua, la orilla y el halo (el agua baja bajo la calzada y los puentes).
// Es solo planta: las alturas se evalúan en el navegador con la rasante y el relieve tal como quedan. El cálculo vive en
// src/app/features/mapa3d/utils/cauces-cintas.ts (el mismo módulo que usa el componente), que se compila aquí con esbuild.
//
// ORDEN: corre DESPUÉS de generar_cauces.py y de la cadena de la malla vial que reescribe rasante-<id>.json
// (asentar_vias_edificios → tallar_corredores → asentar_vias_edificios … → generar_calzada → binarizar_rasante_calzada.mjs;
// este lee el JSON y el mapa el .bin, que dicen lo mismo: T9). Si cambian los cauces, la rasante (en planta)
// o el recuadro del relieve sin volver a correr este script, el mapa lo detecta (huellas), avisa en la consola y hace el
// cálculo completo de antes: se ve igual, pero tarda ~2,5 s más.
//
// Uso:  node scripts/precalcular_cauces.mjs [id_municipio=49]      (~5 s, un proceso, <300 MB)
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ID = process.argv[2] ?? '49';
const DATOS = resolve(RAIZ, 'public/data/mapa3d');
// mismas constantes que mapa3d.component.ts (si no casan, la huella de la planta lo delata y el mapa no usa el precálculo)
const FACTOR_ANCHO_CAUCE = 2.2, ANCHO_MIN_CAUCE = 6, PASO_CAUCE = 6, COLUMNAS_CAUCE = 7, EXAGERACION = 1.6;

const paquete = await build({
  stdin: {
    contents: `export * from './utils/cauces-cintas'; export { Rasante } from './utils/rasante';`,
    resolveDir: resolve(RAIZ, 'src/app/features/mapa3d'), loader: 'ts',
  },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(paquete.outputFiles[0].text).toString('base64'));

const leer = n => JSON.parse(readFileSync(resolve(DATOS, n), 'utf8'));
const relieve = leer(`relieve-${ID}.json`), rasante = leer(`rasante-${ID}.json`);
const ruta = resolve(DATOS, `cauces-${ID}.json`), cauces = JSON.parse(readFileSync(ruta, 'utf8'));
const [o, s, e, n] = relieve.bbox;
const lat0 = (s + n) / 2;
const proy = { lon0: (o + e) / 2, lat0, mLon: 111320 * Math.cos(lat0 * Math.PI / 180), mLat: 110574, bbox: relieve.bbox };

const t0 = performance.now();
const ras = new m.Rasante(rasante, lon => (lon - proy.lon0) * proy.mLon, lat => -(lat - proy.lat0) * proy.mLat, EXAGERACION);
const agua = m.cintaAgua(cauces, proy, ancho => Math.max(ANCHO_MIN_CAUCE, ancho * FACTOR_ANCHO_CAUCE), PASO_CAUCE);
const p = m.precalcular(ras, agua, COLUMNAS_CAUCE);
delete cauces.p;
cauces.p = p;
const texto = JSON.stringify(cauces);
writeFileSync(ruta, texto);
const tam = k => p[k].length;
console.log(`cauces-${ID}.json: ${p.filas} filas, ${(performance.now() - t0) / 1000 | 0} s; enteros: am ${tam('am')} · at ${tam('at')} · bm ${tam('bm')} · `
  + `da ${tam('da')} · db ${tam('db')} · dh ${tam('dh')}; archivo ${(texto.length / 1024).toFixed(0)} KB`);
