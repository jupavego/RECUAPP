// Prueba del comprobador de licencias (T33). Corre con:  node --test scripts/comprobar_licencias.test.mjs
// Prueba de aceptación del plan: falla si vuelve la ortofoto de EOX (CC BY-NC-SA) y pasa con el manifiesto actual.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(RAIZ, 'scripts/comprobar_licencias.mjs');
const MANIFIESTO = join(RAIZ, 'public/data/fuentes.json');
const tmp = mkdtempSync(join(tmpdir(), 'licencias-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

function correr(...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { codigo: r.status, salida: r.stdout + r.stderr };
}

/** copia temporal del manifiesto con un cambio */
function copia(nombre, cambiar) {
  const d = JSON.parse(readFileSync(MANIFIESTO, 'utf8'));
  cambiar(d);
  const p = join(tmp, nombre);
  writeFileSync(p, JSON.stringify(d, null, 1) + '\n');
  return p;
}

test('pasa con el manifiesto actual (Google exceptuado, desconocidas como advertencia)', () => {
  const r = correr();
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /por confirmar \(T36\)/);
  assert.match(r.salida, /1 fuente\(s\) no apta\(s\) con excepción aprobada/);
});

test('falla con la ortofoto de EOX 2020 (CC BY-NC-SA 4.0)', () => {
  const p = copia('eox.json', (d) => {
    const orto = d.capas.find((c) => c.archivo === 'data/mapa3d/ortofoto-49.jpg');
    orto.fuentes = [{
      nombre: 'Sentinel-2 cloudless 2020 (s2maps.eu)',
      entidad: 'EOX IT Services GmbH (contiene datos de Copernicus Sentinel modificados 2020)',
      url: 'https://s2maps.eu',
      licencia: 'CC-BY-NC-SA-4.0',
      uso_comercial: false,
      atribucion: 'Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020), CC BY-NC-SA 4.0',
      fecha_datos: '2020',
    }];
    // aunque alguien registre la licencia y marque la fuente como comercial, el NC del id la delata
    d.licencias['CC-BY-NC-SA-4.0'] = { nombre: 'CC BY-NC-SA 4.0', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' };
  });
  const r = correr('--manifiesto', p);
  assert.equal(r.codigo, 1, r.salida);
  assert.match(r.salida, /ortofoto-49\.jpg → «Sentinel-2 cloudless 2020 \(s2maps\.eu\)»: NO APTA.*no comercial \(NC\)/);
});

test('falla con una fuente de Google no exceptuada', () => {
  const p = copia('google.json', (d) => {
    d.capas.find((c) => c.archivo === 'data/mapa3d/tanques-49.json').fuentes.push({
      nombre: 'Captura de Google Maps', url: 'https://maps.google.com/', licencia: 'LicenseRef-Google-Maps-Platform-ToS',
      uso_comercial: false, atribucion: 'Google',
    });
  });
  const r = correr('--manifiesto', p);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /Captura de Google Maps».*NO APTA.*de Google/);
});

test('falla si falta la atribución que exige ODbL', () => {
  const p = copia('sin-atribucion.json', (d) => {
    const f = d.capas.flatMap((c) => c.fuentes).find((x) => x.licencia === 'ODbL-1.0');
    f.atribucion = '';
  });
  const r = correr('--manifiesto', p);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /ODbL-1\.0 exige atribución y «atribucion» está vacía/);
});

test('falla si un archivo de public/data queda sin entrada', () => {
  const p = copia('sin-entrada.json', (d) => {
    d.capas = d.capas.filter((c) => c.archivo !== 'data/mapa3d/cauces-49.json');
  });
  const r = correr('--manifiesto', p);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /public\/data\/mapa3d\/cauces-49\.json: archivo sin entrada/);
});

test('falla si creditos.generado.ts no está al día con el manifiesto', () => {
  const p = copia('otra-nota.json', (d) => { d.actualizado = '2099-01-01'; });
  const r = correr('--manifiesto', p);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /creditos\.generado\.ts está desactualizado/);
});

test('--estricto convierte las licencias desconocidas en fallo', () => {
  const r = correr('--estricto');
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /✗ \d+ capas con licencia por confirmar \(T36\)/);
});
