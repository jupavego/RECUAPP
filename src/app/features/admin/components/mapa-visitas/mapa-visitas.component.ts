import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, computed, effect, inject, input, signal, viewChild,
} from '@angular/core';
import maplibregl, { type ExpressionSpecification, type GeoJSONSource } from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import { urlDatos } from '../../../../core/datos/url-datos';
import { LugarVisitas } from '../../services/visitas.service';
import { duracion, numero } from '../../utils/formato';
import { PropMunicipio, buscadorDeMunicipios, paisEs, regionEs, repartir } from '../../utils/zona';

/**
 * Franjas de antigüedad de la visita; el color va del rojo (reciente) al azul (hace casi un mes). Los puntos se pintan
 * translúcidos, así que donde se juntan varios el color se acumula: por eso el tono claro usa colores profundos (se
 * oscurece al sumarse) y el tema oscuro, colores vivos (se enciende).
 */
const FRANJAS = [
  { k: 0, hasta: 3, n: 'Últimos 3 días', corto: '3 días', color: '#C00A12', oscuro: '#FF5A52' },
  { k: 1, hasta: 7, n: 'Hace 4 a 7 días', corto: '4 a 7', color: '#D96500', oscuro: '#FF9D3B' },
  { k: 2, hasta: 15, n: 'Hace 8 a 15 días', corto: '8 a 15', color: '#B98900', oscuro: '#FFD84A' },
  { k: 3, hasta: 30, n: 'Hace 16 a 30 días', corto: '16 a 30', color: '#1C5CA6', oscuro: '#6DB1F5' },
] as const;

/** Colombia con San Andrés y Providencia */
const COLOMBIA: [number, number, number, number] = [-81.9, -4.35, -66.7, 13.5];

type Municipio = GeoJSON.Feature<GeoJSON.MultiPolygon, PropMunicipio>;
interface FilaMunicipio { c: string; n: string; d: string; franjas: number[]; total: number; paginas: number; segundos: number; acciones: number }
interface SinPunto { nombre: string; visitas: number }

/** Mapa político de Colombia por municipio con un punto por cada visita de los últimos 30 días. */
@Component({
  selector: 'app-mapa-visitas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mapa-visitas.component.html',
  styleUrl: './mapa-visitas.component.scss',
})
export class MapaVisitasComponent implements AfterViewInit, OnDestroy {
  private readonly zona = inject(NgZone);
  private readonly lienzo = viewChild.required<ElementRef<HTMLDivElement>>('lienzo');

  readonly lugares = input.required<LugarVisitas[]>();
  readonly franjas = FRANJAS;
  readonly encendidas = signal<ReadonlySet<number>>(new Set([0, 1, 2, 3]));
  readonly error = signal('');
  readonly oscuro = signal(false);
  readonly pista = signal<{ x: number; y: number; izq: boolean; f: FilaMunicipio } | null>(null);
  private readonly municipios = signal<Municipio[]>([]);
  private readonly listo = signal(false);

  private mapa?: maplibregl.Map;
  private vigiaTema?: MutationObserver;
  private vigiaTam?: ResizeObserver;

  readonly numero = numero;
  readonly duracion = duracion;

  /** cada lugar con su municipio; lo que no se pudo ubicar queda aparte, con su motivo */
  private readonly ubicadas = computed(() => {
    const buscar = buscadorDeMunicipios(this.municipios().map(m => m.properties));
    const filas = new Map<string, FilaMunicipio>();
    const totales = [0, 0, 0, 0];
    const fuera = new Map<string, number>(), soloDepto = new Map<string, number>(), sinCiudad = new Map<string, number>();
    let sinZona = 0;
    const sumar = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
    for (const l of this.lugares()) {
      const franja = FRANJAS.findIndex(f => l.hace < f.hasta);
      if (franja < 0) continue;
      if (l.pais && l.pais !== 'CO') { sumar(fuera, [l.ciudad, paisEs(l.pais)].filter(Boolean).join(', '), l.visitas); continue; }
      if (!l.region && !l.ciudad) { sinZona += l.visitas; continue; }
      const m = buscar(l.region, l.ciudad);
      if (!m) {
        if (l.ciudad) sumar(sinCiudad, [l.ciudad, regionEs(l.region)].filter(Boolean).join(', '), l.visitas);
        else sumar(soloDepto, regionEs(l.region), l.visitas);
        continue;
      }
      let f = filas.get(m.c);
      if (!f) filas.set(m.c, f = { c: m.c, n: m.n, d: m.d, franjas: [0, 0, 0, 0], total: 0, paginas: 0, segundos: 0, acciones: 0 });
      f.franjas[franja] += l.visitas; f.total += l.visitas; totales[franja] += l.visitas;
      f.paginas += l.paginas; f.segundos += l.segundos; f.acciones += l.acciones;
    }
    const lista = (m: Map<string, number>): SinPunto[] => [...m].map(([nombre, visitas]) => ({ nombre, visitas })).sort((a, b) => b.visitas - a.visitas);
    return { filas, totales, sinZona, fuera: lista(fuera), soloDepto: lista(soloDepto), sinCiudad: lista(sinCiudad) };
  });

  readonly totales = computed(() => this.ubicadas().totales);
  /** municipios con visitas en las franjas encendidas, de más a menos */
  readonly tabla = computed(() => {
    const on = this.encendidas();
    return [...this.ubicadas().filas.values()]
      .map(f => ({ ...f, visibles: f.franjas.reduce((s, n, i) => s + (on.has(i) ? n : 0), 0) }))
      .filter(f => f.visibles > 0)
      .sort((a, b) => b.visibles - a.visibles || a.n.localeCompare(b.n, 'es'));
  });
  readonly enMapa = computed(() => this.tabla().reduce((s, f) => s + f.visibles, 0));

  /** visitas que no tienen punto, por motivo */
  readonly sinPunto = computed(() => {
    const u = this.ubicadas();
    const suma = (l: SinPunto[]) => l.reduce((s, x) => s + x.visitas, 0);
    return [
      { n: 'Sin ubicación', detalle: 'La medición no recibió la zona.', visitas: u.sinZona, lista: [] as SinPunto[] },
      { n: 'Solo se conoce el departamento', detalle: '', visitas: suma(u.soloDepto), lista: u.soloDepto },
      { n: 'El nombre no corresponde a un municipio', detalle: '', visitas: suma(u.sinCiudad), lista: u.sinCiudad },
      { n: 'Fuera de Colombia', detalle: 'Puede ser un servidor y no una persona.', visitas: suma(u.fuera), lista: u.fuera },
    ].filter(x => x.visitas > 0);
  });

  private readonly puntos = computed<GeoJSON.FeatureCollection>(() => {
    const u = this.ubicadas();
    const features: GeoJSON.Feature[] = [];
    for (const m of this.municipios()) {
      const f = u.filas.get(m.properties.c);
      if (!f) continue;
      const lugares = repartir(f.total, m.properties.p, m.geometry.coordinates);
      let i = 0;
      f.franjas.forEach((n, k) => {
        for (let j = 0; j < n; j++) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: lugares[i++] }, properties: { k } });
      });
    }
    return { type: 'FeatureCollection', features };
  });

  private readonly rotulos = computed<GeoJSON.FeatureCollection>(() => {
    const visibles = new Map(this.tabla().map(f => [f.c, f.visibles]));
    return {
      type: 'FeatureCollection',
      features: this.municipios().filter(m => visibles.has(m.properties.c)).map(m => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: m.properties.p },
        properties: { n: m.properties.n, v: visibles.get(m.properties.c) },
      })),
    };
  });

  constructor() {
    effect(() => {
      const puntos = this.puntos(), rotulos = this.rotulos(), on = [...this.encendidas()];
      if (!this.listo() || !this.mapa) return;
      (this.mapa.getSource('visitas') as GeoJSONSource).setData(puntos);
      (this.mapa.getSource('rotulos') as GeoJSONSource).setData(rotulos);
      this.mapa.setFilter('visitas', ['in', ['get', 'k'], ['literal', on]]);
    });
  }

  ngAfterViewInit(): void {
    this.zona.runOutsideAngular(() => { void this.crear(); });
  }

  ngOnDestroy(): void {
    this.vigiaTema?.disconnect();
    this.vigiaTam?.disconnect();
    this.mapa?.remove();
    this.mapa = undefined;
    this.destruido = true;
  }
  private destruido = false;

  alternar(k: number): void {
    const s = new Set(this.encendidas());
    if (s.has(k)) s.delete(k); else s.add(k);
    this.encendidas.set(s);
  }

  verPais(): void { this.mapa?.fitBounds(COLOMBIA, { padding: 12 }); }

  irA(c: string): void {
    const m = this.municipios().find(x => x.properties.c === c);
    if (!m || !this.mapa) return;
    const b = new maplibregl.LngLatBounds();
    m.geometry.coordinates.forEach(p => p[0].forEach(q => b.extend(q as [number, number])));
    this.mapa.fitBounds(b, { padding: 60, maxZoom: 10 });
    if (matchMedia('(max-width: 1023px)').matches) this.lienzo().nativeElement.scrollIntoView({ block: 'center' });
  }

  private async crear(): Promise<void> {
    const base = new URL('.', document.baseURI).href;
    if (!document.getElementById('estilos-maplibre')) {
      const hoja = document.createElement('link');
      hoja.id = 'estilos-maplibre'; hoja.rel = 'stylesheet'; hoja.href = base + 'maplibre-gl.css';
      document.head.appendChild(hoja);
    }
    let datos: GeoJSON.FeatureCollection;
    try {
      const r = await fetch(base + urlDatos('data/mapa/colombia-municipios.json'));
      if (!r.ok) throw new Error(String(r.status));
      datos = await r.json();
    } catch {
      this.zona.run(() => this.error.set('No se pudo cargar el mapa de municipios. Recarga la página para intentarlo de nuevo.'));
      return;
    }
    if (this.destruido) return;
    const municipios = datos.features.filter(f => f.geometry.type === 'MultiPolygon') as Municipio[];
    const deptos = datos.features.filter(f => f.geometry.type === 'MultiLineString');
    this.zona.run(() => this.municipios.set(municipios));

    const vacia: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: this.lienzo().nativeElement,
        bounds: COLOMBIA, fitBoundsOptions: { padding: 12 }, minZoom: 3, maxZoom: 12,
        dragRotate: false, pitchWithRotate: false, attributionControl: false, cooperativeGestures: true,
        locale: {
          'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar',
          'CooperativeGesturesHandler.WindowsHelpText': 'Usa Ctrl y la rueda para acercar el mapa',
          'CooperativeGesturesHandler.MacHelpText': 'Usa ⌘ y la rueda para acercar el mapa',
          'CooperativeGesturesHandler.MobileHelpText': 'Usa dos dedos para mover el mapa',
        },
        style: {
          version: 8,
          glyphs: base + urlDatos('data/mapa/base/glifos/{fontstack}/{range}.pbf'),
          sources: {
            municipios: { type: 'geojson', data: { type: 'FeatureCollection', features: municipios }, tolerance: 0.2 },
            deptos: { type: 'geojson', data: { type: 'FeatureCollection', features: deptos }, tolerance: 0.2 },
            visitas: { type: 'geojson', data: vacia },
            rotulos: { type: 'geojson', data: vacia },
          },
          layers: [
            { id: 'fondo', type: 'background' },
            { id: 'municipios', type: 'fill', source: 'municipios' },
            { id: 'limites', type: 'line', source: 'municipios', paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.35, 8, 1] } },
            { id: 'deptos', type: 'line', source: 'deptos', paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.9, 8, 2] } },
            { id: 'elegido', type: 'line', source: 'municipios', filter: ['==', ['get', 'c'], ''], paint: { 'line-width': 2 } },
            {
              id: 'visitas', type: 'circle', source: 'visitas',
              layout: { 'circle-sort-key': ['-', 0, ['get', 'k']] },   // las recientes quedan encima
              paint: {
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 3.2, 7, 5, 10, 8],
                // un punto solo se ve tenue; varios encima se acercan al color pleno
                'circle-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.34, 10, 0.42],
                'circle-stroke-width': 0.6,
                'circle-stroke-opacity': 0.4,
              },
            },
            {
              id: 'rotulos', type: 'symbol', source: 'rotulos', minzoom: 5.4,
              layout: {
                'text-field': ['get', 'n'], 'text-font': ['Noto Sans Medium'], 'text-size': 11.5,
                'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9,
                'symbol-sort-key': ['-', 0, ['get', 'v']],
              },
              paint: { 'text-halo-width': 1.6 },
            },
          ],
        },
      });
    } catch {
      this.zona.run(() => this.error.set('Este navegador no puede dibujar el mapa (WebGL desactivado). La tabla de municipios sigue disponible.'));
      return;
    }
    this.mapa = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('error', e => console.warn('[mapa de visitas]', e.error?.message ?? e));
    m.on('load', () => {
      if (this.destruido) return;
      this.pintar(m);
      this.vigiaTema = new MutationObserver(() => this.pintar(m));
      this.vigiaTema.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      this.vigiaTam = new ResizeObserver(() => m.resize());
      this.vigiaTam.observe(this.lienzo().nativeElement);
      this.zona.run(() => this.listo.set(true));
    });
    const mostrar = (e: maplibregl.MapLayerMouseEvent) => {
      const p = e.features?.[0]?.properties as { c: string; n: string; d: string } | undefined;
      if (!p) return;
      m.setFilter('elegido', ['==', ['get', 'c'], p.c]);
      const f = this.ubicadas().filas.get(p.c) ?? { c: p.c, n: p.n, d: p.d, franjas: [0, 0, 0, 0], total: 0, paginas: 0, segundos: 0, acciones: 0 };
      this.zona.run(() => this.pista.set({ x: e.point.x, y: e.point.y, izq: e.point.x > m.getContainer().clientWidth / 2, f }));
    };
    m.on('mousemove', 'municipios', mostrar);
    m.on('click', 'municipios', mostrar);
    m.on('mouseleave', 'municipios', () => {
      m.setFilter('elegido', ['==', ['get', 'c'], '']);
      this.zona.run(() => this.pista.set(null));
    });
    m.on('movestart', () => { if (this.pista()) this.zona.run(() => this.pista.set(null)); });
  }

  /** colores del mapa según el tema claro u oscuro de la app */
  private pintar(m: maplibregl.Map): void {
    const oscuro = document.documentElement.classList.contains('tema-oscuro');
    const c = oscuro
      ? { fondo: '#121A14', tierra: '#26362B', limite: '#3F5645', depto: '#7F9A82', texto: '#E8EFE4', halo: '#16201A' }
      : { fondo: '#E9EFF0', tierra: '#FBF9F5', limite: '#CBD3C6', depto: '#7F9080', texto: '#29422F', halo: '#FFFFFF' };
    const color: ExpressionSpecification = ['match', ['get', 'k'], ...FRANJAS.flatMap(f => [f.k, oscuro ? f.oscuro : f.color]), FRANJAS[3].color] as unknown as ExpressionSpecification;
    this.zona.run(() => this.oscuro.set(oscuro));
    m.setPaintProperty('visitas', 'circle-color', color);
    m.setPaintProperty('visitas', 'circle-stroke-color', color);
    m.setPaintProperty('fondo', 'background-color', c.fondo);
    m.setPaintProperty('municipios', 'fill-color', c.tierra);
    m.setPaintProperty('limites', 'line-color', c.limite);
    m.setPaintProperty('deptos', 'line-color', c.depto);
    m.setPaintProperty('elegido', 'line-color', c.texto);
    m.setPaintProperty('rotulos', 'text-color', c.texto);
    m.setPaintProperty('rotulos', 'text-halo-color', c.halo);
  }
}
