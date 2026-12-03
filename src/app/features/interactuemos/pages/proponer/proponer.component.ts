import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { SessionService } from '../../../../core/services/session.service';
import { irAIngresar, haceCuanto } from '../../services/foros.service';
import { CAMPOS_PLAN, CampoPlan, NOMBRE_CAMPO, PlanCatalogoService, SIN_PLAN, SeleccionPlan } from '../../services/plan-catalogo.service';
import {
  ActividadesService, DatosPropuesta, EspacioPublico, FRANJAS, FranjaSugerida, LISTA_TIPOS, Propuesta, TIPOS, TipoActividad, Zona, planADatos,
} from '../../services/actividades.service';

const MIN_TITULO = 5, MAX_TITULO = 140, MIN_DESC = 20, MAX_DESC = 3000;
const ESTADO_TXT = { pendiente: 'En revisión', aprobada: 'Aprobada', rechazada: 'Con respuesta' } as const;

/**
 * «Propón una actividad»: cualquier persona con cuenta sugiere a una secretaría una capacitación, un
 * taller, una jornada… La propuesta llega a los administradores y a los funcionarios de esa secretaría,
 * que la aprueban (y la programan) o le responden. Abajo, las propuestas propias y en qué van.
 */
@Component({
  selector: 'app-proponer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" [style.--c]="info[tipo()].c">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span>
      <a routerLink="/interactuemos/actividades">Actividades</a><span aria-hidden="true">›</span><span>Proponer</span>
    </nav>

    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.6 1 2.5h6c0-.9.2-1.7 1-2.5A6 6 0 0 0 12 3z"/></svg>
      </span>
      <div>
        <h1>Propón una actividad</h1>
        <p>¿Hace falta una capacitación, un taller o una jornada en tu barrio o vereda? Cuéntale a la secretaría que corresponde.
          Su equipo la revisa: si la aprueba, la programa y te avisamos; si no, te responde por qué.</p>
      </div>
    </header>

    @if (!session.isLoggedIn()) {
      <section class="caja invita">
        <p>Para proponer necesitas una cuenta: así la secretaría puede responderte.</p>
        <button type="button" class="btn btn--pri" (click)="ingresar()">Ingresar para proponer</button>
      </section>
    } @else if (enviada()) {
      <section class="caja enviada" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>
        <div>
          <h2>¡Propuesta enviada a {{ enviada() }}!</h2>
          <p>Su equipo y los administradores ya recibieron un aviso. Te avisaremos cuando la revisen.</p>
          <button type="button" class="btn btn--sec" (click)="otra()">Proponer otra</button>
        </div>
      </section>
    } @else {
      <form class="caja" novalidate (submit)="enviar($event)">
        <div class="paso">
          <h2><b>1</b> ¿A qué secretaría se la propones?</h2>
          <label class="campo">
            <span>Secretaría o dependencia</span>
            <select [value]="dep()" (change)="dep.set(val($event))" [attr.aria-invalid]="intento() && !dep()">
              <option value="">Elige una</option>
              @for (d of dependencias(); track d.id) { <option [value]="d.id" [selected]="d.id === dep()">{{ d.nombre }}</option> }
            </select>
            @if (intento() && !dep()) { <span class="err">Elige a quién se la propones.</span> }
            <span class="nota">¿No sabes cuál? Elige la que creas más cercana: si no es, la pasan a la que corresponde.</span>
          </label>
        </div>

        <div class="paso">
          <h2><b>2</b> ¿Qué propones?</h2>
          <div class="tipos" role="radiogroup" aria-label="Tipo de actividad">
            @for (t of tipos; track t) {
              <button type="button" role="radio" class="tipo" [class.on]="tipo() === t" [attr.aria-checked]="tipo() === t"
                      [style.--t]="info[t].c" (click)="tipo.set(t)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="info[t].d" /></svg>{{ info[t].n }}
              </button>
            }
          </div>
          <label class="campo">
            <span>Nombre de la actividad</span>
            <input type="text" [attr.maxlength]="maxTitulo" [value]="titulo()" (input)="titulo.set(val($event))"
                   placeholder="Ej.: Capacitación en manejo de redes sociales para emprendedores" [attr.aria-invalid]="intento() && !tituloOk()" />
            <span class="campo__pie">
              @if (intento() && !tituloOk()) { <span class="err">Escribe al menos {{ minTitulo }} caracteres.</span> } @else { <span></span> }
              <span>{{ titulo().length }}/{{ maxTitulo }}</span>
            </span>
          </label>
          <label class="campo">
            <span>¿Por qué hace falta y a quién le serviría?</span>
            <textarea rows="5" [attr.maxlength]="maxDesc" [value]="descripcion()" (input)="descripcion.set(val($event))"
                      placeholder="Cuéntanos la necesidad, qué se aprendería o haría, y cuántas personas crees que irían" [attr.aria-invalid]="intento() && !descOk()"></textarea>
            <span class="campo__pie">
              @if (intento() && !descOk()) { <span class="err">Escribe al menos {{ minDesc }} caracteres.</span> } @else { <span></span> }
              <span>{{ descripcion().length }}/{{ maxDesc }}</span>
            </span>
          </label>
        </div>

        <div class="paso">
          <h2><b>3</b> Tus sugerencias <em>opcional: la secretaría decide lo definitivo</em></h2>
          <div class="rejilla">
            <label class="campo">
              <span>Fecha que te sirve</span>
              <input type="date" [value]="fecha()" [attr.min]="hoy" (input)="fecha.set(val($event))" />
            </label>
            <label class="campo">
              <span>Mejor momento</span>
              <select [value]="franja()" (change)="franja.set(val($event))">
                <option value="">Cualquiera</option>
                @for (f of franjas; track f.v) { <option [value]="f.v" [selected]="f.v === franja()">{{ f.n }}</option> }
              </select>
            </label>
            <label class="campo">
              <span>Lugar</span>
              <input type="text" list="pr-espacios" [value]="lugar()" (input)="lugar.set(val($event))" maxlength="200" placeholder="Un espacio público o una referencia" />
              <datalist id="pr-espacios">
                @for (e of espacios(); track e.nombre) { <option [value]="e.nombre">{{ e.tipo }}</option> }
              </datalist>
            </label>
            <label class="campo">
              <span>Barrio o vereda</span>
              <select [value]="zona()" (change)="zona.set(val($event))">
                <option value="">Sin indicar</option>
                <optgroup label="Barrios">
                  @for (z of barrios(); track z.codigo) { <option [value]="z.codigo" [selected]="z.codigo === zona()">{{ z.nombre }}</option> }
                </optgroup>
                <optgroup label="Veredas">
                  @for (z of veredas(); track z.codigo) { <option [value]="z.codigo" [selected]="z.codigo === zona()">{{ z.nombre }}</option> }
                </optgroup>
              </select>
            </label>
            <label class="campo">
              <span>Dirigida a</span>
              <input type="text" [value]="publico()" (input)="publico.set(val($event))" maxlength="160" placeholder="Ej.: mujeres emprendedoras, jóvenes, adultos mayores" />
            </label>
            <label class="campo">
              <span>¿Cuántas personas irían, más o menos?</span>
              <input type="number" min="1" max="100000" inputmode="numeric" [value]="aprox()" (input)="aprox.set(val($event))" placeholder="Ej.: 25" />
            </label>
          </div>
        </div>

        <fieldset class="paso plan-rel">
          <legend><b>4</b> ¿Con qué parte del plan de desarrollo se relaciona? <em>opcional</em></legend>
          @if (!catalogo.datos()) {
            <p class="nota">Cargando el plan…</p>
          } @else {
            <div class="rejilla">
              @for (c of campos; track c) {
                <label class="campo" [class.ancho]="c === 'producto' || c === 'programa'">
                  <span>{{ nombreCampo[c] }}</span>
                  <select [value]="plan()[c]" (change)="elegirPlan(c, val($event))">
                    <option value="">{{ plan()[c] ? 'Quitar' : 'Cualquiera' }}</option>
                    @for (o of opciones()[c]; track o.id) { <option [value]="o.id" [selected]="o.id === plan()[c]">{{ o.nombre }}</option> }
                  </select>
                </label>
              }
            </div>
          }
        </fieldset>

        @if (errEnvio(); as e) { <p class="aviso-err" role="alert">{{ e }}</p> }
        <p class="nota">La propuesta va con el nombre de tu perfil. Solo la ven tú, la secretaría y los administradores hasta que la aprueben.</p>
        <div class="acciones">
          <a class="btn btn--quieto" routerLink="/interactuemos/actividades">Volver a la cartelera</a>
          <button type="submit" class="btn btn--pri" [disabled]="enviando()">{{ enviando() ? 'Enviando…' : 'Enviar propuesta' }}</button>
        </div>
      </form>
    }

    @if (session.isLoggedIn() && mias().length) {
      <section class="mias" aria-labelledby="mias-t">
        <h2 class="seccion-t" id="mias-t">Mis propuestas</h2>
        <ul>
          @for (p of mias(); track p.id) {
            <li class="prop" [attr.data-estado]="p.estado" [style.--t]="info[p.tipo].c">
              <div class="prop__cab">
                <span class="prop__estado">{{ estadoTxt[p.estado] }}</span>
                <span class="nota">{{ p.dependencia_nombre }} · {{ hace(p.creado) }}</span>
              </div>
              <p class="prop__t">{{ p.titulo }}</p>
              @if (p.respuesta) { <p class="prop__resp"><b>Respuesta:</b> {{ p.respuesta }}</p> }
              @if (p.estado === 'aprobada' && p.actividad) {
                <a class="prop__ir" [routerLink]="['/interactuemos/actividades', p.actividad]">Ver la actividad programada →</a>
              }
            </li>
          }
        </ul>
      </section>
    }
  </div>
</main>
`,
  styles: [`
    .paso { border: 0; padding: 0; margin: 0 0 1.5rem; min-width: 0; }
    .paso h2, .paso legend { display: flex; align-items: center; flex-wrap: wrap; gap: .55rem; padding: 0; margin: 0 0 .9rem;
      font-family: var(--font-heading); font-weight: 700; font-size: 1.05rem; }
    .paso b { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 4px 50% 50% 50%; background: var(--c); color: #fff; font-size: .85rem; }
    .paso em { font-style: normal; font-weight: 500; font-size: .8rem; color: var(--txt3); }
    .campo select { font: inherit; color: inherit; width: 100%; min-height: 44px; padding: .55rem .7rem; border-radius: 10px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); text-overflow: ellipsis; }
    .campo select:focus { outline: 2px solid var(--c); outline-offset: 1px; }
    .rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1rem; }
    .ancho { grid-column: 1 / -1; }
    @media (max-width: 599.98px) { .rejilla { grid-template-columns: 1fr; } }
    .tipos { display: flex; flex-wrap: wrap; gap: .45rem; margin-bottom: 1rem; }
    .tipo { --t: #6B7F6E; display: inline-flex; align-items: center; gap: .4rem; min-height: 40px; padding: .4rem .8rem; border-radius: 99px;
      border: 1px solid var(--borde); background: transparent; color: var(--txt2); font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; }
    .tipo svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .tipo:hover { border-color: var(--t); color: var(--t); }
    .tipo.on { background: var(--t); border-color: var(--t); color: #fff; }

    .enviada { display: flex; gap: 1rem; align-items: flex-start; }
    .enviada > svg { flex: none; width: 40px; height: 40px; fill: none; stroke: var(--c); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .enviada h2 { font-family: var(--font-heading); margin: 0 0 .35rem; font-size: 1.2rem; }
    .enviada p { margin: 0 0 .9rem; color: var(--txt2); }

    .mias ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .7rem; }
    .prop { padding: .9rem 1.1rem; border-radius: 14px; background: var(--sup); border: 1px solid var(--borde); border-left: 4px solid var(--t); }
    .prop__cab { display: flex; flex-wrap: wrap; gap: .4rem .8rem; align-items: center; }
    .prop__cab .nota { margin: 0; }
    .prop__estado { font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; padding: .1rem .5rem; border-radius: 99px;
      background: color-mix(in srgb, #D99A14 15%, transparent); color: #8A5F00; }
    [data-estado="aprobada"] .prop__estado { background: color-mix(in srgb, #4FA22E 15%, transparent); color: #2F6B1A; }
    [data-estado="rechazada"] .prop__estado { background: color-mix(in srgb, #6B7F6E 15%, transparent); color: var(--txt2); }
    .prop__t { margin: .35rem 0 0; font-weight: 700; }
    .prop__resp { margin: .45rem 0 0; font-size: .9rem; color: var(--txt2); white-space: pre-line; }
    .prop__ir { display: inline-flex; min-height: 36px; align-items: center; margin-top: .3rem; color: var(--c); font-weight: 700; text-decoration: none; }
  `],
})
export class ProponerComponent {
  readonly session = inject(SessionService);
  private srv = inject(ActividadesService);
  private router = inject(Router);
  readonly catalogo = inject(PlanCatalogoService);

  readonly tipos = LISTA_TIPOS;
  readonly info = TIPOS;
  readonly franjas = (Object.keys(FRANJAS) as FranjaSugerida[]).map(v => ({ v, n: FRANJAS[v] }));
  readonly estadoTxt = ESTADO_TXT;
  readonly hace = haceCuanto;
  readonly hoy = new Date().toLocaleDateString('en-CA');
  readonly minTitulo = MIN_TITULO; readonly maxTitulo = MAX_TITULO;
  readonly minDesc = MIN_DESC; readonly maxDesc = MAX_DESC;

  readonly dependencias = signal<{ id: string; nombre: string }[]>([]);
  readonly espacios = signal<EspacioPublico[]>([]);
  readonly zonas = signal<Zona[]>([]);
  readonly barrios = computed(() => this.zonas().filter(z => z.clase === 'barrio'));
  readonly veredas = computed(() => this.zonas().filter(z => z.clase !== 'barrio'));
  readonly mias = signal<Propuesta[]>([]);

  readonly dep = signal('');
  readonly tipo = signal<TipoActividad>('capacitacion');
  readonly titulo = signal('');
  readonly descripcion = signal('');
  readonly fecha = signal('');
  readonly franja = signal('');
  readonly lugar = signal('');
  readonly zona = signal('');
  readonly publico = signal('');
  readonly aprox = signal('');

  readonly campos = CAMPOS_PLAN;
  readonly nombreCampo = NOMBRE_CAMPO;
  readonly plan = signal<SeleccionPlan>(SIN_PLAN);
  readonly opciones = computed(() => this.catalogo.opciones(this.plan()));

  readonly intento = signal(false);
  readonly enviando = signal(false);
  readonly errEnvio = signal<string | null>(null);
  /** nombre de la secretaría a la que se envió la última, para el mensaje de éxito */
  readonly enviada = signal<string | null>(null);

  readonly tituloOk = computed(() => this.titulo().trim().length >= MIN_TITULO);
  readonly descOk = computed(() => this.descripcion().trim().length >= MIN_DESC);

  constructor() {
    this.catalogo.cargar();
    // ?dep=<código> llega desde la pestaña Actividades de cada secretaría
    const pedida = inject(ActivatedRoute).snapshot.queryParamMap.get('dep');
    this.srv.dependencias().then(d => {
      this.dependencias.set(d);
      if (pedida && !this.dep() && d.some(x => x.id === pedida)) this.dep.set(pedida);
    });
    this.srv.espacios().then(e => this.espacios.set(e));
    this.srv.zonas().then(z => this.zonas.set(z));
    effect(() => {
      const u = this.session.user()?.id;
      if (u) this.srv.misPropuestas(u).then(p => this.mias.set(p)).catch(() => {});
      else this.mias.set([]);
    });
  }

  val(e: Event): string { return (e.target as HTMLInputElement).value; }
  ingresar(): void { irAIngresar(this.router); }
  elegirPlan(c: CampoPlan, id: string): void { this.plan.set(this.catalogo.ajustar({ ...this.plan(), [c]: id }, c)); }

  otra(): void {
    this.enviada.set(null); this.intento.set(false);
    this.titulo.set(''); this.descripcion.set(''); this.fecha.set(''); this.franja.set(''); this.lugar.set('');
    this.zona.set(''); this.publico.set(''); this.aprox.set(''); this.plan.set(SIN_PLAN);
  }

  async enviar(e: Event): Promise<void> {
    e.preventDefault();
    this.intento.set(true);
    if (!this.dep() || !this.tituloOk() || !this.descOk() || this.enviando()) return;
    const t = (s: string) => s.trim() || null;
    const datos: DatosPropuesta = {
      dane: this.srv.dane, dependencia: this.dep(), titulo: this.titulo().trim(), descripcion: this.descripcion().trim(),
      tipo: this.tipo(), fecha_sugerida: this.fecha() || null, franja_sugerida: (this.franja() || null) as FranjaSugerida | null,
      lugar_sugerido: t(this.lugar()), zona: this.zona() || null, publico: t(this.publico()),
      interesados_aprox: Number(this.aprox()) > 0 ? Math.round(Number(this.aprox())) : null,
      ...planADatos(this.plan()),
    };
    this.enviando.set(true); this.errEnvio.set(null);
    const r = await this.srv.proponer(datos);
    this.enviando.set(false);
    if (r.error) { this.errEnvio.set(r.error); return; }
    this.enviada.set(this.dependencias().find(d => d.id === this.dep())?.nombre ?? 'la secretaría');
    const u = this.session.user()?.id;
    if (u) this.mias.set(await this.srv.misPropuestas(u).catch(() => this.mias()));
  }
}
