import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SITE } from '../../../data/site.data';

/**
 * Invitación discreta a seguir las redes oficiales (lista en SITE.social).
 * Colores por variables del contenedor: --rs-ink (iconos y texto) y --rs-accent (al pasar el cursor).
 * destacado: versión grande para portadas; cada red se enciende con su propio color al pasar el cursor.
 * fila (con destacado): los mismos discos, más pequeños y en línea con la etiqueta, para franjas como el pie.
 */
@Component({
  selector: 'app-redes-sociales',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  host: { '[class.rs--destacado]': 'destacado()', '[class.rs--fila]': 'fila()' },
  template: `
    <span class="rs__label">Síguenos</span>
    <ul class="rs__list">
      @for (red of redes; track red.id) {
        <li>
          <a class="rs__link" [attr.data-red]="red.id" [href]="red.url" target="_blank" rel="noopener noreferrer"
             [attr.aria-label]="'RECUAPP en ' + red.name + ' (abre en otra pestaña)'" [title]="red.name">
            @switch (red.id) {
              @case ('facebook') {
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.5V21h3.1Z"/></svg>
              }
              @case ('instagram') {
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="3.9"/><circle cx="17.2" cy="6.8" r=".9" fill="currentColor" stroke="none"/></svg>
              }
              @case ('youtube') {
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z"/></svg>
              }
            }
          </a>
        </li>
      }
    </ul>
  `,
  styles: [`
    :host { display: inline-flex; align-items: center; gap: .35rem; color: var(--rs-ink, inherit); }
    .rs__label { margin-right: .15rem; font-size: .8rem; font-weight: 500; }
    .rs__list { list-style: none; margin: 0; padding: 0; display: flex; gap: .1rem; }
    .rs__link {
      display: inline-flex; align-items: center; justify-content: center;
      width: 36px; height: 36px; border-radius: 50%;
      color: inherit; transition: color .2s, background-color .2s;
    }
    .rs__link:hover, .rs__link:focus-visible {
      color: var(--rs-accent, #3d6b24);
      background: color-mix(in srgb, var(--rs-accent, #3d6b24) 12%, transparent);
    }
    .rs__link:focus-visible { outline: 2px solid var(--rs-accent, #3d6b24); outline-offset: 2px; }
    @media (pointer: coarse) { .rs__link { width: 44px; height: 44px; } }

    /* ── Destacado: discos de vidrio con el color de cada red ── */
    :host(.rs--destacado) { flex-direction: column; gap: 1.1rem; }
    :host(.rs--destacado) .rs__label {
      display: inline-flex; align-items: center; gap: .6rem; margin: 0;
      font-size: .72rem; font-weight: 700; letter-spacing: .16em; text-transform: uppercase;
    }
    :host(.rs--destacado) .rs__label::before,
    :host(.rs--destacado) .rs__label::after {
      content: ''; width: 28px; height: 1px; background: currentColor; opacity: .45;
    }
    :host(.rs--destacado) .rs__list { gap: .9rem; }
    :host(.rs--destacado) .rs__link {
      --red: var(--rs-accent, #3d6b24);
      position: relative; width: 52px; height: 52px;
      /* --rs-viveza < 100% aclara el icono hacia blanco: lo usa el tema oscuro */
      color: color-mix(in srgb, var(--red) var(--rs-viveza, 100%), #fff);
      background: color-mix(in srgb, var(--red) 10%, var(--rs-fondo, #fffdf9));
      border: 1px solid color-mix(in srgb, var(--red) 35%, transparent);
      box-shadow: 0 6px 18px -8px color-mix(in srgb, var(--red) 60%, transparent);
      transition: transform .25s cubic-bezier(.3, 1.4, .5, 1), color .2s, background .25s, box-shadow .25s;
    }
    :host(.rs--destacado) .rs__link svg { width: 24px; height: 24px; }
    :host(.rs--destacado) .rs__link[data-red='facebook']  { --red: #1877f2; }
    :host(.rs--destacado) .rs__link[data-red='instagram'] { --red: #d62976; }
    :host(.rs--destacado) .rs__link[data-red='youtube']   { --red: #e62117; }
    :host(.rs--destacado) .rs__link:hover,
    :host(.rs--destacado) .rs__link:focus-visible {
      color: #fff; background: var(--red); border-color: transparent;
      transform: translateY(-4px) rotate(-6deg);
      box-shadow: 0 12px 24px -8px color-mix(in srgb, var(--red) 75%, transparent);
    }
    :host(.rs--destacado) .rs__link[data-red='instagram']:hover,
    :host(.rs--destacado) .rs__link[data-red='instagram']:focus-visible {
      background: radial-gradient(circle at 30% 107%, #fdf497 0%, #fd5949 45%, #d6249f 60%, #285aeb 90%);
    }
    :host(.rs--destacado) .rs__link:active { transform: translateY(-1px) scale(.96); }
    /* ── Fila: discos medianos junto a la etiqueta ── */
    :host(.rs--destacado.rs--fila) { flex-direction: row; gap: .9rem; }
    :host(.rs--destacado.rs--fila) .rs__list { gap: .55rem; }
    :host(.rs--destacado.rs--fila) .rs__link { width: 42px; height: 42px; }
    :host(.rs--destacado.rs--fila) .rs__link svg { width: 20px; height: 20px; }
    @media (pointer: coarse) { :host(.rs--destacado.rs--fila) .rs__link { width: 44px; height: 44px; } }
    @media (prefers-reduced-motion: reduce) {
      :host(.rs--destacado) .rs__link, :host(.rs--destacado) .rs__link:hover { transition: color .2s, background .2s; transform: none; }
    }
  `],
})
export class RedesSocialesComponent {
  readonly redes = SITE.social;
  readonly destacado = input(false);
  readonly fila = input(false);
}
