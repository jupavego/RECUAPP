// T19b · ¿El código nombra algún sitio de Girardota? Busca, sin distinguir mayúsculas ni tildes, cada nombre de la capa de
// puntos (data/mapa/puntos/49.json) y de sitios-49.json, y las palabras propias de esos nombres (Comfama, Trapiche, Inder...),
// en equipamientos.ts, mapa3d.component.ts y los módulos de utils/espacio-publico. Solo cuenta el código: los comentarios se
// quitan antes de buscar (allí se cuenta, como documentación, sobre qué lugar se hizo un modelo).
// Uso: node entregables/linea-base-mapas/t19b-sitios/comprobar_nombres.mjs   (sale con 1 si encuentra algo en el código)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../../', import.meta.url));
const leer = r => readFileSync(join(raiz, r), 'utf8');
const plano = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const puntos = JSON.parse(leer('public/data/mapa/puntos/49.json')).puntos.map(p => p.n);
const sitios = JSON.parse(leer('public/data/mapa3d/sitios-49.json'));
const nombres = new Set([...puntos, ...sitios.sitios.map(s => s.nombre), ...sitios.fusiones.flatMap(f => [f.punto, f.sitio]),
  ...sitios.partes.flatMap(p => [p.punto, p.sitio])].map(plano));
// palabras propias (no genéricas) que salen en esos nombres
const propias = ['comfama', 'confama', 'trapiche', 'inder', 'aurelio', 'santa ana', 'innova', 'pedrito', 'san rafael', 'rosario',
  'i. e. colombia', 'senor caido', 'agroverde', 'metropolitano', 'la manga', 'radio alternativa', 'calle 5b'];
const palabra = p => new RegExp(`(^|[^a-z])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`);
// nombres de puntos que son el nombre común de un tipo de lugar (los usa el catálogo como etiqueta), no un lugar de Girardota
const GENERICOS = new Set(['pista de patinaje', 'pista de bicicros', 'petroglifos', 'parque principal', 'plaza de mercado']);
// lo que queda fuera de T19b, a propósito: no son equipamientos (ver README)
const FUERA = { 'san esteban': 'vereda (la niebla de mapa3d.component)', 'trapiche': 'nombre del archivo trafico-trapiche-<id>.json' };

const archivos = ['src/app/features/mapa3d/utils/equipamientos.ts', 'src/app/features/mapa3d/pages/mapa3d/mapa3d.component.ts',
  ...readdirSync(join(raiz, 'src/app/features/mapa3d/utils/espacio-publico')).map(f => `src/app/features/mapa3d/utils/espacio-publico/${f}`),
  // T19: lo que era del componente ahora está repartido en capas/
  ...(existsSync(join(raiz, 'src/app/features/mapa3d/capas')) ? readdirSync(join(raiz, 'src/app/features/mapa3d/capas')).map(f => `src/app/features/mapa3d/capas/${f}`) : [])];
// sin comentarios /* */ ni // (cuidando no cortar las URL de las cadenas)
const sinComentarios = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

let fallos = 0;
for (const a of archivos) {
  const codigo = plano(sinComentarios(leer(a))), todo = plano(leer(a));
  const halla = [...new Set([...nombres].filter(n => n.length > 3 && !GENERICOS.has(n) && (codigo.includes(`'${n}'`) || codigo.includes(`"${n}"`)))
    .concat(propias.filter(p => palabra(p).test(codigo))))];
  const fuera = halla.filter(n => FUERA[n]), enCodigo = halla.filter(n => !FUERA[n]);
  const enComentarios = propias.filter(p => palabra(p).test(todo) && !palabra(p).test(codigo));
  fallos += enCodigo.length;
  console.log(`${enCodigo.length ? '✗' : '✓'} ${a}: ${enCodigo.length ? 'nombra ' + enCodigo.join(', ') : 'no nombra sitios'}`
    + (fuera.length ? `  (fuera de T19b: ${fuera.map(n => `${n} = ${FUERA[n]}`).join('; ')})` : '')
    + (enComentarios.length ? `  (en comentarios: ${enComentarios.join(', ')})` : ''));
}
process.exit(fallos ? 1 : 0);
