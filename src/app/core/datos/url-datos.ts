import { HttpInterceptorFn } from '@angular/common/http';
import { VERSIONES_DATOS } from './versiones-datos.generado';

/**
 * T11 · Caché permanente de los archivos de datos (public/data).
 *
 * `urlDatos('data/mapa3d/relieve-49.json')` → `'data/mapa3d/relieve-49.json?v=<huella>'`, con la huella del contenido
 * que scripts/generar_versiones_datos.mjs calcula en cada build. Las direcciones con `?v=` se sirven con
 * `Cache-Control: public, max-age=31536000, immutable` (vercel.json → public/_headers): quien vuelve no descarga ni
 * revalida nada; si un archivo cambia, cambia su huella y solo ese se vuelve a pedir.
 *
 * Las peticiones de HttpClient a data/… ya salen versionadas por `versionarDatosInterceptor`. Lo que no pasa por
 * HttpClient (new Image, GLTFLoader, fetch, MapLibre/PMTiles) debe envolver la dirección con `urlDatos(…)`.
 * Acepta 'data/x', '/data/x' o una dirección absoluta del mismo sitio; lo que no está en el manifiesto (otra carpeta,
 * otro dominio, Supabase) sale igual. Una plantilla (…/glifos/{fontstack}/{range}.pbf) usa la huella de su carpeta.
 */
export function urlDatos(url: string): string {
  if (/[?&]v=/.test(url)) return url;
  const m = /^((?:https?:\/\/[^/]+)?\/?)(data\/[^?#]*)(.*)$/.exec(url);
  if (!m) return url;
  if (m[1].startsWith('http') && typeof location !== 'undefined' && !m[1].startsWith(location.origin)) return url;
  const ruta = m[2];
  const llave = ruta.includes('{') ? ruta.slice(0, ruta.lastIndexOf('/', ruta.indexOf('{')) + 1) : decodeURI(ruta);
  const v = VERSIONES_DATOS[llave];
  if (!v) return url;
  const resto = m[3];
  return m[1] + ruta + (resto.startsWith('?') ? `?v=${v}&${resto.slice(1)}` : `?v=${v}${resto}`);
}

/** Añade la huella a toda petición GET de HttpClient a data/… (los servicios y vistas no cambian sus direcciones). */
export const versionarDatosInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next(req);
  const url = urlDatos(req.url);
  return next(url === req.url ? req : req.clone({ url }));
};
