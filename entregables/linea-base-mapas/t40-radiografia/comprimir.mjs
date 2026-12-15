// T40 · Tamaño de cada archivo sin comprimir, en gzip 6 y en brotli 11 (lo que usaría Vercel).
// Uso: node comprimir.mjs <carpeta dist> <archivo1> <archivo2> …   (rutas relativas a la carpeta) → JSON por la salida
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const [base, ...archivos] = process.argv.slice(2);
const res = {};
for (const a of archivos) {
  try {
    const b = readFileSync(join(base, a));
    const comprimible = /\.(json|geojson|js|mjs|css|html|svg|bin|txt)$/.test(a);
    res[a] = {
      bytes: b.length,
      gzip: comprimible ? gzipSync(b, { level: 6 }).length : b.length,
      brotli: comprimible ? brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length : b.length,
    };
  } catch { res[a] = null; }
}
process.stdout.write(JSON.stringify(res, null, 1));
