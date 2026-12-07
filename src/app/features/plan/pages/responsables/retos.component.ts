import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { JuegoService } from '../../../../core/services/juego.service';
import { SessionService } from '../../../../core/services/session.service';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { haceCuanto, irAIngresar } from '../../../interactuemos/services/foros.service';
import { RETOS } from './retos.datos';

interface Respuesta {
  id: string;
  reto: string;
  texto: string;
  autor: string;
  autor_nombre: string;
  dia: string;
  creado: string;
}

const DANE = '05308';
const PUNTOS = 10;
const BORRADOR = 'recuapp_reto';
const hoyColombia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

const ERRORES: Record<string, string> = {
  ya_respondido_hoy: 'Ya respondiste esta pregunta hoy. Mañana puedes sumar otra idea.',
  limite_diario: 'Llegaste a las 10 respuestas de hoy. Mañana puedes seguir.',
  texto_invalido: 'Escribe entre 10 y 1.500 caracteres.',
  sin_sesion: 'Tu sesión se cerró. Vuelve a ingresar para enviar la respuesta.',
};

/**
 * Pestaña «Retos del milenio» de la ficha (en el Despacho, «Desafíos por el municipio»): cinco preguntas
 * abiertas. Cada una es una semilla en un mismo tallo y brota cuando la persona la responde.
 * Los puntos los paga la base (028) y los anuncia JuegoService.
 */
@Component({
  selector: 'app-retos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
@if (bloque(); as b) {
<section class="retos" aria-labelledby="retos-t" [style.--at1]="atm()[0]" [style.--at2]="atm()[1]">
  <header class="cab">
    <svg class="cab__curvas" viewBox="0 0 600 220" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      @for (n of curvas; track n) {
        <path [attr.d]="'M' + (330 + n * 6) + ' 240C' + (300 + n * 22) + ' ' + (170 - n * 9) + ' ' + (470 + n * 9) + ' ' + (150 - n * 16) + ' ' + (455 + n * 20) + ' ' + (60 - n * 9) + 'S' + (610 + n * 8) + ' ' + (30 - n * 6) + ' 640 ' + (50 - n * 8)" />
      }
    </svg>
    <div class="cab__txt">
      <h3 id="retos-t">{{ despacho() ? 'Desafíos por el municipio' : 'Contribuye a los retos del milenio' }}</h3>
      <p class="cab__tema">{{ b.tema }}</p>
      <p class="cab__nota">Son preguntas para imaginar juntos, no un diagnóstico de problemas del municipio.</p>
    </div>
    <div class="cab__lado">
      <p class="cab__puntos"><b>+{{ puntos }}</b> puntos por cada respuesta</p>
      @if (session.isLoggedIn()) {
        <p class="cab__avance">Has respondido <b>{{ respondidas() }}</b> de {{ b.retos.length }}</p>
      }
    </div>
  </header>

  <ol class="tallo">
    @for (q of b.retos; track q.codigo; let i = $index) {
      @let mias = propias(q.codigo);
      @let otras = ajenas(q.codigo);
      <li class="reto" [class.reto--brote]="mias.length" [style.--i]="i">
        <span class="reto__semilla" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            @if (mias.length) {
              <path class="reto__tallito" d="M24 40V22" />
              <path class="reto__hoja" d="M24 26C14 27 9 20 9 12c9-1 15 4 15 14z" />
              <path class="reto__hoja" d="M24 22c0-9 6-14 15-14 0 9-6 15-15 14z" />
            } @else {
              <path class="reto__grano" d="M24 12c8 5 11 11 11 16a11 11 0 0 1-22 0c0-5 3-11 11-16z" />
            }
          </svg>
        </span>

        <article class="reto__caja" [attr.aria-labelledby]="'reto-' + q.codigo">
          <p class="reto__num">{{ despacho() ? 'Desafío' : 'Reto' }} {{ despacho() ? i + 1 : q.codigo }}
            @if (mias.length) { <span class="reto__hecho">✓ Respondido</span> }
          </p>
          <h4 class="reto__preg" [id]="'reto-' + q.codigo">
            <button type="button" [attr.aria-expanded]="abierto() === q.codigo" (click)="alternar(q.codigo)">{{ q.pregunta }}</button>
          </h4>

          @for (r of mias; track r.id) {
            <blockquote class="resp-mia"><p>{{ r.texto }}</p><small>Tu respuesta · {{ hace(r.creado) }}</small></blockquote>
          }

          @if (otras.length) {
            <details class="otras">
              <summary>{{ otras.length }} {{ otras.length === 1 ? 'respuesta' : 'respuestas' }} de la ciudadanía</summary>
              <ul>
                @for (r of otras; track r.id) { <li><p>{{ r.texto }}</p><small>{{ r.autor_nombre }} · {{ hace(r.creado) }}</small></li> }
              </ul>
            </details>
          }

          @if (abierto() === q.codigo) {
            <form class="forma" (submit)="enviar($event, q.codigo)">
              <label [for]="'txt-' + q.codigo">Tu idea</label>
              <textarea [id]="'txt-' + q.codigo" rows="4" maxlength="1500" [value]="borrador()" (input)="escribir($event)"
                placeholder="Cuenta qué harías, dónde y con quién."></textarea>
              <p class="forma__pie">La leerá el equipo {{ despacho() ? 'del Despacho' : 'de la secretaría' }} con tu nombre.
                <span>{{ borrador().length }} / 1500</span></p>
              @if (inactivo()) { <p class="forma__aviso" role="status">El envío todavía no está activo.</p> }
              @if (error(); as e) { <p class="forma__err" role="alert">{{ e }}</p> }
              <div class="forma__botones">
                <button type="submit" class="btn" [disabled]="inactivo() || enviando() || borrador().trim().length < 10">
                  {{ enviando() ? 'Enviando…' : session.isLoggedIn() ? 'Enviar respuesta' : 'Ingresar y enviar' }}
                </button>
                <button type="button" class="btn btn--leve" (click)="cerrar()">Cancelar</button>
              </div>
            </form>
          } @else if (respondidaHoy(q.codigo)) {
            <p class="reto__manana">Mañana puedes sumar otra idea a esta pregunta.</p>
          } @else {
            <button type="button" class="btn" [attr.aria-describedby]="'reto-' + q.codigo" (click)="responder(q.codigo)">
              {{ mias.length ? 'Sumar otra idea' : 'Responder' }}
              <span class="btn__pts">+{{ puntos }}</span>
            </button>
          }
        </article>
      </li>
    }
  </ol>
</section>
}
`,
  styles: [`
    :host { display: block; }
    .retos { --c: #1F8A72; --tinta: #14604F; --sup: var(--color-background-primary, #FCF9F6);
      --linea: var(--color-border-tertiary, #C8D9C0); --txt: var(--color-text-primary, #1A1A1A); --txt2: var(--neutral-600, #52525b);
      display: grid; gap: 18px; }
    :host-context(.tema-oscuro) .retos { --c: #6FCBB2; --tinta: #9DE0CD; }

    /* cabecera: las curvas de nivel de la portada, con la atmósfera de la dependencia */
    .cab { position: relative; overflow: hidden; display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between;
      gap: 16px 28px; padding: 24px; border-radius: var(--plan-radio, 24px); border: 1px solid var(--linea);
      background: linear-gradient(115deg, var(--sup) 45%, hsl(var(--at1, 150) 60% 50% / .12) 75%, hsl(var(--at2, 90) 70% 50% / .18)); }
    .cab__curvas { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: hsl(var(--at1, 150) 55% 42% / .3);
      stroke-width: 1.2; pointer-events: none; }
    .cab__txt, .cab__lado { position: relative; }
    .cab__txt { flex: 1 1 420px; }
    h3 { margin: 0 0 8px; font-size: clamp(1.4rem, 3vw, 1.9rem); line-height: 1.15; letter-spacing: -.02em; color: var(--txt); text-wrap: balance; }
    .cab__tema { margin: 0; max-width: 62ch; line-height: 1.55; color: var(--txt2); }
    .cab__nota { margin: 10px 0 0; font-size: .8rem; color: var(--txt2); }
    .cab__lado { display: grid; gap: 6px; justify-items: start; }
    .cab__lado p { margin: 0; font-size: .85rem; padding: 8px 16px; border-radius: 4px 20px 20px 20px; background: var(--sup);
      border: 1px solid var(--linea); color: var(--txt2); }
    .cab__lado b { font-size: 1.15rem; color: var(--tinta); font-variant-numeric: tabular-nums; }
    .aviso { margin: 0; padding: 10px 14px; border-radius: 12px; border: 1px dashed var(--linea); color: var(--txt2); font-size: .85rem; }

    /* un solo tallo une las cinco semillas */
    .tallo { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; }
    .reto { position: relative; display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 14px; }
    .reto::before { content: ''; position: absolute; left: 25px; top: 52px; bottom: -14px; width: 2px;
      background: color-mix(in srgb, var(--c) 30%, transparent); }
    .reto:last-child::before { display: none; }
    .reto__semilla { width: 52px; height: 52px; margin-top: 12px; display: grid; place-items: center; border-radius: 50%;
      background: var(--sup); border: 2px solid color-mix(in srgb, var(--c) 35%, transparent); }
    .reto__semilla svg { width: 36px; height: 36px; }
    .reto__grano { fill: color-mix(in srgb, var(--c) 16%, transparent); stroke: var(--c); stroke-width: 2.4; stroke-linejoin: round; }
    .reto__tallito { stroke: var(--c); stroke-width: 3; stroke-linecap: round; }
    .reto__hoja { fill: var(--c); }
    .reto--brote .reto__semilla { background: color-mix(in srgb, var(--c) 14%, var(--sup)); border-color: var(--c); }

    .reto__caja { display: grid; gap: 10px; justify-items: start; padding: 18px 20px; border-radius: 6px 24px 24px 24px;
      background: color-mix(in srgb, var(--sup) 88%, transparent); border: 1px solid var(--linea);
      transition: border-color .2s, box-shadow .3s; }
    .reto__caja:hover, .reto__caja:focus-within { border-color: color-mix(in srgb, var(--c) 55%, transparent);
      box-shadow: 0 10px 30px color-mix(in srgb, var(--c) 14%, transparent); }
    .reto__num { margin: 0; display: flex; flex-wrap: wrap; gap: 10px; font-size: .78rem; font-weight: 700; color: var(--tinta); }
    .reto__hecho { padding: 0 9px; border-radius: 999px; background: color-mix(in srgb, var(--c) 15%, transparent); }
    .reto__preg { margin: 0; max-width: 62ch; font-size: 1.12rem; font-weight: 600; line-height: 1.4; color: var(--txt); text-wrap: pretty; }
    .reto__preg button { padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }
    .reto__preg button:hover { color: var(--tinta); }
    .reto__preg button:focus-visible { outline: 2px solid var(--c); outline-offset: 3px; border-radius: 4px; }
    .forma__aviso { margin: 0; font-size: .82rem; color: var(--txt2); }
    .reto__manana { margin: 0; font-size: .82rem; color: var(--txt2); }

    .resp-mia { justify-self: stretch; margin: 0; padding: 10px 14px; border-radius: 14px; background: color-mix(in srgb, var(--c) 9%, transparent); }
    .resp-mia p, .otras p { margin: 0 0 4px; white-space: pre-line; overflow-wrap: anywhere; line-height: 1.5; color: var(--txt); font-size: .9rem; }
    small { color: var(--txt2); font-size: .75rem; }
    .otras { justify-self: stretch; }
    .otras summary { min-height: 36px; display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: .85rem; font-weight: 600; color: var(--tinta); }
    .otras ul { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 8px; }
    .otras li { padding: 10px 14px; border-radius: 14px; border: 1px solid var(--linea); }

    .forma { justify-self: stretch; display: grid; gap: 6px; }
    .forma label { font-size: .8rem; font-weight: 600; color: var(--txt2); }
    textarea { width: 100%; box-sizing: border-box; resize: vertical; padding: 12px 14px; border-radius: 14px; font: inherit; line-height: 1.5;
      color: var(--txt); background: var(--sup); border: 1px solid var(--linea); }
    textarea:focus { outline: none; border-color: var(--c); box-shadow: 0 0 0 4px color-mix(in srgb, var(--c) 18%, transparent); }
    .forma__pie { margin: 0; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; font-size: .76rem; color: var(--txt2); }
    .forma__err { margin: 0; font-size: .85rem; font-weight: 600; color: var(--av-bajo, #b5523b); }
    .forma__botones { display: flex; flex-wrap: wrap; gap: 8px; }

    .btn { min-height: 44px; display: inline-flex; align-items: center; gap: 10px; padding: 0 18px; border-radius: 999px; cursor: pointer;
      font: inherit; font-size: .88rem; font-weight: 700; border: 1px solid var(--tinta); background: var(--tinta); color: #fff; }
    :host-context(.tema-oscuro) .btn { color: #10201A; }
    .btn:focus-visible { outline: 2px solid var(--c); outline-offset: 3px; }
    .btn:disabled { opacity: .5; cursor: not-allowed; }
    .btn__pts { padding: 1px 8px; border-radius: 999px; font-size: .74rem; background: rgb(255 255 255 / .2); }
    .btn--leve { background: transparent; color: var(--tinta); border-color: var(--linea); }
    :host-context(.tema-oscuro) .btn--leve { color: var(--tinta); }

    @media (prefers-reduced-motion: no-preference) {
      .reto { animation: subir .45s cubic-bezier(.2, .8, .2, 1) both; animation-delay: calc(var(--i) * 55ms); }
      .reto__hoja { transform-origin: 24px 24px; animation: brotar .6s cubic-bezier(.3, 1.5, .5, 1) both; }
      @keyframes subir { from { opacity: 0; transform: translateY(10px); } }
      @keyframes brotar { from { transform: scale(0); } }
    }
    @media (max-width: 599.98px) {
      .cab { padding: 18px; }
      .reto { grid-template-columns: 34px minmax(0, 1fr); gap: 8px; }
      .reto::before { left: 16px; top: 34px; }
      .reto__semilla { width: 34px; height: 34px; margin-top: 14px; }
      .reto__semilla svg { width: 24px; height: 24px; }
      .reto__caja { padding: 14px; }
      .reto__preg { font-size: 1rem; }
    }
  `],
})
export class RetosComponent {
  readonly depId = input.required<string>();
  /** matices de la portada de la dependencia (atmosferaDe) */
  readonly atm = input<[number, number, number]>([150, 90, 200]);

  readonly session = inject(SessionService);
  private readonly supabase = inject(SupabaseService);
  private readonly juego = inject(JuegoService);
  private readonly router = inject(Router);

  readonly puntos = PUNTOS;
  readonly curvas = [0, 1, 2, 3, 4, 5, 6];
  readonly hace = haceCuanto;

  readonly bloque = computed(() => RETOS[this.depId()] ?? null);
  readonly despacho = computed(() => this.depId() === 'des');
  private readonly respuestas = signal<Respuesta[]>([]);
  /** la base aún no tiene la migración 028 */
  readonly inactivo = signal(false);
  readonly abierto = signal<string | null>(null);
  readonly borrador = signal('');
  readonly enviando = signal(false);
  readonly error = signal<string | null>(null);

  private readonly yo = computed(() => this.session.user()?.id ?? null);
  readonly respondidas = computed(() => new Set(this.respuestas().filter(r => r.autor === this.yo()).map(r => r.reto)).size);

  constructor() {
    effect(() => {
      const dep = this.depId();
      const uid = this.yo();
      untracked(() => {
        this.respuestas.set([]); this.abierto.set(null); this.borrador.set(''); this.error.set(null);
        this.recuperarBorrador(dep);
        if (uid) void this.cargar(dep);
      });
    });
  }

  propias(reto: string): Respuesta[] { return this.respuestas().filter(r => r.reto === reto && r.autor === this.yo()); }
  /** solo llegan a quien puede leerlas (admin y funcionarios de la dependencia): lo decide RLS */
  ajenas(reto: string): Respuesta[] { return this.respuestas().filter(r => r.reto === reto && r.autor !== this.yo()); }
  respondidaHoy(reto: string): boolean {
    const hoy = hoyColombia();
    return this.propias(reto).some(r => r.dia === hoy);
  }

  /** la pregunta despliega y recoge su formulario */
  alternar(reto: string): void {
    if (this.abierto() === reto) this.cerrar(); else this.responder(reto);
  }

  cerrar(): void {
    this.abierto.set(null);
    try { sessionStorage.removeItem(BORRADOR); } catch { /* sin almacenamiento */ }
  }

  /** lo escrito antes de ir a ingresar vuelve a aparecer en su pregunta */
  private recuperarBorrador(dep: string): void {
    try {
      const g = JSON.parse(sessionStorage.getItem(BORRADOR) ?? 'null') as { reto: string; texto: string } | null;
      if (g && RETOS[dep]?.retos.some(q => q.codigo === g.reto)) { this.abierto.set(g.reto); this.borrador.set(g.texto); }
    } catch { /* sin almacenamiento */ }
  }

  responder(reto: string): void {
    this.borrador.set(''); this.error.set(null); this.abierto.set(reto);
    setTimeout(() => document.getElementById('txt-' + reto)?.focus());
  }

  escribir(e: Event): void { this.borrador.set((e.target as HTMLTextAreaElement).value); }

  async enviar(e: Event, reto: string): Promise<void> {
    e.preventDefault();
    const texto = this.borrador().trim();
    if (this.enviando() || texto.length < 10) return;
    // los puntos van a una cuenta: sin sesión se guarda lo escrito y se pide ingresar
    if (!this.session.isLoggedIn()) {
      try { sessionStorage.setItem(BORRADOR, JSON.stringify({ reto, texto })); } catch { /* sin almacenamiento */ }
      irAIngresar(this.router);
      return;
    }
    this.enviando.set(true); this.error.set(null);
    const { error } = await this.supabase.rpc('responder_reto', { p_reto: reto, p_texto: texto, p_dane: DANE });
    this.enviando.set(false);
    if (error) {
      this.error.set(ERRORES[error.message] ?? 'No pudimos enviar tu respuesta. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }
    this.cerrar(); this.borrador.set('');
    await this.cargar(this.depId());
    await this.juego.sincronizar();
  }

  private async cargar(dep: string): Promise<void> {
    const { data, error } = await this.supabase.from('reto_respuestas')
      .select('id, reto, texto, autor, autor_nombre, dia, creado')
      .eq('dane', DANE).eq('dependencia', dep)
      .order('creado', { ascending: false }).limit(300);
    if (dep !== this.depId()) return;
    // PGRST205 / 42P01: la tabla no existe todavía
    this.inactivo.set(error?.code === 'PGRST205' || error?.code === '42P01');
    this.respuestas.set((data ?? []) as Respuesta[]);
  }
}
