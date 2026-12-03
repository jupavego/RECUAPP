import { Component, OnInit, ViewEncapsulation, inject, signal, computed } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { SessionService } from '../../../../core/services/session.service';
import { AuthService } from '../../../../core/services/auth.service';
import { JuegoService } from '../../../../core/services/juego.service';
import { ProfileService } from '../../services/profile.service';
import { MisPuntosComponent } from '../../components/mis-puntos/mis-puntos.component';
import { MisInsigniasComponent } from '../../components/mis-insignias/mis-insignias.component';
import { CompletaPerfilComponent } from '../../components/completa-perfil/completa-perfil.component';
import { MisAportesComponent } from '../../components/mis-aportes/mis-aportes.component';

export type ProfileSection = 'personal' | 'password';

/** Pestañas del perfil (?pestana=…): las cuatro del juego y la cuenta de siempre. */
export type Pestana = 'puntos' | 'insignias' | 'perfil' | 'aportes' | 'cuenta';
const PESTANAS: { id: Pestana; t: string }[] = [
  { id: 'puntos',    t: 'Mis puntos' },
  { id: 'insignias', t: 'Insignias' },
  { id: 'perfil',    t: 'Completa tu perfil' },
  { id: 'aportes',   t: 'Mis aportes' },
  { id: 'cuenta',    t: 'Cuenta' },
];

const SECTION_FIELDS: Record<ProfileSection, string[]> = {
  personal: ['full_name', 'phone'],
  password: ['newPassword', 'confirmPassword'],
};

@Component({
  selector: 'app-profile-edit',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, RouterModule,
    MisPuntosComponent, MisInsigniasComponent, CompletaPerfilComponent, MisAportesComponent,
  ],
  templateUrl: './profile-edit.component.html',
  styleUrl: './profile-edit.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class ProfileEditComponent implements OnInit {
  readonly session = inject(SessionService);
  readonly juego   = inject(JuegoService);
  private fb       = inject(FormBuilder);
  private profile  = inject(ProfileService);
  private auth     = inject(AuthService);
  private ruta     = inject(ActivatedRoute);
  private router   = inject(Router);

  readonly pestanas = PESTANAS;
  readonly pestana = toSignal(
    this.ruta.queryParamMap.pipe(map(q => {
      const p = q.get('pestana') as Pestana | null;
      return PESTANAS.some(x => x.id === p) ? p! : 'puntos';
    })),
    { initialValue: 'puntos' as Pestana },
  );

  ir(p: string): void {
    this.router.navigate([], { relativeTo: this.ruta, queryParams: { pestana: p }, replaceUrl: true });
  }

  /** flechas izquierda/derecha entre pestañas (patrón ARIA de pestañas) */
  alTeclearPestana(ev: KeyboardEvent, i: number): void {
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    ev.preventDefault();
    const sig = PESTANAS[(i + d + PESTANAS.length) % PESTANAS.length];
    this.ir(sig.id);
    setTimeout(() => document.getElementById('pestana-' + sig.id)?.focus());
  }

  saving          = signal(false);
  uploadingAvatar = signal(false);
  successMsg      = signal<string | null>(null);
  errorMsg        = signal<string | null>(null);

  avatarUrl = signal<string | null>(
    this.session.profile()?.avatar_url ?? null
  );

  activeSections = signal<Set<ProfileSection>>(new Set());

  isEditing(section: ProfileSection): boolean {
    return this.activeSections().has(section);
  }

  toggleSection(section: ProfileSection): void {
    const current = new Set(this.activeSections());

    if (current.has(section)) {
      current.delete(section);
      this.disableSectionFields(section);
      if (section === 'personal') this.resetPersonalFields();
      if (section === 'password') this.passwordForm.reset();
    } else {
      current.add(section);
      this.enableSectionFields(section);
    }

    this.activeSections.set(current);
    this.successMsg.set(null);
    this.errorMsg.set(null);
  }

  private enableSectionFields(section: ProfileSection): void {
    for (const field of SECTION_FIELDS[section]) {
      if (section === 'password') {
        this.passwordForm.get(field)?.enable();
      } else {
        this.form.get(field)?.enable();
      }
    }
  }

  private disableSectionFields(section: ProfileSection): void {
    for (const field of SECTION_FIELDS[section]) {
      if (section === 'password') {
        this.passwordForm.get(field)?.disable();
      } else {
        this.form.get(field)?.disable();
      }
    }
  }

  private resetPersonalFields(): void {
    const p = this.session.profile();
    this.form.patchValue({
      full_name: p?.full_name ?? '',
      phone:     p?.phone ?? '',
    });
  }

  form = this.fb.group({
    full_name: [
      this.session.profile()?.full_name ?? '',
      [Validators.required, Validators.minLength(3)],
    ],
    phone: [this.session.profile()?.phone ?? ''],
  });

  passwordForm = this.fb.group({
    newPassword:     ['', [Validators.required, Validators.minLength(6)]],
    confirmPassword: ['', Validators.required],
  });

  get fullName()        { return this.form.get('full_name')!; }
  get phone()           { return this.form.get('phone')!; }
  get newPassword()     { return this.passwordForm.get('newPassword')!; }
  get confirmPassword() { return this.passwordForm.get('confirmPassword')!; }

  get passwordMismatch(): boolean {
    return (
      this.passwordForm.touched &&
      this.newPassword.value !== this.confirmPassword.value
    );
  }

  ngOnInit(): void {
    // Deshabilitar todos los campos al inicio — ninguna sección activa
    this.form.disable();
    this.passwordForm.disable();

    // Sincronizar avatar en caso de que el perfil cargue después del constructor
    const avatarFromSession = this.session.profile()?.avatar_url ?? null;
    if (avatarFromSession && !this.avatarUrl()) {
      this.avatarUrl.set(avatarFromSession);
    }
  }

  async onAvatarChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    // Preview inmediato con base64
    const reader = new FileReader();
    reader.onload = e => this.avatarUrl.set(e.target?.result as string);
    reader.readAsDataURL(file);

    this.uploadingAvatar.set(true);
    this.errorMsg.set(null);

    const result = await this.profile.updateAvatar(file);
    this.uploadingAvatar.set(false);

    if (!result.success) {
      this.avatarUrl.set(this.session.profile()?.avatar_url ?? null);
      this.errorMsg.set(result.error ?? 'Error al subir la foto');
      return;
    }

    const freshUrl = result.data?.avatar_url
      ? `${result.data.avatar_url}?t=${Date.now()}`
      : this.session.profile()?.avatar_url ?? null;

    this.avatarUrl.set(freshUrl);
    this.successMsg.set('Foto actualizada correctamente');
    void this.juego.sincronizar();   // la primera foto da el logro «Con cara propia»
    setTimeout(() => this.successMsg.set(null), 3000);
  }

  async onSaveProfile(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.errorMsg.set(null);
    this.successMsg.set(null);

    const result = await this.profile.update({
      full_name: this.fullName.value!,
      phone:     this.phone.value ?? '',
    });

    this.saving.set(false);

    if (!result.success) {
      this.errorMsg.set(result.error ?? 'Error al guardar');
      return;
    }

    // Cerrar sección tras guardar
    this.toggleSection('personal');
    this.successMsg.set('Perfil actualizado correctamente');
    void this.juego.sincronizar();   // el teléfono da el logro «Estamos en contacto»
    setTimeout(() => this.successMsg.set(null), 3000);
  }

  async onChangePassword(): Promise<void> {
    if (this.passwordForm.invalid || this.passwordMismatch) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.errorMsg.set(null);

    const result = await this.auth.resetPassword(this.newPassword.value!);
    this.saving.set(false);

    if (!result.success) {
      this.errorMsg.set(result.error ?? 'Error al cambiar la contraseña');
      return;
    }

    // Cerrar sección tras guardar
    this.toggleSection('password');
    this.successMsg.set('Contraseña actualizada correctamente');
    setTimeout(() => this.successMsg.set(null), 3000);
  }

  async logout(): Promise<void> {
    await this.auth.logout();
  }
}