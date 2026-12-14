// T9 · Huella numérica de la geometría que sale de la rasante y la calzada, leídas del JSON y del .bin.
// Usa el MISMO código del mapa (compilado con esbuild): Rasante, plantas/mallas de la calzada, el precálculo de cauces (T37)
// y la parte «calzada» de la firma de industrias (T38). Tolerancia 0: imprime las huellas y sale con 1 si algo difiere.
// Uso: node entregables/linea-base-mapas/t9-binarios/huellas.mjs [salida.json]     (~1 min, un proceso, ~1,5 GB)
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const DATOS = resolve(RAIZ, 'public/data/mapa3d');
const FACTOR_ANCHO_CAUCE = 2.2, ANCHO_MIN_CAUCE = 6, PASO_CAUCE = 6, COLUMNAS_CAUCE = 7, EXAGERACION = 1.6;

const paquete = await build({
  stdin: {
    contents: `export * from './utils/cauces-cintas'; export { Rasante } from './utils/rasante'; export * from './utils/calzada';
      export * from './utils/vias-binario'; export { Firma } from './utils/sin-industrias';`,
    resolveDir: resolve(RAIZ, 'src/app/features/mapa3d'), loader: 'ts',
  },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(paquete.outputFiles[0].text).toString('base64'));

const leer = n => JSON.parse(readFileSync(resolve(DATOS, n), 'utf8'));
const relieve = leer('relieve-49.json'), cauces = leer('cauces-49.json'), catastro = leer('catastro-ordenado-49.json');
const [o, s, e, n] = relieve.bbox, lat0 = (s + n) / 2;
const proy = { lon0: (o + e) / 2, lat0, mLon: 111320 * Math.cos(lat0 * Math.PI / 180), mLat: 110574, bbox: relieve.bbox };
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const gunzip = u => new Uint8Array(zlib.gunzipSync(u));

const fuentes = {
  json: () => ({ rasante: leer('rasante-49.json'), calzada: leer('calzada-49.json') }),
  bin: () => {
    const r = ab(readFileSync(resolve(DATOS, 'rasante-49.bin'))), c = ab(readFileSync(resolve(DATOS, 'calzada-49.bin')));
    const [bc, bp] = m.bloquesDe(c, 'C');
    return { rasante: m.decodificarRasante(gunzip(m.bloquesDe(r, 'R')[0])), calzada: m.decodificarPoligonos(gunzip(bp), m.decodificarCortes(gunzip(bc))) };
  },
};

const hasta = g => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };
const res = {};
for (const [nombre, f] of Object.entries(fuentes)) {
  const t0 = performance.now(), { rasante, calzada } = f();
  const ras = new m.Rasante(rasante, lon => (lon - proy.lon0) * proy.mLon, lat => -(lat - proy.lat0) * proy.mLat, EXAGERACION);
  const fr = new m.Firma().num(ras.tramos.length);
  for (const t of ras.tramos) {
    for (const k of ['x', 'z', 'lon', 'lat', 'wa', 'wb', 'aa', 'ab', 'ya', 'yb', 'yaa', 'yab']) fr.lista(t[k]);
    for (const k of ['clase', 'puente', 'capa', 'carriles', 'sentido', 'superficie', 'vmax', 'anden', 'tipo', 'levante']) fr.num(t[k]);
  }
  // T38: la parte «calzada» de firmaSinIndustrias (mapa3d.component.ts)
  const fc = new m.Firma().num(1);
  for (const t of ras.tramos) fc.lista(t.x).lista(t.z).lista(t.wa).lista(t.wb);
  // mallas de la unión (lo que devuelve el hilo de la calzada)
  const mallas = hasta(m.mallas(hasta(m.plantas(calzada, proy)), ras));
  const fm = {};
  for (const [g, x] of Object.entries(mallas)) fm[g] = `${x.pos.length / 3} vértices · ` + new m.Firma().lista(x.pos).lista(x.idx).texto();
  // T37: precálculo de cauces con esta rasante
  const agua = m.cintaAgua(cauces, proy, a => Math.max(ANCHO_MIN_CAUCE, a * FACTOR_ANCHO_CAUCE), PASO_CAUCE);
  const p = m.precalcular(ras, agua, COLUMNAS_CAUCE);
  res[nombre] = {
    rasante: fr.texto(), huellaRasante: m.huellaRasante(ras), cortes: new m.Firma().lista(calzada.cortes.flatMap(c => c ?? [-1, -1])).texto(),
    mallas: fm, caucesPrecalculo: JSON.stringify(p) === JSON.stringify(cauces.p) ? 'igual al de cauces-49.json' : 'DISTINTO de cauces-49.json',
    caucesValido: m.precalculoValido(cauces.p, agua, ras) ?? 'válido',
    firmaCalzadaT38: fc.texto(), firmaCalzadaGuardada: catastro.q.firma.calzada,
    segundos: Math.round(performance.now() - t0) / 1000,
  };
  console.log(nombre, JSON.stringify(res[nombre], null, 1));
}
const quitar = ({ segundos, ...r }) => JSON.stringify(r);
const iguales = quitar(res.json) === quitar(res.bin);
const al_dia = res.bin.firmaCalzadaT38 === res.bin.firmaCalzadaGuardada && res.bin.caucesValido === 'válido' && res.bin.caucesPrecalculo.startsWith('igual');
console.log(`JSON y binario: ${iguales ? 'IDÉNTICOS' : 'DISTINTOS'}; precálculos T37/T38: ${al_dia ? 'al día' : 'DESACTUALIZADOS'}`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ fecha: new Date().toISOString(), iguales, precalculos_al_dia: al_dia, ...res }, null, 1));
process.exit(iguales && al_dia ? 0 : 1);
