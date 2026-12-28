import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MapaVisitasComponent } from '../../components/mapa-visitas/mapa-visitas.component';
import { TablaSegmentoComponent } from '../../components/tabla-segmento/tabla-segmento.component';
import { AccionMapa, DetalleVisitas, DiaVisitas, SegmentoVisitas, TotalesVisitas, VisitasService } from '../../services/visitas.service';
import { duracion, fechaCorta, numero, porcentaje, promedio } from '../../utils/formato';
import { paisEs, regionEs } from '../../utils/zona';

type Grupo = 'procedencia' | 'comportamiento' | 'equipos';

/** Cada dato que se capta de una visita, en el orden en que se muestra. `orden`: valores que tienen un orden propio. */
const CAMPOS: { campo: string; grupo: Grupo; titulo: string; columna: string; orden?: string[] }[] = [
  { campo: 'origen', grupo: 'procedencia', titulo: 'De qué sitio o campaña llegan', columna: 'Origen' },
  { campo: 'region', grupo: 'procedencia', titulo: 'Departamento (aproximado)', columna: 'Departamento' },
  { campo: 'ciudad', grupo: 'procedencia', titulo: 'Ciudad (aproximada)', columna: 'Ciudad' },
  { campo: 'pais', grupo: 'procedencia', titulo: 'País', columna: 'País' },
  { campo: 'tipo', grupo: 'comportamiento', titulo: 'Primera vez o regreso', columna: 'Visita' },
  { campo: 'fidelidad', grupo: 'comportamiento', titulo: 'Cuántos días distintos vinieron', columna: 'Días en el periodo', orden: ['un solo día', '2 a 3 días', '4 días o más'] },
  { campo: 'profundidad', grupo: 'comportamiento', titulo: 'Cuántas páginas ven', columna: 'Páginas en la visita', orden: ['1 página', '2 a 3 páginas', '4 a 9 páginas', '10 páginas o más'] },
  { campo: 'duracion', grupo: 'comportamiento', titulo: 'Cuánto se quedan', columna: 'Tiempo con la página a la vista', orden: ['sin medir', 'menos de 30 s', '30 s a 2 min', '2 a 10 min', 'más de 10 min'] },
  { campo: 'entrada', grupo: 'comportamiento', titulo: 'Por qué página entran', columna: 'Primera página' },
  { campo: 'salida', grupo: 'comportamiento', titulo: 'En qué página terminan', columna: 'Última página' },
  { campo: 'dispositivo', grupo: 'equipos', titulo: 'Dispositivo', columna: 'Dispositivo' },
  { campo: 'sistema', grupo: 'equipos', titulo: 'Sistema operativo', columna: 'Sistema' },
  { campo: 'navegador', grupo: 'equipos', titulo: 'Navegador', columna: 'Navegador' },
  { campo: 'equipo', grupo: 'equipos', titulo: 'Combinación de equipo', columna: 'Dispositivo · sistema · navegador' },
  { campo: 'pantalla', grupo: 'equipos', titulo: 'Ancho de pantalla', columna: 'Píxeles', orden: ['<480', '480-767', '768-1199', '1200-1919', '1920+'] },
  { campo: 'idioma', grupo: 'equipos', titulo: 'Idioma del navegador', columna: 'Idioma' },
  { campo: 'conexion', grupo: 'equipos', titulo: 'Conexión', columna: 'Tipo' },
  { campo: 'memoria', grupo: 'equipos', titulo: 'Memoria del equipo', columna: 'Memoria' },
  { campo: 'nucleos', grupo: 'equipos', titulo: 'Núcleos del procesador', columna: 'Núcleos', orden: ['1-2', '3-4', '5-8', '9+'] },
  { campo: 'tema', grupo: 'equipos', titulo: 'Tema de color', columna: 'Tema' },
  { campo: 'instalada', grupo: 'equipos', titulo: 'Cómo abren la app', columna: 'Modo' },
  { campo: 'ahorro', grupo: 'equipos', titulo: 'Ahorro de datos', columna: 'Ajuste' },
];
const DISPOSITIVOS: Record<string, string> = { movil: 'móvil' };

const METRICAS = [
  { k: 'visitas', n: 'Visitas medidas' }, { k: 'sitio', n: 'Contador del sitio' }, { k: 'paginas', n: 'Páginas vistas' },
  { k: 'acciones', n: 'Acciones en el mapa 3D' }, { k: 'segundos', n: 'Tiempo total' },
] as const;
type Metrica = typeof METRICAS[number]['k'];

const ACCIONES: { tipo: string; titulo: string }[] = [
  { tipo: 'mapa3d_zona', titulo: 'Zonas elegidas' }, { tipo: 'mapa3d_aislar', titulo: 'Zonas aisladas (doble clic)' },
  { tipo: 'mapa3d_icono', titulo: 'Iconos abiertos' }, { tipo: 'mapa3d_capa', titulo: 'Capas encendidas o apagadas' },
];

const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** /admin/visitas: todo lo que se capta de quien visita el sitio, con el mapa de Colombia por municipio. */
@Component({
  selector: 'app-admin-visitas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MapaVisitasComponent, TablaSegmentoComponent],
  templateUrl: './admin-visitas.component.html',
  styleUrl: './admin-visitas.component.scss',
})
export class AdminVisitasComponent implements OnInit {
  private readonly servicio = inject(VisitasService);

  readonly periodos = [7, 15, 30, 90, 365];
  readonly dias = signal(30);
  readonly cargando = signal(true);
  readonly faltaMigracion = signal(false);
  readonly datos = signal<DetalleVisitas | null>(null);
  private turno = 0;

  readonly secciones = [
    { id: 'mapa', n: 'Mapa' }, { id: 'dias', n: 'Días y horas' }, { id: 'procedencia', n: 'Procedencia' },
    { id: 'comportamiento', n: 'Comportamiento' }, { id: 'paginas', n: 'Páginas' }, { id: 'equipos', n: 'Equipos' },
    { id: 'mapa3d', n: 'Mapa 3D' },
  ];
  readonly numero = numero;
  readonly duracion = duracion;

  ngOnInit(): void { void this.cargar(30); }

  async cargar(dias: number): Promise<void> {
    const turno = ++this.turno;
    this.dias.set(dias);
    this.cargando.set(true);
    const r = await this.servicio.detalle(dias);
    if (turno !== this.turno) return;   // ya se pidió otro periodo
    this.datos.set(r.datos);
    this.faltaMigracion.set(r.faltaMigracion);
    this.cargando.set(false);
  }

  irA(id: string): void {
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('v-' + id)?.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
  }

  // ── Cifras ────────────────────────────────────────────────────────────────
  /** el periodo anterior solo sirve para comparar si ya se medía cuando empezó */
  readonly comparable = computed(() => {
    const d = this.datos();
    if (!d?.desde) return false;
    return (Date.parse(d.hoy) - Date.parse(d.desde)) / 864e5 >= d.dias * 2 - 1;
  });
  readonly desde = computed(() => { const d = this.datos()?.desde; return d ? fechaCorta(d) : ''; });

  readonly cifras = computed(() => {
    const d = this.datos();
    if (!d) return [];
    const a = d.actual, b = this.comparable() ? d.anterior : null;
    const pct = (t: TotalesVisitas, k: 'conMapa' | 'rebote' | 'recurrentes') => t.visitas ? t[k] / t.visitas * 100 : null;
    const cambio = (x: number | null, y: number | null | undefined, puntos = false): string => {
      if (!b || x === null || y === null || y === undefined || (!puntos && !y)) return '';
      const v = Math.round(puntos ? x - y : (x - y) / y * 100);
      return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}${puntos ? ' puntos' : ' %'}`;
    };
    const razon = (t: TotalesVisitas) => t.visitas ? t.paginas / t.visitas : null;
    return [
      { v: numero(a.visitas), n: 'Visitas medidas', c: cambio(a.visitas, b?.visitas) },
      { v: numero(a.visitantes), n: 'Visitantes distintos', c: cambio(a.visitantes, b?.visitantes) },
      { v: numero(a.paginas), n: 'Páginas vistas', c: cambio(a.paginas, b?.paginas) },
      { v: promedio(a.paginas, a.visitas), n: 'Páginas por visita', c: cambio(razon(a), b && razon(b)) },
      { v: duracion(a.segundos), n: 'Tiempo por visita', c: cambio(a.segundos, b?.segundos) },
      { v: porcentaje(a.recurrentes, a.visitas), n: 'Ya había venido', c: cambio(pct(a, 'recurrentes'), b && pct(b, 'recurrentes'), true) },
      { v: porcentaje(a.conMapa, a.visitas), n: 'Usó el mapa 3D', c: cambio(pct(a, 'conMapa'), b && pct(b, 'conMapa'), true) },
      { v: porcentaje(a.rebote, a.visitas), n: 'Se fue sin explorar', c: cambio(pct(a, 'rebote'), b && pct(b, 'rebote'), true) },
      { v: numero(a.acciones), n: 'Acciones en el mapa 3D', c: cambio(a.acciones, b?.acciones) },
      { v: numero(d.visitasSitio), n: 'Visitas del contador del sitio', c: '' },
    ];
  });

  // ── Días y horas ──────────────────────────────────────────────────────────
  readonly metricas = METRICAS;
  readonly metrica = signal<Metrica>('visitas');
  readonly nombreMetrica = computed(() => METRICAS.find(m => m.k === this.metrica())!.n);
  valorDia(d: DiaVisitas, k: Metrica): string { return k === 'segundos' ? duracion(d.segundos) : numero(d[k]); }

  readonly barras = computed(() => {
    const dias = this.datos()?.porDia ?? [], k = this.metrica();
    const max = Math.max(1, ...dias.map(d => d[k]));
    const visibles = dias.length <= 31;
    return dias.map(d => ({
      dia: d.dia, alto: d[k] / max * 100,
      vuelven: k === 'visitas' && d.visitas ? d.vuelven / d.visitas * 100 : 0,
      cifra: visibles && d[k] && k !== 'segundos' ? numero(d[k]) : '',
      texto: `${fechaCorta(d.dia)}: ${this.valorDia(d, k)}${k === 'visitas' && d.vuelven ? ` (${d.vuelven} ya habían venido)` : ''}`,
    }));
  });
  readonly eje = computed(() => {
    const b = this.barras();
    return b.length ? [b[0], b[Math.floor(b.length / 2)], b[b.length - 1]].map((x, i) => i === 2 ? 'hoy' : fechaCorta(x.dia)) : [];
  });
  readonly tablaDias = computed(() => [...(this.datos()?.porDia ?? [])].reverse()
    .filter(d => d.visitas || d.sitio).map(d => ({ ...d, fecha: fechaCorta(d.dia) })));

  readonly horas = Array.from({ length: 24 }, (_, h) => h);
  readonly horario = computed(() => {
    const h = this.datos()?.horario ?? [];
    const max = Math.max(1, ...h.map(x => x.vistas));
    const m = new Map(h.map(x => [x.diasem * 100 + x.hora, x]));
    return DIAS_SEMANA.map((n, i) => {
      const celdas = this.horas.map(hora => {
        const x = m.get((i + 1) * 100 + hora);
        return { hora, vistas: x?.vistas ?? 0, fuerza: x ? 12 + x.vistas / max * 88 : 0, texto: `${n}, ${hora}:00: ${x?.vistas ?? 0} páginas vistas, ${x?.visitantes ?? 0} visitantes` };
      });
      return { n, celdas, total: celdas.reduce((s, c) => s + c.vistas, 0) };
    });
  });

  // ── Desgloses ─────────────────────────────────────────────────────────────
  private readonly desgloses = computed(() => {
    const porCampo = new Map<string, SegmentoVisitas[]>();
    for (const s of this.datos()?.segmentos ?? []) porCampo.set(s.campo, [...(porCampo.get(s.campo) ?? []), s]);
    return CAMPOS.map(c => ({ ...c, datos: ordenar(juntar((porCampo.get(c.campo) ?? []).map(s => ({ ...s, valor: nombreValor(s) }))), c.orden) }))
      .filter(c => c.datos.length);
  });
  readonly procedencia = computed(() => this.desgloses().filter(d => d.grupo === 'procedencia'));
  readonly comportamiento = computed(() => this.desgloses().filter(d => d.grupo === 'comportamiento'));
  readonly equipos = computed(() => this.desgloses().filter(d => d.grupo === 'equipos'));

  // ── Páginas y mapa 3D ─────────────────────────────────────────────────────
  readonly todasPaginas = signal(false);
  readonly paginas = computed(() => { const p = this.datos()?.paginas ?? []; return this.todasPaginas() ? p : p.slice(0, 20); });
  readonly mapa3d = computed(() => {
    const lista = this.datos()?.mapa ?? [];
    return ACCIONES.map(a => {
      const filas: AccionMapa[] = lista.filter(x => x.tipo === a.tipo);
      return { ...a, filas, total: filas.reduce((s, x) => s + x.veces, 0) };
    }).filter(a => a.filas.length);
  });
}

function nombreValor(s: SegmentoVisitas): string {
  if (s.valor === 'no informa') return s.campo === 'pais' || s.campo === 'region' || s.campo === 'ciudad' ? 'Sin ubicar' : 'No informa';
  if (s.campo === 'region') return regionEs(s.valor);
  if (s.campo === 'pais') return paisEs(s.valor);
  if (s.campo === 'ciudad') { const m = /^(.*) \((.*)\)$/.exec(s.valor); return m ? `${m[1]} (${regionEs(m[2])})` : s.valor; }
  if (s.campo === 'dispositivo') return DISPOSITIVOS[s.valor] ?? s.valor;
  if (s.campo === 'equipo') return s.valor.replace(/^movil/, 'móvil');
  if (s.campo === 'idioma') { try { return new Intl.DisplayNames(['es'], { type: 'language' }).of(s.valor) ?? s.valor; } catch { return s.valor; } }
  return s.valor;
}

/** Une los valores que quedan iguales al escribirlos en español («Bogota D.C.» y «Bogotá D.C.»). */
function juntar(lista: SegmentoVisitas[]): SegmentoVisitas[] {
  const m = new Map<string, SegmentoVisitas>();
  for (const s of lista) {
    const x = m.get(s.valor);
    if (!x) { m.set(s.valor, { ...s }); continue; }
    const visitas = x.visitas + s.visitas;
    x.segundos = Math.round(((x.segundos ?? 0) * x.visitas + (s.segundos ?? 0) * s.visitas) / visitas) || null;
    x.visitas = visitas; x.visitantes += s.visitantes; x.paginas += s.paginas; x.mapa += s.mapa; x.rebote += s.rebote;
  }
  return [...m.values()];
}

function ordenar(lista: SegmentoVisitas[], orden?: string[]): SegmentoVisitas[] {
  if (!orden) return lista.sort((a, b) => b.visitas - a.visitas);
  const i = (v: string) => { const k = orden.indexOf(v); return k < 0 ? orden.length : k; };
  return lista.sort((a, b) => i(a.valor) - i(b.valor));
}
