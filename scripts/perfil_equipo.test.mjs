// T47 · Elección del perfil y ajuste en marcha del mapa 3D. `npm run test:perfiles` (Node ≥ 23.6 lee el TypeScript).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elegirPerfil, PERFILES } from '../src/app/features/mapa3d/utils/perfil-equipo.ts';
import { AjusteCuadros, ESCALON_MAX } from '../src/app/features/mapa3d/utils/ajuste-cuadros.ts';

const equipo = (s = {}) => elegirPerfil({ consulta: '', tactil: false, gpu: '', texturaMax: 0, ...s });

test('escritorio y teléfonos de siempre quedan como antes', () => {
  assert.equal(equipo({ memoria: 8 }), 'alto');
  assert.equal(equipo(), 'alto');   // Firefox y Safari no dicen la memoria
  assert.equal(equipo({ memoria: 4 }), 'medio');
  assert.equal(equipo({ tactil: true, memoria: 8, gpu: 'Adreno (TM) 740' }), 'medio');
  assert.equal(equipo({ tactil: true, gpu: 'Apple GPU', texturaMax: 16384 }), 'medio');
  assert.equal(equipo({ tactil: true, memoria: 4, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 750 Ti Direct3D11)', texturaMax: 16384 }), 'medio');
});

test('gama de entrada: bajo', () => {
  assert.equal(equipo({ tactil: true, memoria: 2 }), 'bajo');
  for (const gpu of ['Mali-G52 MC2', 'Mali-T830', 'Adreno (TM) 506', 'Adreno (TM) 610', 'PowerVR Rogue GE8320']) {
    assert.equal(equipo({ tactil: true, memoria: 4, gpu }), 'bajo', gpu);
  }
  assert.equal(equipo({ tactil: true, texturaMax: 4096 }), 'bajo');
  for (const gpu of ['Mali-G78', 'Mali-G710', 'Adreno (TM) 619', 'Adreno (TM) 660']) {
    assert.equal(equipo({ tactil: true, memoria: 4, gpu }), 'medio', gpu);
  }
});

test('la dirección y el contexto perdido mandan', () => {
  assert.equal(equipo({ consulta: '?perfil=bajo', memoria: 16 }), 'bajo');
  assert.equal(equipo({ consulta: '?perfil=alto', tactil: true, memoria: 2 }), 'alto');
  assert.equal(equipo({ consulta: '?ligero=1' }), 'medio');
  assert.equal(equipo({ consulta: '?ligero=0', tactil: true }), 'alto');
  assert.equal(equipo({ memoria: 8, contextoPerdido: true }), 'bajo');
});

test('cada perfil gasta menos que el anterior', () => {
  const { alto, medio, bajo } = PERFILES;
  for (const [a, b] of [[alto, medio], [medio, bajo]]) {
    assert.ok(b.errorTarget > a.errorTarget && b.maxMB < a.maxMB && b.minMB < a.minMB);
    assert.ok(b.ratioMax < a.ratioMax && b.sombra < a.sombra && b.anchoTextura <= a.anchoTextura);
  }
});

const correr = (ajuste, ms, n) => { for (let i = 0; i < n; i++) ajuste.muestra(ms); };

test('baja si no llega a 30 cuadros y no pasa del último escalón', () => {
  const a = new AjusteCuadros();
  correr(a, 33.3, 500);
  assert.equal(a.escalon, 0);       // 30 cuadros exactos: no se toca
  correr(a, 50, 30);
  assert.equal(a.escalon, 1);
  correr(a, 50, 500);
  assert.equal(a.escalon, ESCALON_MAX);
});

test('un tirón suelto no baja la calidad', () => {
  const a = new AjusteCuadros();
  for (let i = 0; i < 300; i++) a.muestra(i % 10 ? 17 : 400);
  assert.equal(a.escalon, 0);
});

test('recupera si va sobrado, y no insiste si al recuperar vuelve a ir lento', () => {
  const a = new AjusteCuadros();
  correr(a, 50, 60);
  const bajado = a.escalon;
  assert.ok(bajado >= 2);
  correr(a, 17, 130);
  assert.equal(a.escalon, bajado - 1);
  correr(a, 50, 34);                // al recuperar volvió a ir lento
  assert.equal(a.escalon, bajado);
  correr(a, 17, 2000);
  assert.equal(a.escalon, bajado);
});
