import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Notificacion, NotificacionesService } from '../../../core/services/notificaciones.service';

/**
 * Campana de avisos del panel lateral. En escritorio es una pestaña pegada al borde derecho del panel;
 * en móvil va en la barra superior. Muestra cuántos avisos hay sin leer y despliega la lista.
 */
@Component({
  selector: 'app-campana',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  host: {
    '[class.retraida]': 'srv.sinLeer() === 0 && !abierta()',
    '(document:click)': 'alClicFuera($event)',
    '(document:keydown.escape)': 'cerrar()',
  },
  template: `
<button type="button" class="campana" [class.abierta]="abierta()" [class.hay]="srv.sinLeer() > 0"
        (click)="alternar()" [attr.aria-expanded]="abierta()" aria-controls="panel-avisos" aria-haspopup="true"
        [attr.aria-label]="srv.sinLeer() ? 'Notificaciones: ' + srv.sinLeer() + ' sin leer' : 'Notificaciones'"
        [title]="srv.sinLeer() ? srv.sinLeer() + ' sin leer' : 'Notificaciones'">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>
  @if (srv.sinLeer() > 0) { <span class="campana__num" aria-hidden="true">{{ srv.sinLeer() > 9 ? '9+' : srv.sinLeer() }}</span> }
</button>

@if (abierta()) {
  <section class="avisos" id="panel-avisos" aria-label="Notificaciones">
    <header class="avisos__cab">
      <h2>Notificaciones</h2>
      @if (srv.sinLeer() > 0) {
        <button type="button" class="avisos__todas" (click)="srv.marcarLeidas()">Marcar todas como leídas</button>
      }
    </header>

    @if (!srv.lista().length) {
      <p class="avisos__vacio">
        @if (srv.cargando()) { Cargando… } @else { No tienes avisos todavía. Te contaremos aquí cuando alguien responda en tus conversaciones. }
      </p>
    } @else {
      <ul class="avisos__lista">
        @for (n of srv.lista(); track n.id) {
          <li>
            <button type="button" class="aviso" [class.nueva]="!n.leida" (click)="abrir(n)">
              <span class="aviso__punto" aria-hidden="true"></span>
              <span class="aviso__txt">
                <b>{{ n.titulo }}</b>
                @if (n.cuerpo) { <span class="aviso__cuerpo">{{ n.cuerpo }}</span> }
                <small>{{ hace(n.creado) }}@if (!n.leida) { · <em>nueva</em> }</small>
              </span>
            </button>
          </li>
        }
      </ul>
    }
  </section>
}
`,
  styles: [`
    /* --cam-bg: el fondo de la pestaña. En claro es el crema del panel, que ya se separa de la página;
       en oscuro el panel y la página casi coinciden, así que la pestaña sube un tono tenue y un borde más visible */
    :host { display: block; position: relative; --cam-bg: var(--lado-bg, #FBF8F3); --cam-sombra: rgba(15, 25, 18, .08); }
    :host-context(body.tema-oscuro) {
      --cam-bg: color-mix(in srgb, var(--lado-texto, #DCE5D8) 7%, var(--lado-bg, #121A15));
      --cam-sombra: rgba(0, 0, 0, .45);
      .campana { border-color: rgba(232, 239, 228, .12); }
    }

    .campana {
      position: relative; display: grid; place-items: center; width: 40px; height: 44px; padding: 0;
      border: 1px solid var(--lado-borde, rgba(41,66,47,.09)); border-left: 0; border-radius: 0 14px 14px 0;
      background: var(--cam-bg); color: var(--lado-tenue, #7D8A7F); cursor: pointer;
      box-shadow: 4px 4px 14px var(--cam-sombra);
      transition: color .15s, background .15s;
      svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
      &:hover, &.abierta { color: var(--lado-texto, #2A3A2D); }
      &.hay { color: #C0392B; }
      &.hay svg { animation: campana-mece 2.4s ease-in-out 1; transform-origin: 50% 10%; }
      &:focus-visible { outline: 2px solid #E0B33A; outline-offset: 2px; }
    }
    /* con avisos la pestaña se ensancha y la campana se corre a la izquierda: el número queda a su lado, sin taparla */
    .campana.hay { width: 54px; justify-items: start; padding-left: 8px; }
    .campana__num {
      position: absolute; top: 50%; right: 5px; transform: translateY(-50%); min-width: 17px; height: 17px; padding: 0 4px; box-sizing: border-box;
      border-radius: 99px; background: #D93A2B; color: #fff; font: 800 .66rem/17px var(--font-body); text-align: center;
      box-shadow: 0 0 0 2px var(--cam-bg);
    }
    /* sin avisos pendientes (solo escritorio): la pestaña se recoge en una tira junto al borde del panel
       y vuelve a salir al pasar el cursor o al enfocarla con el teclado */
    @media (min-width: 768px) {
      .campana { transition: width .22s ease, color .15s, background .15s, box-shadow .22s; overflow: hidden; }
      .campana svg { transition: opacity .15s; }
      :host(.retraida) .campana { width: 9px; box-shadow: none; background: color-mix(in srgb, var(--lado-texto, #2A3A2D) 7%, var(--cam-bg)); }
      :host(.retraida) .campana svg { opacity: 0; }
      :host(.retraida:hover) .campana, :host(.retraida) .campana:focus-visible { width: 40px; box-shadow: 4px 4px 14px var(--cam-sombra); background: var(--cam-bg); }
      :host(.retraida:hover) .campana svg, :host(.retraida) .campana:focus-visible svg { opacity: 1; }
    }
    @media (min-width: 768px) and (prefers-reduced-motion: reduce) { .campana, .campana svg { transition: none; } }
    @keyframes campana-mece { 0%, 60%, 100% { transform: rotate(0); } 10%, 30% { transform: rotate(14deg); } 20%, 40% { transform: rotate(-14deg); } }
    @media (prefers-reduced-motion: reduce) { .campana.hay svg { animation: none; } }

    .avisos {
      position: absolute; top: 0; left: calc(100% + 10px); z-index: 10;
      width: min(360px, calc(100vw - 120px)); max-height: min(70vh, 520px); display: flex; flex-direction: column;
      background: var(--lado-bg, #FBF8F3); color: var(--lado-texto, #2A3A2D);
      border: 1px solid var(--lado-borde, rgba(41,66,47,.09)); border-radius: 16px;
      box-shadow: 0 18px 44px rgba(15, 25, 18, .2); overflow: hidden;
      animation: avisos-entra .16s ease-out;
    }
    @keyframes avisos-entra { from { opacity: 0; transform: translateX(-6px); } }
    @media (prefers-reduced-motion: reduce) { .avisos { animation: none; } }

    .avisos__cab {
      display: flex; align-items: center; justify-content: space-between; gap: .75rem;
      padding: .85rem 1rem; border-bottom: 1px solid var(--lado-borde, rgba(41,66,47,.09));
      h2 { margin: 0; font: 800 1rem var(--font-heading); }
    }
    .avisos__todas {
      background: none; border: 0; padding: .25rem 0; min-height: 32px; cursor: pointer;
      color: #3B7D22; font: 600 .8rem var(--font-body); text-decoration: underline;
    }
    .avisos__vacio { margin: 0; padding: 1.5rem 1.1rem; color: var(--lado-tenue, #7D8A7F); font-size: .88rem; line-height: 1.5; }
    .avisos__lista { list-style: none; margin: 0; padding: .35rem; overflow-y: auto; overscroll-behavior: contain; }

    .aviso {
      display: flex; gap: .7rem; width: 100%; padding: .7rem .65rem; text-align: left;
      border: 0; border-radius: 12px; background: transparent; color: inherit; font: inherit; cursor: pointer;
      &:hover, &:focus-visible { background: var(--lado-hover, rgba(41,66,47,.045)); }
      &:focus-visible { outline: 2px solid #E0B33A; outline-offset: -2px; }
    }
    .aviso__punto { flex: none; width: 8px; height: 8px; margin-top: .45rem; border-radius: 50%; background: transparent; }
    .aviso.nueva .aviso__punto { background: #D93A2B; }
    .aviso__txt { display: grid; gap: .2rem; min-width: 0; font-size: .86rem; line-height: 1.4;
      b { font-weight: 600; } small { color: var(--lado-tenue, #7D8A7F); font-size: .75rem; } em { font-style: normal; color: #D93A2B; font-weight: 700; }
    }
    .aviso.nueva .aviso__txt b { font-weight: 800; }
    .aviso__cuerpo { color: var(--lado-tenue, #7D8A7F); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

    /* móvil: la campana va en la barra superior y la lista ocupa el ancho */
    @media (max-width: 767.98px) {
      .campana { height: 42px; border: 0; border-radius: 12px; box-shadow: none; background: var(--lado-hover, rgba(41,66,47,.045)); }
      /* en móvil el botón es cuadrado: el número sale a su esquina, por fuera de la campana */
      .campana, .campana.hay { width: 42px; justify-items: center; padding-left: 0; overflow: visible; }
      .campana__num { top: -5px; right: -5px; transform: none; }
      .avisos { position: fixed; top: calc(var(--alto-barra, 60px) + 6px); left: 8px; right: 8px; width: auto; max-height: calc(100dvh - var(--alto-barra, 60px) - 20px); }
    }
  `],
})
export class CampanaComponent {
  readonly srv = inject(NotificacionesService);
  private router = inject(Router);
  private el = inject(ElementRef<HTMLElement>);

  readonly abierta = signal(false);

  alternar(): void {
    this.abierta.update(v => !v);
    if (this.abierta()) this.srv.cargar();
  }

  cerrar(): void { this.abierta.set(false); }

  alClicFuera(e: MouseEvent): void {
    if (this.abierta() && !this.el.nativeElement.contains(e.target as Node)) this.cerrar();
  }

  abrir(n: Notificacion): void {
    if (!n.leida) this.srv.marcarLeidas([n.id]);
    this.cerrar();
    if (n.enlace?.startsWith('/') && !n.enlace.startsWith('//')) this.router.navigateByUrl(n.enlace);
  }

  hace(iso: string): string {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return 'hace un momento';
    if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
    if (s < 86400) { const h = Math.floor(s / 3600); return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`; }
    const d = Math.floor(s / 86400);
    return d < 30 ? `hace ${d} ${d === 1 ? 'día' : 'días'}` : new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }
}
