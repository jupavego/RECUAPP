import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { SessionService } from '../../../core/services/session.service';
import { irAIngresar } from '../services/foros.service';
import {
  AVISO_LEGAL, ESTADOS_ENCUENTRO, Encuentro, EncuentrosService, EstadoVoy, MOTIVOS_REPORTE, MotivoReporte, textoCupos,
} from '../services/encuentros.service';

/**
 * Lo propio de un encuentro organizado por vecinos dentro de la ficha de actividad (/interactuemos/actividades/:id):
 * el sello y el aviso legal, el «Voy» con cupos y lista de espera, seguir el espacio, reportar y, para quien lo
 * organiza, en qué va la revisión.
 */
@Component({
  selector: 'app-encuentro-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../interactuemos.styles.scss'],
  template: `
@if (enc(); as e) {
  <section class="ep" aria-label="Encuentro organizado por vecinos">
    @if (esMio()) {
      <div class="ep__mio" [style.--e]="estado(e).c">
        <span class="ep__estado">{{ estado(e).n }}</span>
        <p>Eres quien organiza este encuentro.
          @if (e.estado === 'publicada') { Van <b>{{ inscritos() }}</b> de {{ e.cupos }}@if (enEspera()) { y hay <b>{{ enEspera() }}</b> en espera}. }
          @if (e.estado === 'en_revision') { Lo estamos revisando; te avisamos en cuanto quede listo. }
        </p>
        @if (e.revision_nota && (e.estado === 'cambios' || e.estado === 'rechazada')) {
          <p class="ep__nota"><b>Lo que te dijeron:</b> {{ e.revision_nota }}</p>
        }
        <div class="ep__acc">
          @if (['en_revision', 'cambios', 'publicada'].includes(e.estado)) {
            <a class="btn btn--sec" [routerLink]="['/interactuemos/espacios/nuevo']" [queryParams]="{ editar: e.id }">
              {{ e.estado === 'cambios' ? 'Corregir y reenviar' : 'Editar' }}
            </a>
          }
          <a class="btn btn--quieto" routerLink="/interactuemos/espacios/mios">Mis encuentros</a>
        </div>
      </div>
    } @else if (e.estado === 'publicada' && !pasado()) {
      <div class="ep__voy">
        <button type="button" class="btn" [class.btn--pri]="!mi()" [class.btn--on]="!!mi()" (click)="alternarVoy()" [disabled]="ocupado()" [attr.aria-pressed]="!!mi()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg>
          @switch (mi()) {
            @case ('voy') { Vas · quitar }
            @case ('espera') { En lista de espera · salir }
            @default { {{ lleno() ? 'Anotarme en la lista de espera' : 'Voy' }} }
          }
        </button>
        <span class="ep__cupos" [class.is-lleno]="lleno()">{{ cupos() }}</span>
      </div>
      @if (mi() === 'voy') { <p class="nota">Te avisaremos si cambia la fecha o el lugar, o si se cancela. Si al final no puedes ir, quita tu «Voy» para liberar el cupo.</p> }
      @if (mi() === 'espera') { <p class="nota">Si alguien libera un cupo, te pasamos y te avisamos.</p> }
      @if (err(); as m) { <p class="aviso-err" role="alert">{{ m }}</p> }
    }

    <div class="ep__sello">
      <span class="hoja hoja--peq hoja--suave" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4M17 11a2.5 2.5 0 1 0 0-5M16.5 14.6c2.4.2 4 2 4.5 4.4"/></svg>
      </span>
      <div>
        <b>Organizado por vecinos</b> · lo convoca {{ e.autor_nombre }}
        <p class="nota">{{ aviso }}</p>
      </div>
    </div>

    <div class="ep__mas">
      @if (e.espacio) {
        <button type="button" class="btn btn--quieto" (click)="seguirEspacio(e.espacio)" [disabled]="ocupado()" [attr.aria-pressed]="sigue()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>
          {{ sigue() ? 'Sigues este espacio' : 'Seguir este espacio' }}
        </button>
      }
      @if (e.estado === 'publicada' && !esMio()) {
        @if (reportado()) {
          <span class="nota">Gracias: recibimos tu reporte.</span>
        } @else {
          <button type="button" class="btn btn--quieto" (click)="abrirReporte()" [attr.aria-expanded]="reportando()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>Reportar
          </button>
        }
      }
    </div>
    @if (sigueMsg()) { <p class="nota" role="status">{{ sigueMsg() }}</p> }

    @if (reportando()) {
      <form class="caja ep__rep" (submit)="reportar($event)">
        <label class="campo">
          <span>¿Qué pasa con este encuentro?</span>
          <select [value]="motivo()" (change)="motivo.set($any($event.target).value)">
            @for (m of motivos; track m.v) { <option [value]="m.v">{{ m.n }}</option> }
          </select>
        </label>
        <label class="campo">
          <span>Cuéntanos más <em class="nota">opcional</em></span>
          <textarea rows="3" maxlength="500" [value]="detalle()" (input)="detalle.set($any($event.target).value)"></textarea>
        </label>
        <p class="nota">El reporte es anónimo para quien organiza. Si varias personas lo reportan, lo ocultamos mientras lo revisamos.</p>
        <div class="acciones">
          <button type="button" class="btn btn--quieto" (click)="reportando.set(false)">Cancelar</button>
          <button type="submit" class="btn btn--pri" [disabled]="ocupado()">Enviar reporte</button>
        </div>
      </form>
    }
  </section>
}
`,
  styles: [`
    .ep { display: grid; gap: .9rem; padding: 1.1rem 1.8rem; border-bottom: 1px solid var(--borde); }
    @media (max-width: 799.98px) { .ep { padding: 1rem 1.3rem; } }
    .ep__voy { display: flex; flex-wrap: wrap; gap: .8rem; align-items: center; }
    .ep__cupos { font-weight: 700; color: #2F6B1A; }
    .ep__cupos.is-lleno { color: #A04000; }
    .ep__mio { --e: #D99A14; padding: .9rem 1rem; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--e) 45%, transparent);
      background: color-mix(in srgb, var(--e) 9%, transparent); }
    .ep__mio p { margin: .45rem 0 0; line-height: 1.45; }
    .ep__estado { display: inline-block; font-size: .74rem; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; padding: .1rem .55rem;
      border-radius: 99px; background: var(--e); color: #fff; }
    .ep__nota { white-space: pre-line; }
    .ep__acc { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .7rem; }
    .ep__sello { display: flex; gap: .8rem; align-items: flex-start; padding: .8rem 1rem; border-radius: 14px;
      background: color-mix(in srgb, #7B5EA7 8%, transparent); --c: #7B5EA7; line-height: 1.45; }
    .ep__sello b { color: #A03A60; }
    .ep__mas { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    .ep__rep { margin: 0; }
    .campo select { font: inherit; color: inherit; width: 100%; min-height: 44px; padding: .55rem .7rem; border-radius: 10px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); }
    .campo em { font-style: normal; font-weight: 500; }
  `],
})
export class EncuentroPanelComponent {
  readonly actividadId = input.required<string>();
  readonly pasado = input(false);

  private srv = inject(EncuentrosService);
  private router = inject(Router);
  readonly session = inject(SessionService);

  readonly enc = signal<(Encuentro & { autor?: string | null }) | null>(null);
  readonly mi = signal<EstadoVoy>(null);
  readonly inscritos = signal(0);
  readonly enEspera = signal(0);
  readonly sigue = signal(false);
  readonly sigueMsg = signal('');
  readonly ocupado = signal(false);
  readonly err = signal<string | null>(null);
  readonly reportando = signal(false);
  readonly reportado = signal(false);
  readonly motivo = signal<MotivoReporte>('no_es_gratis');
  readonly detalle = signal('');

  readonly aviso = AVISO_LEGAL;
  readonly motivos = (Object.keys(MOTIVOS_REPORTE) as MotivoReporte[]).map(v => ({ v, n: MOTIVOS_REPORTE[v] }));
  readonly esMio = computed(() => { const e = this.enc(), u = this.session.user()?.id; return !!e && !!u && e.autor === u; });
  readonly lleno = computed(() => { const e = this.enc(); return !!e && this.inscritos() >= (e.cupos ?? 0); });
  readonly cupos = computed(() => { const e = this.enc(); return e ? textoCupos({ cupos: e.cupos, inscritos: this.inscritos(), en_espera: this.enEspera() }) : ''; });

  constructor() {
    effect(() => {
      const id = this.actividadId(), u = this.session.user()?.id ?? null;
      untracked(() => this.cargar(id, u));
    });
  }

  estado(e: Encuentro) { return ESTADOS_ENCUENTRO[e.estado] ?? ESTADOS_ENCUENTRO.publicada; }

  private async cargar(id: string, usuario: string | null): Promise<void> {
    const e = await this.srv.encuentro(id, !!usuario).catch(() => null);
    this.enc.set(e);
    if (!e) return;
    this.inscritos.set(e.inscritos); this.enEspera.set(e.en_espera);
    if (usuario) {
      const [ins, seg, rep] = await Promise.all([this.srv.misInscripciones(usuario), this.srv.misSeguimientos(), this.srv.yaReporte(id)]);
      this.mi.set(ins.get(id) ?? null);
      this.sigue.set(!!e.espacio && seg.has(`espacio:${e.espacio}`));
      this.reportado.set(rep);
    }
  }

  async alternarVoy(): Promise<void> {
    if (!this.session.isLoggedIn()) { irAIngresar(this.router); return; }
    const e = this.enc(); if (!e || this.ocupado()) return;
    this.ocupado.set(true); this.err.set(null);
    const r = await this.srv.voy(e.id);
    this.ocupado.set(false);
    if (r.error) { this.err.set(r.error); return; }
    this.mi.set(r.estado ?? null);
    if (r.inscritos != null) this.inscritos.set(r.inscritos);
    if (r.en_espera != null) this.enEspera.set(r.en_espera);
  }

  async seguirEspacio(espacio: string): Promise<void> {
    if (!this.session.isLoggedIn()) { irAIngresar(this.router); return; }
    this.ocupado.set(true);
    const r = await this.srv.seguir('espacio', espacio);
    this.ocupado.set(false);
    if (r.error) { this.sigueMsg.set(r.error); return; }
    this.sigue.set(!!r.siguiendo);
    this.sigueMsg.set(r.siguiendo ? 'Te avisaremos cuando se publique un encuentro nuevo en este espacio.' : 'Ya no sigues este espacio.');
  }

  abrirReporte(): void {
    if (!this.session.isLoggedIn()) { irAIngresar(this.router); return; }
    this.reportando.set(!this.reportando());
  }

  async reportar(ev: Event): Promise<void> {
    ev.preventDefault();
    const e = this.enc(); if (!e || this.ocupado()) return;
    this.ocupado.set(true);
    const m = await this.srv.reportar(e.id, this.motivo(), this.detalle().trim() || null);
    this.ocupado.set(false);
    if (m && !m.startsWith('Ya habías')) { this.err.set(m); return; }
    this.reportando.set(false); this.reportado.set(true);
  }
}
