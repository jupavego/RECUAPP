// T19 · Reparto de los métodos de mapa3d.component.ts en módulos por capa (lo lee separar_capas.cjs).
// Cada capa: archivo en src/app/features/mapa3d/capas/, clase, propiedad del componente que la guarda, qué es y sus métodos.
// Los campos no se listan: un campo va a la capa que es la única que lo usa; si lo usan varias (o el componente, la
// plantilla o los scripts de medición) se queda en el componente.
module.exports = [
  {
    archivo: 'relieve', clase: 'CapaRelieve', prop: 'capaRelieve',
    doc: 'Relieve y ortofoto: el croquis pintado sobre el terreno, la malla del relieve (con su faldón y la cantera), el borde del municipio y de los vecinos, el alzado de las veredas y el resalte de la vereda elegida.',
    metodos: ['trazar', 'pintarTerreno', 'pintarVecinos', 'trazarAnillos', 'muestrearVecinos', 'pintarFoto', 'construirTerreno',
      'construirCantera', 'prepararVertices', 'cavidades', 'construirFaldon', 'construirBorde', 'actualizarNormalesTerreno',
      'bordeVecino', 'bordeDe', 'mostrarBordeHover', 'animarAlzado', 'pintarResalte'],
  },
  {
    archivo: 'vias', clase: 'CapaVias', prop: 'capaVias',
    doc: 'Vías y calzada: cintas de calzada, aceras y franjas sobre la rasante (T9), cruces, escaleras, vías sin pavimentar, puentes y estructuras viales, y las medidas de holgura a la vía que usan las demás capas.',
    metodos: ['nuevoGrupo', 'agregarCinta', 'agregarCintaRasante', 'nivelarPlazas', 'calzadaXZ', 'crearCinta', 'crearTestHuellas',
      'contornosNodo', 'recortarTramo', 'construirVias', 'texturaEscalera', 'nodosViales', 'agregarContornoCruce',
      'agregarFranjaAcera', 'agregarMalla', 'agregarDisco', 'construirViasEstado', 'texturaViaSinPavimento', 'construirPuentes',
      'registrarLibre', 'agregarMallaVial', 'construirEstructurasViales', 'texturaVia', 'drapearCinta', 'drapearPrecalculado',
      'apartarDeVias', 'ensanchar', 'holguraVias', 'medirVias', 'cruzaVia'],
  },
  {
    archivo: 'senalizacion', clase: 'CapaSenalizacion', prop: 'capaSenalizacion',
    doc: 'Señalización: cebras, señales y semáforos sobre la calzada, y el ciclo de luces de los semáforos.',
    metodos: ['construirSenalizacion', 'animarSemaforos'],
  },
  {
    archivo: 'agua', clase: 'CapaAgua', prop: 'capaAgua',
    doc: 'Ríos y cauces: la lámina de agua drapeada sobre el relieve (precálculo de T37), los halos y la selección de un río, las confluencias, el color del agua que corre y la ficha flotante del río.',
    metodos: ['construirCauces', 'apartarPrecalculado', 'crearHalos', 'indicesDeRio', 'pintarHalos', 'rioBajoCursor', 'seleccionarRio',
      'construirConfluencias', 'animarColorRio', 'animarConfluencias', 'teñirAgua', 'texturaAgua', 'riosConNombre',
      'veredasPorDondePasa', 'actualizarTipRio'],
  },
  {
    archivo: 'edificios', clase: 'CapaEdificios', prop: 'capaEdificios',
    doc: 'Edificios del catastro: las casas por tandas, ajustadas a la población del año elegido, con sus fachadas por lotes y las cercas de los predios; el filtro de las construcciones que reemplazan las industrias (T38) y la densidad urbana.',
    metodos: ['ajustarAPoblacion', 'edificiosParaAnio', 'construirEdificios', 'construirEdificiosEnTandas', 'edificiosPorTandas',
      'armarFachadasPorLotes', 'ladosDeFachada', 'ladosLibres', 'agregarFachada', 'montarFachadas', 'pisoDe', 'actualizarFachadas',
      'construirCercas', 'agregarCerca', 'vertCerca', 'montarCercas', 'actualizarCercas', 'medirDensidad', 'claveUrbana', 'esUrbano',
      'sinIndustrias', 'firmaSinIndustrias'],
  },
  {
    archivo: 'industrias', clase: 'CapaIndustrias', prop: 'capaIndustrias',
    doc: 'Industrias: ubicación de las fábricas y sus parques, la malla de naves, chimeneas y humo, y su selección y rótulo.',
    metodos: ['ubicarIndustrias', 'armarParques', 'despejarFabricas', 'construirIndustrias', 'animarHumo', 'crearHumo',
      'fabricaBajoCursor', 'marcarFabricaHover', 'seleccionarFabrica', 'actualizarRotuloFabrica'],
  },
  {
    archivo: 'equipamientos', clase: 'CapaEquipamientos', prop: 'capaEquipamientos',
    doc: 'Equipamientos (los 124 sitios de espacio público): dónde va cada uno (sitios fijos de T19b, conjuntos deportivos, despeje de vías), su construcción con los módulos de T19a, el neón y los iconos, y su selección y rótulo.',
    metodos: ['ubicarEquipamientos', 'conjuntosDeporte', 'despejarDeVias', 'bajoEquipamiento', 'bajoHuellaEquipamiento',
      'construirEquipamientos', 'equipBajoCursor', 'marcarEquipHover', 'actualizarRotuloEquip', 'asegurarRotuloEquip', 'animarAuras'],
  },
  {
    archivo: 'vegetacion', clase: 'CapaVegetacion', prop: 'capaVegetacion',
    doc: 'Vegetación: árboles del territorio por especie y altitud, de jardines y de calle, con su detalle por distancia (T14) y la transparencia junto a las construcciones.',
    metodos: ['arbolesDeJardin', 'arbolesDeCalle', 'construirVegetacion', 'actualizarArboles'],
  },
  {
    archivo: 'trafico', clase: 'CapaTrafico', prop: 'capaTrafico',
    doc: 'Tráfico y gente: la flota por la red vial (con el aforo del peaje y las rutas veredales), los peatones, y la capa de flujo del peaje.',
    metodos: ['construirTrafico', 'construirGente', 'animarGente', 'cruceCerca', 'rutaEntre', 'siguienteTramo', 'crearRutasVeredales',
      'admite', 'esRural', 'animarTrafico', 'repartirFlota', 'construirFlujo'],
  },
  {
    archivo: 'ambiente', clase: 'CapaAmbiente', prop: 'capaAmbiente',
    doc: 'Luz y momento del día: sol, cielo y luces, la transición entre momentos, las luces de noche (ventanas y faroles) y el mapa de sombras.',
    metodos: ['construirLuces', 'registrarSinLuz', 'atenuarSinLuz', 'prepararLucesNoche', 'crearAtlasNoche', 'animarAmbiente',
      'aplicarAmbiente', 'actualizarSombras'],
  },
  {
    archivo: 'cielo', clase: 'CapaCielo', prop: 'capaCielo',
    doc: 'Cielo: nubes y sus sombras, niebla de valle, la bandada de pájaros, el avión con su estela y el viento que los mueve.',
    metodos: ['construirNubes', 'texturaBocanada', 'construirNiebla', 'crearNieblaInstanciada', 'animarNiebla', 'construirPajaros',
      'animarPajaros', 'construirAvion', 'construirEstela', 'emitirEstela', 'animarEstela', 'texturaBrillo', 'animarAvion', 'vientoEn',
      'animarNubes', 'crearTexturaNubes', 'pintarNubes'],
  },
  {
    archivo: 'camara', clase: 'CapaCamara', prop: 'capaCamara',
    doc: 'Cámara y controles: posición inicial, flechas, giro y zoom, límites (sobre el relieve, sin atravesar edificios, dentro del mapa), plano cercano, atmósfera, tilt-shift, vuelos y el factor de detalle por distancia.',
    metodos: ['centroDe', 'posicionarCamara', 'desplazarConFlechas', 'aplicarGiroYZoom', 'acercar', 'mantenerSobreElRelieve',
      'ajustarPlanoCercano', 'ajustarAtmosfera', 'ajustarTiltShift', 'evitarEdificios', 'limitarDesplazamiento', 'vistaGeneral',
      'volarA', 'avanzarVuelo', 'factorDetalle', 'horizonteMaqueta'],
  },
  {
    archivo: 'conduccion', clase: 'CapaConduccion', prop: 'capaConduccion',
    doc: 'Conducir y volar: elegir la salida, el carro por las vías y la avioneta, el tablero, las teclas y la cámara que los sigue.',
    metodos: ['alternarConduccion', 'fijarPagina', 'empezarEnCentro', 'cancelarSalida', 'sueloBajoCursor', 'empezarAConducir',
      'salirDeConducir', 'reaparecerCarro', 'pulsarTecla', 'conducirFotograma', 'acercarCamaraAlCarro', 'empujarCarro'],
  },
  {
    archivo: 'redes', clase: 'CapaRedes', prop: 'capaRedes',
    doc: 'Redes y servicios: infraestructura eléctrica y subestaciones, redes e instalaciones de agua, tanques, barrios, la vista subterránea, los pines de servicios y la selección de un elemento de red.',
    metodos: ['construirTanques', 'elementosActivos', 'redBajoCursor', 'geometriaHalo', 'pintarHalosRed', 'seleccionarRed', 'soltarRed',
      'construirInfraestructura', 'construirBarrios', 'rotuloBarrio', 'aplicarSubterraneo', 'dentroDe', 'construirRedesAgua',
      'construirInstalacionesAgua', 'construirPinesServicios', 'marcarServicioHover', 'posRef', 'construirSubestacion', 'marcaciones'],
  },
  {
    archivo: 'rotulos', clase: 'CapaRotulos', prop: 'capaRotulos',
    doc: 'Rótulos: nombres de veredas, vecinos y ríos sobre el lienzo, repartidos para que no se pisen.',
    metodos: ['crearRotulos', 'nombreLegible', 'actualizarRotulos', 'rotulosCambiaron', 'actualizarNombresRios', 'actualizarRotuloRio',
      'prioridad', 'actualizarVecinos'],
  },
  {
    archivo: 'interaccion', clase: 'CapaInteraccion', prop: 'capaInteraccion',
    doc: 'Interacción con el puntero: qué hay bajo el cursor (vereda, vecino, rótulo, pin, baliza), el hover y los clics.',
    metodos: ['idBajoCursor', 'vecinoBajoCursor', 'marcarVecinoHover', 'rotuloBajoCursor', 'pinBajoCursor', 'alMover', 'atenderMover',
      'resolverHover', 'alSalir', 'alRatonAbajo', 'alPulsar', 'alSoltar', 'zonaDobleClic', 'anotarClic', 'balizaBajoCursor'],
  },
  {
    archivo: 'aislamiento', clase: 'CapaAislamiento', prop: 'capaAislamiento',
    doc: 'Veredas aisladas: la máscara que apaga lo que queda fuera de las veredas elegidas, en cada material.',
    metodos: ['visibleEnXZ', 'alternarAislada', 'aplicarAislamiento', 'descartarFuera', 'zonasEnCaja', 'prepararMascara', 'parchearMaterial'],
  },
  {
    archivo: 'fichas', clase: 'CapaFichas', prop: 'capaFichas',
    doc: 'Fichas: lo que se cuenta de una vereda (población por año, pirámide, infraestructura, proyectos), de un pin y de una actividad de la agenda (balizas).',
    metodos: ['zonaEdad', 'totalEdad', 'piramideDe', 'infraDe', 'proyectosDe', 'proyeccion', 'proyeccionEdad', 'fichaPin',
      'construirBalizas', 'abrirBaliza', 'fichaAgenda', 'abrirPuntoDeLaRuta'],
  },
  {
    archivo: 'rendimiento', clase: 'CapaRendimiento', prop: 'capaRendimiento',
    doc: 'Rendimiento: resolución adaptable, panel ?perf y resumen por capa (T12, ?capas).',
    metodos: ['ajustarResolucion', 'crearPanelPerf', 'mostrarPerf', 'resumenCapas', 'resumenCapasAlTerminar'],
  },
];
