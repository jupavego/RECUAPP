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

  /** pestañas del tablero de uso: cada una agrupa los bloques de un mismo tema */
  readonly pestanasUso = [
    { k: 'resumen', n: 'Resumen' }, { k: 'procedencia', n: 'Procedencia' }, { k: 'audiencia', n: 'Audiencia' },
    { k: 'comportamiento', n: 'Comportamiento' }, { k: 'mapa', n: 'Mapa 3D' },
  ] as const;
  pestanaUso = signal<'resumen' | 'procedencia' | 'audiencia' | 'comportamiento' | 'mapa'>('resumen');

  /** las seis cifras que mandan arriba y las de apoyo en fichas pequeñas */
  cifras = computed(() => {
    const u = this.uso();
    if (!u) return { principales: [], apoyo: [] };
    const hay = u.visitantesMapa !== undefined;   // la migración 031 trae lo demás
    const num = (v: number | null | undefined, sufijo = '') => (v === null || v === undefined ? '—' : v + sufijo);
    return {
      principales: [
        { valor: num(u.visitantes), etiqueta: 'Visitantes con medición' },
        { valor: num(u.paginasVistas), etiqueta: 'Páginas vistas' },
        ...(hay ? [
          { valor: num(u.paginasPorVisita), etiqueta: 'Páginas por visita' },
          { valor: u.segundosPorPagina ? this.duracion(u.segundosPorPagina) : '—', etiqueta: 'Tiempo medio por página' },
          { valor: num(u.visitantesMapa), etiqueta: 'Usaron el mapa 3D' },
        ] : [{ valor: num(u.accionesMapa), etiqueta: 'Acciones en el mapa 3D' }]),
        { valor: num(u.recurrentes), etiqueta: 'Ya habían vuelto' },
      ],
      apoyo: hay ? [
        { valor: num(u.accionesMapa), etiqueta: 'acciones en el mapa 3D' },
        { valor: num(u.rebotePct, ' %'), etiqueta: 'se van sin explorar' },
        { valor: num(u.instalada), etiqueta: 'con la app instalada' },
        { valor: num(u.ahorroDatos), etiqueta: 'con ahorro de datos' },
      ] : [],
    };
  });

  private duracion(s: number): string { return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; }

  /** aviso bajo los bloques de ubicación: lo que no se pudo ubicar y lo que viene de fuera de Colombia */
  notaZona = computed(() => {
    const paises = this.uso()?.porPais ?? [];
    if (!paises.length) return '';
    const v = (c: Conteo) => c.visitantes ?? 0;
    const sin = paises.filter(c => c.nombre === 'sin ubicar').reduce((s, c) => s + v(c), 0);
    const fuera = paises.filter(c => c.nombre !== 'sin ubicar' && c.nombre !== 'CO').reduce((s, c) => s + v(c), 0);
    const partes: string[] = [];
    if (sin) partes.push(`${sin} visitante${sin === 1 ? '' : 's'} sin ubicar (entraron antes de que existiera la medición de zona o sin pasar por recuaapp.com).`);
    if (fuera) partes.push(`${fuera} desde fuera de Colombia: puede ser un servidor o un robot de vista previa y no una persona.`);
    return partes.join(' ');
  });

  /** cada desglose como lista de barras horizontales, en proporción a su mayor valor */
  desgloses = computed(() => {
    const u = this.uso();
    if (!u) return [];
    type Fila = { nombre: string; sub?: string; valor: number };
    const medida = (unidad: string) => (c: Conteo) => (unidad === 'vistas' ? c.vistas : unidad === 'visitantes' ? c.visitantes : c.veces) ?? 0;
    // se juntan los nombres que quedan iguales tras normalizar (p. ej. «Bogota D.C.» y «Bogotá D.C.»)
    const juntar = (filas: Fila[]): Fila[] => {
      const m = new Map<string, Fila>();
      for (const f of filas) {
        const k = f.nombre + '|' + (f.sub ?? '');
        const x = m.get(k);
        if (x) x.valor += f.valor; else m.set(k, { ...f });
      }
      return [...m.values()].sort((a, b) => b.valor - a.valor);
    };
    const g = (grupo: GrupoUso, titulo: string, lista: Conteo[], unidad: string, opciones: { resumen?: boolean; sinUbicar?: boolean; normalizar?: (c: Conteo) => Fila } = {}) => {
      const val = medida(unidad);
      let filas: Fila[] = lista
        .filter(c => !(opciones.sinUbicar && c.nombre === 'sin ubicar'))
        .map(c => opciones.normalizar ? opciones.normalizar(c) : { nombre: c.nombre ?? '—', valor: val(c) });
      filas = juntar(filas);
      const max = Math.max(1, ...filas.map(f => f.valor));
      return { grupo, titulo, unidad, resumen: !!opciones.resumen, items: filas.map(f => ({ ...f, pct: Math.round(f.valor / max * 100) })) };
    };
    // las fichas de responsables (/responsables/<dependencia>/…) cuentan como una sola fila
    const agrupar = (lista: Conteo[]): Conteo[] => {
      const salida: Conteo[] = [];
      let fichas: Conteo | null = null;
      for (const c of lista) {
        if (!/^\/responsables\/.+/.test(c.nombre ?? '')) { salida.push(c); continue; }
        if (!fichas) { fichas = { nombre: '/responsables/… (fichas)', vistas: 0, visitantes: 0, veces: 0 }; salida.push(fichas); }
        fichas.vistas = (fichas.vistas ?? 0) + (c.vistas ?? 0);
        fichas.visitantes = (fichas.visitantes ?? 0) + (c.visitantes ?? 0);
        fichas.veces = (fichas.veces ?? 0) + (c.veces ?? 0);
      }
      return salida;
    };
    const vis = medida('visitantes');
    return [
      g('procedencia', 'Departamento (aprox.)', u.porRegion ?? [], 'visitantes', { resumen: true, sinUbicar: true,
        normalizar: c => ({ nombre: regionEs(c.nombre), valor: vis(c) }) }),
      g('procedencia', 'Ciudad (aproximada)', u.porCiudad ?? [], 'visitantes', { sinUbicar: true,
        normalizar: c => { const m = /^(.*) \((.*)\)$/.exec(c.nombre ?? ''); return m ? { nombre: m[1], sub: regionEs(m[2]), valor: vis(c) } : { nombre: c.nombre, valor: vis(c) }; } }),
      g('procedencia', 'País', u.porPais ?? [], 'visitantes', { sinUbicar: true, normalizar: c => ({ nombre: paisEs(c.nombre), valor: vis(c) }) }),
      g('procedencia', 'De dónde llegan', u.porOrigen, 'visitantes', { resumen: true }),
      g('comportamiento', 'Páginas más vistas', agrupar(u.porPagina), 'vistas', { resumen: true }),
      g('comportamiento', 'Por dónde entran', agrupar(u.porEntrada ?? []), 'visitantes'),
      g('comportamiento', 'Tiempo medio por página (segundos)', (u.tiempoPorPagina ?? []).map(t => ({ nombre: t.nombre, veces: t.segundos })), 'segundos'),
      g('comportamiento', 'Cuántos días vuelven', u.porFidelidad ?? [], 'visitantes'),
      g('comportamiento', 'Día de la semana', u.porDiaSemana ?? [], 'visitantes'),
      g('audiencia', 'Dispositivo', u.porDispositivo, 'visitantes'),
      g('audiencia', 'Navegador', u.porNavegador, 'visitantes'),
      g('audiencia', 'Sistema operativo', u.porSistema, 'visitantes'),
      g('audiencia', 'Idioma', u.porIdioma, 'visitantes'),
      g('audiencia', 'Ancho de pantalla (px)', u.porPantalla, 'visitantes'),
      g('audiencia', 'Conexión', u.porConexion ?? [], 'visitantes'),
      g('audiencia', 'Memoria del equipo', u.porMemoria ?? [], 'visitantes'),
      g('audiencia', 'Núcleos del procesador', u.porNucleos ?? [], 'visitantes'),
      g('audiencia', 'Tema de color', u.porTema ?? [], 'visitantes'),
      g('mapa', 'Acciones', u.mapaAcciones.map(a => ({ ...a, nombre: NOMBRE_ACCION[a.nombre] ?? a.nombre })), 'veces'),
      g('mapa', 'Zonas más tocadas', u.mapaZonas, 'veces'),
      g('mapa', 'Iconos más abiertos', u.mapaIconos, 'veces'),
      g('mapa', 'Capas de la leyenda', u.mapaCapas, 'veces'),
    ].filter(x => x.items.length);
  });

  /** los bloques de la pestaña activa; el resumen trae solo los cinco primeros de los bloques más útiles */
  bloquesUso = computed(() => {
    const p = this.pestanaUso();
    if (p === 'resumen') return this.desgloses().filter(b => b.resumen).map(b => ({ ...b, items: b.items.slice(0, 5) }));
    return this.desgloses().filter(b => b.grupo === p);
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

type GrupoUso = 'procedencia' | 'audiencia' | 'comportamiento' | 'mapa';

/** departamentos que Cloudflare entrega en inglés o sin tildes → como se escriben en Colombia */
const DEPARTAMENTOS: Record<string, string> = {
  'bogota d.c.': 'Bogotá D. C.', 'bogota': 'Bogotá D. C.', 'atlantico': 'Atlántico', 'bolivar': 'Bolívar', 'boyaca': 'Boyacá',
  'caqueta': 'Caquetá', 'choco': 'Chocó', 'cordoba': 'Córdoba', 'quindio': 'Quindío', 'narino': 'Nariño', 'guainia': 'Guainía',
  'vaupes': 'Vaupés', 'archipelago of san andres, providencia and santa catalina': 'San Andrés y Providencia',
  'san andres and providencia': 'San Andrés y Providencia', 'san andres': 'San Andrés y Providencia',
};
function regionEs(r: string | undefined): string {
  const s = (r ?? '').replace(/\s+(Department|Province|State)$/i, '').trim();
  const clave = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return DEPARTAMENTOS[clave] ?? s;
}
/** «CO» → «Colombia», «US» → «Estados Unidos» */
function paisEs(codigo: string | undefined): string {
  try { return new Intl.DisplayNames(['es'], { type: 'region' }).of((codigo ?? '').toUpperCase()) ?? (codigo ?? '—'); } catch { return codigo ?? '—'; }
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
