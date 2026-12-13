import {
  AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, OnDestroy, ViewChild,
  computed, effect, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import maplibregl, {
  type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike, type MapGeoJSONFeature,
  type MapMouseEvent,
} from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type * as GeoJSON from 'geojson';
import { MapaService, MunicipiosData, Municipio, Punto, Territorio, Zona } from '../../services/mapa.service';
import {
  ColorMunicipio, ColorSegmento, SUBREGIONES,
  coloresDeSegmentos, coloresPorMunicipio,
} from '../../utils/paleta';
import { CAPA_BAJO_VIAS, PRIMER_ROTULO, estiloBase } from '../../utils/estilo-base';
import { decodeGeometria } from '../../utils/polyline';
import { CATEGORIA, CATEGORIAS } from '../../utils/puntos';

/** Municipio que se elige al abrir el mapa (mientras dure la etapa de pruebas). */
const MUNICIPIO_INICIAL = 'Girardota';

const TIPOS_ZONA: Record<string, string> = {
  CM: 'cabecera municipal', CO: 'centro poblado', CA: 'caserío', IN: 'inspección',
};

/**
 * Mapa base: recorte PMTiles de Protomaps (OpenStreetMap, ODbL) servido desde public/, sin clave ni facturación.
 * Se regenera con scripts/mapa2d/recortar_pmtiles.py.
 */
const BASE_PMTILES = 'data/mapa/base/girardota.pmtiles';
const BASE_GLIFOS = 'data/mapa/base/glifos/{fontstack}/{range}.pbf';

/** Relieve sombreado de «Relieve»: Terrain Tiles de AWS Open Data (Mapzen; SRTM/GMTED de USGS), sin clave. */
const RELIEVE_TESELAS = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const RELIEVE_CREDITO = '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Relieve: Mapzen, USGS (SRTM, GMTED2010), NOAA</a>';

/**
 * «Satélite» usa la misma ortofoto del mapa 3D (solo cubre Girardota), con sus créditos leídos de
 * data/fuentes.json: cuando la ortofoto se reemplace por una de uso comercial libre, el 2D la hereda sola.
 */
const ORTOFOTO = 'data/mapa3d/ortofoto-49.jpg';
const ORTOFOTO_RECUADRO = 'data/mapa3d/relieve-49.json';   // la ortofoto cubre el mismo recuadro que el relieve
const FUENTES = 'data/fuentes.json';

/** Google Maps usa teselas de 256 px y MapLibre de 512: el mismo encuadre es un zoom menos en MapLibre. */
const ZOOM_MAX = 18;

/** El protocolo pmtiles:// se registra una sola vez por página. */
let protocoloPmtiles = false;

/** Corregimientos y veredas de un municipio, dibujados solo como contexto al filtrar por subregión. */
interface ContextoSubregion { id: number; t: Territorio; }

interface Estado {
  /** opacidad base de los rellenos, 0–1 */
  op: number;
  verV: boolean;
  verC: boolean;
  data: MunicipiosData;
  sub: string | null;
  mid: number | null;
  terr: Territorio | null;
  ctx: ContextoSubregion[];
  ci: number | null;
  vi: number | null;
}

/** Los contornos de todas las zonas se dibujan 35 % más gruesos que su grosor base. */
const FACTOR_GROSOR = 1.35;
/** Corregimientos y veredas llevan además un 30 % extra sobre el factor general. */
const FACTOR_ZONAS = 1.3;
const grosor = (px: number, extra = 1): number => px * FACTOR_GROSOR * extra;

type Anillo = [number, number][];
type Caja = [number, number, number, number];   // [oeste, sur, este, norte]

/** Área con signo (positiva = antihoraria) de un anillo en lng/lat. */
function areaFirmada(a: Anillo): number {
  let s = 0;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) s += (a[j][0] - a[i][0]) * (a[j][1] + a[i][1]);
  return s / 2;
}

/**
 * Multipolígono con huecos -> geometría GeoJSON. MapLibre separa exterior y huecos por el sentido de giro,
 * así que los anillos se orientan como pide RFC 7946 (exterior antihorario, huecos horario).
 */
function geometriaDe(z: { g: Zona['g'] }): GeoJSON.MultiPolygon {
  return {
    type: 'MultiPolygon',
    coordinates: decodeGeometria(z.g).map(poligono => poligono.map((anillo, i) => {
      const a: Anillo = anillo.map(([lat, lng]) => [lng, lat]);
      const antihorario = areaFirmada(a) > 0;
      return (i === 0) !== antihorario ? a.reverse() : a;
    })),
  };
}

function cajaDe(g: GeoJSON.MultiPolygon): Caja {
  const c: Caja = [Infinity, Infinity, -Infinity, -Infinity];
  g.coordinates.forEach(p => p.forEach(r => r.forEach(([x, y]) => {
    if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y;
    if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y;
  })));
  return c;
}

const unirCajas = (a: Caja, b: Caja): Caja =>
  [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

const coleccion = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const VACIA = coleccion([]);

/** Valor de estado de cada polígono (lo que Google recibía en setOptions). */
const est = (clave: string, defecto: number | string): ExpressionSpecification =>
  ['coalesce', ['feature-state', clave], defecto];

/** Capas clicables, de la de más arriba a la de más abajo (como el zIndex de Google). */
const CAPAS_CLIC = ['puntos-elegido', 'puntos', 'veredas-relleno', 'municipios-relleno'];

@Component({
  selector: 'app-mapa-libre',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterLink],
  templateUrl: './mapa-libre.component.html',
  styleUrl: './mapa-libre.component.scss',
})
export class MapaLibreComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly api = inject(MapaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ruta = inject(ActivatedRoute);
  /** Punto con el que se llegó desde el mapa 3D (?punto=…&lat=…&lng=…&desde=3d): se elige al cargar y permite volver. */
  private punto3dUsado = false;
  readonly desde3d = signal<{ punto: string; lat: number; lng: number } | null>(null);

  @ViewChild('lienzo', { static: true }) private lienzo!: ElementRef<HTMLDivElement>;
  @ViewChild('pista', { static: true }) private pista!: ElementRef<HTMLDivElement>;

  // ── Filtros ────────────────────────────────────────────────────────────────
  readonly data = signal<MunicipiosData | null>(null);
  readonly subregion = signal<string | null>(null);
  readonly muniId = signal<number | null>(null);
  readonly corrIdx = signal<number | null>(null);
  readonly verIdx = signal<number | null>(null);
  readonly territorio = signal<Territorio | null>(null);
  readonly contexto = signal<ContextoSubregion[]>([]);
  readonly cargandoTerritorio = signal(false);
  readonly error = signal<string | null>(null);
  private readonly listo = signal(false);

  // ── Controles del mapa ─────────────────────────────────────────────────────
  /** opacidad de los rellenos, en % (0 = solo contornos) */
  readonly relleno = signal(20);
  readonly verVeredas = signal(true);
  readonly verCorregimientos = signal(true);
  readonly tipoMapa = signal<'roadmap' | 'satellite' | 'terrain'>('roadmap');
  /** la leyenda y los controles viven en un panel aparte, junto al mapa */
  readonly leyenda = signal(true);

  // ── Puntos de interés (instituciones, cultura, justicia…) ─────────────────
  readonly categorias = CATEGORIAS;
  /** puntos del municipio elegido que ya tienen ubicación en el mapa */
  readonly puntos = signal<Punto[]>([]);
  readonly puntoSel = signal<Punto | null>(null);
  readonly catsOcultas = signal<ReadonlySet<string>>(new Set(CATEGORIAS.filter(c => !c.visible).map(c => c.id)));

  readonly cuentaPuntos = computed(() => {
    const cuenta = new Map<string, number>();
    this.puntos().forEach(p => cuenta.set(p.c, (cuenta.get(p.c) ?? 0) + 1));
    return cuenta;
  });
  readonly categoriaSel = computed(() => {
    const p = this.puntoSel();
    return p ? CATEGORIA.get(p.c)! : null;
  });

  readonly subregiones = computed(() => {
    const cuenta = new Map<string, number>();
    this.data()?.municipios.forEach(m => cuenta.set(m.s, (cuenta.get(m.s) ?? 0) + 1));
    return SUBREGIONES
      .filter(n => cuenta.has(n))
      .map(nombre => ({ nombre, n: cuenta.get(nombre)! }));
  });

  readonly municipios = computed(() => {
    const sub = this.subregion();
    return (this.data()?.municipios ?? [])
      .filter(m => !sub || m.s === sub)
      .sort((a, b) => a.n.localeCompare(b.n, 'es'));
  });

  readonly municipio = computed<Municipio | null>(() => {
    const id = this.muniId();
    return id == null ? null : this.data()?.municipios[id] ?? null;
  });

  readonly corregimientos = computed(() =>
    (this.territorio()?.c ?? [])
      .map((z, idx) => ({ idx, n: z.n }))
      .sort((a, b) => a.n.localeCompare(b.n, 'es')));

  readonly veredas = computed(() => {
    const ci = this.corrIdx();
    return (this.territorio()?.v ?? [])
      .map((z, idx) => ({
        idx, cr: z.cr ?? null,
        n: z.n + (z.t && z.t !== 'VE' ? ` · ${TIPOS_ZONA[z.t] ?? 'zona'}` : ''),
      }))
      .filter(z => ci == null || z.cr === ci)
      .sort((a, b) => a.n.localeCompare(b.n, 'es'));
  });

  readonly nombreCorr = computed(() => {
    const ci = this.corrIdx();
    return ci == null ? null : this.territorio()?.c[ci]?.n ?? null;
  });
  readonly nombreVereda = computed(() => {
    const vi = this.verIdx();
    return vi == null ? null : this.territorio()?.v[vi]?.n ?? null;
  });
  readonly hayFiltro = computed(() => this.corrIdx() != null || this.verIdx() != null);

  // ── Mapa (MapLibre corre fuera de la zona de Angular) ──────────────────────
  private mapa?: maplibregl.Map;
  private colores = new Map<number, ColorMunicipio>();
  private municipiosCreados = false;
  private limitesMunicipio = new Map<number, Caja>();
  private limitesVereda: Caja[] = [];
  private coloresVereda: ColorSegmento[] = [];
  private limitesCorr: Caja[] = [];
  private territorioPintado: Territorio | null = null;
  private contextoPintado: ContextoSubregion[] = [];
  /** cuántas veredas y corregimientos tienen estado en el mapa (para limpiarlo al cambiar de municipio) */
  private zonasConEstado = { v: 0, c: 0 };
  private puntosPintados: Punto[] | null = null;
  private encuadreClave = '';
  private ultimoEstado?: Estado;
  private observador?: ResizeObserver;
  /** créditos de la ortofoto, leídos de data/fuentes.json la primera vez que se pide «Satélite» */
  private satelitePedido = false;
  private creditoSatelite = '';
  private creditos?: maplibregl.AttributionControl;

  constructor() {
    const q = this.ruta.snapshot.queryParamMap;
    if (q.get('desde') === '3d' && q.get('punto')) {
      this.desde3d.set({ punto: q.get('punto')!, lat: Number(q.get('lat')), lng: Number(q.get('lng')) });
    }
    this.api.municipios$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: d => {
        this.colores = coloresPorMunicipio(d.municipios);
        this.data.set(d);
        // En pruebas el mapa abre ya en Girardota, el único municipio con puntos de interés.
        const inicial = d.municipios.find(m => m.n === MUNICIPIO_INICIAL);
        if (inicial) this.onMunicipio(String(inicial.id));
      },
      error: () => this.error.set('No se pudieron cargar los contornos del mapa.'),
    });

    effect(() => {
      const data = this.data();
      if (!this.listo() || !data) return;
      const estado: Estado = {
        data, sub: this.subregion(), mid: this.muniId(),
        op: this.relleno() / 100, verV: this.verVeredas(), verC: this.verCorregimientos(),
        terr: this.territorio(), ctx: this.contexto(), ci: this.corrIdx(), vi: this.verIdx(),
      };
      untracked(() => this.zone.runOutsideAngular(() => this.pintar(estado)));
    });

    effect(() => {
      const puntos = this.puntos();
      const ocultas = this.catsOcultas();
      const sel = this.puntoSel();
      if (!this.listo()) return;
      untracked(() => this.zone.runOutsideAngular(() => this.pintarPuntos(puntos, ocultas, sel)));
    });
  }

  /**
   * Antes el mapa esperaba en desarrollo al botón «Cargar mapa» porque cada carga de Google Maps se facturaba.
   * Con MapLibre y teselas propias no hay facturación: carga siempre. Se conserva la señal (siempre false) y
   * cargarMapa() por compatibilidad con quien los llame (p. ej. scripts/linea_base/capturar.py).
   */
  readonly esperaCarga = signal(false);

  ngAfterViewInit(): void {
    this.iniciarMapa();
  }

  cargarMapa(): void {
    this.esperaCarga.set(false);
    if (!this.mapa) this.iniciarMapa();
  }

  private iniciarMapa(): void {
    this.zone.runOutsideAngular(() => {
      if (!protocoloPmtiles) {
        maplibregl.addProtocol('pmtiles', new Protocol().tile);
        protocoloPmtiles = true;
      }
      const base = new URL('.', document.baseURI).href;
      if (!document.getElementById('estilos-maplibre')) {
        const hoja = document.createElement('link');
        hoja.id = 'estilos-maplibre'; hoja.rel = 'stylesheet'; hoja.href = base + 'maplibre-gl.css';
        document.head.appendChild(hoja);
      }
      try {
        this.mapa = new maplibregl.Map({
          container: this.lienzo.nativeElement,
          style: estiloBase({ pmtiles: base + BASE_PMTILES, glifos: base + BASE_GLIFOS }),
          center: [-75.5, 7.0], zoom: 6, minZoom: 5, maxZoom: ZOOM_MAX,
          attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
          // los rótulos del mapa base, en español y sin cargar tipografías del sistema
          localIdeographFontFamily: false,
        });
      } catch {
        this.zone.run(() => this.error.set('No se pudo iniciar el mapa: este navegador no tiene WebGL.'));
        return;
      }
      const m = this.mapa;
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      m.addControl(new maplibregl.FullscreenControl({ container: this.lienzo.nativeElement.parentElement! }), 'top-right');
      m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
      this.ponerCreditos(false);

      m.on('error', ev => console.warn('[mapa 2D]', ev.error?.message ?? ev));
      m.on('load', () => {
        this.crearCapas(m);
        this.aplicarTipoMapa(this.tipoMapa());
        // El contenedor puede cambiar de tamaño tras crear el mapa: se re-encuadra al medirse.
        this.observador = new ResizeObserver(() => {
          m.resize();
          if (this.ultimoEstado) this.encuadrar(this.ultimoEstado, true);
        });
        this.observador.observe(this.lienzo.nativeElement);
        this.zone.run(() => this.listo.set(true));
      });
    });
  }

  ngOnDestroy(): void {
    this.observador?.disconnect();
    this.mapa?.remove();
  }

  // ── Acciones de los filtros ────────────────────────────────────────────────
  onSubregion(valor: string): void {
    const sub = valor || null;
    this.subregion.set(sub);
    const muni = this.municipio();
    if (muni && sub && muni.s !== sub) this.limpiarMunicipio();
    this.cargarContexto();
  }

  onMunicipio(valor: string): void {
    if (valor === '') { this.limpiarMunicipio(); return; }
    const id = Number(valor);
    if (id === this.muniId()) return;
    const muni = this.data()?.municipios[id];
    if (!muni) return;
    this.subregion.set(muni.s);
    this.contexto.set([]);
    this.muniId.set(id);
    this.corrIdx.set(null);
    this.verIdx.set(null);
    this.territorio.set(null);
    this.cargandoTerritorio.set(true);
    this.cargarPuntos(id);
    this.api.territorio(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: t => {
        if (this.muniId() !== id) return; // se eligió otro municipio mientras cargaba
        this.territorio.set(t);
        this.cargandoTerritorio.set(false);
      },
      error: () => {
        this.cargandoTerritorio.set(false);
        this.error.set('No se pudieron cargar los corregimientos y veredas de este municipio.');
      },
    });
  }

  onCorregimiento(valor: string): void {
    this.corrIdx.set(valor === '' ? null : Number(valor));
    this.verIdx.set(null);
  }

  onVereda(valor: string): void {
    this.verIdx.set(valor === '' ? null : Number(valor));
  }

  onCategoria(id: string, visible: boolean): void {
    const ocultas = new Set(this.catsOcultas());
    if (visible) ocultas.delete(id); else ocultas.add(id);
    this.catsOcultas.set(ocultas);
    if (this.puntoSel()?.c === id && !visible) this.puntoSel.set(null);
  }

  cerrarPunto(): void { this.puntoSel.set(null); }

  /** Solo se enlazan direcciones web http(s); el dato viene de un Excel. */
  webSegura(url: string | undefined): string | null {
    return url && /^https?:\/\//i.test(url) ? url : null;
  }

  onRelleno(valor: string): void { this.relleno.set(Number(valor)); }

  onTipoMapa(tipo: 'roadmap' | 'satellite' | 'terrain'): void {
    this.tipoMapa.set(tipo);
    this.zone.runOutsideAngular(() => this.aplicarTipoMapa(tipo));
  }

  /** «Mapa» es el mapa base solo; «Relieve» le suma el sombreado del terreno; «Satélite», la ortofoto. */
  private aplicarTipoMapa(tipo: 'roadmap' | 'satellite' | 'terrain'): void {
    const m = this.mapa;
    if (!m?.getLayer('relieve')) return;
    m.setLayoutProperty('relieve', 'visibility', tipo === 'terrain' ? 'visible' : 'none');
    if (tipo === 'satellite') this.asegurarSatelite(m);
    if (m.getLayer('satelite')) m.setLayoutProperty('satelite', 'visibility', tipo === 'satellite' ? 'visible' : 'none');
    this.ponerCreditos(tipo === 'satellite');
  }

  /**
   * Créditos visibles. Las fuentes vectoriales y de relieve traen los suyos; la ortofoto (fuente de imagen) no
   * admite «attribution», así que se agrega como crédito propio mientras se ve «Satélite».
   */
  private ponerCreditos(satelite: boolean): void {
    const m = this.mapa;
    if (!m) return;
    if (this.creditos) m.removeControl(this.creditos);
    const extra = satelite && this.creditoSatelite ? `Imagen: ${this.creditoSatelite}` : undefined;
    this.creditos = new maplibregl.AttributionControl({ compact: false, customAttribution: extra });
    m.addControl(this.creditos, 'bottom-right');
  }

  /** Crea la capa de la ortofoto la primera vez que se pide, con su recuadro y sus créditos. */
  private asegurarSatelite(m: maplibregl.Map): void {
    if (this.satelitePedido) return;
    this.satelitePedido = true;
    const base = new URL('.', document.baseURI).href;
    Promise.all([
      fetch(base + ORTOFOTO_RECUADRO).then(r => r.json()) as Promise<{ bbox: Caja }>,
      fetch(base + FUENTES).then(r => r.json()).catch(() => null) as Promise<{
        capas: { archivo: string; fuentes: { atribucion?: string }[] }[];
      } | null>,
    ]).then(([{ bbox: [o, s, e, n] }, fuentes]) => {
      if (!this.mapa || m.getSource('satelite')) return;
      const capa = fuentes?.capas.find(c => c.archivo === ORTOFOTO);
      const credito = capa?.fuentes.map(f => f.atribucion).filter(Boolean).join(' · ') || 'Ortofoto del mapa 3D';
      m.addSource('satelite', {
        type: 'image', url: base + ORTOFOTO,
        coordinates: [[o, n], [e, n], [e, s], [o, s]],
      });
      this.creditoSatelite = credito;
      this.ponerCreditos(this.tipoMapa() === 'satellite');
      m.addLayer({
        id: 'satelite', type: 'raster', source: 'satelite',
        layout: { visibility: this.tipoMapa() === 'satellite' ? 'visible' : 'none' },
        paint: { 'raster-fade-duration': 0 },
      }, 'municipios-relleno');   // tapa el mapa base salvo los rótulos; el croquis queda encima
    }).catch(() => {
      this.satelitePedido = false;
      this.zone.run(() => this.error.set('No se pudo cargar la imagen satelital.'));
    });
  }

  /** Vuelve a encuadrar lo que está filtrado (departamento, subregión, municipio o zona). */
  centrar(): void {
    const e = this.ultimoEstado;
    if (e) this.zone.runOutsideAngular(() => this.encuadrar(e, true));
  }

  /** Quita el corregimiento y la vereda; el municipio (Girardota) se queda. */
  limpiar(): void {
    this.corrIdx.set(null);
    this.verIdx.set(null);
  }

  /** Carga los puntos del municipio; todos vienen ya como coordenadas. */
  private cargarPuntos(id: number): void {
    this.puntos.set([]);
    this.puntoSel.set(null);
    this.api.puntos(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(lista => {
      if (this.muniId() !== id) return;
      this.puntos.set(lista);
      this.elegirPuntoDe3d(lista);
    });
  }

  /** Si se llegó desde el 3D, elige el punto (mismo nombre y la coordenada más cercana) y centra el mapa en él. */
  private elegirPuntoDe3d(lista: Punto[]): void {
    const o = this.desde3d();
    if (!o) return;
    this.desde3d.set({ ...o });                       // se consume una vez: un cambio de municipio no vuelve a elegirlo
    let mejor: Punto | null = null, dMejor = Infinity;
    for (const p of lista) {
      if (p.n !== o.punto || p.lat == null || p.lng == null) continue;
      const d = Math.hypot(p.lat - o.lat, p.lng - o.lng);
      if (d < dMejor) { dMejor = d; mejor = p; }
    }
    if (!mejor) return;
    this.puntoSel.set(mejor);
    const centrar = () => this.zone.runOutsideAngular(() => {
      this.mapa?.jumpTo({ zoom: 16, center: [mejor!.lng!, mejor!.lat!] });   // el zoom 17 de Google
    });
    setTimeout(centrar, 900);
    setTimeout(centrar, 2200);                        // por si el encuadre del municipio llega después
  }

  /** Con solo una subregión filtrada se dibujan los corregimientos y veredas de todos sus municipios. */
  private cargarContexto(): void {
    const sub = this.subregion();
    if (!sub || this.muniId() != null) { this.contexto.set([]); return; }
    const ids = (this.data()?.municipios ?? []).filter(m => m.s === sub).map(m => m.id);
    forkJoin(ids.map(id => this.api.territorio(id))).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ts => {
        if (this.subregion() !== sub || this.muniId() != null) return; // el filtro cambió mientras cargaba
        this.contexto.set(ts.map((t, i) => ({ id: ids[i], t })));
      },
      error: () => this.error.set('No se pudieron cargar los corregimientos y veredas de la subregión.'),
    });
  }

  private limpiarMunicipio(): void {
    this.puntos.set([]);
    this.puntoSel.set(null);
    this.contexto.set([]);
    this.muniId.set(null);
    this.corrIdx.set(null);
    this.verIdx.set(null);
    this.territorio.set(null);
    this.cargandoTerritorio.set(false);
  }

  // ── Dibujo ─────────────────────────────────────────────────────────────────
  /** Fuentes GeoJSON y capas del croquis; todo queda debajo de los rótulos del mapa base, salvo los puntos. */
  private crearCapas(m: maplibregl.Map): void {
    m.addSource('relieve-dem', {
      type: 'raster-dem', tiles: [RELIEVE_TESELAS], encoding: 'terrarium', tileSize: 256, maxzoom: 15,
      attribution: RELIEVE_CREDITO,
    });
    m.addLayer({
      id: 'relieve', type: 'hillshade', source: 'relieve-dem', layout: { visibility: 'none' },
      paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#5b5a4c', 'hillshade-highlight-color': '#fffdf6' },
    }, CAPA_BAJO_VIAS);

    for (const id of ['municipios', 'veredas', 'corregimientos', 'contexto', 'puntos']) {
      m.addSource(id, { type: 'geojson', data: VACIA });
    }
    const antes = PRIMER_ROTULO;
    const relleno = (id: string, source: string, filter?: maplibregl.FilterSpecification) => m.addLayer({
      id, type: 'fill', source, ...(filter ? { filter } : {}),
      paint: { 'fill-color': est('fc', '#000'), 'fill-opacity': est('fo', 0) },
    }, antes);
    const borde = (id: string, source: string, filter?: maplibregl.FilterSpecification) => m.addLayer({
      id, type: 'line', source, ...(filter ? { filter } : {}),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': est('sc', '#000'), 'line-opacity': est('so', 0), 'line-width': est('sw', 1) },
    }, antes);

    relleno('municipios-relleno', 'municipios');
    borde('municipios-borde', 'municipios');
    borde('municipios-elegido', 'municipios', ['==', ['id'], -1]);
    relleno('veredas-relleno', 'veredas');
    borde('veredas-borde', 'veredas');
    m.addLayer({
      id: 'contexto-veredas', type: 'line', source: 'contexto', filter: ['==', ['get', 'k'], 'v'],
      paint: { 'line-color': ['get', 'color'], 'line-opacity': 0.75, 'line-width': grosor(0.8, FACTOR_ZONAS) },
    }, antes);
    m.addLayer({
      id: 'contexto-corregimientos', type: 'line', source: 'contexto', filter: ['==', ['get', 'k'], 'c'],
      paint: { 'line-color': ['get', 'color'], 'line-opacity': 0.95, 'line-width': grosor(2, FACTOR_ZONAS) },
    }, antes);
    borde('corregimientos', 'corregimientos');
    borde('veredas-elegida', 'veredas', ['==', ['id'], -1]);

    const circulo = (id: string, filter: maplibregl.FilterSpecification) => m.addLayer({
      id, type: 'circle', source: 'puntos', filter,
      paint: {
        'circle-color': ['get', 'color'], 'circle-opacity': ['get', 'op'],
        'circle-radius': est('r', 6.5), 'circle-stroke-color': '#ffffff', 'circle-stroke-width': est('w', 2),
      },
    });
    circulo('puntos', ['boolean', true]);
    circulo('puntos-elegido', ['==', ['id'], -1]);

    // Rótulo flotante que sigue al cursor (lo que hacía rotular() con cada polígono de Google).
    m.on('mousemove', ev => {
      const f = this.tocado(m, ev);
      const pista = this.pista.nativeElement;
      m.getCanvas().style.cursor = f ? 'pointer' : '';
      if (!f) { pista.hidden = true; return; }
      pista.textContent = String(f.properties['rotulo'] ?? '');
      pista.style.left = `${ev.point.x + 12}px`;
      pista.style.top = `${ev.point.y + 12}px`;
      pista.hidden = false;
    });
    m.on('mouseout', () => { this.pista.nativeElement.hidden = true; });
    m.on('click', ev => {
      const f = this.tocado(m, ev);
      const id = Number(f?.id);
      this.zone.run(() => {
        if (!f) { this.puntoSel.set(null); return; }
        if (f.source === 'puntos') { const p = this.puntosPintados?.[id]; if (p) this.puntoSel.set(p); return; }
        if (f.source === 'veredas') {
          const z = this.ultimoEstado?.terr?.v[id];
          if (z?.cr != null) this.corrIdx.set(z.cr);
          this.verIdx.set(id);
          return;
        }
        if (f.source === 'municipios') this.onMunicipio(String(id));
      });
    });
  }

  /** El elemento clicable más alto bajo el cursor (punto, vereda o municipio). */
  private tocado(m: maplibregl.Map, ev: MapMouseEvent): MapGeoJSONFeature | undefined {
    const capas = CAPAS_CLIC.filter(c => m.getLayer(c));
    return m.queryRenderedFeatures(ev.point, { layers: capas })[0];
  }

  private fuente(id: string): GeoJSONSource | undefined {
    return this.mapa?.getSource(id) as GeoJSONSource | undefined;
  }

  private estado(source: string, id: number, s: Record<string, unknown>): void {
    this.mapa!.setFeatureState({ source, id }, s);
  }

  private pintar(e: Estado): void {
    if (!this.mapa) return;
    this.ultimoEstado = e;
    this.crearMunicipios(e.data);
    this.estilarMunicipios(e);
    this.pintarContexto(e);
    this.pintarTerritorio(e);
    this.aplicarCapas(e);
    this.encuadrar(e);
  }

  private crearMunicipios(data: MunicipiosData): void {
    if (this.municipiosCreados || !this.mapa) return;
    this.municipiosCreados = true;
    this.fuente('municipios')?.setData(coleccion(data.municipios.map(m => {
      const geometry = geometriaDe(m);
      this.limitesMunicipio.set(m.id, cajaDe(geometry));
      return { type: 'Feature', id: m.id, geometry, properties: { rotulo: `${m.n} · ${m.s}` } };
    })));
  }

  private estilarMunicipios({ data, sub, mid, op }: Estado): void {
    data.municipios.forEach(m => {
      const c = this.colores.get(m.id)!;
      const enSub = !sub || m.s === sub;
      const elegido = m.id === mid;
      this.estado('municipios', m.id, {
        sc: c.contorno, fc: c.relleno,
        sw: grosor(elegido ? 3 : 1.4),
        so: enSub ? 1 : 0.35,
        fo: Math.min(1, op * (mid != null ? (elegido ? 0.3 : enSub ? 0.5 : 0.15) : (enSub ? 1 : 0.25))),
      });
    });
    this.mapa!.setFilter('municipios-elegido', ['==', ['id'], mid ?? -1]);
  }

  /** Muestra u oculta las capas de veredas y corregimientos según los interruptores. */
  private aplicarCapas({ verV, verC }: Estado): void {
    const m = this.mapa!;
    const ver = (v: boolean) => (v ? 'visible' : 'none');
    ['veredas-relleno', 'veredas-borde', 'veredas-elegida', 'contexto-veredas']
      .forEach(c => m.setLayoutProperty(c, 'visibility', ver(verV)));
    ['corregimientos', 'contexto-corregimientos'].forEach(c => m.setLayoutProperty(c, 'visibility', ver(verC)));
  }

  /** Corregimientos y veredas de toda la subregión, sin relleno ni clic. */
  private pintarContexto({ ctx }: Estado): void {
    if (ctx === this.contextoPintado) return;
    this.contextoPintado = ctx;
    const features: GeoJSON.Feature[] = [];
    ctx.forEach(({ id, t }) => {
      const color = this.colores.get(id)!.contorno;
      t.v.forEach(z => features.push({ type: 'Feature', geometry: geometriaDe(z), properties: { k: 'v', color } }));
      t.c.forEach(z => features.push({ type: 'Feature', geometry: geometriaDe(z), properties: { k: 'c', color } }));
    });
    this.fuente('contexto')?.setData(coleccion(features));
  }

  /** Un círculo por punto, coloreado por categoría; el elegido se agranda y va encima. */
  private pintarPuntos(puntos: Punto[], ocultas: ReadonlySet<string>, sel: Punto | null): void {
    const m = this.mapa;
    if (!m?.getLayer('puntos')) return;
    if (puntos !== this.puntosPintados) {
      this.puntosPintados = puntos;
      this.fuente('puntos')?.setData(coleccion(puntos.map((p, i) => ({
        type: 'Feature', id: i,
        geometry: { type: 'Point', coordinates: [p.lng!, p.lat!] },
        properties: { c: p.c, rotulo: p.n, color: CATEGORIA.get(p.c)!.color, op: p.a ? 0.8 : 1 },
      }))));
    }
    const visibles: maplibregl.FilterSpecification = ['!', ['in', ['get', 'c'], ['literal', [...ocultas]]]];
    const isel = sel ? puntos.indexOf(sel) : -1;
    m.setFilter('puntos', ['all', visibles, ['!=', ['id'], isel]]);
    m.setFilter('puntos-elegido', ['all', visibles, ['==', ['id'], isel]]);
    puntos.forEach((p, i) => this.estado('puntos', i, { r: i === isel ? 10 : 6.5, w: i === isel ? 3 : 2 }));
  }

  private pintarTerritorio(e: Estado): void {
    const { mid, terr, ci, vi, op } = e;

    if (terr !== this.territorioPintado) {
      const m = this.mapa!;
      for (let i = 0; i < this.zonasConEstado.v; i++) m.removeFeatureState({ source: 'veredas', id: i });
      for (let i = 0; i < this.zonasConEstado.c; i++) m.removeFeatureState({ source: 'corregimientos', id: i });
      this.limitesVereda = []; this.coloresVereda = []; this.limitesCorr = [];
      this.territorioPintado = terr;
      let veredas: GeoJSON.Feature[] = [], corrs: GeoJSON.Feature[] = [];

      if (terr && mid != null) {
        this.coloresVereda = coloresDeSegmentos(this.colores.get(mid)!.h, terr.v);
        veredas = terr.v.map((z, idx) => {
          const geometry = geometriaDe(z);
          const corr = z.cr != null ? terr.c[z.cr]?.n : null;
          this.limitesVereda.push(cajaDe(geometry));
          return { type: 'Feature', id: idx, geometry, properties: { rotulo: corr && corr !== z.n ? `${z.n} · ${corr}` : z.n } };
        });
        corrs = terr.c.map((z, idx) => {
          const geometry = geometriaDe(z);
          this.limitesCorr.push(cajaDe(geometry));
          return { type: 'Feature', id: idx, geometry, properties: {} };
        });
      }
      this.zonasConEstado = { v: veredas.length, c: corrs.length };
      this.fuente('veredas')?.setData(coleccion(veredas));
      this.fuente('corregimientos')?.setData(coleccion(corrs));
    }

    this.mapa!.setFilter('veredas-elegida', ['==', ['id'], vi ?? -1]);
    if (!terr || mid == null) return;
    const c = this.colores.get(mid)!;
    terr.v.forEach((z, idx) => {
      const enCorr = ci == null || z.cr === ci;
      const elegida = idx === vi;
      this.estado('veredas', idx, {
        sc: c.contorno,
        fc: elegida ? this.coloresVereda[idx].seleccionado : this.coloresVereda[idx].relleno,
        sw: grosor(elegida ? 3 : 1, FACTOR_ZONAS),
        so: enCorr ? 0.9 : 0.25,
        fo: Math.min(1, op * (elegida ? 1.3 : enCorr ? 1.05 : 0.3)),
      });
    });
    terr.c.forEach((_, idx) => {
      const elegido = idx === ci;
      this.estado('corregimientos', idx, {
        sc: c.contorno, sw: grosor(elegido ? 3 : 2, FACTOR_ZONAS),
        so: ci == null || elegido ? 0.95 : 0.3,
      });
    });
  }

  private encuadrar({ data, sub, mid, terr, ci, vi }: Estado, forzar = false): void {
    const clave = `${sub}|${mid}|${terr ? 't' : ''}|${ci}|${vi}`;
    if (clave === this.encuadreClave && !forzar) return;
    this.encuadreClave = clave;

    let limites: Caja | undefined;
    if (vi != null) limites = this.limitesVereda[vi];
    else if (ci != null) limites = this.limitesCorr[ci];
    else if (mid != null) limites = this.limitesMunicipio.get(mid);
    else if (sub) {
      limites = data.municipios.filter(m => m.s === sub)
        .map(m => this.limitesMunicipio.get(m.id)!)
        .reduce(unirCajas);
    } else {
      limites = data.bbox;
    }
    if (limites) {
      const [o, s, e, n] = limites;
      this.mapa!.fitBounds([[o, s], [e, n]] as LngLatBoundsLike, { padding: 24, animate: false, maxZoom: ZOOM_MAX });
    }
  }
}
