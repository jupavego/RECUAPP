// GENERADO por scripts/generar_creditos.py desde public/data/fuentes.json (actualizado 2026-12-13). No editar a mano:
// cambiar el manifiesto y volver a correr «python -I scripts/generar_creditos.py».
// huella del manifiesto: sha256:5cb9109973664b19ae84a5c297e0caccf45f779cd178159895d1e197f3026f85

export type VistaCreditos = 'mapa3d' | 'mapa-google' | 'mapa-libre';

export interface Licencia { nombre: string; url: string; }

export interface Credito {
  /** nombre de la fuente */
  titulo: string;
  /** quién la publica */
  titular: string;
  /** atribución completa que pide la licencia */
  texto: string;
  /** texto en la línea corta del mapa; vacío = solo en la lista completa */
  corto: string;
  /** página de la fuente */
  url: string;
  licencias: Licencia[];
}

export interface CreditoEnVista { id: string; /** capas de esa vista que usan la fuente */ capas: string[]; }

export interface Supuesto { tema: string; medido: string; supuesto: string; }

export const CREDITOS: Record<string, Credito> = {
  "mapillary": {
    "titulo": "Mapillary (fotos de calle)",
    "titular": "Colaboradores de Mapillary",
    "texto": "Fotos de calle: colaboradores de Mapillary, CC BY-SA 4.0",
    "corto": "Fotos de calle: Mapillary (CC BY-SA)",
    "url": "https://www.mapillary.com",
    "licencias": [
      {
        "nombre": "CC BY-SA 4.0",
        "url": "https://creativecommons.org/licenses/by-sa/4.0/deed.es"
      }
    ]
  },
  "osm": {
    "titulo": "OpenStreetMap",
    "titular": "Colaboradores de OpenStreetMap",
    "texto": "© colaboradores de OpenStreetMap",
    "corto": "© colaboradores de OpenStreetMap",
    "url": "https://www.openstreetmap.org/copyright",
    "licencias": [
      {
        "nombre": "ODbL 1.0",
        "url": "https://opendatacommons.org/licenses/odbl/1-0/"
      }
    ]
  },
  "protomaps": {
    "titulo": "Protomaps Basemap (mapa base vectorial)",
    "titular": "Protomaps (sobre datos de OpenStreetMap)",
    "texto": "© colaboradores de OpenStreetMap · Protomaps",
    "corto": "Protomaps",
    "url": "https://protomaps.com",
    "licencias": [
      {
        "nombre": "ODbL 1.0",
        "url": "https://opendatacommons.org/licenses/odbl/1-0/"
      }
    ]
  },
  "overture": {
    "titulo": "Overture Maps (edificaciones)",
    "titular": "Overture Maps Foundation",
    "texto": "© colaboradores de OpenStreetMap, Overture Maps Foundation",
    "corto": "Overture Maps Foundation",
    "url": "https://docs.overturemaps.org/attribution",
    "licencias": [
      {
        "nombre": "ODbL 1.0",
        "url": "https://opendatacommons.org/licenses/odbl/1-0/"
      }
    ]
  },
  "igac": {
    "titulo": "Cartografía básica 1:100.000 (red vial y drenajes)",
    "titular": "Instituto Geográfico Agustín Codazzi (IGAC)",
    "texto": "Fuente: Instituto Geográfico Agustín Codazzi (IGAC), cartografía básica 1:100.000",
    "corto": "IGAC",
    "url": "https://www.colombiaenmapas.gov.co",
    "licencias": [
      {
        "nombre": "CC BY 4.0",
        "url": "https://creativecommons.org/licenses/by/4.0/deed.es"
      }
    ]
  },
  "ani": {
    "titulo": "Tráfico Vehicular ANI (conteos del peaje El Trapiche)",
    "titular": "Agencia Nacional de Infraestructura (ANI)",
    "texto": "Agencia Nacional de Infraestructura (ANI), «Tráfico Vehicular ANI», datos.gov.co",
    "corto": "ANI",
    "url": "https://www.datos.gov.co/Transporte/Tr-fico-Vehicular-ANI/8yi9-t44c",
    "licencias": [
      {
        "nombre": "CC BY-SA 4.0",
        "url": "https://creativecommons.org/licenses/by-sa/4.0/deed.es"
      }
    ]
  },
  "catastro": {
    "titulo": "Catastro de Girardota (construcciones, predios y manzanas)",
    "titular": "Alcaldía de Girardota, publicado por el Área Metropolitana del Valle de Aburrá",
    "texto": "Catastro © Alcaldía de Girardota (geoportal del Área Metropolitana del Valle de Aburrá)",
    "corto": "Catastro © Alcaldía de Girardota",
    "url": "https://www.metropol.gov.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "terrain": {
    "titulo": "Terrain Tiles (relieve)",
    "titular": "Mapzen (Terrain Tiles en AWS), con datos de USGS y NOAA",
    "texto": "Relieve: Mapzen; datos de terreno SRTM y GMTED2010 cortesía del Servicio Geológico de los Estados Unidos (USGS); ETOPO1 de la Administración Nacional Oceánica y Atmosférica de los Estados Unidos (NOAA)",
    "corto": "Relieve: Mapzen, USGS, NOAA",
    "url": "https://registry.opendata.aws/terrain-tiles/",
    "licencias": [
      {
        "nombre": "Atribución Terrain Tiles (datos de USGS y NOAA de dominio público)",
        "url": "https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
      }
    ]
  },
  "copernicus": {
    "titulo": "Copernicus Sentinel-2 (imagen satelital 2025-2026, mosaico propio)",
    "titular": "Programa Copernicus de la Unión Europea / Agencia Espacial Europea",
    "texto": "Contiene datos modificados de Copernicus Sentinel 2025-2026",
    "corto": "Contiene datos modificados de Copernicus Sentinel 2025-2026",
    "url": "https://registry.opendata.aws/sentinel-2-l2a-cogs/",
    "licencias": [
      {
        "nombre": "Aviso legal Copernicus (datos Sentinel de uso libre, también comercial)",
        "url": "https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice"
      }
    ]
  },
  "copernicus-2019": {
    "titulo": "Copernicus Sentinel-2 (2019-2020, referencia del trazo de la cantera)",
    "titular": "Programa Copernicus de la Unión Europea / Agencia Espacial Europea",
    "texto": "Contiene datos modificados de Copernicus Sentinel 2019-2020",
    "corto": "",
    "url": "https://registry.opendata.aws/sentinel-2-l2a-cogs/",
    "licencias": [
      {
        "nombre": "Aviso legal Copernicus (datos Sentinel de uso libre, también comercial)",
        "url": "https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice"
      }
    ]
  },
  "epm": {
    "titulo": "Redes de acueducto y alcantarillado",
    "titular": "Empresas Públicas de Medellín (EPM)",
    "texto": "© EPM, geoportal público de redes",
    "corto": "",
    "url": "https://www.epm.com.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "pbot": {
    "titulo": "PBOT de Girardota (revisión y ajuste 2020-2022)",
    "titular": "Municipio de Girardota",
    "texto": "Fuente: PBOT de Girardota, Municipio de Girardota",
    "corto": "",
    "url": "https://www.girardota.gov.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "corantioquia": {
    "titulo": "Inventario de emisiones atmosféricas 2021 (industrias)",
    "titular": "Corantioquia",
    "texto": "Fuente: Corantioquia, inventario de emisiones 2021",
    "corto": "",
    "url": "https://www.corantioquia.gov.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "dane": {
    "titulo": "Proyecciones de población, CNPV 2018 y Marco Geoestadístico Nacional",
    "titular": "DANE",
    "texto": "Fuente: DANE, proyecciones de población, CNPV 2018 y MGN",
    "corto": "",
    "url": "https://www.dane.gov.co/estadisticas-por-tema/demografia-y-poblacion/proyecciones-de-poblacion",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "gobernacion-poblacion": {
    "titulo": "Población de Antioquia 2006-2035",
    "titular": "Gobernación de Antioquia",
    "texto": "Fuente: Gobernación de Antioquia",
    "corto": "",
    "url": "https://www.antioquia.gov.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "veredal": {
    "titulo": "Mapa Veredal Digital de Antioquia (límites de municipios, corregimientos y veredas)",
    "titular": "Departamento Administrativo de Planeación, Gobernación de Antioquia",
    "texto": "Fuente: Mapa Veredal Digital de Antioquia, DAP Gobernación de Antioquia",
    "corto": "",
    "url": "https://www.antioquia.gov.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "alcaldia-plan": {
    "titulo": "Informes de seguimiento del Plan de Desarrollo",
    "titular": "Alcaldía de Girardota",
    "texto": "Fuente: Alcaldía de Girardota",
    "corto": "",
    "url": "https://www.girardota.gov.co",
    "licencias": [
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "directorios": {
    "titulo": "Directorios oficiales de puntos de interés",
    "titular": "MinEducación, MinCulturas, Biblioteca Nacional (RNBP), Mindeporte, Policía, Minsalud (REPS) y Alcaldía",
    "texto": "Fuentes oficiales citadas en la ficha de cada punto",
    "corto": "",
    "url": "https://www.datos.gov.co",
    "licencias": [
      {
        "nombre": "CC BY-SA 4.0",
        "url": "https://creativecommons.org/licenses/by-sa/4.0/deed.es"
      },
      {
        "nombre": "Información pública oficial; términos de uso por confirmar con la entidad",
        "url": ""
      }
    ]
  },
  "avion": {
    "titulo": "Modelo 3D «Boeing 787»",
    "titular": "brun.donizet (Sketchfab)",
    "texto": "«Boeing 787» de brun.donizet (https://sketchfab.com/brun.donizet), con licencia CC BY 4.0; optimizado por RECUAPP",
    "corto": "",
    "url": "https://sketchfab.com/3d-models/boeing-787-af459757048a46c7a7b654c00e56f6d3",
    "licencias": [
      {
        "nombre": "CC BY 4.0",
        "url": "https://creativecommons.org/licenses/by/4.0/deed.es"
      }
    ]
  },
  "google": {
    "titulo": "Google Maps (mapa base, satélite y relieve)",
    "titular": "Google",
    "texto": "Mapa base © Google: sus créditos aparecen en la esquina del mapa",
    "corto": "",
    "url": "https://cloud.google.com/maps-platform/terms",
    "licencias": [
      {
        "nombre": "Términos de Google Maps Platform",
        "url": "https://cloud.google.com/maps-platform/terms"
      }
    ]
  },
  "maplibre": {
    "titulo": "MapLibre GL JS y PMTiles (programas)",
    "titular": "MapLibre y Protomaps",
    "texto": "MapLibre GL JS y PMTiles",
    "corto": "",
    "url": "https://maplibre.org",
    "licencias": [
      {
        "nombre": "BSD de 3 cláusulas",
        "url": "https://opensource.org/license/bsd-3-clause"
      }
    ]
  },
  "noto": {
    "titulo": "Tipografía Noto Sans del mapa",
    "titular": "Google / Noto, empaquetada por Protomaps",
    "texto": "Noto Sans",
    "corto": "",
    "url": "https://github.com/protomaps/basemaps-assets",
    "licencias": [
      {
        "nombre": "SIL Open Font License 1.1",
        "url": "https://openfontlicense.org"
      }
    ]
  },
  "recuapp": {
    "titulo": "Procesamiento, trazos propios y supuestos",
    "titular": "Equipo RECUAPP",
    "texto": "Elaboración propia de RECUAPP (ver «Qué es medido y qué es supuesto»)",
    "corto": "",
    "url": "",
    "licencias": [
      {
        "nombre": "Elaboración propia de RECUAPP",
        "url": ""
      }
    ]
  },
  "teselas3d": {
    "titulo": "3d-tiles-renderer, glTF-Transform y meshoptimizer (programas)",
    "titular": "NASA-AMMOS, Don McCurdy y Arseny Kapoulkine",
    "texto": "3d-tiles-renderer, glTF-Transform y meshoptimizer",
    "corto": "",
    "url": "https://github.com/NASA-AMMOS/3DTilesRendererJS",
    "licencias": [
      {
        "nombre": "Apache 2.0",
        "url": "https://www.apache.org/licenses/LICENSE-2.0"
      },
      {
        "nombre": "MIT",
        "url": "https://opensource.org/license/mit"
      }
    ]
  }
};

export const CREDITOS_POR_VISTA: Record<VistaCreditos, CreditoEnVista[]> = {
  "mapa3d": [
    {
      "id": "osm",
      "capas": [
        "Vías (ejes)",
        "Atributos de vías (carriles, sentido, superficie, puentes, nombres, andenes)",
        "Señalización (cruces peatonales, semáforos, pare, paraderos)",
        "Estado de las vías sin pavimentar",
        "Rasante de vías (ancho y altura por punto)",
        "Intercambios a desnivel (rampas y viaductos perfilados)",
        "Rasante de vías (ancho y altura por punto) · binario (T9)",
        "Calzada y aceras (unión de superficies)",
        "Calzada y aceras (unión de superficies) · binario (T9)",
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Ríos, quebradas y lagos",
        "Construcciones asentadas en la acera",
        "Construcciones ordenadas (puertas, fachadas, garajes)",
        "Cercas (linderos de predios)",
        "Equipamientos institucionales sobre su predio",
        "Sitios fijos del espacio público (centro, giro, huella y modelo de cada lugar asentado a mano)",
        "Industrias ancladas a su bodega del catastro",
        "Infraestructura eléctrica y de agua (líneas, subestaciones, plantas)",
        "Tráfico diario estimado por tramo",
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "overture",
      "capas": [
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Construcciones del catastro (huellas y pisos)",
        "Construcciones asentadas en la acera",
        "Construcciones ordenadas (puertas, fachadas, garajes)",
        "Población por sexo y edad, por zona (2018-2050)"
      ]
    },
    {
      "id": "igac",
      "capas": [
        "Estado de las vías sin pavimentar",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Ríos, quebradas y lagos",
        "Tráfico diario estimado por tramo"
      ]
    },
    {
      "id": "ani",
      "capas": [
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Tráfico diario estimado por tramo",
        "Tráfico proyectado del peaje El Trapiche",
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "catastro",
      "capas": [
        "Tanques del patio junto al Parque Industrial del Norte",
        "Rasante de vías (ancho y altura por punto)",
        "Rasante de vías (ancho y altura por punto) · binario (T9)",
        "Calzada y aceras (unión de superficies)",
        "Calzada y aceras (unión de superficies) · binario (T9)",
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Construcciones del catastro (huellas y pisos)",
        "Construcciones asentadas en la acera",
        "Construcciones ordenadas (puertas, fachadas, garajes)",
        "Piscinas",
        "Canchas y placas deportivas",
        "Lotes de parcelaciones",
        "Cercas (linderos de predios)",
        "Jardines y patios (con árboles y matas)",
        "Barrios del casco urbano",
        "Equipamientos institucionales sobre su predio",
        "Sitios fijos del espacio público (centro, giro, huella y modelo de cada lugar asentado a mano)",
        "Industrias ancladas a su bodega del catastro",
        "Tráfico diario estimado por tramo"
      ]
    },
    {
      "id": "terrain",
      "capas": [
        "Relieve (malla de elevación de 25 m, con plataformas y corredores tallados)",
        "Relieve en binario (las mismas alturas, para abrir el mapa 3D)",
        "Cantera de Girardota (parche fino con bancos)",
        "Rasante de vías (ancho y altura por punto)",
        "Rasante de vías (ancho y altura por punto) · binario (T9)",
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Ríos, quebradas y lagos",
        "Construcciones asentadas en la acera",
        "Construcciones ordenadas (puertas, fachadas, garajes)"
      ]
    },
    {
      "id": "copernicus",
      "capas": [
        "Ortofoto (textura satelital del terreno)",
        "Ortofoto por niveles (media resolución al abrir; completa, por teselas, de cerca)",
        "Tanques del patio junto al Parque Industrial del Norte",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base"
      ]
    },
    {
      "id": "copernicus-2019",
      "capas": [
        "Cantera de Girardota (parche fino con bancos)",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base"
      ]
    },
    {
      "id": "epm",
      "capas": [
        "Redes de acueducto y alcantarillado"
      ]
    },
    {
      "id": "pbot",
      "capas": [
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Barrios del casco urbano",
        "Instalaciones de agua (bocatomas, PTAR)",
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "corantioquia",
      "capas": [
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Industrias (fuentes fijas de emisiones)",
        "Industrias ancladas a su bodega del catastro"
      ]
    },
    {
      "id": "dane",
      "capas": [
        "Tráfico diario estimado por tramo",
        "Población por sexo y edad, por zona (2018-2050)"
      ]
    },
    {
      "id": "gobernacion-poblacion",
      "capas": [
        "Población por sexo y edad, por zona (2018-2050)"
      ]
    },
    {
      "id": "veredal",
      "capas": [
        "Municipios de Antioquia (contornos, subregión, recuadro)"
      ]
    },
    {
      "id": "alcaldia-plan",
      "capas": [
        "Indicadores del plan por vereda"
      ]
    },
    {
      "id": "directorios",
      "capas": [
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "avion",
      "capas": [
        "Avión (modelo 3D)"
      ]
    },
    {
      "id": "recuapp",
      "capas": [
        "Relieve (malla de elevación de 25 m, con plataformas y corredores tallados)",
        "Relieve en binario (las mismas alturas, para abrir el mapa 3D)",
        "Cantera de Girardota (parche fino con bancos)",
        "Tanques del patio junto al Parque Industrial del Norte",
        "Señalización (cruces peatonales, semáforos, pare, paraderos)",
        "Rasante de vías (ancho y altura por punto)",
        "Intercambios a desnivel (rampas y viaductos perfilados)",
        "Rasante de vías (ancho y altura por punto) · binario (T9)",
        "Calzada y aceras (unión de superficies)",
        "Calzada y aceras (unión de superficies) · binario (T9)",
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle",
        "Ubicación precalculada de los 124 equipamientos del mapa 3D (T46): dónde queda cada edificio público, su giro, huella y alturas de base",
        "Ríos, quebradas y lagos",
        "Construcciones del catastro (huellas y pisos)",
        "Construcciones asentadas en la acera",
        "Construcciones ordenadas (puertas, fachadas, garajes)",
        "Jardines y patios (con árboles y matas)",
        "Equipamientos institucionales sobre su predio",
        "Sitios fijos del espacio público (centro, giro, huella y modelo de cada lugar asentado a mano)",
        "Tráfico diario estimado por tramo",
        "Tráfico proyectado del peaje El Trapiche",
        "Población por sexo y edad, por zona (2018-2050)",
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "teselas3d",
      "capas": [
        "Mapa 3D en OGC 3D Tiles 1.1 + glTF (T41): calzada, aceras, franjas, vías, edificios con fachadas y árboles de todo el municipio, por niveles de detalle"
      ]
    }
  ],
  "mapa-google": [
    {
      "id": "osm",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "overture",
      "capas": [
        "Población rural dispersa estimada por vereda"
      ]
    },
    {
      "id": "ani",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "pbot",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "dane",
      "capas": [
        "Población rural dispersa estimada por vereda"
      ]
    },
    {
      "id": "veredal",
      "capas": [
        "Municipios de Antioquia (contornos, subregión, recuadro)",
        "Corregimientos y veredas por municipio (125 archivos)"
      ]
    },
    {
      "id": "directorios",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "google",
      "capas": [
        "Mapa base del mapa territorial 2D (calles, satélite, relieve)"
      ]
    },
    {
      "id": "recuapp",
      "capas": [
        "Población rural dispersa estimada por vereda",
        "Puntos de interés de Girardota"
      ]
    }
  ],
  "mapa-libre": [
    {
      "id": "osm",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "protomaps",
      "capas": [
        "Mapa base del mapa territorial 2D (calles, relieve sombreado)"
      ]
    },
    {
      "id": "overture",
      "capas": [
        "Población rural dispersa estimada por vereda"
      ]
    },
    {
      "id": "ani",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "terrain",
      "capas": [
        "Mapa base del mapa territorial 2D (calles, relieve sombreado)"
      ]
    },
    {
      "id": "copernicus",
      "capas": [
        "Ortofoto (textura satelital del terreno)"
      ]
    },
    {
      "id": "pbot",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "dane",
      "capas": [
        "Población rural dispersa estimada por vereda"
      ]
    },
    {
      "id": "veredal",
      "capas": [
        "Municipios de Antioquia (contornos, subregión, recuadro)",
        "Corregimientos y veredas por municipio (125 archivos)"
      ]
    },
    {
      "id": "directorios",
      "capas": [
        "Puntos de interés de Girardota"
      ]
    },
    {
      "id": "maplibre",
      "capas": [
        "Mapa base del mapa territorial 2D (calles, relieve sombreado)"
      ]
    },
    {
      "id": "noto",
      "capas": [
        "Tipografías de los rótulos del mapa 2D (glifos PBF)"
      ]
    },
    {
      "id": "recuapp",
      "capas": [
        "Población rural dispersa estimada por vereda",
        "Puntos de interés de Girardota"
      ]
    }
  ]
};

export const SUPUESTOS: Record<VistaCreditos, Supuesto[]> = {
  "mapa3d": [
    {
      "tema": "Edificaciones",
      "medido": "La forma y la ubicación de cada construcción salen del catastro municipal; donde el catastro no llega, de Overture Maps y OpenStreetMap.",
      "supuesto": "El número de pisos es estimado en muchas casas: unos se pusieron por conocimiento local y los que el catastro trae imposibles (más de 7 en zonas de casas) se cambiaron por los de las vecinas. Fachadas, colores, techos, portones y patios de las bodegas son ilustrativos: no son fotos de cada edificio."
    },
    {
      "tema": "Calles y pasos peatonales",
      "medido": "El trazado de las vías sale de OpenStreetMap y del IGAC; carriles y sentido, cuando OpenStreetMap los trae. Solo 8 cebras y 1 semáforo están registrados.",
      "supuesto": "Las demás cebras de las esquinas del centro (unas 190) son supuestas: muestran dónde suele haberlas, no que estén pintadas. Donde no hay dato de ancho se usó 9 m para vías principales y 7 m para locales. No se dibujan los semáforos del Viaducto porque no hay inventario. Las escaleras peatonales se dibujan de 4,5 m de ancho y con pasamanos amarillos a los dos lados: así son las del municipio por conocimiento local, pero no se ha medido cada una."
    },
    {
      "tema": "Peaje El Trapiche",
      "medido": "La ubicación y el rumbo salen de la red vial (coinciden a 10 m con la coordenada de la ANI); los conteos de vehículos son de la ANI.",
      "supuesto": "Los 4 carriles de cobro por sentido, las casetas, la oficina y el largo de la plaza son supuestos: no se tomaron de un plano ni de una foto."
    },
    {
      "tema": "Cantera junto a la planta Corona",
      "medido": "El relieve general (30 m) es medido por satélite. El contorno, trazado por el equipo, coincide con imágenes Copernicus Sentinel-2 de 2019-2020.",
      "supuesto": "La profundidad no se ve desde arriba: los 3 bancos de 7 m y el lago 7 m más hondo son supuestos. El trazo muestra la cantera de 2019-2020; hoy cambió (el lago es más pequeño y está al sureste)."
    },
    {
      "tema": "Tanques del Parque Industrial",
      "medido": "Los tanques pequeños salen del catastro.",
      "supuesto": "Los tanques grandes fueron trazados por el equipo y caen sobre el patio de tanques de la imagen satelital, pero su diámetro uno a uno no se puede comprobar."
    },
    {
      "tema": "Relieve, ríos y quebradas",
      "medido": "El relieve sale de modelos de elevación satelital de unos 30 m; el trazado de ríos y quebradas, de OpenStreetMap y del IGAC.",
      "supuesto": "Bajo edificios y vías el terreno se niveló para que asienten bien. Cuando OpenStreetMap no trae el ancho de un cauce, se calcula por el tamaño de su cuenca."
    },
    {
      "tema": "Tráfico",
      "medido": "Solo el peaje El Trapiche tiene conteos reales (ANI).",
      "supuesto": "El tráfico de las demás calles es una estimación de un modelo (población, empleos y red vial), no un conteo; las cifras a 2035 son escenarios."
    },
    {
      "tema": "Población por vereda",
      "medido": "La población del municipio por edad y sexo son las proyecciones oficiales del DANE.",
      "supuesto": "El reparto por vereda se hace según las viviendas de cada una, y los años 2043 a 2050 se extienden con la tendencia del DANE."
    },
    {
      "tema": "Puntos de interés",
      "medido": "Colegios, escenarios, centros de salud y demás salen de directorios oficiales con su coordenada.",
      "supuesto": "23 puntos se ubicaron por su dirección y pueden correrse unos cientos de metros (lo dice su ficha). 6 sitios sin registro oficial (Coliseo, Plaza de Mercado, central de transporte veredal, dos parqueaderos y un centro comercial) se ubicaron por conocimiento local."
    },
    {
      "tema": "Árboles, jardines, carros, personas y avión",
      "medido": "Nada: son ambientación.",
      "supuesto": "Se reparten para dar vida al mapa y no representan árboles, vehículos ni personas reales."
    },
    {
      "tema": "Imagen satelital",
      "medido": "Es un mosaico propio de imágenes Copernicus Sentinel-2 de 2025-2026, a 10 m por píxel.",
      "supuesto": "Se combinaron las pasadas más despejadas y se suavizaron algunos techos claros: a esa resolución no se distinguen casas una a una."
    }
  ],
  "mapa-google": [
    {
      "tema": "Población por vereda",
      "medido": "La población del municipio por edad y sexo son las proyecciones oficiales del DANE.",
      "supuesto": "El reparto por vereda se hace según las viviendas de cada una, y los años 2043 a 2050 se extienden con la tendencia del DANE."
    },
    {
      "tema": "Puntos de interés",
      "medido": "Colegios, escenarios, centros de salud y demás salen de directorios oficiales con su coordenada.",
      "supuesto": "23 puntos se ubicaron por su dirección y pueden correrse unos cientos de metros (lo dice su ficha). 6 sitios sin registro oficial (Coliseo, Plaza de Mercado, central de transporte veredal, dos parqueaderos y un centro comercial) se ubicaron por conocimiento local."
    }
  ],
  "mapa-libre": [
    {
      "tema": "Población por vereda",
      "medido": "La población del municipio por edad y sexo son las proyecciones oficiales del DANE.",
      "supuesto": "El reparto por vereda se hace según las viviendas de cada una, y los años 2043 a 2050 se extienden con la tendencia del DANE."
    },
    {
      "tema": "Puntos de interés",
      "medido": "Colegios, escenarios, centros de salud y demás salen de directorios oficiales con su coordenada.",
      "supuesto": "23 puntos se ubicaron por su dirección y pueden correrse unos cientos de metros (lo dice su ficha). 6 sitios sin registro oficial (Coliseo, Plaza de Mercado, central de transporte veredal, dos parqueaderos y un centro comercial) se ubicaron por conocimiento local."
    },
    {
      "tema": "Imagen satelital",
      "medido": "Es un mosaico propio de imágenes Copernicus Sentinel-2 de 2025-2026, a 10 m por píxel.",
      "supuesto": "Se combinaron las pasadas más despejadas y se suavizaron algunos techos claros: a esa resolución no se distinguen casas una a una."
    }
  ]
};

/** tarjeta del muro de «Quiénes somos»: fuentes abiertas con licencia confirmada */
export interface TarjetaMuro {
  id: string; marca: string; sigla: string; detalle: string;
  /** ruta bajo public/; vacío = sin permiso de usar el logo */
  logo: string;
  /** el logo ya trae el nombre escrito */
  logo_con_nombre: boolean;
  /** alto en px para logos verticales; 0 = el de siempre */
  logo_alto: number;
  /** aviso que pide el titular de la marca */
  aviso_marca: string;
}

export const MURO_DATOS_ABIERTOS: TarjetaMuro[] = [
  {
    "id": "mapillary",
    "marca": "Mapillary",
    "sigla": "MPL",
    "detalle": "Fotos de calle",
    "logo": "img/creditos/mapillary.png",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": "Mapillary es una marca de Meta; se usa para citar y enlazar la fuente de las fotos de calle y no implica respaldo."
  },
  {
    "id": "osm",
    "marca": "OpenStreetMap",
    "sigla": "OSM",
    "detalle": "Calles, ríos y lugares",
    "logo": "img/creditos/openstreetmap.svg",
    "logo_con_nombre": false,
    "logo_alto": 0,
    "aviso_marca": "OpenStreetMap® es una marca de la OpenStreetMap Foundation y se usa para enlazar a su proyecto; RECUAPP no está respaldado por ella ni afiliado a ella."
  },
  {
    "id": "protomaps",
    "marca": "Protomaps",
    "sigla": "PM",
    "detalle": "Mapa base del 2D",
    "logo": "img/creditos/protomaps.svg",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "overture",
    "marca": "Overture Maps",
    "sigla": "OM",
    "detalle": "Huellas de edificaciones",
    "logo": "img/creditos/overture.png",
    "logo_con_nombre": false,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "igac",
    "marca": "IGAC",
    "sigla": "IG",
    "detalle": "Cartografía básica 1:100.000",
    "logo": "img/creditos/igac.svg",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "ani",
    "marca": "ANI",
    "sigla": "AN",
    "detalle": "Conteos del peaje El Trapiche",
    "logo": "img/creditos/ani.png",
    "logo_con_nombre": true,
    "logo_alto": 76,
    "aviso_marca": ""
  },
  {
    "id": "catastro",
    "marca": "Área Metropolitana del Valle de Aburrá",
    "sigla": "AM",
    "detalle": "Catastro de Girardota",
    "logo": "img/creditos/amva.png",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "terrain",
    "marca": "Mapzen Terrain Tiles",
    "sigla": "MZ",
    "detalle": "Relieve con datos de USGS y NOAA",
    "logo": "img/creditos/mapzen.png",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "copernicus",
    "marca": "Copernicus Sentinel-2",
    "sigla": "CS",
    "detalle": "Imagen satelital 2025-2026",
    "logo": "img/creditos/copernicus.png",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": "Copernicus es una marca de la Unión Europea; su uso no implica respaldo de la UE."
  },
  {
    "id": "epm",
    "marca": "EPM",
    "sigla": "EP",
    "detalle": "Redes de acueducto y alcantarillado",
    "logo": "img/creditos/epm.svg",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "pbot",
    "marca": "Alcaldía de Girardota",
    "sigla": "AG",
    "detalle": "PBOT, planes e informes de seguimiento",
    "logo": "img/creditos/girardota.png",
    "logo_con_nombre": false,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "corantioquia",
    "marca": "Corantioquia",
    "sigla": "CO",
    "detalle": "Inventario de emisiones industriales",
    "logo": "img/creditos/corantioquia.jpg",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "dane",
    "marca": "DANE",
    "sigla": "DA",
    "detalle": "Población, censo y veredas",
    "logo": "img/creditos/dane.svg",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "veredal",
    "marca": "Gobernación de Antioquia",
    "sigla": "GA",
    "detalle": "Veredas y límites (Planeación)",
    "logo": "img/creditos/gobernacion-antioquia.png",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "directorios",
    "marca": "Directorios oficiales",
    "sigla": "DO",
    "detalle": "Colegios, cultura, deporte y salud",
    "logo": "",
    "logo_con_nombre": false,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "avion",
    "marca": "brun.donizet",
    "sigla": "BD",
    "detalle": "Modelo 3D del avión",
    "logo": "",
    "logo_con_nombre": false,
    "logo_alto": 0,
    "aviso_marca": ""
  },
  {
    "id": "maplibre",
    "marca": "MapLibre",
    "sigla": "ML",
    "detalle": "Motor del mapa 2D",
    "logo": "img/creditos/maplibre.svg",
    "logo_con_nombre": true,
    "logo_alto": 0,
    "aviso_marca": "MapLibre es una marca de Open Source Collective."
  }
];
