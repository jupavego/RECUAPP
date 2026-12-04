# Plan B: copia del sitio en Cloudflare Pages

Si Vercel se cae, el sitio sigue en pie desde Cloudflare Pages.

## Estado actual (4-dic-2026)

- **Copia en línea: https://recuaapp.pages.dev** — proyecto `recuaapp` en la cuenta de Cloudflare de recuaapp@gmail.com, **conectado a GitHub** (`jupavego/RECUAPP`, rama `main`; build `npm run build`, salida `dist/recuapp/browser`, `NODE_VERSION=24`). Se publica solo en cada push, igual que Vercel.
- Comprobado: rutas de la app, cabeceras de seguridad, archivos de datos, mapa 3D y contador de visitas (Supabase responde desde la copia).
- **Google Maps:** resuelto. La clave es del proyecto `recuapp-516717` (cuenta recuaapp@gmail.com), solo Maps JavaScript API y solo `recuapp.vercel.app`, `recuaapp.pages.dev` y `localhost:4200`. Mapa 2D comprobado en la copia.
- **Pendiente:** Supabase Auth (añadir `https://recuaapp.pages.dev/**` a Redirect URLs). Turnstile no aplica: en producción no tiene clave.
- Se eligió `recuaapp` (doble «a», como la cuenta) porque `recuapp.pages.dev` es de otra persona. Los proyectos de prueba `recuapp` (recuapp-6ca) y `recuapp-respaldo` se borraron el 4-dic.

### Subida a mano (solo si falla la conexión con GitHub)

1. `npm run build`
2. Comprimir `dist/recuapp/browser` **con rutas de barra normal**. No usar `Compress-Archive` de Windows PowerShell 5.1: guarda `data\poblacion\...` con barra invertida y Cloudflare deja rotos todos los archivos que van dentro de carpetas. Sirve el script de Python con `zipfile` (rutas con `/`), o arrastrar la **carpeta** en lugar del zip.
3. Cloudflare → Workers & Pages → `recuapp` → **Create deployment** → Production → subir → Deploy site.

Para que se actualice sola hay que crear un proyecto nuevo conectado a GitHub (ver paso 1): un proyecto de subida directa no se puede pasar a Git. La autorización de GitHub debe hacerse con la cuenta **jupavego**, dueña del repositorio.

## Cambio automático con recuaapp.com (activo desde 4-dic-2026)

Estado: los servidores de nombres ya son de Cloudflare. El Worker `recuaapp-frente` atiende la ruta `*recuaapp.com/*` en modo **fail open**: si el propio Worker falla, la visita pasa directo a Vercel por el registro A. Los registros están en «Proxied», el SSL en «Full» y el certificado universal está activo. Para comprobarlo:

```
curl -sI https://recuaapp.com/ | grep x-recuapp-origen                               # vercel
curl -sI https://recuaapp.com/ -H "x-recuapp-forzar: pages" | grep x-recuapp-origen   # pages
```

Historial de la puesta en marcha:

- El DNS de `recuaapp.com` pasa a Cloudflare: zona en la cuenta recuaapp@gmail.com, servidores `albert.ns.cloudflare.com` y `hazel.ns.cloudflare.com`, que se ponen en Dynadot. El dominio sigue registrado en Dynadot.
- Registros: A `@` → `216.198.79.1` y CNAME `www` → `8c5e6a8ff3f65898.vercel-dns-017.com`. Quedaron en «DNS only» mientras se cambian los servidores, así que el sitio sigue igual.
- Después: el Worker `infra/cloudflare-worker/respaldo.js` va delante de `recuaapp.com/*` y `www.recuaapp.com/*`, con los registros en «Proxied». Pide cada página a `recuapp.vercel.app`; si da 5xx o no contesta en 8 s, la pide a `recuaapp.pages.dev`. También manda `www` a `recuaapp.com`. Se prueba con la cabecera `x-recuapp-forzar: pages`, y la respuesta dice de dónde vino en `x-recuapp-origen`.

## Qué ya está en el repositorio

- **`public/_headers`**: las mismas cabeceras de seguridad (CSP, HSTS, etc.) de `vercel.json`, en el formato de Cloudflare. **No se edita a mano**: lo genera `scripts/generar_headers_cloudflare.mjs` antes de cada `npm run build` (script `prebuild`). Si cambias la CSP, cámbiala en `vercel.json`.
- **Rutas de la aplicación** (`/mapa`, `/interactuemos/...`): Cloudflare Pages las manda a `index.html` por sí solo mientras no exista un `404.html` en la raíz. Ojo: una regla `/* /index.html 200` en Cloudflare se ignora con un aviso de bucle infinito.
- **`/girardota`** (desde 4-dic-2026): la edición de Girardota vive en `recuaapp.com/girardota`. `vercel.json` redirige allí la raíz y las rutas viejas sin punto (`/mapa3d` → `/girardota/mapa3d`). Los archivos (`/img`, `/data`, `/propuestas`, el build) siguen en la raíz. En Cloudflare, `public/_redirects` solo redirige `/`; las rutas viejas funcionan igual porque la app acepta las dos formas (`src/app/core/base-ruta.ts`).
- Diferencia menor: Cloudflare quita la extensión `.html` (`/sistema-documental.html` redirige a `/sistema-documental`). Los dos enlaces funcionan.

## 1. Crear el proyecto en Cloudflare Pages (una sola vez, unos 10 min)

1. En dash.cloudflare.com: **Workers & Pages → Create → Pages → Connect to Git**, y elegir el repositorio de RECUAPP.
2. Configuración de compilación:
   | Campo | Valor |
   |---|---|
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `dist/recuapp/browser` |
   | Variable de entorno | `NODE_VERSION` = `24` |
3. Guardar y desplegar. Queda en `https://<nombre>.pages.dev`.

## 2. Permitir el nuevo dominio en los servicios externos

Sin esto el sitio de respaldo carga, pero fallan partes:

| Servicio | Dónde | Qué agregar | Si no se hace |
|---|---|---|---|
| Google Maps (clave prod, proyecto comeren) | Google Cloud → Credenciales → restricciones de sitios web | `https://<nombre>.pages.dev/*` y el dominio propio | El mapa 2D no carga |
| Cloudflare Turnstile | Turnstile → el widget → Hostnames | `<nombre>.pages.dev` y el dominio propio | No se puede enviar formularios con captcha |
| Supabase Auth | Authentication → URL Configuration → Redirect URLs | `https://<nombre>.pages.dev/**` y el dominio propio | Fallan los enlaces de confirmación y recuperación de cuenta |

Supabase no necesita nada más: la API acepta peticiones de cualquier origen.

## 3. Dominio propio: lo que hace que el plan B sirva de verdad

`recuapp.vercel.app` pertenece a Vercel. Si Vercel se cae, ese nombre no se puede redirigir a otro lado. Para poder cambiar de proveedor hace falta un dominio propio (por ejemplo `recuapp.co`) con el **DNS en Cloudflare, no en Vercel**:

- Normalmente apunta a Vercel (registro CNAME a `cname.vercel-dns.com`, sin proxy).
- Si Vercel cae, se cambia ese registro al proyecto `<nombre>.pages.dev` (o se añade el dominio en Pages → Custom domains). Con TTL de 1–5 min, el cambio llega en minutos.
- El cambio automático existe (Cloudflare Load Balancing, unos 5 USD al mes) pero no es necesario para empezar.

Mientras no haya dominio propio, la contingencia es avisar el enlace `<nombre>.pages.dev`.

## 4. Lo que el plan B no cubre

**Supabase** (datos e inicio de sesión) sigue siendo un solo proveedor. Si se cae, el sitio carga en cualquiera de los dos hostings, pero sin datos ni cuentas.

## Comprobación rápida de la copia

```powershell
curl.exe -sI https://<nombre>.pages.dev/mapa
```

Debe responder `200` e incluir `content-security-policy` y `strict-transport-security`.
