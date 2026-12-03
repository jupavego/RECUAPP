import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SessionService } from '../../../../core/services/session.service';
import { TIPOS, diaLargo, franja } from '../../services/actividades.service';
import { ESTADOS_ENCUENTRO, Encuentro, EncuentrosService, EstadoEncuentro, textoCupos } from '../../services/encuentros.service';

const ORDEN: EstadoEncuentro[] = ['cambios', 'en_revision', 'publicada', 'oculta', 'cancelada', 'rechazada', 'vencida'];

/**
 * «Mis encuentros»: los que organizo, agrupados por estado (los que piden cambios, primero, con la nota y el
 * botón «Corregir y reenviar»), y a los que dije «Voy».
 */
@Component({
  selector: 'app-mis-encuentros',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" style="--c:#7B5EA7">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span>
      <a routerLink="/interactuemos/espacios">Interacción territorial</a><span aria-hidden="true">›</span><span>Mis encuentros</span>
    </nav>

    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4M17 11a2.5 2.5 0 1 0 0-5M16.5 14.6c2.4.2 4 2 4.5 4.4"/></svg>
      </span>
      <div>
        <h1>Mis encuentros</h1>
        <p>Los que organizas y en qué va su revisión, y a los que dijiste «Voy».</p>
      </div>
      <a class="btn btn--pri nuevo" routerLink="/interactuemos/espacios/nuevo">Organizar otro</a>
    </header>

    @if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar tus encuentros. Recarga la página.</p>
    } @else if (cargando()) {
      <p class="cargando" aria-live="polite">Cargando…</p>
    } @else {
      <h2 class="seccion-t">Los que organizo</h2>
      @if (!grupos().length) {
        <p class="vacio">Todavía no has organizado ninguno. <a routerLink="/interactuemos/espacios/nuevo">Organiza el primero</a>.</p>
      }
      @for (g of grupos(); track g.estado) {
        <section class="grupo" [style.--e]="estados[g.estado].c">
          <h3 class="grupo__t"><span>{{ estados[g.estado].n }}</span><small>{{ g.items.length }}</small></h3>
          <ul class="lista">
            @for (e of g.items; track e.id) {
              <li class="item" [style.--t]="tipoDe(e).c">
                <div class="item__cab">
                  <a class="item__t" [routerLink]="['/interactuemos/actividades', e.id]">{{ e.titulo }}</a>
                  <span class="nota">{{ dia(e.inicio) }}, {{ horas(e) }} · {{ e.lugar }}</span>
                </div>
                @if (e.estado === 'publicada') {
                  <p class="item__cifras"><b>{{ e.inscritos }}</b> van · {{ cupos(e) }}</p>
                }
                @if (e.revision_nota && (e.estado === 'cambios' || e.estado === 'rechazada')) {
                  <p class="item__nota"><b>{{ e.estado === 'cambios' ? 'Te pidieron:' : 'Por qué no se aprobó:' }}</b> {{ e.revision_nota }}</p>
                }
                @if (e.estado === 'cancelada' && e.motivo_cancelacion) { <p class="nota">Motivo: {{ e.motivo_cancelacion }}</p> }
                @if (e.estado === 'oculta') { <p class="nota">Varias personas lo reportaron y está oculto mientras lo revisamos.</p> }

                @if (editable(e)) {
                  <div class="item__acc">
                    <a class="btn" [class.btn--pri]="e.estado === 'cambios'" [class.btn--sec]="e.estado !== 'cambios'"
                       routerLink="/interactuemos/espacios/nuevo" [queryParams]="{ editar: e.id }">
                      {{ e.estado === 'cambios' ? 'Corregir y reenviar' : 'Editar' }}
                    </a>
                    @if (cancelando() === e.id) {
                      <span class="cancela">
                        <input type="text" maxlength="300" placeholder="Motivo (lo verán los inscritos)" [value]="motivo()" (input)="motivo.set($any($event.target).value)"
                               aria-label="Motivo de la cancelación" />
                        <button type="button" class="btn btn--pri" (click)="cancelar(e)" [disabled]="ocupado()">Cancelar el encuentro</button>
                        <button type="button" class="btn btn--quieto" (click)="cancelando.set(null)">No</button>
                      </span>
                    } @else {
                      <button type="button" class="btn btn--quieto" (click)="cancelando.set(e.id); motivo.set('')">Cancelar…</button>
                    }
                  </div>
                }
              </li>
            }
          </ul>
        </section>
      }
      @if (msg()) { <p class="aviso-err" role="alert">{{ msg() }}</p> }

      <h2 class="seccion-t">A los que voy</h2>
      @if (!voy().length) {
        <p class="vacio">Aún no te has anotado en ninguno. <a routerLink="/interactuemos/espacios">Mira la agenda</a>.</p>
      } @else {
        <ul class="lista">
          @for (e of voy(); track e.id) {
            <li class="item" [style.--t]="tipoDe(e).c">
              <div class="item__cab">
                <a class="item__t" [routerLink]="['/interactuemos/actividades', e.id]">{{ e.titulo }}</a>
                <span class="nota">{{ dia(e.inicio) }}, {{ horas(e) }} · {{ e.lugar }}</span>
              </div>
              <p class="item__cifras">
                @if (e.estado === 'cancelada') { <b class="malo">Se canceló</b> }
                @else if (mias().get(e.id) === 'espera') { Estás en lista de espera }
                @else { <b>Vas</b> }
              </p>
            </li>
          }
        </ul>
      }
    }
  </div>
</main>
`,
  styles: [`
    .cab { align-items: center; flex-wrap: wrap; }
    .cab > div { flex: 1 1 300px; }
    .nuevo { flex: none; }
    .seccion-t { margin-top: 1.6rem; }
    .grupo { --e: #D99A14; margin-bottom: 1.4rem; }
    .grupo__t { display: flex; gap: .5rem; align-items: center; margin: 0 0 .6rem; font-size: .8rem; text-transform: uppercase; letter-spacing: .07em; }
    .grupo__t span { padding: .15rem .6rem; border-radius: 99px; background: var(--e); color: #fff; }
    .grupo__t small { color: var(--txt3); }
    .lista { list-style: none; margin: 0; padding: 0; display: grid; gap: .7rem; }
    .item { --t: var(--c); padding: .9rem 1.1rem; border-radius: 14px; background: var(--sup); border: 1px solid var(--borde); border-left: 4px solid var(--t); }
    .item__cab { display: grid; gap: .15rem; }
    .item__cab .nota { margin: 0; }
    .item__cab .nota::first-letter { text-transform: uppercase; }
    .item__t { font-weight: 700; color: inherit; text-decoration: none; font-size: 1.02rem; }
    .item__t:hover { color: var(--c); text-decoration: underline; }
    .item__cifras { margin: .45rem 0 0; font-size: .9rem; color: var(--txt2); }
    .item__nota { margin: .5rem 0 0; padding: .6rem .8rem; border-radius: 10px; background: color-mix(in srgb, #D35400 9%, transparent);
      white-space: pre-line; line-height: 1.45; font-size: .92rem; }
    .item__acc { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .7rem; align-items: center; }
    .cancela { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; flex: 1 1 100%; }
    .cancela input { flex: 1 1 220px; font: inherit; min-height: 44px; padding: .5rem .8rem; border-radius: 10px; border: 1px solid var(--borde);
      background: var(--color-background-secondary, #F5F0EA); color: inherit; }
    .malo { color: #A04000; }
    .vacio a { color: var(--c); font-weight: 700; }
  `],
})
export class MisEncuentrosComponent {
  readonly session = inject(SessionService);
  private srv = inject(EncuentrosService);

  readonly mios = signal<Encuentro[]>([]);
  readonly voy = signal<Encuentro[]>([]);
  readonly mias = signal<Map<string, 'voy' | 'espera'>>(new Map());
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly cancelando = signal<string | null>(null);
  readonly motivo = signal('');
  readonly ocupado = signal(false);
  readonly msg = signal('');

  readonly estados = ESTADOS_ENCUENTRO;
  readonly dia = diaLargo;
  readonly horas = franja;
  readonly cupos = textoCupos;

  readonly grupos = computed(() => ORDEN
    .map(estado => ({ estado, items: this.mios().filter(e => e.estado === estado).sort((x, y) => x.inicio.localeCompare(y.inicio)) }))
    .filter(g => g.items.length));

  constructor() {
    effect(() => {
      const u = this.session.user()?.id;
      untracked(() => { if (u) this.cargar(u); });
    });
  }

  private async cargar(u: string): Promise<void> {
    try {
      const [mios, ins] = await Promise.all([this.srv.misEncuentros(u), this.srv.misInscripciones(u)]);
      const ahora = Date.now() - 3 * 3600e3;
      this.mios.set(mios);
      this.mias.set(ins);
      const voy = await this.srv.inscritoEn([...ins.keys()]);
      this.voy.set(voy.filter(e => Date.parse(e.inicio) > ahora));
    } catch { this.error.set(true); }
    finally { this.cargando.set(false); }
  }

  tipoDe(e: Encuentro) { return TIPOS[e.tipo] ?? TIPOS.otra; }
  editable(e: Encuentro): boolean { return ['en_revision', 'cambios', 'publicada'].includes(e.estado) && Date.parse(e.inicio) > Date.now(); }

  async cancelar(e: Encuentro): Promise<void> {
    this.ocupado.set(true); this.msg.set('');
    const err = await this.srv.cancelar(e.id, this.motivo().trim() || null);
    this.ocupado.set(false);
    if (err) { this.msg.set(err); return; }
    this.cancelando.set(null);
    this.mios.set(this.mios().map(x => (x.id === e.id ? { ...x, estado: 'cancelada' as const, motivo_cancelacion: this.motivo().trim() || null } : x)));
  }
}
