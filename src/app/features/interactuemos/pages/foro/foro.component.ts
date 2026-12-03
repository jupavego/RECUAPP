import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { map } from 'rxjs/operators';
import { SessionService } from '../../../../core/services/session.service';
import { Foro, ForosService, Hilo, haceCuanto, irAIngresar } from '../../services/foros.service';
import { CAMPOS_PLAN, CampoPlan, NOMBRE_CAMPO, PlanCatalogoService, SIN_PLAN, SeleccionPlan } from '../../services/plan-catalogo.service';

const MIN_TITULO = 5, MAX_TITULO = 140, MIN_CUERPO = 10, MAX_CUERPO = 5000;

/** Un foro de Interactuemos: sus conversaciones y el formulario para abrir una nueva. */
@Component({
  selector: 'app-foro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" [style.--c]="foro()?.color">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span><a routerLink="/interactuemos/foros">Foros</a><span aria-hidden="true">›</span><span>{{ foro()?.nombre ?? '…' }}</span>
    </nav>

    @if (noExiste()) {
      <p class="vacio">Este foro no existe o ya no está abierto. <a routerLink="/interactuemos/foros">Ver todos los foros</a></p>
    } @else if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar el foro. Revisa tu conexión y recarga la página.</p>
    } @else if (foro(); as f) {
      <header class="cab">
        <span class="hoja" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>
        </span>
        <div>
          <h1>{{ f.nombre }}</h1>
          <p>{{ f.descripcion }}</p>
        </div>
      </header>

      <!-- abrir una conversación -->
      <section class="caja" aria-labelledby="nueva-t">
        @if (!session.isLoggedIn()) {
          <div class="invita">
            <p id="nueva-t">¿Tienes algo que contar o proponer? Ingresa para abrir una conversación o responder.</p>
            <button type="button" class="btn btn--pri" (click)="ingresar()">Ingresar para participar</button>
          </div>
        } @else if (!abierto()) {
          <div class="invita">
            <p id="nueva-t">¿Tienes un tema que no está en la lista? Ábrelo y deja que otros opinen.</p>
            <button type="button" class="btn btn--pri" (click)="abierto.set(true)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Abrir una conversación
            </button>
          </div>
        } @else {
          <form novalidate (submit)="publicar($event)">
            <h2 class="seccion-t" id="nueva-t">Nueva conversación en {{ f.nombre }}</h2>
            <label class="campo">
              <span>Título</span>
              <input type="text" [attr.maxlength]="maxTitulo" [value]="titulo()" (input)="titulo.set(val($event))"
                     placeholder="Una pregunta o idea en pocas palabras" [attr.aria-invalid]="intento() && !tituloOk()" />
              <span class="campo__pie">
                @if (intento() && !tituloOk()) { <span class="err">Escribe al menos {{ minTitulo }} caracteres.</span> } @else { <span></span> }
                <span>{{ titulo().length }}/{{ maxTitulo }}</span>
              </span>
            </label>
            <label class="campo">
              <span>Cuéntanos más</span>
              <textarea rows="5" [attr.maxlength]="maxCuerpo" [value]="cuerpo()" (input)="cuerpo.set(val($event))"
                        placeholder="Explica tu idea, qué viste o qué propones" [attr.aria-invalid]="intento() && !cuerpoOk()"></textarea>
              <span class="campo__pie">
                @if (intento() && !cuerpoOk()) { <span class="err">Escribe al menos {{ minCuerpo }} caracteres.</span> } @else { <span></span> }
                <span>{{ cuerpo().length }}/{{ maxCuerpo }}</span>
              </span>
            </label>

            <!-- relación opcional con el plan de desarrollo -->
            <fieldset class="plan-rel">
              <legend>¿Se relaciona con el plan de desarrollo? <em>Opcional</em></legend>
              <p class="nota">Elige solo lo que sepas. Cada lista se ajusta a lo que ya escogiste; si eliges un programa o un producto, se completa lo demás.</p>
              @if (!catalogo.datos()) {
                <p class="nota">Cargando el plan…</p>
              } @else {
                <div class="plan-rel__rejilla">
                  @for (c of campos; track c) {
                    <label class="campo" [class.plan-rel__ancho]="c === 'producto' || c === 'programa'">
                      <span>{{ nombreCampo[c] }}</span>
                      <select [value]="plan()[c]" (change)="elegir(c, val($event))">
                        <option value="">{{ plan()[c] ? 'Quitar' : 'Cualquiera' }}</option>
                        @for (o of opciones()[c]; track o.id) {
                          <option [value]="o.id" [selected]="o.id === plan()[c]">{{ o.nombre }}</option>
                        }
                      </select>
                    </label>
                  }
                </div>
                @if (hayPlan()) {
                  <button type="button" class="plan-rel__limpiar" (click)="plan.set(sinPlan)">Quitar la relación con el plan</button>
                }
              }
            </fieldset>

            @if (errEnvio(); as e) { <p class="aviso-err" role="alert">{{ e }}</p> }
            <p class="nota">Publicas con el nombre de tu perfil. Sé respetuoso y no compartas datos personales de nadie.</p>
            <div class="acciones">
              <button type="button" class="btn btn--quieto" (click)="cancelar()">Cancelar</button>
              <button type="submit" class="btn btn--pri" [disabled]="enviando()">{{ enviando() ? 'Publicando…' : 'Publicar' }}</button>
            </div>
          </form>
        }
      </section>

      <section aria-labelledby="lista-t">
        <h2 class="seccion-t" id="lista-t">Conversaciones <small class="nota">{{ hilos().length }}</small></h2>
        @if (cargando()) {
          <p class="cargando" aria-live="polite">Cargando conversaciones…</p>
        } @else if (!hilos().length) {
          <p class="vacio">Aún no hay conversaciones. ¡Abre la primera!</p>
        } @else {
          <ul class="hilos">
            @for (h of hilos(); track h.id) {
              <li>
                <a class="hilo-fila" [routerLink]="['/interactuemos', f.id, h.id]" [class.is-oculto]="h.estado === 'oculto'">
                  <span class="avatar" [class.avatar--equipo]="h.es_equipo" aria-hidden="true">{{ h.es_equipo ? 'R' : inicial(h.autor_nombre) }}</span>
                  <div class="hilo-fila__cuerpo">
                    <p class="hilo-fila__t">{{ h.titulo }}</p>
                    <div class="hilo-fila__meta">
                      @if (h.fijado) { <span class="chip">Tema del foro</span> }
                      @if (h.estado === 'oculto') { <span class="chip chip--oculto">Oculta</span> }
                      @if (catalogo.etiquetas(h).at(-1); as e) { <span class="chip chip--plan" [title]="e.titulo + ': ' + e.nombre">{{ e.titulo }} · {{ corto(e.nombre) }}</span> }
                      <span>{{ h.autor_nombre }}</span>
                      <span class="hilo-fila__cifra">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/></svg>
                        {{ h.respuestas }}<span class="sr-only"> respuestas</span>
                      </span>
                      <span class="hilo-fila__cifra">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>
                        {{ h.apoyos }}<span class="sr-only"> apoyos</span>
                      </span>
                      <span>{{ hace(h.ultima_actividad) }}</span>
                    </div>
                  </div>
                </a>
              </li>
            }
          </ul>
        }
      </section>
    } @else {
      <p class="cargando" aria-live="polite">Cargando el foro…</p>
    }
  </div>
</main>
`,
  styles: [`
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .plan-rel { border: 1px solid var(--borde); border-radius: 12px; padding: .9rem 1rem .4rem; margin: 0 0 1rem; }
    .plan-rel legend { font-weight: 700; font-size: .9rem; padding: 0 .35rem; }
    .plan-rel legend em { font-style: normal; font-weight: 600; color: var(--txt3); margin-left: .35rem; }
    .plan-rel > .nota { margin: 0 0 .8rem; }
    .plan-rel__rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1rem; }
    .plan-rel__ancho { grid-column: 1 / -1; }
    .plan-rel select { font: inherit; color: inherit; width: 100%; min-height: 44px; padding: .55rem .7rem; border-radius: 10px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); text-overflow: ellipsis; }
    .plan-rel select:focus { outline: 2px solid var(--c); outline-offset: 1px; }
    .plan-rel__limpiar { background: none; border: 0; padding: 0; min-height: 36px; margin-bottom: .5rem; color: var(--txt2);
      font: inherit; font-size: .85rem; text-decoration: underline; cursor: pointer; }
    @media (max-width: 599.98px) { .plan-rel__rejilla { grid-template-columns: 1fr; } }
  `],
})
export class ForoComponent {
  /** id del foro, desde la ruta /interactuemos/:foro */
  private ruta = inject(ActivatedRoute);
  readonly foroId = toSignal(this.ruta.paramMap.pipe(map(p => p.get('foro') ?? '')), { initialValue: '' });

  readonly session = inject(SessionService);
  private srv = inject(ForosService);
  private router = inject(Router);

  readonly foro = signal<Foro | null>(null);
  readonly hilos = signal<Hilo[]>([]);
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly noExiste = signal(false);

  readonly abierto = signal(false);
  readonly titulo = signal('');
  readonly cuerpo = signal('');
  readonly intento = signal(false);
  readonly enviando = signal(false);
  readonly errEnvio = signal<string | null>(null);

  readonly minTitulo = MIN_TITULO; readonly maxTitulo = MAX_TITULO;
  readonly minCuerpo = MIN_CUERPO; readonly maxCuerpo = MAX_CUERPO;
  readonly tituloOk = computed(() => this.titulo().trim().length >= MIN_TITULO);
  readonly cuerpoOk = computed(() => this.cuerpo().trim().length >= MIN_CUERPO);

  readonly hace = haceCuanto;

  // relación opcional con el plan de desarrollo
  readonly catalogo = inject(PlanCatalogoService);
  readonly campos = CAMPOS_PLAN;
  readonly nombreCampo = NOMBRE_CAMPO;
  readonly sinPlan = SIN_PLAN;
  readonly plan = signal<SeleccionPlan>(SIN_PLAN);
  readonly opciones = computed(() => this.catalogo.opciones(this.plan()));
  readonly hayPlan = computed(() => CAMPOS_PLAN.some(c => this.plan()[c]));

  constructor() {
    this.catalogo.cargar();
    effect(() => { const id = this.foroId(); if (id) this.cargar(id); });
  }

  private async cargar(id: string): Promise<void> {
    this.cargando.set(true); this.error.set(false); this.noExiste.set(false);
    try {
      const [f, hs] = await Promise.all([this.srv.foro(id), this.srv.hilos(id)]);
      if (!f) { this.noExiste.set(true); return; }
      this.foro.set(f);
      this.hilos.set(hs);
    } catch {
      this.error.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  val(e: Event): string { return (e.target as HTMLInputElement).value; }
  inicial(n: string): string { return (n.trim()[0] ?? '·').toUpperCase(); }
  ingresar(): void { irAIngresar(this.router); }

  elegir(campo: CampoPlan, id: string): void {
    this.plan.set(this.catalogo.ajustar({ ...this.plan(), [campo]: id }, campo));
  }

  /** nombres largos del plan, recortados para la etiqueta de la lista */
  corto(n: string): string { return n.length > 48 ? n.slice(0, 46).trimEnd() + '…' : n; }

  cancelar(): void {
    this.abierto.set(false); this.intento.set(false); this.errEnvio.set(null); this.plan.set(SIN_PLAN);
  }

  async publicar(e: Event): Promise<void> {
    e.preventDefault();
    this.intento.set(true);
    if (!this.tituloOk() || !this.cuerpoOk() || this.enviando()) return;
    this.enviando.set(true); this.errEnvio.set(null);
    const r = await this.srv.crearHilo(this.foroId(), this.titulo().trim(), this.cuerpo().trim(), this.catalogo.dane, this.plan());
    this.enviando.set(false);
    if (r.error || !r.id) { this.errEnvio.set(r.error ?? 'No pudimos publicar.'); return; }
    this.titulo.set(''); this.cuerpo.set(''); this.intento.set(false); this.abierto.set(false); this.plan.set(SIN_PLAN);
    this.router.navigate(['/interactuemos', this.foroId(), r.id]);
  }
}
