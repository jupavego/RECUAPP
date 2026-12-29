// Pone al día las teselas del mapa 3D tras scripts/perfilar_desniveles.py, sin volver a hornear el municipio: de las pocas teselas que
// toca un intercambio perfilado,
//   · quita las cintas (calzada, acera, rayas, discos de cruce) de las filas que ahora dibuja la app (utils/desniveles.ts): se
//     reconocen por trozo conexo, comparado con la rasante de ANTES, que es con la que se hornearon;
//   · recorta el andén de las vías vecinas donde pisa la calzada de una obra que llega al suelo (al pie de una rampa);
//   · sube o baja las vías a nivel que empalman, lo mismo que cambió su rasante.
// Lo demás (edificios, árboles, vías de abajo) queda idéntico. Va en dos pasadas, cada una con su sello en tileset.json: los niveles 2
// a 4 y, con --lejos, el nivel 1 (se ve a más de 2,6 km). El nivel 1 no lleva las rayas, y las vías que solo se dibujan con ellas (el
// enlace de la autopista con el viaducto) faltaban de lejos: esa pasada pone además una cinta de calzada, sacada de la rasante, en las
// vías que empalman y que el nivel no dibuja. Después: hornear_hlod.mjs (rehace el nivel 0 desde el 1) y compartir_arboles.mjs.
// La huella del nombre y tileset.json se actualizan y el GLB viejo se borra (queda en git).
//
// Un horneado nuevo y completo (hornear_teselas.mjs) ya parte de la rasante perfilada y deja fuera esas filas: tras él, este sobra.
// Para probar otras cotas: devolver las teselas a su versión de git (git checkout -- public/data/mapa3d/teselas), perfilar y correr esto.
//
// Uso:  node scripts/ajustar_teselas_desniveles.mjs --antes <rasante con la que se hornearon> [id_municipio=49] [--ver] [--lejos]
//       la de antes sale de git:  git show <commit>:public/data/mapa3d/rasante-49.json > antes.json      (~5 s, <500 MB)
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Extension, NodeIO } from '@gltf-transform/core';
import { EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), VER = args.includes('--ver'), LEJOS = args.includes('--lejos'), iA = args.indexOf('--antes');
const ANTES = iA >= 0 ? args[iA + 1] : null;
const ID = args.find((a, i) => !a.startsWith('--') && i !== iA + 1) ?? '49';
if (!ANTES || !existsSync(ANTES)) throw new Error('falta --antes <rasante con la que se hornearon las teselas>');
const DATOS = join(RAIZ, 'public/data/mapa3d'), TESELAS = join(DATOS, 'teselas');
const CINTAS = /^(calzada|aceras|franjas)\//;

const paquete = await build({
  stdin: { contents: `export { Rasante } from './utils/rasante';`, resolveDir: join(RAIZ, 'src/app/features/mapa3d'), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'warning',
});
const { Rasante } = await import('data:text/javascript;base64,' + Buffer.from(paquete.outputFiles[0].text).toString('base64'));
const leer = r => JSON.parse(readFileSync(r, 'utf8'));
const [o, s, e, n] = leer(join(DATOS, `relieve-${ID}.json`)).bbox, lat0 = (s + n) / 2, lon0 = (o + e) / 2;
const mLon = 111320 * Math.cos(lat0 * Math.PI / 180), mLat = 110574;
const armar = r => new Rasante(leer(r), lon => (lon - lon0) * mLon, lat => -(lat - lat0) * mLat, 1.6);
const rutaNueva = join(DATOS, `rasante-${ID}.json`), antes = armar(ANTES), despues = armar(rutaNueva);
const obras = new Set(leer(join(DATOS, `desniveles-${ID}.json`)).filas);
if (antes.tramos.length !== despues.tramos.length) throw new Error('las dos rasantes no tienen las mismas filas');
const cambiadas = new Set(antes.tramos.map((t, i) => (JSON.stringify([t.ya, t.yb]) !== JSON.stringify([despues.tramos[i].ya, despues.tramos[i].yb]) ? i : -1)).filter(i => i >= 0));
for (const i of obras) cambiadas.add(i);

/** Punto más cercano del eje: distancia, desvío con signo hacia el lado a, altura de la calzada y borde de la vía ahí. */
function sobre(t, x, z) {
  let m = null, d = Infinity;
  for (let i = 1; i < t.x.length; i++) {
    const ux = t.x[i] - t.x[i - 1], uz = t.z[i] - t.z[i - 1], l2 = ux * ux + uz * uz || 1;
    const k = Math.min(1, Math.max(0, ((x - t.x[i - 1]) * ux + (z - t.z[i - 1]) * uz) / l2)), ex = x - t.x[i - 1] - ux * k, ez = z - t.z[i - 1] - uz * k, q = Math.hypot(ex, ez);
    if (q >= d) continue;
    d = q;
    const mz = a => a[i - 1] + (a[i] - a[i - 1]) * k, lado = -ex * uz + ez * ux >= 0 ? 1 : -1, wa = mz(t.wa), wb = mz(t.wb), ya = mz(t.ya), yb = mz(t.yb);
    const f = Math.min(1, Math.max(0, (lado * q + wb) / (wa + wb || 1)));
    const w = lado > 0 ? wa : wb, borde = Math.max(w, lado > 0 ? mz(t.aa) : mz(t.ab)), y = yb + (ya - yb) * f, pie = y + antes.bordillo;
    m = { d: q, y, w, borde, anden: pie + ((lado > 0 ? mz(t.yaa) : mz(t.yab)) - pie) * Math.min(1, Math.max(0, (q - w) / (borde - w || 1))) };
  }
  return m;
}
const caja = t => [Math.min(...t.x) - 12, Math.max(...t.x) + 12, Math.min(...t.z) - 12, Math.max(...t.z) + 12];
const cajas = antes.tramos.map(caja), dentro = (c, x, z) => x >= c[0] && x <= c[1] && z >= c[2] && z <= c[3];
const zona = [...cambiadas].map(i => cajas[i]).reduce((a, c) => [Math.min(a[0], c[0]), Math.max(a[1], c[1]), Math.min(a[2], c[2]), Math.max(a[3], c[3])]);
const vecinas = antes.tramos.map((_, i) => i).filter(i => cajas[i][0] < zona[1] && cajas[i][1] > zona[0] && cajas[i][2] < zona[3] && cajas[i][3] > zona[2]);

/** ¿El vértice es de la cinta vieja de una obra? */
const deObra = (x, y, z, holgura, clase) => [...obras].some(i => { if (antes.tramos[i].clase !== clase || !dentro(cajas[i], x, z)) return false; const p = sobre(antes.tramos[i], x, z); return p.d < p.borde + 0.5 + holgura && Math.abs(p.y - y) < 0.6 + holgura; });
/** La vía a la que pertenece el vértice: de su clase (0 principal, 1 local), la que pasa ahí a su altura (donde dos se montan en ángulo agudo, el
 *  borde de una cae dentro de la otra); a igual altura, la más cercana por su borde. Los discos de cruce van por debajo: solo por cercanía.
 *  El andén de algunas vías principales está horneado con los locales: en un andén vale cualquier clase, menos las obras de la otra. */
function duena(x, y, z, clase, disco, acera) {
  let mejor = null;
  for (const i of vecinas) {
    if ((antes.tramos[i].clase !== clase && (!acera || obras.has(i))) || !dentro(cajas[i], x, z)) continue;
    const p = sobre(antes.tramos[i], x, z), fuera = p.d - p.borde, salto = Math.abs((acera ? p.anden : p.y) - y);
    if (fuera > 2.5 || salto > 1.3) continue;
    const ajeno = salto + 0.2 * Math.max(0, fuera);
    if (!mejor || (disco ? fuera < mejor.fuera : ajeno < mejor.ajeno - 0.02 || (ajeno < mejor.ajeno + 0.02 && fuera < mejor.fuera))) mejor = { i, fuera, ajeno, y: p.y };
  }
  return mejor;
}

/** La calzada de las obras, un cuadrilátero convexo por segmento (con su altura): [[x, z] × 4, y]. */
const pisos = [...obras].flatMap(i => {
  const t = despues.tramos[i], n = t.x.length;
  const lados = t.x.map((x, k) => {
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), l = Math.hypot(t.x[b] - t.x[a], t.z[b] - t.z[a]) || 1, tx = (t.x[b] - t.x[a]) / l, tz = (t.z[b] - t.z[a]) / l;
    return [[x - tz * t.wa[k], t.z[k] + tx * t.wa[k]], [x + tz * t.wb[k], t.z[k] - tx * t.wb[k]]];
  });
  return lados.slice(1).map((l, k) => ({ q: [lados[k][0], l[0], l[1], lados[k][1]], y: (t.ya[k] + t.yb[k] + t.ya[k + 1] + t.yb[k + 1]) / 4 }));
});
/** Parte un polígono convexo (vértices [x, y, z, pesos de los tres del triángulo]) por la recta a→b: [lado izquierdo, lado derecho]. */
function partir(pol, a, b) {
  const lado = v => (b[0] - a[0]) * (v[2] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]), izq = [], der = [];
  pol.forEach((v, i) => {
    const w = pol[(i + 1) % pol.length], sv = lado(v), sw = lado(w);
    if (sv >= 0) izq.push(v);
    if (sv <= 0) der.push(v);
    if (sv * sw < 0) { const k = sv / (sv - sw), m = v.map((c, j) => c + (w[j] - c) * k); izq.push(m); der.push(m); }
  });
  return [izq, der];
}
const area = p => Math.abs(p.reduce((s, v, i) => { const w = p[(i + 1) % p.length]; return s + v[0] * w[2] - w[0] * v[2]; }, 0)) / 2;
/** Lo que queda de un triángulo de andén fuera de la calzada de las obras a su misma altura; null si no la toca. */
function fueraDeObras(tri) {
  const x0 = Math.min(...tri.map(v => v[0])), x1 = Math.max(...tri.map(v => v[0])), z0 = Math.min(...tri.map(v => v[2])), z1 = Math.max(...tri.map(v => v[2]));
  let quedan = [tri], toco = false;
  for (const { q, y } of pisos) {
    if (Math.max(...q.map(p => p[0])) < x0 || Math.min(...q.map(p => p[0])) > x1 || Math.max(...q.map(p => p[1])) < z0 || Math.min(...q.map(p => p[1])) > z1) continue;
    const giro = Math.sign(q.reduce((s, p, i) => { const w = q[(i + 1) % 4]; return s + p[0] * w[1] - w[0] * p[1]; }, 0));
    quedan = quedan.flatMap(pol => {
      if (Math.abs(pol.reduce((s, v) => s + v[1], 0) / pol.length - y) > 1.2) return [pol];
      const fuera = []; let den = pol;
      for (let i = 0; i < 4 && den.length > 2; i++) { const [a, b] = partir(den, q[i], q[(i + 1) % 4]); den = giro > 0 ? a : b; const f = giro > 0 ? b : a; if (f.length > 2 && area(f) > 1e-3) fuera.push(f); }
      // la astilla sin superficie que cae entera dentro también se va: de canto se ve como un hilo sobre el asfalto
      const astilla = area(pol) < 0.05 && q.every((a, i) => { const b = q[(i + 1) % 4]; return pol.every(v => giro * ((b[0] - a[0]) * (v[2] - a[1]) - (b[1] - a[1]) * (v[0] - a[0])) > -0.05); });
      if (!astilla && (den.length < 3 || area(den) < 0.01)) return [pol];
      toco = true;
      return astilla ? [] : fuera;
    });
  }
  return toco ? quedan : null;
}

/** EXT_mesh_features se conserva tal cual (gltf-transform no la trae): cuántos rasgos distintos lleva cada primitiva. */
class EXTMeshFeatures extends Extension {
  static EXTENSION_NAME = 'EXT_mesh_features';
  extensionName = 'EXT_mesh_features';
  read() { return this; }
  write(ctx) {
    for (const mesh of this.document.getRoot().listMeshes()) mesh.listPrimitives().forEach((prim, j) => {
      const a = prim.getAttribute('_FEATURE_ID_0');
      if (!a) return;
      const p = ctx.jsonDoc.json.meshes[ctx.meshIndexMap.get(mesh)].primitives[j];
      p.extensions = { ...(p.extensions ?? {}), EXT_mesh_features: { featureIds: [{ featureCount: new Set(a.getArray()).size, attribute: 0 }] } };
    });
    return this;
  }
}
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTMeshFeatures, EXTMeshGPUInstancing])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Quita y mueve en un nodo de cinta. Devuelve [triángulos quitados, vértices movidos, subida mayor] o null si no cambió. */
function ajustarNodo(nodo, rejilla) {
  const prim = nodo.getMesh().listPrimitives()[0], pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray(), nv = pos.getCount();
  const T = nodo.getTranslation(), S = nodo.getScale(), q = pos.getArray(), paso = q.length / nv, P = new Float64Array(nv * 3);
  let cerca = false;
  for (let i = 0; i < nv; i++) {
    for (let k = 0; k < 3; k++) P[i * 3 + k] = q[i * paso + k] * S[k] + T[k];
    if (dentro(zona, P[i * 3], P[i * 3 + 2])) cerca = true;
  }
  if (!cerca) return null;
  // trozos conexos por posición
  const padre = Int32Array.from({ length: nv }, (_, i) => i), raiz = i => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
  const visto = new Map();
  for (let i = 0; i < nv; i++) { const k = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 20)).join(); if (visto.has(k)) padre[raiz(i)] = raiz(visto.get(k)); else visto.set(k, i); }
  for (let t = 0; t < idx.length; t += 3) { padre[raiz(idx[t + 1])] = raiz(idx[t]); padre[raiz(idx[t + 2])] = raiz(idx[t]); }
  const clase = /local/.test(nodo.getExtras().clave) ? 1 : 0;
  const holgura = Math.max(S[0], S[2]) * 1.5, entero = new Map(), quitar = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) { const r = raiz(i); if (entero.get(r) !== false) entero.set(r, deObra(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], holgura, clase)); }
  for (let i = 0; i < nv; i++) quitar[i] = entero.get(raiz(i)) ? 1 : 0;
  // dos cintas quedan soldadas donde comparten punta: de esas, los triángulos que son de la obra y no de la otra vía. La unión de la
  // calzada (donde la obra ya va a nivel) no se recorta: queda un poco por debajo de la calzada nueva, que la tapa; las puntas de acera
  // que comparten triángulo con otra vía se hunden bajo ella
  const union = nodo.getExtras().clave.startsWith('calzada/calzada'), disco = nodo.getExtras().clave.startsWith('calzada/cruces'), acera = nodo.getExtras().clave.startsWith('aceras/'), due = new Map();
  const de = i => { if (!due.has(i)) due.set(i, dentro(zona, P[i * 3], P[i * 3 + 2]) ? duena(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], clase, disco, acera) : null); return due.get(i); };
  const enObra = d => !!d && obras.has(d.i), cercana = i => dentro(zona, P[i * 3], P[i * 3 + 2]) ? duena(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], clase, true) : null;
  const suya = i => enObra(de(i)) || enObra(cercana(i));
  const queda = [];
  for (let t = 0; t < idx.length; t += 3) if (!quitar[idx[t]] && (union || ![0, 1, 2].every(c => suya(idx[t + c])))) queda.push(idx[t], idx[t + 1], idx[t + 2]);
  let movidos = 0, mayor = 0;
  const Y = Float64Array.from({ length: nv }, (_, i) => P[i * 3 + 1]), usado = new Uint8Array(nv);
  for (const i of queda) usado[i] = 1;
  for (let i = 0; i < nv; i++) {
    const v = usado[i] ? de(i) : null;
    if (!v || !cambiadas.has(v.i)) continue;
    const d = sobre(despues.tramos[v.i], P[i * 3], P[i * 3 + 2]).y - v.y - (obras.has(v.i) ? (union ? 0.08 : 0.5) : 0);
    if (Math.abs(d) < 0.01) continue;
    Y[i] += d; movidos++; if (Math.abs(d) > Math.abs(mayor)) mayor = d;
  }
  const quitados = (idx.length - queda.length) / 3;
  // andén de una vía vecina sobre la calzada de una obra: se recorta por su borde
  const nuevos = [];
  let recortado = 0;
  if (nodo.getExtras().clave.startsWith('aceras/')) for (let t = queda.length - 3; t >= 0; t -= 3) {
    const v = [queda[t], queda[t + 1], queda[t + 2]], tri = v.map((i, c) => [P[i * 3], Y[i], P[i * 3 + 2], +(c === 0), +(c === 1), +(c === 2)]);
    const r = fueraDeObras(tri);
    if (!r) continue;
    recortado += area(tri) - r.reduce((s, p) => s + area(p), 0);
    queda.splice(t, 3);
    for (const p of r) nuevos.push({ v, p });
  }
  if (!quitados && !movidos && !recortado) return null;
  if (!queda.length && !nuevos.length) { nodo.dispose(); return [quitados, 0, 0, recortado]; }
  for (const { v } of nuevos) for (const i of v) usado[i] = 1;
  if (movidos) {        // la altura se vuelve a cuantizar con su nuevo recorrido
    let a = Infinity, b = -Infinity;
    for (let i = 0; i < nv; i++) if (usado[i]) { a = Math.min(a, Y[i]); b = Math.max(b, Y[i]); }
    if (rejilla) a = Math.floor(a / S[1]) * S[1];       // el nivel 1 va en pasos fijos, los mismos en todas sus teselas
    const e = rejilla ? S[1] : Math.max(1e-6, b - a) / 65535, out = q.slice();
    for (let i = 0; i < nv; i++) out[i * paso + 1] = usado[i] ? Math.round((Y[i] - a) / e) : 0;
    pos.setArray(out); nodo.setTranslation([T[0], a, T[2]]).setScale([S[0], e, S[2]]);
  }
  // vértices que ya nadie usa, fuera
  const nuevo = new Int32Array(nv).fill(-1); let m = 0;
  for (const i of queda) if (nuevo[i] < 0) nuevo[i] = m++;
  const extra = nuevos.reduce((s, r) => s + r.p.length, 0);
  for (const sem of prim.listSemantics()) {
    const a = prim.getAttribute(sem), src = a.getArray(), k = src.length / a.getCount(), dst = new src.constructor((m + extra) * k);
    for (let i = 0; i < nv; i++) if (nuevo[i] >= 0) for (let c = 0; c < k; c++) dst[nuevo[i] * k + c] = src[i * k + c];
    // los vértices del recorte toman la mezcla de los tres de su triángulo (el número de rasgo no se mezcla)
    let j = m;
    for (const { v, p } of nuevos) for (const w of p) {
      for (let c = 0; c < k; c++) { const x = sem.startsWith('_FEATURE') ? src[v[0] * k + c] : v.reduce((s, i, n) => s + src[i * k + c] * w[3 + n], 0); dst[j * k + c] = src instanceof Float32Array ? x : Math.round(x); }
      j++;
    }
    a.setArray(dst);
  }
  const indices = queda.map(i => nuevo[i]);
  let j = m;
  for (const { p } of nuevos) { for (let i = 2; i < p.length; i++) indices.push(j, j + i - 1, j + i); j += p.length; }
  prim.getIndices().setArray((j < 65536 ? Uint16Array : Uint32Array).from(indices));
  return [quitados, movidos, mayor, recortado];
}

/** Puntos que bastan para dibujar la vía de lejos: los que se apartan más de `tol` m (en planta o en altura) de la recta entre sus vecinos. */
function aligerar(t, tol) {
  const y = t.ya.map((v, i) => (v + t.yb[i]) / 2), deja = new Set([0, t.x.length - 1]);
  (function partirEn(a, b) {
    let peor = tol, k = -1;
    for (let i = a + 1; i < b; i++) {
      const ux = t.x[b] - t.x[a], uz = t.z[b] - t.z[a], f = Math.min(1, Math.max(0, ((t.x[i] - t.x[a]) * ux + (t.z[i] - t.z[a]) * uz) / (ux * ux + uz * uz || 1)));
      const d = Math.hypot(t.x[i] - t.x[a] - ux * f, y[i] - y[a] - (y[b] - y[a]) * f, t.z[i] - t.z[a] - uz * f);
      if (d > peor) { peor = d; k = i; }
    }
    if (k > 0) { deja.add(k); partirEn(a, k); partirEn(k, b); }
  })(0, t.x.length - 1);
  return [...deja].sort((a, b) => a - b);
}
/** Añade a la calzada principal las vías que empalman y que ella no dibuja (menos de la mitad de su eje tiene asfalto). Devuelve [fila, triángulos]. */
function ponerEnlaces(nodo) {
  const prim = nodo.getMesh().listPrimitives()[0], pos = prim.getAttribute('POSITION'), q = pos.getArray(), nv = pos.getCount(), paso = q.length / nv, T = nodo.getTranslation(), S = nodo.getScale();
  if (prim.listSemantics().length !== 1) throw new Error('la calzada del nivel 1 trae más atributos que la posición: no soportado');
  const idx = [...prim.getIndices().getArray()], v = i => [0, 1, 2].map(k => q[i * paso + k] * S[k] + T[k]), tris = [];
  for (let i = 0; i < idx.length; i += 3) { const t = [v(idx[i]), v(idx[i + 1]), v(idx[i + 2])]; if (t.some(p => dentro(zona, p[0], p[2]))) tris.push(t); }
  const cubre = (x, y, z) => tris.some(([a, b, c]) => {
    const D = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(D) < 1e-6) return false;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / D, w = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / D;
    return u >= 0 && w >= 0 && u + w <= 1 && Math.abs(u * a[1] + w * b[1] + (1 - u - w) * c[1] - y) < 3;
  });
  const P = [], puestas = [];
  for (const i of cambiadas) {
    const t = despues.tramos[i], n = t.x.length;
    if (obras.has(i) || t.clase !== 0) continue;
    if (t.x.filter((x, k) => cubre(x, (t.ya[k] + t.yb[k]) / 2, t.z[k])).length > n / 2) continue;
    const ks = aligerar(t, 1), base = nv + P.length / 3;
    ks.forEach((k, j) => {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), l = Math.hypot(t.x[b] - t.x[a], t.z[b] - t.z[a]) || 1, tx = (t.x[b] - t.x[a]) / l, tz = (t.z[b] - t.z[a]) / l;
      P.push(t.x[k] - tz * t.wa[k], t.ya[k], t.z[k] + tx * t.wa[k], t.x[k] + tz * t.wb[k], t.yb[k], t.z[k] - tx * t.wb[k]);
      if (j) { const c = base + j * 2; idx.push(c - 2, c, c - 1, c - 1, c, c + 1); }
    });
    puestas.push([i, (ks.length - 1) * 2]);
  }
  if (!puestas.length) return puestas;
  const o = T.map((t, k) => { let m = t; for (let i = k; i < P.length; i += 3) m = Math.min(m, t + Math.floor((P[i] - t) / S[k]) * S[k]); return m; });
  const out = new Uint16Array((nv + P.length / 3) * paso);
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) out[i * paso + k] = q[i * paso + k] + Math.round((T[k] - o[k]) / S[k]);
  for (let i = 0; i < P.length / 3; i++) for (let k = 0; k < 3; k++) out[(nv + i) * paso + k] = Math.round((P[i * 3 + k] - o[k]) / S[k]);
  pos.setArray(out); nodo.setTranslation(o);
  prim.getIndices().setArray((out.length / paso < 65536 ? Uint16Array : Uint32Array).from(idx));
  return puestas;
}

const SELLO = LEJOS ? 'desnivelesLejos' : 'desniveles';
const rutaT = join(TESELAS, 'tileset.json'), tileset = leer(rutaT), sello = createHash('sha256').update(readFileSync(rutaNueva)).digest('hex').slice(0, 10);
if (tileset.extras[SELLO]) {
  console.log(tileset.extras[SELLO] === sello ? 'las teselas ya están al día' : 'las teselas ya se ajustaron a otra rasante: devuélvalas primero a la versión de git');
  process.exit(tileset.extras[SELLO] === sello ? 0 : 1);
}
const viejos = [];
async function recorrer(t, nivel) {
  for (const h of t.children ?? []) await recorrer(h, nivel + 1);
  const b = t.boundingVolume.box;
  if (!t.content || (LEJOS ? nivel !== 1 : nivel < 2) || b[0] + b[3] < zona[0] || b[0] - b[3] > zona[1] || -b[1] + b[7] < zona[2] || -b[1] - b[7] > zona[3]) return;
  const ruta = join(TESELAS, t.content.uri), doc = await io.read(ruta), cambios = [];
  let techo = b[2] + b[11];
  for (const nodo of doc.getRoot().listNodes()) {
    const clave = nodo.getExtras().clave;
    if (!nodo.getMesh() || !CINTAS.test(clave)) continue;
    const r = ajustarNodo(nodo, LEJOS), puestas = LEJOS && clave === 'calzada/calzada principal' ? ponerEnlaces(nodo) : [];
    if (puestas.length) cambios.push(`${clave}: +${puestas.reduce((s, p) => s + p[1], 0)} triángulos, las vías ${puestas.map(p => p[0]).join(', ')}, que no se dibujaban`);
    if (!r) continue;
    cambios.push(`${clave}: −${r[0]} triángulos, ${r[1]} vértices movidos (hasta ${r[2].toFixed(2)} m)${r[3] ? `, ${r[3].toFixed(1)} m2 de andén recortados` : ''}`);
    if (r[1]) techo = Math.max(techo, nodo.getTranslation()[1] + nodo.getScale()[1] * nodo.getMesh().listPrimitives()[0].getAttribute('POSITION').getMax([])[1]);
  }
  if (!cambios.length) return;
  console.log(t.content.uri + '\n   ' + cambios.join('\n   '));
  if (VER) return;
  if (doc.getRoot().listMeshes().some(m => m.listPrimitives().some(p => p.getAttribute('_FEATURE_ID_0')))) doc.createExtension(EXTMeshFeatures);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const glb = await io.writeBinary(doc), nombre = t.content.uri.replace(/\.[0-9a-f]{10}\.glb$/, `.${createHash('sha256').update(glb).digest('hex').slice(0, 10)}.glb`);
  writeFileSync(join(TESELAS, nombre), glb);
  viejos.push(ruta);
  t.content.uri = nombre;
  const suelo = b[2] - b[11];
  b[2] = +((techo + suelo) / 2).toFixed(2); b[11] = +((techo - suelo) / 2 + 0.01).toFixed(2);
}
await recorrer(tileset.root, 0);
if (!VER && viejos.length) {
  tileset.extras[SELLO] = sello;
  writeFileSync(rutaT, JSON.stringify(tileset));
  for (const v of viejos) rmSync(v);
  console.log(`${viejos.length} teselas reescritas`);
}
