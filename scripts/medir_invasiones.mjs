// Mide lo que se monta sobre las vías del mapa 3D y las medidas de la vía frente a lo demás. Solo lee.
//
//   construcciones y equipamientos  por cada una (_FEATURE_ID_0 de las hojas horneadas), cuánto se mete en la calzada y en el andén
//                                   lo que está a la altura de quien pasa (de 0,3 m bajo la calzada a 4,5 m encima)
//   árboles                         troncos (posición de cada instancia) sobre la calzada o el andén
//   cercas                          metros de cerca sobre la calzada
//   medidas                         ancho de calzada y de andén, y cambios bruscos de ancho en un mismo tramo
//
// Uso:  node --experimental-transform-types scripts/medir_invasiones.mjs [--salida informe.json]     (un proceso, < 1 GB)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder } from 'meshoptimizer';
import { Rasante } from '../src/app/features/mapa3d/utils/rasante.ts';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..'), DATOS = join(RAIZ, 'public/data/mapa3d');
const SALIDA = process.argv.includes('--salida') ? process.argv[process.argv.indexOf('--salida') + 1] : null;
const leer = f => JSON.parse(readFileSync(join(DATOS, f), 'utf8'));
await MeshoptDecoder.ready;
const [O, S, E, N] = leer('relieve-49.json').bbox, lon0 = (O + E) / 2, lat0 = (S + N) / 2, mLat = 110574, mLon = 111320 * Math.cos(lat0 * Math.PI / 180);
const aX = lon => (lon - lon0) * mLon, aZ = lat => -(lat - lat0) * mLat;
const ras = new Rasante(leer('rasante-49.json'), aX, aZ, 1.6);
/** se cuenta desde esta profundidad (m): menos es redondeo de las hojas */
const MINIMO = 0.2;

/** [m dentro de la calzada, m dentro del andén] de un punto a la altura de la vía; null si no la toca */
function pisa(x, y, z) {
  const c = ras.consultar(x, z);
  if (!c) return null;
  const h = ras.alturaCalzada(c);
  if (y !== null && (y < h - 0.3 || y > h + 4.5)) return null;
  if (c.d < 0) return [-c.d, 0];
  const anden = c.s >= 0 ? c.aa - c.wa : c.ab - c.wb;
  return c.d < anden ? [0, anden - c.d] : null;
}

const C5 = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const cosas = new Map(), arboles = { total: 0, calzada: 0, anden: 0, pts: [] };
for (const f of readdirSync(join(DATOS, 'teselas')).filter(x => x.startsWith('n4-'))) {
  const b = readFileSync(join(DATOS, 'teselas', f)), nj = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + nj).toString()), bin = b.subarray(28 + nj);
  const acc = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], e = v.extensions?.EXT_meshopt_compression, [T, t] = C5[a.componentType], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    let d, paso = v.byteStride;
    if (e) { d = new Uint8Array(e.count * e.byteStride); MeshoptDecoder.decodeGltfBuffer(d, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter); paso = e.byteStride; }
    else d = Uint8Array.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    const src = new T(d.buffer), s = (paso || n * t) / t, o = (a.byteOffset ?? 0) / t, out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let q = 0; q < n; q++) out[k * n + q] = src[o + k * s + q];
    return out;
  };
  const vistos = new Set();
  for (const n of j.nodes) {
    const grupo = n.extras?.clave?.split('/')[0], T = n.translation ?? [0, 0, 0], K = n.scale ?? [1, 1, 1];
    if (grupo === 'árboles') {
      const a = n.extensions?.EXT_mesh_gpu_instancing?.attributes?.TRANSLATION;
      if (a === undefined || vistos.has(a)) continue;       // tronco y copa comparten instancias
      vistos.add(a);
      const p = acc(a), norm = j.accessors[a].normalized ? 1 / 65535 : 1;
      for (let k = 0; k < p.length; k += 3) {
        const x = p[k] * norm * K[0] + T[0], z = p[k + 2] * norm * K[2] + T[2], q = pisa(x, null, z);
        arboles.total++;
        if (q?.[0] > MINIMO) { arboles.calzada++; arboles.pts.push([x, z]); } else if (q?.[1] > MINIMO) arboles.anden++;
      }
      continue;
    }
    if ((grupo !== 'edificios' && grupo !== 'equipamientos') || n.mesh === undefined) continue;
    for (const pr of j.meshes[n.mesh].primitives) {
      if (pr.attributes._FEATURE_ID_0 === undefined) continue;
      const p = acc(pr.attributes.POSITION), r = acc(pr.attributes._FEATURE_ID_0), idx = acc(pr.indices);
      for (let k = 0; k < p.length; k++) p[k] = p[k] * K[k % 3] + T[k % 3];
      for (let k = 0; k < idx.length; k += 3) {
        const id = r[idx[k]], tipo = grupo === 'equipamientos' ? 'equipamiento' : id === 65535 ? 'jardín' : 'construcción', clave = tipo === 'jardín' ? `j${f}${k / 60 | 0}` : tipo[0] + id;
        for (let q = 0; q < 3; q++) {
          const a = idx[k + q], c = idx[k + (q + 1) % 3], L = Math.hypot(p[c * 3] - p[a * 3], p[c * 3 + 2] - p[a * 3 + 2]), m = Math.max(1, Math.min(40, Math.ceil(L / 1.5)));
          for (let s = 0; s < m; s++) {
            const t = s / m, x = p[a * 3] + (p[c * 3] - p[a * 3]) * t, y = p[a * 3 + 1] + (p[c * 3 + 1] - p[a * 3 + 1]) * t, z = p[a * 3 + 2] + (p[c * 3 + 2] - p[a * 3 + 2]) * t, h = pisa(x, y, z);
            if (!h) continue;
            const e = cosas.get(clave) ?? cosas.set(clave, { tipo, id, calzada: 0, anden: 0, x, z }).get(clave);
            if (h[0] > e.calzada) { e.calzada = h[0]; e.x = x; e.z = z; }
            e.anden = Math.max(e.anden, h[1]);
          }
        }
      }
    }
  }
}
const cu = (v, q) => (v.length ? +v[Math.min(v.length - 1, Math.floor(q * v.length))].toFixed(2) : 0);
const lugar = (x, z) => ({ lat: +(lat0 - z / mLat).toFixed(6), lon: +(lon0 + x / mLon).toFixed(6) });
const res = { fecha: new Date().toISOString(), minimo: MINIMO, tipos: {}, arboles: { ...arboles, pts: undefined, ejemplos: arboles.pts.slice(0, 8).map(q => lugar(...q)) } };
for (const tipo of ['construcción', 'equipamiento', 'jardín']) {
  const l = [...cosas.values()].filter(e => e.tipo === tipo), c = l.filter(e => e.calzada > MINIMO).sort((a, b) => b.calzada - a.calzada), v = c.map(e => e.calzada).reverse();
  res.tipos[tipo] = { sobreCalzada: c.length, mediana: cu(v, 0.5), p95: cu(v, 0.95), max: cu(v, 1), soloAnden: l.filter(e => e.calzada <= MINIMO && e.anden > MINIMO).length,
    peores: c.slice(0, 12).map(e => ({ id: e.id, m: +e.calzada.toFixed(1), ...lugar(e.x, e.z) })) };
}
// cercas
const ce = leer('cercas-49.json'); res.cercas = {};
for (const g of ['u', 'r']) {
  let total = 0, sobre = 0;
  for (const c of ce[g]) {
    let x = c[0], z = c[1];
    for (let i = 2; i < c.length; i += 2) {
      const ax = aX(x / ce.k), az = aZ(z / ce.k); x += c[i]; z += c[i + 1];
      const bx = aX(x / ce.k), bz = aZ(z / ce.k), L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2));
      for (let s = 0; s < n; s++) { const t = (s + 0.5) / n; total += L / n; if ((pisa(ax + (bx - ax) * t, null, az + (bz - az) * t)?.[0] ?? 0) > MINIMO) sobre += L / n; }
    }
  }
  res.cercas[g === 'u' ? 'urbanas' : 'rurales'] = { km: +(total / 1000).toFixed(1), sobreCalzadaM: Math.round(sobre) };
}
// medidas de la vía
const med = { principal: [], local: [] }, and = { principal: [], local: [] }; let saltos = 0, puntos = 0; const peor = [];
for (const t of ras.tramos) {
  const k = t.clase === 0 ? 'principal' : 'local';
  for (let i = 0; i < t.x.length; i++) {
    med[k].push(t.wa[i] + t.wb[i]); and[k].push(t.aa[i] - t.wa[i], t.ab[i] - t.wb[i]);
    if (!i) continue;
    puntos++;
    const L = Math.hypot(t.x[i] - t.x[i - 1], t.z[i] - t.z[i - 1]), d = Math.abs(t.wa[i] + t.wb[i] - t.wa[i - 1] - t.wb[i - 1]);
    if (L > 0.5 && d > 1 && d / L > 0.25) { saltos++; peor.push({ m: +d.toFixed(1), en: +L.toFixed(1), ...lugar(t.x[i], t.z[i]) }); }
  }
}
res.medidas = Object.fromEntries(['principal', 'local'].map(k => { const v = med[k].sort((a, b) => a - b), a = and[k].sort((x, y) => x - y);
  return [k, { calzada: { p5: cu(v, 0.05), mediana: cu(v, 0.5), p95: cu(v, 0.95) }, anden: { p5: cu(a, 0.05), mediana: cu(a, 0.5), p95: cu(a, 0.95), pctSinAnden: +(100 * a.filter(q => q < 0.3).length / a.length).toFixed(1) } }]; }));
res.medidas.cambiosBruscos = { cuantos: saltos, de: puntos, peores: peor.sort((a, b) => b.m - a.m).slice(0, 8) };
console.log(JSON.stringify(res, null, 1));
if (SALIDA) writeFileSync(SALIDA, JSON.stringify(res, null, 1));
