"""Guion del segundo video: «Lo que no se ve desde la autopista» (vertical 9:16, ~95 s, una sola voz).

Perspectiva: Girardota contada por sus lugares y por la mirada de quien vive en cada uno, con datos que sorprenden
y una pregunta práctica en cada sorpresa.
Hilo: de un municipio que se cruza por la autopista sin verlo a uno que se entiende entero para decidir,
gracias a ver el territorio y el plan con sus datos encima.
Lente: anomalía → giro visual → coro de miradas → sorpresas con su pregunta (vías, tiempo) → plan → cierre.

Arco visual: a pie en la plaza (día) → rasante en la autopista → reveal del municipio entero → cuatro miradas en
primera persona → cenital de las vías → TIMELAPSE desde La Holanda (día → noche) → tele de San Andrés de noche
→ ÓRBITA 360° del casco iluminado que termina con el amanecer.
Eje de 180°: la autopista siempre fluye de izquierda (sur) a derecha (norte) en pantalla.

Mismo formato que video-alcaldes/guion.py, para reutilizar construir.py.
`toma` = ficha de cámara (skill narrar-recuapp, references/camara-mapa3d.md §6b y §13); `montaje` = corte, sonido,
subtítulo y gráficos (references/edicion.md); `fuente` documenta cada cifra.

Coordenadas (lat, lon) y alturas del relieve del mapa:
  parque 6.377512, -75.446118 (1.406 m) · catedral 6.376837, -75.445853 · peaje El Trapiche 6.399593, -75.43296
  (1.342 m; rumbo de la autopista 39° desde el este) · San Andrés (centroide) 6.40117, -75.44326 (1.461 m)
  · cima de La Holanda 6.42645, -75.4814 (2.712 m, punto más alto del municipio en el relieve) · Juan Cojo 6.33575, -75.45474 (2.560 m)
  · placa huella de El Palmar 6.3234, -75.44331 (~2.530 m; vías «mixtas» del IGAC, vias-estado-49.json estado 1).
Momentos del día: utils/ambiente.ts (amanecer, dia, atardecer, noche) mezclados con mezclarAmbiente + aplicarAmbiente.
"""

IMG = r"C:/Users/jo/Desktop/JP/RECUAPP/entregables/muestra-municipios/img/"
F = IMG + "fotos/"

VOZ = "es-CO-GonzaloNeural"
VELOCIDAD = "-2%"

ESCENAS = [
    # ── SORPRESA 1 (gancho), en primera persona: caminando por el parque
    dict(id="gancho", trans=None,
         voz="Este año pasó algo en Girardota que casi nadie notó. Por primera vez, hay más personas mayores de sesenta que niños menores de quince.",
         vis=dict(clip=True, tipo="texto", fondo=IMG + "bg-colinas.jpg", lineas=[
             ("2026", 130, "#FFFFFF"), ("MÁS MAYORES", 110, "#E0B33A"), ("DE 60", 110, "#E0B33A"),
             ("QUE NIÑOS", 110, "#99CC33")],
             pie="DANE, proyecciones de población 2018-2042"),
         toma=dict(plano="subjetivo a pie", angulo="normal (ojos a 1,6 m)", fov=65, momento="dia",
                   movimiento="primera persona caminando a 1,3 m/s por el parque, con balanceo de paso; la mirada sube lentamente hacia la catedral",
                   desde="borde sur del parque", hacia="centro del parque y la catedral", hasta="20 m más adelante",
                   duracion=10, capas="gente animada cruzando en primer plano · parque · catedral y laderas al fondo",
                   luz="día (sol 232°, 40°)", lenguaje="inmersiva",
                   motivacion="«personas»: el espectador es uno más en la plaza"),
         montaje=dict(entrada="cuadro 0 ya caminando; impacto en el cuadro 0", rotulo="contador 2026 aparece con pop en «primera vez»",
                      subtitulo="resaltar «primera vez», «sesenta», «quince»", sonido="ambiente de plaza (murmullo, pasos) bajo; música entra suave",
                      salida="corte J: el rumor de la autopista entra 0,4 s antes de la imagen siguiente"),
         fuente="05308-edad.json (DANE PPED oficial): 2026 60+ = 10.965 vs 0-14 = 10.703; primer año del cruce. 2025: 10.535 vs 10.807.",
         sfx=[("ini", "impacto", 0.0), ("notó", "golpe", 0.0), ("primera", "pop", 0.0)]),

    # ── Situación: el municipio se cruza, no se mira
    dict(id="paso", trans="slideup",
         voz="No se ve desde la autopista. Por el peaje El Trapiche pasan diecinueve mil vehículos al día. Según el modelo, nueve de cada diez van de paso.",
         vis=dict(clip=True, tipo="foto", img=F + "autopista-1.png", foco=(0.5, 0.45),
                  chip="19.000 AL DÍA · 9 DE CADA 10, DE PASO", mov="empuje",
                  pie="Conteo: ANI · Reparto: estimación del modelo"),
         toma=dict(plano="general → entero", angulo="normal-picado 10°", fov=62, momento="dia",
                   movimiento="vuelo rasante con tracking junto a los carros",
                   desde="3 km al sur del peaje, 45 m sobre la calzada, de lado", hacia="el peaje El Trapiche",
                   hasta="pasar sobre el peaje", duracion=11, capas="calzada y carros en primer plano · peaje · casco y laderas con niebla",
                   luz="día", lenguaje="narrativa",
                   motivacion="«autopista», «pasan»: la velocidad se siente en el suelo; carros de izquierda a derecha (eje 180°)"),
         montaje=dict(entrada="corte en movimiento desde el gancho", rotulo="contador 0 → 19.000 en 0,8 s con golpe; luego «9 DE CADA 10» en dorado",
                      subtitulo="resaltar «diecinueve mil» y «de paso»", sonido="rumor de tráfico debajo; whoosh al pasar sobre el peaje",
                      salida="la toma sigue subiendo: corte invisible a la grúa"),
         fuente="trafico-49.json: peaje.obs 19.268 veh/día (ANI); de_paso.medio 17.898 (93 %; rango 90–95 %).",
         sfx=[("ini", "whoosh", -0.2), ("diecinueve", "pop", 0.0), ("paso", "ding", 0.0)]),

    # ── GIRO visual: el reveal más grande de la pieza
    dict(id="entero", trans="fadewhite",
         voz="Hay cosas que solo se ven cuando se mira el municipio entero.",
         vis=dict(clip=True, tipo="foto", img=F + "f-avion-2.jpg", foco=(0.5, 0.5),
                  chip="EL MUNICIPIO ENTERO, CON SUS DATOS", mov="empuje"),
         toma=dict(plano="establecimiento / gran plano general", angulo="de normal a picado 60°", fov="38 → 50", momento="dia",
                   movimiento="grúa ascendente + tilt down en plano secuencia (reveal); rampa: lenta al salir, rápida en medio, lenta al llegar",
                   desde="sobre el peaje, 80 m", hacia="centro del municipio", hasta="6 km de altura, todo el municipio con montañas y cielo",
                   duracion=8, capas="nubes cruzando en primer plano a mitad del ascenso · municipio · cordillera al fondo",
                   luz="día", lenguaje="contemplativa", motivacion="«entero»: la cámara hace lo que dice la voz"),
         montaje=dict(entrada="continuación del movimiento anterior", rotulo="al llegar arriba se encienden en cascada veredas, vías, ríos y catastro (0,25 s entre capas, un pop por capa)",
                      subtitulo="resaltar «entero»", sonido="riser de 2 s que termina en impacto en el tope de la grúa; luego 1,5 s sin voz con la música arriba",
                      salida="corte seco a la primera mirada a pie (contraste de escala: de 6 km a 1,6 m)"),
         fuente="—",
         sfx=[("ini", "riser", -0.3), ("entero", "impacto", 0.0)]),

    # ── CORO DE MIRADAS: cuatro ciudadanos, cuatro alturas
    dict(id="miradas", trans=None,
         voz="Y cada lugar lo ve distinto. Desde el parque. Desde el andén de la autopista. Desde la cima de La Holanda, mil trescientos metros más arriba.",
         vis=dict(clip=True, tipo="foto", img=F + "placa-huella-1.png", foco=(0.5, 0.5),
                  chip="1.406 m → 2.712 m", mov="empuje", pie="Elevación: AWS Terrain Tiles (~30 m)"),
         toma=dict(plano="cuatro subjetivas de 2,5–3 s", angulo="normal (ojos a 1,6 m)", fov=65, momento="dia",
                   movimiento=("GRABADO (orden al ritmo de la voz): El Palmar 0–2,45 s («cada lugar lo ve distinto», sin giro de cabeza: hacia el casco se ve el borde café del relieve) · "
                               "parque 2,45–4,2 · peaje (dron 40 m) 4,2–6,55 · La Holanda desde un mirador 150 m adentro de la cima, 40 m de altura, 6,55–11. "
                               "DISEÑO ORIGINAL: 1) parque: caminando, mirada de izquierda a derecha; "
                               "2) junto al peaje, como quien lo mira desde el puente o la ladera (dron bajo a 40 m, FOV 45; a 1,6 m las vías se deforman por la exageración vertical): los carros pasan de izquierda a derecha; "
                               "3) placa huella de El Palmar (6.32369, -75.4436, ~2.530 m; vía mixta IGAC): caminando cuesta abajo entre pinos, los rieles de concreto al frente; en el último segundo la cabeza gira a la derecha y aparece el valle; "
                               "4) cima de La Holanda: parado en el borde, la mirada recorre el valle entero hasta el casco"),
                   desde="parque → peaje → placa huella de El Palmar → La Holanda (6.42645, -75.4814)", hacia="lo que mira cada uno",
                   hasta="—", duracion=11, capas="cada mirada con algo cercano en primer plano (árbol, baranda, borde de la placa, pasto)",
                   luz="día", lenguaje="inmersiva / coro",
                   motivacion="cada «Desde…» de la voz es un corte a una mirada nueva"),
         montaje=dict(entrada="corte seco desde el gran plano general", rotulo="la altura sube con cada mirada: 1.406 m · 1.342 m · … · 2.712 m (contador en esquina, discreto)",
                      subtitulo="resaltar «parque», «autopista», «La Holanda»",
                      sonido="cada mirada con su ambiente: plaza, tráfico, viento de ladera, silencio de cumbre; cortes J de 0,3 s",
                      salida="corte en el giro de cabeza de la última mirada hacia el valle → cenital"),
         fuente="relieve-49.json (AWS Terrain Tiles, Terrarium ~30 m; scripts/generar_relieve.py): parque 1.406 m, peaje 1.342 m, cima de La Holanda 2.712 m (máximo del municipio); desnivel 1.306 m.",
         sfx=[("ini", "golpe", 0.0), ("parque", "pop", 0.0), ("autopista", "pop", 0.0), ("Holanda", "ding", 0.0)]),

    # ── SORPRESA 2: las vías que importan son las que casi no tienen carros
    dict(id="vias", trans="radial",
         voz="Las vías, por ejemplo. Más de ocho de cada diez kilómetros mueven menos de trescientos vehículos al día. Son los caminos de las veredas. ¿Se invierte por carros, o por personas?",
         vis=dict(tipo="pantalla", img=F + "trafico-nuevo.png", chip="8 DE CADA 10 KM: MENOS DE 300 VEHÍCULOS",
                  pie="Estimación del modelo, no un aforo"),
         toma=dict(plano="general → detalle", angulo="cenital → picado 40°", fov=38, momento="dia",
                   movimiento="1) cenital fijo con la capa de tráfico; 2) descenso siguiendo la vía mixta de El Palmar hasta la placa huella de la mirada 3 (6.3234, -75.44331)",
                   desde="cenital a 2,5 km sobre la autopista", hacia="camino veredal de la ladera", hasta="placa huella, 50 m",
                   duracion=12, capas="capa de tráfico: autopista roja, red veredal en tono suave",
                   luz="día", lenguaje="narrativa → cercana", motivacion="«caminos de las veredas»: bajar = ir a las personas"),
         montaje=dict(entrada="match cut: la línea roja de la autopista ocupa el lugar del valle de la mirada anterior",
                      rotulo="barra animada: 85 % del largo en verde suave vs 5 % en rojo", subtitulo="resaltar «ocho de cada diez» y «personas»",
                      sonido="medio segundo de silencio de música antes de «¿Se invierte…»; golpe grave en «personas»",
                      salida="corte seco en «personas» a la cima de La Holanda (mismo lugar que la mirada 4: el espectador lo reconoce)"),
         fuente="trafico-49.json km_por_clase: 265,0 de 313,4 km en 'muy bajo' (<300 veh/día) = 84,6 %; 'muy alto' (>10.000) = 15 km (4,8 %).",
         sfx=[("ini", "whoosh", -0.2), ("ocho", "pop", 0.0), ("personas", "golpe", 0.0)]),

    # ── SORPRESA 3: TIMELAPSE desde el mirador; el tiempo pasa (2026 → 2042)
    dict(id="tiempo", trans=None,
         voz="Y el tiempo corre. Para dos mil cuarenta y dos, los mayores de ochenta serán dos veces y media los de hoy. Y habrá dos mil niños menos. ¿Dónde va el próximo colegio? ¿Y el próximo centro de día?",
         vis=dict(clip=True, tipo="texto", fondo=IMG + "bg-colinas.jpg", lineas=[
             ("2042", 110, "#FFFFFF"), ("80+ × 2,5", 110, "#E0B33A"), ("−2.000 NIÑOS", 110, "#99CC33")],
             pie="DANE, proyecciones; el día que pasa es solo una imagen del tiempo"),
         toma=dict(plano="gran plano general desde mirador", angulo="normal-picado 8°", fov=28,
                   momento="dia → atardecer → noche (mezclarAmbiente por cuadro; prepararLucesNoche antes de la noche)",
                   movimiento="TIMELAPSE en trípode con motion control mínimo (giro de 4° a la derecha en toda la toma); nubes ×40, tráfico ×20",
                   desde="cima de La Holanda, 3 m sobre el suelo", hacia="el valle y el casco (al oriente y abajo)",
                   hasta="mismo lugar", duracion=16,
                   capas="pasto y borde de la cumbre en primer plano · laderas con sombras que corren · casco que se enciende · cordillera oriental",
                   luz="el sol baja por detrás de la cámara (oeste): el valle pasa de verde a dorado, luego azul y luces", lenguaje="contemplativa",
                   motivacion="«el tiempo corre»: el día pasa en 16 s"),
         montaje=dict(entrada="corte seco con la cámara ya quieta en la cumbre",
                      rotulo="contador de años 2026 → 2042 en la esquina superior, sincronizado con el día que cae; al llegar la noche, «80+ × 2,5» y «−2.000 NIÑOS» con golpe cada uno",
                      subtitulo="resaltar «dos mil cuarenta y dos», «colegio», «centro de día»",
                      sonido="tic sutil del contador; la música baja un escalón (más íntima) en las preguntas; ding suave en cada pregunta",
                      salida="corte en negro de 4 cuadros cuando se encienden las luces del pueblo"),
         fuente="05308-edad.json: 80+ 1.377 (2025) → 3.542 (2042) = ×2,57; 0-14 10.807 → 8.631 = −2.176.",
         sfx=[("ini", "whoosh", -0.2), ("corre", "riser", 0.0), ("ochenta", "pop", 0.0), ("menos", "golpe", 0.0), ("colegio", "ding", 0.0)]),

    # ── El plan en claro, de noche: las respuestas, en el lugar
    dict(id="plan", trans="zoomin",
         voz="Por eso, encima, va el plan de desarrollo. Toque San Andrés y aparecen las nueve metas que la nombran, quién responde por cada una y cuánto avanzan.",
         vis=dict(tipo="pantalla", img=IMG + "plan.jpg", chip="EL PLAN, VEREDA POR VEREDA · 49 % DEL CUATRIENIO",
                  pie="Avance del cuatrienio a 2025, según los informes de seguimiento de la alcaldía"),
         toma=dict(plano="entero (comprimido)", angulo="picado 20°", fov=20, momento="noche",
                   movimiento=("GRABADO: acercamiento de 900 a 700 m sobre San Andrés, FOV 40, aclarado en montaje (de noche la vereda casi no tiene luces; "
                               "con tele FOV 20 no se leía). DISEÑO ORIGINAL: teleobjetivo desde el otro lado del valle con dolly in lento; al «Toque», clic en la vereda y se abre la lista"),
                   desde="ladera occidental, 3 km de San Andrés, 400 m sobre el suelo", hacia="vereda San Andrés (luces de sus casas)",
                   hasta="1,5 km (6 s), luego captura de /plan/05308 (6 s)", duracion=12,
                   capas="laderas comprimidas · San Andrés resaltada y encendida · cordillera oscura detrás",
                   luz="noche: ventanas encendidas", lenguaje="narrativa",
                   motivacion="«San Andrés»: el tele pone la vereda «encima» del municipio"),
         montaje=dict(entrada="máscara circular que sale desde la vereda nombrada",
                      rotulo="etiqueta «San Andrés · 9 metas» anclada a la vereda (posición proyectada desde la cámara)",
                      subtitulo="resaltar «San Andrés», «nueve»",
                      sonido="pop en el clic; ding en «nueve»; la música empieza a crecer hacia el cierre",
                      salida="zoompan sobre la captura del plan (empuje 3 %) y corte en movimiento a la órbita"),
         fuente="05308-zonas.json: San Andrés = 9 indicadores de 5 dependencias (veredas nombradas en los informes, no ubicación de la obra); "
                "05308-seguimiento.json: global 2025 cuatrienio 49,3 % (plan «Decencia en lo Público» 2024-2027, 4 líneas).",
         sfx=[("ini", "whoosh", -0.2), ("San", "pop", 0.0), ("nueve", "ding", 0.0)]),

    # ── Cierre: ÓRBITA 360° del casco iluminado que termina con el amanecer
    dict(id="cierre", trans="circleopen",
         voz="Girardota ya cambió. La pregunta es si la estamos mirando. Recórrala en recuapp punto vercel punto app.",
         vis=dict(clip=True, tipo="cierre", fondo=IMG + "bg-autopista.jpg"),
         toma=dict(plano="general", angulo="picado 35°", fov=40, momento="noche → amanecer en los últimos 4 s",
                   movimiento="órbita de 360° alrededor del casco (radio 2 km, altura 900 m) en 14 s, con rampa suave al empezar y al terminar",
                   desde="sur del casco, mirando la catedral", hacia="parque y catedral (siempre al centro)",
                   hasta="el mismo encuadre del inicio, ya con luz de amanecer (bucle)", duracion=14,
                   capas="luces del casco · autopista como cinta de luz · laderas con niebla · cielo que aclara",
                   luz="noche que pasa a amanecer: un día nuevo", lenguaje="contemplativa",
                   motivacion="«si la estamos mirando»: la cámara mira el pueblo desde todos los lados"),
         montaje=dict(entrada="corte en movimiento desde el zoompan del plan",
                      rotulo="marca Loma serena y «recuapp.vercel.app» en el cielo que aclara (espacio negativo)",
                      subtitulo="resaltar «ya cambió» y «mirando»",
                      sonido="campanas de la catedral a lo lejos en la primera frase; la música resuelve en cadencia con el amanecer",
                      salida="último cuadro: el encuadre inicial de la órbita con luz de día (bucle para repetir)"),
         fuente="—",
         sfx=[("ini", "whoosh", -0.2), ("cambió", "golpe", 0.0), ("Recórrala", "ding", 0.0)]),
]

GUARDADO_PARA_DESPUES = [
    "Agua: 28 bocatomas de acueductos veredales, 25 tanques, 5 PTAR rurales y 2 urbanas [VERIFICAR emisor de la capa].",
    "Crecimiento: de 51.660 habitantes (2018) a 61.439 (2025), unos 1.400 más cada año; 70.666 en 2042 (DANE).",
    "Veredas más pobladas (estimación 2025): La Palma ≈ 2.490, Jamundí ≈ 2.430, Juan Cojo ≈ 2.200.",
    "Equipamientos reales del catastro (colegios rurales, hospital San Rafael, bomberos, Comfama): video de servicios.",
    "Barrios del casco (19) con su área del PBOT: pieza ciudadana «encuentre su barrio».",
    "Avance por línea estratégica (2025: 49,7 · 53,9 · 43,5 · 52,3 %) y las 25 veredas nombradas en los informes: pieza de rendición de cuentas.",
    "Plan: indicador IP-203 «Placa huella construida» (meta 3.000; 2025: 1.000 ejecutadas de 750 programadas = 133 %). La unidad dice «Kilómetros» en 05308.json pero el valor sugiere metros: [VERIFICAR] antes de usarlo.",
    "Hyperlapse de la autopista de sur a norte mientras cae la tarde: pieza sobre movilidad.",
    "Ojo: la proporción rural difiere según la serie (45 % en 05308-edad.json; 40 % en los supuestos de trafico-49.json). Si se usa, decir «cuatro de cada diez».",
]

PENDIENTES_DE_PRODUCCION = [
    "Pruebas del 2026-12-02: parque a 1,6 m OK; La Holanda a 1,6–3 m OK; timelapse dia→atardecer→noche→amanecer OK (pueblo encendido); órbita nocturna OK (R 3,2 km, H 900 m). A 1,6 m junto a la autopista las vías se ven como rampas: usar dron bajo (40 m). Placa huella de El Palmar a 1,6 m OK (rieles entre pinos); mirando al casco desde ahí el bosque tapa la vista: girar la cabeza solo al final.",
    "Grabar siempre con tiltShift=false y tiltK=0 (el mapa aplica un desenfoque de miniatura en vistas cercanas) y modoFoto activo.",
    "Timelapse: irAMomento(m) + animarAmbiente(dt) por cuadro con el reloj virtual (la mezcla dura 2,5 s: repartirla en los 16 s escalando dt); subir la mirada para que entre más cielo; acelerar nubes y tráfico.",
        "Etiquetas ancladas: guardar por cuadro la proyección a pantalla de San Andrés y del peaje al grabar (vector.project).",
    "Ambientes (plaza, pasos, tráfico, viento, campanas): sintetizarlos o grabarlos; no descargar audios sin aprobación.",
    "construir.py no lee todavía `montaje` ni `toma`; contadores, máscara circular y contador de años hay que añadirlos.",
]
