// Mide los huecos entre andén, calzada y terreno en todo el municipio, sobre lo que el mapa 3D muestra por defecto: las hojas
// horneadas (public/data/mapa3d/teselas/n4-*.glb) y la malla del relieve tal como se dibuja (celdas de ~25 m, diagonal b-c).
//
// Un borde libre es un lado que pertenece a un solo triángulo de una superficie: ahí termina la lámina y, si nada la cierra por
// el costado, se ve por debajo. Cada borde se muestrea cada PASO m y se mira qué hay AFUERA (a FUERA m) y a qué altura:
//   andén-calzada     afuera de un andén hay calzada (falta la cara del bordillo)
//   andén-terreno     afuera de un andén solo hay terreno
//   calzada-terreno   afuera de una calzada solo hay terreno (o la fachada, con el terreno al pie)
//   uniones           afuera hay otra pieza de la misma superficie a distinta altura
//   separación        afuera de una calzada hay terreno y, a menos de 3 m, un andén que no la toca (hueco horizontal)
// Además, `enterrado`: puntos de las superficies que quedan por debajo del terreno (el terreno las tapa).
//
// Uso:  node --experimental-transform-types scripts/medir_huecos.mjs [--salida informe.json] [--faldones] [--corredor]
//   --faldones  suma las caras de utils/faldones.ts, como las arma la app con ?faldones=1
//   --corredor  usa como terreno la malla fina de utils/corredor-vias.ts (?aplanar=1)
// Un proceso, ~1 min, < 1 GB. Metros de la escena; en vertical, 1 m real = 1,6 de la escena.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder } from 'meshoptimizer';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..'), DATOS = join(RAIZ, 'public/data/mapa3d');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const CON_FALDONES = process.argv.includes('--faldones'), CON_CORREDOR = process.argv.includes('--corredor');
const PASO = 2, FUERA = 0.2, EXAG = 1.6;
/** desde esta altura (m de la escena) una rendija se nota */
const SE_VE = 0.15;
await MeshoptDecoder.ready;

// ── relieve, como en construirTerreno y alturaSuelo
const rel = JSON.parse(readFileSync(join(DATOS, 'relieve-49.json'), 'utf8'));
const crudo = Buffer.from(rel.dm, 'base64'), alturas = new Int16Array(crudo.buffer.slice(crudo.byteOffset, crudo.byteOffset + crudo.length));
const { nx, ny, bbox: [O, S, E, N], min } = rel;
const lon0 = (O + E) / 2, lat0 = (S + N) / 2, mLat = Number(arg('--mlat') ?? 110574), mLon = 111320 * Math.cos(lat0 * Math.PI / 180);
const X0 = (O - lon0) * mLon, Z0 = -(N - lat0) * mLat, dx = (E - O) * mLon / (nx - 1), dz = (N - S) * mLat / (ny - 1);
const Y = Float32Array.from({ length: nx * ny }, (_, k) => (alturas[k] / 10 - min) * EXAG);
const plano = (y, ancho, k, tx, ty) => tx + ty <= 1
  ? y[k] * (1 - tx - ty) + y[k + 1] * tx + y[k + ancho] * ty
  : y[k + ancho + 1] * (tx + ty - 1) + y[k + ancho] * (1 - tx) + y[k + 1] * (1 - ty);
let corredor = null;
const terreno = (x, z) => {
  const fx = Math.min(Math.max((x - X0) / dx, 0), nx - 1.0001), fy = Math.min(Math.max((z - Z0) / dz, 0), ny - 1.0001);
  const i = Math.floor(fx), j = Math.floor(fy);
  if (corredor?.celda[j * (nx - 1) + i]) {
    const f = corredor.factor, gx = fx * f, gy = fy * f, I = Math.floor(gx), J = Math.floor(gy);
    return plano(corredor.y, corredor.NX, J * corredor.NX + I, gx - I, gy - J);
  }
  return plano(Y, nx, j * nx + i, fx - i, fy - j);
};

// ── rasante (nudos, puentes)
const { Rasante } = await import('../src/app/features/mapa3d/utils/rasante.ts');
const ras = new Rasante(JSON.parse(readFileSync(join(DATOS, 'rasante-49.json'), 'utf8')), lon => (lon - lon0) * mLon, lat => -(lat - lat0) * mLat, EXAG);
if (CON_CORREDOR) {
  const { ajustarCorredor } = await import('../src/app/features/mapa3d/utils/corredor-vias.ts');
  corredor = ajustarCorredor({ nx, ny, X0, Z0, dx, dz, y: Y, tramos: ras.tramos, factor: 4 });
}
const nudos = new Map();
for (const t of ras.tramos) for (const i of [0, t.x.length - 1]) {
  const k = `${Math.round(t.x[i] / 2)},${Math.round(t.z[i] / 2)}`;
  const n = nudos.get(k) ?? nudos.set(k, { x: t.x[i], z: t.z[i], n: 0 }).get(k); n.n++;
}
const CN = 20, celdaNudo = new Map();
for (const n of nudos.values()) if (n.n >= 3) { const k = `${Math.floor(n.x / CN)},${Math.floor(n.z / CN)}`; (celdaNudo.get(k) ?? celdaNudo.set(k, []).get(k)).push(n); }
const esEsquina = (x, z) => {
  const a = Math.floor(x / CN), b = Math.floor(z / CN);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of celdaNudo.get(`${a + i},${b + j}`) ?? []) if (Math.hypot(n.x - x, n.z - z) < 14) return true;
  return false;
};
const elevada = (x, z) => { for (const c of [0, 1, 2]) { const q = ras.consultar(x, z, c); if (q && q.d < 5) { const t = ras.tramos[q.tramo]; if (t.puente || t.capa >= 1 || t.levante > 0) return true; } } return false; };

// ── hojas
/** 'acera' | 'calzada' | null (los senderos van aparte) */
const tipoDe = c => c.startsWith('aceras/') ? 'acera' : c.startsWith('calzada/') || c.startsWith('franjas/') ? 'calzada' : null;
const C5 = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
function leerGlb(ruta) {
  const b = readFileSync(ruta), nj = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + nj).toString()), bin = b.subarray(20 + nj + 8);
  const vista = i => {
    const v = j.bufferViews[i], e = v.extensions?.EXT_meshopt_compression;
    if (!e) return { d: bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), paso: v.byteStride };
    const d = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(d, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter);
    return { d, paso: e.byteStride };
  };
  const acc = i => {
    const a = j.accessors[i], { d, paso } = vista(a.bufferView), [T, t] = C5[a.componentType], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const s = (paso || n * t) / t, src = new T(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)), o = (a.byteOffset ?? 0) / t, out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let q = 0; q < n; q++) out[k * n + q] = src[o + k * s + q];
    return out;
  };
  const mallas = [];
  for (const n of j.nodes) {
    const clave = n.extras?.clave;
    if (!clave || n.mesh === undefined || (!tipoDe(clave) && !(CON_FALDONES && (clave === 'ríos/agua' || clave.startsWith('vías/'))))) continue;
    const t = n.translation ?? [0, 0, 0], e = n.scale ?? [1, 1, 1];
    for (const p of j.meshes[n.mesh].primitives) {
      const pos = acc(p.attributes.POSITION);
      for (let k = 0; k < pos.length; k++) pos[k] = pos[k] * e[k % 3] + t[k % 3];
      let idx = p.indices !== undefined ? Uint32Array.from(acc(p.indices)) : Uint32Array.from({ length: pos.length / 3 }, (_, k) => k);
      // la orilla de los ríos va fundida con las aceras locales, con otro color de vértice (más claro y verdoso): fuera
      if (clave === 'aceras/acera local' && p.attributes.COLOR_0 !== undefined) {
        const col = acc(p.attributes.COLOR_0), m = col.length / (pos.length / 3), max = 255;
        const gris = k => { const r = col[k * m] / max, g = col[k * m + 1] / max, z = col[k * m + 2] / max; return Math.abs(r - g) < 0.03 && Math.abs(g - z) < 0.04; };
        const q = []; for (let k = 0; k < idx.length; k += 3) if (gris(idx[k])) q.push(idx[k], idx[k + 1], idx[k + 2]);
        idx = Uint32Array.from(q);
      }
      mallas.push({ clave, tipo: tipoDe(clave), pos, idx });
    }
  }
  return mallas;
}
const archivos = readdirSync(join(DATOS, 'teselas')).filter(f => f.startsWith('n4-'));

// ── todos los triángulos en una sola lista por tipo, con una rejilla de 4 m para preguntar alturas
const LADO = 4;
class Superficie {
  tri = []; celdas = new Map();
  agregar(p, a, b, c) {
    const k = this.tri.length / 9;
    this.tri.push(p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2], p[c * 3], p[c * 3 + 1], p[c * 3 + 2]);
    const xs = [p[a * 3], p[b * 3], p[c * 3]], zs = [p[a * 3 + 2], p[b * 3 + 2], p[c * 3 + 2]];
    for (let i = Math.floor(Math.min(...xs) / LADO); i <= Math.floor(Math.max(...xs) / LADO); i++)
      for (let j = Math.floor(Math.min(...zs) / LADO); j <= Math.floor(Math.max(...zs) / LADO); j++) {
        const kk = i * 100003 + j; (this.celdas.get(kk) ?? this.celdas.set(kk, []).get(kk)).push(k);
      }
  }
  /** altura de la superficie en (x, z) más cercana a `y`, o null */
  en(x, z, y, tol = 1e-3) {
    let mejor = null;
    for (const k of this.celdas.get(Math.floor(x / LADO) * 100003 + Math.floor(z / LADO)) ?? []) {
      const t = this.tri, o = k * 9, d = (t[o + 5] - t[o + 8]) * (t[o] - t[o + 6]) + (t[o + 6] - t[o + 3]) * (t[o + 2] - t[o + 8]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((t[o + 5] - t[o + 8]) * (x - t[o + 6]) + (t[o + 6] - t[o + 3]) * (z - t[o + 8])) / d, v = ((t[o + 8] - t[o + 2]) * (x - t[o + 6]) + (t[o] - t[o + 6]) * (z - t[o + 8])) / d, w = 1 - u - v;
      if (u < -tol || v < -tol || w < -tol) continue;
      const h = u * t[o + 1] + v * t[o + 4] + w * t[o + 7];
      if (mejor === null || Math.abs(h - y) < Math.abs(mejor - y)) mejor = h;
    }
    return mejor;
  }
}
const TIPOS = ['andén-calzada', 'andén-terreno', 'calzada-terreno', 'uniones', 'separación'];
const datos = Object.fromEntries(TIPOS.map(t => [t, { v: [], h: [], pts: [], esquina: [], largo: 0 }]));
let elevadas = 0, tapados = 0, muestrasBorde = 0, trisFaldon = 0, msFaldon = 0, msMax = 0;
const { armarFaldones } = await import('../src/app/features/mapa3d/utils/faldones.ts');
const acumulado = { acera: [0, 0, 0], calzada: [0, 0, 0] };
/** superficies tapadas por el terreno: área total, tapada y tapada por más de 20 cm */
function areas(tipo, p, [a, b, c]) {
  const A = Math.abs((p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]) - (p[c * 3] - p[a * 3]) * (p[b * 3 + 2] - p[a * 3 + 2])) / 2;
  const d = terreno((p[a * 3] + p[b * 3] + p[c * 3]) / 3, (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3) - (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3;
  const q = acumulado[tipo]; q[0] += A; if (d > 0) q[1] += A; if (d > 0.2) q[2] += A;
}
// por bloques de LB x LB hojas con una hoja de margen: así cabe en memoria todo el municipio
const LB = 6, bloques = new Map();
const lugar = f => f.split('.')[0].split('-').slice(1).map(Number);
for (const f of archivos) { const [i, j] = lugar(f), k = `${Math.floor(i / LB)},${Math.floor(j / LB)}`; (bloques.get(k) ?? bloques.set(k, new Set()).get(k)).add(f); }
function medirBloque(propias) {
  const cerca = new Set(); for (const f of propias) { const [i, j] = lugar(f); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cerca.add(`${i + a}-${j + b}`); }
  const porTesela = archivos.filter(f => cerca.has(lugar(f).join('-'))).map(f => ({ propia: propias.has(f), mallas: leerGlb(join(DATOS, 'teselas', f)) }));
const sup = { acera: new Superficie(), calzada: new Superficie() };
/** lado → cuántos triángulos lo usan, soldando por posición (pasos de 5 cm: la cuantización de cada tesela difiere en milímetros) */
const lados = { acera: new Map(), calzada: new Map() };
const Q = 0.05, clavePunto = (p, a) => `${Math.round(p[a * 3] / Q)},${Math.round(p[a * 3 + 1] / Q)},${Math.round(p[a * 3 + 2] / Q)}`;
for (const { mallas, propia } of porTesela) for (const m of mallas) {
  if (!m.tipo) continue;
  const { pos: p, idx, tipo } = m, L = lados[tipo], cl = new Array(p.length / 3);
  for (let k = 0; k < cl.length; k++) cl[k] = clavePunto(p, k);
  for (let k = 0; k < idx.length; k += 3) {
    const t = [idx[k], idx[k + 1], idx[k + 2]];
    if (cl[t[0]] === cl[t[1]] || cl[t[1]] === cl[t[2]] || cl[t[0]] === cl[t[2]]) continue;
    sup[tipo].agregar(p, ...t);
    if (propia) areas(tipo, p, t);
    for (let q = 0; q < 3; q++) {
      const a = t[q], b = t[(q + 1) % 3], c = t[(q + 2) % 3], kk = cl[a] < cl[b] ? cl[a] + '|' + cl[b] : cl[b] + '|' + cl[a];
      const r = L.get(kk);
      if (r) r.n++; else L.set(kk, { n: 1, propia, a: [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], b: [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]], c: [p[c * 3], p[c * 3 + 2]] });
    }
  }
}

// ── faldones: caras por celda de 4 m (planta), para saber hasta dónde baja la cara en cada borde
const caras = new Map();
if (CON_FALDONES) {
  for (const { mallas, propia } of porTesela) {
    if (!propia) continue;       // las caras de un borde las arma su propia tesela
    const t0 = performance.now();
    const f = armarFaldones(mallas, { suelo: terreno, ras });
    if (propia) { const ms = performance.now() - t0; msFaldon += ms; msMax = Math.max(msMax, ms); trisFaldon += (f.bordillo.idx.length + f.talud.idx.length) / 3; }
    // el talud cuelga del pie del canto: se empareja por sus puntos de arriba
    const taludes = new Map();
    for (let v = 0; v < f.talud.pos.length; v += 12) taludes.set(f.talud.pos.slice(v, v + 6).join(), f.talud.pos.slice(v, v + 12));
    for (const g of [f.bordillo]) {
      // cada cara: 4 vértices [arriba a, arriba b, abajo a, abajo b]
      for (let v = 0; v < g.pos.length; v += 12) {
        const c = Array.from(g.pos.slice(v, v + 12)); c.talud = taludes.get(c.slice(6, 12).join());
        const L = Math.hypot(c[3] - c[0], c[5] - c[2]), n = Math.max(1, Math.ceil(L / 1));
        const vistas = new Set();
        for (let s = 0; s <= n; s++) { const k = Math.floor((c[0] + (c[3] - c[0]) * s / n) / LADO) * 100003 + Math.floor((c[2] + (c[5] - c[2]) * s / n) / LADO); if (!vistas.has(k)) { vistas.add(k); (caras.get(k) ?? caras.set(k, []).get(k)).push(c); } }
      }
    }
  }
}
/** hasta dónde baja la cara que arranca en (x, y, z), o null si no hay */
function caraEn(x, y, z) {
  let bajo = null;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of caras.get((Math.floor(x / LADO) + i) * 100003 + Math.floor(z / LADO) + j) ?? []) {
    const sx = c[3] - c[0], sz = c[5] - c[2], ll = sx * sx + sz * sz || 1, t = Math.max(0, Math.min(1, ((x - c[0]) * sx + (z - c[2]) * sz) / ll));
    if (Math.hypot(c[0] + sx * t - x, c[2] + sz * t - z) > 0.12 || Math.abs(c[1] + (c[4] - c[1]) * t - y) > 0.12) continue;
    let b = c[7] + (c[10] - c[7]) * t;
    const pie = c.talud; if (pie) b = Math.min(b, pie[7] + (pie[10] - pie[7]) * t);
    if (bajo === null || b < bajo) bajo = b;
  }
  return bajo;
}

// ── clasificación
for (const tipo of ['acera', 'calzada']) for (const l of lados[tipo].values()) {
  if (l.n !== 1 || !l.propia) continue;
  const { a, b, c } = l, L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (L < 0.05) continue;
  let nxv = -(b[2] - a[2]) / L, nzv = (b[0] - a[0]) / L;
  if ((c[0] - a[0]) * nxv + (c[1] - a[2]) * nzv > 0) { nxv = -nxv; nzv = -nzv; }
  const n = Math.max(1, Math.round(L / PASO));
  for (let s = 0; s < n; s++) {
    const t = (s + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t, peso = L / n;
    const fx = x + nxv * FUERA, fz = z + nzv * FUERA;
    muestrasBorde++;
    const propia = sup[tipo].en(fx, fz, y), ca = sup.calzada.en(fx, fz, y), ac = sup.acera.en(fx, fz, y), suelo = terreno(fx, fz);
    if (elevada(x, z)) { elevadas++; continue; }        // sobre puentes y rampas el vacío lo cierran sus estructuras
    let que, abajo, h = 0;
    if (propia !== null && Math.abs(propia - y) < 0.04) { tapados++; continue; }       // lámina que sigue (piezas montadas)
    if (tipo === 'acera' && ca !== null && Math.abs(ca - y) < 3) { que = 'andén-calzada'; abajo = Math.max(ca, suelo); }
    else if (tipo === 'calzada' && ac !== null && Math.abs(ac - y) < 3) { if (ac >= y) { tapados++; continue; } que = 'andén-calzada'; abajo = Math.max(ac, suelo); }
    else if (propia !== null && Math.abs(propia - y) < 3) { que = 'uniones'; abajo = Math.max(propia, suelo); }
    else {
      que = tipo === 'acera' ? 'andén-terreno' : 'calzada-terreno'; abajo = suelo;
      if (tipo === 'calzada') for (let d = 0.4; d <= 3; d += 0.2) { const q = sup.acera.en(x + nxv * d, z + nzv * d, y); if (q !== null && Math.abs(q - y) < 1.5) { que = 'separación'; h = d; break; } }
    }
    let v = y - abajo;
    if (v > 0 && caras.size) { const bajo = caraEn(x, y, z); if (bajo !== null) v = Math.max(0, bajo - abajo); }
    const D = datos[que];
    D.v.push(v); D.largo += peso; D.pts.push(x, z);
    if (h) D.h.push(h);
    if (esEsquina(x, z)) D.esquina.push(v);
  }
}
}
for (const b of bloques.values()) medirBloque(b);
const enterrado = Object.fromEntries(Object.entries(acumulado).map(([t, [a, b, c]]) => [t, { pct: +(100 * b / a).toFixed(2), pctMas20cm: +(100 * c / a).toFixed(2), areaHa: +(a / 1e4).toFixed(1) }]));
const cuantil = (v, q) => v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : 0;
const resumen = v => { const o = v.filter(x => x > 0).sort((a, b) => a - b); return { muestras: v.length, mediana: +cuantil(o, 0.5).toFixed(2), p95: +cuantil(o, 0.95).toFixed(2), max: +(o.at(-1) ?? 0).toFixed(2), pctVisible: +(100 * v.filter(x => x > SE_VE).length / Math.max(1, v.length)).toFixed(1) }; };
const salida = { fecha: new Date().toISOString(), faldones: CON_FALDONES, corredor: CON_CORREDOR, umbralVisible: SE_VE, bordesMuestreados: muestrasBorde, sinHueco: tapados, enEstructuras: elevadas, tipos: {}, enterrado };
for (const t of TIPOS) {
  const D = datos[t];
  salida.tipos[t] = { km: +(D.largo / 1000).toFixed(1), ...resumen(D.v), esquinas: resumen(D.esquina) };
  if (D.h.length) { const h = D.h.sort((a, b) => a - b); salida.tipos[t].horizontal = { mediana: +cuantil(h, 0.5).toFixed(2), p95: +cuantil(h, 0.95).toFixed(2), max: +h.at(-1).toFixed(2) }; }
}
// peores lugares: celdas de 60 m con más hueco visible (suma de alto × largo)
const lug = new Map();
for (const t of TIPOS) { const D = datos[t]; D.v.forEach((v, i) => { if (v <= SE_VE) return; const x = D.pts[i * 2], z = D.pts[i * 2 + 1], k = `${Math.floor(x / 60)},${Math.floor(z / 60)}`; const r = lug.get(k) ?? lug.set(k, { x: 0, z: 0, n: 0, area: 0, max: 0, tipo: {} }).get(k); r.x += x; r.z += z; r.n++; r.area += v * PASO; r.max = Math.max(r.max, v); r.tipo[t] = (r.tipo[t] ?? 0) + 1; }); }
salida.peores = [...lug.values()].sort((a, b) => b.area - a.area).slice(0, 20).map(r => ({ lat: +(lat0 - r.z / r.n / mLat).toFixed(6), lon: +(lon0 + r.x / r.n / mLon).toFixed(6), x: Math.round(r.x / r.n), z: Math.round(r.z / r.n), m2: Math.round(r.area), max: +r.max.toFixed(1), tipo: Object.entries(r.tipo).sort((a, b) => b[1] - a[1])[0][0] }));
if (CON_FALDONES) salida.costo = { triangulos: trisFaldon, msPorTesela: +(msFaldon / archivos.length).toFixed(2), msMax: +msMax.toFixed(0) };
console.table(Object.fromEntries(TIPOS.map(t => { const { esquinas, horizontal, ...r } = salida.tipos[t]; return [t, { ...r, 'esq. mediana': esquinas.mediana, 'esq. % vis.': esquinas.pctVisible }]; })));
console.log(JSON.stringify({ ...salida, tipos: undefined, peores: salida.peores.slice(0, 8) }, null, 1));
if (arg('--salida')) writeFileSync(arg('--salida'), JSON.stringify(salida, null, 1));
