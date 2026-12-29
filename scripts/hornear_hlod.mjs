// T44 · Vista lejana agrupada (HLOD), fase F9. Se corre DESPUÉS de scripts/bosque_lejano.mjs.
//
// Problema: el nivel 1 del tileset son 20 teselas de 4 km con ~20 primitivas cada una (una por material de vía, una de techos,
// ocho de árboles…): la vista general dibuja ~400 mallas, una llamada de dibujo cada una, aunque en pantalla casi todo mide
// menos de 3 píxeles.
//
// Qué hace: agrupa las 20 teselas del nivel 1 en UNA tesela raíz (n0-0-0.<huella>.glb) con una primitiva por material y por
// modelo de árbol (≈ 24 en total). Es el paso «cada nivel lejano une su tesela en una malla»: sin perder nada de lo que el
// nivel 1 ya trae (cintas ya simplificadas a 8 m, construcciones como techo, todos los árboles con copa ligera), solo que todo el municipio
// en un único archivo y en ≈ 24 llamadas. El cargador usa esa raíz cuando la cámara está lejos (error en pantalla del raíz
// por debajo del umbral) y baja al nivel 1 y siguientes al acercarse.
//
// No necesita el volcado de la escena (327 MB): lee los GLB del nivel 1 que ya están en public/ y los une. Por eso puede
// correrse en segundos y solo añade un GLB al repositorio (Git LFS), sin rehacer los 1.188 de T41.
//
// Cambia además dos números del tileset (los errores geométricos de la raíz y del nivel 1; ver ERROR) y lo valida.
//
// Uso:  node scripts/hornear_hlod.mjs [--salida <carpeta del tileset>] [--informe <archivo.json>] [--cintas <m>]
//         --cintas  error (m) con que se vuelven a simplificar las cintas al unirlas (0 = no: se conservan las del nivel 1)
//       Después: node scripts/compartir_arboles.mjs (saca los modelos de árbol de la raíz nueva)
//       Se puede repetir: quita la raíz anterior y la rehace desde el nivel 1.
import { readFileSync, writeFileSync, existsSync, rmSync, readdirSync, mkdirSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, Extension } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { leerModelos, primitivaDe } from './modelos_arboles.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const SALIDA = resolve(arg('--salida', join(RAIZ, 'public/data/mapa3d/teselas')));
const INFORME = resolve(arg('--informe', join(RAIZ, 'entregables/linea-base-mapas/t44-hlod/hlod.json')));
const CINTAS = +arg('--cintas', 0);

/**
 * Errores geométricos (m) de la raíz y del nivel 1 (los demás, como en T41). Con errorTarget 16 px y un lienzo de 900 px una
 * tesela se dibuja a más de GE × 81,7 m: la raíz a más de 2,8 km y el nivel 1 a más de 2,6 km. La cámara inicial queda a
 * 3,23 km de la caja del municipio (y a 3,45 km de la tesela más cercana del nivel 1): con 40, como antes, la raíz habría
 * pasado al nivel 1 por 1 % de distancia; con 34 hay un 14 % de margen y aguanta lienzos de hasta ~1.000 px de alto.
 * El error del nivel 1 TIENE que ser menor que el de la raíz: 3d-tiles-renderer trata como «siempre se refina» a toda tesela
 * cuyo error es mayor o igual que el de su ancestro más cercano (con 34 y 34 el nivel 1 jamás se dibujaba y se bajaban las
 * teselas de abajo sin necesidad: se midió +1,1 M de triángulos en la calle del parque).
 * El nivel 1 baja de 40 a 32: sus teselas ceden el sitio a las del nivel 2 a 2,6 km en vez de a 3,3 km.
 */
const ERROR_RAIZ = 34;
const ERROR_NIVEL_1 = 32;
/** posiciones en pasos fijos (m) como en el nivel 1 de T41 (POLITICA[1]): las del nivel 1 ya están en esa rejilla */
const PASO = [0.75, 0.25, 0.75], PASO_EDIFICIOS = [1, 0.5, 1];

// ───────────────────────── extensiones (las de T41) ─────────────────────────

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

const srgbALineal = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function colorLineal(hex) {
  if (!hex) return [1, 1, 1, 1];
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => srgbALineal(v / 255)).concat(1);
}

/** Posición en enteros de 16 bits con escala y desplazamiento en el nodo; con paso fijo, en múltiplos del paso (como T41). */
function cuantizarPosicion(datos, paso) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) { if (datos[i + q] < min[q]) min[q] = datos[i + q]; if (datos[i + q] > max[q]) max[q] = datos[i + q]; }
  if (paso && max.every((m, q) => (m - min[q]) / paso[q] < 65000)) {
    const o = min.map((m, q) => Math.floor(m / paso[q]) * paso[q]);
    const out = new Uint16Array(datos.length);
    for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) out[i + q] = Math.round((datos[i + q] - o[q]) / paso[q]);
    const tope = [0, 0, 0];
    for (let i = 0; i < out.length; i += 3) for (let q = 0; q < 3; q++) if (out[i + q] > tope[q]) tope[q] = out[i + q];
    return { out, min: o, max: o.map((v, q) => v + paso[q] * tope[q]), escala: [...paso] };
  }
  const escala = max.map((m, q) => Math.max(1e-6, m - min[q]) / 65535);
  const out = new Uint16Array(datos.length);
  for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) out[i + q] = Math.round((datos[i + q] - min[q]) / escala[q]);
  return { out, min, max, escala };
}

// ───────────────────────── lectura del nivel 1 ─────────────────────────

const sha = b => createHash('sha1').update(b).digest('hex').slice(0, 16);
const bytesDe = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);

/** Une arreglos tipados del mismo tipo. */
function concatenar(lista) {
  const Tipo = lista[0].constructor;
  const out = new Tipo(lista.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of lista) { out.set(a, o); o += a.length; }
  return out;
}

/** Lee un GLB del nivel 1 y suelta sus nodos como «partes» (mallas con posiciones ya en metros de la escena, o instancias). */
async function leerTesela(ruta, modelos) {
  const doc = await io.readBinary(readFileSync(ruta));
  const partes = [];
  for (const n of doc.getRoot().listNodes()) {
    const malla = n.getMesh();
    if (!malla) continue;
    const { modelo, ...ex } = n.getExtras();
    const prim = primitivaDe(n, malla.listPrimitives()[0], modelos);   // con los modelos ya compartidos, la raíz vuelve a llevarlos
    const inst = n.getExtension('EXT_mesh_gpu_instancing');
    const semanticas = prim.listSemantics().sort();
    const meta = Object.fromEntries(semanticas.map(s => { const a = prim.getAttribute(s); return [s, { tipo: a.getType(), normalizado: a.getNormalized(), ctor: a.getArray().constructor.name }]; }));
    const base = { ex, meta, indice: prim.getIndices().getArray() };
    const firma = JSON.stringify([ex.clave, ex.material, ex.sombra, ex.atributos, meta]);
    if (inst) {
      if (n.getTranslation().some(v => v) || n.getScale().some(v => v !== 1)) throw new Error('nodo de instancias con transformación: no soportado');
      const atr = {};
      for (const s of inst.listSemantics()) { const a = inst.getAttribute(s); atr[s] = { tipo: a.getType(), normalizado: a.getNormalized(), datos: a.getArray() }; }
      const geo = {};
      for (const s of semanticas) geo[s] = prim.getAttribute(s).getArray();
      // el modelo del árbol se reconoce por su geometría (no por el orden: una tesela puede no tener alguno)
      const huella = sha(Buffer.concat([...semanticas.map(s => bytesDe(geo[s])), bytesDe(base.indice)]));
      partes.push({ ...base, instancias: atr, geo, firma: firma + '|inst|' + huella });
    } else {
      const P = prim.getAttribute('POSITION').getArray(), o = n.getTranslation(), s = n.getScale();
      const pos = new Float64Array(P.length);
      for (let i = 0; i < P.length; i += 3) for (let q = 0; q < 3; q++) pos[i + q] = P[i + q] * s[q] + o[q];
      const otros = {};
      for (const sem of semanticas) if (sem !== 'POSITION') otros[sem] = prim.getAttribute(sem).getArray();
      partes.push({ ...base, pos, otros, firma });
    }
  }
  return partes;
}

// ───────────────────────── unión ─────────────────────────

/** Orden de caché de meshoptimizer con los vértices renumerados (como T41 › ordenarMalla). */
function ordenar(indice, pos, otros, n) {
  const nuevo = Uint32Array.from(indice);
  const [remap, unicos] = MeshoptEncoder.reorderMesh(nuevo, true, false);
  const mover = (src, k) => {
    const out = new src.constructor(unicos * k);
    for (let i = 0; i < remap.length; i++) { const r = remap[i]; if (r === 0xffffffff) continue; for (let q = 0; q < k; q++) out[r * k + q] = src[i * k + q]; }
    return out;
  };
  return { indice: nuevo, pos: mover(pos, 3), otros: Object.fromEntries(Object.entries(otros).map(([k, a]) => [k, mover(a, a.length / n)])), vertices: unicos };
}

const COMPONENTES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

async function unirNivel1(carpeta, archivos) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  const grupos = new Map();   // firma → partes
  const modelos = await leerModelos(io, carpeta);
  for (const a of archivos) for (const p of await leerTesela(join(carpeta, a), modelos)) (grupos.get(p.firma) ?? grupos.set(p.firma, []).get(p.firma)).push(p);

  const doc = new Document();
  doc.createBuffer();
  const escena = doc.createScene('n0-0-0');
  const cifras = { triangulos: 0, vertices: 0, primitivas: 0, instancias: 0, porClave: {}, rasgos: new Set() };
  const caja = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const ampliar = (x, y, z) => {
    const v = [x, y, z];
    for (let q = 0; q < 3; q++) { if (v[q] < caja.min[q]) caja.min[q] = v[q]; if (v[q] > caja.max[q]) caja.max[q] = v[q]; }
  };
  const material = (ex) => {
    const d = ex.material;
    const mat = doc.createMaterial(ex.clave).setBaseColorFactor(colorLineal(d.color)).setDoubleSided(!!d.doble).setRoughnessFactor(1).setMetallicFactor(0);
    if (d.transparente) mat.setAlphaMode('BLEND');
    return mat;
  };
  const accesor = (sem, meta, datos) => doc.createAccessor(sem).setType(meta.tipo).setArray(datos).setNormalized(meta.normalizado);
  let instExt = null;
  const mallasModelo = new Map();

  // las cintas y construcciones primero y los árboles al final, como en las teselas de T41
  const ordenGrupos = [...grupos.entries()].sort((a, b) => (a[1][0].instancias ? 1 : 0) - (b[1][0].instancias ? 1 : 0));
  for (const [firma, partes] of ordenGrupos) {
    const { ex, meta } = partes[0];
    const prim = doc.createPrimitive();
    if (partes[0].instancias) {
      // árboles: las instancias de todas las teselas, en un solo nodo por modelo
      instExt ??= doc.createExtension(EXTMeshGPUInstancing).setRequired(true);
      for (const [sem, a] of Object.entries(partes[0].geo)) prim.setAttribute(sem, accesor(sem, meta[sem], a));
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(partes[0].indice));
      prim.setMaterial(material(ex));
      const malla = doc.createMesh(ex.clave).addPrimitive(prim);
      const batch = instExt.createInstancedMesh();
      let n = 0;
      for (const sem of Object.keys(partes[0].instancias)) {
        const m = partes[0].instancias[sem];
        batch.setAttribute(sem, doc.createAccessor().setType(m.tipo).setArray(concatenar(partes.map(p => p.instancias[sem].datos))).setNormalized(m.normalizado));
      }
      for (const p of partes) n += p.instancias.TRANSLATION.datos.length / 3;
      const nodo = doc.createNode(ex.clave).setMesh(malla).setExtension('EXT_mesh_gpu_instancing', batch).setExtras(ex);
      escena.addChild(nodo);
      // caja: la del modelo (escala 1) alrededor de cada posición; cota con la escala mayor, como el generador
      const P = partes[0].geo.POSITION;
      const cm = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let i = 0; i < P.length; i += 3) for (let q = 0; q < 3; q++) { cm.min[q] = Math.min(cm.min[q], P[i + q]); cm.max[q] = Math.max(cm.max[q], P[i + q]); }
      for (const p of partes) {
        const T = p.instancias.TRANSLATION.datos, S = p.instancias.SCALE.datos;
        for (let i = 0; i < T.length / 3; i++) {
          const e = Math.max(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]), x = T[i * 3], y = T[i * 3 + 1], z = T[i * 3 + 2];
          ampliar(x + cm.min[0] * e, y + cm.min[1] * e, z + cm.min[2] * e);
          ampliar(x + cm.max[0] * e, y + cm.max[1] * e, z + cm.max[2] * e);
          ampliar(x - cm.max[0] * e, y, z - cm.max[2] * e);
        }
      }
      const tri = partes[0].indice.length / 3;
      cifras.instancias += n; cifras.primitivas++; cifras.triangulos += tri * n;
      cifras.porClave[ex.clave] = (cifras.porClave[ex.clave] ?? 0) + n;
      continue;
    }
    // mallas: se concatenan vértices e índices
    let desde = 0;
    const idx = [], pos = [], otros = {};
    for (const p of partes) {
      pos.push(p.pos);
      for (const [k, a] of Object.entries(p.otros)) (otros[k] ??= []).push(a);
      const i = Uint32Array.from(p.indice);
      for (let j = 0; j < i.length; j++) i[j] += desde;
      idx.push(i);
      desde += p.pos.length / 3;
    }
    let indice = concatenar(idx), posiciones = concatenar(pos);
    let atributos = Object.fromEntries(Object.entries(otros).map(([k, l]) => [k, concatenar(l)]));
    if (CINTAS && !['edificios', 'franjas', 'fachadas'].includes(ex.clave.split('/')[0])) {
      const [s] = MeshoptSimplifier.simplify(indice, Float32Array.from(posiciones), 3, 0, CINTAS, ['ErrorAbsolute', 'Prune']);
      indice = s;
    }
    const o = ordenar(indice, posiciones, atributos, posiciones.length / 3);
    if (!o.indice.length) continue;
    const paso = ex.clave.startsWith('edificios/') ? PASO_EDIFICIOS : PASO;
    const c = cuantizarPosicion(o.pos, paso);
    ampliar(...c.min); ampliar(...c.max);
    const nodo = doc.createNode(ex.clave).setTranslation(c.min).setScale(c.escala);
    prim.setAttribute('POSITION', accesor('POSITION', meta.POSITION, c.out));
    for (const [sem, datos] of Object.entries(o.otros)) {
      prim.setAttribute(sem, accesor(sem, meta[sem], datos));
      if (sem === '_FEATURE_ID_0') for (const r of datos) cifras.rasgos.add(r);
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(o.vertices < 65536 ? Uint16Array.from(o.indice) : o.indice));
    prim.setMaterial(material(ex));
    nodo.setMesh(doc.createMesh(ex.clave).addPrimitive(prim)).setExtras(ex);
    escena.addChild(nodo);
    const tri = o.indice.length / 3;
    cifras.triangulos += tri; cifras.vertices += o.vertices; cifras.primitivas++;
    cifras.porClave[ex.clave] = (cifras.porClave[ex.clave] ?? 0) + tri;
  }
  if (doc.getRoot().listMeshes().some(me => me.listPrimitives().some(p => p.getAttribute('_FEATURE_ID_0')))) doc.createExtension(EXTMeshFeatures);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const glb = await io.writeBinary(doc);
  const nombre = `n0-0-0.${createHash('sha256').update(glb).digest('hex').slice(0, 10)}.glb`;
  writeFileSync(join(SALIDA, nombre), glb);
  return {
    archivo: nombre, bytes: glb.byteLength, gzip: gzipSync(glb, { level: 9 }).byteLength,
    brotli: brotliCompressSync(glb, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } }).byteLength,
    ...cifras, rasgos: cifras.rasgos.size, caja,
  };
}

/** caja de la escena (Y arriba) → boundingVolume.box de 3D Tiles (Z arriba): (x, y, z) → (x, −z, y) */
const cajaTiles = ({ min, max }) => {
  const c = [0, 1, 2].map(q => (min[q] + max[q]) / 2), h = [0, 1, 2].map(q => Math.max(0.01, (max[q] - min[q]) / 2));
  return [c[0], -c[2], c[1], h[0], 0, 0, 0, h[2], 0, 0, 0, h[1]].map(v => Math.round(v * 100) / 100 + 0);
};
const cajaDe = b => ({ min: [b[0] - b[3], b[1] - b[7], b[2] - b[11]], max: [b[0] + b[3], b[1] + b[7], b[2] + b[11]] });
const dentro = (a, b, eps = 0.6) => a.min.every((v, q) => v >= b.min[q] - eps) && a.max.every((v, q) => v <= b.max[q] + eps);

// ───────────────────────── principal ─────────────────────────

const rutaTileset = join(SALIDA, 'tileset.json');
const tileset = JSON.parse(readFileSync(rutaTileset, 'utf8'));
// raíz anterior (si se repite): fuera
if (tileset.root.content) {
  const vieja = join(SALIDA, tileset.root.content.uri);
  if (existsSync(vieja)) rmSync(vieja);
  delete tileset.root.content;
}
for (const f of readdirSync(SALIDA)) if (/^n0-/.test(f) && f.endsWith('.glb')) rmSync(join(SALIDA, f));
const hijos = tileset.root.children;
if (!hijos?.length || hijos.some(h => !h.content)) throw new Error('el tileset no tiene el nivel 1 con contenido');
const t0 = Date.now();
const r = await unirNivel1(SALIDA, hijos.map(h => h.content.uri));

// ── validación contra el nivel 1: la suma de las 20 teselas es lo que lleva la raíz (triángulos por clave, instancias, construcciones)
const errores = [];
const falla = m => { if (errores.length < 50) errores.push(m); };
{
  const suma = { porClave: {}, rasgos: new Set() };
  for (const h of hijos) {
    const doc = await io.readBinary(readFileSync(join(SALIDA, h.content.uri)));
    for (const n of doc.getRoot().listNodes()) {
      const m = n.getMesh();
      if (!m) continue;
      const clave = n.getExtras().clave, p = m.listPrimitives()[0], inst = n.getExtension('EXT_mesh_gpu_instancing');
      suma.porClave[clave] = (suma.porClave[clave] ?? 0) + (inst ? inst.getAttribute('TRANSLATION').getCount() : p.getIndices().getCount() / 3);
      const F = p.getAttribute('_FEATURE_ID_0');
      if (F) for (const v of F.getArray()) suma.rasgos.add(v);
    }
  }
  for (const [k, v] of Object.entries(suma.porClave)) if (Math.round(r.porClave[k] ?? 0) !== Math.round(v) && !(CINTAS && !k.startsWith('edificios') && !k.startsWith('árboles'))) falla(`raíz: ${k} tiene ${r.porClave[k] ?? 0} y el nivel 1 ${v}`);
  for (const k of Object.keys(r.porClave)) if (!(k in suma.porClave)) falla(`raíz: ${k} no está en el nivel 1`);
  if (r.rasgos !== suma.rasgos.size) falla(`raíz: ${r.rasgos} construcciones y el nivel 1 ${suma.rasgos.size}`);
  r.nivel1 = { teselas: hijos.length, ...suma.porClave, construcciones: suma.rasgos.size };
}

// ── tileset: la raíz lleva contenido y los errores geométricos nuevos
const cajaRaiz = cajaDe(tileset.root.boundingVolume.box);
const cajaZ = { min: [r.caja.min[0], -r.caja.max[2], r.caja.min[1]], max: [r.caja.max[0], -r.caja.min[2], r.caja.max[1]] };   // Y arriba → Z arriba
if (!dentro(cajaZ, cajaRaiz)) falla('el contenido de la raíz se sale de su caja');
tileset.root.content = { uri: r.archivo };
tileset.root.geometricError = ERROR_RAIZ;
tileset.geometricError = ERROR_RAIZ * 2;
for (const h of hijos) h.geometricError = ERROR_NIVEL_1;
if (tileset.extras?.niveles) {
  tileset.extras.niveles[0] = { ...tileset.extras.niveles[0], error: ERROR_RAIZ, contenido: 'unión del nivel 1 (T44)' };
  tileset.extras.niveles[1] = { ...tileset.extras.niveles[1], error: ERROR_NIVEL_1 };
}
tileset.asset.generator = (tileset.asset.generator ?? '').replace(/ \+ scripts\/hornear_hlod.*/, '') + ' + scripts/hornear_hlod.mjs (T44)';
// errores que bajan de padre a hijo (estrictamente: ver ERROR_RAIZ)
const bajan = (t, ge) => { if (t.geometricError >= ge) falla(`error geométrico ${t.geometricError} no baja respecto del padre (${ge}): el cargador lo trataría como «siempre se refina»`); for (const h of t.children ?? []) bajan(h, t.geometricError); };
bajan(tileset.root, Infinity);
writeFileSync(rutaTileset, JSON.stringify(tileset));

const informe = { generado: new Date().toISOString(), segundos: (Date.now() - t0) / 1000, errorRaiz: ERROR_RAIZ, errorNivel1: ERROR_NIVEL_1, cintas: CINTAS, raiz: r, errores };
mkdirSync(dirname(INFORME), { recursive: true });
writeFileSync(INFORME, JSON.stringify(informe, (k, v) => (v instanceof Set ? v.size : v), 1));
console.log(`[t44] raíz ${r.archivo}: ${(r.bytes / 1e6).toFixed(2)} MB (${(r.brotli / 1e6).toFixed(2)} brotli), ${r.primitivas} primitivas, ${(r.triangulos / 1e6).toFixed(2)} M triángulos, ${r.instancias} instancias, ${r.rasgos} construcciones, ${informe.segundos.toFixed(1)} s`);
if (errores.length) { console.error('[t44] VALIDACIÓN: ' + errores.length + ' errores\n  ' + errores.join('\n  ')); process.exit(1); }
console.log('[t44] validación: bien (mismos triángulos por clave, instancias y construcciones que las 20 teselas del nivel 1)');
