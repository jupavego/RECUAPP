import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

/**
 * Estilo del mapa base del mapa territorial 2D, sobre las teselas vectoriales de Protomaps (OpenStreetMap, ODbL).
 *
 * Es apagado a propósito, como el de Google que reemplaza (sin comercios ni transporte, colores bajos): lo que se
 * lee es el croquis de veredas y corregimientos encima. Los tonos salen de la marca (crema, verde bosque y lima,
 * ver `src/styles.scss`). Los nombres van en español cuando OpenStreetMap los tiene (`name:es`).
 *
 * Para otro municipio basta con regenerar el recorte (`scripts/mapa2d/recortar_pmtiles.py`) y pasar su ruta: el
 * estilo no depende del lugar.
 */
export interface OpcionesEstiloBase {
  /** URL absoluta del archivo .pmtiles (sin el prefijo pmtiles://) */
  pmtiles: string;
  /** URL absoluta de los glifos, con {fontstack} y {range} */
  glifos: string;
}

/** Paleta del mapa base: crema y verdes de la marca, muy atenuados. */
export const PALETA_BASE = {
  fondo: '#F3EFE8',          // crema de la marca (#F5F0EA), un punto más cálido
  tierra: '#F3EFE8',
  urbano: '#ECE6DC',
  industrial: '#E8E3DA',
  cultivo: '#EEEBDF',
  pasto: '#E4EAD9',
  parque: '#DCE6D0',
  bosque: '#D3DEC6',
  agua: '#C6DADB',
  aguaBorde: '#AFC9CB',
  edificio: '#E2DBD0',
  edificioBorde: '#D5CCBF',
  viaBorde: '#DCD3C6',
  autopista: '#FFFFFF',
  principal: '#FFFFFF',
  secundaria: '#FBF9F5',
  sendero: '#C9BFB0',
  ferrocarril: '#C2B9AC',
  limite: '#A39B8F',
  texto: '#3A4A3E',          // verde bosque (#29422F) aclarado
  textoSuave: '#6E675C',
  textoAgua: '#5C8186',
  halo: '#F5F0EA',
} as const;

const P = PALETA_BASE;

/** Nombre en español si lo hay; si no, el nombre local. */
const NOMBRE: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name']];

const FUENTE = 'base';

function capa(c: Omit<LayerSpecification, 'source'> & { 'source-layer'?: string }): LayerSpecification {
  return (c.type === 'background' ? c : { source: FUENTE, ...c }) as LayerSpecification;
}

/** Ancho de vía según el zoom (en píxeles de pantalla). */
const ancho = (pares: [number, number][]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...pares.flat()] as ExpressionSpecification;

export function estiloBase(o: OpcionesEstiloBase): StyleSpecification {
  const capas: LayerSpecification[] = [
    capa({ id: 'fondo', type: 'background', paint: { 'background-color': P.fondo } }),
    capa({ id: 'tierra', type: 'fill', 'source-layer': 'earth', paint: { 'fill-color': P.tierra } }),
    capa({
      id: 'cobertura', type: 'fill', 'source-layer': 'landcover',
      paint: {
        'fill-color': ['match', ['get', 'kind'],
          'forest', P.bosque, 'grassland', P.pasto, 'scrub', P.pasto, 'farmland', P.cultivo, 'urban_area', P.urbano,
          P.tierra],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 12, 0.5],
      },
    }),
    capa({
      id: 'usos', type: 'fill', 'source-layer': 'landuse',
      filter: ['!', ['in', ['get', 'kind'], ['literal', ['pedestrian', 'runway', 'taxiway', 'aerodrome']]]],
      paint: {
        'fill-color': ['match', ['get', 'kind'],
          ['park', 'nature_reserve', 'national_park', 'protected_area', 'garden', 'playground', 'golf_course',
            'pitch', 'recreation_ground', 'zoo', 'cemetery'], P.parque,
          ['forest', 'wood'], P.bosque,
          ['grass', 'grassland', 'meadow', 'scrub', 'heath', 'village_green', 'allotments'], P.pasto,
          ['farmland', 'farm', 'farmyard', 'orchard', 'plant_nursery', 'vineyard'], P.cultivo,
          ['industrial', 'quarry', 'railway', 'military', 'landfill', 'brownfield'], P.industrial,
          ['residential', 'commercial', 'retail', 'school', 'university', 'college', 'hospital'], P.urbano,
          P.urbano],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.6, 13, 1],
      },
    }),
    capa({
      id: 'agua', type: 'fill', 'source-layer': 'water',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': P.agua },
    }),
    capa({
      id: 'cauces', type: 'line', 'source-layer': 'water',
      filter: ['all', ['==', ['geometry-type'], 'LineString'], ['in', ['get', 'kind'], ['literal', ['river', 'stream', 'canal', 'ditch', 'drain']]]],
      minzoom: 9,
      paint: {
        'line-color': P.aguaBorde,
        'line-width': ['match', ['get', 'kind'], 'river', ancho([[9, 0.8], [13, 2.2], [17, 6]]), ancho([[11, 0.4], [14, 1], [17, 2.2]])],
      },
    }),
    capa({
      id: 'edificios', type: 'fill', 'source-layer': 'buildings', minzoom: 14,
      paint: {
        'fill-color': P.edificio, 'fill-outline-color': P.edificioBorde,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 0.9],
      },
    }),
    // ── vías: borde y relleno por jerarquía ──
    capa({
      id: 'sendas', type: 'line', 'source-layer': 'roads', minzoom: 14,
      filter: ['==', ['get', 'kind'], 'path'],
      paint: { 'line-color': P.sendero, 'line-width': ancho([[14, 0.5], [18, 1.6]]), 'line-dasharray': [2, 1.5] },
    }),
    capa({
      id: 'ferrocarril', type: 'line', 'source-layer': 'roads', minzoom: 11,
      filter: ['==', ['get', 'kind'], 'rail'],
      paint: { 'line-color': P.ferrocarril, 'line-width': ancho([[11, 0.6], [16, 1.8]]), 'line-dasharray': [3, 2] },
    }),
    capa({
      id: 'vias-borde', type: 'line', 'source-layer': 'roads', minzoom: 12,
      filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': P.viaBorde,
        'line-width': ['match', ['get', 'kind'],
          'highway', ancho([[12, 3.2], [15, 8], [18, 22]]),
          'major_road', ancho([[12, 2.4], [15, 6.5], [18, 18]]),
          ancho([[13, 1.4], [15, 4], [18, 12]])],
      },
    }),
    capa({
      id: 'vias', type: 'line', 'source-layer': 'roads',
      filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['match', ['get', 'kind'], 'highway', P.autopista, 'major_road', P.principal, P.secundaria],
        'line-width': ['match', ['get', 'kind'],
          'highway', ancho([[6, 0.5], [12, 2], [15, 6], [18, 18]]),
          'major_road', ancho([[8, 0.3], [12, 1.4], [15, 5], [18, 15]]),
          ancho([[12, 0.4], [13, 0.6], [15, 2.8], [18, 10]])],
        // a zoom bajo las vías son líneas finas grises, como en el mapa de Google atenuado
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 11, 1],
      },
    }),
    capa({
      id: 'vias-lejos', type: 'line', 'source-layer': 'roads', maxzoom: 12,
      filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major_road']]],
      paint: { 'line-color': P.viaBorde, 'line-width': ancho([[6, 0.4], [11, 1]]), 'line-gap-width': ancho([[6, 0.4], [11, 1.2]]) },
    }),
    capa({
      id: 'limites', type: 'line', 'source-layer': 'boundaries',
      filter: ['<=', ['to-number', ['get', 'kind_detail'], 4], 4],
      paint: { 'line-color': P.limite, 'line-width': ancho([[4, 0.6], [10, 1.2]]), 'line-dasharray': [3, 2] },
    }),
    // ── rótulos ──
    capa({
      id: 'rotulo-agua', type: 'symbol', 'source-layer': 'water', minzoom: 13,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: {
        'symbol-placement': 'line', 'text-field': NOMBRE, 'text-font': ['Noto Sans Italic'],
        'text-size': 11, 'text-letter-spacing': 0.05,
      },
      paint: { 'text-color': P.textoAgua, 'text-halo-color': P.halo, 'text-halo-width': 1.2 },
    }),
    capa({
      id: 'rotulo-vias', type: 'symbol', 'source-layer': 'roads', minzoom: 14,
      filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]],
      layout: {
        'symbol-placement': 'line', 'text-field': NOMBRE, 'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 13],
      },
      paint: { 'text-color': P.textoSuave, 'text-halo-color': P.halo, 'text-halo-width': 1.5 },
    }),
    capa({
      id: 'rotulo-barrios', type: 'symbol', 'source-layer': 'places', minzoom: 13,
      filter: ['==', ['get', 'kind'], 'neighbourhood'],
      layout: {
        'text-field': NOMBRE, 'text-font': ['Noto Sans Regular'], 'text-transform': 'uppercase',
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 9.5, 17, 12], 'text-letter-spacing': 0.08,
        'text-max-width': 7,
      },
      paint: { 'text-color': P.textoSuave, 'text-halo-color': P.halo, 'text-halo-width': 1.4 },
    }),
    capa({
      id: 'rotulo-lugares', type: 'symbol', 'source-layer': 'places',
      filter: ['==', ['get', 'kind'], 'locality'],
      layout: {
        'text-field': NOMBRE, 'text-font': ['Noto Sans Medium'],
        'symbol-sort-key': ['get', 'min_zoom'],
        'text-size': ['interpolate', ['linear'], ['zoom'],
          6, ['match', ['get', 'kind_detail'], 'city', 12, 'town', 10, 9],
          12, ['match', ['get', 'kind_detail'], 'city', 16, 'town', 14, 12],
          15, ['match', ['get', 'kind_detail'], 'city', 18, 'town', 16, 13]],
        'text-max-width': 8,
      },
      paint: { 'text-color': P.texto, 'text-halo-color': P.halo, 'text-halo-width': 1.6 },
    }),
    capa({
      id: 'rotulo-regiones', type: 'symbol', 'source-layer': 'places', maxzoom: 8,
      filter: ['in', ['get', 'kind'], ['literal', ['region', 'country']]],
      layout: {
        'text-field': NOMBRE, 'text-font': ['Noto Sans Regular'], 'text-transform': 'uppercase',
        'text-size': 11, 'text-letter-spacing': 0.12,
      },
      paint: { 'text-color': P.textoSuave, 'text-halo-color': P.halo, 'text-halo-width': 1.4 },
    }),
  ];

  return {
    version: 8,
    glyphs: o.glifos,
    sources: {
      [FUENTE]: {
        type: 'vector',
        url: `pmtiles://${o.pmtiles}`,
        attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© colaboradores de OpenStreetMap</a>'
          + ' · <a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a>',
      },
    },
    layers: capas,
  };
}

/** Capa de la que cuelgan las capas superpuestas (relieve, satélite): encima del suelo y debajo de vías y rótulos. */
export const CAPA_BAJO_VIAS = 'edificios';
/** Primera capa de rótulos del mapa base: el croquis de veredas va debajo para no tapar los nombres. */
export const PRIMER_ROTULO = 'rotulo-agua';
