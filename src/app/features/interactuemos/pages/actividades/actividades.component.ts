import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { icono3d } from '../../../plan/services/iconos-3d';
import { ActividadBoletaComponent } from '../../components/actividad-boleta.component';
import {
  Actividad, ActividadesService, LISTA_TIPOS, TIPOS, TipoActividad, cuentaRegresiva, diaLargo, franja, grupoDeFecha, hojaCalendario,
} from '../../services/actividades.service';

/**
 * Muro de Actividades: lo que convocan las secretarías, como una cartelera. Arriba, la próxima en grande;
 * debajo, la agenda agrupada por cuándo (hoy, mañana, esta semana, por mes), con filtros por secretaría y tipo.
 */
@Component({
  selector: 'app-actividades',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, ActividadBoletaComponent],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" style="--c:#D35400">
  <div class="ix__marco ix__marco--ancho">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span><span>Actividades</span>
    </nav>

    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9.5 15l1.8 1.8 3.7-3.6"/></svg>
      </span>
      <div>
        <h1>Actividades</h1>
        <p>Talleres, jornadas, encuentros y convocatorias que abren las secretarías de Girardota. Marca «Me interesa» y te avisamos si algo cambia.</p>
      </div>
    </header>

    @if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar las actividades. Revisa tu conexión y recarga la página.</p>
    } @else if (cargando()) {
      <p class="cargando" aria-live="polite">Cargando la cartelera…</p>
    } @else {
      <!-- la próxima, en grande -->
      @if (vista() === 'proximas' && destacada(); as d) {
        @let h = hoja(d.inicio);
        <a class="cartel" [routerLink]="['/interactuemos/actividades', d.id]" [style.--t]="tipoDe(d).c">
          <span class="cartel__fondo" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path [attr.d]="tipoDe(d).d" /></svg>
          </span>
          <span class="cartel__fecha" aria-hidden="true">
            <span>{{ h.semana }}</span><b>{{ h.dia }}</b><span>{{ h.mes }}</span>
          </span>
          <span class="cartel__txt">
            <span class="cartel__eti">Lo próximo · {{ tipoDe(d).n }} · {{ falta(d) }}</span>
            <span class="cartel__t">{{ d.titulo }}</span>
            <span class="cartel__meta">{{ dia(d.inicio) }}, {{ horas(d) }} · {{ d.modalidad === 'virtual' ? 'En línea' : (d.lugar || d.direccion) }}</span>
            <span class="cartel__quien">
              @if (icono(d.dependencia); as u) { <img [src]="u" alt="" width="26" height="26" /> }
              {{ d.dependencia_nombre }}
            </span>
          </span>
          <span class="cartel__ir" aria-hidden="true">Ver detalles →</span>
        </a>
      }

      <!-- la ciudadanía también propone -->
      <a class="idea" routerLink="/interactuemos/actividades/proponer">
        <span class="idea__ico" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.6 1 2.5h6c0-.9.2-1.7 1-2.5A6 6 0 0 0 12 3z"/></svg>
        </span>
        <span class="idea__txt"><b>¿Hace falta una capacitación o un taller?</b> Propónselo a la secretaría que corresponde: su equipo lo revisa y te responde.</span>
        <span class="idea__ir" aria-hidden="true">Proponer →</span>
      </a>

      <!-- filtros -->
      <div class="filtros">
        <div class="segmentos" role="tablist" aria-label="Cuándo">
          <button type="button" role="tab" [attr.aria-selected]="vista() === 'proximas'" [class.on]="vista() === 'proximas'" (click)="vista.set('proximas')">
            Próximas <span>{{ proximas().length }}</span>
          </button>
          <button type="button" role="tab" [attr.aria-selected]="vista() === 'pasadas'" [class.on]="vista() === 'pasadas'" (click)="verPasadas()">
            Ya se hicieron
          </button>
        </div>
        @if (secretarias().length > 1) {
          <div class="chips" role="group" aria-label="Secretaría">
            <button type="button" class="fchip" [class.on]="!fDep()" (click)="fDep.set('')">Todas las secretarías</button>
            @for (s of secretarias(); track s.id) {
              <button type="button" class="fchip" [class.on]="fDep() === s.id" (click)="fDep.set(fDep() === s.id ? '' : s.id)">
                @if (icono(s.id); as u) { <img [src]="u" alt="" width="20" height="20" /> }{{ corto(s.nombre) }} <span>{{ s.n }}</span>
              </button>
            }
          </div>
        }
        @if (tiposUsados().length > 1) {
          <div class="chips" role="group" aria-label="Tipo de actividad">
            @for (t of tiposUsados(); track t) {
              <button type="button" class="fchip fchip--tipo" [style.--t]="info[t].c" [class.on]="fTipo() === t" (click)="fTipo.set(fTipo() === t ? '' : t)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="info[t].d" /></svg>{{ info[t].n }}
              </button>
            }
          </div>
        }
      </div>

      <!-- la agenda -->
      @if (!grupos().length) {
        <div class="vacio vacio--ilus">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
          @if (hayFiltros()) {
            <p>No hay actividades con esos filtros. <button type="button" class="enlace" (click)="limpiar()">Ver todas</button></p>
          } @else if (vista() === 'proximas') {
            <p>Por ahora no hay actividades programadas. Cuando una secretaría publique una, aparecerá aquí y te llegará un aviso.</p>
          } @else {
            <p>Todavía no hay actividades pasadas.</p>
          }
        </div>
      } @else {
        @for (g of grupos(); track g.nombre) {
          <section class="dia" [attr.aria-label]="g.nombre">
            <h2 class="dia__t"><span>{{ g.nombre }}</span><small>{{ g.items.length }} {{ g.items.length === 1 ? 'actividad' : 'actividades' }}</small></h2>
            <ul class="tablero">
              @for (a of g.items; track a.id) { <li><app-actividad-boleta [actividad]="a" [compacta]="vista() === 'pasadas'" /></li> }
            </ul>
          </section>
        }
      }
    }
  </div>
</main>
`,
  styles: [`
    .ix__marco--ancho { max-width: 1120px; }

    .cartel { --t: #D35400; position: relative; isolation: isolate; overflow: hidden; display: grid; grid-template-columns: auto 1fr auto;
      gap: 1.5rem; align-items: center; padding: 1.6rem 1.8rem; margin-bottom: 2rem; border-radius: 22px; color: #fff; text-decoration: none;
      background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--t) 70%, #fff) 0%, var(--t) 45%, color-mix(in srgb, var(--t) 55%, #000) 100%);
      box-shadow: 0 14px 34px color-mix(in srgb, var(--t) 30%, transparent); transition: transform .2s ease; }
    .cartel:hover, .cartel:focus-visible { transform: translateY(-3px); }
    .cartel:focus-visible { outline: 3px solid var(--t); outline-offset: 3px; }
    .cartel__fondo { position: absolute; right: -40px; top: -40px; z-index: -1; opacity: .14; }
    .cartel__fondo svg { width: 260px; height: 260px; fill: none; stroke: #fff; stroke-width: 1.2; stroke-linecap: round; stroke-linejoin: round; }
    .cartel__fecha { display: grid; justify-items: center; padding: .7rem 1rem; min-width: 84px; border-radius: 16px;
      background: rgb(255 255 255 / .16); border: 1px dashed rgb(255 255 255 / .55); text-transform: uppercase; font-weight: 800; letter-spacing: .08em; font-size: .78rem; }
    .cartel__fecha b { font-family: var(--font-heading); font-size: 3rem; line-height: 1; letter-spacing: 0; }
    .cartel__txt { display: grid; gap: .35rem; min-width: 0; }
    .cartel__eti { font-size: .78rem; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; opacity: .9; }
    .cartel__t { font-family: var(--font-heading); font-size: clamp(1.35rem, 2.6vw, 1.9rem); font-weight: 800; line-height: 1.15; overflow-wrap: anywhere; }
    .cartel__meta { opacity: .95; }
    .cartel__quien { display: inline-flex; align-items: center; gap: .45rem; font-weight: 700; font-size: .9rem; }
    .cartel__quien img { border-radius: 6px; background: rgb(255 255 255 / .85); padding: 2px; }
    .cartel__ir { align-self: end; font-weight: 800; white-space: nowrap; }
    @media (max-width: 699.98px) { .cartel { grid-template-columns: 1fr; padding: 1.3rem; gap: 1rem; } .cartel__fecha { justify-self: start; } .cartel__ir { justify-self: start; } }

    .idea { display: flex; align-items: center; gap: 1rem; padding: 1rem 1.2rem; margin-bottom: 1.6rem; border-radius: 16px; text-decoration: none;
      color: inherit; background: var(--sup); border: 1.5px dashed color-mix(in srgb, #D99A14 60%, transparent); }
    .idea:hover, .idea:focus-visible { border-style: solid; border-color: #D99A14; }
    .idea__ico { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 4px 50% 50% 50%;
      background: color-mix(in srgb, #D99A14 16%, transparent); color: #A87400; }
    .idea__ico svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .idea__txt { flex: 1; color: var(--txt2); line-height: 1.45; }
    .idea__txt b { color: var(--txt); }
    .idea__ir { flex: none; font-weight: 800; color: #A87400; }
    @media (max-width: 599.98px) { .idea { flex-wrap: wrap; } .idea__ir { width: 100%; padding-left: 60px; } }
    .filtros { display: grid; gap: .7rem; margin-bottom: 1.6rem; }
    .segmentos { justify-self: start; display: inline-flex; padding: 3px; border-radius: 12px; background: var(--sup); border: 1px solid var(--borde); }
    .segmentos button { min-height: 40px; padding: .3rem 1rem; border: 0; border-radius: 9px; background: transparent; font: inherit; font-weight: 700;
      font-size: .92rem; color: var(--txt2); cursor: pointer; display: inline-flex; gap: .4rem; align-items: center; }
    .segmentos button span { font-size: .75rem; padding: 0 .4rem; border-radius: 99px; background: color-mix(in srgb, var(--c) 13%, transparent); color: var(--c); }
    .segmentos button.on { background: var(--c); color: #fff; }
    .segmentos button.on span { background: rgb(255 255 255 / .25); color: #fff; }
    .chips { display: flex; gap: .45rem; overflow-x: auto; padding-bottom: .2rem; scrollbar-width: thin; }
    .fchip { --t: var(--c); flex: none; display: inline-flex; align-items: center; gap: .4rem; min-height: 38px; padding: .3rem .8rem; border-radius: 99px;
      border: 1px solid var(--borde); background: var(--sup); color: var(--txt2); font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; }
    .fchip img { border-radius: 5px; }
    .fchip span { font-size: .72rem; color: var(--txt3); }
    .fchip svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .fchip:hover { border-color: var(--t); }
    .fchip.on { background: color-mix(in srgb, var(--t) 14%, var(--sup)); border-color: var(--t); color: color-mix(in srgb, var(--t) 80%, #000); }

    .dia { margin-bottom: 2rem; }
    .dia__t { position: sticky; top: 0; z-index: 2; display: flex; align-items: baseline; gap: .7rem; margin: 0 0 .9rem; padding: .5rem 0;
      background: var(--color-page-bg, #F5F0EA); font-family: var(--font-heading); font-size: 1.2rem; }
    .dia__t::after { content: ''; flex: 1; height: 1px; background: var(--borde); align-self: center; }
    .dia__t small { font-family: var(--font-body, inherit); font-size: .8rem; font-weight: 600; color: var(--txt3); }
    .tablero { list-style: none; margin: 0; padding: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); }
    @media (max-width: 599.98px) { .tablero { grid-template-columns: 1fr; } }

    .vacio--ilus { display: grid; justify-items: center; gap: .5rem; }
    .vacio--ilus svg { width: 44px; height: 44px; fill: none; stroke: var(--c); stroke-width: 1.5; }
    .vacio--ilus p { margin: 0; max-width: 52ch; }
    .enlace { background: none; border: 0; padding: 0; font: inherit; color: var(--c); font-weight: 700; text-decoration: underline; cursor: pointer; }
    @media (prefers-reduced-motion: reduce) { .cartel { transition: none; } .cartel:hover { transform: none; } }
  `],
})
export class ActividadesComponent {
  private srv = inject(ActividadesService);

  readonly proximas = signal<Actividad[]>([]);
  readonly pasadas = signal<Actividad[] | null>(null);
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly vista = signal<'proximas' | 'pasadas'>('proximas');
  readonly fDep = signal('');
  readonly fTipo = signal<TipoActividad | ''>('');
  readonly hayFiltros = computed(() => !!(this.fDep() || this.fTipo()));

  readonly info = TIPOS;
  readonly dia = diaLargo;
  readonly horas = franja;
  readonly falta = cuentaRegresiva;
  readonly hoja = hojaCalendario;
  readonly icono = icono3d;

  /** lo que se ve: próximas o pasadas, sin filtros */
  private readonly base = computed(() => (this.vista() === 'proximas' ? this.proximas() : this.pasadas() ?? []));

  readonly destacada = computed(() => this.proximas().find(a => a.estado === 'publicada') ?? null);

  readonly secretarias = computed(() => {
    const m = new Map<string, { id: string; nombre: string; n: number }>();
    for (const a of this.base()) {
      const s = m.get(a.dependencia) ?? { id: a.dependencia, nombre: a.dependencia_nombre, n: 0 };
      s.n++; m.set(a.dependencia, s);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'));
  });
  readonly tiposUsados = computed(() => LISTA_TIPOS.filter(t => this.base().some(a => a.tipo === t)));

  readonly grupos = computed(() => {
    const dep = this.fDep(), tipo = this.fTipo();
    const pasadas = this.vista() === 'pasadas';
    const destacada = !pasadas && !this.hayFiltros() ? this.destacada()?.id : null;
    const lista = this.base().filter(a => (!dep || a.dependencia === dep) && (!tipo || a.tipo === tipo) && a.id !== destacada);
    const g = new Map<string, Actividad[]>();
    for (const a of lista) {
      const k = pasadas ? mesDe(a.inicio) : grupoDeFecha(a.inicio);
      g.set(k, [...(g.get(k) ?? []), a]);
    }
    return [...g.entries()].map(([nombre, items]) => ({ nombre, items }));
  });

  constructor() { this.cargar(); }

  private async cargar(): Promise<void> {
    try { this.proximas.set(await this.srv.proximas()); }
    catch { this.error.set(true); }
    finally { this.cargando.set(false); }
  }

  async verPasadas(): Promise<void> {
    this.vista.set('pasadas');
    if (this.pasadas() === null) this.pasadas.set(await this.srv.pasadas().catch(() => []));
  }

  limpiar(): void { this.fDep.set(''); this.fTipo.set(''); }
  tipoDe(a: Actividad) { return TIPOS[a.tipo] ?? TIPOS.otra; }
  /** «Secretaría de Salud y Protección Social» → «Salud y Protección Social» */
  corto(n: string): string { return n.replace(/^(Secretaría|Subsecretaría|Oficina)( Asesora)? de /, ''); }
}

function mesDe(iso: string): string {
  const m = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(new Date(iso));
  return m.charAt(0).toUpperCase() + m.slice(1);
}
