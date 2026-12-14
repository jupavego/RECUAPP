// T9 · Bytes por la red de rasante y calzada: JSON (Vercel lo comprime con brotli o gzip según el navegador) frente al .bin
// (application/octet-stream: Vercel y Cloudflare no lo comprimen; ya viene en gzip). Uso: node .../bytes.mjs [salida.json]
import { readFileSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
const D = new URL('../../../public/data/mapa3d/', import.meta.url);
const out = {};
for (const n of ['rasante', 'calzada']) {
  const j = readFileSync(new URL(`${n}-49.json`, D)), b = readFileSync(new URL(`${n}-49.bin`, D));
  const br = q => zlib.brotliCompressSync(j, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: q } }).length;
  out[n] = { json: j.length, json_gzip6: zlib.gzipSync(j, { level: 6 }).length, json_brotli5: br(5), json_brotli11: br(11), bin: b.length };
}
out.total = Object.fromEntries(Object.keys(out.rasante).map(k => [k, out.rasante[k] + out.calzada[k]]));
console.log(JSON.stringify(out, null, 1));
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
