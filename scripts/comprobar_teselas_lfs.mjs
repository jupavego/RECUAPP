// T41 · Los GLB del tileset (public/data/mapa3d/teselas/*.glb) van en Git LFS. Si el servidor de compilación clona sin
// LFS (Vercel: Settings › Git › «Git LFS» apagado), quedan los punteros de texto en lugar de los GLB y ?tiles=1 no carga.
// Avisa en el prebuild sin hacer fallar la compilación: el resto del sitio no depende de las teselas.
import { readdirSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const CARPETA = 'public/data/mapa3d/teselas';
if (existsSync(CARPETA)) {
  const glb = readdirSync(CARPETA).filter(n => n.endsWith('.glb'));
  const cabeza = Buffer.alloc(8);
  let punteros = 0;
  for (const n of glb) {
    const fd = openSync(join(CARPETA, n), 'r');
    readSync(fd, cabeza, 0, 8, 0);
    closeSync(fd);
    if (cabeza.toString('latin1').startsWith('version ')) punteros++;
  }
  if (punteros) console.warn(`AVISO: ${punteros} de ${glb.length} teselas son punteros de Git LFS sin descargar: ?tiles=1 no cargará. Activar Git LFS en el despliegue o correr «git lfs pull».`);
  else console.log(`Teselas: ${glb.length} GLB presentes.`);
}
