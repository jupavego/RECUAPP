# F2 · Memoria estable del mapa 3D (T5, T6, T7)

Medido el 2026-12-13 en este PC (Chromium 1148 sin interfaz, 1600×900, GPU por ANGLE/D3D11), contra compilaciones de
desarrollo servidas aparte: `antes` = `main` en 67b70d82, `después` = esta rama. Todo por la cola de TRADINGBOT, una
corrida a la vez.

## Cifras

Memoria JS = `Runtime.getHeapUsage` (lo mismo que `performance.memory.usedJSHeapSize`, sin redondeo) **después de forzar
la recolección de basura**. Chromium = memoria privada de todo el árbol de procesos (incluye GPU y búferes de las
geometrías, que no están en el heap JS). Fuga = mapa en reposo en la vuelta *n* menos en la vuelta *n−1* (ida a
`/interactuemos` y vuelta, sin recargar la página).

| Métrica | Antes | Después | Meta |
|---|---|---|---|
| **Fuga por vuelta**, memoria JS (vueltas 1 · 2 · 3) | +137,6 · +0,7 · +0,2 MB | **+13,4 · −0,2 · −0,2 MB** | 50 MB |
| Fuga por vuelta, Chromium | +973 · +285 · +29 MB | **+124 · −12 · +71 MB** | — |
| Con el mapa abierto tras ir y volver (mapa-4): JS / Chromium | 294 MB / 3.753 MB | **168 MB / 2.478 MB** | — |
| Fuera del mapa (fuera-3): JS / Chromium | 154 MB / 2.407 MB | **28 MB / 919 MB** | — |
| Mapas 3D vivos con el mapa abierto tras una vuelta | 2 escenas, 2 contextos WebGL | 1 escena, 1 contexto (+ un cascarón vacío) | 1 |
| Pico de Chromium en la corrida | 4.422 MB | **3.236 MB** | — |
| **Reposo** (20 s tras cargar), memoria JS sin forzar recolección | 256 MB | 252 MB | 350 MB |
| Reposo, memoria JS tras recolectar | 155 MB | 155 MB | — |
| Reposo, Chromium | 2.466 MB | 2.295 MB | — |

Detalle por estado (con conteo de objetos vivos por clase: componente, escenas, geometrías, materiales, texturas, mallas,
lienzos, contextos WebGL): [`antes.json`](antes.json) y [`despues.json`](despues.json).

**Sobre las cifras de la auditoría** (719 → 1.410 → 1.737 MB, reposo 720 MB): se leyeron con `usedJSHeapSize` sin forzar
la recolección, y casi todo era basura que el recolector aún no había pasado. Con recolección forzada el mapa ocupa 155 MB
de JS. La fuga real era de una escena completa (138 MB de JS y ~1 GB de Chromium, sobre todo el segundo contexto
WebGL). No crecía sin fin: era una sola escena vieja a la vez. La meta de `reposo` (350 MB) ya se cumplía con este método
y F2 no la mueve: bajar el reposo es trabajo de F3/F4 (teselas, perfil ligero), no de liberar al salir.

## T5 · Quién retenía el mapa

Instantánea del heap fuera del mapa ([`retenedores.mjs`](retenedores.mjs), que trata bien las entradas de WeakMap: una
entrada solo vive si su clave *y* su tabla viven). La única cadena fuerte hasta el componente era:

```
Router › navigationTransitions › lastSuccessfulNavigation › abort (cierre)
  › overallTransitionState › guards › canDeactivateChecks[0] › CanDeactivate.component = InicioComponent
  › destroy (DestroyRef) › _lView › … › Mapa3dComponent
```

El enrutador de Angular 20.3 guarda la última navegación exitosa, y en ella una copia de la anterior
(`previousNavigation`). Cada una arrastra el estado de su transición, que incluye el componente de la página que se dejó.
Así la página del recorrido (`InicioComponent`) y con ella el mapa 3D completo (escena, 6.174 mallas, renderizador y su
contexto WebGL) seguían vivos hasta dos navegaciones después. Al volver al mapa convivían dos escenas. Cortando ese
eslabón el componente queda sin retenedor fuerte. No había listeners, observadores, rAF ni workers colgados.

(La primera cadena que sale en la instantánea pasa por el registro de depuración de inyección de Angular,
`frameworkDIDebugData`, que solo existe en desarrollo. Es un ciclo de WeakMaps que el recolector sí suelta.)

## T6 · Qué cambió en `mapa3d.component.ts`

- `liberar()` ahora recorre la escena (y la avioneta) con `liberarArbol()`. Suelta cada geometría, material y textura
  (también las de los `uniforms` de los ShaderMaterial), una vez aunque se compartan. Antes quedaban fuera las teselas,
  los árboles, la calzada, los edificios, los bordes, los barrios, los ríos, los puentes y la ortofoto. Después:
  `escena.clear()`, `renderer.dispose()`, `renderer.forceContextLoss()` y se quita el lienzo.
- `soltarReferencias()`: terminada la destrucción, el componente pone en `null` todas sus referencias a objetos. Lo que el
  enrutador siga reteniendo es un cascarón de pocos kB, no la escena. No se tocan las partes internas del Router.
- Guardas `destruido` donde se seguía construyendo después de salir: tandas de fachadas y cercas (`setTimeout`), cargas
  por HTTP de barrios, flujo vehicular y redes de agua, y el inicio de la construcción si se sale durante la descarga.

**Lo que queda** (+13 MB en la primera vuelta y nada en las siguientes): el cascarón del componente retenido por el
enrutador, datos que los servicios guardan a propósito para no volver a pedirlos (`DatosJsonService`, `MapaService`,
la agenda) y 3 mallas, 12 materiales y 15 texturas pequeñas que siguen vivos fuera del mapa. Es un costo fijo de la
primera visita, no una fuga por vuelta.

## T7 · Aviso si el navegador cierra el mapa

Al recibir `webglcontextlost` (salvo cuando lo provoca la propia salida del mapa) se detiene el bucle de dibujo. Se
muestra al centro, sobre un velo y con el estilo de los avisos del mapa, «El mapa se cerró por falta de memoria», con el
botón «Volver a cargar» (recarga la página). Es `role="alertdialog"` con título y descripción enlazados, y el foco va
al botón.

Prueba ([`probar_contexto_perdido.py`](probar_contexto_perdido.py)): fuerza `WEBGL_lose_context.loseContext()`. El aviso
aparece; ningún cuadro se dibuja después; el rol, el texto y el foco son los esperados, y el botón recarga la página.
Resultado `ok: true`. Captura: [`t7-contexto-perdido.png`](t7-contexto-perdido.png).

## Aspecto

[`capturas-antes/`](capturas-antes) y [`capturas-despues/`](capturas-despues) son las vistas 3d-01 y 3d-08 de
`scripts/linea_base/camaras.json`, capturadas con `capturar.py` contra cada compilación. Píxeles que difieren en más de
16 niveles: 1,17 % en 3d-01 (las nubes y la niebla, que están animadas) y 0,08 % en 3d-08. El mapa se ve igual.

## Repetir

1. `ng build --configuration development --output-path dist/<nombre>` por la cola (`--min-ram-mb 2500`), y servir
   `dist/<nombre>/browser` con un servidor estático que devuelva `index.html` en las rutas de Angular, en un puerto que no
   sea el 4200.
2. Por la cola, `--min-ram-mb 3500`, con el venv de `scripts/linea_base` (playwright 1.49.1 + psutil):
   `python -I medir_memoria.py --url http://localhost:<puerto> --salida <archivo>.json`
   (`--instantanea fuera-1` guarda además el heap en ese estado; se analiza con
   `node --max-old-space-size=2400 retenedores.mjs fuera-1.heapsnapshot Mapa3dComponent 1`, también por la cola).
3. `python -I probar_contexto_perdido.py --url http://localhost:<puerto>` para T7.
