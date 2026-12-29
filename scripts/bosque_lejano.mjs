// Bosque completo de lejos: el nivel 1 del tileset (y con él la raíz) lleva todos los árboles, cada uno en su sitio y a su tamaño.
//
// Problema: a más de ~2,6 km (1,7 km en teléfono) se dibujaba 1 de cada 8 árboles, ensanchado √8 veces: el bosque se veía ralo y
// cambiaba de forma al acercarse.
//
// Qué hace: toma los árboles de las teselas del nivel 2, que los tiene todos, y rehace con ellos los de su tesela madre del
// nivel 1. La copa lejana se aligera a COPA triángulos (a esa distancia un árbol mide 8 píxeles o menos) y las instancias van en
// orden de Morton con la posición a 1 m, para que compriman. No necesita el volcado de la escena. Se puede repetir.
//
// Orden al rehornear: hornear_teselas → compartir_arboles → bosque_lejano → hornear_hlod → compartir_arboles → arbol_intermedio
// Uso:  node scripts/bosque_lejano.mjs [--salida <carpeta del tileset>] [--cada N: 1 de cada N árboles, ensanchado √N] [--simular]
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, Extension } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { leerModelos } from './modelos_arboles.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const SALIDA = resolve(arg('--salida', join(RAIZ, 'public/data/mapa3d/teselas')));
const CADA = +arg('--cada', 1), SIMULAR = process.argv.includes('--simular');

/** triángulos de la copa lejana (el modelo de T14 tiene 36) */
const COPA = 14;
/** modelo del nivel 2 → modelo lejano de la misma especie (ids de compartir_arboles.mjs) */
const LEJANO = {
  '04a40b4966': { nombre: 'pino', id: '89273db336' },
  '70fbaddba5': { nombre: 'samán', id: 'c0ed8718ec' },
  'f64e2f8f16': { nombre: 'yarumo', id: '3d57d31271' },
  '7ece5bb3a6': { nombre: 'ceiba', id: 'dc20966806' },
  '317c8d596e': { nombre: 'guayacán', id: '71e05dab86' },
};
/** el lejano se dibuja por una sola cara (capas/vegetacion.ts) */
const ROL = { material: 'material', materialBajas: 'material', veladoUnaCara: 'veladoUnaCara', veladoBajas: 'veladoUnaCara' };

/** EXT_mesh_features, como en hornear_teselas.mjs. */
class EXTMeshFeatures extends Extension {
  static EXTENSION_NAME = 'EXT_mesh_features';
  extensionName = 'EXT_mesh_features';
  read() { return this; }
  write(context) {
    const json = context.jsonDoc.json;
    for (const mesh of this.document.getRoot().listMeshes()) {
      const mi = context.meshIndexMap.get(mesh);
      mesh.listPrimitives().forEach((prim, j) => {
        const a = prim.getAttribute('_FEATURE_ID_0');
        if (!a) return;
        const p = json.meshes[mi].primitives[j];
        p.extensions = { ...(p.extensions ?? {}), EXT_mesh_features: { featureIds: [{ featureCount: new Set(a.getArray()).size, attribute: 0 }] } };
      });
    }
    return this;
  }
}
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTMeshFeatures, EXTMeshGPUInstancing])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Copa lejana aligerada: { pos, col, tipoCol, idx }. La del pino (5 triángulos) queda igual. */
function aligerar(prim) {
  const P = prim.getAttribute('POSITION'), C = prim.getAttribute('COLOR_0');
  const vertices = [], visto = new Map(), idx = [];
  for (const i of prim.getIndices().getArray()) {
    const p = P.getElement(i, []), c = C.getElement(i, []).slice(0, 3), k = p.map(v => v.toFixed(3)).join();
    if (!visto.has(k)) { visto.set(k, vertices.length); vertices.push({ p, c }); }
    idx.push(visto.get(k));
  }
  let ind = Uint32Array.from(idx);
  if (ind.length / 3 > COPA) [ind] = MeshoptSimplifier.simplify(ind, new Float32Array(vertices.flatMap(v => v.p)), 3, COPA * 3, 1);
  // el simplificador recorta los bordes: se devuelve a la copa el ancho y el alto que tenía, desde su centro
  const usados = [...new Set(ind)], caja = l => [0, 1, 2].map(q => [Math.min(...l.map(v => v.p[q])), Math.max(...l.map(v => v.p[q]))]);
  const antes = caja(vertices), ahora = caja(usados.map(i => vertices[i]));
  const pos = usados.flatMap(i => vertices[i].p.map((v, q) => antes[q][0] + (v - ahora[q][0]) / (ahora[q][1] - ahora[q][0]) * (antes[q][1] - antes[q][0])));
  return { pos: new Float32Array(pos), col: new Uint8Array(usados.flatMap(i => vertices[i].c.map(c => Math.round(c * 255)))), idx: Uint16Array.from(ind, i => usados.indexOf(i)) };
}

const morton = (x, z) => { let r = 0; for (let b = 0; b < 13; b++) r += (((x >> b) & 1) + 2 * ((z >> b) & 1)) * 4 ** b; return r; };
const queda = (x, z) => { let h = Math.imul(Math.round(x) + 1, 0x9e3779b1) ^ Math.imul(Math.round(z) + 1, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) % CADA === 0; };

const rutaTileset = join(SALIDA, 'tileset.json');
const tileset = JSON.parse(readFileSync(rutaTileset, 'utf8'));
const modelos = await leerModelos(io, SALIDA);
/** modelo del nivel 2 → el lejano que ya le puso una corrida anterior */
const yaLejanos = new Map();
for (const { content } of tileset.root.children) for (const n of (await io.readBinary(readFileSync(join(SALIDA, content.uri)))).getRoot().listNodes()) {
  const { lejanoDe, modelo } = n.getExtras();
  if (lejanoDe && modelo) yaLejanos.set(lejanoDe, modelo);
}
const copas = new Map();
const copaDe = (idMedio) => {
  const e = LEJANO[idMedio];
  if (!e) throw new Error(`modelo ${idMedio} sin versión lejana: hay que revisar LEJANO`);
  if (!copas.has(idMedio)) {
    // al repetir, el modelo de 36 ya no está en arboles.glb (compartir_arboles.mjs quita los que no se usan): sirve el aligerado
    const prim = modelos.get(e.id) ?? modelos.get(yaLejanos.get(idMedio));
    copas.set(idMedio, prim ? aligerar(prim) : null);
  }
  return copas.get(idMedio);
};

let total = 0, antesB = 0, despuesB = 0, triangulos = 0;
const nuevas = [];
for (const madre of tileset.root.children) {
  // árboles de las hijas, por modelo y papel del material
  const grupos = new Map();
  for (const hija of madre.children ?? []) {
    if (!hija.content) throw new Error('una tesela del nivel 2 no tiene contenido');
    const d = await io.readBinary(readFileSync(join(SALIDA, hija.content.uri)));
    for (const n of d.getRoot().listNodes()) {
      const inst = n.getExtension('EXT_mesh_gpu_instancing');
      if (!inst) continue;
      const ex = n.getExtras();
      if (!ex.modelo) throw new Error('las teselas aún llevan los modelos dentro: antes hay que correr compartir_arboles.mjs');
      const k = `${ex.modelo}|${ROL[ex.material.rol]}`, g = grupos.get(k) ?? grupos.set(k, { ex, arboles: [] }).get(k);
      const [T, S, C] = ['TRANSLATION', 'SCALE', '_COLOR_0'].map(s => inst.getAttribute(s));
      const ancho = Math.sqrt(CADA), alto = CADA ** 0.15;
      for (let i = 0; i < T.getCount(); i++) {
        const t = T.getElement(i, []), s = S.getElement(i, []);
        if (CADA > 1 && !queda(t[0], t[2])) continue;
        g.arboles.push({ t: t.map(Math.round), s: [s[0] * ancho, s[1] * alto, s[2] * ancho].map(v => Math.max(1, Math.round(v * 16)) / 16), c: C.getElement(i, []).map(v => Math.min(255, Math.round(v * 255 / 8) * 8)) });
      }
    }
  }
  const viejo = readFileSync(join(SALIDA, madre.content.uri));
  const doc = await io.readBinary(viejo), raiz = doc.getRoot(), escena = raiz.listScenes()[0];
  const viejos = raiz.listNodes().filter(n => n.getExtension('EXT_mesh_gpu_instancing'));
  const materialDe = new Map();
  const sobran = new Set();
  for (const n of viejos) {
    const inst = n.getExtension('EXT_mesh_gpu_instancing'), m = n.getMesh(), p = m.listPrimitives()[0];
    materialDe.set(n.getExtras().material.rol, p.getMaterial());
    for (const a of [...p.listAttributes(), p.getIndices(), ...inst.listAttributes()]) sobran.add(a);
    p.dispose(); m.dispose(); inst.dispose(); n.dispose();
  }
  for (const a of sobran) a.dispose();
  const ext = doc.createExtension(EXTMeshGPUInstancing).setRequired(true);
  for (const [k, g] of [...grupos].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!g.arboles.length) continue;
    const [idMedio, rol] = k.split('|'), m = copaDe(idMedio);
    if (!m) throw new Error(`falta el modelo lejano ${LEJANO[idMedio].id} (${LEJANO[idMedio].nombre}) en arboles.glb: cambió la versión lejana, hay que revisar LEJANO`);
    const x0 = Math.min(...g.arboles.map(a => a.t[0])), z0 = Math.min(...g.arboles.map(a => a.t[2]));
    g.arboles.sort((a, b) => morton(a.t[0] - x0, a.t[2] - z0) - morton(b.t[0] - x0, b.t[2] - z0));
    const acc = (tipo, datos, norm = false) => doc.createAccessor().setType(tipo).setArray(datos).setNormalized(norm);
    const velado = rol === 'veladoUnaCara';
    let mat = materialDe.get(rol);
    if (!mat || mat.isDisposed()) { mat = doc.createMaterial('árboles/tesela lejana').setRoughnessFactor(1).setMetallicFactor(0); if (velado && g.ex.material.transparente) mat.setAlphaMode('BLEND'); materialDe.set(rol, mat); }
    const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', m.pos)).setAttribute('COLOR_0', acc('VEC3', m.col, true)).setIndices(acc('SCALAR', m.idx)).setMaterial(mat);
    const batch = ext.createInstancedMesh()
      .setAttribute('TRANSLATION', acc('VEC3', new Float32Array(g.arboles.flatMap(a => a.t))))
      .setAttribute('SCALE', acc('VEC3', new Float32Array(g.arboles.flatMap(a => a.s))))
      .setAttribute('_COLOR_0', acc('VEC4', new Uint8Array(g.arboles.flatMap(a => a.c)), true));
    const clave = 'árboles/tesela lejana';
    escena.addChild(doc.createNode(clave).setMesh(doc.createMesh(clave).addPrimitive(prim)).setExtension('EXT_mesh_gpu_instancing', batch)
      .setExtras({ clave, material: { ...g.ex.material, doble: false, rol }, sombra: g.ex.sombra, atributos: {}, lejanoDe: idMedio }));
    total += g.arboles.length; triangulos += g.arboles.length * m.idx.length / 3;
  }
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const glb = Buffer.from(await io.writeBinary(doc));
  antesB += brotliCompressSync(viejo).length; despuesB += brotliCompressSync(glb).length;
  nuevas.push({ madre, glb, uri: `${madre.content.uri.split('.')[0]}.${createHash('sha256').update(glb).digest('hex').slice(0, 10)}.glb` });
}
for (const [id, m] of copas) console.log(`${LEJANO[id].nombre}: copa lejana de ${m.idx.length / 3} triángulos`);
console.log(`nivel 1: ${total} árboles, ${(triangulos / 1e6).toFixed(2)} M triángulos de árboles; ${(antesB / 1e6).toFixed(2)} → ${(despuesB / 1e6).toFixed(2)} MB con brotli`);
if (!SIMULAR) {
  for (const { madre, glb, uri } of nuevas) {
    if (uri === madre.content.uri) continue;
    writeFileSync(join(SALIDA, uri), glb);
    rmSync(join(SALIDA, madre.content.uri));
    madre.content.uri = uri;
  }
  writeFileSync(rutaTileset, JSON.stringify(tileset));
  console.log('Falta: hornear_hlod.mjs, compartir_arboles.mjs, arbol_intermedio.mjs y generar_versiones_datos.mjs');
}
