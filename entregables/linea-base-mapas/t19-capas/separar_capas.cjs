// T19 · Separa mapa3d.component.ts en módulos por capa (src/app/features/mapa3d/capas/), sin cambiar lo que hace el código.
//
//   node entregables/linea-base-mapas/t19-capas/separar_capas.cjs [--solo relieve,vias] [--seco]
//
// Mueve cada método listado en capas.config.cjs a la clase de su capa y reescribe solo el `this`:
//   · en la capa, `this.x` sigue igual si x es de la capa; si es del componente pasa a `this.c.x`; si es de otra capa,
//     `this.c.capaOtra.x`;
//   · en el componente, `this.x` de un miembro que se fue pasa a `this.capaX.x`.
// Un campo va a una capa solo si esa capa es la única que lo usa (y no lo usan la plantilla, el decorador ni los scripts de
// medición); si no, se queda en el componente. Los métodos que nombran la plantilla o los scripts (p. ej. animarNubes en
// medir_t39.py y el grabador de video) dejan en el componente un delegado de una línea, y el componente los sigue llamando
// por ahí: así lo que los scripts envuelven sigue envolviendo lo mismo.
// Las constantes, funciones y tipos de arriba del archivo van a la capa que es la única que los usa, o a capas/comun.ts
// (valores) y capas/tipos.ts (interfaces y tipos) si los comparten varias.
// Cada capa recibe el componente como `c: Entorno<Capa>` = Pick<Mapa3dComponent, …>: la lista exacta de lo que usa de él.
// Las capas se crean al final de los campos del componente (sus campos pueden leer los del componente ya iniciados).
'use strict';
const fs = require('fs');
const path = require('path');
const RAIZ = path.resolve(__dirname, '../../..');
const ts = require(path.join(RAIZ, 'node_modules/typescript'));

const args = process.argv.slice(2);
const SECO = args.includes('--seco');
const soloI = args.indexOf('--solo');
let CONFIG = require('./capas.config.cjs');
if (soloI >= 0) { const s = new Set(args[soloI + 1].split(',')); CONFIG = CONFIG.filter(m => s.has(m.archivo)); }

const DIR_COMP = path.join(RAIZ, 'src/app/features/mapa3d/pages/mapa3d');
const F_COMP = path.join(DIR_COMP, 'mapa3d.component.ts');
const DIR_CAPAS = path.join(RAIZ, 'src/app/features/mapa3d/capas');
const F_COMUN = path.join(DIR_CAPAS, 'comun.ts');
const F_TIPOS = path.join(DIR_CAPAS, 'tipos.ts');

const leer = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : null;
let texto = leer(F_COMP);
// Los miembros estáticos (CASETA_SUB, CAPA_FUERA) pasan a constantes del archivo, con su comentario: así van a la capa que
// los usa como cualquier otra constante. `Mapa3dComponent.X` → `X`.
{
  const estaticos = [];
  texto = texto.replace(/\n( {2}\/\*\*[^\n]*\*\/)\n {2}private static readonly (\w+)([^\n]*;)/g, (_, doc, n, resto) => {
    estaticos.push(`${doc.trim()}\nconst ${n}${resto}`);
    return '';
  });
  for (const e of estaticos) {
    const n = e.match(/const (\w+)/)[1];
    texto = texto.split(`Mapa3dComponent.${n}`).join(n);
  }
  if (estaticos.length) texto = texto.replace(/\n@Component\(/, '\n' + estaticos.join('\n') + '\n\n@Component(');
  if (/\bstatic\b(?! *: *true)/.test(texto.slice(texto.indexOf('export class Mapa3dComponent')))) throw new Error('queda un miembro estático');
}
const sf = ts.createSourceFile(F_COMP, texto, ts.ScriptTarget.Latest, true);
const avisos = [];
const avisar = s => avisos.push(s);

// ───────── nombres que la plantilla, el decorador y los scripts de medición usan del componente ─────────
const idsDe = s => new Set(s.match(/[A-Za-z_À-ɏ][\wÀ-ɏ]*/g) || []);
const fijos = new Set(['ngAfterViewInit', 'constructor', 'liberar', 'soltarReferencias', 'arrancar', 'renderizar', 'construir',
  'iniciarRender', 'gruposCapa', 'escena', 'renderer', 'camara', 'controles']);
const deLaVista = idsDe(leer(path.join(DIR_COMP, 'mapa3d.component.html')));
const scripts = ['scripts/linea_base/capturar.py', 'entregables/video-territorio/grabar/grabador.js',
  ...fs.readdirSync(path.join(RAIZ, 'entregables/linea-base-mapas')).flatMap(d => {
    const p = path.join(RAIZ, 'entregables/linea-base-mapas', d);
    return fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter(f => /\.(py|mjs|js)$/.test(f) && !f.startsWith('separar_capas')).map(f => path.join('entregables/linea-base-mapas', d, f)) : [];
  })];
const deScripts = new Set();
for (const s of scripts) {
  const t = leer(path.join(RAIZ, s)) || '';
  if (!/app-mapa3d|getComponent/.test(t)) continue;
  for (const m of t.matchAll(/\.([A-Za-z_À-ɏ][\wÀ-ɏ]*)/g)) deScripts.add(m[1]);
  for (const m of t.matchAll(/['"]([A-Za-z_][\w]*)['"]/g)) deScripts.add(m[1]);      // c[f] con f de una lista
}

// ───────── la clase y sus miembros ─────────
const clase = sf.statements.find(s => ts.isClassDeclaration(s) && s.name?.text === 'Mapa3dComponent');
const decorador = ts.getDecorators(clase)?.[0];
const deDecorador = idsDe(decorador ? decorador.getText(sf) : '');
const miembros = [];
for (const m of clase.members) {
  const nombre = m.name ? (ts.isIdentifier(m.name) || ts.isPrivateIdentifier(m.name) ? m.name.text : m.name.getText(sf)) : 'constructor';
  const tipo = ts.isMethodDeclaration(m) ? 'metodo' : ts.isPropertyDeclaration(m) ? 'campo' : ts.isSetAccessor(m) || ts.isGetAccessor(m) ? 'accesor' : 'otro';
  miembros.push({ nodo: m, nombre, tipo, ini: m.getFullStart(), fin: m.end, dueno: 'C', delegado: false });
}
const porNombre = new Map();
for (const m of miembros) { if (!porNombre.has(m.nombre)) porNombre.set(m.nombre, []); porNombre.get(m.nombre).push(m); }

const capaDe = new Map();      // método → capa
for (const c of CONFIG) for (const n of c.metodos) {
  if (!porNombre.has(n)) throw new Error(`${c.archivo}: no existe el método ${n}`);
  if (capaDe.has(n)) throw new Error(`${n} en dos capas`);
  capaDe.set(n, c.archivo);
}
const CAPA = new Map(CONFIG.map(c => [c.archivo, c]));
for (const m of miembros) {
  if ((m.tipo === 'metodo') && capaDe.has(m.nombre)) {
    m.dueno = capaDe.get(m.nombre);
    if (fijos.has(m.nombre) || deLaVista.has(m.nombre) || deDecorador.has(m.nombre) || deScripts.has(m.nombre)) m.delegado = true;
  }
}

// ───────── referencias this.x por contexto ─────────
const esThis = n => !!n && (n.kind === ts.SyntaxKind.ThisKeyword || (ts.isIdentifier(n) && n.text === 'this'));
function refsDe(nodo) {        // [{nombre, thisNodo}] y avisos de this suelto o dentro de function
  const out = [];
  const visitar = (n, enFuncion) => {
    if (ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isClassExpression(n) ||
      ((ts.isMethodDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n)) && ts.isObjectLiteralExpression(n.parent))) enFuncion = true;
    if (ts.isPropertyAccessExpression(n) && esThis(n.expression)) {
      if (enFuncion) avisar(`this dentro de function en ${linea(n)}`);
      else out.push({ nombre: n.name.text, nodo: n.expression });
    } else if (ts.isQualifiedName(n) && esThis(n.left)) {
      out.push({ nombre: n.right.text, nodo: n.left });
    } else if (esThis(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.expression === n) && !(ts.isQualifiedName(n.parent) && n.parent.left === n)) {
      out.push({ nombre: null, nodo: n });
    }
    ts.forEachChild(n, h => visitar(h, enFuncion));
  };
  visitar(nodo, false);
  return out;
}
const linea = n => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
for (const m of miembros) m.refs = refsDe(m.nodo);

const esFijoCampo = m => {
  if (ts.getDecorators(m.nodo)?.length) return true;
  const ini = m.nodo.initializer ? m.nodo.initializer.getText(sf) : '';
  if (/\b(inject|signal|computed|effect|viewChild)\s*[(<]/.test(ini)) return true;
  return fijos.has(m.nombre) || deLaVista.has(m.nombre) || deDecorador.has(m.nombre) || deScripts.has(m.nombre);
};
// punto fijo: un campo va a la capa que es la única que lo usa
let cambio = true;
while (cambio) {
  cambio = false;
  const usos = new Map();
  for (const m of miembros) for (const r of m.refs) if (r.nombre) {
    if (!usos.has(r.nombre)) usos.set(r.nombre, new Set());
    usos.get(r.nombre).add(m.dueno);
  }
  for (const m of miembros) {
    if (m.tipo !== 'campo' || esFijoCampo(m)) continue;
    const u = usos.get(m.nombre);
    const nuevo = u && u.size === 1 && ![...u][0].startsWith('C') ? [...u][0] : 'C';
    if (nuevo !== m.dueno) { m.dueno = nuevo; cambio = true; }
  }
}
const duenoDe = n => { const l = porNombre.get(n); return l ? l[0].dueno : null; };
const delegadoDe = n => { const l = porNombre.get(n); return l ? l[0].delegado : false; };

// ───────── reescritura del this ─────────
const usosC = new Map(CONFIG.map(c => [c.archivo, new Set()]));      // lo que cada capa toma del componente
const externos = new Set();      // miembros de capas que se usan desde fuera de su capa (pierden private)
const deCapasEnC = new Set();    // miembros del componente que usan las capas (pierden private)
function reescribir(m, ctx) {
  const edits = [];
  for (const r of m.refs) {
    if (!r.nombre) {
      if (ctx !== 'C') avisar(`this suelto en ${m.nombre} (${ctx}), línea ${linea(r.nodo)}`);
      continue;
    }
    const d = duenoDe(r.nombre);
    if (d === null) { avisar(`this.${r.nombre} no es miembro (${m.nombre})`); continue; }
    const deleg = delegadoDe(r.nombre);
    let rep = null;
    if (ctx === 'C') {
      if (d !== 'C' && !deleg) { rep = `this.${CAPA.get(d).prop}`; externos.add(r.nombre); }
    } else if (d === ctx) {
      // lo suyo
    } else if (d === 'C' || deleg) {
      rep = 'this.c'; usosC.get(ctx).add(r.nombre); deCapasEnC.add(r.nombre);
    } else {
      rep = `this.c.${CAPA.get(d).prop}`; usosC.get(ctx).add(CAPA.get(d).prop); externos.add(r.nombre);
    }
    if (rep) edits.push({ ini: r.nodo.getStart(sf), fin: r.nodo.end, txt: rep });
  }
  return edits;
}
function aplicar(ini, fin, edits) {
  let s = '', p = ini;
  for (const e of edits.filter(e => e.ini >= ini && e.fin <= fin).sort((a, b) => a.ini - b.ini)) { s += texto.slice(p, e.ini) + e.txt; p = e.fin; }
  return s + texto.slice(p, fin);
}
const quitarPrivado = s => s.replace(/^(\s*(?:\/\*\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*(?:@\w+\([^\n]*?\)\s*)?)(?:private|protected) /, '$1');

const editsPorMiembro = new Map();
for (const m of miembros) editsPorMiembro.set(m, reescribir(m, m.dueno));
for (const p of new Set(CONFIG.map(c => c.prop))) if (porNombre.has(p)) throw new Error(`${p} ya existe en el componente`);
if (porNombre.has('c')) throw new Error('el componente ya tiene un miembro c');
// un campo del componente que, al crearse, lee algo que se fue a una capa (las capas se crean después): avisar
for (const m of miembros) if (m.dueno === 'C' && m.tipo === 'campo' && m.nodo.initializer) for (const e of editsPorMiembro.get(m)) {
  let n = m.refs.find(r => r.nodo.getStart(sf) === e.ini)?.nodo, enFlecha = false;
  while (n && n !== m.nodo) { if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) { enFlecha = true; break; } n = n.parent; }
  if (!enFlecha) avisar(`campo ${m.nombre} lee ${e.txt} al crearse`);
}

// ───────── declaraciones de arriba del archivo ─────────
const unidades = [];
for (const st of sf.statements) {
  if (ts.isImportDeclaration(st) || st === clase) continue;
  const nombres = [];
  if (ts.isVariableStatement(st)) {
    const juntar = b => { if (ts.isIdentifier(b)) nombres.push(b.text); else b.elements.forEach(e => !ts.isOmittedExpression(e) && juntar(e.name)); };
    st.declarationList.declarations.forEach(d => juntar(d.name));
  } else if (st.name) nombres.push(st.name.text);
  const esTipo = ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st);
  unidades.push({ st, nombres, esTipo, ini: st.getFullStart(), fin: st.end, dueno: 'C' });
}
const nombreUnidad = new Map();
for (const u of unidades) for (const n of u.nombres) nombreUnidad.set(n, u);
function identificadores(nodo) {
  const s = new Set();
  const v = n => {
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const esNombreProp = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isQualifiedName(p) && p.right === n) ||
        ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isMethodSignature(p)) && p.name === n);
      if (!esNombreProp) s.add(n.text);
    }
    ts.forEachChild(n, v);
  };
  v(nodo);
  return s;
}
for (const u of unidades) u.ids = identificadores(u.st);
for (const m of miembros) m.ids = identificadores(m.nodo);
// firmas de los delegados: sus tipos se usan en el componente
for (const m of miembros) if (m.delegado) m.idsFirma = new Set([...identificadores(m.nodo)].filter(n => {
  const t = [...m.nodo.parameters.map(p => p.getText(sf)), m.nodo.type ? m.nodo.type.getText(sf) : '', ...(m.nodo.typeParameters || []).map(p => p.getText(sf))].join(' ; ');
  return idsDe(t).has(n);
}));
cambio = true;
while (cambio) {
  cambio = false;
  for (const u of unidades) {
    const duenos = new Set();
    for (const m of miembros) {
      if (u.nombres.some(n => m.ids.has(n))) duenos.add(m.dueno);
      if (m.delegado && u.nombres.some(n => m.idsFirma.has(n))) duenos.add('C');
    }
    for (const w of unidades) if (w !== u && u.nombres.some(n => w.ids.has(n))) duenos.add(w.dueno);
    if (decorador && u.nombres.some(n => deDecorador.has(n))) duenos.add('C');
    let nuevo;
    if (duenos.size === 0) nuevo = 'C';
    else if (duenos.size === 1) nuevo = [...duenos][0];
    else nuevo = u.esTipo ? 'tipos' : 'comun';
    if (u.esTipo && nuevo !== 'C' && duenos.size > 1) nuevo = 'tipos';
    if (nuevo === 'tipos' && !u.esTipo) nuevo = 'comun';
    if (nuevo === 'comun' && u.esTipo) nuevo = 'tipos';
    if (nuevo !== u.dueno) { u.dueno = nuevo; cambio = true; }
  }
}

// ───────── importaciones ─────────
const importaciones = [];      // {local, importado, desde, tipo, espacio}
for (const st of sf.statements) {
  if (!ts.isImportDeclaration(st)) continue;
  const desde = st.moduleSpecifier.text;
  const ic = st.importClause;
  if (!ic) { importaciones.push({ efecto: true, desde, txt: st.getText(sf) }); continue; }
  if (ic.name) importaciones.push({ local: ic.name.text, defecto: true, desde, tipo: ic.isTypeOnly });
  const nb = ic.namedBindings;
  if (nb && ts.isNamespaceImport(nb)) importaciones.push({ local: nb.name.text, espacio: true, desde, tipo: ic.isTypeOnly });
  if (nb && ts.isNamedImports(nb)) for (const e of nb.elements) importaciones.push({ local: e.name.text, importado: (e.propertyName || e.name).text, desde, tipo: ic.isTypeOnly || e.isTypeOnly });
}
function rutaDesde(desde, dirDestino) {
  if (!desde.startsWith('.')) return desde;
  let r = path.relative(dirDestino, path.resolve(DIR_COMP, desde)).replace(/\\/g, '/');
  if (!r.startsWith('.')) r = './' + r;
  return r;
}
function bloqueImportaciones(ids, archivo, extra) {
  const dir = path.dirname(archivo);
  const grupos = new Map();      // desde → {defecto, espacio, valores[], tipos[]}
  const g = d => { if (!grupos.has(d)) grupos.set(d, { valores: [], tipos: [] }); return grupos.get(d); };
  for (const i of importaciones) {
    if (i.efecto || !ids.has(i.local)) continue;
    const d = rutaDesde(i.desde, dir);
    if (i.espacio) g(d).espacio = i.local;
    else if (i.defecto) g(d).defecto = i.local;
    else (i.tipo ? g(d).tipos : g(d).valores).push(i.importado === i.local ? i.local : `${i.importado} as ${i.local}`);
  }
  for (const [d, e] of extra) { const x = g(d); x.valores.push(...e.valores); x.tipos.push(...e.tipos); }
  const lineas = [];
  for (const [d, x] of grupos) {
    if (x.espacio) lineas.push(`import * as ${x.espacio} from '${d}';`);
    const v = [...new Set(x.valores)].sort(), t = [...new Set(x.tipos)].filter(n => !v.includes(n)).sort();
    if (x.defecto) lineas.push(`import ${x.defecto}${v.length ? `, { ${v.join(', ')} }` : ''} from '${d}';`);
    else if (v.length) lineas.push(`import { ${v.join(', ')}${t.length ? ', ' + t.map(n => 'type ' + n).join(', ') : ''} } from '${d}';`);
    if (t.length && (x.defecto || !v.length)) lineas.push(`import type { ${t.join(', ')} } from '${d}';`);
  }
  return lineas.join('\n');
}
const archivoDe = d => d === 'C' ? F_COMP : d === 'comun' ? F_COMUN : d === 'tipos' ? F_TIPOS : path.join(DIR_CAPAS, d + '.ts');
// nombres que viven en otros archivos nuevos (unidades exportadas y clases de capa)
function extraDe(ids, archivo) {
  const extra = new Map();
  const dir = path.dirname(archivo);
  const add = (dest, n, tipo) => {
    if (archivoDe(dest) === archivo) return;
    let r = path.relative(dir, archivoDe(dest)).replace(/\\/g, '/').replace(/\.ts$/, '');
    if (!r.startsWith('.')) r = './' + r;
    if (!extra.has(r)) extra.set(r, { valores: [], tipos: [] });
    extra.get(r)[tipo ? 'tipos' : 'valores'].push(n);
  };
  for (const u of unidades) for (const n of u.nombres) if (ids.has(n) && u.dueno !== 'C') add(u.dueno, n, u.esTipo);
  return { extra, add };
}

// ───────── archivos de capa ─────────
const salida = new Map();
const exportadas = new Set(unidades.filter(u => u.dueno !== 'C').flatMap(u => {
  // se exporta si alguien de otro archivo la usa
  const fuera = miembros.some(m => m.dueno !== u.dueno && u.nombres.some(n => m.ids.has(n)) || (m.delegado && u.nombres.some(n => m.idsFirma.has(n)) && u.dueno !== 'C')) ||
    unidades.some(w => w !== u && w.dueno !== u.dueno && u.nombres.some(n => w.ids.has(n)));
  return fuera || u.dueno === 'comun' || u.dueno === 'tipos' ? [u] : [];
}));
const textoUnidad = u => {
  let t = texto.slice(u.ini, u.fin).replace(/^\n+/, '');
  if (exportadas.has(u) && !/^\s*(\/\*\*[\s\S]*?\*\/\s*)?export /.test(t)) {
    t = t.replace(/^((?:\s*\/\*\*[\s\S]*?\*\/|\s*\/\/[^\n]*)*\s*)(const|function|interface|type|class|let) /, '$1export $2 ');
  }
  return t;
};
const ENCAB = '// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.\n';
for (const cfg of CONFIG) {
  const archivo = archivoDe(cfg.archivo);
  const ms = miembros.filter(m => m.dueno === cfg.archivo);
  const cuerpo = ms.map(m => {
    let t = aplicar(m.ini, m.fin, editsPorMiembro.get(m));
    if (externos.has(m.nombre) || m.delegado) t = quitarPrivado(t);
    return t;
  }).join('');
  const us = unidades.filter(u => u.dueno === cfg.archivo);
  const usados = [...usosC.get(cfg.archivo)].sort();
  const entorno = `Entorno${cfg.clase.replace(/^Capa/, '')}`;
  const ids = new Set([...ms.flatMap(m => [...m.ids]), ...us.flatMap(u => [...u.ids])]);
  const { extra, add } = extraDe(ids, archivo);
  for (const otra of CONFIG) if (usados.includes(otra.prop)) add(otra.archivo, otra.clase, true);
  const rel = path.relative(DIR_CAPAS, F_COMP).replace(/\\/g, '/').replace(/\.ts$/, '');
  if (!extra.has(rel)) extra.set(rel, { valores: [], tipos: [] });
  extra.get(rel).tipos.push('Mapa3dComponent');
  const imps = bloqueImportaciones(ids, archivo, extra);
  const s = ENCAB + imps + '\n\n' + us.map(textoUnidad).join('\n') + (us.length ? '\n\n' : '') +
    `/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */\n` +
    `export type ${entorno} = Pick<Mapa3dComponent,\n  ${usados.length ? usados.map(n => `'${n}'`).join(' | ').replace(/(.{1,118})( \| |$)/g, '$1$2\n  ').trimEnd() : 'never'}>;\n\n` +
    `/**\n * T19 · ${cfg.doc}\n */\nexport class ${cfg.clase} {\n  constructor(private readonly c: ${entorno}) {}\n` + cuerpo + '\n}\n';
  salida.set(archivo, s.replace(/\n{3,}/g, '\n\n'));
}
// comun.ts y tipos.ts: se rehacen con lo que ya tenían más lo nuevo
for (const [dest, titulo] of [['comun', 'Valores y funciones que comparten varias capas del mapa 3D (y el componente).'], ['tipos', 'Tipos que comparten varias capas del mapa 3D (y el componente).']]) {
  const us = unidades.filter(u => u.dueno === dest);
  if (!us.length) continue;
  const archivo = archivoDe(dest);
  const previo = leer(archivo);
  const ids = new Set(us.flatMap(u => [...u.ids]));
  const { extra } = extraDe(ids, archivo);
  const nuevo = us.map(textoUnidad).join('\n');
  if (previo) {
    // ya existía (pasada anterior con --solo): sus importaciones se rehacen al final con un pase de limpieza aparte
    salida.set(archivo, previo.trimEnd() + '\n\n' + nuevo + '\n');
    avisar(`${path.basename(archivo)} ya existía: revisar importaciones`);
  } else {
    salida.set(archivo, ENCAB + `// ${titulo}\n` + bloqueImportaciones(ids, archivo, extra) + '\n\n' + nuevo + '\n');
  }
}

// ───────── el componente ─────────
const editsC = [];
for (const m of miembros) {
  if (m.dueno === 'C') {
    let t = aplicar(m.ini, m.fin, editsPorMiembro.get(m));
    if (deCapasEnC.has(m.nombre)) t = quitarPrivado(t);
    editsC.push({ ini: m.ini, fin: m.fin, txt: t });
  } else if (m.delegado) {
    const n = m.nodo;
    const prop = CAPA.get(m.dueno).prop;
    const params = n.parameters.map((p, i) => ts.isIdentifier(p.name) ? p : null);
    const firma = n.parameters.map((p, i) => ts.isIdentifier(p.name) ? p.getText(sf) : `p${i}${p.questionToken || p.initializer ? '?' : ''}: ${p.type ? p.type.getText(sf) : 'any'}`).join(', ');
    const pasar = n.parameters.map((p, i) => (p.dotDotDotToken ? '...' : '') + (ts.isIdentifier(p.name) ? p.name.text : `p${i}`)).join(', ');
    const mods = (ts.getModifiers(n) || []).filter(x => x.kind === ts.SyntaxKind.AsyncKeyword).length ? '' : '';
    const tp = n.typeParameters ? `<${n.typeParameters.map(x => x.getText(sf)).join(', ')}>` : '';
    const ret = n.type ? `: ${n.type.getText(sf)}` : '';
    const nombre = n.name.getText(sf);
    editsC.push({ ini: m.ini, fin: m.fin, txt: `\n  ${mods}${nombre}${tp}(${firma})${ret} { return this.${prop}.${nombre}(${pasar}); }` });
    void params;
  } else {
    editsC.push({ ini: m.ini, fin: m.fin, txt: '' });
  }
}
// unidades que se fueron
for (const u of unidades) if (u.dueno !== 'C') editsC.push({ ini: u.ini, fin: u.fin, txt: '' });
// las capas, al final de la clase
const finClase = clase.members.end;
const decl = '\n\n  // ───────── T19: cada capa en su módulo (src/app/features/mapa3d/capas/). Se crean al final: sus campos pueden leer los del\n' +
  '  // componente, ya iniciados. Lo que cada capa usa del componente está en su `Entorno…`.\n' +
  CONFIG.map(c => `  readonly ${c.prop}: ${c.clase} = new ${c.clase}(this);`).join('\n');
editsC.push({ ini: finClase, fin: finClase, txt: decl });
// importaciones del componente: se rehacen enteras con lo que queda en uso
const primerSt = sf.statements.find(s => !ts.isImportDeclaration(s));
const finImports = primerSt.getFullStart();
const bloqueC = (() => {
  // se arma después de aplicar el resto, para ver qué identificadores quedan
  return null;
})();
void bloqueC;
editsC.sort((a, b) => a.ini - b.ini);
let cuerpoC = '', p = finImports;
for (const e of editsC) { if (e.ini < p) throw new Error('ediciones solapadas en el componente'); cuerpoC += texto.slice(p, e.ini) + e.txt; p = e.fin; }
cuerpoC += texto.slice(p);
const sfC = ts.createSourceFile('x.ts', cuerpoC, ts.ScriptTarget.Latest, true);
const idsC = identificadores(sfC);
const { extra: extraC, add: addC } = extraDe(idsC, F_COMP);
for (const c of CONFIG) addC(c.archivo, c.clase, false);
const efectos = importaciones.filter(i => i.efecto).map(i => i.txt).join('\n');
// T6/F2: al salir, soltarReferencias ponía en null todo objeto del componente. Los campos que se fueron a una capa se
// sueltan igual, dentro de su capa; la capa misma y su `c` se quedan (lo que siga corriendo tras salir no tropieza con null).
{
  const viejo = `  private soltarReferencias(): void {
    const yo = this as unknown as Record<string, unknown>;
    for (const k of Object.keys(yo)) {
      const v = yo[k];
      if (v !== null && typeof v === 'object') yo[k] = null;
    }
  }`;
  const nuevo = `  private soltarReferencias(): void {
    const capas = new Set<unknown>([${CONFIG.map(c => `this.${c.prop}`).join(', ')}]);
    const soltar = (o: object, salvo: Set<unknown>) => {
      const r = o as Record<string, unknown>;
      for (const k of Object.keys(r)) {
        const v = r[k];
        if (v !== null && typeof v === 'object' && !salvo.has(v)) r[k] = null;
      }
    };
    // T19: los objetos de cada capa se sueltan dentro de ella (antes eran campos del componente); la capa y su \`c\` se quedan
    for (const capa of capas) soltar(capa as object, new Set<unknown>([this]));
    soltar(this, capas);
  }`;
  if (!cuerpoC.includes(viejo)) throw new Error('no encontré soltarReferencias tal cual');
  cuerpoC = cuerpoC.replace(viejo, () => nuevo);
}
const nuevoComp = bloqueImportaciones(idsC, F_COMP, extraC) + (efectos ? '\n' + efectos : '') + '\n' + cuerpoC.replace(/^\n*/, '\n');
salida.set(F_COMP, nuevoComp.replace(/\n{3,}/g, '\n\n'));

// ───────── informe ─────────
const n = d => miembros.filter(m => m.dueno === d);
console.log('capa'.padEnd(16), 'métodos', 'campos', 'delegados', 'usa del componente');
for (const c of CONFIG) console.log(c.archivo.padEnd(16), String(n(c.archivo).filter(m => m.tipo !== 'campo').length).padStart(7), String(n(c.archivo).filter(m => m.tipo === 'campo').length).padStart(6), String(n(c.archivo).filter(m => m.delegado).length).padStart(9), usosC.get(c.archivo).size);
console.log('unidades:', Object.entries(unidades.reduce((a, u) => (a[u.dueno] = (a[u.dueno] || 0) + 1, a), {})).map(x => x.join('=')).join(' '));
console.log('componente:', texto.split('\n').length, '->', nuevoComp.split('\n').length, 'líneas');
if (avisos.length) { console.log(avisos.length, 'avisos:'); for (const a of [...new Set(avisos)]) console.log('  ', a); }
if (!SECO) {
  fs.mkdirSync(DIR_CAPAS, { recursive: true });
  for (const [f, s] of salida) fs.writeFileSync(f, s);
  console.log('escritos', salida.size, 'archivos');
}
