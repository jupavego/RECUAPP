// T50 · Hornea la zona de prueba del mapa 3D (parque principal y manzanas alrededor) a OGC 3D Tiles 1.1 + glTF (GLB con
// meshopt), en coordenadas locales de la escena (no ECEF). Semilla del generador de T41.
//
// HISTÓRICO: lo reemplaza scripts/hornear_teselas.mjs (T41), que hornea todo el municipio; la app ya no tiene ?tiles=poc
// ni produce este formato de volcado. Se deja como referencia del README de T50.
//
// Entrada: el volcado que deja el mapa con ?tiles=volcar (capas/teselas3d.ts → scripts/t50_recibir_volcado.py):
//   volcado.json  manifiesto: zona, rasgos (edificios públicos con identidad) y una entrada por malla × tesela
//   volcado.bin   Float32 por atributo y Uint32 por índice, sin alzado (la Y de base del componente)
// Salida (public/data/mapa3d/teselas-poc/):
//   tileset.json  raíz de 400 × 400 m con su contenido grueso (sin fachadas ni franjas) y 4 hijas de 200 m con todo,
//                 refine REPLACE; el error geométrico de la raíz hace que las hijas entren a ~900 m, como las fachadas hoy
//   raiz.glb, t0.glb … t3.glb
//
// Cada GLB lleva un nodo por clave de material «grupo/malla» (extras: clave, atributos propios, sombras, orden): todas las
// mallas de la app con la misma clave se funden en una primitiva (menos llamadas de dibujo). Los atributos propios van como
// _NOMBRE (glTF 2.0 §3.7.2.1); el edificio público de cada vértice va en _FEATURE_ID_0 con EXT_mesh_features, y la tabla
// de rasgos (clave estable, nombre, categoría) en tileset.json › extras.rasgos.
//
// Uso:  node scripts/hornear_teselas_poc.mjs [--volcado <carpeta>] [--salida <carpeta>] [--sin-meshopt] [--cuantizar]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, Extension } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const VOLCADO = resolve(arg('--volcado', join(RAIZ, 'entregables/linea-base-mapas/t50-poc-3dtiles/volcado')));
const SALIDA = resolve(arg('--salida', join(RAIZ, 'public/data/mapa3d/teselas-poc')));
const MESHOPT = !process.argv.includes('--sin-meshopt');
const CUANTIZAR = process.argv.includes('--cuantizar');

/** solo en el nivel fino (las hijas): hoy también se ven solo de cerca (fachadas) o son detalle fino (rayas de carril) */
const SOLO_FINO = new Set(['fachadas', 'franjas']);
/**
 * Error geométrico de la raíz: con errorTarget 16 px, un lienzo de 900 px de alto y 38° de campo (los de T14), las hijas
 * reemplazan a la raíz a menos de ~900 m, la DISTANCIA_FACHADA de capas/edificios.ts. 16 × 900 × 2·tan(19°) / 900 ≈ 11.
 */
const ERROR_RAIZ = 11;
/** el alzado de veredas sube las construcciones hasta ALZA_ELEGIDA + 30 m (acolchar del componente): las cajas lo cubren */
const ALZA_MAX = 200;
const NOMBRE_GLTF = { position: 'POSITION', normal: 'NORMAL', uv: 'TEXCOORD_0', color: 'COLOR_0' };
const TIPO = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };

/** EXT_mesh_features mínimo: un featureId por primitiva que tenga _FEATURE_ID_0 (sin tabla de propiedades). */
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
        const distintos = new Set(a.getArray());
        const p = json.meshes[mi].primitives[j];
        p.extensions = { ...(p.extensions ?? {}), EXT_mesh_features: { featureIds: [{ featureCount: distintos.size, attribute: 0 }] } };
      });
    }
    return this;
  }
}

const srgbALineal = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function colorLineal(hex) {
  if (!hex) return [1, 1, 1, 1];
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => srgbALineal(v / 255)).concat(1);
}

const manifiesto = JSON.parse(readFileSync(join(VOLCADO, 'volcado.json'), 'utf8'));
const bin = readFileSync(join(VOLCADO, 'volcado.bin'));
const f32 = (desde, n) => new Float32Array(bin.buffer.slice(bin.byteOffset + desde, bin.byteOffset + desde + n * 4));
const u32 = (desde, n) => new Uint32Array(bin.buffer.slice(bin.byteOffset + desde, bin.byteOffset + desde + n * 4));

/** Funde las entradas del volcado con la misma clave y los mismos atributos en una sola malla. */
function fundir(entradas) {
  const porClave = new Map();
  for (const e of entradas) {
    const firma = e.clave + '|' + Object.keys(e.atributos).sort().join(',');
    if (!porClave.has(firma)) porClave.set(firma, []);
    porClave.get(firma).push(e);
  }
  return [...porClave.values()].map(lista => {
    const primero = lista[0];
    const nombres = Object.keys(primero.atributos);
    const vertices = lista.reduce((s, e) => s + e.atributos.position.cuenta, 0);
    const indices = lista.reduce((s, e) => s + e.indice.cuenta, 0);
    const atributos = Object.fromEntries(nombres.map(k => [k, { n: primero.atributos[k].n, datos: new Float32Array(vertices * primero.atributos[k].n) }]));
    const indice = new Uint32Array(indices);
    let v0 = 0, i0 = 0;
    for (const e of lista) {
      const nv = e.atributos.position.cuenta;
      for (const k of nombres) {
        const a = e.atributos[k];
        atributos[k].datos.set(f32(a.desde, nv * a.n), v0 * a.n);
      }
      const idx = u32(e.indice.desde, e.indice.cuenta);
      for (let j = 0; j < idx.length; j++) indice[i0 + j] = idx[j] + v0;
      v0 += nv; i0 += idx.length;
    }
    return { clave: primero.clave, grupo: primero.grupo, material: primero.material, sombra: primero.sombra, orden: primero.orden, atributos, indice, vertices };
  });
}

/**
 * Cuantiza la posición a enteros de 16 bits con la escala y el desplazamiento en el nodo (KHR_mesh_quantization), como el
 * quantize() de glTF-Transform. Solo para medir bytes: el alzado de veredas escribe la Y en metros y no funciona así.
 */
function cuantizarPosicion(datos) {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) { min[q] = Math.min(min[q], datos[i + q]); max[q] = Math.max(max[q], datos[i + q]); }
  const escala = max.map((m, q) => Math.max(1e-6, m - min[q]) / 65535);
  const out = new Uint16Array(datos.length);
  for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) out[i + q] = Math.round((datos[i + q] - min[q]) / escala[q]);
  return { out, min, escala };
}

/**
 * Con --cuantizar, el resto de atributos en el tipo más chico que los guarda (KHR_mesh_quantization): normales en Int8
 * normalizado, colores y valores entre 0 y 1 en Uint8 normalizado, enteros (pieza, rasgo) en Int8/Uint8/Uint16.
 * Las coordenadas de textura quedan en Float32 (pasan de 1: necesitarían KHR_texture_transform).
 */
function cuantizarAtributo(k, datos) {
  let min = Infinity, max = -Infinity, enteros = true;
  for (const v of datos) { if (v < min) min = v; if (v > max) max = v; if (enteros && v !== Math.round(v)) enteros = false; }
  if (k === 'normal') return { datos: Int8Array.from(datos, v => Math.round(Math.max(-1, Math.min(1, v)) * 127)), normalizado: true };
  if (k === 'uv') return null;
  if (enteros) {
    if (min >= 0 && max < 256) return { datos: Uint8Array.from(datos), normalizado: false };
    if (min >= -128 && max < 128) return { datos: Int8Array.from(datos), normalizado: false };
    if (min >= 0 && max < 65536) return { datos: Uint16Array.from(datos), normalizado: false };
    return null;
  }
  if (min >= 0 && max <= 1) return { datos: Uint8Array.from(datos, v => Math.round(v * 255)), normalizado: true };
  return null;
}

async function escribirGlb(nombre, mallas) {
  const doc = new Document();
  doc.createBuffer();
  const escena = doc.createScene('zona T50');
  const cuenta = { triangulos: 0, vertices: 0, primitivas: 0 };
  const caja = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const m of mallas) {
    const prim = doc.createPrimitive();
    const atributosPropios = {};
    const nodo = doc.createNode(m.clave);
    for (const [k, a] of Object.entries(m.atributos)) {
      const gl = NOMBRE_GLTF[k] ?? (k.startsWith('_') ? k.toUpperCase() : `_${k.toUpperCase()}`);
      if (!NOMBRE_GLTF[k] && !k.startsWith('_')) atributosPropios[gl.toLowerCase()] = k;   // GLTFLoader los pasa a minúsculas
      let datos = a.datos;
      if (k === 'position') {
        for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) { caja.min[q] = Math.min(caja.min[q], datos[i + q]); caja.max[q] = Math.max(caja.max[q], datos[i + q]); }
        if (CUANTIZAR) {
          const c = cuantizarPosicion(datos);
          datos = c.out;
          nodo.setTranslation(c.min).setScale(c.escala);
        }
      }
      let normalizado = false;
      if (CUANTIZAR && k !== 'position') {
        const q = cuantizarAtributo(k, datos);
        if (q) ({ datos, normalizado } = q);
      }
      const acc = doc.createAccessor(gl).setType(TIPO[a.n]).setArray(datos).setNormalized(normalizado);
      prim.setAttribute(gl, acc);
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(m.vertices < 65536 ? Uint16Array.from(m.indice) : m.indice));
    const mat = doc.createMaterial(m.clave)
      .setBaseColorFactor(colorLineal(m.material.color))
      .setDoubleSided(!!m.material.doble)
      .setRoughnessFactor(1).setMetallicFactor(0);
    if (m.material.transparente) mat.setAlphaMode('BLEND');
    prim.setMaterial(mat);
    const malla = doc.createMesh(m.clave).addPrimitive(prim);
    nodo.setMesh(malla).setExtras({ clave: m.clave, atributos: atributosPropios, sombra: m.sombra, orden: m.orden });
    escena.addChild(nodo);
    cuenta.triangulos += m.indice.length / 3;
    cuenta.vertices += m.vertices;
    cuenta.primitivas++;
  }
  if (doc.getRoot().listMeshes().some(me => me.listPrimitives().some(p => p.getAttribute('_FEATURE_ID_0')))) doc.createExtension(EXTMeshFeatures);
  if (CUANTIZAR) doc.createExtension(KHRMeshQuantization).setRequired(true);
  if (MESHOPT) doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTMeshFeatures]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const glb = await io.writeBinary(doc);
  writeFileSync(join(SALIDA, nombre), glb);
  return {
    archivo: nombre, bytes: glb.byteLength,
    gzip: gzipSync(glb, { level: 9 }).byteLength,
    brotli: brotliCompressSync(glb, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } }).byteLength,
    ...cuenta, caja,
  };
}

/** caja de la escena (Y arriba) → boundingVolume.box de 3D Tiles (Z arriba): (x, y, z) → (x, −z, y) */
function cajaTiles({ min, max }) {
  max = [max[0], max[1] + ALZA_MAX, max[2]];
  const c = [0, 1, 2].map(q => (min[q] + max[q]) / 2), h = [0, 1, 2].map(q => (max[q] - min[q]) / 2);
  return { box: [c[0], -c[2], c[1], h[0], 0, 0, 0, h[2], 0, 0, 0, h[1]] };
}

await MeshoptEncoder.ready;
if (existsSync(SALIDA)) rmSync(SALIDA, { recursive: true });
mkdirSync(SALIDA, { recursive: true });

const cifras = [];
const hijas = [];
for (let celda = 0; celda < 4; celda++) {
  const entradas = manifiesto.mallas.filter(m => m.celda === celda);
  if (!entradas.length) continue;
  const c = await escribirGlb(`t${celda}.glb`, fundir(entradas));
  cifras.push(c);
  hijas.push({ boundingVolume: cajaTiles(c.caja), geometricError: 0, content: { uri: `t${celda}.glb` } });
}
const raiz = await escribirGlb('raiz.glb', fundir(manifiesto.mallas.filter(m => !SOLO_FINO.has(m.grupo))));
cifras.unshift(raiz);
const todo = { min: [0, 1, 2].map(q => Math.min(...cifras.map(c => c.caja.min[q]))), max: [0, 1, 2].map(q => Math.max(...cifras.map(c => c.caja.max[q]))) };
const tileset = {
  asset: { version: '1.1', generator: 'RECUAPP scripts/hornear_teselas_poc.mjs (T50)', tilesetVersion: manifiesto.volcado },
  geometricError: 60,
  root: {
    boundingVolume: cajaTiles(todo),
    geometricError: ERROR_RAIZ,
    refine: 'REPLACE',
    content: { uri: 'raiz.glb' },
    children: hijas,
  },
  extras: {
    nota: 'Coordenadas locales de la escena del mapa 3D de Girardota (m; x este, z sur, y arriba ×1,6 en el glTF); no ECEF.',
    zona: manifiesto.zona,
    grupos: manifiesto.grupos,
    rasgos: manifiesto.rasgos,
  },
};
writeFileSync(join(SALIDA, 'tileset.json'), JSON.stringify(tileset));
const total = cifras.reduce((s, c) => ({ bytes: s.bytes + c.bytes, gzip: s.gzip + c.gzip, brotli: s.brotli + c.brotli }), { bytes: 0, gzip: 0, brotli: 0 });
const informe = { meshopt: MESHOPT, cuantizado: CUANTIZAR, volcado: { mallas: manifiesto.mallas.length, bytes: bin.byteLength }, archivos: cifras.map(({ caja, ...r }) => r), total };
console.log(JSON.stringify(informe, null, 1));
writeFileSync(join(VOLCADO, '..', `horneado${MESHOPT ? '' : '-sin-meshopt'}${CUANTIZAR ? '-cuantizado' : ''}.json`), JSON.stringify(informe, null, 1));
