# Reel «Estrenamos dirección: recuaapp.com»

**Formato:** Reel / TikTok / Shorts, 1080 × 1920, 30 fps, 21,6 s. Sin voz; texto en pantalla y música.
**Auditorio:** ciudadanía de Girardota, funcionarios y periodistas locales que van pasando videos.
**Objetivo:** que recuerden la dirección nueva, **con doble a**, y entren a recorrer Girardota.

**Hilo:** cada casa de Girardota tiene su dirección; ahora RECUAPP también tiene la suya: recuaapp.com.
**Lente:** ABT con brecha de curiosidad. La pregunta «¿Y la de RECUAPP?» queda abierta un compás y la responde el dominio.

## Imagen
El fondo es el grabado «Neón · cerca» de la foto de perfil, en vertical. Se dibuja solo, en orden:
calles que crecen desde el parque principal → casas que se encienden → curvas de nivel y quebradas.
Al final, los anillos del logo caen sobre el parque y el grabado se abre a su alrededor.
Todas las líneas son datos reales del mapa 3D: calzada, huellas del catastro, relieve y cauces.

## Música
«Funky Summer House», de **BerryDeep**, en Pixabay (licencia de contenido de Pixabay; el 6-dic-2026 la página
**no** mostraba «Content ID Registered»). 122 BPM. El reel usa desde 11,98 s hasta 33,62 s de la pista,
con fundido al final. El primer bombo del drop (15,915 s de la pista) cae en el segundo 3,93 del reel.
Página: https://pixabay.com/music/funk-funky-summer-house-565437/

## Portada (primer medio segundo del video)
El MP4 abre con 0,5 s del cuadro final: «Estrenamos dirección», el logo, recuaapp.com y «CON DOBLE A» sobre el mapa
completo (`portada.jpg`, todo dentro del recorte 3:4 del perfil). Luego vuelve al principio y el mapa se dibuja. Las redes
toman el primer cuadro como miniatura, y además funciona como gancho: primero el resultado, después el proceso. La
portada también va incrustada como carátula del MP4. La música arranca 0,5 s antes (11,48 s de la pista), así que **los
tiempos del video son los de esta tabla + 0,5 s**: el drop cae en el segundo 4,43 del video y el video dura 22,2 s.

## Escenas (amarradas a los compases; 1 compás = 1,967 s; tiempos del reel sin la portada)

| Reel | Compás | Pantalla | Arriba (texto) | Sonido |
|---|---|---|---|---|
| 0,0–3,9 | 1–2 | Fondo vacío; las primeras calles nacen en el parque, despacio | **Girardota, calle por calle.** | Intro de la pista |
| 3,9 | 3 | **Drop**: las calles se disparan hacia los bordes; el mapa late con cada bombo | (sigue) | Entra el bajo |
| 5,9–9,8 | 3–5 | Se encienden las casas en oleadas; luego curvas de nivel y quebradas | **Cada casa tiene su dirección.** | |
| 9,8–11,8 | 5–6 | El mapa completo | **¿Y la de RECUAPP?** | |
| 11,8 | 6 | Los anillos se dibujan sobre el parque; el grabado se abre alrededor | (sigue) | |
| 12,8 | 6 | Aparece «RECUAPP» | | |
| 13,8–15,1 | 7 | **recuaapp.com** se escribe letra a letra, a semicorcheas; «aa» en lima | | |
| 15,7 | 8 | Sale **CON DOBLE A** y las dos aes laten tres veces | | |
| 17,7 | 9 | El dominio encoge y se escribe **/girardota** (el mapa deja de latir: compás de respiro) | **Recorre Girardota en 3D** | Respiro de la pista |
| 19,7–21,6 | 10–11 | Vuelve el drop: destello del grabado; cierre en el cuadro completo | (sigue) | Fundido final |

## Veracidad
- recuaapp.com es de RECUAPP desde el 4-dic-2026 y la app vive en recuaapp.com/girardota.
- **recuapp.com, con una sola «a», es de otra persona.** Por eso el reel insiste en la doble a.
- Las líneas del fondo son las calles, casas, relieve y quebradas reales del casco de Girardota, alrededor del parque principal.
- «Cada casa tiene su dirección» es una afirmación general (nomenclatura urbana); el mapa no muestra las direcciones.

## Texto para la publicación
Primera línea (8 palabras o menos):

> Estrenamos dirección: recuaapp.com 🏡
>
> Con doble a: recu-a-app.
> Ahí está Girardota en 3D, calle por calle y casa por casa: el parque, la catedral, el mercado y sus veredas.
>
> 👉 Recórrela en recuaapp.com/girardota (enlace en la bio)
>
> Música: «Funky Summer House», de BerryDeep (Pixabay).
>
> #GirardotaEn3D #Girardota #RECUAPP

Antes de publicar: poner recuaapp.com/girardota en la bio. Los teasers de `instagram-teasers/posts.html` todavía
enlazan a recuapp.vercel.app/mapa3d.

## Archivos
- `datos_reel.py`: trazos del grabado con su tiempo y guion → `reel-datos.json`.
- `reel.html`: el reel dibujado en un canvas. Con `grabar_reel.py servir` se ve en http://127.0.0.1:9981/reel.html con música.
- `grabar_reel.py`: audio, cuadros de revisión, grabación cuadro a cuadro y montaje (pasos pesados por la cola de TRADINGBOT).
- `RECUAPP-reel-dominio.mp4` (redes) y `RECUAPP-reel-dominio-whatsapp.mp4` (liviano).
