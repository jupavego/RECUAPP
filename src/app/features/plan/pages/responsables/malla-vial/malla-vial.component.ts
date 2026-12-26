// Submódulo «Malla vial» de las fichas de Planeación, Infraestructura y Tránsito: tramos viales de Girardota filtrables por
// barrio o vereda, con un mapa 3D liviano donde se ilumina el tramo elegido. El componente se carga solo al abrir la pestaña
// (@defer en la ficha), así three no pesa en las demás.
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, filter, forkJoin, of, switchMap, take } from 'rxjs';
import { urlDatos } from '../../../../../core/datos/url-datos';
import { cargarRelieve } from '../../../../mapa3d/utils/niveles-carga';
import { LEYENDAS, MallaVial, ModoVias, SUPERFICIES, Tramo, colorDe, dentroDe, fotoDeCalle, longitud, nombreDe } from './malla-vial.datos';
import { EscenaMallaVial, RelieveMalla } from './malla-vial.escena';

/** qué cuenta primero cada secretaría */
const PREGUNTAS: Record<string, string> = {
  pla: 'Qué vías conforman cada barrio y vereda, y con cuáles se conectan.',
  inf: 'En qué superficie está cada tramo y cuáles no tienen dato de estado.',
  tra: 'Sentido de circulación, carriles y velocidad de cada tramo, donde hay dato.',
};

interface Fila {
  i: number;
  t: Tramo;
  /** bordea o llega a la zona, sin ser de ella */
  conecta: boolean;
  /** encabezado de la vía, cuando suma varios tramos */
  via: { nombre: string; tramos: number; metros: number } | null;
  /** hace parte de una vía con varios tramos */
  hijo: boolean;
  /** primera fila de las que bordean o llegan */
  corte: boolean;
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

@Component({
  selector: 'app-malla-vial',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './malla-vial.component.html',
  styleUrl: './malla-vial.component.scss',
})
export class MallaVialComponent {
  /** dependencia de la ficha (pla, inf o tra) */
  readonly depId = input.required<string>();
  /** municipio (código DANE, p. ej. 05308) */
  readonly dane = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly zonaNg = inject(NgZone);
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly lista = viewChild<ElementRef<HTMLElement>>('listaEl');

  readonly datos = signal<MallaVial | null>(null);
  readonly error = signal('');
  readonly mapaListo = signal(false);
  private readonly relieve = signal<RelieveMalla | null>(null);
  private readonly escena = signal<EscenaMallaVial | null>(null);

  readonly zona = signal<number | null>(null);
  readonly texto = signal('');
  readonly senderos = signal(false);
  readonly conexiones = signal(false);
  readonly casas = signal(true);
  readonly modo = signal<ModoVias>('real');
  readonly elegido = signal<number | null>(null);
  readonly viaElegida = signal<string | null>(null);
  readonly tope = signal(120);

  readonly modos: { m: ModoVias; t: string }[] = [{ m: 'real', t: 'Vía real' }, { m: 'jer', t: 'Jerarquía' }, { m: 'sup', t: 'Superficie' }, { m: 'sen', t: 'Sentido' }];
  readonly leyenda = computed(() => LEYENDAS[this.modo()]);
  readonly pregunta = computed(() => PREGUNTAS[this.depId()] ?? PREGUNTAS['pla']);

  readonly nombreDe = nombreDe;
  readonly longitud = longitud;
  readonly superficie = (t: Tramo) => SUPERFICIES[t.sup];
  readonly color = (t: Tramo) => colorDe(t, this.modo());

  readonly zonasPorTipo = computed(() => {
    const z = this.datos()?.zonas ?? [];
    const de = (t: 'b' | 'v') => z.map((x, i) => ({ i, n: x.n, t: x.t })).filter(x => x.t === t).sort((a, b) => a.n.localeCompare(b.n, 'es'));
    return [{ titulo: 'Barrios', zonas: de('b') }, { titulo: 'Veredas', zonas: de('v') }];
  });
  readonly zonaActual = computed(() => {
    const z = this.zona();
    return z === null ? null : this.datos()!.zonas[z];
  });

  private readonly zonaEnMapa = computed(() => {
    const z = this.zona(), i = this.elegido(), d = this.datos();
    if (z !== null) return z;
    const t = d && i !== null ? d.tramos[i].z : -1;
    return t >= 0 ? t : null;
  });

  /** tramos que pasan los filtros, ordenados: los de la zona y, después, los que la bordean o llegan */
  private readonly visibles = computed(() => {
    const d = this.datos();
    if (!d) return [];
    const z = this.zona(), q = sinTildes(this.texto().trim()), senderos = this.senderos();
    let lista = d.tramos.map((t, i) => ({ t, i, conecta: false })).filter(x => z === null || x.t.z === z);
    if (z !== null && this.conexiones()) lista = lista.concat(d.zonas[z].borde.map(i => ({ t: d.tramos[i], i, conecta: true })));
    return lista
      .filter(({ t }) => (senderos || t.j < 3) && (!q || sinTildes(`${nombreDe(t)} ${t.cod} ${t.de ?? ''} ${t.a ?? ''}`).includes(q)))
      .sort((a, b) => Number(a.conecta) - Number(b.conecta) || Number(!a.t.nom) - Number(!b.t.nom) || a.t.j - b.t.j
        || nombreDe(a.t).localeCompare(nombreDe(b.t), 'es', { numeric: true }) || a.t.cod.localeCompare(b.t.cod));
  });
  readonly cuantos = computed(() => this.visibles().length);

  readonly filas = computed<Fila[]>(() => {
    const todos = this.visibles();
    const vias = new Map<string, { nombre: string; tramos: number; metros: number }>();
    for (const { t, conecta } of todos) {
      if (!t.nom) continue;
      const k = `${conecta}${t.nom}`, v = vias.get(k) ?? { nombre: t.nom, tramos: 0, metros: 0 };
      vias.set(k, { nombre: t.nom, tramos: v.tramos + 1, metros: v.metros + t.L });
    }
    let anterior = '', conectaAntes = false;
    return todos.slice(0, this.tope()).map(({ t, i, conecta }) => {
      const k = t.nom ? `${conecta}${t.nom}` : '', v = vias.get(k);
      const varios = !!v && v.tramos > 1;
      const fila: Fila = { i, t, conecta, via: varios && k !== anterior ? v : null, hijo: varios, corte: conecta && !conectaAntes };
      anterior = k;
      conectaAntes = conecta;
      return fila;
    });
  });

  readonly cifras = computed(() => {
    const propios = this.visibles().filter(x => !x.conecta).map(x => x.t);
    const total = propios.reduce((s, t) => s + t.L, 0);
    const parte = (k: Tramo['sup']) => total ? Math.round(propios.filter(t => t.sup === k).reduce((s, t) => s + t.L, 0) / total * 100) : 0;
    switch (this.depId()) {
      case 'inf': return [[longitud(total), 'de malla'], [`${parte('pavimentada')} %`, 'pavimentado'], [`${parte('sin_dato')} %`, 'sin dato de superficie']];
      case 'tra': return [[longitud(total), 'de malla'], [`${propios.filter(t => t.sen).length}`, 'tramos de un sentido'], [`${propios.filter(t => t.vmax).length}`, 'con velocidad máxima']];
      default: return [[propios.length.toLocaleString('es-CO'), 'tramos'], [longitud(total), 'de malla'], [`${new Set(propios.map(t => t.nom).filter(Boolean)).size}`, 'vías con nombre']];
    }
  });

  /** ficha del tramo elegido */
  readonly detalle = computed(() => {
    const d = this.datos(), i = this.elegido();
    if (!d || i === null) return null;
    const t = d.tramos[i];
    const zona = t.z < 0 ? 'Sin barrio ni vereda' : `${d.zonas[t.z].t === 'b' ? 'Barrio' : 'Vereda'} ${d.zonas[t.z].n}`;
    const datos: [string, string][] = [
      ['Código provisional', t.cod], ['Pertenece a', zona], ['Longitud', longitud(t.L)], ['Jerarquía', t.tipo],
      ['Superficie', SUPERFICIES[t.sup] + (t.fs ? ` (${t.fs === 'foto' ? 'foto de calle' : t.fs})` : '')],
      ['Sentido', t.sen ? 'Un solo sentido' : 'Doble o sin dato'], ['Carriles', t.car ? `${t.car}` : 'Sin dato'],
      ['Velocidad máx.', t.vmax ? `${t.vmax} km/h` : 'Sin dato'],
    ];
    if (t.pte) datos.push(['Estructura', ['', 'Puente', 'Viaducto', 'Túnel', 'Vado'][t.pte]]);
    const conecta = [...new Set(t.v.map(j => d.tramos[j].nom).filter(n => n && n !== t.nom))];
    const obs = t.obs ? { ...t.obs, fecha: new Date(`${t.obs.fecha}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }) } : null;
    return { t, datos, conecta: conecta.join(' · ') || 'vías sin nombre', foto: fotoDeCalle(t, d.geo), obs };
  });

  constructor() {
    toObservable(this.dane).pipe(
      take(1),
      switchMap(dane => {
        const id = Number(dane.slice(2)) === 308 ? 49 : null;       // por ahora solo Girardota tiene los datos
        if (!id) return of(null);
        return forkJoin({
          datos: this.http.get<MallaVial>(`data/mapa3d/malla-vial-${id}.json`),
          relieve: cargarRelieve<RelieveMalla>(this.http, id),
        });
      }),
      catchError(() => of(null)),
      takeUntilDestroyed(),
    ).subscribe(r => {
      if (!r) { this.error.set('No se pudo cargar la malla vial.'); return; }
      this.relieve.set(r.relieve as RelieveMalla);
      this.datos.set(r.datos);
    });

    // la escena se crea cuando ya hay datos y lienzo
    toObservable(computed(() => !!this.datos() && !!this.lienzo())).pipe(filter(Boolean), take(1), takeUntilDestroyed())
      .subscribe(() => this.crearEscena());

    effect(() => {
      const e = this.escena(), v = this.visibles(), modo = this.modo(), senderos = this.senderos(), z = this.zona();
      if (!e) return;
      e.pintar(modo, z === null ? null : new Set(v.map(x => x.i)), senderos);
    });
    // la zona en análisis: la del filtro o, sin filtro, la del tramo elegido
    effect(() => { const e = this.escena(), z = this.zonaEnMapa(); untracked(() => e?.zona(z)); });
    effect(() => this.escena()?.verCasas(this.casas()));
    effect(() => {
      const e = this.escena(), i = this.elegido(), via = this.viaElegida();
      if (!e) return;
      untracked(() => e.seleccion(i !== null ? [i] : via !== null ? this.visibles().filter(x => x.t.nom === via).map(x => x.i) : []));
    });

    inject(DestroyRef).onDestroy(() => this.escena()?.destruir());
  }

  private crearEscena(): void {
    const lienzo = this.lienzo()!.nativeElement, d = this.datos()!;
    try {
      this.zonaNg.runOutsideAngular(() => {
        const escena = new EscenaMallaVial(lienzo, lienzo.parentElement!, d, this.relieve()!, urlDatos('data/mapa3d/ortofoto-49.jpg'),
          () => this.zonaNg.run(() => this.mapaListo.set(true)),
          (i, x, z) => this.zonaNg.run(() => this.tocar(i, x, z)));
        // vista de arranque: el casco urbano y su entorno
        const centro = d.zonas.findIndex(z => z.n === 'Centro');
        escena.volarA(d.tramos.filter(t => t.z === centro).map(t => t.p), 2600, true);
        this.zonaNg.run(() => this.escena.set(escena));
      });
    } catch {
      this.mapaListo.set(true);
      this.error.set('Este equipo no puede mostrar el mapa 3D; el listado sigue disponible.');
    }
  }

  // ───────────── acciones ─────────────

  elegirZona(valor: string): void {
    const z = valor === '' ? null : Number(valor);
    this.zona.set(z);
    this.limpiarSeleccion();
    this.encuadrar();
  }

  buscar(q: string): void {
    this.texto.set(q);
    this.limpiarSeleccion();
  }

  marcar(senal: 'senderos' | 'conexiones' | 'casas', si: boolean): void {
    this[senal].set(si);
  }

  encuadrar(): void {
    const d = this.datos(), z = this.zona();
    if (d) this.escena()?.volarA(z === null ? d.tramos.map(t => t.p) : d.zonas[z].c, 500);
  }

  private limpiarSeleccion(): void {
    this.elegido.set(null);
    this.viaElegida.set(null);
    this.tope.set(120);
  }

  elegir(i: number): void {
    this.viaElegida.set(null);
    if (this.elegido() === i) { this.elegido.set(null); return; }
    this.elegido.set(i);
    this.escena()?.volarA([this.datos()!.tramos[i].p], 170);
  }

  elegirVia(nombre: string): void {
    this.elegido.set(null);
    if (this.viaElegida() === nombre) { this.viaElegida.set(null); return; }
    this.viaElegida.set(nombre);
    this.escena()?.volarA(this.visibles().filter(x => x.t.nom === nombre).map(x => x.t.p));
  }

  sobre(i: number | null): void {
    if (i !== this.elegido()) this.escena()?.sobre(i);
  }

  verMas(): void {
    this.tope.update(n => n + 300);
  }

  /** apaga el tramo o la vía iluminados; el filtro de zona se queda */
  quitarSeleccion(): void {
    this.elegido.set(null);
    this.viaElegida.set(null);
    this.escena()?.sobre(null);
  }

  quitarZona(): void {
    this.elegirZona('');
  }

  /** Esc: primero apaga el tramo y, si no hay ninguno, la zona */
  escapar(): void {
    if (this.elegido() !== null || this.viaElegida() !== null) this.quitarSeleccion();
    else if (this.zona() !== null) this.quitarZona();
  }

  /** clic en el mapa: muestra el tramo en el listado, cambiando de zona si hace falta */
  private tocar(i: number, x: number, z: number): void {
    // tocar otra vez el tramo iluminado lo apaga; donde no hay vía, apaga la selección o, fuera de la zona, la zona
    if (i === this.elegido()) { this.quitarSeleccion(); return; }
    if (i < 0) {
      const zona = this.zonaActual();
      if (this.elegido() !== null || this.viaElegida() !== null) this.quitarSeleccion();
      else if (zona && !dentroDe(zona.c, x, z)) this.quitarZona();
      return;
    }
    const t = this.datos()!.tramos[i];
    if (!this.visibles().some(x => x.i === i)) {
      this.zona.set(t.z < 0 ? null : t.z);
      this.texto.set('');
      if (t.j === 3) this.senderos.set(true);
    }
    this.viaElegida.set(null);
    this.elegido.set(i);
    const pos = this.visibles().findIndex(x => x.i === i);
    if (pos >= this.tope()) this.tope.set(pos + 20);
    // se desplaza solo el listado, sin mover la página
    setTimeout(() => {
      const caja = this.lista()?.nativeElement, fila = caja?.querySelector<HTMLElement>(`[data-i="${i}"]`);
      if (caja && fila) caja.scrollTop += fila.getBoundingClientRect().top - caja.getBoundingClientRect().top - 40;
    });
  }

  descargar(): void {
    const d = this.datos()!;
    const filas = [['codigo', 'via', 'desde', 'hasta', 'zona', 'longitud_m', 'jerarquia', 'superficie', 'sentido', 'carriles', 'velocidad_max'],
      ...this.visibles().map(({ t }) => [t.cod, nombreDe(t), t.de ?? '', t.a ?? '', t.z < 0 ? '' : d.zonas[t.z].n, t.L, t.tipo,
        SUPERFICIES[t.sup], t.sen ? 'un sentido' : '', t.car || '', t.vmax || ''])];
    const texto = '\ufeff' + filas.map(f => f.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'text/csv' }));
    a.download = `malla-vial-${sinTildes(this.zonaActual()?.n ?? 'girardota').replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
