// T43 · Relieve y ortofoto por niveles: escribe public/data/mapa3d/relieve-<id>.bin (formato en
// src/app/features/mapa3d/utils/relieve-binario.ts) a partir de relieve-<id>.json, sin perder nada, y comprueba que la
// pirámide de la ortofoto (scripts/generar_ortofoto_niveles.py) sea la de la ortofoto actual.
//
// Cualquier script que reescriba relieve-<id>.json (nivelar_plataformas, generar_cantera, tallar_corredores) obliga a
// correr este; cualquiera que reescriba ortofoto-<id>.jpg, el de Python. El «prebuild» lo corre con --comprobar: si algo
// no casa, el build falla con el aviso.
//
// Uso:  node scripts/niveles_relieve.mjs [id_municipio=49] [--comprobar]      (~2 s, un proceso)
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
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
  stdin: { contents: `export * from './utils/relieve-binario';`, resolveDir: resolve(RAIZ, 'src/app/features/mapa3d'), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning',
});
const b = await import(`data:text/javascript;base64,${Buffer.from(paquete.outputFiles[0].text).toString('base64')}`);

const json = JSON.parse(readFileSync(resolve(DATOS, `relieve-${ID}.json`), 'utf8'));
const crudo = Buffer.from(json.dm, 'base64');
const alturas = new Int16Array(crudo.buffer.slice(crudo.byteOffset, crudo.byteOffset + crudo.length));
const rutaBin = resolve(DATOS, `relieve-${ID}.bin`);
let fallos = 0;
const fallar = m => { console.error(m); fallos++; };

if (!COMPROBAR) writeFileSync(rutaBin, zlib.gzipSync(b.codificarRelieve(json, alturas), { level: 9 }));

if (!existsSync(rutaBin)) fallar(`FALTA relieve-${ID}.bin: corre «node scripts/niveles_relieve.mjs ${ID}»`);
else {
  const r = b.decodificarRelieve(new Uint8Array(zlib.gunzipSync(readFileSync(rutaBin))));
  const igual = ['nx', 'ny', 'min', 'max'].every(k => r[k] === json[k]) && r.bbox.join() === json.bbox.join()
    && r.alturas.length === alturas.length && r.alturas.every((v, i) => v === alturas[i]);
  if (!igual) fallar(`relieve-${ID}.bin NO dice lo mismo que relieve-${ID}.json: corre «node scripts/niveles_relieve.mjs ${ID}»`);
  else console.log(`relieve-${ID}.bin = relieve-${ID}.json (sin pérdida): ${(readFileSync(rutaBin).length / 1024).toFixed(0)} KB`);
}

const rutaIndice = resolve(DATOS, `ortofoto/${ID}/indice.json`);
const receta = `corre «python -I scripts/generar_ortofoto_niveles.py ${ID}»`;
if (!existsSync(rutaIndice)) fallar(`FALTA ortofoto/${ID}/indice.json: ${receta}`);
else {
  const indice = JSON.parse(readFileSync(rutaIndice, 'utf8'));
  const huella = ruta => createHash('sha256').update(readFileSync(ruta)).digest('hex').slice(0, 10);
  if (indice.origen !== huella(resolve(DATOS, `ortofoto-${ID}.jpg`))) fallar(`La ortofoto por niveles es de otra ortofoto-${ID}.jpg: ${receta}`);
  const piezas = [indice.base, ...indice.teselas];
  const malas = piezas.filter(p => !existsSync(resolve(DATOS, `ortofoto/${ID}/${p.archivo}`)) || huella(resolve(DATOS, `ortofoto/${ID}/${p.archivo}`)) !== p.huella);
  if (malas.length) fallar(`ortofoto/${ID}: faltan o cambiaron ${malas.length} archivos (${malas[0].archivo}…): ${receta}`);
  else console.log(`ortofoto/${ID}: base y ${indice.teselas.length} teselas de ortofoto-${ID}.jpg`);
}
process.exit(fallos ? 1 : 0);
