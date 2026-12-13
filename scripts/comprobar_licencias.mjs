// Comprobador de licencias de los mapas de RECUAPP (T33).
//
// Lee el manifiesto public/data/fuentes.json y sale con código 1 si:
//   1. alguna fuente tiene licencia NC (no comercial), ND (sin derivadas) o de Google, o «uso_comercial»: false,
//      y no está en scripts/licencias-excepciones.json (excepciones aprobadas por el usuario, con fecha y motivo);
//   2. una fuente cuya licencia exige atribución (CC BY, CC BY-SA, ODbL, Copernicus, Terrain Tiles…) no trae
//      «atribucion» o no apunta a un «credito» con texto;
//   3. hay archivos en public/data/ sin entrada en el manifiesto;
//   4. src/app/shared/fuentes/creditos.generado.ts no está al día con el manifiesto (huella sha256 distinta);
//   o si el manifiesto está mal formado (licencia que no está en «licencias», «uso_comercial» inválido…).
// Las licencias «desconocido» (por confirmar en T36) salen como advertencia; con --estricto también son fallo.
//
// Corre solo antes de cada `npm run build` (script "prebuild" de package.json), que es lo que ejecutan Vercel
// (buildCommand de vercel.json) y Cloudflare Pages: si falla, no se despliega. Está en Node, sin dependencias,
// para no depender de que haya Python en la máquina de build.
//
// Uso:  node scripts/comprobar_licencias.mjs                 comprueba (advertencias para lo desconocido)
//       node scripts/comprobar_licencias.mjs --estricto      lo desconocido también es fallo (cuando cierre T36)
//       node scripts/comprobar_licencias.mjs --detalle       lista cada capa con licencia por confirmar
//       --manifiesto <ruta>  --excepciones <ruta>  --publico <carpeta>  --creditos <ruta>   (para pruebas)
// Prueba: node --test scripts/comprobar_licencias.test.mjs   (o npm run test:licencias)
// Más en scripts/README-licencias.md.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** licencias cuyo id dice que no sirven para un producto que se vende: NC, ND o de Google */
const PROHIBIDA = [
  [/(^|-)NC(-|$)/i, 'no comercial (NC)'],
  [/(^|-)ND(-|$)/i, 'sin obras derivadas (ND)'],
  [/google/i, 'de Google'],
];
/** licencias que exigen atribución visible */
const PIDE_ATRIBUCION = [/^CC-BY(-|$)/i, /^ODbL/i, /^LicenseRef-Copernicus/i, /^LicenseRef-Terrain-Tiles/i];
/** dominios de Google: una fuente servida desde ahí cuenta como de Google aunque su licencia diga otra cosa */
const DOMINIO_GOOGLE = /(^|\.)(google\.[a-z.]+|googleapis\.com|gstatic\.com|ggpht\.com)$/i;

function opciones(argv) {
  const o = {
    manifiesto: join(RAIZ, 'public/data/fuentes.json'),
    excepciones: join(RAIZ, 'scripts/licencias-excepciones.json'),
    publico: join(RAIZ, 'public'),
    creditos: join(RAIZ, 'src/app/shared/fuentes/creditos.generado.ts'),
    estricto: false,
    detalle: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--estricto') o.estricto = true;
    else if (a === '--detalle') o.detalle = true;
    else if (['--manifiesto', '--excepciones', '--publico', '--creditos'].includes(a) && argv[i + 1]) {
      o[a.slice(2)] = resolve(argv[++i]);
    } else {
      console.error(`Opción desconocida: ${a}`);
      process.exit(2);
    }
  }
  return o;
}

/** patrón del manifiesto (admite * y ?, como fnmatch de Python: * cruza carpetas) → RegExp */
function patron(glob) {
  const re = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${re}$`);
}

function archivosBajo(carpeta) {
  const salida = [];
  if (!existsSync(carpeta)) return salida;
  for (const nombre of readdirSync(carpeta)) {
    const p = join(carpeta, nombre);
    if (statSync(p).isDirectory()) salida.push(...archivosBajo(p));
    else salida.push(p);
  }
  return salida;
}

function hostDe(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

export function comprobar(o) {
  const errores = [];
  const avisos = [];
  const textoManifiesto = readFileSync(o.manifiesto, 'utf8');
  const d = JSON.parse(textoManifiesto);
  const capas = d.capas ?? [];
  const licencias = d.licencias ?? {};
  const creditos = d.creditos ?? {};

  // excepciones aprobadas
  const lista = existsSync(o.excepciones) ? JSON.parse(readFileSync(o.excepciones, 'utf8')).excepciones ?? [] : [];
  const usadas = new Set();
  lista.forEach((e, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.aprobada ?? '')) errores.push(`excepción ${i + 1} («${e.fuente}»): falta la fecha de aprobación (AAAA-MM-DD)`);
    if (!(e.motivo ?? '').trim()) errores.push(`excepción ${i + 1} («${e.fuente}»): falta el motivo`);
  });
  const excepcion = (c, f) => lista.findIndex((e) => e.archivo === c.archivo && e.fuente === f.nombre && e.licencia === f.licencia);

  const porConfirmar = [];      // [capa, fuentes]
  let exceptuadas = 0;
  for (const c of capas) {
    const dudosas = [];
    for (const f of c.fuentes ?? []) {
      const donde = `${c.archivo} → «${f.nombre}»`;
      const lic = f.licencia;
      if (!lic) errores.push(`${donde}: no tiene «licencia»`);
      else if (!(lic in licencias)) errores.push(`${donde}: la licencia «${lic}» no está en «licencias» del manifiesto`);
      if (![true, false, 'desconocido'].includes(f.uso_comercial)) {
        errores.push(`${donde}: «uso_comercial» debe ser true, false o "desconocido" (es ${JSON.stringify(f.uso_comercial)})`);
      }

      // 1. no aptas
      const motivos = [];
      for (const [re, txt] of PROHIBIDA) if (lic && re.test(lic)) motivos.push(`licencia ${lic}: ${txt}`);
      if (DOMINIO_GOOGLE.test(hostDe(f.url ?? ''))) motivos.push(`servida por Google (${hostDe(f.url)})`);
      if (f.uso_comercial === false) motivos.push('uso_comercial: false');
      if (motivos.length) {
        const k = excepcion(c, f);
        if (k >= 0) { usadas.add(k); exceptuadas++; }
        else errores.push(`${donde}: NO APTA para uso comercial (${[...new Set(motivos)].join('; ')}). Reemplazarla, o agregar una excepción aprobada por el usuario en scripts/licencias-excepciones.json`);
      }

      // 2. atribución
      if (lic && PIDE_ATRIBUCION.some((re) => re.test(lic))) {
        if (!(f.atribucion ?? '').trim()) errores.push(`${donde}: la licencia ${lic} exige atribución y «atribucion» está vacía`);
        if (!f.credito || !(creditos[f.credito]?.texto ?? '').trim()) {
          errores.push(`${donde}: la licencia ${lic} exige atribución en pantalla y «credito» (${f.credito ?? 'ninguno'}) no lleva a un crédito con texto`);
        }
      }

      // desconocidas (T36)
      if (lic === 'desconocido' || f.uso_comercial === 'desconocido') dudosas.push(f);
    }
    if (dudosas.length) porConfirmar.push([c, dudosas]);
  }
  lista.forEach((e, i) => {
    if (!usadas.has(i)) avisos.push(`la excepción de «${e.fuente}» (${e.archivo}) ya no coincide con ninguna fuente: quitarla de scripts/licencias-excepciones.json`);
  });

  if (porConfirmar.length) {
    const fuentes = [...new Set(porConfirmar.flatMap(([, fs]) => fs.map((f) => f.nombre)))].sort();
    const msg = `${porConfirmar.length} capas con licencia por confirmar (T36), de ${fuentes.length} fuentes:\n`
      + fuentes.map((n) => `      - ${n}`).join('\n')
      + (o.detalle ? '\n    Capas:\n' + porConfirmar.map(([c]) => `      ? ${c.archivo}`).join('\n') : '');
    (o.estricto ? errores : avisos).push(msg);
  }

  // 3. archivos sin entrada
  const patrones = capas.filter((c) => !c.archivo.startsWith('(')).map((c) => [c.archivo, patron(c.archivo)]);
  const usados = new Set();
  const manifiestoRel = relative(o.publico, o.manifiesto).split('\\').join('/');
  for (const p of archivosBajo(join(o.publico, 'data'))) {
    const rel = relative(o.publico, p).split('\\').join('/');
    if (rel === 'data/fuentes.json' || rel === manifiestoRel) continue;
    const hit = patrones.filter(([, re]) => re.test(rel));
    if (!hit.length) errores.push(`public/${rel}: archivo sin entrada en el manifiesto`);
    hit.forEach(([a]) => usados.add(a));
  }
  for (const [a] of patrones) if (!usados.has(a)) avisos.push(`${a}: está en el manifiesto pero no hay archivo en public/`);

  // 4. créditos generados al día
  const huella = createHash('sha256').update(textoManifiesto.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
  if (!existsSync(o.creditos)) {
    errores.push(`no existe ${relative(RAIZ, o.creditos)}: correr python -I scripts/generar_creditos.py`);
  } else {
    const m = readFileSync(o.creditos, 'utf8').match(/huella del manifiesto: sha256:([0-9a-f]{64})/);
    if (!m || m[1] !== huella) {
      errores.push(`${relative(RAIZ, o.creditos).split('\\').join('/')} está desactualizado respecto al manifiesto: correr python -I scripts/generar_creditos.py`);
    }
  }

  return { errores, avisos, capas: capas.length, exceptuadas };
}

function main() {
  const o = opciones(process.argv.slice(2));
  const { errores, avisos, capas, exceptuadas } = comprobar(o);
  console.log(`Licencias de los mapas: ${capas} capas en el manifiesto; ${exceptuadas} fuente(s) no apta(s) con excepción aprobada.`);
  for (const a of avisos) console.log(`  ⚠ ${a}`);
  for (const e of errores) console.log(`  ✗ ${e}`);
  if (errores.length) {
    console.log(`\nComprobación de licencias: FALLA (${errores.length} error(es)). No se despliega. Ver scripts/README-licencias.md.`);
    process.exit(1);
  }
  console.log(`Comprobación de licencias: en regla${avisos.length ? ` (${avisos.length} advertencia(s))` : ''}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
