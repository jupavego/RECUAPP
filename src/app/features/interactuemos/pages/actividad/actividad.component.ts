import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { map } from 'rxjs/operators';
import { SessionService } from '../../../../core/services/session.service';
import { icono3d } from '../../../plan/services/iconos-3d';
import { irAIngresar } from '../../services/foros.service';
import { PlanCatalogoService } from '../../services/plan-catalogo.service';
import { EncuentroPanelComponent } from '../../components/encuentro-panel.component';
import {
  Actividad, ActividadesService, TIPOS, Zona, archivoCalendario, cuentaRegresiva, diaLargo, franja, hojaCalendario, sigueEnCurso, yaPaso,
} from '../../services/actividades.service';

/** Una actividad: todo lo que hay que saber para ir, «Me interesa», calendario y compartir. */
@Component({
  selector: 'app-actividad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, EncuentroPanelComponent],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" [style.--c]="tipo()?.c ?? '#D35400'">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span>
      @if (vecinos()) {
        <a routerLink="/interactuemos/espacios">Interacción territorial</a><span aria-hidden="true">›</span>
      } @else {
        <a routerLink="/interactuemos/actividades">Actividades</a><span aria-hidden="true">›</span>
      }
      <span>{{ act()?.titulo ?? '…' }}</span>
    </nav>

    @if (noExiste()) {
      <p class="vacio">Esta actividad no existe o ya no está publicada. <a routerLink="/interactuemos/actividades">Ver la cartelera</a></p>
    } @else if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar la actividad. Revisa tu conexión y recarga la página.</p>
    } @else if (act(); as a) {
      @if (recienPublicada()) {
        <p class="ok" role="status">¡Publicada! Ya está en la cartelera de Interactuemos y les llegó un aviso a todas las personas con cuenta.</p>
      }
      @if (a.estado === 'cancelada') {
        <p class="aviso-err" role="alert"><b>Esta actividad se canceló.</b> La dejamos visible para que nadie llegue al lugar sin saberlo.</p>
      }

      @let h = hoja(a.inicio);
      <article class="ficha" [class.is-cancelada]="a.estado === 'cancelada'">
        <header class="ficha__cab">
          <span class="ficha__fondo" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="tipo()!.d" /></svg></span>
          <div class="ficha__fecha" aria-hidden="true"><span>{{ h.semana }}</span><b>{{ h.dia }}</b><span>{{ h.mes }}</span></div>
          <div class="ficha__txt">
            <span class="ficha__eti">{{ tipo()!.n }}@if (a.estado === 'publicada' && !pasada()) { · {{ falta() }} }@if (pasada()) { · Ya se hizo }</span>
            <h1>{{ a.titulo }}</h1>
            @if (vecinos()) {
              <span class="ficha__quien"><span>Organizado por vecinos · convoca <b>{{ a.autor_nombre }}</b></span></span>
            } @else {
              <a class="ficha__quien" [routerLink]="['/responsables', a.dependencia, 'actividades']">
                @if (icono(); as u) { <img [src]="u" alt="" width="28" height="28" /> }
                <span>Convoca <b>{{ a.dependencia_nombre }}</b></span>
              </a>
            }
          </div>
        </header>

        <!-- acciones -->
        <div class="ficha__acciones">
          @if (a.estado === 'publicada' && !pasada() && !vecinos()) {
            <button type="button" class="btn" [class.btn--pri]="!interesado()" [class.btn--on]="interesado()" (click)="alternarInteres()" [disabled]="ocupado()"
                    [attr.aria-pressed]="interesado()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" [attr.fill]="interesado() ? 'currentColor' : 'none'"/></svg>
              {{ interesado() ? 'Te interesa' : 'Me interesa' }}
            </button>
          }
          @if (a.estado === 'publicada' && !pasada()) {
            <button type="button" class="btn btn--sec" (click)="calendario(a)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>
              Agregar a mi calendario
            </button>
          }
          <button type="button" class="btn btn--quieto" (click)="compartir(a)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>
            {{ copiado() ? 'Enlace copiado' : 'Compartir' }}
          </button>
          <span class="ficha__interes">
            @if (interesados() > 0) { {{ interesados() }} {{ interesados() === 1 ? 'persona marcó' : 'personas marcaron' }} «Me interesa» }
          </span>
        </div>
        @if (interesado() && !vecinos()) { <p class="nota">Te avisaremos si cambia la fecha o el lugar, o si se cancela.</p> }
        @if (vecinos()) { <app-encuentro-panel [actividadId]="a.id" [pasado]="pasada()" /> }

        <div class="ficha__rejilla">
          <section class="bloque">
            <h2>De qué se trata</h2>
            <p class="texto">{{ a.descripcion }}</p>
            @if (etiquetasPlan().length) {
              <h3>Relación con el plan de desarrollo</h3>
              <ul class="plan">
                @for (e of etiquetasPlan(); track e.campo) { <li><span>{{ e.titulo }}</span>{{ e.nombre }}</li> }
              </ul>
            }
          </section>

          <aside class="datos" aria-label="Datos de la actividad">
            <div class="dato">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              <div><b>Cuándo</b><span>{{ dia(a.inicio) }}</span><span>{{ horas(a) }}</span></div>
            </div>
            @if (a.modalidad !== 'virtual') {
              <div class="dato">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>
                <div>
                  <b>Dónde</b>
                  @if (a.lugar) { <span>{{ a.lugar }}</span> }
                  @if (a.direccion) { <span>{{ a.direccion }}</span> }
                  @if (nombreZona(); as z) { <span>{{ z }}</span> }
                  <a class="ir" [href]="comoLlegar(a)" target="_blank" rel="noopener">Cómo llegar ↗</a>
                </div>
              </div>
            }
            @if (a.modalidad !== 'presencial' && a.enlace_virtual) {
              <div class="dato">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
                <div><b>En línea</b><a class="ir" [href]="a.enlace_virtual" target="_blank" rel="noopener noreferrer">Entrar a la sala ↗</a></div>
              </div>
            }
            @if (a.publico) {
              <div class="dato">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 5a3.5 3.5 0 010 6.5M18 14c2.2.6 3.5 2.6 3.5 5"/></svg>
                <div><b>Dirigida a</b><span>{{ a.publico }}</span></div>
              </div>
            }
            <div class="dato">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18v10H3zM3 9l3-5h12l3 5M12 13v2"/></svg>
              <div><b>Costo y cupos</b><span>{{ a.costo || 'Gratis' }}</span><span>{{ a.cupos ? a.cupos + ' cupos' + (vecinos() ? ' · inscripción con «Voy»' : '') : 'Sin límite de cupos' }}</span></div>
            </div>
            @if (a.inscripcion || a.inscripcion_url) {
              <div class="dato">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v3H9zM6 5H5v16h14V5h-1M9 13l2 2 4-4"/></svg>
                <div>
                  <b>Inscripción</b>
                  @if (a.inscripcion) { <span>{{ a.inscripcion }}</span> }
                  @if (a.inscripcion_url) { <a class="ir" [href]="a.inscripcion_url" target="_blank" rel="noopener noreferrer">Inscribirme ↗</a> }
                </div>
              </div>
            }
            @if (a.requisitos) {
              <div class="dato">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7zM9 7V5a3 3 0 016 0v2"/></svg>
                <div><b>Qué llevar</b><span>{{ a.requisitos }}</span></div>
              </div>
            }
            @if (a.contacto) {
              <div class="dato">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/></svg>
                <div><b>Contacto</b><span>{{ a.contacto }}</span></div>
              </div>
            }
          </aside>
        </div>
        @if (a.propuesta_por) {
          <p class="propuesta">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.6 1 2.5h6c0-.9.2-1.7 1-2.5A6 6 0 0 0 12 3z"/></svg>
            <span>Esta actividad la propuso <b>{{ a.propuesta_por }}</b> y {{ a.dependencia_nombre }} la hizo realidad.
              <a routerLink="/interactuemos/actividades/proponer">Propón la tuya</a></span>
          </p>
        }
        @if (!vecinos()) { <p class="nota ficha__pie">Publicada por {{ a.autor_nombre }} · {{ a.dependencia_nombre }}</p> }
      </article>
    } @else {
      <p class="cargando" aria-live="polite">Cargando la actividad…</p>
    }
  </div>
</main>
`,
  styles: [`
    .ok { padding: .9rem 1rem; border-radius: 12px; margin-bottom: 1rem; background: color-mix(in srgb, #4FA22E 12%, transparent); color: #2F6B1A; font-weight: 600; }
    .ficha { background: var(--sup); border: 1px solid var(--borde); border-radius: 22px; overflow: hidden; }
    .ficha__cab { position: relative; isolation: isolate; overflow: hidden; display: flex; gap: 1.4rem; align-items: center; padding: 1.8rem; color: #fff;
      background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--c) 70%, #fff) 0%, var(--c) 45%, color-mix(in srgb, var(--c) 55%, #000) 100%); }
    .is-cancelada .ficha__cab { filter: grayscale(.8); }
    .ficha__fondo { position: absolute; right: -40px; top: -50px; z-index: -1; opacity: .14; }
    .ficha__fondo svg { width: 260px; height: 260px; fill: none; stroke: #fff; stroke-width: 1.2; stroke-linecap: round; stroke-linejoin: round; }
    .ficha__fecha { flex: none; display: grid; justify-items: center; padding: .7rem 1rem; min-width: 84px; border-radius: 16px;
      background: rgb(255 255 255 / .16); border: 1px dashed rgb(255 255 255 / .55); text-transform: uppercase; font-weight: 800; letter-spacing: .08em; font-size: .78rem; }
    .ficha__fecha b { font-family: var(--font-heading); font-size: 3rem; line-height: 1; letter-spacing: 0; }
    .ficha__txt { display: grid; gap: .45rem; min-width: 0; }
    .ficha__eti { font-size: .78rem; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; opacity: .92; }
    .ficha__txt h1 { margin: 0; font-family: var(--font-heading); font-size: clamp(1.5rem, 3vw, 2.1rem); line-height: 1.15; overflow-wrap: anywhere; }
    .is-cancelada h1 { text-decoration: line-through; }
    .ficha__quien { justify-self: start; display: inline-flex; align-items: center; gap: .5rem; min-height: 44px; color: #fff; text-decoration: none; font-size: .95rem; }
    .ficha__quien img { border-radius: 7px; background: rgb(255 255 255 / .85); padding: 2px; }
    .ficha__quien:hover span { text-decoration: underline; }
    @media (max-width: 599.98px) { .ficha__cab { flex-direction: column; align-items: flex-start; padding: 1.3rem; } }

    .ficha__acciones { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; padding: 1.1rem 1.8rem; border-bottom: 1px solid var(--borde); }
    .ficha__interes { font-size: .86rem; color: var(--txt3); }
    .ficha__acciones + .nota { padding: .6rem 1.8rem 0; margin: 0; }
    .ficha__rejilla { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 2rem; padding: 1.6rem 1.8rem; }
    @media (max-width: 799.98px) { .ficha__rejilla { grid-template-columns: 1fr; padding: 1.3rem; } .ficha__acciones { padding: 1rem 1.3rem; } }
    .bloque h2 { font-family: var(--font-heading); font-size: 1.15rem; margin: 0 0 .7rem; }
    .bloque h3 { font-size: .8rem; text-transform: uppercase; letter-spacing: .08em; color: var(--txt3); margin: 1.6rem 0 .6rem; }
    .plan { list-style: none; margin: 0; padding: 0; display: grid; gap: .45rem; }
    .plan li { padding: .55rem .8rem; border-radius: 10px; background: color-mix(in srgb, #4FA22E 10%, transparent); font-size: .92rem; line-height: 1.4; }
    .plan li span { display: block; font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #3B7D22; }

    .datos { display: grid; gap: 1rem; align-content: start; padding: 1.1rem; border-radius: 16px;
      background: color-mix(in srgb, var(--c) 7%, var(--sup)); border: 1px dashed color-mix(in srgb, var(--c) 40%, transparent); }
    .dato { display: flex; gap: .7rem; }
    .dato > svg { flex: none; width: 20px; height: 20px; margin-top: .1rem; fill: none; stroke: var(--c); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .dato > div { display: grid; gap: .1rem; font-size: .92rem; line-height: 1.4; min-width: 0; overflow-wrap: anywhere; }
    .dato b { font-size: .75rem; text-transform: uppercase; letter-spacing: .07em; color: var(--txt3); }
    .dato span:first-of-type::first-letter { text-transform: uppercase; }
    .ir { color: var(--c); font-weight: 700; text-decoration: none; min-height: 32px; display: inline-flex; align-items: center; }
    .ir:hover { text-decoration: underline; }
    .ficha__pie { padding: 0 1.8rem 1.4rem; margin: 0; }
    .propuesta { display: flex; gap: .7rem; align-items: flex-start; margin: 0 1.8rem 1rem; padding: .85rem 1rem; border-radius: 12px;
      background: color-mix(in srgb, #D99A14 12%, transparent); line-height: 1.45; }
    .propuesta svg { flex: none; width: 22px; height: 22px; fill: none; stroke: #A87400; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .propuesta a { color: #A87400; font-weight: 700; }
    @media (max-width: 799.98px) { .propuesta { margin: 0 1.3rem 1rem; } }
  `],
})
export class ActividadComponent {
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);
  private srv = inject(ActividadesService);
  private catalogo = inject(PlanCatalogoService);
  readonly session = inject(SessionService);

  readonly id = toSignal(this.ruta.paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });
  readonly recienPublicada = toSignal(this.ruta.queryParamMap.pipe(map(q => q.get('nueva') === '1')), { initialValue: false });

  readonly act = signal<Actividad | null>(null);
  readonly error = signal(false);
  readonly noExiste = signal(false);
  readonly interesado = signal(false);
  readonly interesados = signal(0);
  readonly ocupado = signal(false);
  readonly copiado = signal(false);
  readonly zonas = signal<Zona[]>([]);

  /** organizado por vecinos (025): dependencia 'ciudadania' */
  readonly vecinos = computed(() => this.act()?.dependencia === 'ciudadania');
  readonly tipo = computed(() => { const a = this.act(); return a ? TIPOS[a.tipo] ?? TIPOS.otra : null; });
  readonly pasada = computed(() => { const a = this.act(); return !!a && yaPaso(a) && !sigueEnCurso(a); });
  readonly falta = computed(() => { const a = this.act(); return a ? cuentaRegresiva(a) : ''; });
  readonly icono = computed(() => { const a = this.act(); return a ? icono3d(a.dependencia) : null; });
  readonly nombreZona = computed(() => { const z = this.act()?.zona; return z ? this.zonas().find(x => x.codigo === z)?.nombre ?? '' : ''; });
  readonly etiquetasPlan = computed(() => {
    const a = this.act();
    if (!a || !this.catalogo.datos()) return [];
    return this.catalogo.etiquetas({ plan_dane: a.dane, plan_sector: a.plan_sector, plan_linea: a.plan_linea, plan_programa: a.plan_programa, plan_producto: a.plan_producto });
  });

  readonly dia = diaLargo;
  readonly horas = franja;
  readonly hoja = hojaCalendario;

  constructor() {
    this.catalogo.cargar();
    this.srv.zonas().then(z => this.zonas.set(z));
    effect(() => { const id = this.id(); if (id) this.cargar(id); });
    // el «Me interesa» propio se pinta cuando hay sesión
    effect(() => {
      const u = this.session.user()?.id, a = this.act();
      if (u && a) this.srv.misIntereses(u).then(s => this.interesado.set(s.has(a.id)));
      else this.interesado.set(false);
    });
  }

  private async cargar(id: string): Promise<void> {
    this.error.set(false); this.noExiste.set(false);
    if (!/^[0-9a-f-]{36}$/i.test(id)) { this.noExiste.set(true); return; }
    try {
      const a = await this.srv.actividad(id);
      if (!a) { this.noExiste.set(true); return; }
      this.act.set(a);
      this.interesados.set(a.interesados);
    } catch {
      this.error.set(true);
    }
  }

  async alternarInteres(): Promise<void> {
    if (!this.session.isLoggedIn()) { irAIngresar(this.router); return; }
    const a = this.act(); if (!a || this.ocupado()) return;
    this.ocupado.set(true);
    const r = await this.srv.meInteresa(a.id);
    this.ocupado.set(false);
    if (r) { this.interesado.set(r.interesado); this.interesados.set(r.interesados); }
  }

  calendario(a: Actividad): void {
    const ics = archivoCalendario(a, location.href.split('?')[0]);
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const el = document.createElement('a');
    el.href = url; el.download = 'actividad-recuapp.ics';
    el.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async compartir(a: Actividad): Promise<void> {
    const url = location.href.split('?')[0];
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) { try { await nav.share({ title: a.titulo, text: `${a.dependencia_nombre} te invita`, url }); return; } catch { /* cancelado */ } }
    try { await navigator.clipboard.writeText(url); this.copiado.set(true); setTimeout(() => this.copiado.set(false), 2500); } catch { /* sin portapapeles */ }
  }

  comoLlegar(a: Actividad): string {
    const q = a.lat != null && a.lng != null ? `${a.lat},${a.lng}` : `${[a.lugar, a.direccion].filter(Boolean).join(', ')}, Girardota, Antioquia`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }
}
