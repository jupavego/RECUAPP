import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Trazos (24×24, a línea) de cada ícono de logro o nivel. El catálogo guarda la clave en `logros.icono`. */
const GLIFOS: Record<string, string> = {
  semilla:  'M12 21v-7M12 14c0-4 3-7 7-7 0 4-3 7-7 7zM12 14c0-3-2.5-5.5-6-5.5 0 3 2.5 5.5 6 5.5z',
  brote:    'M12 21v-9M12 12c0-4 3.5-7 7.5-7 0 4-3.5 7-7.5 7zM12 15c0-3-2.5-5-5.5-5 0 3 2.5 5 5.5 5zM8 21h8',
  plantula: 'M12 21V8M12 8c0-3 2.5-5 5.5-5 0 3-2.5 5-5.5 5zM12 13c0-3-2.5-5-5.5-5 0 3 2.5 5 5.5 5zM12 17c0-2.5 2-4 4.5-4 0 2.5-2 4-4.5 4zM7 21h10',
  arbol:    'M12 22v-7M12 15a6 6 0 0 0 6-6 6 6 0 0 0-12 0 6 6 0 0 0 6 6zM9.5 18.5L12 16l2.5 2.5',
  bosque:   'M7 21v-4M17 21v-4M7 17a4 4 0 0 0 4-4c0-3-4-9-4-9s-4 6-4 9a4 4 0 0 0 4 4zM17 17a4 4 0 0 0 4-4c0-3-4-9-4-9s-4 6-4 9a4 4 0 0 0 4 4zM3 21h18',
  pluma:    'M20 4c-7 0-13 5-14 13l-2 3M20 4c0 7-5 12-12 12M14 10l-6 6',
  avatar:   'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6',
  telefono: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  libro:    'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14',
  corazon:  'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  manos:    'M7 11V6.5a1.5 1.5 0 0 1 3 0V11M10 10V5a1.5 1.5 0 0 1 3 0v5M13 10V6a1.5 1.5 0 0 1 3 0v6M16 12V9a1.5 1.5 0 0 1 3 0v4c0 4-3 8-7 8s-6-2-7.5-5L3 13a1.5 1.5 0 0 1 2.6-1.5L7 14',
  flor:     'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 9V4M12 20v-5M9 12H4M20 12h-5M9.9 9.9L6.3 6.3M17.7 17.7l-3.6-3.6M14.1 9.9l3.6-3.6M6.3 17.7l3.6-3.6',
  llama:    'M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7zM12 22c-2 0-3-1.5-3-3.5S12 14 12 14s3 2.5 3 4.5-1 3.5-3 3.5z',
  edificio: 'M3 21h18M5 21V10l7-5 7 5v11M9 21v-5h6v5M8 12h.01M12 12h.01M16 12h.01',
  bombillo: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  brujula:  'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  estrella:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
};

/** Color por categoría de logro: la paleta de jardín del panel lateral. */
export const COLOR_CATEGORIA: Record<string, string> = {
  perfil:        '#4FA22E',
  constancia:    '#D99A14',
  exploracion:   '#2E86C1',
  participacion: '#D35C37',
  nivel:         '#2F7D45',
};

/**
 * Insignia en forma de hoja (lenguaje de los módulos del panel): fondo al 13 % del color mientras
 * está por ganar y en sólido, con el ícono en blanco, cuando ya se ganó.
 */
@Component({
  selector: 'app-insignia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="trazo()" /></svg>
  `,
  styles: [`
    :host {
      --c: #4FA22E;
      --t: 44px;
      display: inline-grid;
      place-items: center;
      flex: none;
      width: var(--t);
      height: var(--t);
      border-radius: 4px 50% 50% 50%;
      background: color-mix(in srgb, var(--c) 13%, transparent);
      color: var(--c);
      transition: background .25s ease, color .25s ease;
    }
    :host(.ganada) { background: var(--c); color: #fff; }
    :host(.bloqueada) { filter: grayscale(.85); opacity: .55; }
    svg {
      width: 56%;
      height: 56%;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `],
  host: {
    '[class.ganada]': 'ganada()',
    '[class.bloqueada]': 'bloqueada()',
    '[style.--c]': 'color()',
    '[style.--t]': 'tamano() + "px"',
  },
})
export class InsigniaComponent {
  readonly icono     = input<string | null>('estrella');
  readonly categoria = input<string | null>(null);
  readonly ganada    = input(false);
  readonly bloqueada = input(false);
  readonly tamano    = input(44);

  readonly trazo = computed(() => GLIFOS[this.icono() ?? ''] ?? GLIFOS['estrella']);
  readonly color = computed(() => COLOR_CATEGORIA[this.categoria() ?? ''] ?? COLOR_CATEGORIA['nivel']);
}
