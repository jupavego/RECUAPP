/**
 * Secciones del sitio que dan puntos en «Recorre RECUAPP» (supabase/migrations/021).
 * Cada una cuenta cuando la persona se desplaza hasta pasar la mitad de su elemento, o la fracción
 * de `umbral` si la sección es muy larga (la biblioteca abierta mide unos 11.800 px).
 * Los códigos deben existir como referencias de tipo 'seccion' en la base: mantener las dos listas iguales.
 *
 * El selector apunta al contenido de la sección; en las que se abren y cierran (documentos,
 * biblioteca, catálogo) apunta al cuerpo, que solo existe abierto: así cuenta leerla, no pasar por encima.
 */
export const SECCIONES_JUEGO: { codigo: string; selector: string; umbral?: number }[] = [
  { codigo: 'inicio',        selector: '#sec-inicio' },
  { codigo: 'mapa3d',        selector: '#sec-mapa3d' },
  { codigo: 'mapa',          selector: '#sec-mapa' },
  { codigo: 'plan',          selector: '#sec-plan' },
  { codigo: 'responsables',  selector: '#responsables' },
  { codigo: 'nosotros',      selector: 'app-quienes-somos > app-home' },
  { codigo: 'documentos',    selector: '#doc-cuerpo' },
  { codigo: 'biblioteca',    selector: '#bib-cuerpo app-biblioteca', umbral: 0.25 },
  { codigo: 'catalogo',      selector: 'app-catalogo-edificios' },
  { codigo: 'interactuemos', selector: 'app-interactuemos' },
  { codigo: 'foros',         selector: 'app-foros' },
  { codigo: 'actividades',   selector: 'app-actividades' },
];

/** Caja de un elemento; si es un elemento en línea sin alto (un componente sin display), la de sus hijos. */
function caja(el: Element): { top: number; height: number } {
  const r = el.getBoundingClientRect();
  if (r.height > 0 || !el.children.length) return { top: r.top, height: r.height };
  let top = Infinity, bottom = -Infinity;
  for (const c of Array.from(el.children)) {
    const k = c.getBoundingClientRect();
    if (k.height <= 0) continue;
    top = Math.min(top, k.top);
    bottom = Math.max(bottom, k.bottom);
  }
  return top === Infinity ? { top: r.top, height: 0 } : { top, height: bottom - top };
}

/** ¿El borde inferior de la pantalla ya pasó esa fracción del elemento (por defecto, la mitad)? */
export function pasoLaMitad(el: Element, fraccion = 0.5): boolean {
  const { top, height } = caja(el);
  return height > 0 && window.innerHeight - top >= height * fraccion;
}
