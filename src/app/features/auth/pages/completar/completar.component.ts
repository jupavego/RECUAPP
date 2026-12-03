import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { SessionService } from '../../../../core/services/session.service';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { JuegoService } from '../../../../core/services/juego.service';
import { Audiencia, Sexo, VERSION_AUTORIZACION } from '../../../../core/models/juego.model';

/**
 * «Completa tu registro»: el paso después de crear la cuenta (o de entrar por primera vez con
 * Google, que no pasa por el formulario de registro). Pide lo mínimo que necesita la gamificación:
 * cómo se identifica (indicador de equidad de género), si es persona o empresa, el municipio y la
 * autorización de datos. Al guardarlo, el servidor otorga el logro «Echaste raíz».
 */
@Component({
  selector: 'app-completar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  templateUrl: './completar.component.html',
  styleUrl: './completar.component.scss',
})
export class CompletarComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly juego    = inject(JuegoService);
  private readonly router   = inject(Router);
  readonly session = inject(SessionService);

  readonly sexos: { v: Sexo; t: string }[] = [
    { v: 'mujer', t: 'Mujer' },
    { v: 'hombre', t: 'Hombre' },
    { v: 'otro', t: 'Otro' },
    { v: 'prefiero_no_decir', t: 'Prefiero no decir' },
  ];

  readonly sexo       = signal<Sexo | null>(this.session.profile()?.sexo ?? null);
  readonly audiencia  = signal<Audiencia>(this.session.profile()?.audiencia === 'empresa' ? 'empresa' : 'ciudadano');
  readonly municipio  = signal<'05308' | 'otro'>(this.session.profile()?.dane && this.session.profile()?.dane !== '05308' ? 'otro' : '05308');
  readonly autoriza   = signal(false);
  readonly guardando  = signal(false);
  readonly error      = signal<string | null>(null);
  readonly intentado  = signal(false);

  readonly yaCompleto = computed(() => !!this.session.profile()?.registro_completo);
  readonly esFuncionario = computed(() => this.session.role() === 'funcionario');
  readonly nombre = computed(() => this.session.profile()?.full_name?.split(/\s+/)[0] ?? '');
  readonly valido = computed(() => !!this.sexo() && this.autoriza());

  async guardar(): Promise<void> {
    this.intentado.set(true);
    const uid = this.session.user()?.id;
    if (!uid || !this.valido()) return;

    this.guardando.set(true);
    this.error.set(null);

    const { error: eAut } = await this.supabase.from('consentimientos').insert({
      user_id: uid, finalidad: 'perfil', version: VERSION_AUTORIZACION, aceptado: true,
    });
    if (eAut) { this.fallo(eAut.message); return; }

    const cambios = {
      sexo: this.sexo(),
      // un funcionario conserva su audiencia y su municipio: los asigna un admin
      ...(this.esFuncionario() ? {} : {
        audiencia: this.audiencia(),
        dane: this.municipio() === '05308' ? '05308' : null,
      }),
      registro_completo: true,
    };
    const { error } = await this.supabase.from('profiles').update(cambios).eq('id', uid);
    if (error) { this.fallo(error.message); return; }

    this.session.updateProfileLocally(cambios);
    await this.juego.sincronizar();
    this.guardando.set(false);
    this.router.navigate(['/profile'], { queryParams: { pestana: 'perfil' } });
  }

  omitir(): void {
    this.router.navigate(['/']);
  }

  private fallo(msg: string): void {
    console.error('[completar]', msg);
    this.guardando.set(false);
    this.error.set('No se pudo guardar. Intenta de nuevo en un momento.');
  }
}
