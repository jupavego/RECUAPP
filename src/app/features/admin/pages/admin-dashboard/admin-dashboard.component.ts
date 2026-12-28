import { Component, DestroyRef, OnInit, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { skip } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { AdminService, AdminStats } from '../../services/admin.service';
import { ContadorVisitasService, ResumenVisitas } from '../../../../core/services/contador-visitas.service';
import { AnaliticaService, ResumenUso } from '../../../../core/services/analitica.service';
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
  /** las cifras clave de los últimos 30 días; el detalle completo está en /admin/visitas */
  cifras = computed(() => {
    const u = this.uso();
    if (!u) return [];
    const hay = u.visitantesMapa !== undefined;   // la migración 031 trae lo demás
    const num = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(v));
    return [
      { valor: num(u.visitantes), etiqueta: 'Visitantes con medición' },
      { valor: num(u.paginasVistas), etiqueta: 'Páginas vistas' },
      ...(hay ? [
        { valor: num(u.paginasPorVisita), etiqueta: 'Páginas por visita' },
        { valor: u.segundosPorPagina ? this.duracion(u.segundosPorPagina) : '—', etiqueta: 'Tiempo medio por página' },
        { valor: num(u.visitantesMapa), etiqueta: 'Usaron el mapa 3D' },
      ] : [{ valor: num(u.accionesMapa), etiqueta: 'Acciones en el mapa 3D' }]),
      { valor: num(u.recurrentes), etiqueta: 'Ya habían vuelto' },
    ];
  });

  private duracion(s: number): string { return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; }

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
      this.adminService.getStats(), this.contador.resumen(), this.analitica.resumen(30), this.cargarMensajes(), this.cargarResumen(),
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

  async eliminar(m: Mensaje): Promise<void> {
    if (!confirm(`¿Eliminar para siempre el mensaje de ${m.nombre}? No se puede deshacer.`)) return;
    if (!(await this.mensajesSrv.eliminar(m.id))) {
      alert('No se pudo eliminar el mensaje. Si es la primera vez, falta aplicar la migración 032 en Supabase.');
      return;
    }
    this.mensajes.update(l => (l ?? []).filter(x => x.id !== m.id));
    this.totalFiltrados.update(n => Math.max(0, n - 1));
    this.resumenSec.update(r => r?.map(x => x.dependencia === m.dependencia
      ? { ...x, total: Math.max(0, x.total - 1), nuevos: Math.max(0, x.nuevos - (m.estado === 'nuevo' ? 1 : 0)) } : x) ?? null);
  }
}

/** '2026-11-03' → '3 nov' (sin pasar por zona horaria) */
function fechaCorta(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${meses[m - 1]}`;
}
