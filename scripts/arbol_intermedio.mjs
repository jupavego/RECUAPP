// Árbol intermedio (paso 2 de docs/biomas-3d/investigacion.md): modelos de 40 a 75 triángulos para la media distancia.
// Se corre DESPUÉS de compartir_arboles.mjs y solo toca arboles.glb; las teselas siguen igual.
//
// Los niveles 2 y 3 del tileset (0,9–3,3 km) dibujan samán, yarumo, ceiba y guayacán con la versión media de T14, de 184 a 424
// triángulos para un árbol de 10 a 45 píxeles. Aquí cada modelo se separa en sus piezas y cada una se aligera a su manera:
//   hojas planas (yarumo)     su contorno en abanico; el envés, que solo se ve desde abajo, se quita
//   aro del suelo (guayacán)  un aro de 8 lados
//   tronco                    un prisma de 3 o 4 lados, igual de grueso a la vista
//   copas y ramas             simplificador de meshoptimizer por pieza, con su cupo de triángulos (0: bajo la copa, se quita)
// El modelo nuevo queda en arboles.glb con extras { modelo, sustituye: <id de la versión media> }, y la app lo pone en lugar de
// aquella (capas/teselas3d.ts › pedirModelos). Los originales siguen en el archivo. Se puede repetir.
//
// Uso:  node scripts/arbol_intermedio.mjs [--salida <carpeta del tileset>] [--volcar <archivo.json>: solo escribe la comparación]
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { ARCHIVO_MODELOS } from './modelos_arboles.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const RUTA = join(resolve(arg('--salida', join(RAIZ, 'public/data/mapa3d/teselas'))), ARCHIVO_MODELOS);
const VOLCAR = arg('--volcar', null);

/** Versiones medias (id de compartir_arboles.mjs) lados del tronco y triángulos de cada rama, contrafuerte y copa (de mayor a menor). */
const ESPECIES = {
  '70fbaddba5': { nombre: 'samán', lados: 3, rama: 0, copas: [22, 16, 14] },
  'f64e2f8f16': { nombre: 'yarumo', lados: 3, rama: 2, copas: [] },
  '7ece5bb3a6': { nombre: 'ceiba', lados: 4, rama: 0, contrafuerte: 4, copas: [20, 14, 12] },
  '317c8d596e': { nombre: 'guayacán', lados: 3, rama: 2, copas: [16, 14, 14, 12] },
};

/** Une los vértices iguales (posición y color) y separa el modelo en piezas: triángulos que comparten vértices. */
function piezas(prim) {
  const P = prim.getAttribute('POSITION'), C = prim.getAttribute('COLOR_0');
  const vertices = [], indice = [], visto = new Map();
  for (const i of prim.getIndices().getArray()) {
    const p = P.getElement(i, []), c = C.getElement(i, []).slice(0, 3);
    const k = [...p.map(v => v.toFixed(3)), ...c.map(v => v.toFixed(2))].join();
    if (!visto.has(k)) { visto.set(k, vertices.length); vertices.push({ p, c }); }
    indice.push(visto.get(k));
  }
  const raiz = vertices.map((_, i) => i), buscar = x => { while (raiz[x] !== x) x = raiz[x] = raiz[raiz[x]]; return x; };
  for (let i = 0; i < indice.length; i += 3) { raiz[buscar(indice[i])] = buscar(indice[i + 1]); raiz[buscar(indice[i + 2])] = buscar(indice[i + 1]); }
  const grupos = new Map();
  for (let i = 0; i < indice.length; i += 3) { const r = buscar(indice[i]); (grupos.get(r) ?? grupos.set(r, []).get(r)).push(...indice.slice(i, i + 3)); }
  return [...grupos.values()].map(idx => {
    const usados = [...new Set(idx)], v = usados.map(i => vertices[i]);
    const lado = a => { const x = v.map(q => q.p[a]); return [Math.min(...x), Math.max(...x)]; };
    const [x, y, z] = [lado(0), lado(1), lado(2)];
    const [r, g, b] = v.reduce((s, q) => s.map((n, j) => n + q.c[j]), [0, 0, 0]);
    return { v, idx: idx.map(i => usados.indexOf(i)), alto: y[1] - y[0], ancho: Math.max(x[1] - x[0], z[1] - z[0]), base: y[0],
      centro: [(x[0] + x[1]) / 2, (z[0] + z[1]) / 2], rg: r / g, bg: b / g };
  });
}

function simplificar(z, triangulos) {
  const pos = new Float32Array(z.v.flatMap(q => q.p)), col = new Float32Array(z.v.flatMap(q => q.c));
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(z.idx), pos, 3, col, 3, [0.2, 0.2, 0.2], null, triangulos * 3, 1);
  return { v: z.v, idx: [...idx] };
}
const media = l => l[0].map((_, j) => l.reduce((s, x) => s + x[j], 0) / l.length);

/** Contorno (envolvente convexa en planta) de una hoja plana, en abanico y mirando hacia arriba. */
function hoja(z) {
  const pts = [...z.v].sort((a, b) => a.p[0] - b.p[0] || a.p[2] - b.p[2]);
  const giro = (o, a, b) => (a.p[0] - o.p[0]) * (b.p[2] - o.p[2]) - (a.p[2] - o.p[2]) * (b.p[0] - o.p[0]);
  const mitad = l => { const h = []; for (const q of l) { while (h.length > 1 && giro(h.at(-2), h.at(-1), q) <= 1e-3 * z.ancho * z.ancho) h.pop(); h.push(q); } h.pop(); return h; };
  const borde = [...mitad(pts), ...mitad(pts.reverse())];
  const y = z.base + z.alto * 0.75, c = media(z.v.map(q => q.c));
  const idx = [];
  for (let i = 1; i < borde.length - 1; i++) idx.push(0, i + 1, i);
  return { v: borde.map(q => ({ p: [q.p[0], y, q.p[2]], c })), idx };
}

/** Aro de 8 lados con los radios de la pieza (el área del círculo se conserva). */
function aro(z) {
  const r = z.v.map(q => Math.hypot(q.p[0] - z.centro[0], q.p[2] - z.centro[1])), k = 1.026, n = 8;
  const c = media(z.v.map(q => q.c)), v = [], idx = [];
  for (let i = 0; i < n; i++) for (const R of [Math.min(...r), Math.max(...r)]) {
    const a = (i / n) * 2 * Math.PI;
    v.push({ p: [z.centro[0] + Math.cos(a) * R * k, z.base + z.alto, z.centro[1] + Math.sin(a) * R * k], c });
  }
  for (let i = 0; i < n; i++) { const a = 2 * i, b = 2 * ((i + 1) % n); idx.push(a, b, a + 1, b, b + 1, a + 1); }
  return { v, idx };
}

/** Prisma con los radios de abajo y de arriba del tronco; el ancho medio a la vista (perímetro / π) se conserva. */
function tronco(z, lados) {
  const k = Math.PI / (lados * Math.sin(Math.PI / lados)), v = [], idx = [];
  for (const arriba of [false, true]) {
    const anillo = z.v.filter(q => Math.abs(q.p[1] - (z.base + (arriba ? z.alto : 0))) < z.alto * 0.05);
    const c = media(anillo.map(q => q.p)), color = media(anillo.map(q => q.c)), r = Math.max(...anillo.map(q => Math.hypot(q.p[0] - c[0], q.p[2] - c[2])));
    for (let i = 0; i < lados; i++) { const a = (i / lados) * 2 * Math.PI; v.push({ p: [c[0] + Math.cos(a) * r * k, c[1], c[2] + Math.sin(a) * r * k], c: color }); }
  }
  for (let i = 0; i < lados; i++) { const j = (i + 1) % lados; idx.push(i, i + lados, j, j, i + lados, j + lados); }
  return { v, idx };
}

function intermedio(prim, cupo) {
  const lista = piezas(prim), sale = [], copas = [];
  for (const z of lista) {
    const plana = z.alto < z.ancho * 0.08, madera = z.rg > 1.1 && z.bg > 0.4;
    if (plana && z.base < 1) sale.push(aro(z));
    else if (plana) { if (z.bg < 0.6) sale.push(hoja(z)); }          // el envés es casi gris (azul/verde ~0,9)
    else if (!madera) copas.push(z);
    else if (z.base < 0.01 && Math.hypot(...z.centro) < 0.5) sale.push(tronco(z, cupo.lados));
    else if (z.base < 0.01) sale.push(simplificar(z, cupo.contrafuerte));
    else if (cupo.rama) sale.push(simplificar(z, cupo.rama));
  }
  copas.sort((a, b) => b.ancho - a.ancho).forEach((z, i) => sale.push(simplificar(z, cupo.copas[i])));
  const pos = [], col = [], idx = [], nuevo = new Map();
  sale.forEach((s, si) => s.idx.forEach(i => {
    const k = `${si}/${i}`;
    if (!nuevo.has(k)) { nuevo.set(k, nuevo.size); pos.push(...s.v[i].p); col.push(...s.v[i].c); }
    idx.push(nuevo.get(k));
  }));
  return { pos, col, idx };
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
MeshoptSimplifier.useExperimentalFeatures = true;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const antes = readFileSync(RUTA);
const doc = await io.readBinary(antes);
const escena = doc.getRoot().listScenes()[0];
for (const n of doc.getRoot().listNodes()) if (n.getExtras().sustituye) {        // los de una corrida anterior
  const m = n.getMesh(), p = m.listPrimitives()[0];
  for (const a of [...p.listAttributes(), p.getIndices()]) a.dispose();
  p.dispose(); m.dispose(); n.dispose();
}
const porId = new Map(doc.getRoot().listNodes().map(n => [n.getExtras().modelo, n]));
const volcado = {};
for (const [id, cupo] of Object.entries(ESPECIES)) {
  const nodo = porId.get(id);
  if (!nodo) throw new Error(`falta el modelo ${id} (${cupo.nombre}): cambió la versión media, hay que revisar ESPECIES`);
  const prim = nodo.getMesh().listPrimitives()[0], m = intermedio(prim, cupo), P = prim.getAttribute('POSITION');
  const pos = new Float32Array(m.pos), col = new Uint8Array(m.col.map(c => Math.round(c * 255)));
  const nuevo = createHash('sha256').update(Buffer.from(pos.buffer)).update(col).update(Buffer.from(new Uint16Array(m.idx).buffer)).digest('hex').slice(0, 10);
  console.log(`${cupo.nombre}: ${prim.getIndices().getCount() / 3} → ${m.idx.length / 3} triángulos, ${P.getCount()} → ${pos.length / 3} vértices (${nuevo})`);
  const orig = { pos: [], col: [], idx: [...prim.getIndices().getArray()] }, C = prim.getAttribute('COLOR_0');
  for (let i = 0; i < P.getCount(); i++) { orig.pos.push(...P.getElement(i, [])); orig.col.push(...C.getElement(i, []).slice(0, 3)); }
  volcado[cupo.nombre] = { orig, nuevo: m };
  const p = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos))
    .setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(col))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(m.idx)));
  escena.addChild(doc.createNode(nuevo).setMesh(doc.createMesh(nuevo).addPrimitive(p)).setExtras({ modelo: nuevo, sustituye: id }));
}
if (VOLCAR) writeFileSync(VOLCAR, JSON.stringify(volcado));
else {
  const glb = Buffer.from(await io.writeBinary(doc));
  writeFileSync(RUTA, glb);
  console.log(`${ARCHIVO_MODELOS}: ${(antes.byteLength / 1024).toFixed(1)} → ${(glb.byteLength / 1024).toFixed(1)} KB. Falta node scripts/generar_versiones_datos.mjs`);
}
