import { Component, OnInit, ViewEncapsulation, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { AdminService } from '../../services/admin.service';
import { Profile, UserRole } from '../../../../core/models/profile.model';
import { Referencia } from '../../../../core/models/juego.model';
import { JuegoService } from '../../../../core/services/juego.service';
import { SupabaseService } from '../../../../core/services/supabase.service';

@Component({
  selector: 'app-users-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './users-list.component.html',
  styleUrl: './users-list.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class UsersListComponent implements OnInit {
  private adminService = inject(AdminService);
  private juego        = inject(JuegoService);
  private supabase     = inject(SupabaseService);

  /** dependencias del piloto, para asignar la de cada funcionario */
  dependencias = signal<Referencia[]>([]);

  users      = signal<Profile[]>([]);
  loading    = signal(true);
  searchText = signal('');
  roleFilter = signal<UserRole | 'all'>('all');

  filtered = computed(() => {
    const text = this.searchText().toLowerCase().trim();
    const role = this.roleFilter();

    return this.users().filter(u => {
      const matchesRole = role === 'all' || u.role === role;
      const matchesText = !text ||
        u.full_name?.toLowerCase().includes(text) ||
        u.phone?.toLowerCase().includes(text);
      return matchesRole && matchesText;
    });
  });

  async ngOnInit(): Promise<void> {
    this.users.set(await this.adminService.getUsers());
    this.juego.referencias('dependencia').then(d => this.dependencias.set([...d].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))).catch(() => {});
    this.loading.set(false);
  }

  async onRoleChange(user: Profile, newRole: UserRole): Promise<void> {
    const ok = await this.adminService.updateUserRole(user.id, newRole);
    if (ok) {
      this.users.update(users =>
        users.map(u => u.id === user.id ? { ...u, role: newRole } : u)
      );
    }
  }

  // Solo un admin cambia la dependencia de un funcionario (trigger proteger_perfil_juego, 013).
  async onDependenciaChange(user: Profile, dependencia: string): Promise<void> {
    const cambios = { dependencia: dependencia || null, dane: '05308' };
    const { error } = await this.supabase.from('profiles').update(cambios).eq('id', user.id);
    if (!error) this.users.update(us => us.map(u => u.id === user.id ? { ...u, ...cambios } : u));
  }

  roleBadgeClass(role: string): string {
    const map: Record<string, string> = {
      admin:       'badge--admin',
      funcionario: 'badge--success',
      user:     'badge--client',
    };
    return map[role] ?? '';
  }
}