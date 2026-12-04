/**
 * Prefijo de las rutas de la app en el navegador.
 *
 * En recuaapp.com la edición de Girardota vive en /girardota (vercel.json redirige allí la raíz y
 * los enlaces viejos). Los archivos estáticos (/img, /data, /propuestas, los .js del build)
 * siguen en la raíz: <base href="/"> no cambia y solo el router usa este prefijo (APP_BASE_HREF).
 *
 * Se decide al cargar según la URL, así que localhost:4200/mapa3d y localhost:4200/girardota/mapa3d
 * funcionan las dos, y también recuaapp.pages.dev con o sin el prefijo.
 */
export const PREFIJO_EDICION = '/girardota';

export function baseDeLaRuta(): string {
  const p = typeof location === 'undefined' ? '/' : location.pathname;
  return p === PREFIJO_EDICION || p.startsWith(PREFIJO_EDICION + '/') ? PREFIJO_EDICION + '/' : '/';
}
