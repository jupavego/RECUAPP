// Comprueba que los faldones de las vías (utils/faldones.ts, ?faldones=1) no tapen nada: ríos, otras vías y senderos, ni fachadas y puertas.
//
//   agua, calzada, senderos   m² de talud que queda por encima de la superficie (hasta 4,5 m) en planta
//   fachadas                  paños de fachada con el talud más de 0,2 m por encima de su piso, justo al frente; «a la calle» son
//                             los que tienen un andén al ras (|desnivel| < 0,4 m) a menos de 3 m: ahí están las puertas
//
// Uso:  node --experimental-transform-types scripts/comprobar_faldones.mjs [parte/partes] [--salida x.json]    (< 1 GB por proceso)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder } from 'meshoptimizer';
import { Rasante } from '../src/app/features/mapa3d/utils/rasante.ts';
import { armarFaldones, tipoVia } from '../src/app/features/mapa3d/utils/faldones.ts';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..'), DATOS = join(RAIZ, 'public/data/mapa3d'), EXAG = 1.6;
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const [parte, partes] = (process.argv[2]?.includes('/') ? process.argv[2] : '0/1').split('/').map(Number);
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
const terreno = (x, z) => {
  const fx = Math.min(Math.max((x - X0) / dx, 0), nx - 1.0001), fy = Math.min(Math.max((z - Z0) / dz, 0), ny - 1.0001), i = Math.floor(fx), j = Math.floor(fy);
  return plano(Y, nx, j * nx + i, fx - i, fy - j);
};
const ras = new Rasante(JSON.parse(readFileSync(join(DATOS, 'rasante-49.json'), 'utf8')), lon => (lon - lon0) * mLon, lat => -(lat - lat0) * mLat, EXAG);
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
const grupoDe = c => c === 'ríos/agua' ? 'agua' : c.startsWith('calzada/') ? 'calzada' : c.startsWith('aceras/') ? 'acera' : c.startsWith('vías/') ? 'senderos' : c.startsWith('fachadas/') ? 'fachada' : null;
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
  const out = { mallas: [], fachadas: [], sup: [] };
  for (const n of j.nodes) {
    const clave = n.extras?.clave, g = clave && grupoDe(clave);
    if (n.mesh === undefined || (!g && !(clave && tipoVia(clave)))) continue;
    const t = n.translation ?? [0, 0, 0], e = n.scale ?? [1, 1, 1];
    for (const p of j.meshes[n.mesh].primitives) {
      const pos = acc(p.attributes.POSITION);
      for (let k = 0; k < pos.length; k++) pos[k] = pos[k] * e[k % 3] + t[k % 3];
      if (g === 'fachada') { out.fachadas.push({ pos, nor: acc(p.attributes.NORMAL), idx: acc(p.indices) }); continue; }
      let idx = Uint32Array.from(p.indices !== undefined ? acc(p.indices) : { length: pos.length / 3 }, (v, k) => v ?? k);
      if (clave === 'aceras/acera local' && p.attributes.COLOR_0 !== undefined) {
        const col = acc(p.attributes.COLOR_0), m = col.length / (pos.length / 3), q = [];
        const gris = k => Math.abs(col[k * m] - col[k * m + 1]) < 0.03 * 255 && Math.abs(col[k * m + 1] - col[k * m + 2]) < 0.04 * 255;
        for (let k = 0; k < idx.length; k += 3) if (gris(idx[k])) q.push(idx[k], idx[k + 1], idx[k + 2]);
        idx = Uint32Array.from(q);
      }
      if (g) out.sup.push({ g, pos, idx });
      if (tipoVia(clave)) out.mallas.push({ clave, pos, idx });
    }
  }
  return out;
}
const lugar = f => f.split('.')[0].split('-').slice(1).map(Number), LB = 5;
const archivos = readdirSync(join(DATOS, 'teselas')).filter(f => f.startsWith('n4-')), bloques = new Map();
for (const f of archivos) { const [i, j] = lugar(f), k = `${Math.floor(i / LB)},${Math.floor(j / LB)}`; (bloques.get(k) ?? bloques.set(k, new Set()).get(k)).add(f); }
const tapa = { agua: { m2: 0, pts: [] }, calzada: { m2: 0, pts: [] }, senderos: { m2: 0, pts: [] } }, fach = { panos: 0, tapados: 0, calle: 0, calleTapados: 0, pts: [] };
let areaTalud = 0;
const donde = (x, z) => [+(lat0 - z / mLat).toFixed(6), +(lon0 + x / mLon).toFixed(6)];
[...bloques.values()].forEach((propias, nb) => {
  if (nb % partes !== parte) return;
  const cerca = new Set(); for (const f of propias) { const [i, j] = lugar(f); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cerca.add(`${i + a}-${j + b}`); }
  const hojas = archivos.filter(f => cerca.has(lugar(f).join('-'))).map(f => ({ propia: propias.has(f), ...leerGlb(join(DATOS, 'teselas', f)) }));
  const S = { agua: new Superficie(), calzada: new Superficie(), senderos: new Superficie(), acera: new Superficie() }, T = new Superficie();
  for (const h of hojas) for (const m of h.sup) for (let k = 0; k < m.idx.length; k += 3) S[m.g].agregar(m.pos, m.idx[k], m.idx[k + 1], m.idx[k + 2]);
  for (const h of hojas) {
    const { talud: q } = armarFaldones(h.mallas, { suelo: terreno, ras });
    for (let k = 0; k < q.idx.length; k += 3) {
      const [a, b, c] = [q.idx[k] * 3, q.idx[k + 1] * 3, q.idx[k + 2] * 3], p = q.pos;
      const A = Math.abs((p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2])) / 2;
      if (A < 0.01) continue;                              // vertical: no tapa nada en planta
      T.agregar(p, q.idx[k], q.idx[k + 1], q.idx[k + 2]);
      if (!h.propia) continue;
      areaTalud += A;
      for (const [u, v, w] of [[0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
        const x = p[a] * u + p[b] * v + p[c] * w, y = p[a + 1] * u + p[b + 1] * v + p[c + 1] * w, z = p[a + 2] * u + p[b + 2] * v + p[c + 2] * w;
        for (const g in tapa) { const s = S[g].en(x, z, y); if (s !== null && y > s + 0.05 && y < s + 4.5) { tapa[g].m2 += A / 3; tapa[g].pts.push([A / 3, y - s, ...donde(x, z)]); } }
      }
    }
  }
  // de cada paño, el triángulo que tiene sus dos vértices de abajo (los vértices vienen reordenados por la compresión)
  for (const h of hojas) if (h.propia) for (const { pos: p, nor, idx } of h.fachadas) for (let k = 0; k < idx.length; k += 3) {
    const t = [idx[k] * 3, idx[k + 1] * 3, idx[k + 2] * 3], base = Math.min(...t.map(q => p[q + 1])), pie = t.filter(q => p[q + 1] < base + 0.05);
    if (pie.length !== 2) continue;
    const v = pie[0], x = (p[v] + p[pie[1]]) / 2, z = (p[v + 2] + p[pie[1] + 2]) / 2;
    const l = Math.hypot(nor[v], nor[v + 2]) || 1, ox = nor[v] / l, oz = nor[v + 2] / l;
    let calle = false;
    for (let d = 0.2; d <= 3 && !calle; d += 0.4) { const s = S.acera.en(x + ox * d, z + oz * d, base); calle = s !== null && Math.abs(s - base) < 0.4; }
    let sobra = 0;
    for (const d of [0.1, 0.4]) { const s = T.en(x + ox * d, z + oz * d, base); if (s !== null && s - base < 4) sobra = Math.max(sobra, s - base); }
    fach.panos++; if (calle) fach.calle++;
    if (sobra > 0.2) { fach.tapados++; if (calle) { fach.calleTapados++; fach.pts.push([sobra, ...donde(x, z)]); } }
  }
});
const peores = v => v.sort((a, b) => b[0] - a[0]).slice(0, 5).map(q => q.map(x => +x.toFixed(6)));
const r = { areaTalud: Math.round(areaTalud), tapa: Object.fromEntries(Object.entries(tapa).map(([k, v]) => [k, { m2: Math.round(v.m2), puntos: v.pts.length, peores: peores(v.pts) }])), fachadas: { ...fach, pts: peores(fach.pts) } };
console.log(JSON.stringify(r));
if (arg('--salida')) writeFileSync(arg('--salida'), JSON.stringify(r));
