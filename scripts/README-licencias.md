# Comprobador de licencias de los mapas (T33)

RECUAPP se vende a alcaldías, así que no se paga ninguna licencia de mapas: todo dato debe ser abierto, apto para uso comercial y bien atribuido. `scripts/comprobar_licencias.mjs` revisa el manifiesto `public/data/fuentes.json` **antes de cada despliegue** y detiene el build si algo no cumple.

## Cuándo corre

- Solo, en cada `npm run build` (script `prebuild` de `package.json`). Vercel lo usa (`"buildCommand": "npm run build"` en `vercel.json`) y Cloudflare Pages también (build command `npm run build`). Si el comprobador sale con código 1, `npm` no ejecuta `ng build` y **no se despliega**.
- Está en Node sin dependencias: no necesita Python en la máquina de build.
- A mano: `node scripts/comprobar_licencias.mjs`.

## Qué hace fallar el build

1. **Fuente no apta**: licencia NC (no comercial), ND (sin derivadas) o de Google, servida desde un dominio de Google, o `"uso_comercial": false`. Pasa solo si está en `scripts/licencias-excepciones.json` (ver abajo).
2. **Falta la atribución** de una fuente con licencia CC BY, CC BY-SA, ODbL, Copernicus o Terrain Tiles: `atribucion` vacía o `credito` que no lleva a un crédito con texto.
3. **Archivo en `public/data/` sin entrada** en el manifiesto (se admiten patrones con `*`).
4. **`src/app/shared/fuentes/creditos.generado.ts` desactualizado**: su línea `huella del manifiesto: sha256:…` no coincide con el manifiesto. Se arregla con `python -I scripts/generar_creditos.py`.
5. Manifiesto mal formado: licencia que no está en `licencias`, `uso_comercial` distinto de `true`, `false` o `"desconocido"`.

Las licencias **por confirmar** (`"desconocido"`: catastro AMVA, DANE, EPM, PBOT…, pendientes de la autorización de T36) salen como **advertencia**. Cuando T36 se cierre, pasar a `--estricto` en el `prebuild` para que también fallen.

## Opciones

```
node scripts/comprobar_licencias.mjs              # comprueba; lo desconocido es advertencia
node scripts/comprobar_licencias.mjs --estricto   # lo desconocido también es fallo
node scripts/comprobar_licencias.mjs --detalle    # lista cada capa por confirmar
--manifiesto <ruta>  --excepciones <ruta>  --publico <carpeta>  --creditos <ruta>   # para pruebas
```

Prueba automatizada (EOX falla, el manifiesto actual pasa, y los demás casos): `npm run test:licencias`.

## Excepciones aprobadas

`scripts/licencias-excepciones.json` lista las fuentes no aptas que **el usuario** aprobó a sabiendas, cada una con `archivo`, `fuente` (el `nombre` exacto), `licencia`, fecha `aprobada` (AAAA-MM-DD) y `motivo`. Si cambia el archivo, el nombre o la licencia, la excepción deja de aplicar y el build falla. Una excepción que ya no coincide con nada sale como advertencia para quitarla.

Hoy hay una: el servicio **Google Maps JavaScript API** del mapa 2D (decisión del usuario del 13-dic-2026). La alternativa abierta (MapLibre + Protomaps, T28) está lista con `environment.mapa2d = 'libre'`; si se adopta, quitar la excepción.

## Al agregar o cambiar una capa

1. Agregar su entrada en `public/data/fuentes.json` (fuentes con `licencia`, `uso_comercial`, `atribucion` y `credito`).
2. `python -I scripts/generar_creditos.py` para regenerar los créditos en pantalla.
3. `node scripts/comprobar_licencias.mjs` debe decir «en regla».

`scripts/listar_fuentes.py` sigue sirviendo para ver el resumen completo del manifiesto (incluida la lista de lo no apto y lo por confirmar).
