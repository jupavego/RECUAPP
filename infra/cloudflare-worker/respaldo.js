/**
 * Worker de Cloudflare delante de recuaapp.com: sirve el sitio desde Vercel y, si Vercel falla,
 * desde la copia en Cloudflare Pages. El visitante no ve la diferencia: la dirección sigue siendo
 * recuaapp.com.
 *
 * Despliegue: Cloudflare → Workers & Pages → Create → Worker «recuaapp-frente» → pegar este archivo
 * → Deploy. Luego, en el Worker: Settings → Domains & Routes → Add → Route
 * `recuaapp.com/*` y `www.recuaapp.com/*` (zona recuaapp.com). Las rutas solo actúan si los
 * registros DNS de recuaapp.com y www están en «Proxied» (nube naranja).
 *
 * Prueba del respaldo sin tumbar Vercel: enviar la cabecera `x-recuapp-forzar: pages`, p. ej.
 *   curl -sI https://recuaapp.com/girardota -H "x-recuapp-forzar: pages"
 * La respuesta trae `x-recuapp-origen: vercel` o `pages` para saber de dónde vino.
 */

const PRINCIPAL = 'recuapp.vercel.app';
const RESPALDO = 'recuaapp.pages.dev';
const DOMINIO = 'recuaapp.com';
const ESPERA_MS = 8000; // si Vercel no contesta en este tiempo, se usa el respaldo

export default {
  async fetch(request) {
    const url = new URL(request.url);

    // Una sola dirección: www.recuaapp.com → recuaapp.com (misma ruta y parámetros).
    if (url.hostname === 'www.' + DOMINIO) {
      url.hostname = DOMINIO;
      return Response.redirect(url.toString(), 301);
    }

    // Zona aproximada del visitante (país, departamento, ciudad) según Cloudflare. La IP no se lee, no se
    // guarda ni se devuelve: solo estos tres textos, que la app envía con las estadísticas (migración 031).
    if (url.pathname === '/_zona' && request.method === 'GET') {
      const cf = request.cf || {};
      return new Response(JSON.stringify({ pais: cf.country || null, region: cf.region || null, ciudad: cf.city || null }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    const forzar = request.headers.get('x-recuapp-forzar');
    // El cuerpo de un POST solo se puede leer una vez: se guarda para poder repetirlo en el respaldo.
    const cuerpo = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer();

    if (forzar !== 'pages') {
      try {
        const r = await pedir(request, url, PRINCIPAL, cuerpo, ESPERA_MS);
        // 5xx = Vercel caído o con fallas; se intenta el respaldo. 4xx son respuestas válidas del sitio.
        if (r.status < 500) return ajustar(r, url, 'vercel');
      } catch {
        // Sin respuesta o tiempo agotado: se pasa al respaldo.
      }
    }

    try {
      const r = await pedir(request, url, RESPALDO, cuerpo, ESPERA_MS);
      return ajustar(r, url, 'pages');
    } catch {
      return new Response('RECUAPP no está disponible en este momento. Intenta de nuevo en unos minutos.', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' },
      });
    }
  },
};

async function pedir(request, url, host, cuerpo, espera) {
  const destino = new URL(url);
  destino.hostname = host;
  destino.protocol = 'https:';
  destino.port = '';
  const cabeceras = new Headers(request.headers);
  cabeceras.delete('x-recuapp-forzar');
  return fetch(destino.toString(), {
    method: request.method,
    headers: cabeceras,
    body: cuerpo,
    redirect: 'manual', // las redirecciones (p. ej. / → /girardota) se pasan al navegador
    signal: AbortSignal.timeout(espera),
  });
}

/** Las redirecciones del origen apuntan a recuaapp.com, no a vercel.app ni a pages.dev. */
function ajustar(respuesta, url, origen) {
  const r = new Response(respuesta.body, respuesta);
  const location = r.headers.get('location');
  if (location) {
    try {
      const destino = new URL(location, url);
      if (destino.hostname === PRINCIPAL || destino.hostname === RESPALDO) {
        destino.hostname = url.hostname;
        r.headers.set('location', destino.toString());
      }
    } catch {
      // Location inválida: se deja como vino.
    }
  }
  // T11: lo que llegue a /data/ sin la huella «?v=» se revalida siempre, venga de donde venga:
  // - Pages no distingue «?v=» y marca toda /data/ como immutable (un año);
  // - en Vercel la regla ya responde max-age=0, pero Cloudflare guarda en su caché los .jpg y .bin (extensiones
  //   cacheables por defecto) y el «Browser Cache TTL» de la zona reescribía la cabecera a max-age=14400 (4 h).
  // No toca nada fuera de /data/ (ni Supabase, que va por su dominio) ni lo que trae ?v= (immutable, correcto).
  if (url.pathname.startsWith('/data/') && !url.searchParams.has('v')) {
    r.headers.set('cache-control', 'public, max-age=0, must-revalidate');
  }
  r.headers.set('x-recuapp-origen', origen);
  return r;
}
