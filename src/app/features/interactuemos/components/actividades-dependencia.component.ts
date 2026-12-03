import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { SessionService } from '../../../core/services/session.service';
import { ActividadBoletaComponent } from './actividad-boleta.component';
import { ActividadFormComponent } from './actividad-form.component';
import { Actividad, ActividadesService, yaPaso } from '../services/actividades.service';

/**
 * Pestaña «Actividades» de la ficha de una secretaría (/responsables/:dep): lo que ha publicado y, para
 * quien puede publicar por ella (sus funcionarios y los administradores), el formulario para crear,
 * editar o cancelar. Lo publicado aparece también en el muro de Interactuemos.
 */
@Component({
  selector: 'app-actividades-dependencia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, NgTemplateOutlet, ActividadBoletaComponent, ActividadFormComponent],
  styleUrls: ['../interactuemos.styles.scss'],
  template: `
<section class="ad" aria-labelledby="ad-t">
  <header class="ad__cab">
    <div>
      <h3 id="ad-t">Actividades de {{ nombre() }}</h3>
      <p>Talleres, jornadas, encuentros y convocatorias abiertas a la ciudadanía. También salen en el
        <a routerLink="/interactuemos/actividades">muro de Interactuemos</a>.</p>
    </div>
    @if (puede() && modo() === 'lista') {
      <button type="button" class="btn btn--pri" (click)="nueva()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Publicar una actividad
      </button>
    }
  </header>

  @if (modo() !== 'lista') {
    <div class="caja">
      <h4 class="ad__form-t">{{ modo() === 'editar' ? 'Editar actividad' : 'Nueva actividad de ' + nombre() }}</h4>
      <app-actividad-form [dependencia]="{ id: depId(), nombre: nombre() }" [actividad]="editada()"
                          (guardada)="guardada($event)" (cancelar)="modo.set('lista')" />
    </div>
  } @else {
    @if (aviso(); as m) { <p class="ad__ok" role="status">{{ m }}</p> }
    @if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar las actividades. Revisa tu conexión y recarga la página.</p>
    } @else if (cargando()) {
      <p class="cargando" aria-live="polite">Cargando actividades…</p>
    } @else if (!proximas().length && !pasadas().length) {
      <div class="vacio ad__vacio">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
        <p>{{ nombre() }} aún no ha publicado actividades.</p>
        @if (puede()) { <p>Publica la primera: le llegará un aviso a todas las personas con cuenta.</p> }
        @else if (!session.isLoggedIn()) { <p>Ingresa y te avisaremos cuando publique una.</p> }
      </div>
    } @else {
      @if (proximas().length) {
        <h4 class="ad__sub">Próximas <span>{{ proximas().length }}</span></h4>
        <ul class="ad__lista">
          @for (a of proximas(); track a.id) {
            <li>
              <app-actividad-boleta [actividad]="a" [mostrarDependencia]="false" />
              @if (puede()) { <ng-container *ngTemplateOutlet="gestion; context: { $implicit: a }" /> }
            </li>
          }
        </ul>
      }
      @if (pasadas().length) {
        <details class="ad__pasadas" [open]="!proximas().length">
          <summary>Ya se hicieron <span>{{ pasadas().length }}</span></summary>
          <ul class="ad__lista">
            @for (a of pasadas(); track a.id) {
              <li><app-actividad-boleta [actividad]="a" [mostrarDependencia]="false" [compacta]="true" /></li>
            }
          </ul>
        </details>
      }
    }
  }
</section>

<ng-template #gestion let-a>
  <div class="ad__gestion">
    <button type="button" class="mini" (click)="editar(a)">Editar</button>
    @if (a.estado === 'publicada') {
      <button type="button" class="mini mini--peligro" (click)="estado(a, 'cancelada')">Cancelar actividad</button>
    } @else if (a.estado === 'cancelada') {
      <button type="button" class="mini" (click)="estado(a, 'publicada')">Volver a publicar</button>
    }
    @if (session.isAdmin()) {
      <button type="button" class="mini" (click)="estado(a, a.estado === 'oculta' ? 'publicada' : 'oculta')">{{ a.estado === 'oculta' ? 'Mostrar' : 'Ocultar' }}</button>
    }
  </div>
</ng-template>
`,
  styles: [`
    .ad { --c: #CF4F7A; --borde: var(--color-border-tertiary, #C8D9C0); --sup: var(--color-background-primary, #FCF9F6);
      --txt2: var(--color-text-secondary, #4A5A4D); --txt3: var(--color-text-tertiary, #6F8470); margin-top: 1.25rem; }
    .ad__cab { display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-end; justify-content: space-between; margin-bottom: 1.25rem; }
    .ad__cab h3 { font-family: var(--font-heading); font-size: 1.3rem; margin: 0 0 .3rem; }
    .ad__cab p { margin: 0; color: var(--txt2); max-width: 60ch; line-height: 1.5; }
    .ad__cab a { color: var(--c); font-weight: 600; }
    .ad__form-t { font-family: var(--font-heading); font-size: 1.15rem; margin: 0 0 1.2rem; }
    .ad__sub { display: flex; gap: .5rem; align-items: center; font-size: .82rem; font-weight: 800; text-transform: uppercase;
      letter-spacing: .08em; color: var(--txt3); margin: 0 0 .7rem; }
    .ad__sub span, .ad__pasadas summary span { padding: 0 .45rem; border-radius: 99px; background: color-mix(in srgb, var(--c) 13%, transparent); color: var(--c); }
    .ad__lista { list-style: none; margin: 0 0 1.5rem; padding: 0; display: grid; gap: .9rem; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }
    .ad__lista li { display: grid; gap: .35rem; }
    .ad__pasadas summary { display: flex; gap: .5rem; align-items: center; min-height: 44px; cursor: pointer; font-weight: 700; color: var(--txt2); margin-bottom: .6rem; }
    .ad__gestion { display: flex; flex-wrap: wrap; gap: .4rem; padding-left: .3rem; }
    .mini { min-height: 34px; padding: .2rem .75rem; border-radius: 8px; border: 1px solid var(--borde); background: transparent;
      font: inherit; font-size: .8rem; font-weight: 600; color: var(--txt2); cursor: pointer; }
    .mini:hover { border-color: var(--c); color: var(--c); }
    .mini--peligro:hover { border-color: #C0392B; color: #C0392B; }
    .ad__vacio { display: grid; justify-items: center; gap: .2rem; }
    .ad__vacio svg { width: 40px; height: 40px; fill: none; stroke: var(--c); stroke-width: 1.6; margin-bottom: .4rem; }
    .ad__vacio p { margin: 0; }
    .ad__ok { padding: .8rem 1rem; border-radius: 12px; background: color-mix(in srgb, #4FA22E 12%, transparent); color: #2F6B1A; font-weight: 600; }
    @media (max-width: 599.98px) { .ad__lista { grid-template-columns: 1fr; } }
  `],
})
export class ActividadesDependenciaComponent {
  readonly depId = input.required<string>();
  readonly nombre = input.required<string>();

  readonly session = inject(SessionService);
  private srv = inject(ActividadesService);
  private router = inject(Router);

  readonly todas = signal<Actividad[]>([]);
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly puede = signal(false);
  readonly modo = signal<'lista' | 'nueva' | 'editar'>('lista');
  readonly editada = signal<Actividad | null>(null);
  readonly aviso = signal<string | null>(null);

  readonly proximas = computed(() => this.todas().filter(a => !yaPaso(a)).sort((a, b) => a.inicio.localeCompare(b.inicio)));
  readonly pasadas = computed(() => this.todas().filter(a => yaPaso(a) && a.estado === 'publicada'));

  constructor() {
    effect(() => {
      const dep = this.depId();
      const logueado = this.session.isLoggedIn();
      untracked(() => { this.modo.set('lista'); this.aviso.set(null); this.cargar(dep, logueado); });
    });
  }

  private async cargar(dep: string, logueado: boolean): Promise<void> {
    this.cargando.set(true); this.error.set(false);
    try {
      const [lista, puede] = await Promise.all([this.srv.deDependencia(dep), logueado ? this.srv.puedePublicar(dep) : false]);
      this.todas.set(lista);
      this.puede.set(puede);
    } catch {
      this.error.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  nueva(): void { this.editada.set(null); this.aviso.set(null); this.modo.set('nueva'); }
  editar(a: Actividad): void { this.editada.set(a); this.aviso.set(null); this.modo.set('editar'); }

  async guardada(id: string): Promise<void> {
    const eraNueva = this.modo() === 'nueva';
    this.modo.set('lista');
    if (eraNueva) { this.router.navigate(['/interactuemos/actividades', id], { queryParams: { nueva: 1 } }); return; }
    this.aviso.set('Cambios guardados.');
    await this.cargar(this.depId(), true);
  }

  async estado(a: Actividad, estado: Actividad['estado']): Promise<void> {
    if (estado === 'cancelada' && !confirm(`¿Cancelar «${a.titulo}»?` + (a.interesados ? ` Avisaremos a ${a.interesados === 1 ? 'la persona que marcó' : `las ${a.interesados} personas que marcaron`} «Me interesa».` : ''))) return;
    const err = await this.srv.cambiarEstado(a.id, estado);
    if (err) { this.aviso.set(err); return; }
    this.aviso.set(estado === 'cancelada' ? 'Actividad cancelada. Sigue visible, marcada como cancelada.' : 'Listo.');
    await this.cargar(this.depId(), true);
  }
}
