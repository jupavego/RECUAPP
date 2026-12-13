// F2 (T5): ¿quién retiene al mapa 3D después de salir? Lee una instantánea del heap (.heapsnapshot de Chrome) y, para
// los objetos cuya clase coincide con el patrón, imprime la cadena de retención más corta desde la raíz (como la
// columna «Retainers» de DevTools, siguiendo el retenedor más cercano a la raíz en cada paso) y sus retenedores directos.
//
//   node retenedores.mjs fuera-1.heapsnapshot [Mapa3dComponent] [máx. objetos]
import { readFileSync } from 'node:fs';

const [, , archivo, patron = 'Mapa3dComponent', maxObj = '3', ignorar = '__protos'] = process.argv;
// aristas que no cuentan (p. ej. los prototipos que guarda medir_memoria.py en window.__protos para contar objetos)
const ignoradas = new Set(ignorar.split(',').filter(Boolean));
const snap = JSON.parse(readFileSync(archivo, 'utf8'));
const { node_fields, edge_fields, node_types, edge_types } = snap.snapshot.meta;
const NF = node_fields.length, EF = edge_fields.length;
const nodos = snap.nodes, aristas = snap.edges, textos = snap.strings;
const iTipo = node_fields.indexOf('type'), iNombre = node_fields.indexOf('name'), iId = node_fields.indexOf('id');
const iTam = node_fields.indexOf('self_size'), iNA = node_fields.indexOf('edge_count');
const aTipo = edge_fields.indexOf('type'), aNombre = edge_fields.indexOf('name_or_index'), aA = edge_fields.indexOf('to_node');
const tiposNodo = node_types[iTipo], tiposArista = edge_types[aTipo];
const N = nodos.length / NF;

// primera arista de cada nodo
const primera = new Uint32Array(N + 1);
for (let n = 0, e = 0; n < N; n++) { primera[n] = e; e += nodos[n * NF + iNA] * EF; }
primera[N] = aristas.length;

const tipoN = n => tiposNodo[nodos[n * NF + iTipo]];
const nombreN = n => textos[nodos[n * NF + iNombre]];
const tipoA = e => tiposArista[aristas[e + aTipo]];
const nombreA = e => { const t = tipoA(e), v = aristas[e + aNombre]; return t === 'element' || t === 'hidden' ? `[${v}]` : textos[v]; };
const describir = n => `${tipoN(n)} ${String(nombreN(n)).slice(0, 80)} @${nodos[n * NF + iId]} (${nodos[n * NF + iTam]} B)`;

// distancia desde la raíz (nodo 0) sin aristas débiles, como DevTools. Las entradas de un WeakMap (efímeros) aparecen
// como aristas «part of key (… @K) -> value (… @V) pair in WeakMap (table @T)» desde la clave y desde la tabla: el
// valor solo está vivo si la clave Y la tabla lo están. Tratarlas como fuertes inventa cadenas que el recolector sí suelta.
const indice = new Map();
for (let n = 0; n < N; n++) indice.set(nodos[n * NF + iId], n);
const EFIMERO = /part of key \(.*?@(\d+)\) -> value \(.*?@(\d+)\) pair in WeakMap \(table @(\d+)\)/;
const efimero = new Map();   // arista → [clave, tabla] (índices de nodo)
const parEfimero = e => {
  if (tipoA(e) !== 'internal') return null;
  let r = efimero.get(e);
  if (r === undefined) {
    const m = EFIMERO.exec(nombreA(e));
    r = m ? [indice.get(+m[1]), indice.get(+m[3])] : null;
    efimero.set(e, r);
  }
  return r;
};
const valida = e => {
  if (tipoA(e) === 'weak' || ignoradas.has(nombreA(e))) return false;
  const p = parEfimero(e);
  return !p || (dist[p[0]] >= 0 && dist[p[1]] >= 0);
};
const dist = new Int32Array(N).fill(-1);
const cola = new Uint32Array(N);
let ini = 0, fin = 0;
dist[0] = 0; cola[fin++] = 0;
const pendientes = [];
for (;;) {
  while (ini < fin) {
    const n = cola[ini++];
    for (let e = primera[n]; e < primera[n + 1]; e += EF) {
      if (tipoA(e) === 'weak' || ignoradas.has(nombreA(e))) continue;
      const a = aristas[e + aA] / NF;
      if (dist[a] >= 0) continue;
      if (parEfimero(e)) { pendientes.push(e); continue; }
      dist[a] = dist[n] + 1; cola[fin++] = a;
    }
  }
  let nuevos = 0;
  for (const e of pendientes) {
    const a = aristas[e + aA] / NF, [k, t] = efimero.get(e);
    if (dist[a] < 0 && dist[k] >= 0 && dist[t] >= 0) { dist[a] = Math.max(dist[k], dist[t]) + 1; cola[fin++] = a; nuevos++; }
  }
  if (!nuevos) break;
}

// retenedores: aristas inversas
const cuenta = new Uint32Array(N + 1);
for (let e = 0; e < aristas.length; e += EF) cuenta[aristas[e + aA] / NF + 1]++;
for (let i = 1; i <= N; i++) cuenta[i] += cuenta[i - 1];
const inv = new Uint32Array(aristas.length / EF);   // índice de arista
const pos = cuenta.slice();
for (let n = 0; n < N; n++) for (let e = primera[n]; e < primera[n + 1]; e += EF) inv[pos[aristas[e + aA] / NF]++] = e;
const origen = new Uint32Array(aristas.length / EF);
for (let n = 0; n < N; n++) for (let e = primera[n]; e < primera[n + 1]; e += EF) origen[e / EF] = n;
const retenedores = n => { const r = []; for (let k = cuenta[n]; k < cuenta[n + 1]; k++) r.push(inv[k]); return r; };

const re = new RegExp(patron);
const blancos = [];
// «@123,@456»: nodos por id de la instantánea (p. ej. la tabla de un WeakMap que aparece en una cadena)
const ids = patron.startsWith('@') ? new Set(patron.split(',').map(x => +x.slice(1))) : null;
for (let n = 0; n < N; n++) {
  if (ids ? ids.has(nodos[n * NF + iId]) : tipoN(n) === 'object' && re.test(nombreN(n))) blancos.push(n);
}
console.log(`${blancos.length} objetos «${patron}»; nodos ${N}`);
for (const b of blancos.slice(0, +maxObj)) {
  console.log(`\n== ${describir(b)}  distancia ${dist[b]}`);
  console.log('-- retenedores directos:');
  for (const e of retenedores(b).slice(0, 40)) {
    const o = origen[e / EF];
    console.log(`   ${tipoA(e)} «${nombreA(e)}» de ${describir(o)} d=${dist[o]}`);
  }
  console.log('-- cadena más corta hasta la raíz:');
  let n = b, pasos = 0;
  while (n !== 0 && pasos++ < 60) {
    let mejor = -1, mejorE = -1;
    for (const e of retenedores(n)) {
      if (!valida(e)) continue;
      const o = origen[e / EF];
      if (dist[o] >= 0 && (mejor < 0 || dist[o] < dist[mejor])) { mejor = o; mejorE = e; }
    }
    if (mejor < 0) { console.log('   (sin retenedor fuerte)'); break; }
    console.log(`   ← ${tipoA(mejorE)} «${nombreA(mejorE)}» de ${describir(mejor)}`);
    n = mejor;
  }
}
