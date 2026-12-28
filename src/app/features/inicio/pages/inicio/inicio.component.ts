import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, NgZone, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { CargadorComponent } from '../../../../shared/components/cargador/cargador.component';
import { filter } from 'rxjs/operators';
import { SECCIONES_RECORRIDO, esRecorrido, rutaDe, seccionDe } from '../../../../core/recorrido';
import { PlanComponent } from '../../../plan/pages/plan/plan.component';
import { Mapa3dComponent } from '../../../mapa3d/pages/mapa3d/mapa3d.component';
import { MapaComponent } from '../../../mapa/pages/mapa/mapa.component';
import { MapaLibreComponent } from '../../../mapa/pages/mapa-libre/mapa-libre.component';
import { environment } from '../../../../../environments/environment';
import { QuienesSomosComponent } from '../../../../shared/pages/quienes-somos/quienes-somos.component';
import { ContadorVisitasService } from '../../../../core/services/contador-visitas.service';
import { DatosJsonService } from '../../../../core/services/datos-json.service';

/** Una sección de la portada: a dónde lleva y cómo se dibuja. */
interface Seccion {
  id: 'plan' | 'resp' | 'm3d' | 'bib';
  n: string;
  s: string;
  r: string;
  frag?: string;
  g: 'plan' | 'users' | 'cube' | 'book';
}

/** Lo que la gente puede hacer y en qué secciones se hace. */
interface Verbo { v: string; c: string; ms: Seccion['id'][]; }

/** Una pieza de confeti de la cápsula de bienvenida: a dónde vuela, cuánto cae, cómo gira y cuándo sale. */
interface Pieza { dx: number; dy: number; cae: number; giro: number; t: number; c: string; redondo: boolean; }

/** colores del confeti: lima y oro de la marca, más acentos alegres */
const COLORES_CONFETI = ['#B6E05A', '#E0B33A', '#3F7A1E', '#F26B5B', '#4FB3D9', '#FFFFFF', '#F4A3C0'];

/** Una escena del fondo: toma real del visor 3D con sus capas y su ángulo. */
interface Escena { id: string; n: string; f: string; t: string; }

/** Proyección de población por edad (public/data/poblacion/05308-edad.json). */
interface ProyeccionEdad {
  metadata: { anios: number[] };
  municipio: Record<string, { H: number[][]; M: number[][] }>;
}

interface CortePob { anio: number; total: number; pir: [number, number][] }

const SECCIONES: Seccion[] = [
  { id: 'plan', n: 'El plan en claro', s: 'Programas, metas e inversión', r: '/plan', g: 'plan' },
  { id: 'resp', n: 'Responsables', s: 'Quién dirige cada dependencia', r: '/responsables', g: 'users' },
  { id: 'm3d', n: 'Girardota en 3D', s: 'Explorar el mapa completo', r: '/mapa3d', g: 'cube' },
  { id: 'bib', n: 'Biblioteca', s: 'Las fuentes de cada dato', r: '/quienes-somos', frag: 'biblioteca', g: 'book' },
];

const VERBOS: Verbo[] = [
  { v: 'conocer', c: 'var(--v-conocer)', ms: ['plan', 'resp', 'm3d'] },
  { v: 'vigilar', c: 'var(--v-vigilar)', ms: ['plan', 'resp', 'bib'] },
  { v: 'entender', c: 'var(--v-entender)', ms: ['resp', 'bib'] },
  { v: 'interactuar con', c: 'var(--v-interactuar)', ms: ['m3d', 'plan'] },
];

/** Escenas del fondo (capturas del visor 3D en public/img/portada): cada una mira el municipio desde un ángulo y con capas distintas. */
const ESCENAS: Escena[] = [
  { id: 'instituciones', n: 'Instituciones', f: '/img/portada/instituciones.avif', t: 'Educación, cultura, salud, turismo, deporte, justicia y patrimonio.' },
  { id: 'industrias', n: 'Industrias', f: '/img/portada/industrias.avif', t: 'Empresas con fuentes fijas de emisión, según Corantioquia 2021. Vista a lo largo del valle.' },
  { id: 'agua', n: 'Agua', f: '/img/portada/agua.avif', t: 'Ríos y quebradas, bocatomas, tratamiento, tanques y PTAR. Vista sobre el cauce del río.' },
  { id: 'zonas', n: 'Zonas', f: '/img/portada/zonas.avif', t: 'Veredas y cabecera con sus nombres y límites. Panorámica del municipio entero.' },
];

/** años que recorre la cápsula de población */
const ANIOS_POB = [2018, 2025, 2030, 2035, 2042, 2050];

/**
 * Portada de RECUAPP (variante G de public/propuestas/home-creativas.html): un llamado a la acción
 * («El lugar para conocer / vigilar / entender / interactuar con tu administración y tu territorio»),
 * cuatro secciones iguales y la población aparte, como dato. Debajo siguen las vistas reales (plan, responsables,
 * mapa 3D y biblioteca), cargadas al acercarse; cada una conserva además su propia ruta.
 */
@Component({
  selector: 'app-inicio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  // las vistas solo se usan dentro de @defer: Angular las separa en trozos que se descargan al llegar a ellas
  imports: [RouterLink, CargadorComponent, Mapa3dComponent, PlanComponent, MapaComponent, MapaLibreComponent, QuienesSomosComponent],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.scss',
})
export class InicioComponent implements OnInit, AfterViewInit {
  /** qué mapa 2D se muestra: Google (principal) o MapLibre (alternativa abierta) */
  protected readonly mapa2d = environment.mapa2d;
  /** archivos de datos compartidos (la proyección por edad también la lee el mapa 3D) */
  private readonly datos = inject(DatosJsonService);
  private readonly destroy = inject(DestroyRef);

  /** escena del fondo y si la portada está a la vista (fuera de pantalla la deriva se detiene) */
  readonly escenas = ESCENAS;
  readonly escena = signal(0);
  /** T45 · tomas ya pedidas: solo la primera baja con la página (AVIF); las demás, cuando alguien elige una escena */
  readonly pedidas = signal<ReadonlySet<number>>(new Set([0]));
  readonly heroVisible = signal(true);

  /** vista con la rueda activa (mapas, pueblo o catálogo): se activa con un clic y se suelta al salir el ratón */
  readonly activa = signal<'m3d' | 'mapa' | null>(null);

  private readonly router = inject(Router);
  /** ruta que puso el propio seguimiento al desplazarse (esa navegación no debe mover la página) */
  private puesta: string | null = null;
  /** mientras la página salta a una sección, el seguimiento no cambia la ruta */
  private saltandoHasta = 0;

  bajar(): void {
    document.getElementById('sec-mapa3d')?.scrollIntoView({ behavior: this.poco ? 'auto' : 'smooth', block: 'start' });
  }

  /**
   * Activa la rueda de una vista y, si la sección no está completa en pantalla, la centra: la deja justo debajo de la barra
   * para que el mapa quede entero en el viewport. Si ya está alineada no se mueve.
   */
  activar(clave: 'm3d' | 'mapa', id: string): void {
    this.activa.set(clave);
    const el = document.getElementById(id);
    if (!el) return;
    const barra = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    if (Math.abs(el.getBoundingClientRect().top - barra) < 2) return;
    this.saltandoHasta = Date.now() + 1200;   // mientras baja, el seguimiento no cambia la ruta
    el.scrollIntoView({ block: 'start', behavior: this.poco ? 'auto' : 'smooth' });
  }

  elegirEscena(k: number): void {
    this.escena.set(k);
    if (this.pedidas().size < ESCENAS.length) this.pedidas.set(new Set(ESCENAS.keys()));   // la primera vez se piden todas
  }

  // ── bienvenida: número de visitante ─────────────────────────────────────────
  /** 0 = aún nadie ha contado (solo pasa antes de la primera visita real): la cápsula solo da la bienvenida */
  readonly contador = inject(ContadorVisitasService);
  /** número que se ve mientras sube hasta el total de dispositivos */
  readonly cuenta = signal(0);
  readonly cuentaTexto = computed(() => this.cuenta().toLocaleString('es-CO'));
  private confetiHecho = false;
  /** sin respuesta de la base en 8 s, la cápsula solo da la bienvenida */
  readonly numeroFallo = signal(false);
  readonly bienvenidaTexto = computed(() => {
    const n = this.contador.total();
    return !n ? '¡Bienvenido a RECUAPP!' : `¡Bienvenido! Ya nos han visitado desde ${n.toLocaleString('es-CO')} dispositivos`;
  });
  /** cada ráfaga vuelve a dibujar las piezas (y con ello reinicia su animación) */
  readonly rafaga = signal(0);
  readonly piezas = signal<Pieza[]>([]);

  private readonly animarNumero = effect(() => {
    const n = this.contador.total();
    if (!n) return;
    this.numeroFallo.set(false);
    if (this.poco || typeof requestAnimationFrame === 'undefined') { this.cuenta.set(n); return; }
    // sube desde donde va: si primero llegó el número guardado y luego el de la base, no vuelve a 0
    const desde = untracked(() => this.cuenta());
    const t0 = performance.now(), dur = desde ? 600 : 1600;
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      this.cuenta.set(Math.round(desde + (n - desde) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(paso);
      else if (!this.confetiHecho) { this.confetiHecho = true; this.lanzarConfeti(); }
    };
    requestAnimationFrame(paso);
  });

  /** Ráfaga de confeti desde la boca del cono: hacia arriba y a los lados, luego cae. */
  lanzarConfeti(): void {
    if (this.poco) return;
    const azar = (a: number, b: number) => a + Math.random() * (b - a);
    this.piezas.set(Array.from({ length: 34 }, () => ({
      dx: azar(-70, 110), dy: azar(-70, -18), cae: azar(40, 90), giro: azar(-540, 540),
      t: azar(0, 140), c: COLORES_CONFETI[Math.floor(Math.random() * COLORES_CONFETI.length)], redondo: Math.random() < .3,
    })));
    this.rafaga.update(r => r + 1);
  }

  ngAfterViewInit(): void {
    const hero = document.getElementById('sec-inicio');
    const obsHero = hero ? new IntersectionObserver(es => this.heroVisible.set(es.some(e => e.isIntersecting))) : null;
    if (hero) obsHero?.observe(hero);
    this.destroy.onDestroy(() => obsHero?.disconnect());

    // al llegar por una ruta (/plan, /mapa3d…), la página abre en esa sección
    this.irA(this.router.url);

    // el menú marca la sección visible: la que cruza la mitad de la pantalla pone su ruta (sin agregar historial)
    // una subsección (Responsables, dentro del plan) que sale de la franja devuelve la ruta a su sección si esta sigue a la vista
    const obs = new IntersectionObserver(es => {
      es.filter(e => !e.isIntersecting).forEach(e => this.salio(e.target.id));
      es.filter(e => e.isIntersecting).forEach(e => this.visible(e.target.id));
    }, { rootMargin: '-45% 0px -54% 0px' });
    SECCIONES_RECORRIDO.forEach(s => this.cuandoExista(s.id, el => obs.observe(el)));

    // un clic en el menú (o en un enlace) hacia otra sección lleva la página hasta ella
    const sub = this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(e => {
      const url = e.urlAfterRedirects;
      if (!esRecorrido(url)) return;
      if (this.puesta !== null && rutaDe(url) === this.puesta && !url.includes('#')) { this.puesta = null; return; }
      this.irA(url);
    });
    this.destroy.onDestroy(() => { obs.disconnect(); sub.unsubscribe(); this.cancelarAjuste?.(); });
  }

  private visible(id: string): void {
    if (Date.now() < this.saltandoHasta) return;
    const s = SECCIONES_RECORRIDO.find(x => x.id === id);
    if (!s || rutaDe(this.router.url) === s.ruta) return;
    this.puesta = s.ruta;
    this.router.navigateByUrl('/' + s.ruta, { replaceUrl: true });
  }

  /** una subsección se carga con su vista: se espera a que aparezca para seguirla (hasta un par de minutos) */
  private cuandoExista(id: string, hacer: (el: HTMLElement) => void, intentos = 0): void {
    const el = document.getElementById(id);
    if (el) { hacer(el); return; }
    if (intentos < 300) this.relojes.push(setTimeout(() => this.cuandoExista(id, hacer, intentos + 1), 400));
  }

  /** al salir una subsección de la franja central, si su sección aún la cruza, la ruta vuelve a la de la sección */
  private salio(id: string): void {
    const s = SECCIONES_RECORRIDO.find(x => x.id === id);
    if (!s?.dentro) return;
    const madre = document.getElementById(s.dentro)?.getBoundingClientRect();
    const mitad = window.innerHeight * .455;
    if (madre && madre.top <= mitad && madre.bottom >= mitad) this.visible(s.dentro);
  }

  /** salta a la sección de la url (y a su ancla, si trae #…); el salto es directo para no cargar las vistas de en medio */
  private irA(url: string): void {
    const s = seccionDe(url);
    if (!s) return;
    // una subsección: se baja a su sección y, cuando la vista cargue, hasta ella (como un ancla)
    if (s.dentro && !url.includes('#')) { this.irA('/' + (SECCIONES_RECORRIDO.find(x => x.id === s.dentro)?.ruta ?? '') + '#' + s.id); return; }
    const ancla = url.includes('#') ? decodeURIComponent(url.split('#')[1]) : '';
    // 'instant' a propósito: la app declara scroll-behavior: smooth en <html> y un salto largo pasaría por (y cargaría) todo lo de en medio
    const alinear = () => {
      if (s.ruta === '' && !ancla) window.scrollTo({ top: 0, behavior: 'instant' });
      else document.getElementById(s.id)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    this.saltando(alinear);
    if (!ancla) return;
    // el ancla vive dentro de una vista que se carga al llegar: se espera a que aparezca
    let intentos = 0;
    const buscar = () => {
      const a = document.getElementById(ancla);
      if (a) { this.saltando(() => a.scrollIntoView({ block: 'start', behavior: 'instant' })); return; }
      if (++intentos < 50) this.relojes.push(setTimeout(buscar, 100));
    };
    buscar();
  }

  /**
   * Salta y mantiene el destino en su sitio mientras las vistas de arriba terminan de cargarse y cambian de alto
   * (en un teléfono eso puede tardar varios segundos). Si la persona empieza a desplazarse por su cuenta, se le deja de corregir.
   */
  private saltando(alinear: () => void): void {
    this.cancelarAjuste?.();
    let vivo = true;
    const eventos = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
    const obs = new ResizeObserver(() => { if (vivo) alinear(); });
    const soltar = () => this.cancelarAjuste?.();
    eventos.forEach(ev => window.addEventListener(ev, soltar, { once: true, passive: true }));
    SECCIONES_RECORRIDO.forEach(s => { const el = document.getElementById(s.id); if (el) obs.observe(el); });
    const tope = setTimeout(soltar, 12000);
    this.cancelarAjuste = () => {
      vivo = false; this.saltandoHasta = 0; obs.disconnect(); clearTimeout(tope);
      eventos.forEach(ev => window.removeEventListener(ev, soltar));
      this.cancelarAjuste = null;
    };
    this.saltandoHasta = Date.now() + 12000;
    alinear();
  }
  private cancelarAjuste: (() => void) | null = null;

  /** pantalla táctil sin cursor: los avisos dicen «Toca» en vez de «Haz clic» */
  readonly tactil = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;
  readonly secciones = SECCIONES;
  readonly verbos = VERBOS;
  private readonly poco = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** verbo que muestra el titular; cada vez que cambia (o se vuelve a elegir) la franja de escáner lo revela de nuevo */
  readonly mostrado = signal(0);
  /** contador de pasadas: recrea la palabra para que su animación de entrada vuelva a correr */
  readonly pasada = signal(0);
  /** la palabra se está disolviendo para dar paso a la siguiente */
  readonly saliendo = signal(false);
  /** verbo que resalta secciones: el que se está mostrando o el que la persona eligió */
  readonly activo = signal(-1);
  readonly verboActivo = computed(() => (this.activo() >= 0 ? VERBOS[this.activo()] : null));

  private cortes: CortePob[] = [];
  readonly pob = signal<CortePob | null>(null);
  readonly pobTexto = signal('—');

  private relojes: ReturnType<typeof setTimeout>[] = [];
  private intervalo: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.destroy.onDestroy(() => { this.relojes.forEach(clearTimeout); if (this.intervalo) clearInterval(this.intervalo); });
    this.relojes.push(setTimeout(() => { if (this.contador.total() == null) this.numeroFallo.set(true); }, 8000));
    if (!this.poco) this.mostrar(0);
    this.cargarPoblacion();
  }

  /** secciones que resalta el verbo activo */
  readonly resaltadas = computed(() => new Set<Seccion['id']>(this.verboActivo()?.ms ?? []));

  /**
   * Con la portada fuera de pantalla, el verbo y la población no avanzan: el turno pendiente espera aquí y sigue
   * al volver la portada a la vista. Los relojes corren fuera de la zona de Angular: solo los signals refrescan la vista.
   */
  private readonly zona = inject(NgZone);
  private verboPendiente: number | null = null;
  private readonly reanudar = effect(() => {
    if (!this.heroVisible() || this.verboPendiente === null) return;
    const i = this.verboPendiente;
    this.verboPendiente = null;
    untracked(() => this.mostrar(i));
  });

  /**
   * Holograma: una franja de escáner recorre el verbo y lo deja escrito, tenue y con leve brillo; tras unos segundos
   * resaltando sus secciones, se disuelve y entra el siguiente.
   */
  private mostrar(i: number): void {
    this.saliendo.set(false);
    this.mostrado.set(i);
    this.pasada.update(n => n + 1);
    const sig = (i + 1) % VERBOS.length;
    this.zona.runOutsideAngular(() => this.relojes.push(
      setTimeout(() => this.activo.set(i), 900),
      setTimeout(() => { this.saliendo.set(true); this.activo.set(-1); }, 5100),
      setTimeout(() => { if (this.heroVisible()) this.mostrar(sig); else this.verboPendiente = sig; }, 5650),
    ));
  }

  private cargarPoblacion(): void {
    this.datos.obtener<ProyeccionEdad>('data/poblacion/05308-edad.json').subscribe({
      next: d => {
        const anios = d.metadata.anios;
        const zonas = Object.values(d.municipio);
        this.cortes = ANIOS_POB.filter(a => anios.includes(a)).map(a => {
          const k = anios.indexOf(a);
          const H = zonas[0].H[k].map((_, g) => zonas.reduce((s, z) => s + z.H[k][g], 0));
          const M = zonas[0].M[k].map((_, g) => zonas.reduce((s, z) => s + z.M[k][g], 0));
          return { anio: a, total: [...H, ...M].reduce((s, v) => s + v, 0), pir: H.map((h, g) => [h, M[g]] as [number, number]) };
        });
        if (!this.cortes.length) return;
        let k = Math.max(0, this.cortes.findIndex(c => c.anio === 2025));
        this.mostrarCorte(k);
        if (!this.poco && this.cortes.length > 1) {
          // fuera de pantalla el año no avanza: al volver sigue desde el que quedó
          this.intervalo = this.zona.runOutsideAngular(() => setInterval(() => {
            if (!this.heroVisible()) return;
            k = (k + 1) % this.cortes.length;
            this.mostrarCorte(k);
          }, 5200));
        }
      },
      error: () => this.pob.set(null),
    });
  }

  /** ancho de cada barra de la pirámide (hombres, mujeres), en % de su mitad; se calcula una vez por corte */
  readonly anchos = computed<[number, number][]>(() => {
    const p = this.pob();
    if (!p) return [];
    const mx = Math.max(...p.pir.map(g => Math.max(g[0], g[1]))) || 1;
    return p.pir.map(g => [(g[0] / mx) * 46, (g[1] / mx) * 46]);
  });

  private mostrarCorte(k: number): void {
    const antes = this.pob()?.total ?? 0;
    const corte = this.cortes[k];
    this.pob.set(corte);
    if (this.poco || typeof requestAnimationFrame === 'undefined') { this.pobTexto.set(corte.total.toLocaleString('es-CO')); return; }
    const t0 = performance.now();
    const paso = (t: number) => {
      const f = Math.min(1, (t - t0) / 1400);
      this.pobTexto.set(Math.round(antes + (corte.total - antes) * f).toLocaleString('es-CO'));
      if (f < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
}
