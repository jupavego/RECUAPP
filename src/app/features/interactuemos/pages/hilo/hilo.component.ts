import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { map } from 'rxjs/operators';
import { SessionService } from '../../../../core/services/session.service';
import { Foro, ForosService, Hilo, Respuesta, haceCuanto, iniciales, irAIngresar } from '../../services/foros.service';
import { PlanCatalogoService } from '../../services/plan-catalogo.service';

const MIN_RESP = 2, MAX_RESP = 3000;

/** Una conversación de Interactuemos: la publicación que la abre, sus respuestas y el apoyo. */
@Component({
  selector: 'app-hilo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" [style.--c]="foro()?.color">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span>
      <a routerLink="/interactuemos/foros">Foros</a><span aria-hidden="true">›</span>
      <a [routerLink]="['/interactuemos', foroId()]">{{ foro()?.nombre ?? '…' }}</a>
    </nav>

    @if (noExiste()) {
      <p class="vacio">Esta conversación no existe o ya no está disponible. <a [routerLink]="['/interactuemos', foroId()]">Volver al foro</a></p>
    } @else if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar la conversación. Revisa tu conexión y recarga la página.</p>
    } @else if (hilo(); as h) {
      <!-- la publicación que abre la conversación -->
      <article class="caja post" [class.is-oculto]="h.estado === 'oculto'" aria-labelledby="hilo-t">
        <header class="post__cab">
          <span class="avatar" [class.avatar--equipo]="h.es_equipo" aria-hidden="true">{{ h.es_equipo ? 'R' : ini(h.autor_nombre) }}</span>
          <div>
            <p class="post__autor">{{ h.autor_nombre }}
              @if (h.es_equipo) { <span class="chip chip--equipo">Equipo</span> }
              @if (h.estado === 'oculto') { <span class="chip chip--oculto">Oculta</span> }
            </p>
            <p class="nota">{{ hace(h.creado) }}</p>
          </div>
        </header>
        <h1 class="post__t" id="hilo-t">{{ h.titulo }}</h1>
        @if (catalogo.etiquetas(h); as etq) {
          @if (etq.length) {
            <dl class="post__plan" aria-label="Relación con el plan de desarrollo">
              @for (e of etq; track e.campo) {
                <div><dt>{{ e.titulo }}</dt><dd>{{ e.nombre }}</dd></div>
              }
            </dl>
          }
        }
        <p class="texto">{{ h.cuerpo }}</p>
        <footer class="post__pie">
          <button type="button" class="btn" [class.btn--on]="apoyado()" [class.btn--quieto]="!apoyado()"
                  [attr.aria-pressed]="apoyado()" [disabled]="apoyando()" (click)="apoyar()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>
            {{ apoyado() ? 'Te importa' : 'A mí también me importa' }} · {{ h.apoyos }}
          </button>
          @if (session.isAdmin()) {
            <button type="button" class="btn btn--quieto" (click)="moderar('hilo', h.id, h.estado)">
              {{ h.estado === 'oculto' ? 'Volver a mostrar' : 'Ocultar conversación' }}
            </button>
          }
        </footer>
      </article>

      <section aria-labelledby="resp-t">
        <h2 class="seccion-t" id="resp-t">{{ respuestas().length }} {{ respuestas().length === 1 ? 'respuesta' : 'respuestas' }}</h2>

        @if (respuestas().length) {
          <ol class="respuestas">
            @for (r of respuestas(); track r.id) {
              <li class="resp" [class.is-oculto]="r.estado === 'oculto'">
                <span class="avatar" [class.avatar--equipo]="r.es_equipo" aria-hidden="true">{{ r.es_equipo ? 'R' : ini(r.autor_nombre) }}</span>
                <div class="resp__cuerpo">
                  <p class="post__autor">{{ r.autor_nombre }}
                    @if (r.es_equipo) { <span class="chip chip--equipo">Equipo</span> }
                    @if (r.estado === 'oculto') { <span class="chip chip--oculto">Oculta</span> }
                    <span class="nota">· {{ hace(r.creado) }}</span>
                  </p>
                  <p class="texto">{{ r.cuerpo }}</p>
                  @if (session.isAdmin()) {
                    <button type="button" class="resp__mod" (click)="moderar('respuesta', r.id, r.estado)">
                      {{ r.estado === 'oculto' ? 'Volver a mostrar' : 'Ocultar' }}
                    </button>
                  }
                </div>
              </li>
            }
          </ol>
        } @else {
          <p class="vacio">Nadie ha respondido todavía. Tu opinión puede ser la primera.</p>
        }
      </section>

      <!-- responder -->
      <section class="caja responder" aria-label="Responder">
        @if (!session.isLoggedIn()) {
          <div class="invita">
            <p>Ingresa para responder y apoyar conversaciones.</p>
            <button type="button" class="btn btn--pri" (click)="ingresar()">Ingresar para participar</button>
          </div>
        } @else {
          <form novalidate (submit)="responder($event)">
            <label class="campo">
              <span>Tu respuesta</span>
              <textarea rows="4" [attr.maxlength]="maxResp" [value]="texto()" (input)="texto.set(val($event))"
                        placeholder="Comparte tu opinión, una idea o tu experiencia" [attr.aria-invalid]="intento() && !textoOk()"></textarea>
              <span class="campo__pie">
                @if (intento() && !textoOk()) { <span class="err">Escribe algo antes de enviar.</span> } @else { <span></span> }
                <span>{{ texto().length }}/{{ maxResp }}</span>
              </span>
            </label>
            @if (errEnvio(); as e) { <p class="aviso-err" role="alert">{{ e }}</p> }
            <div class="acciones">
              <button type="submit" class="btn btn--pri" [disabled]="enviando()">{{ enviando() ? 'Enviando…' : 'Responder' }}</button>
            </div>
          </form>
        }
      </section>
    } @else {
      <p class="cargando" aria-live="polite">Cargando la conversación…</p>
    }
  </div>
</main>
`,
  styles: [`
    .post { border-top: 4px solid var(--c); }
    .post.is-oculto, .resp.is-oculto { opacity: .6; border-style: dashed; }
    .post__cab { display: flex; gap: .75rem; align-items: center; margin-bottom: .85rem; }
    .post__autor { margin: 0; font-weight: 700; display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; }
    .post__t { font-family: var(--font-heading); font-size: clamp(1.35rem, 2.6vw, 1.75rem); line-height: 1.25; margin: 0 0 .75rem; }
    .post__plan { display: flex; flex-wrap: wrap; gap: .4rem; margin: 0 0 1rem; }
    .post__plan div { display: inline-flex; gap: .35rem; align-items: baseline; max-width: 100%; padding: .25rem .65rem; border-radius: 99px;
      background: color-mix(in srgb, #4FA22E 12%, transparent); font-size: .8rem; }
    .post__plan dt { font-weight: 700; color: #3B7D22; white-space: nowrap; }
    .post__plan dd { margin: 0; color: var(--txt2); overflow-wrap: anywhere; }
    .post__pie { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: 1.1rem; }
    .respuestas { list-style: none; margin: 0 0 1.5rem; padding: 0; display: grid; gap: .65rem; }
    .resp { display: flex; gap: .8rem; padding: 1rem 1.1rem; border-radius: 14px; background: var(--sup); border: 1px solid var(--borde); }
    .resp__cuerpo { flex: 1; min-width: 0; display: grid; gap: .35rem; }
    .resp__mod { justify-self: start; background: none; border: 0; padding: .25rem 0; min-height: 32px; color: var(--txt3); font: inherit; font-size: .82rem; text-decoration: underline; cursor: pointer; }
    .responder { margin-top: .5rem; }
  `],
})
export class HiloComponent {
  readonly session = inject(SessionService);
  private srv = inject(ForosService);
  private router = inject(Router);
  private ruta = inject(ActivatedRoute);

  private params = toSignal(this.ruta.paramMap.pipe(map(p => ({ foro: p.get('foro') ?? '', hilo: p.get('hilo') ?? '' }))),
    { initialValue: { foro: '', hilo: '' } });
  readonly foroId = computed(() => this.params().foro);
  readonly hiloId = computed(() => this.params().hilo);

  readonly foro = signal<Foro | null>(null);
  readonly hilo = signal<Hilo | null>(null);
  readonly respuestas = signal<Respuesta[]>([]);
  readonly error = signal(false);
  readonly noExiste = signal(false);

  readonly apoyado = signal(false);
  readonly apoyando = signal(false);

  readonly texto = signal('');
  readonly intento = signal(false);
  readonly enviando = signal(false);
  readonly errEnvio = signal<string | null>(null);
  readonly maxResp = MAX_RESP;
  readonly textoOk = computed(() => this.texto().trim().length >= MIN_RESP);

  readonly hace = haceCuanto;
  readonly ini = iniciales;
  readonly catalogo = inject(PlanCatalogoService);

  constructor() {
    this.catalogo.cargar();
    effect(() => { const { foro, hilo } = this.params(); if (foro && hilo) this.cargar(foro, hilo); });
    // con sesión, saber si ya apoyó esta conversación
    effect(() => {
      const u = this.session.user(), h = this.hiloId();
      if (u && h) this.srv.yaApoye(h, u.id).then(v => this.apoyado.set(v));
      else this.apoyado.set(false);
    });
  }

  private async cargar(foroId: string, hiloId: string): Promise<void> {
    this.error.set(false); this.noExiste.set(false);
    try {
      const [f, h, rs] = await Promise.all([this.srv.foro(foroId), this.srv.hilo(hiloId), this.srv.respuestas(hiloId)]);
      if (!f || !h || h.foro !== foroId) { this.noExiste.set(true); return; }
      this.foro.set(f); this.hilo.set(h); this.respuestas.set(rs);
    } catch {
      this.error.set(true);
    }
  }

  val(e: Event): string { return (e.target as HTMLTextAreaElement).value; }
  ingresar(): void { irAIngresar(this.router); }

  async apoyar(): Promise<void> {
    if (!this.session.isLoggedIn()) { this.ingresar(); return; }
    const h = this.hilo(); if (!h || this.apoyando()) return;
    this.apoyando.set(true);
    const r = await this.srv.apoyar(h.id);
    this.apoyando.set(false);
    if (r) { this.apoyado.set(r.apoyado); this.hilo.set({ ...h, apoyos: r.apoyos }); }
  }

  async responder(e: Event): Promise<void> {
    e.preventDefault();
    this.intento.set(true);
    const h = this.hilo();
    if (!h || !this.textoOk() || this.enviando()) return;
    this.enviando.set(true); this.errEnvio.set(null);
    const err = await this.srv.responder(h.id, this.texto().trim());
    this.enviando.set(false);
    if (err) { this.errEnvio.set(err); return; }
    this.texto.set(''); this.intento.set(false);
    this.respuestas.set(await this.srv.respuestas(h.id));
    this.hilo.set({ ...h, respuestas: h.respuestas + 1 });
  }

  async moderar(tipo: 'hilo' | 'respuesta', id: string, estado: 'visible' | 'oculto'): Promise<void> {
    const nuevo = estado === 'oculto' ? 'visible' : 'oculto';
    if (!(await this.srv.moderar(tipo, id, nuevo))) return;
    const { foro, hilo } = this.params();
    await this.cargar(foro, hilo);
  }
}
