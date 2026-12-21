import { Component, DestroyRef, OnInit, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { skip } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { AdminService, AdminStats } from '../../services/admin.service';
import { ContadorVisitasService, ResumenVisitas } from '../../../../core/services/contador-visitas.service';
import { AnaliticaService, Conteo, ResumenUso } from '../../../../core/services/analitica.service';
import { EstadoMensaje, MOTIVOS, Mensaje, MensajesService, ResumenSecretaria } from '../../../../core/services/mensajes.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class AdminDashboardComponent implements OnInit {
  private adminService = inject(AdminService);

  private contador = inject(ContadorVisitasService);
  private mensajesSrv = inject(MensajesService);
  private analitica = inject(AnaliticaService);

  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  /** mensajes de la ciudadanía a las secretarías (la página cargada); null si no se pudieron leer */
  mensajes = signal<Mensaje[] | null>(null);
  /** cuántos hay con el filtro actual, aunque no estén todos cargados */
  totalFiltrados = signal(0);
  cargandoMensajes = signal(false);
  private turnoMensajes = 0;
  /** por secretaría: total y nuevos; null si el servidor aún no tiene resumen_mensajes (021) */
  resumenSec = signal<ResumenSecretaria[] | null>(null);
  filtroDep = signal<string | null>(null);
  filtroEstado = signal<EstadoMensaje | null>(null);

  readonly estados: { k: EstadoMensaje | null; n: string }[] = [
    { k: null, n: 'Todos' }, { k: 'nuevo', n: 'Nuevos' }, { k: 'leido', n: 'Leídos' }, { k: 'respondido', n: 'Respondidos' },
  ];

  /** nuevos en todas las secretarías (del resumen; si no hay resumen, los de la página cargada) */
  nuevos = computed(() => {
    const r = this.resumenSec();
    return r ? r.reduce((s, x) => s + x.nuevos, 0) : (this.mensajes() ?? []).filter(m => m.estado === 'nuevo').length;
  });
  quedan = computed(() => this.totalFiltrados() - (this.mensajes()?.length ?? 0));
  private nombresMotivo = new Map(MOTIVOS.map(m => [m.k, m.n]));

  stats   = signal<AdminStats | null>(null);
  visitas = signal<ResumenVisitas | null>(null);
  loading = signal(true);

  /** estadísticas de uso (029_eventos_uso.sql); null si la migración aún no está aplicada */
  uso = signal<ResumenUso | null>(null);
  diasUso = signal(30);
  readonly opcionesDias = [7, 30, 90];

  /** cada desglose como lista de barras horizontales, en proporción a su mayor valor */
  desgloses = computed(() => {
    const u = this.uso();
    if (!u) return [];
    const g = (titulo: string, lista: Conteo[], unidad: string) => {
      // se muestra la medida que dice la unidad (antes, si había visitantes, ganaba siempre sobre vistas o veces)
      const val = (c: Conteo) => (unidad === 'vistas' ? c.vistas : unidad === 'visitantes' ? c.visitantes : c.veces) ?? 0;
      const max = Math.max(1, ...lista.map(val));
      return { titulo, unidad, items: lista.map(c => ({ nombre: c.nombre ?? '—', valor: val(c), pct: Math.round(val(c) / max * 100) })) };
    };
    // las fichas de responsables (/responsables/<dependencia>/…) cuentan como una sola fila
    const FICHAS = '/responsables/… (fichas)';
    const agrupar = (lista: Conteo[]): Conteo[] => {
      const salida: Conteo[] = [];
      let fichas: Conteo | null = null;
      for (const c of lista) {
        if (!/^\/responsables\/.+/.test(c.nombre ?? '')) { salida.push(c); continue; }
        if (!fichas) { fichas = { nombre: FICHAS, vistas: 0, visitantes: 0, veces: 0 }; salida.push(fichas); }
        fichas.vistas = (fichas.vistas ?? 0) + (c.vistas ?? 0);
        fichas.visitantes = (fichas.visitantes ?? 0) + (c.visitantes ?? 0);
        fichas.veces = (fichas.veces ?? 0) + (c.veces ?? 0);
      }
      return salida.sort((a, b) => (b.vistas ?? b.visitantes ?? b.veces ?? 0) - (a.vistas ?? a.visitantes ?? a.veces ?? 0));
    };
    return [
      g('Departamento (aprox.)', u.porRegion ?? [], 'visitantes'),
      g('Ciudad (aproximada)', u.porCiudad ?? [], 'visitantes'),
      g('País', u.porPais ?? [], 'visitantes'),
      g('Páginas más vistas', agrupar(u.porPagina), 'vistas'),
      g('Por dónde entran', agrupar(u.porEntrada ?? []), 'visitantes'),
      g('Tiempo medio por página (s)', (u.tiempoPorPagina ?? []).map(t => ({ nombre: t.nombre, veces: t.segundos })), 'segundos'),
      g('De dónde llegan', u.porOrigen, 'visitantes'),
      g('Cuántos días vuelven', u.porFidelidad ?? [], 'visitantes'),
      g('Día de la semana', u.porDiaSemana ?? [], 'visitantes'),
      g('Conexión', u.porConexion ?? [], 'visitantes'),
      g('Memoria del equipo', u.porMemoria ?? [], 'visitantes'),
      g('Núcleos del procesador', u.porNucleos ?? [], 'visitantes'),
      g('Tema de color', u.porTema ?? [], 'visitantes'),
      g('Dispositivo', u.porDispositivo, 'visitantes'),
      g('Navegador', u.porNavegador, 'visitantes'),
      g('Sistema operativo', u.porSistema, 'visitantes'),
      g('Idioma', u.porIdioma, 'visitantes'),
      g('Ancho de pantalla (px)', u.porPantalla, 'visitantes'),
      g('Mapa 3D · acciones', u.mapaAcciones.map(a => ({ ...a, nombre: NOMBRE_ACCION[a.nombre] ?? a.nombre })), 'veces'),
      g('Mapa 3D · zonas más tocadas', u.mapaZonas, 'veces'),
      g('Mapa 3D · iconos más abiertos', u.mapaIconos, 'veces'),
      g('Mapa 3D · capas de la leyenda', u.mapaCapas, 'veces'),
    ].filter(x => x.items.length);
  });

  barrasHora = computed(() => {
    const h = this.uso()?.porHora ?? [];
    const max = Math.max(1, ...h.map(x => x.vistas));
    return h.map(x => ({ ...x, alto: Math.round(x.vistas / max * 100) }));
  });

  barrasUso = computed(() => {
    const d = this.uso()?.porDia ?? [];
    const max = Math.max(1, ...d.map(x => x.vistas));
    return d.map((x, i) => ({ ...x, alto: Math.round(x.vistas / max * 100), fecha: i === d.length - 1 ? 'hoy' : fechaCorta(x.dia) }));
  });

  async cambiarDiasUso(dias: number): Promise<void> {
    if (this.diasUso() === dias) return;
    this.diasUso.set(dias);
    this.uso.set(await this.analitica.resumen(dias));
  }
  // Al entrar aquí como admin, este navegador ya quedó fuera del contador.
  excluido = signal(this.contador.excluido);

  // Barras de los últimos 30 días, en proporción al día con más visitantes.
  // Los días sin visitas quedan como una marca tenue en la base, no como barra.
  barras = computed(() => {
    const dias = this.visitas()?.porDia ?? [];
    const max = Math.max(1, ...dias.map(d => d.visitantes));
    return dias.map((d, i) => ({
      ...d,
      alto: Math.round((d.visitantes / max) * 100),
      fecha: i === dias.length - 1 ? 'hoy' : fechaCorta(d.dia),
    }));
  });

  // Fechas bajo el eje: el primer día, el del medio y hoy.
  ejeFechas = computed(() => {
    const b = this.barras();
    return b.length ? [b[0].fecha, b[Math.floor(b.length / 2)].fecha, b[b.length - 1].fecha] : [];
  });

  async ngOnInit(): Promise<void> {
    // el aviso de la campana llega con ?mensajes=nuevo: abre ya filtrado en los nuevos
    const q = this.route.snapshot.queryParamMap.get('mensajes');
    if (q === 'nuevo' || q === 'leido' || q === 'respondido') this.filtroEstado.set(q);

    const [stats, visitas, uso] = await Promise.all([
      this.adminService.getStats(), this.contador.resumen(), this.analitica.resumen(this.diasUso()), this.cargarMensajes(), this.cargarResumen(),
    ]);
    this.stats.set(stats);
    this.uso.set(uso);
    this.visitas.set(visitas);
    this.excluido.set(this.contador.excluido);
    this.loading.set(false);
    if (q) this.irAMensajes();

    // si ya estaba en el panel y toca el aviso otra vez, el componente no se recrea: se atiende aquí
    this.route.queryParamMap.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const e = p.get('mensajes');
      if (e !== 'nuevo' && e !== 'leido' && e !== 'respondido') return;
      this.filtroEstado.set(e);
      this.cargarMensajes();
      this.cargarResumen();
      this.irAMensajes();
    });
  }

  private irAMensajes(): void {
    setTimeout(() => document.getElementById('mensajes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  /** primera página con el filtro actual (o la siguiente, con `mas`) */
  async cargarMensajes(mas = false): Promise<void> {
    const turno = ++this.turnoMensajes;
    this.cargandoMensajes.set(true);
    const desde = mas ? (this.mensajes()?.length ?? 0) : 0;
    const r = await this.mensajesSrv.listar({ dependencia: this.filtroDep(), estado: this.filtroEstado() }, desde, 50);
    if (turno !== this.turnoMensajes) return; // llegó tarde: ya se pidió otro filtro
    this.cargandoMensajes.set(false);
    if (!r) { if (!mas) this.mensajes.set(null); return; }
    this.mensajes.update(l => mas ? [...(l ?? []), ...r.lista] : r.lista);
    this.totalFiltrados.set(r.total);
  }

  private async cargarResumen(): Promise<void> {
    this.resumenSec.set(await this.mensajesSrv.resumen());
  }

  elegirDep(e: Event): void {
    this.filtroDep.set((e.target as HTMLSelectElement).value || null);
    this.cargarMensajes();
  }

  elegirEstado(k: EstadoMensaje | null): void {
    if (this.filtroEstado() === k) return;
    this.filtroEstado.set(k);
    this.cargarMensajes();
  }

  nombreDep(r: ResumenSecretaria): string { return r.dependencia_nombre ?? r.dependencia; }

  motivo(k: string): string { return this.nombresMotivo.get(k as never) ?? k; }

  fecha(iso: string): string {
    return new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  async marcar(m: Mensaje, estado: EstadoMensaje): Promise<void> {
    if (await this.mensajesSrv.marcar(m.id, estado)) {
      // queda en la lista aunque ya no cumpla el filtro, para no hacerlo desaparecer bajo el cursor
      this.mensajes.update(l => (l ?? []).map(x => x.id === m.id ? { ...x, estado } : x));
      const antes = m.estado === 'nuevo' ? -1 : 0, despues = estado === 'nuevo' ? 1 : 0;
      this.resumenSec.update(r => r?.map(x => x.dependencia === m.dependencia ? { ...x, nuevos: x.nuevos + antes + despues } : x) ?? null);
    }
  }
}

const NOMBRE_ACCION: Record<string, string> = {
  mapa3d_aislar: 'Aislar una zona (doble clic)', mapa3d_zona: 'Elegir una zona', mapa3d_icono: 'Abrir un icono', mapa3d_capa: 'Encender o apagar una capa',
};

/** '2026-11-03' → '3 nov' (sin pasar por zona horaria) */
function fechaCorta(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${meses[m - 1]}`;
}
