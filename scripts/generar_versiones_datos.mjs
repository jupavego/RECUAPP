// T11 · Huella de contenido de cada archivo de public/data, para pedirlos como data/x.json?v=<huella> y que el
// navegador los guarde un año sin volver a preguntar (Cache-Control immutable en vercel.json y public/_headers).
// Si un archivo cambia, cambia solo su huella: solo ese archivo se vuelve a descargar.
//
// Escribe src/app/core/datos/versiones-datos.generado.ts. Corre solo en el «prebuild» (antes de cada npm run build);
// a mano: node scripts/generar_versiones_datos.mjs. Con --comprobar no escribe: sale con código 1 si está desactualizado.
// Los archivos que angular.json deja fuera del build («ignore» de los assets) no entran.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const publico = join(raiz, 'public');
const destino = join(raiz, 'src/app/core/datos/versiones-datos.generado.ts');
const LARGO = 10; // caracteres hexadecimales de la huella (40 bits: sin choques en unos cientos de archivos)

// Lo que el build de producción no copia (angular.json → build.options.assets[].ignore), como expresiones regulares.
const angular = JSON.parse(readFileSync(join(raiz, 'angular.json'), 'utf8'));
const ignorar = Object.values(angular.projects)
  .flatMap(p => p.architect?.build?.options?.assets ?? [])
  .filter(a => typeof a === 'object' && a.input === 'public')
  .flatMap(a => a.ignore ?? [])
  .map(g => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]').replace(/\u0000/g, '.*') + '$'));

function recorrer(carpeta) {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap(e => {
    const ruta = join(carpeta, e.name);
    return e.isDirectory() ? recorrer(ruta) : [ruta];
  });
}

const huella = buf => createHash('sha256').update(buf).digest('hex').slice(0, LARGO);
// Los archivos de texto se leen con saltos LF: con core.autocrlf=true, Windows los deja
// en CRLF y la huella cambiaría según la carpeta aunque el contenido sea el mismo.
const TEXTO = /\.(json|geojson|csv|txt|svg|xml|md|html|css|js|mjs)$/i;
const leer = ruta => TEXTO.test(ruta)
  ? Buffer.from(readFileSync(ruta, 'latin1').replace(/\r\n/g, '\n'), 'latin1')
  : readFileSync(ruta);
const archivos = new Map(); // 'data/…' → huella
for (const ruta of recorrer(join(publico, 'data'))) {
  const rel = relative(publico, ruta).split(sep).join('/');
  if (ignorar.some(r => r.test(rel))) continue;
  // T41: los GLB de las teselas ya llevan la huella de su contenido en el nombre y se piden con la del tileset
  // (capas/teselas3d.ts): no entran al manifiesto, que va en el paquete principal (serían cientos de líneas).
  // Salvo arboles.glb (los modelos compartidos): su nombre es fijo y lo distingue la huella
  if (/^data\/mapa3d\/teselas\/n\d.*\.glb$/.test(rel)) continue;
  // T43: lo mismo la pirámide de la ortofoto; la huella de cada archivo va en su indice.json, que sí entra
  if (/^data\/mapa3d\/ortofoto\/\d+\/.*\.(jpg|webp)$/.test(rel)) continue;
  archivos.set(rel, huella(leer(ruta)));
}
const claves = [...archivos.keys()].sort();

// Carpetas: una huella del conjunto, para direcciones con plantilla que piden muchos archivos
// (los glifos de MapLibre: data/mapa/base/glifos/{fontstack}/{range}.pbf).
const carpetas = new Map();
for (const k of claves) {
  for (let i = k.indexOf('/'); i > 0; i = k.indexOf('/', i + 1)) {
    const c = k.slice(0, i + 1);
    carpetas.set(c, (carpetas.get(c) ?? '') + k + ':' + archivos.get(k) + '\n');
  }
}

const linea = (k, v) => `  ${JSON.stringify(k)}: '${v}',`;
const texto = [
  '// GENERADO por scripts/generar_versiones_datos.mjs (prebuild). No editar a mano: corre',
  '// «node scripts/generar_versiones_datos.mjs» tras cambiar algo en public/data (o deja que lo haga npm run build).',
  '// Huella (sha256, 10 hex) del contenido de cada archivo de public/data; las claves que terminan en «/» son carpetas',
  '// (huella del conjunto). La usa core/datos/url-datos.ts para pedir data/x?v=<huella> (caché immutable, T11).',
  '',
  'export const VERSIONES_DATOS: Readonly<Record<string, string>> = {',
  ...claves.map(k => linea(k, archivos.get(k))),
  ...[...carpetas.keys()].sort().map(c => linea(c, huella(carpetas.get(c)))),
  '};',
  '',
].join('\n');

// sin \r: con core.autocrlf el archivo puede salir de git con CRLF y no por eso está desactualizado
const actual = existsSync(destino) ? readFileSync(destino, 'utf8').replace(/\r\n/g, '\n') : '';
if (process.argv.includes('--comprobar')) {
  if (actual !== texto) {
    console.error('versiones-datos.generado.ts está desactualizado: corre node scripts/generar_versiones_datos.mjs');
    process.exit(1);
  }
  console.log(`versiones de datos al día (${claves.length} archivos)`);
} else {
  if (actual !== texto) writeFileSync(destino, texto);
  console.log(`versiones de datos: ${claves.length} archivos, ${carpetas.size} carpetas${actual === texto ? ' (sin cambios)' : ''}`);
}
