import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { SessionService } from '../../../../core/services/session.service';
import { ActividadBoletaComponent } from '../../components/actividad-boleta.component';
import { irAIngresar } from '../../services/foros.service';
import { Actividad, ActividadesService, Zona, grupoDeFecha } from '../../services/actividades.service';
import {
  Encuentro, EncuentrosService, Espacio, LISTA_TIPOS_ESPACIO, TIPOS_ESPACIO, TipoEspacio, textoCupos,
} from '../../services/encuentros.service';

type Cuando = '' | 'hoy' | 'semana' | 'finde';

/**
 * «Interacción territorial» (antes «Espacios públicos»): la agenda de los encuentros que organiza la ciudadanía en las canchas, parques,
 * plazas y casas de cultura del municipio. Todo lo que aparece aquí pasó por revisión.
 */
@Component({
  selector: 'app-espacios',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, ActividadBoletaComponent],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" style="--c:#7B5EA7">
  <div class="ix__marco ix__marco--ancho">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span><span>Interacción territorial</span>
    </nav>

    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M12 22v-7M7 15h10l-5-12zM3 22h18"/></svg>
      </span>
      <div>
        <h1>Interacción territorial</h1>
        <p>Partidos, caminatas, clubes de lectura, ensayos, jornadas de limpieza… encuentros que organizan los vecinos en las canchas,
          parques y casas de cultura de Girardota. Son gratis y abiertos: marca «Voy» y aparta tu cupo.</p>
      </div>
    </header>

    <div class="organiza">
      <span class="organiza__txt"><b>¿Quieres reunir a la gente?</b> Organiza tu encuentro en un espacio público. Lo revisamos y, si cumple las normas, lo publicamos.</span>
      <span class="organiza__acc">
        <a class="btn btn--pri" routerLink="/interactuemos/espacios/nuevo">Organizar un encuentro</a>
        @if (session.isLoggedIn()) { <a class="btn btn--quieto" routerLink="/interactuemos/espacios/mios">Mis encuentros</a> }
      </span>
    </div>

    @if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar la agenda. Revisa tu conexión y recarga la página.</p>
    } @else if (cargando()) {
      <p class="cargando" aria-live="polite">Cargando la agenda…</p>
    } @else {
      <div class="filtros">
        @if (fEspacio()) {
          <p class="nota" role="status">Mostrando solo <b>{{ nombreEspacio() || 'este espacio' }}</b>.
            <button type="button" class="enlace" (click)="fEspacio.set('')">Ver todos los espacios</button></p>
        }
        <div class="chips" role="group" aria-label="Cuándo">
          @for (c of cuandos; track c.v) {
            <button type="button" class="fchip" [class.on]="fCuando() === c.v" (click)="fCuando.set(c.v)">{{ c.n }}</button>
          }
        </div>
        <div class="chips" role="group" aria-label="Tipo de espacio">
          @for (t of tiposEsp; track t) {
            <button type="button" class="fchip fchip--tipo" [style.--t]="infoEsp[t].c" [class.on]="fTipo() === t" (click)="fTipo.set(fTipo() === t ? '' : t)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="infoEsp[t].d" /></svg>{{ infoEsp[t].n }}
            </button>
          }
        </div>
        <div class="zona">
          <label>
            <span class="sr">Barrio o vereda</span>
            <select [value]="fZona()" (change)="fZona.set($any($event.target).value)">
              <option value="">Todo el municipio</option>
              <optgroup label="Barrios">
                @for (z of barrios(); track z.codigo) { <option [value]="z.codigo" [selected]="z.codigo === fZona()">{{ z.nombre }}</option> }
              </optgroup>
              <optgroup label="Veredas">
                @for (z of veredas(); track z.codigo) { <option [value]="z.codigo" [selected]="z.codigo === fZona()">{{ z.nombre }}</option> }
              </optgroup>
            </select>
          </label>
          @if (fZona()) {
            <button type="button" class="btn btn--quieto" (click)="seguirZona()" [disabled]="ocupado()" [attr.aria-pressed]="sigoZona()">
              {{ sigoZona() ? 'Sigues esta zona' : 'Seguir esta zona' }}
            </button>
          }
        </div>
        @if (msg()) { <p class="nota" role="status">{{ msg() }}</p> }
      </div>

      @if (!grupos().length) {
        <div class="vacio">
          @if (hayFiltros()) {
            <p>No hay encuentros con esos filtros. <button type="button" class="enlace" (click)="limpiar()">Ver todos</button></p>
          } @else {
            <p>Todavía no hay encuentros programados. <a routerLink="/interactuemos/espacios/nuevo">Organiza el primero</a>
              o sigue tus espacios favoritos para enterarte cuando haya uno.</p>
          }
        </div>
      } @else {
        @for (g of grupos(); track g.nombre) {
          <section class="dia" [attr.aria-label]="g.nombre">
            <h2 class="dia__t"><span>{{ g.nombre }}</span><small>{{ g.items.length }} {{ g.items.length === 1 ? 'encuentro' : 'encuentros' }}</small></h2>
            <ul class="tablero">
              @for (e of g.items; track e.id) {
                <li class="enc">
                  <app-actividad-boleta [actividad]="comoActividad(e)" [mostrarDependencia]="false" />
                  <span class="enc__pie">
                    <span class="sello">Organizado por vecinos</span>
                    @if (e.estado === 'publicada') {
                      <span class="cupos" [class.is-lleno]="(e.cupos ?? 0) <= e.inscritos">{{ cupos(e) }}</span>
                    }
                    @if (mias().get(e.id); as m) { <span class="mio">{{ m === 'voy' ? 'Vas' : 'En espera' }}</span> }
                  </span>
                </li>
              }
            </ul>
          </section>
        }
      }

      <section class="lugares" aria-labelledby="lug-t">
        <h2 class="seccion-t" id="lug-t">Los espacios</h2>
        <p class="nota">Sigue los que te quedan cerca: te avisamos cuando se publique un encuentro en ellos.</p>
        <ul class="lugares__lista">
          @for (s of espaciosFiltrados(); track s.id) {
            <li [style.--t]="infoEsp[s.tipo].c">
              <span class="lugares__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="infoEsp[s.tipo].d" /></svg></span>
              <span class="lugares__n">{{ s.nombre }}<small>{{ infoEsp[s.tipo].n }}@if (proximosEn(s.id); as n) { · {{ n }} {{ n === 1 ? 'encuentro' : 'encuentros' }} }</small></span>
              <button type="button" class="seg" [class.on]="sigo().has('espacio:' + s.id)" (click)="seguirEspacio(s)" [disabled]="ocupado()"
                      [attr.aria-pressed]="sigo().has('espacio:' + s.id)" [attr.aria-label]="(sigo().has('espacio:' + s.id) ? 'Dejar de seguir ' : 'Seguir ') + s.nombre">
                {{ sigo().has('espacio:' + s.id) ? 'Siguiendo' : 'Seguir' }}
              </button>
            </li>
          }
        </ul>
      </section>
    }
  </div>
</main>
`,
  styles: [`
    .ix__marco--ancho { max-width: 1120px; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .organiza { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; padding: 1rem 1.2rem; margin-bottom: 1.6rem; border-radius: 16px;
      background: var(--sup); border: 1.5px dashed color-mix(in srgb, var(--c) 55%, transparent); }
    .organiza__txt { flex: 1 1 320px; color: var(--txt2); line-height: 1.45; }
    .organiza__txt b { color: var(--txt); }
    .organiza__acc { display: flex; flex-wrap: wrap; gap: .5rem; }

    .filtros { display: grid; gap: .7rem; margin-bottom: 1.6rem; }
    .chips { display: flex; gap: .45rem; overflow-x: auto; padding-bottom: .2rem; scrollbar-width: thin; }
    .fchip { --t: var(--c); flex: none; display: inline-flex; align-items: center; gap: .4rem; min-height: 38px; padding: .3rem .8rem; border-radius: 99px;
      border: 1px solid var(--borde); background: var(--sup); color: var(--txt2); font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; }
    .fchip svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .fchip:hover { border-color: var(--t); }
    .fchip.on { background: color-mix(in srgb, var(--t) 14%, var(--sup)); border-color: var(--t); color: color-mix(in srgb, var(--t) 80%, #000); }
    .zona { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    .zona select { font: inherit; color: inherit; min-height: 44px; padding: .45rem .7rem; border-radius: 10px; border: 1px solid var(--borde); background: var(--sup); }

    .dia { margin-bottom: 2rem; }
    .dia__t { display: flex; align-items: baseline; gap: .7rem; margin: 0 0 .9rem; font-family: var(--font-heading); font-size: 1.2rem; }
    .dia__t::after { content: ''; flex: 1; height: 1px; background: var(--borde); align-self: center; }
    .dia__t small { font-family: var(--font-body, inherit); font-size: .8rem; font-weight: 600; color: var(--txt3); }
    .tablero { list-style: none; margin: 0; padding: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); }
    @media (max-width: 599.98px) { .tablero { grid-template-columns: 1fr; } }
    .enc { display: grid; gap: .4rem; }
    .enc__pie { display: flex; flex-wrap: wrap; gap: .4rem .7rem; align-items: center; padding: 0 .4rem; font-size: .82rem; }
    .sello { font-weight: 800; color: #A03A60; }
    .cupos { font-weight: 700; color: #2F6B1A; }
    .cupos.is-lleno { color: #A04000; }
    .mio { padding: .05rem .5rem; border-radius: 99px; background: var(--c); color: #fff; font-weight: 700; }

    .lugares { margin-top: 2.5rem; }
    .lugares__lista { list-style: none; margin: .8rem 0 0; padding: 0; display: grid; gap: .5rem; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
    .lugares__lista li { display: flex; align-items: center; gap: .7rem; padding: .55rem .7rem; border-radius: 12px; background: var(--sup); border: 1px solid var(--borde); }
    .lugares__ico { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 4px 50% 50% 50%;
      background: color-mix(in srgb, var(--t) 13%, transparent); color: var(--t); }
    .lugares__ico svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .lugares__n { flex: 1; min-width: 0; display: grid; font-weight: 600; font-size: .92rem; line-height: 1.3; }
    .lugares__n small { font-weight: 500; color: var(--txt3); font-size: .78rem; }
    .seg { flex: none; min-height: 36px; padding: .2rem .75rem; border-radius: 99px; border: 1px solid var(--c); background: transparent; color: var(--c);
      font: inherit; font-size: .82rem; font-weight: 700; cursor: pointer; }
    .seg.on { background: var(--c); color: #fff; }
    .enlace { background: none; border: 0; padding: 0; font: inherit; color: var(--c); font-weight: 700; text-decoration: underline; cursor: pointer; }
    .vacio a { color: var(--c); font-weight: 700; }
  `],
})
export class EspaciosComponent {
  readonly session = inject(SessionService);
  private srv = inject(EncuentrosService);
  private act = inject(ActividadesService);
  private router = inject(Router);
  private ruta = inject(ActivatedRoute);

  readonly encuentros = signal<Encuentro[]>([]);
  readonly espacios = signal<Espacio[]>([]);
  readonly zonas = signal<Zona[]>([]);
  readonly sigo = signal<Set<string>>(new Set());
  readonly mias = signal<Map<string, 'voy' | 'espera'>>(new Map());
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly ocupado = signal(false);
  readonly msg = signal('');

  readonly fCuando = signal<Cuando>('');
  readonly fTipo = signal<TipoEspacio | ''>('');
  readonly fZona = signal('');
  /** un solo espacio: llega con ?espacio=<id> desde la señal roja del mapa 3D */
  readonly fEspacio = signal(this.ruta.snapshot.queryParamMap.get('espacio') ?? '');
  readonly nombreEspacio = computed(() => this.espacios().find(s => s.id === this.fEspacio())?.nombre ?? '');
  readonly hayFiltros = computed(() => !!(this.fCuando() || this.fTipo() || this.fZona() || this.fEspacio()));

  readonly cuandos: { v: Cuando; n: string }[] = [
    { v: '', n: 'Todo' }, { v: 'hoy', n: 'Hoy' }, { v: 'semana', n: 'Esta semana' }, { v: 'finde', n: 'Este fin de semana' },
  ];
  readonly tiposEsp = LISTA_TIPOS_ESPACIO.filter(t => t !== 'natural');
  readonly infoEsp = TIPOS_ESPACIO;
  readonly cupos = textoCupos;

  readonly barrios = computed(() => this.zonas().filter(z => z.clase === 'barrio'));
  readonly veredas = computed(() => this.zonas().filter(z => z.clase !== 'barrio'));
  readonly sigoZona = computed(() => this.sigo().has('zona:' + this.fZona()));
  private readonly tipoDeEspacio = computed(() => new Map(this.espacios().map(e => [e.id, e.tipo])));

  readonly filtrados = computed(() => {
    const c = this.fCuando(), t = this.fTipo(), z = this.fZona(), sp = this.fEspacio(), tipos = this.tipoDeEspacio();
    return this.encuentros().filter(e =>
      (!sp || e.espacio === sp) && (!t || tipos.get(e.espacio ?? '') === t) && (!z || e.zona === z) && enRango(e.inicio, c));
  });

  readonly grupos = computed(() => {
    const g = new Map<string, Encuentro[]>();
    for (const e of this.filtrados()) { const k = grupoDeFecha(e.inicio); g.set(k, [...(g.get(k) ?? []), e]); }
    return [...g.entries()].map(([nombre, items]) => ({ nombre, items }));
  });

  readonly espaciosFiltrados = computed(() => {
    const t = this.fTipo(), z = this.fZona();
    return this.espacios().filter(s => s.activo && (!t || s.tipo === t) && (!z || s.zona === z));
  });

  private readonly porEspacio = computed(() => {
    const m = new Map<string, number>();
    for (const e of this.encuentros()) if (e.espacio && e.estado === 'publicada') m.set(e.espacio, (m.get(e.espacio) ?? 0) + 1);
    return m;
  });

  constructor() {
    this.cargar();
    this.act.zonas().then(z => this.zonas.set(z));
    effect(() => {
      const u = this.session.user()?.id;
      if (u) {
        this.srv.misSeguimientos().then(s => this.sigo.set(s));
        this.srv.misInscripciones(u).then(m => this.mias.set(m));
      } else { this.sigo.set(new Set()); this.mias.set(new Map()); }
    });
  }

  private async cargar(): Promise<void> {
    try {
      const [e, s] = await Promise.all([this.srv.agenda(), this.srv.espacios()]);
      this.encuentros.set(e); this.espacios.set(s);
    } catch { this.error.set(true); }
    finally { this.cargando.set(false); }
  }

  proximosEn(id: string): number { return this.porEspacio().get(id) ?? 0; }
  comoActividad(e: Encuentro): Actividad { return e as unknown as Actividad; }
  limpiar(): void { this.fCuando.set(''); this.fTipo.set(''); this.fZona.set(''); this.fEspacio.set(''); }

  async seguirEspacio(s: Espacio): Promise<void> { await this.alternar('espacio', s.id, s.nombre); }
  async seguirZona(): Promise<void> {
    const z = this.zonas().find(x => x.codigo === this.fZona());
    if (z) await this.alternar('zona', z.codigo, z.nombre);
  }

  private async alternar(tipo: 'espacio' | 'zona', objeto: string, nombre: string): Promise<void> {
    if (!this.session.isLoggedIn()) { irAIngresar(this.router); return; }
    this.ocupado.set(true);
    const r = await this.srv.seguir(tipo, objeto);
    this.ocupado.set(false);
    if (r.error) { this.msg.set(r.error); return; }
    const s = new Set(this.sigo()), k = `${tipo}:${objeto}`;
    if (r.siguiendo) s.add(k); else s.delete(k);
    this.sigo.set(s);
    this.msg.set(r.siguiendo ? `Sigues ${nombre}: te avisaremos de los encuentros nuevos.` : `Ya no sigues ${nombre}.`);
  }
}

/** ¿la fecha cae en hoy / esta semana (hasta el domingo) / este fin de semana? */
function enRango(iso: string, c: Cuando): boolean {
  if (!c) return true;
  const d = new Date(iso), hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const dias = Math.floor((new Date(d).setHours(0, 0, 0, 0) - hoy.getTime()) / 86400e3);
  const hastaDomingo = (7 - hoy.getDay()) % 7;
  if (c === 'hoy') return dias === 0;
  if (c === 'semana') return dias >= 0 && dias <= hastaDomingo;
  const dow = d.getDay();
  return (dow === 6 || dow === 0) && dias >= 0 && dias <= hastaDomingo;
}
