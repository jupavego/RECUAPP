import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { JuegoService } from '../../../core/services/juego.service';
import { InsigniaComponent } from '../insignia/insignia.component';

/** Avisos flotantes de «logro desbloqueado». Se apilan abajo a la derecha y se cierran solos. */
@Component({
  selector: 'app-aviso-logro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, InsigniaComponent],
  template: `
    <div class="avisos" aria-live="polite" aria-atomic="false">
      @for (a of juego.avisos(); track a.id) {
        <div class="aviso" role="status">
          <app-insignia [icono]="a.icono" [categoria]="a.categoria" [ganada]="true" [tamano]="46" />
          <a class="aviso__txt" routerLink="/profile" [queryParams]="{ pestana: 'insignias' }" (click)="juego.cerrarAviso(a.id)">
            <small>{{ a.puntos >= 0 ? 'Logro desbloqueado' : 'Ajuste de puntos' }}</small>
            <b>{{ a.titulo }}</b>
            @if (a.detalle) { <span>{{ a.detalle }}</span> }
          </a>
          <span class="aviso__pts" [class.neg]="a.puntos < 0">{{ a.puntos > 0 ? '+' : '' }}{{ a.puntos }}</span>
          <button type="button" class="aviso__x" (click)="juego.cerrarAviso(a.id)" aria-label="Cerrar aviso">×</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .avisos {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 1200;
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(360px, calc(100vw - 32px));
      pointer-events: none;
    }
    .aviso {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 12px 12px 14px;
      border-radius: 16px;
      background: var(--color-background-primary, #fff);
      border: 1px solid var(--color-brand-border, #C8D9C0);
      box-shadow: 0 10px 30px rgba(18, 26, 20, .18);
      animation: entra .45s cubic-bezier(.2, .9, .3, 1.2) both;
    }
    .aviso__txt {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
      color: var(--color-text-primary);
      text-decoration: none;
      small { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--color-text-secondary); }
      b { font-size: .98rem; }
      span { font-size: .82rem; color: var(--color-text-secondary); }
    }
    .aviso__pts {
      font-weight: 700;
      font-size: 1.05rem;
      color: #2F7D45;
      &.neg { color: var(--color-text-danger, #b42318); }
    }
    .aviso__x {
      align-self: flex-start;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--color-text-secondary);
      font-size: 1.2rem;
      line-height: 1;
      cursor: pointer;
      &:hover { background: var(--color-background-secondary); }
    }
    @keyframes entra {
      from { opacity: 0; transform: translateY(14px) scale(.96); }
      to   { opacity: 1; transform: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      .aviso { animation: none; }
    }
  `],
})
export class AvisoLogroComponent {
  readonly juego = inject(JuegoService);
}
