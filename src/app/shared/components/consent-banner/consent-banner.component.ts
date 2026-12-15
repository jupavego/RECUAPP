import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ConsentimientoService } from '../../../core/services/consentimiento.service';

@Component({
  selector: 'app-consent-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  templateUrl: './consent-banner.component.html',
  styleUrl: './consent-banner.component.scss',
})
export class ConsentBannerComponent {
  private readonly consentimiento = inject(ConsentimientoService);
  readonly visible = computed(() => this.consentimiento.pendiente());

  accept(): void {
    this.consentimiento.aceptar();
  }
}
