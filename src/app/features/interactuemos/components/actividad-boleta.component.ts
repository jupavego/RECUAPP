import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { icono3d } from '../../plan/services/iconos-3d';
import { Actividad, TIPOS, cuentaRegresiva, franja, hojaCalendario, yaPaso } from '../services/actividades.service';

/**
 * Una actividad como boleta de entrada: a la izquierda el talón con la fecha (del color de su tipo),
 * separado por una línea troquelada; a la derecha qué es, cuándo, dónde y quién invita.
 * Se usa en el muro de Actividades, en la portada de Interactuemos y en la ficha de cada secretaría.
 */
@Component({
  selector: 'app-actividad-boleta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  template: `
@let a = actividad();
<a class="boleta" [routerLink]="enlace() ? ['/interactuemos/actividades', a.id] : null" [style.--t]="tipo().c"
   [class.is-cancelada]="a.estado === 'cancelada'" [class.is-oculta]="a.estado === 'oculta'" [class.is-pasada]="pasada()"
   [class.is-compacta]="compacta()" [attr.aria-label]="a.titulo + ', ' + hoja().semana + ' ' + hoja().dia + ' ' + hoja().mes">
  <span class="talon" aria-hidden="true">
    <span class="talon__sem">{{ hoja().semana }}</span>
    <span class="talon__dia">{{ hoja().dia }}</span>
    <span class="talon__mes">{{ hoja().mes }}</span>
    <svg class="talon__glifo" viewBox="0 0 24 24"><path [attr.d]="tipo().d" /></svg>
  </span>
  <span class="cuerpo">
    <span class="cuerpo__cab">
      <span class="tipo">{{ tipo().n }}</span>
      @if (a.estado === 'cancelada') { <span class="sello sello--cancelada">Cancelada</span> }
      @else if (a.estado === 'oculta') { <span class="sello">Oculta</span> }
      @else if (!pasada()) { <span class="falta">{{ falta() }}</span> }
    </span>
    <span class="titulo">{{ a.titulo }}</span>
    <span class="datos">
      <span class="dato">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>{{ horas() }}
      </span>
      <span class="dato">
        @if (a.modalidad === 'virtual') {
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/></svg>En línea
        } @else {
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>{{ a.lugar || a.direccion }}@if (a.modalidad === 'mixta') { · y en línea }
        }
      </span>
    </span>
    @if (!compacta()) {
      <span class="pie">
        @if (mostrarDependencia()) {
          <span class="quien">
            @if (icono(); as u) { <img [src]="u" alt="" width="22" height="22" /> } @else { <i aria-hidden="true">{{ a.dependencia_nombre.charAt(0) }}</i> }
            {{ a.dependencia_nombre }}
          </span>
        }
        @if (a.interesados) {
          <span class="interes" [title]="a.interesados === 1 ? '1 persona marcó Me interesa' : a.interesados + ' personas marcaron Me interesa'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>{{ a.interesados }}
          </span>
        }
        @if (!a.costo) { <span class="gratis">Gratis</span> }
        @if (a.propuesta_por) { <span class="idea" [title]="'Propuesta por ' + a.propuesta_por">Idea ciudadana</span> }
      </span>
    }
  </span>
</a>
`,
  styles: [`
    :host { display: block; }
    .boleta {
      --sup: var(--color-background-primary, #FCF9F6);
      --borde: var(--color-border-tertiary, #C8D9C0);
      position: relative; display: grid; grid-template-columns: 92px 1fr; min-height: 132px;
      border-radius: 16px; text-decoration: none; color: var(--color-text-primary, #1A1A1A);
      background: var(--sup); border: 1px solid var(--borde);
      box-shadow: 0 1px 0 rgb(0 0 0 / .03);
      transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease;
    }
    a.boleta[href]:hover, a.boleta[href]:focus-visible { transform: translateY(-2px) rotate(-.2deg); border-color: var(--t);
      box-shadow: 0 10px 26px color-mix(in srgb, var(--t) 22%, transparent); }
    a.boleta:focus-visible { outline: 3px solid var(--t); outline-offset: 2px; }

    /* talón: la fecha, con la línea troquelada y dos muescas que lo separan del cuerpo */
    .talon {
      position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0;
      padding: .7rem .4rem; border-radius: 15px 0 0 15px; color: #fff; text-align: center;
      background:
        radial-gradient(circle at 30% 20%, rgb(255 255 255 / .22), transparent 55%),
        linear-gradient(160deg, var(--t), color-mix(in srgb, var(--t) 70%, #000));
      overflow: hidden;
    }
    .talon::after {
      content: ''; position: absolute; top: 10px; bottom: 10px; right: -1px; width: 0;
      border-right: 2px dashed color-mix(in srgb, var(--sup) 85%, transparent);
    }
    .boleta::before, .boleta::after {
      content: ''; position: absolute; left: 83px; width: 18px; height: 18px; border-radius: 50%;
      background: var(--color-page-bg, #F5F0EA); border: 1px solid var(--borde); z-index: 1;
    }
    .boleta::before { top: -10px; clip-path: inset(50% 0 0 0); }
    .boleta::after { bottom: -10px; clip-path: inset(0 0 50% 0); }
    .talon__sem { font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; opacity: .9; }
    .talon__dia { font-family: var(--font-heading); font-size: 2.3rem; font-weight: 800; line-height: 1; margin: .1rem 0; }
    .talon__mes { font-size: .8rem; font-weight: 800; text-transform: uppercase; letter-spacing: .1em; }
    .talon__glifo { position: absolute; right: -10px; bottom: -10px; width: 52px; height: 52px; opacity: .2;
      fill: none; stroke: #fff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }

    .cuerpo { display: flex; flex-direction: column; gap: .4rem; padding: .85rem 1rem .85rem 1.2rem; min-width: 0; }
    .cuerpo__cab { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .6rem; }
    .tipo { font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .07em;
      color: color-mix(in srgb, var(--t) 82%, #000); }
    .falta { font-size: .75rem; font-weight: 700; padding: .05rem .5rem; border-radius: 99px;
      background: color-mix(in srgb, var(--t) 13%, transparent); color: color-mix(in srgb, var(--t) 80%, #000); }
    .sello { font-size: .72rem; font-weight: 800; padding: .05rem .5rem; border-radius: 4px; text-transform: uppercase;
      letter-spacing: .06em; border: 1.5px solid currentColor; color: var(--color-text-tertiary, #6F8470); }
    .sello--cancelada { color: #C0392B; transform: rotate(-3deg); }
    .titulo { font-family: var(--font-heading); font-weight: 700; font-size: 1.08rem; line-height: 1.3; overflow-wrap: anywhere; }
    .datos { display: flex; flex-direction: column; gap: .2rem; font-size: .86rem; color: var(--color-text-secondary, #4A5A4D); }
    .dato { display: inline-flex; gap: .4rem; align-items: flex-start; min-width: 0; }
    .dato svg, .interes svg { flex: none; width: 15px; height: 15px; margin-top: .15rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .pie { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .8rem; margin-top: auto; padding-top: .3rem;
      font-size: .78rem; color: var(--color-text-tertiary, #6F8470); }
    .quien { display: inline-flex; align-items: center; gap: .4rem; font-weight: 600; min-width: 0; }
    .quien img { flex: none; border-radius: 6px; }
    .quien i { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 6px; font-style: normal;
      font-weight: 800; background: color-mix(in srgb, var(--t) 13%, transparent); color: var(--t); }
    .interes { display: inline-flex; gap: .25rem; align-items: center; color: #CF4F7A; font-weight: 700; }
    .interes svg { margin-top: 0; }
    .gratis { font-weight: 700; color: #3B7D22; }
    .idea { font-weight: 700; color: #A87400; }

    .is-compacta { min-height: 104px; grid-template-columns: 76px 1fr; }
    .is-compacta::before, .is-compacta::after { left: 67px; }
    .is-compacta .talon__dia { font-size: 1.9rem; }
    .is-compacta .titulo { font-size: 1rem; }

    .is-cancelada .talon { filter: grayscale(.85); }
    .is-cancelada .titulo { text-decoration: line-through; text-decoration-color: #C0392B; }
    .is-oculta { opacity: .6; border-style: dashed; }
    .is-pasada .talon { filter: saturate(.35); }

    @media (prefers-reduced-motion: reduce) { .boleta { transition: none; } a.boleta[href]:hover { transform: none; } }
  `],
})
export class ActividadBoletaComponent {
  readonly actividad = input.required<Actividad>();
  readonly compacta = input(false);
  readonly mostrarDependencia = input(true);
  /** false en la vista previa del formulario: la boleta no lleva a ninguna parte */
  readonly enlace = input(true);

  readonly tipo = computed(() => TIPOS[this.actividad().tipo] ?? TIPOS.otra);
  readonly hoja = computed(() => hojaCalendario(this.actividad().inicio));
  readonly horas = computed(() => franja(this.actividad()));
  readonly falta = computed(() => cuentaRegresiva(this.actividad()));
  readonly pasada = computed(() => yaPaso(this.actividad()));
  readonly icono = computed(() => icono3d(this.actividad().dependencia));
}
