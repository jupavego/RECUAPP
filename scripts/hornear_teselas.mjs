// T41 · Generador de teselas OGC 3D Tiles 1.1 + glTF del mapa 3D de Girardota (fase F9). Sucede a la semilla de T50
// (scripts/hornear_teselas_poc.mjs).
//
// Entrada: el volcado que deja el mapa con ?tiles=volcar (capas/teselas3d.ts → scripts/t41_volcar.py): las mallas tal
// como las arma el navegador hoy, enteras y de todo el municipio, en coordenadas de la escena (m; x este, z sur, y arriba).
//   volcado.json  manifiesto: una entrada por malla (grupo, clave «grupo/malla», descripción del material, sombras,
//                 atributos e índice) o por malla instanciada (árboles: geometría y matrices compartidas), y el techo de
//                 cada construcción
//   volcado.bin   Float32 por atributo y Uint32 por índice
//
// Salida (public/data/mapa3d/teselas/):
//   tileset.json  3D Tiles 1.1 en coordenadas locales de la escena (no ECEF), cajas en Z arriba: (x, y, z) → (x, −z, y).
//                 Árbol: raíz del municipio → 4 km → 2 km → 1 km → hojas de 500 m, refine REPLACE. Cada triángulo va
//                 entero en la celda de su centro (sin costuras); la caja de cada tesela es la de su contenido y sus hijas.
//   n<nivel>-<i>-<j>.<huella>.glb   GLB con EXT_meshopt_compression + KHR_mesh_quantization: un nodo por clave de material
//                 (extras: clave, material, sombra, atributos), una primitiva por nodo. Las construcciones llevan
//                 _FEATURE_ID_0 (índice en edificiosBase) con EXT_mesh_features; los árboles, EXT_mesh_gpu_instancing.
//   edificios.json  techo de cada construcción (cajas de la cámara y luces de noche sin armar mallas)
//
// Niveles (POLITICA): las hojas llevan todo; los gruesos, sin fachadas ni rayas, con las cintas simplificadas por
// meshoptimizer con un error absoluto por nivel, las construcciones como volúmenes (una caja orientada por construcción)
// o solo su techo, y los árboles en su versión media o lejana (las mismas de T14).
//
// Uso:  node scripts/hornear_teselas.mjs [--volcado <carpeta>] [--salida <carpeta>] [--informe <archivo>]
//       Después: node scripts/hornear_hlod.mjs y node scripts/compartir_arboles.mjs (un solo juego de modelos de árbol)
//       (memoria: ~3 GB con el volcado completo; en este equipo por la cola de TRADINGBOT)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, Extension } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { ARCHIVO_MODELOS, leerModelos, primitivaDe } from './modelos_arboles.mjs';
import { Matrix4, Vector3, Quaternion } from 'three';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const VOLCADO = resolve(arg('--volcado', join(RAIZ, 'entregables/linea-base-mapas/t41-generador/volcado')));
const SALIDA = resolve(arg('--salida', join(RAIZ, 'public/data/mapa3d/teselas')));
const INFORME = resolve(arg('--informe', join(RAIZ, 'entregables/linea-base-mapas/t41-generador/horneado.json')));
const SOLO_VALIDAR = process.argv.includes('--solo-validar');
/** --hasta-nivel N: prueba rápida, hornea los niveles 1..N en --salida y para (sin tileset ni validación) */
const HASTA_NIVEL = +arg('--hasta-nivel', 99);

/** lado de las hojas (m): las mismas celdas de 500 m de T13 (LADO_TESELA) */
const HOJA = 500;
/** niveles: 0 raíz (todo el municipio), 1 = 4 km, 2 = 2 km, 3 = 1 km, 4 = hojas de 500 m */
const LADO = [Infinity, 4000, 2000, 1000, 500];
/**
 * Error geométrico (m) por nivel. Con errorTarget 16 px, lienzo de 900 px y 38° de campo, una tesela se refina a menos de
 * GE × 900 / (16 × 2·tan 19°) ≈ GE × 81,7 m: el nivel 3 (GE 11) da paso a las hojas a ~900 m, la distancia de las
 * fachadas de hoy (DISTANCIA_FACHADA); cada nivel de arriba dobla la distancia, salvo el nivel 1 (T44: GE 32, ~2,6 km;
 * antes 40, ~3,3 km) y la raíz (GE 34, ~2,8 km): la cámara inicial (a 3,23 km de la caja del municipio y 3,45 km de la tesela
 * más cercana del nivel 1) se queda con la raíz agrupada de scripts/hornear_hlod.mjs, que se corre después de este.
 */
const ERROR = [34, 32, 22, 11, 0];   // T44: raíz 34 y nivel 1 en 32 (antes 88 y 40); la raíz con contenido la añade scripts/hornear_hlod.mjs
/**
 * Contenido por nivel. cintas: error de simplificación (m, absoluto) o 0 = completo; edificios: 'completo' | 'cajas'
 * (volumen orientado) | 'techos' (solo la tapa del volumen); arboles: versión de T14 ('cercana' | 'media' | 'lejana').
 */
const POLITICA = [
  // la raíz no lleva contenido aquí: scripts/hornear_hlod.mjs (T44) le añade la unión de las 20 teselas del nivel 1
  null,
  // nivel 1 (se ve a más de ~3,3 km): sin aceras (1,5-2 m de ancho, menos de medio píxel) y 1 de cada 8 árboles, más
  // anchos para cubrir la misma copa; sin giro de los árboles en los niveles 1 y 2 (no se distingue a esa distancia)
  // paso: la posición va en enteros de ese paso (m, en x/y/z): a 3 km medio metro es un quinto de píxel, y los enteros
  // chicos comprimen mucho mejor que los 6 cm de una tesela de 4 km en 16 bits. Las hojas guardan la precisión completa.
  // en el nivel 1 además: techos en pasos de 1 m (½ m de alto), colores en 32 tonos por canal, escala de los árboles en
  // 1/16 y sin coordenadas de textura (a 3,3 km un metro es un cuarto de píxel y la textura se ve en su mip más chico: la
  // app pinta esas cintas con el color medio de su textura)
  { cintas: 8, edificios: 'techos', fachadas: false, franjas: false, aceras: false, arboles: 'lejana', arbolesCada: 8, giro: false,
    paso: [0.75, 0.25, 0.75], pasoEdificios: [1, 0.5, 1], pasoColor: 8 / 255, uv: false, pasoEscala: 1 / 16 },
  // las rayas de los carriles principales (45 mil triángulos en todo el municipio) se ven hasta ~3 km: van en los niveles
  // 2 y 3 sin simplificar (son trazos cortos); las locales, solo en las hojas
  { cintas: 2.5, edificios: 'cajas', fachadas: false, franjas: 'principales', arboles: 'media', giro: false, paso: [0.25, 0.1, 0.25] },
  // T46: los jardines (césped, patios y matas de ~10-30 m) solo desde el nivel 3: a más de ~1,8 km miden menos de 3 píxeles
  { cintas: 0.6, edificios: 'completo', fachadas: false, franjas: 'principales', arboles: 'media', jardines: true, equipamientos: true, paso: [0.1, 0.05, 0.1] },
  { cintas: 0, edificios: 'completo', fachadas: true, franjas: true, arboles: 'cercana', jardines: true, equipamientos: true },
];
/** grupos que se hornean (los ríos se vuelcan, pero en T41 la app aún los arma: ver README) */
const GRUPOS = new Set(['calzada', 'aceras', 'franjas', 'vías', 'edificios', 'fachadas', 'árboles', 'jardines', 'ríos', 'equipamientos']);
/** T46: de los ríos se hornean el agua, su orilla y los tramos soterrados; los lagos (pocos y con su marco ámbar propio) los arma la app */
/** T46: rasgo de los vértices que no son una construcción (los jardines que van en la primitiva de los edificios): el filtro del año los deja siempre */
const SIN_ANIO = 65535;
const horneable = m => GRUPOS.has(m.grupo) && m.clave !== 'ríos/lago';
/** el alzado de veredas (hoy apagado) subía las construcciones hasta ALZA_ELEGIDA + 30 m: las cajas no lo reservan ya */
const NOMBRE_GLTF = { position: 'POSITION', normal: 'NORMAL', uv: 'TEXCOORD_0', color: 'COLOR_0', aLuz: '_ALUZ', _rasgo: '_FEATURE_ID_0' };
const TIPO = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };
/** las caras planas (flatShading) y los materiales sin luz no usan normales: no se guardan */
const SIN_NORMALES = new Set(['calzada', 'aceras', 'franjas', 'vías', 'edificios', 'árboles', 'jardines', 'ríos']);

// ───────────────────────── lectura del volcado ─────────────────────────

const manifiesto = JSON.parse(readFileSync(join(VOLCADO, 'volcado.json'), 'utf8'));
const bin = readFileSync(join(VOLCADO, 'volcado.bin'));
const f32 = (desde, n) => new Float32Array(bin.buffer, bin.byteOffset + desde, n);
const u32 = (desde, n) => new Uint32Array(bin.buffer, bin.byteOffset + desde, n);
if (bin.byteOffset % 4) throw new Error('volcado.bin sin alinear');

/** firma del material: grupo + descripción (las mallas con la misma firma se funden en una primitiva por tesela) */
const firmaDe = m => m.clave + '|' + JSON.stringify(m.material);

/** Malla del volcado → { clave, grupo, material, sombra, firma, atr: {nombre: {n, datos}}, indice, vertices } */
function leerMalla(m) {
  const atr = {};
  for (const [k, a] of Object.entries(m.atributos)) {
    if (k === 'normal' && SIN_NORMALES.has(m.grupo)) continue;
    atr[k] = { n: a.n, datos: f32(a.desde, a.cuenta * a.n) };
  }
  return { clave: m.clave, grupo: m.grupo, material: m.material, sombra: m.sombra, firma: firmaDe(m), atr, indice: u32(m.indice.desde, m.indice.cuenta), vertices: m.atributos.position.cuenta };
}

/**
 * T46 · Menos llamadas de dibujo por tesela (cada material distinto en una tesela es una llamada):
 *  - los jardines (césped, patios y matas) comparten material con las construcciones (MeshStandardMaterial con color de vértice,
 *    caras planas, doble cara): pasan a la primitiva de `edificios/tesela`, con rasgo SIN_ANIO para que el filtro del año no los quite;
 *  - la orilla de los ríos es una cinta de color liso con el mismo material que las aceras locales salvo el color: las dos pasan a
 *    llevar el color por vértice (en lineal, como el color del material) y comparten primitiva. En el nivel sin aceras (1) la orilla
 *    sigue sola (por eso se conserva la malla original de `ríos/orilla`).
 */
function fusionar(mallas) {
  const edif = mallas.find(m => m.clave === 'edificios/tesela');
  for (const j of mallas.filter(m => m.clave === 'jardines/tesela')) {
    if (!edif || JSON.stringify(edif.material) !== JSON.stringify(j.material)) throw new Error('jardines y edificios no comparten material: no se pueden fusionar');
    j.clave = 'edificios/tesela'; j.firma = edif.firma;
    j.atr._rasgo = { n: 1, datos: new Float32Array(j.vertices).fill(SIN_ANIO) };
  }
  const aceras = mallas.filter(m => m.clave === 'aceras/acera local');
  const orillas = mallas.filter(m => m.clave === 'ríos/orilla');
  if (!aceras.length || !orillas.length) return mallas;
  const base = JSON.stringify({ ...aceras[0].material, color: null });
  const conColor = (m, hex) => {
    const [r, g, b] = colorLineal(hex);
    const c = new Float32Array(m.vertices * 3);
    for (let i = 0; i < m.vertices; i++) { c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }
    m.atr.color = { n: 3, datos: c };
    m.material = { ...m.material, color: '#ffffff', colorVertices: true };
    m.firma = m.clave + '|' + JSON.stringify(m.material);
  };
  for (const a of aceras) { if (JSON.stringify({ ...a.material, color: null }) !== base) throw new Error('aceras locales con materiales distintos'); }
  const fundidas = orillas.map(o => {
    if (JSON.stringify({ ...o.material, color: null }) !== base) throw new Error('la orilla y las aceras locales no comparten material: no se pueden fusionar');
    const f = { ...o, atr: { ...o.atr }, clave: 'aceras/acera local', grupo: 'aceras' };
    conColor(f, o.material.color);
    return f;
  });
  for (const a of aceras) conColor(a, a.material.color);
  return [...mallas, ...fundidas];
}

// ───────────────────────── celdas ─────────────────────────

let X0 = Infinity, Z0 = Infinity, X1 = -Infinity, Z1 = -Infinity;
for (const m of manifiesto.mallas) {
  if (!horneable(m) || m.tipo !== 'malla') continue;
  const p = f32(m.atributos.position.desde, m.atributos.position.cuenta * 3);
  for (let i = 0; i < p.length; i += 3) { if (p[i] < X0) X0 = p[i]; if (p[i] > X1) X1 = p[i]; if (p[i + 2] < Z0) Z0 = p[i + 2]; if (p[i + 2] > Z1) Z1 = p[i + 2]; }
}
X0 = Math.floor(X0 / HOJA) * HOJA; Z0 = Math.floor(Z0 / HOJA) * HOJA;
const celda = (nivel, x, z) => (nivel === 0 ? '0' : `${Math.floor((x - X0) / LADO[nivel])}-${Math.floor((z - Z0) / LADO[nivel])}`);

/** Contenido de cada celda de un nivel: firma → acumulador de triángulos con sus atributos. */
class Acumulador {
  constructor(base) { this.base = base; this.atr = {}; this.indice = []; this.vertices = 0; this.partes = []; }
  /** añade los vértices `vs` (índices en la malla m) y sus triángulos (índices locales en `tris`) */
  agregar(m, vs, tris) {
    this.partes.push({ m, vs, tris, v0: this.vertices });
    this.vertices += vs.length;
  }
  armar() {
    const nombres = Object.keys(this.partes[0].m.atr);
    const atr = Object.fromEntries(nombres.map(k => [k, { n: this.partes[0].m.atr[k].n, datos: new Float32Array(this.vertices * this.partes[0].m.atr[k].n) }]));
    let ni = 0;
    for (const p of this.partes) ni += p.tris.length;
    const indice = new Uint32Array(ni);
    let o = 0;
    for (const p of this.partes) {
      for (const k of nombres) {
        const n = atr[k].n, src = p.m.atr[k].datos, dst = atr[k].datos;
        for (let j = 0; j < p.vs.length; j++) { const s = p.vs[j] * n, d = (p.v0 + j) * n; for (let q = 0; q < n; q++) dst[d + q] = src[s + q]; }
      }
      for (let j = 0; j < p.tris.length; j++) indice[o++] = p.tris[j] + p.v0;
    }
    return { ...this.base, atr, indice, vertices: this.vertices };
  }
}

/** Reparte los triángulos de la malla por la celda de su centro y los añade al contenido del nivel. */
function repartir(contenido, nivel, m, indice = m.indice) {
  const p = m.atr.position.datos;
  const porCelda = new Map();
  for (let t = 0; t < indice.length; t += 3) {
    const a = indice[t], b = indice[t + 1], c = indice[t + 2];
    const k = celda(nivel, (p[a * 3] + p[b * 3] + p[c * 3]) / 3, (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3);
    let l = porCelda.get(k);
    if (!l) porCelda.set(k, l = []);
    l.push(a, b, c);
  }
  for (const [k, lista] of porCelda) {
    const nuevo = new Map(), vs = [], tris = new Uint32Array(lista.length);
    for (let j = 0; j < lista.length; j++) {
      let w = nuevo.get(lista[j]);
      if (w === undefined) { w = vs.length; nuevo.set(lista[j], w); vs.push(lista[j]); }
      tris[j] = w;
    }
    const c = contenido.get(k) ?? contenido.set(k, { mallas: new Map(), instancias: [] }).get(k);
    const firma = m.firma + '|' + Object.keys(m.atr).sort().join(',');
    const acc = c.mallas.get(firma) ?? c.mallas.set(firma, new Acumulador({ clave: m.clave, grupo: m.grupo, material: m.material, sombra: m.sombra })).get(firma);
    acc.agregar(m, vs, tris);
  }
}

// ───────────────────────── simplificación de cintas ─────────────────────────

/** Índice simplificado (error absoluto en m; Prune quita los trozos sueltos más chicos que el error). */
function simplificar(m, error) {
  if (!error) return m.indice;
  const [idx] = MeshoptSimplifier.simplify(m.indice, m.atr.position.datos, 3, 0, error, ['ErrorAbsolute', 'Prune']);
  return idx;
}

// ───────────────────────── orden para comprimir ─────────────────────────

/**
 * Orden de caché y de lectura de vértices de meshoptimizer, con los vértices renumerados en ese orden: no cambia lo que se
 * dibuja y las cintas comprimen ~15 % mejor. Probado y descartado (empeora): ordenar antes los triángulos por cercanía
 * (Morton; los edificios +14 %) y ordenar las instancias de árboles por cercanía (su orden de origen ya sigue la vía).
 */
function ordenarMalla(m) {
  const nuevo = Uint32Array.from(m.indice);
  const [remap, unicos] = MeshoptEncoder.reorderMesh(nuevo, true, false);   // renumera `nuevo` en el sitio
  const atr = {};
  for (const [k, a] of Object.entries(m.atr)) {
    const out = new Float32Array(unicos * a.n);
    for (let i = 0; i < remap.length; i++) { const r = remap[i]; if (r === 0xffffffff) continue; for (let q = 0; q < a.n; q++) out[r * a.n + q] = a.datos[i * a.n + q]; }
    atr[k] = { ...a, datos: out };
  }
  return { ...m, atr, indice: nuevo, vertices: unicos };
}

// ───────────────────────── volúmenes de construcciones ─────────────────────────

/** Envolvente convexa (cadena monótona) de puntos [x, z]. */
function envolvente(ps) {
  ps = ps.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (ps.length < 3) return ps;
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const abajo = [], arriba = [];
  for (const p of ps) { while (abajo.length >= 2 && cruz(abajo[abajo.length - 2], abajo[abajo.length - 1], p) <= 0) abajo.pop(); abajo.push(p); }
  for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; while (arriba.length >= 2 && cruz(arriba[arriba.length - 2], arriba[arriba.length - 1], p) <= 0) arriba.pop(); arriba.push(p); }
  return abajo.slice(0, -1).concat(arriba.slice(0, -1));
}

/** Rectángulo de área mínima que contiene la envolvente (un lado alineado con una arista): 4 esquinas [x, z]. */
function rectangulo(h) {
  if (h.length < 3) return null;
  let mejor = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of h) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const area = (u1 - u0) * (v1 - v0);
    if (!mejor || area < mejor.area) mejor = { area, ux, uz, u0, u1, v0, v1 };
  }
  const { ux, uz, u0, u1, v0, v1 } = mejor;
  const P = (u, v) => [u * ux - v * uz, u * uz + v * ux];
  return [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
}

/**
 * Un volumen por construcción, sacado de sus triángulos del volcado (edificios y tejados): rectángulo orientado de su
 * huella, del suelo al techo (más la mitad de la cumbrera), con el color de sus muros y de su cubierta.
 */
function volumenesDeConstrucciones(mallas, promedioTeja) {
  const v = new Map();   // rasgo → { pts, ymin, ymax, muro: [r,g,b,n], techo: [r,g,b,n] }
  for (const m of mallas) {
    if (m.grupo !== 'edificios' || !m.atr._rasgo) continue;
    const p = m.atr.position.datos, col = m.atr.color?.datos, ras = m.atr._rasgo.datos, idx = m.indice, teja = !!m.atr.uv;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2], r = ras[a];
      let e = v.get(r);
      if (!e) v.set(r, e = { pts: [], ymin: Infinity, ymax: -Infinity, muro: [0, 0, 0, 0], techo: [0, 0, 0, 0] });
      // normal del triángulo: vertical (muro) u horizontal (cubierta)
      const ax = p[b * 3] - p[a * 3], ay = p[b * 3 + 1] - p[a * 3 + 1], az = p[b * 3 + 2] - p[a * 3 + 2];
      const bx = p[c * 3] - p[a * 3], by = p[c * 3 + 1] - p[a * 3 + 1], bz = p[c * 3 + 2] - p[a * 3 + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, ln = Math.hypot(nx, ny, nz) || 1;
      const arriba = Math.abs(ny / ln) > 0.6;
      for (const w of [a, b, c]) {
        e.pts.push([p[w * 3], p[w * 3 + 2]]);
        e.ymin = Math.min(e.ymin, p[w * 3 + 1]); e.ymax = Math.max(e.ymax, p[w * 3 + 1]);
        if (!col) continue;
        const k = teja ? promedioTeja : [1, 1, 1];
        const dst = arriba || teja ? e.techo : e.muro;
        dst[0] += col[w * 3] * k[0]; dst[1] += col[w * 3 + 1] * k[1]; dst[2] += col[w * 3 + 2] * k[2]; dst[3]++;
      }
    }
  }
  const techos = manifiesto.edificios.techos;
  const out = new Map();
  for (const [r, e] of v) {
    const rect = rectangulo(envolvente(e.pts));
    if (!rect) continue;
    const techo = techos[r] ?? e.ymax;
    const tope = techo + Math.max(0, e.ymax - techo) * 0.5;
    const prom = q => (q[3] ? [q[0] / q[3], q[1] / q[3], q[2] / q[3]] : null);
    const muro = prom(e.muro) ?? prom(e.techo) ?? [0.8, 0.75, 0.7], cubierta = prom(e.techo) ?? muro;
    out.set(r, { rect, ymin: e.ymin, tope, muro, cubierta });
  }
  return out;
}

/** Malla de volúmenes (cajas: 4 muros y la tapa; techos: solo la tapa) con color y rasgo por vértice. */
function mallaDeVolumenes(vol, soloTecho, material, sombra) {
  const pos = [], col = [], ras = [], idx = [];
  const AO = 0.62;   // el pie de los muros, más oscuro (como AO_PIE en capas/edificios.ts)
  for (const [r, b] of vol) {
    const q = b.rect;
    const poner = (x, y, z, c, k = 1) => { pos.push(x, y, z); col.push(c[0] * k, c[1] * k, c[2] * k); ras.push(r); return pos.length / 3 - 1; };
    if (!soloTecho) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const a = poner(q[i][0], b.ymin, q[i][1], b.muro, AO), c = poner(q[j][0], b.ymin, q[j][1], b.muro, AO);
      const d = poner(q[j][0], b.tope, q[j][1], b.muro), e = poner(q[i][0], b.tope, q[i][1], b.muro);
      idx.push(a, c, d, a, d, e);
    }
    const t = q.map(([x, z]) => poner(x, b.tope, z, b.cubierta));
    idx.push(t[0], t[1], t[2], t[0], t[2], t[3]);
  }
  return {
    clave: 'edificios/tesela', grupo: 'edificios', material, sombra,
    firma: 'edificios/tesela|' + JSON.stringify(material) + (soloTecho ? '|techos' : '|cajas'),
    atr: { position: { n: 3, datos: Float32Array.from(pos) }, color: { n: 3, datos: Float32Array.from(col) }, _rasgo: { n: 1, datos: Float32Array.from(ras) } },
    indice: Uint32Array.from(idx), vertices: pos.length / 3,
  };
}

// ───────────────────────── árboles ─────────────────────────

/** Por cada juego de instancias: sus matrices, colores y la geometría y material de cada versión (cercana, media, lejana). */
function juegosDeArboles() {
  const juegos = new Map();
  for (const m of manifiesto.mallas) {
    if (m.grupo !== 'árboles' || m.tipo !== 'instancias') continue;
    const inst = manifiesto.instancias[m.instancias];
    let j = juegos.get(m.instancias);
    if (!j) juegos.set(m.instancias, j = { cuenta: inst.cuenta, matrices: f32(inst.matrices, inst.cuenta * 16), colores: inst.colores != null ? f32(inst.colores, inst.cuenta * 3) : null, versiones: {} });
    j.versiones[m.nivel] = { geometria: m.geometria, clave: m.clave, material: m.material, sombra: m.sombra };
  }
  return [...juegos.values()];
}

/** ¿Entra el árbol i del juego ji en un nivel que lleva 1 de cada `cada`? (hash fijo: el mismo en cada horneado) */
function quedaArbol(ji, i, cada) {
  if (cada <= 1) return true;
  let h = Math.imul(ji + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) % cada === 0;
}

/** Geometría de un modelo de árbol (sin normales: caras planas). */
function geometriaArbol(gi) {
  const g = manifiesto.geometrias[gi];
  const atr = {};
  for (const [k, a] of Object.entries(g.atributos)) if (k !== 'normal') atr[k] = { n: a.n, datos: f32(a.desde, a.cuenta * a.n) };
  return { atr, indice: u32(g.indice.desde, g.indice.cuenta), vertices: g.atributos.position.cuenta };
}

// ───────────────────────── escritura de GLB ─────────────────────────

/** EXT_mesh_features: un conjunto de rasgos por primitiva que tenga _FEATURE_ID_0 (la tabla va en edificios.json). */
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

const srgbALineal = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function colorLineal(hex) {
  if (!hex) return [1, 1, 1, 1];
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => srgbALineal(v / 255)).concat(1);
}

/** Posición en enteros de 16 bits con escala y desplazamiento en el nodo (KHR_mesh_quantization). */
function cuantizarPosicion(datos, paso = null) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) { if (datos[i + q] < min[q]) min[q] = datos[i + q]; if (datos[i + q] > max[q]) max[q] = datos[i + q]; }
  // con paso fijo (niveles gruesos): enteros de `paso` m desde un origen múltiplo del paso, si caben en 16 bits
  if (paso && max.every((m, q) => (m - min[q]) / paso[q] < 65000)) {
    const o = min.map((m, q) => Math.floor(m / paso[q]) * paso[q]);
    const out = new Uint16Array(datos.length);
    for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) out[i + q] = Math.round((datos[i + q] - o[q]) / paso[q]);
    const tope = [0, 0, 0];
    for (let i = 0; i < out.length; i += 3) for (let q = 0; q < 3; q++) if (out[i + q] > tope[q]) tope[q] = out[i + q];
    const hasta = o.map((v, q) => v + paso[q] * tope[q]);
    return { out, min: o, max: hasta, escala: [...paso] };
  }
  const escala = max.map((m, q) => Math.max(1e-6, m - min[q]) / 65535);
  const out = new Uint16Array(datos.length);
  for (let i = 0; i < datos.length; i += 3) for (let q = 0; q < 3; q++) out[i + q] = Math.round((datos[i + q] - min[q]) / escala[q]);
  return { out, min, max, escala };
}

/** El resto de atributos en el tipo más chico que los guarda: normales Int8, colores y valores 0–1 Uint8, rasgos Uint16. */
function cuantizarAtributo(k, datos) {
  if (k === 'normal') return { datos: Int8Array.from(datos, v => Math.round(Math.max(-1, Math.min(1, v)) * 127)), normalizado: true };
  if (k === 'uv') return { datos, normalizado: false };
  if (k === '_rasgo') return { datos: Uint16Array.from(datos), normalizado: false };
  let min = Infinity, max = -Infinity;
  for (const v of datos) { if (v < min) min = v; if (v > max) max = v; }
  if (min >= 0 && max <= 1) return { datos: Uint8Array.from(datos, v => Math.round(v * 255)), normalizado: true };
  return { datos, normalizado: false };
}

const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTMeshFeatures, EXTMeshGPUInstancing])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Escribe el GLB de una tesela: mallas (una primitiva por firma) e instancias de árboles. Devuelve sus cifras. */
async function escribirTesela(nombreBase, mallas, instancias, nivel) {
  const doc = new Document();
  doc.createBuffer();
  const escena = doc.createScene(nombreBase);
  const cifras = { triangulos: 0, vertices: 0, primitivas: 0, instancias: 0, rasgos: new Set(), porClave: {} };
  const caja = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const ampliar = (x, y, z) => {
    if (x < caja.min[0]) caja.min[0] = x; if (y < caja.min[1]) caja.min[1] = y; if (z < caja.min[2]) caja.min[2] = z;
    if (x > caja.max[0]) caja.max[0] = x; if (y > caja.max[1]) caja.max[1] = y; if (z > caja.max[2]) caja.max[2] = z;
  };
  const material = (m) => {
    const d = m.material;
    const mat = doc.createMaterial(m.clave).setBaseColorFactor(colorLineal(d.color)).setDoubleSided(!!d.doble).setRoughnessFactor(1).setMetallicFactor(0);
    if (d.transparente) mat.setAlphaMode('BLEND');
    return mat;
  };
  const extras = (m, atributos) => ({ clave: m.clave, material: m.material, sombra: m.sombra, atributos });
  let instExt = null;
  for (let m of mallas) {
    if (m.indice.length) m = ordenarMalla(m);
    if (!m.indice.length) continue;
    const prim = doc.createPrimitive();
    const nodo = doc.createNode(m.clave);
    const atributos = {};
    for (const [k, a] of Object.entries(m.atr)) {
      if (k === 'uv' && POLITICA[nivel]?.uv === false) continue;
      const gl = NOMBRE_GLTF[k] ?? `_${k.toUpperCase()}`;
      if (gl.startsWith('_') && gl !== '_FEATURE_ID_0') atributos[gl.toLowerCase()] = k;   // GLTFLoader los pasa a minúsculas
      let datos = a.datos, normalizado = false;
      if (k === 'position') {
        const pol = POLITICA[nivel];
        const c = cuantizarPosicion(datos, (m.grupo === 'edificios' && pol?.pasoEdificios) || pol?.paso);
        ampliar(...c.min); ampliar(...c.max);
        datos = c.out;
        nodo.setTranslation(c.min).setScale(c.escala);
      } else {
        const paso = k === 'color' ? POLITICA[nivel]?.pasoColor : k === 'uv' ? POLITICA[nivel]?.pasoUV : null;
        if (paso) datos = datos.map(v => (k === 'color' ? Math.min(1, Math.max(0, Math.round(v / paso) * paso)) : Math.round(v / paso) * paso));
        ({ datos, normalizado } = cuantizarAtributo(k, datos));
      }
      if (k === '_rasgo' && m.grupo !== 'equipamientos') for (const r of datos) if (r !== SIN_ANIO) cifras.rasgos.add(r);   // los de equipamientos son índices de sitio
      prim.setAttribute(gl, doc.createAccessor(gl).setType(TIPO[a.n]).setArray(datos).setNormalized(normalizado));
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(m.vertices < 65536 ? Uint16Array.from(m.indice) : m.indice));
    prim.setMaterial(material(m));
    nodo.setMesh(doc.createMesh(m.clave).addPrimitive(prim)).setExtras(extras(m, atributos));
    escena.addChild(nodo);
    const t = m.indice.length / 3;
    cifras.triangulos += t; cifras.vertices += m.vertices; cifras.primitivas++;
    cifras.porClave[m.clave] = (cifras.porClave[m.clave] ?? 0) + t;
  }
  // árboles: un nodo por modelo (especie × versión × material), con las instancias de la tesela
  const porModelo = new Map();
  for (const it of instancias) {
    const k = it.version.geometria + '|' + firmaDe(it.version);
    (porModelo.get(k) ?? porModelo.set(k, { version: it.version, lista: [] }).get(k)).lista.push(it);
  }
  const mallasModelo = new Map();
  for (const { version, lista } of porModelo.values()) {
    instExt ??= doc.createExtension(EXTMeshGPUInstancing).setRequired(true);
    let malla = mallasModelo.get(version.geometria + '|' + firmaDe(version));
    if (!malla) {
      const g = geometriaArbol(version.geometria);
      const prim = doc.createPrimitive();
      for (const [k, a] of Object.entries(g.atr)) {
        const gl = NOMBRE_GLTF[k] ?? `_${k.toUpperCase()}`;
        const q = k === 'position' ? { datos: a.datos, normalizado: false } : cuantizarAtributo(k, a.datos);
        prim.setAttribute(gl, doc.createAccessor(gl).setType(TIPO[a.n]).setArray(q.datos).setNormalized(q.normalizado));
      }
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(g.vertices < 65536 ? Uint16Array.from(g.indice) : g.indice));
      prim.setMaterial(material(version));
      malla = doc.createMesh(version.clave).addPrimitive(prim);
      malla.__triangulos = g.indice.length / 3;
      malla.__caja = (() => { const c = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; const p = g.atr.position.datos; for (let i = 0; i < p.length; i += 3) for (let q = 0; q < 3; q++) { c.min[q] = Math.min(c.min[q], p[i + q]); c.max[q] = Math.max(c.max[q], p[i + q]); } return c; })();
      mallasModelo.set(version.geometria + '|' + firmaDe(version), malla);
    }
    const n = lista.length;
    // posición en Float32: en metros enteros en los niveles gruesos y al centímetro en los finos (en Int16 VEC3 el lector
    // la leía revuelta: 6 bytes por elemento con el paso alineado a 8). Giro en Int8 en los gruesos e Int16 en los finos. La escala se redondea a 1/256 (los bits bajos en cero comprimen mucho mejor).
    const grueso = nivel <= 2, giro = POLITICA[nivel]?.giro !== false;
    const T = new Float32Array(n * 3), R = grueso ? new Int8Array(n * 4) : new Int16Array(n * 4);
    const S = new Float32Array(n * 3), C = new Uint8Array(n * 4), QR = grueso ? 127 : 32767;
    const m4 = new Matrix4(), p = new Vector3(), q = new Quaternion(), s = new Vector3();
    lista.forEach((it, i) => {
      m4.fromArray(it.matriz);
      m4.decompose(p, q, s);
      T.set([p.x, p.y, p.z].map(v => (grueso ? Math.round(v) : Math.round(v * 100) / 100)), i * 3);
      R.set([q.x, q.y, q.z, q.w].map(v => Math.round(v * QR)), i * 4);
      const pe = POLITICA[nivel]?.pasoEscala ?? 1 / 256;
      S.set([s.x, s.y, s.z].map(v => Math.max(pe, Math.round(v / pe) * pe)), i * 3);
      C.set(it.color ? [...it.color].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)).concat(255) : [255, 255, 255, 255], i * 4);
      // caja: la del modelo escalada alrededor de la posición (cota con la escala mayor)
      const cm = malla.__caja, e = Math.max(s.x, s.y, s.z);
      ampliar(p.x + cm.min[0] * e, p.y + cm.min[1] * e, p.z + cm.min[2] * e);
      ampliar(p.x + cm.max[0] * e, p.y + cm.max[1] * e, p.z + cm.max[2] * e);
      ampliar(p.x - cm.max[0] * e, p.y, p.z - cm.max[2] * e);
    });
    const batch = instExt.createInstancedMesh()
      .setAttribute('TRANSLATION', doc.createAccessor().setType('VEC3').setArray(T))
      .setAttribute('SCALE', doc.createAccessor().setType('VEC3').setArray(S))
      .setAttribute('_COLOR_0', doc.createAccessor().setType('VEC4').setArray(C).setNormalized(true));
    if (giro) batch.setAttribute('ROTATION', doc.createAccessor().setType('VEC4').setArray(R).setNormalized(true));
    const nodo = doc.createNode(version.clave).setMesh(malla).setExtension('EXT_mesh_gpu_instancing', batch).setExtras(extras(version, {}));
    escena.addChild(nodo);
    cifras.instancias += n; cifras.primitivas++;
    cifras.triangulos += malla.__triangulos * n;
    cifras.porClave[version.clave] = (cifras.porClave[version.clave] ?? 0) + n;
  }
  if (!escena.listChildren().length) return null;
  if (doc.getRoot().listMeshes().some(me => me.listPrimitives().some(p => p.getAttribute('_FEATURE_ID_0')))) doc.createExtension(EXTMeshFeatures);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const glb = await io.writeBinary(doc);
  const nombre = `${nombreBase}.${createHash('sha256').update(glb).digest('hex').slice(0, 10)}.glb`;
  writeFileSync(join(SALIDA, nombre), glb);
  return {
    archivo: nombre, bytes: glb.byteLength,
    gzip: gzipSync(glb, { level: 9 }).byteLength,
    brotli: brotliCompressSync(glb, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } }).byteLength,
    triangulos: cifras.triangulos, vertices: cifras.vertices, primitivas: cifras.primitivas, instancias: cifras.instancias,
    rasgos: cifras.rasgos, porClave: cifras.porClave, caja,
  };
}

/** caja de la escena (Y arriba) → boundingVolume.box de 3D Tiles (Z arriba): (x, y, z) → (x, −z, y) */
function cajaTiles({ min, max }) {
  const c = [0, 1, 2].map(q => (min[q] + max[q]) / 2), h = [0, 1, 2].map(q => Math.max(0.01, (max[q] - min[q]) / 2));
  return { box: [c[0], -c[2], c[1], h[0], 0, 0, 0, h[2], 0, 0, 0, h[1]].map(v => Math.round(v * 100) / 100 + 0) };
}
const unir = (a, b) => (!a ? b : !b ? a : { min: a.min.map((v, q) => Math.min(v, b.min[q])), max: a.max.map((v, q) => Math.max(v, b.max[q])) });

// ───────────────────────── horneado ─────────────────────────

async function hornear() {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  if (existsSync(SALIDA)) rmSync(SALIDA, { recursive: true });
  mkdirSync(SALIDA, { recursive: true });
  const t0 = Date.now();
  const mallas = fusionar(manifiesto.mallas.filter(m => horneable(m) && m.tipo === 'malla').map(leerMalla));
  const juegos = juegosDeArboles();
  // color medio (lineal) de la textura de teja (utils/fachadas.ts › crearTexturaTeja), medido en el navegador el 16-dic-2026:
  // en los volúmenes de los niveles gruesos el tejado lleva color de vértice × este promedio, que es lo que da su mip más chico
  const promedioTeja = manifiesto.promedioTeja ?? [0.433, 0.164, 0.099];
  const volumenes = volumenesDeConstrucciones(mallas, promedioTeja);
  const matEdif = mallas.find(m => m.clave === 'edificios/tesela')?.material;
  const sombraEdif = mallas.find(m => m.clave === 'edificios/tesela')?.sombra ?? [false, true];
  console.log(`[t41] ${mallas.length} mallas, ${juegos.length} juegos de árboles, ${volumenes.size} construcciones; celdas desde (${X0}, ${Z0})`);
  const teselas = [];   // por nivel: Map celda → cifras
  for (let nivel = 0; nivel <= Math.min(HASTA_NIVEL, LADO.length - 1); nivel++) {
    const pol = POLITICA[nivel], t1 = Date.now();
    const contenido = new Map();
    if (!pol) { teselas.push(new Map()); continue; }
    for (const m of mallas) {
      if (m.grupo === 'fachadas' && !pol.fachadas) continue;
      if (m.grupo === 'franjas' && !pol.franjas) continue;
      if (m.grupo === 'franjas' && pol.franjas === 'principales' && !m.clave.includes('principales')) continue;
      if (m.grupo === 'aceras' && pol.aceras === false) continue;
      if (m.clave === 'ríos/orilla' && pol.aceras !== false) continue;     // con aceras locales, la orilla va en su primitiva (fusionar)
      if (m.grupo === 'jardines' && !pol.jardines) continue;
      if (m.grupo === 'equipamientos' && !pol.equipamientos) continue;   // T46: edificios públicos solo desde el nivel 3 (a más de ~1,8 km los marcan su neón y su icono)
      if (m.grupo === 'edificios' && pol.edificios !== 'completo') continue;
      const cinta = !['edificios', 'fachadas', 'franjas', 'jardines', 'equipamientos'].includes(m.grupo);   // las rayas no se simplifican: son trazos cortos
      const indice = cinta ? simplificar(m, pol.cintas) : m.indice;
      if (indice.length) repartir(contenido, nivel, m, indice);
    }
    if (pol.edificios !== 'completo' && matEdif) {
      const vol = mallaDeVolumenes(volumenes, pol.edificios === 'techos', matEdif, sombraEdif);
      repartir(contenido, nivel, vol);
    }
    const cada = pol.arbolesCada ?? 1;
    // con 1 de cada `cada`, el árbol que queda cubre √cada veces más a lo ancho y un poco más de alto
    const ancho = Math.sqrt(cada), alto = Math.pow(cada, 0.15);
    for (const [ji, j] of juegos.entries()) {
      const version = j.versiones[pol.arboles] ?? j.versiones.media ?? j.versiones.cercana ?? j.versiones.lejana;
      for (let i = 0; i < j.cuenta; i++) {
        if (!quedaArbol(ji, i, cada)) continue;
        let matriz = j.matrices.subarray(i * 16, i * 16 + 16);
        if (cada > 1) {
          matriz = Float32Array.from(matriz);
          for (const q of [0, 1, 2, 8, 9, 10]) matriz[q] *= ancho;
          for (const q of [4, 5, 6]) matriz[q] *= alto;
        }
        const k = celda(nivel, matriz[12], matriz[14]);
        const c = contenido.get(k) ?? contenido.set(k, { mallas: new Map(), instancias: [] }).get(k);
        c.instancias.push({ version, matriz, color: j.colores ? j.colores.subarray(i * 3, i * 3 + 3) : null });
      }
    }
    const porCelda = new Map();
    for (const [k, c] of contenido) {
      const r = await escribirTesela(`n${nivel}-${k}`, [...c.mallas.values()].map(a => a.armar()), c.instancias, nivel);
      if (r) porCelda.set(k, r);
    }
    teselas.push(porCelda);
    const suma = [...porCelda.values()].reduce((s, r) => ({ n: s.n + 1, bytes: s.bytes + r.bytes, brotli: s.brotli + r.brotli, tri: s.tri + r.triangulos }), { n: 0, bytes: 0, brotli: 0, tri: 0 });
    console.log(`[t41] nivel ${nivel} (${LADO[nivel]} m, GE ${ERROR[nivel]}): ${suma.n} teselas, ${(suma.bytes / 1e6).toFixed(2)} MB (${(suma.brotli / 1e6).toFixed(2)} brotli), ${(suma.tri / 1e6).toFixed(2)} M triángulos, ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  }

  if (HASTA_NIVEL < LADO.length - 1) { console.log(`[t41] prueba hasta el nivel ${HASTA_NIVEL}: sin tileset`); return null; }
  // árbol: cada tesela con sus hijas (las celdas del nivel de abajo que caen dentro); la caja cubre contenido e hijas
  const nodo = (nivel, k) => {
    const r = teselas[nivel].get(k);
    const hijos = [];
    if (nivel + 1 < LADO.length) {
      for (const kh of teselas[nivel + 1].keys()) {
        const [i, j] = kh.split('-').map(Number);
        const padre = nivel === 0 ? '0' : `${Math.floor(i * LADO[nivel + 1] / LADO[nivel])}-${Math.floor(j * LADO[nivel + 1] / LADO[nivel])}`;
        if (padre === k) hijos.push(nodo(nivel + 1, kh));
      }
    }
    let caja = r?.caja ?? null;
    for (const h of hijos) caja = unir(caja, h.__caja);
    const t = { boundingVolume: cajaTiles(caja), geometricError: ERROR[nivel] };
    if (nivel === 0) t.refine = 'REPLACE';
    if (r) t.content = { uri: r.archivo };
    if (hijos.length) t.children = hijos.map(({ __caja, ...h }) => h);
    Object.defineProperty(t, '__caja', { value: caja, enumerable: true });
    return t;
  };
  const raiz = nodo(0, '0');
  const { __caja, ...raizLimpia } = raiz;
  const tileset = {
    asset: { version: '1.1', generator: 'RECUAPP scripts/hornear_teselas.mjs (T41)', tilesetVersion: manifiesto.volcado },
    geometricError: ERROR[0] * 2,
    root: raizLimpia,
    extras: {
      nota: 'Coordenadas locales de la escena del mapa 3D de Girardota (m; x este, z sur, y arriba con la exageración del relieve); no ECEF.',
      niveles: LADO.map((l, n) => ({ lado: Number.isFinite(l) ? l : null, error: ERROR[n], ...(POLITICA[n] ?? { contenido: false }) })),
      origen: [X0, Z0],
      rasgos: 'El _FEATURE_ID_0 de edificios, tejados y fachadas es el índice de la construcción en edificiosBase (catastro ordenado sin las construcciones que ocupan industrias); edificios.json trae su techo.',
    },
  };
  writeFileSync(join(SALIDA, 'tileset.json'), JSON.stringify(tileset));
  const techos = manifiesto.edificios.techos.map(t => (t == null ? null : Math.round(t * 10) / 10));
  writeFileSync(join(SALIDA, 'edificios.json'), JSON.stringify({ base: manifiesto.edificios.base, techos }));
  return { teselas, segundos: (Date.now() - t0) / 1000, volumenes: volumenes.size };
}

// ───────────────────────── validación ─────────────────────────

/** Conteos de lo que hay en la escena de hoy (el volcado), para compararlos con las hojas. */
function conteosDelVolcado() {
  const porClave = {}, rasgos = new Set();
  for (const m of manifiesto.mallas) {
    if (!horneable(m)) continue;
    if (m.tipo === 'malla') {
      const clave = m.clave === 'jardines/tesela' ? 'edificios/tesela' : m.clave === 'ríos/orilla' ? 'aceras/acera local' : m.clave;   // fusionar()
      porClave[clave] = (porClave[clave] ?? 0) + m.indice.cuenta / 3;
      if (m.atributos._rasgo && m.grupo !== 'equipamientos') for (const r of f32(m.atributos._rasgo.desde, m.atributos._rasgo.cuenta)) rasgos.add(r);
    } else if (m.nivel === 'cercana') porClave[m.clave] = (porClave[m.clave] ?? 0) + manifiesto.instancias[m.instancias].cuenta;
  }
  return { porClave, rasgos: rasgos.size };
}

/**
 * Valida el tileset escrito: versión, cajas (12 números, semiejes positivos; el contenido dentro de la caja de su tesela
 * y cada hija dentro de la de su padre), error geométrico que baja de padre a hija y 0 en las hojas, archivos que
 * existen y se leen (glTF-Transform con meshopt), y en las hojas los mismos triángulos por clave, las mismas
 * construcciones y los mismos árboles que la escena de hoy (el volcado). Lanza si algo falla.
 */
async function validar() {
  await MeshoptDecoder.ready;
  const modelos = await leerModelos(io, SALIDA);
  const tileset = JSON.parse(readFileSync(join(SALIDA, 'tileset.json'), 'utf8'));
  const errores = [];
  const falla = m => { if (errores.length < 50) errores.push(m); };
  if (tileset.asset?.version !== '1.1') falla('asset.version no es 1.1');
  const caja = b => ({ min: [b[0] - b[3], b[1] - b[7], b[2] - b[11]], max: [b[0] + b[3], b[1] + b[7], b[2] + b[11]] });
  const dentro = (a, b, eps = 0.05) => a.min.every((v, q) => v >= b.min[q] - eps) && a.max.every((v, q) => v <= b.max[q] + eps);
  const usados = new Set();
  const hojas = { porClave: {}, rasgos: new Set(), triangulos: 0 };
  const porNivel = [];
  let teselas = 0;
  const recorrer = async (t, nivel, padre) => {
    teselas++;
    const b = t.boundingVolume?.box;
    if (!Array.isArray(b) || b.length !== 12 || b.some(v => !Number.isFinite(v))) { falla(`nivel ${nivel}: caja inválida`); return; }
    if (b[3] <= 0 || b[7] <= 0 || b[11] <= 0) falla(`nivel ${nivel}: semieje no positivo`);
    const c = caja(b);
    if (padre) {
      if (!(t.geometricError < padre.ge)) falla(`nivel ${nivel}: error geométrico ${t.geometricError} no baja del padre (${padre.ge})`);
      if (!dentro(c, padre.caja)) falla(`nivel ${nivel}: la caja se sale de la del padre`);
    }
    if (!t.children?.length && t.geometricError !== 0) falla(`hoja con error geométrico ${t.geometricError}`);
    const pn = porNivel[nivel] ??= { teselas: 0, bytes: 0, brotli: 0, triangulos: 0, instancias: 0, porClave: {} };
    if (t.content) {
      const ruta = join(SALIDA, t.content.uri);
      usados.add(t.content.uri);
      if (!existsSync(ruta)) { falla(`falta ${t.content.uri}`); return; }
      const glb = readFileSync(ruta);
      const doc = await io.readBinary(glb);
      pn.teselas++; pn.bytes += glb.byteLength;
      pn.brotli += brotliCompressSync(glb, { params: { [zc.BROTLI_PARAM_QUALITY]: 9 } }).byteLength;
      const cc = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const n of doc.getRoot().listNodes()) {
        const me = n.getMesh();
        if (!me) continue;
        const clave = n.getExtras().clave;
        const inst = n.getExtension('EXT_mesh_gpu_instancing');
        for (const propia of me.listPrimitives()) {
          const prim = primitivaDe(n, propia, modelos);
          const tri = prim.getIndices().getCount() / 3;
          if (inst) {
            const T = inst.getAttribute('TRANSLATION'), cnt = T.getCount();
            pn.instancias += cnt; pn.triangulos += tri * cnt;
            pn.porClave[clave] = (pn.porClave[clave] ?? 0) + cnt;
            if (!t.children?.length) hojas.porClave[clave] = (hojas.porClave[clave] ?? 0) + cnt;
            const v = [0, 0, 0];
            for (let i = 0; i < cnt; i++) { T.getElement(i, v); const p = [v[0], -v[2], v[1]]; for (let q = 0; q < 3; q++) { cc.min[q] = Math.min(cc.min[q], p[q]); cc.max[q] = Math.max(cc.max[q], p[q]); } }
            continue;
          }
          pn.triangulos += tri;
          pn.porClave[clave] = (pn.porClave[clave] ?? 0) + tri;
          // posiciones decuantizadas con el nodo, en Z arriba
          const P = prim.getAttribute('POSITION'), s = n.getScale(), o = n.getTranslation(), v = [0, 0, 0];
          for (let i = 0; i < P.getCount(); i++) {
            P.getElement(i, v);
            const x = v[0] * s[0] + o[0], y = v[1] * s[1] + o[1], z = v[2] * s[2] + o[2];
            const p = [x, -z, y];
            for (let q = 0; q < 3; q++) { cc.min[q] = Math.min(cc.min[q], p[q]); cc.max[q] = Math.max(cc.max[q], p[q]); }
          }
          if (!t.children?.length) {
            hojas.porClave[clave] = (hojas.porClave[clave] ?? 0) + tri;
            hojas.triangulos += tri;
            const F = prim.getAttribute('_FEATURE_ID_0');
            if (F && !clave.startsWith('equipamientos')) for (const r of F.getArray()) if (r !== SIN_ANIO) hojas.rasgos.add(r);
          }
        }
      }
      if (Number.isFinite(cc.min[0]) && !dentro(cc, c, 0.6)) falla(`${t.content.uri}: el contenido se sale de su caja`);
    }
    for (const h of t.children ?? []) await recorrer(h, nivel + 1, { ge: t.geometricError, caja: c });
  };
  await recorrer(tileset.root, 0, null);
  for (const f of readdirSync(SALIDA)) if (f.endsWith('.glb') && f !== ARCHIVO_MODELOS && !usados.has(f)) falla(`${f} sobra (no está en el tileset)`);
  // las hojas cubren todo el municipio: lo que hay en ellas tiene que ser exactamente la escena de hoy
  const hoy = conteosDelVolcado();
  // las hojas que no existen porque su padre de 1 km no tenía hijas no pasan aquí: se comparan las hojas más los niveles
  // que no se refinan (no hay); por construcción cada celda con contenido fino tiene su hoja
  for (const [clave, n] of Object.entries(hoy.porClave)) {
    const h = hojas.porClave[clave] ?? 0;
    if (Math.round(h) !== Math.round(n)) falla(`hojas: ${clave} tiene ${h} y la escena de hoy ${n}`);
  }
  for (const clave of Object.keys(hojas.porClave)) if (!(clave in hoy.porClave)) falla(`hojas: ${clave} no está en la escena de hoy`);
  if (hojas.rasgos.size !== hoy.rasgos) falla(`hojas: ${hojas.rasgos.size} construcciones y la escena de hoy ${hoy.rasgos}`);
  // cada nivel lleva todos los árboles (cada uno en su versión; el nivel 1, 1 de cada 8)
  for (const [n, pn] of porNivel.entries()) {
    if (!pn || !pn.teselas) continue;
    const arboles = Object.entries(pn.porClave).filter(([k]) => k.startsWith('árboles/')).reduce((s, [, v]) => s + v, 0);
    const cada = POLITICA[n === 0 ? 1 : n]?.arbolesCada ?? 1;   // la raíz de T44 lleva lo del nivel 1
    const hoyArboles = juegosDeArboles().reduce((s, j, ji) => { for (let i = 0; i < j.cuenta; i++) if (quedaArbol(ji, i, cada)) s++; return s; }, 0);
    if (arboles !== hoyArboles) falla(`nivel ${n}: ${arboles} árboles y deberían ser ${hoyArboles}${cada > 1 ? ` (1 de cada ${cada} de la escena de hoy)` : ''}`);
  }
  return { errores, teselas, porNivel, hojas: { porClave: hojas.porClave, construcciones: hojas.rasgos.size, triangulos: hojas.triangulos }, hoy };
}

// ───────────────────────── principal ─────────────────────────

let horneado = null;
if (!SOLO_VALIDAR) horneado = await hornear();
if (!SOLO_VALIDAR && !horneado) process.exit(0);   // --hasta-nivel: solo la prueba
const v = await validar();
const informe = {
  generado: new Date().toISOString(),
  volcado: { mallas: manifiesto.mallas.length, bytes: bin.byteLength, fecha: manifiesto.volcado },
  segundos: horneado?.segundos ?? null,
  niveles: LADO.map((l, n) => ({ nivel: n, lado: Number.isFinite(l) ? l : null, error: ERROR[n], ...(POLITICA[n] ?? { contenido: false }), teselas: 0, bytes: 0, brotli: 0, triangulos: 0, instancias: 0, ...(v.porNivel[n] ?? {}) })),
  total: v.porNivel.filter(Boolean).reduce((s, p) => ({ teselas: s.teselas + p.teselas, bytes: s.bytes + p.bytes, brotli: s.brotli + p.brotli }), { teselas: 0, bytes: 0, brotli: 0 }),
  archivos: horneado ? horneado.teselas.flatMap((m, n) => [...m.entries()].map(([k, r]) => ({ nivel: n, celda: k, archivo: r.archivo, bytes: r.bytes, gzip: r.gzip, brotli: r.brotli, triangulos: r.triangulos, instancias: r.instancias, primitivas: r.primitivas }))) : undefined,
  validacion: { errores: v.errores, teselas: v.teselas, hojas: v.hojas, escenaDeHoy: v.hoy },
};
mkdirSync(dirname(INFORME), { recursive: true });
writeFileSync(INFORME, JSON.stringify(informe, null, 1));
for (const n of informe.niveles) console.log(`[t41] nivel ${n.nivel}: ${n.teselas} teselas, ${(n.bytes / 1e6).toFixed(2)} MB, ${(n.brotli / 1e6).toFixed(2)} MB brotli, ${(n.triangulos / 1e6).toFixed(2)} M triángulos, ${n.instancias} instancias`);
console.log(`[t41] total ${informe.total.teselas} teselas, ${(informe.total.bytes / 1e6).toFixed(1)} MB, ${(informe.total.brotli / 1e6).toFixed(1)} MB brotli`);
if (v.errores.length) { console.error('[t41] VALIDACIÓN: ' + v.errores.length + ' errores\n  ' + v.errores.join('\n  ')); process.exit(1); }
console.log(`[t41] validación: bien (${v.teselas} teselas; hojas con ${v.hojas.construcciones} construcciones y los mismos triángulos por clave que la escena de hoy)`);
