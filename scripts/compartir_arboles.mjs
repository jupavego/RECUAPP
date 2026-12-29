// Un solo juego de modelos de árbol para todo el tileset. Se corre AL FINAL: hornear_teselas.mjs (T41) → hornear_hlod.mjs
// (T44) → este. Después, arbol_intermedio.mjs, que añade a arboles.glb los modelos de media distancia (aquí se quitan).
//
// Problema: cada tesela llevaba dentro los modelos de sus árboles. En las hojas eran 64,9 de 164,5 MB, copias de los mismos
// 96 KB (docs/biomas-3d/investigacion.md): se bajaban y se subían a la GPU una vez por tesela.
//
// Qué hace: deja los modelos una vez en arboles.glb (un nodo por modelo, extras.modelo) y en cada tesela solo las instancias
// (posición, giro, escala, color), con extras.modelo y un triángulo sin área en el sitio de la geometría. La app pone el modelo
// al llegar la tesela (capas/teselas3d.ts › reconectar). No necesita el volcado de la escena. Se puede repetir.
//
// Antes de reemplazar compara cada tesela nueva con la anterior: los mismos nodos, extras y datos, valor por valor, y para cada
// grupo de árboles el mismo modelo. Si algo difiere, no toca la carpeta.
//
// Uso:  node scripts/compartir_arboles.mjs [--salida <carpeta del tileset>] [--informe <archivo.json>] [--simular]
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, copyFileSync, rmSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, Extension } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { ARCHIVO_MODELOS, leerModelos, primitivaDe } from './modelos_arboles.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const SALIDA = resolve(arg('--salida', join(RAIZ, 'public/data/mapa3d/teselas')));
const INFORME = resolve(arg('--informe', join(RAIZ, 'entregables/linea-base-mapas/arboles-compartidos/horneado.json')));
const SIMULAR = process.argv.includes('--simular');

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
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTMeshFeatures, EXTMeshGPUInstancing])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const comprimir = doc => {
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
};

const bytesDe = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
/** Contenido exacto de un accesor: tipo, normalizado y valores. */
const sumar = (h, nombre, a) => {
  const d = a.getArray();
  h.update(`${nombre}|${a.getType()}|${a.getNormalized()}|${d.constructor.name}|${d.length}|`).update(bytesDe(d));
};
/**
 * Cada triángulo empezando por su índice menor, sin cambiar el sentido: el códec de índices de meshopt puede devolver (a, b, c)
 * como (b, c, a), que es el mismo triángulo.
 */
function indiceNormalizado(a) {
  const v = a.getArray(), out = new Uint32Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    const k = v[i] <= v[i + 1] && v[i] <= v[i + 2] ? 0 : v[i + 1] <= v[i + 2] ? 1 : 2;
    for (let q = 0; q < 3; q++) out[i + q] = v[i + (k + q) % 3];
  }
  return out;
}
function huellaPrimitiva(p) {
  const h = createHash('sha256');
  for (const s of p.listSemantics().sort()) sumar(h, s, p.getAttribute(s));
  return h.update(bytesDe(indiceNormalizado(p.getIndices()))).digest('hex');
}
/** Lo que dibuja una tesela, nodo por nodo; los árboles, con la geometría de su modelo. */
function huellaTesela(doc, modelos) {
  return doc.getRoot().listNodes().filter(n => n.getMesh()).map(n => {
    const h = createHash('sha256');
    const { modelo, ...extras } = n.getExtras();
    h.update(JSON.stringify([n.getName(), n.getTranslation(), n.getRotation(), n.getScale(), extras]));
    h.update(huellaPrimitiva(primitivaDe(n, n.getMesh().listPrimitives()[0], modelos)));
    const inst = n.getExtension('EXT_mesh_gpu_instancing');
    if (inst) for (const s of inst.listSemantics().sort()) sumar(h, s, inst.getAttribute(s));
    return h.digest('hex');
  }).join('\n');
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const t0 = Date.now();
const rutaTileset = join(SALIDA, 'tileset.json');
const tileset = JSON.parse(readFileSync(rutaTileset, 'utf8'));
const contenidos = [];
(function recorrer(t) { if (t.content) contenidos.push(t.content); (t.children ?? []).forEach(recorrer); })(tileset.root);

const anteriores = await leerModelos(io, SALIDA);
/** id → datos del modelo. El id es la huella de su geometría: el mismo en cada horneado. */
const modelos = new Map();
const guardar = p => {
  const id = huellaPrimitiva(p).slice(0, 10);
  if (!modelos.has(id)) {
    const dato = a => ({ tipo: a.getType(), normalizado: a.getNormalized(), datos: a.getArray().slice() });
    modelos.set(id, { atributos: Object.fromEntries(p.listSemantics().map(s => [s, dato(p.getAttribute(s))])), indice: dato(p.getIndices()) });
  }
  return id;
};

const tmp = mkdtempSync(join(tmpdir(), 'arboles-'));
const cifras = { antesMB: 0, despuesMB: 0, teselas: contenidos.length, conArboles: 0, porNivel: {} };
const huellas = new Map();
const nuevos = [];
try {
  for (const c of contenidos) {
    const glb = readFileSync(join(SALIDA, c.uri));
    const doc = await io.readBinary(glb);
    huellas.set(c, huellaTesela(doc, anteriores));
    const base = c.uri.split('.')[0], nivel = base.split('-')[0];
    const n = cifras.porNivel[nivel] ??= { antesMB: 0, despuesMB: 0 };
    let hueco = null, cambio = false;
    for (const nodo of doc.getRoot().listNodes()) {
      const malla = nodo.getMesh();
      if (!malla || !nodo.getExtension('EXT_mesh_gpu_instancing')) continue;
      const prim = malla.listPrimitives()[0], ex = nodo.getExtras();
      const id = guardar(primitivaDe(nodo, prim, anteriores));
      if (ex.modelo === id) continue;
      hueco ??= {
        p: doc.createAccessor('sin área').setType('VEC3').setArray(new Float32Array(9)),
        i: doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2])),
      };
      const viejos = [...prim.listAttributes(), prim.getIndices()], mat = prim.getMaterial();
      malla.removePrimitive(prim);
      prim.dispose();
      const vivo = x => x.listParents().some(q => q !== doc.getRoot());
      for (const a of viejos) if (!vivo(a)) a.dispose();
      if (mat && !vivo(mat)) mat.dispose();
      malla.addPrimitive(doc.createPrimitive().setAttribute('POSITION', hueco.p).setIndices(hueco.i));
      nodo.setExtras({ ...ex, modelo: id });
      cambio = true;
    }
    let salida = glb, uri = c.uri;
    if (cambio) {
      comprimir(doc);
      salida = Buffer.from(await io.writeBinary(doc));
      uri = `${base}.${createHash('sha256').update(salida).digest('hex').slice(0, 10)}.glb`;
      cifras.conArboles++;
      writeFileSync(join(tmp, uri), salida);
      nuevos.push({ c, uri, viejo: c.uri });
    }
    n.antesMB += glb.byteLength / 1048576; n.despuesMB += salida.byteLength / 1048576;
    cifras.antesMB += glb.byteLength / 1048576; cifras.despuesMB += salida.byteLength / 1048576;
  }

  // los modelos, en orden de id para que el archivo no dependa del recorrido
  const docM = new Document();
  docM.createBuffer();
  const escena = docM.createScene('modelos de árbol');
  cifras.modelos = [];
  for (const [id, m] of [...modelos].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const acc = d => docM.createAccessor().setType(d.tipo).setNormalized(d.normalizado).setArray(d.datos);
    const prim = docM.createPrimitive().setIndices(acc(m.indice));
    for (const [s, d] of Object.entries(m.atributos)) prim.setAttribute(s, acc(d));
    escena.addChild(docM.createNode(id).setMesh(docM.createMesh(id).addPrimitive(prim)).setExtras({ modelo: id }));
    cifras.modelos.push({ id, triangulos: m.indice.datos.length / 3 });
  }
  comprimir(docM);
  const glbM = Buffer.from(await io.writeBinary(docM));
  writeFileSync(join(tmp, ARCHIVO_MODELOS), glbM);
  cifras.arbolesKB = +(glbM.byteLength / 1024).toFixed(1);

  // comparación con lo que había, leyendo lo escrito
  const escritos = await leerModelos(io, tmp);
  const distintas = [];
  for (const { c, uri } of nuevos) if (huellaTesela(await io.readBinary(readFileSync(join(tmp, uri))), escritos) !== huellas.get(c)) distintas.push(uri);
  if (distintas.length) throw new Error(`${distintas.length} teselas no dibujan lo mismo que antes (${distintas.slice(0, 5).join(', ')}): no se cambió nada`);
  cifras.comparadas = nuevos.length;

  if (!SIMULAR) {
    for (const { c, uri } of nuevos) { copyFileSync(join(tmp, uri), join(SALIDA, uri)); c.uri = uri; }
    copyFileSync(join(tmp, ARCHIVO_MODELOS), join(SALIDA, ARCHIVO_MODELOS));
    writeFileSync(rutaTileset, JSON.stringify(tileset));
    const usados = new Set(contenidos.map(c => c.uri));
    for (const { viejo } of nuevos) if (!usados.has(viejo)) rmSync(join(SALIDA, viejo));
    const sobran = readdirSync(SALIDA).filter(f => f.endsWith('.glb') && f !== ARCHIVO_MODELOS && !usados.has(f));
    if (sobran.length) console.warn(`AVISO: ${sobran.length} GLB no están en el tileset: ${sobran.slice(0, 3).join(', ')}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
const redondear = o => { for (const k in o) { if (typeof o[k] === 'number') o[k] = +o[k].toFixed(2); else if (o[k] && typeof o[k] === 'object') redondear(o[k]); } return o; };
redondear(cifras);
if (!SIMULAR) { mkdirSync(dirname(INFORME), { recursive: true }); writeFileSync(INFORME, JSON.stringify({ generado: new Date().toISOString(), ...cifras }, null, 1)); }
console.log(JSON.stringify(cifras, null, 1));
console.log(`${SIMULAR ? 'SIMULADO' : 'listo'} en ${((Date.now() - t0) / 1000).toFixed(0)} s: ${cifras.antesMB} → ${cifras.despuesMB} MB`);
