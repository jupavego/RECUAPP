// Física del carro del mapa 3D (utils/conduccion.ts, sobre suelos inventados) y sus choques (utils/choque.ts). `npm run test:conduccion`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const r = await build({
  stdin: { contents: "export * from './conduccion'; export * from './choque';", resolveDir: 'src/app/features/mapa3d/utils', loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error',
});
const { Conduccion, salidaDe } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));

/** Conduce recto hacia +z sobre `suelo(z)` a `kmh` constantes; devuelve lo más alto que voló, si pisó por debajo y cómo
 *  terminó. Los primeros 20 m no cuentan: el carro aparece medio metro en el aire. */
function conducir(suelo, { kmh, fps, hasta = 300, obstaculo }) {
  const c = new Conduccion((_, z) => suelo(z), obstaculo);
  c.aparecer(0, 0, 0);
  c.velocidad = kmh / 3.6;
  let alto = 0, bajo = 0, volo = false, pasos = 0, lento = kmh;
  while (c.posicion.z < hasta && !c.cayo && pasos++ < 60 * fps) {
    c.teclas.clear();
    if (kmh > 162) c.teclas.add('ShiftLeft');
    if (c.velocidad < kmh / 3.6) c.teclas.add('KeyW');
    c.actualizar(1 / fps);
    lento = Math.min(lento, c.kmh);
    if (c.posicion.z < 20) continue;
    const g = suelo(c.posicion.z);
    if (Number.isFinite(g)) { alto = Math.max(alto, c.altura - g); bajo = Math.min(bajo, c.altura - g); }
    volo ||= c.volando;
  }
  return { alto, bajo, volo, llega: c.posicion.z >= hasta, cayo: c.cayo, lento };
}
const cada = f => { for (const fps of [60, 30]) for (const kmh of [50, 160, 420]) f({ fps, kmh }, `${kmh} km/h a ${fps} cuadros`); };

test('un escalón, hacia arriba o hacia abajo, no lanza el carro', () => cada((m, n) => {
  for (const e of [0.05, 0.12, 0.25, -0.05, -0.12, -0.25]) {
    const q = conducir(z => z > 100 ? e : 0, m);
    assert.ok(!q.volo && q.alto < 0.3, `${e} a ${n}: ${JSON.stringify(q)}`);
    assert.ok(q.llega && q.bajo > -0.01, `${e} a ${n}: ${JSON.stringify(q)}`);
  }
}));

test('un escalón alto hacia arriba tampoco: el carro sube y sigue', () => cada((m, n) => {
  const q = conducir(z => z > 100 ? 3 : 0, m);
  assert.ok(!q.volo && q.llega, `${n}: ${JSON.stringify(q)}`);
}));

test('varios escalones seguidos y una bajada quebrada del 35 % no lo despegan a 50 km/h', () => {
  for (const fps of [60, 30]) {
    assert.equal(conducir(z => z > 100 && z < 140 ? 0.12 * Math.floor((z - 100) / 8) : z >= 140 ? 0.6 : 0, { kmh: 50, fps }).volo, false);
    assert.equal(conducir(z => 200 - 0.35 * z + 0.06 * (Math.floor(z / 4) % 2), { kmh: 50, fps }).volo, false);
  }
});

test('una rampa de verdad lo hace saltar, lo mismo a 60 que a 30 cuadros', () => {
  const rampa = z => z > 100 && z < 115 ? (z - 100) * 0.3 : 0;
  const a = conducir(rampa, { kmh: 100, fps: 60 }), b = conducir(rampa, { kmh: 100, fps: 30 });
  assert.ok(a.volo && b.volo && a.alto > 5 && b.alto > 5, JSON.stringify([a, b]));
  assert.ok(Math.abs(a.alto - b.alto) < 0.6, JSON.stringify([a, b]));
  assert.ok(a.llega && b.llega);
});

test('en un barranco vuela, aterriza y no atraviesa el suelo', () => cada((m, n) => {
  const q = conducir(z => z < 100 ? 40 : 0, { ...m, hasta: 500 });
  assert.ok(q.volo && q.alto > 30 && q.bajo > -0.01 && q.llega, `${n}: ${JSON.stringify(q)}`);
}));

test('si en pleno salto el terreno sube, aterriza en él y no pasa por debajo', () => cada((m, n) => {
  const q = conducir(z => z < 100 ? 0 : z < 112 ? (z - 100) * 0.3 : z < 118 ? 0 : (z - 118) * 0.5, m);
  assert.ok(q.bajo > -0.01, `${n}: ${JSON.stringify(q)}`);
}));

test('fuera del territorio cae al vacío', () => {
  assert.ok(conducir(z => z < 100 ? 0 : -Infinity, { kmh: 100, fps: 60, hasta: 1e9 }).cayo);
});

test('contra un edificio rebota y pierde la velocidad', () => {
  const muro = (p, radio) => p.z > 100 - radio ? (p.z = 100 - radio, true) : false;
  const q = conducir(() => 0, { kmh: 50, fps: 60, obstaculo: muro });
  assert.ok(!q.llega && !q.volo && q.lento < 16, JSON.stringify(q));
});

test('si solo roza una esquina, resbala y sigue; más metido, rebota', () => cada((m, n) => {
  // esquina en (x, 100): el carro va por x = 0 y choca a 1,2 m
  const esquina = x => p => {
    const dx = p.x - x, dz = p.z - 100, d = Math.hypot(dx, dz);
    if (d >= 1.2) return false;
    p.x = x + dx / d * 1.2; p.z = 100 + dz / d * 1.2;
    return true;
  };
  const roce = conducir(() => 0, { ...m, obstaculo: esquina(1) });
  assert.ok(roce.llega && roce.lento > m.kmh * 0.6, `${n}: ${JSON.stringify(roce)}`);
  if (m.kmh === 50) assert.ok(conducir(() => 0, { ...m, hasta: 150, obstaculo: esquina(0.2) }).lento < 16, n);
}));

test('contra un muro en ángulo: a 20° resbala, a 70° rebota', () => {
  for (const fps of [60, 30]) for (const [grados, sigue] of [[20, true], [70, false]]) {
    const a = grados * Math.PI / 180, nx = -Math.cos(a), nz = -Math.sin(a);     // muro inclinado `a` respecto al avance, por (0, 100)
    const muro = (p, radio) => {
      const d = p.x * nx + (p.z - 100) * nz;
      if (d >= radio) return false;
      p.x += nx * (radio - d); p.z += nz * (radio - d);
      return true;
    };
    const q = conducir(() => 0, { kmh: 50, fps, hasta: 130, obstaculo: muro });
    assert.equal(q.lento > 16, sigue, `${grados}° a ${fps}: ${JSON.stringify(q)}`);
    if (sigue) assert.ok(q.llega);
  }
});

test('si un muro lo saca varios metros ladera arriba, no sale volando', () => {
  for (const fps of [60, 30]) {
    // ladera del 60 % hacia +x; en z = 100 un edificio lo saca 6 m de lado, y luego lo sigue rozando
    const c = new Conduccion((x) => 0.6 * x, p => {
      const borde = p.z > 100 ? 6 + (p.z - 100) * 0.3 : -Infinity;
      return p.x < borde ? (p.x = borde, true) : false;
    });
    c.aparecer(0, 0, 0);
    c.velocidad = 14;
    let alto = 0;
    for (let i = 0; i < 12 * fps; i++) {
      c.teclas.clear();
      if (c.velocidad < 14) c.teclas.add('KeyW');
      c.actualizar(1 / fps);
      if (c.posicion.z > 20) alto = Math.max(alto, c.altura - 0.6 * c.posicion.x);
    }
    assert.ok(c.posicion.z > 110 && alto < 0.5, `${fps}: ${alto} en ${c.posicion.z}`);
  }
});

test('se choca contra la planta girada del edificio, no contra el círculo que la envuelve', () => {
  const catedral = { x: 32.86, z: -53.85, r: 30.6, planta: { ancho: 23.4, fondo: 55.8, yaw: 0.6946 } };
  assert.ok(salidaDe({ ...catedral, planta: undefined }, 0.6, -62.5).d < 3, 'el círculo cerraba la calle');
  assert.ok(salidaDe(catedral, 0.6, -62.5).d > 3, 'la planta la deja libre');
  assert.ok(salidaDe(catedral, 32.86, -53.85).d < -11, 'adentro sigue siendo adentro');
  // desde cualquier punto pegado o adentro, la salida deja el carro justo a 3 m del muro
  for (let a = 0; a < 6.28; a += 0.1) for (const l of [2, 9, 14, 25, 29]) {
    const x = catedral.x + Math.cos(a) * l, z = catedral.z + Math.sin(a) * l, s = salidaDe(catedral, x, z);
    if (s.d < 3) assert.ok(Math.abs(salidaDe(catedral, x + s.ux * (3 - s.d), z + s.uz * (3 - s.d)).d - 3) < 1e-6);
  }
});
