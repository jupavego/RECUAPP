// Genera public/_headers (formato de Cloudflare Pages) a partir de vercel.json,
// para que el sitio de respaldo sirva exactamente las mismas cabeceras de seguridad.
// vercel.json es la única fuente: si cambias la CSP, cámbiala allí.
// Corre solo antes de cada `npm run build` (script "prebuild").
import { readFileSync, writeFileSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const vercel = JSON.parse(readFileSync(new URL('vercel.json', raiz), 'utf8'));

const lineas = [
  '# Generado por scripts/generar_headers_cloudflare.mjs desde vercel.json. No editar a mano.',
];
for (const regla of vercel.headers ?? []) {
  // Vercel usa "/(.*)" para «todo»; Cloudflare usa "/*".
  const ruta = regla.source === '/(.*)' ? '/*' : regla.source;
  if (ruta.includes('(')) {
    throw new Error(`Ruta de vercel.json sin traducción a Cloudflare: ${regla.source}`);
  }
  lineas.push(ruta);
  for (const { key, value } of regla.headers) {
    const linea = `  ${key}: ${value}`;
    if (linea.length > 2000) throw new Error(`Cabecera ${key} supera 2000 caracteres (límite de Cloudflare)`);
    lineas.push(linea);
  }
}
writeFileSync(new URL('public/_headers', raiz), lineas.join('\n') + '\n');
console.log(`public/_headers: ${(vercel.headers ?? []).length} regla(s) copiadas de vercel.json`);
