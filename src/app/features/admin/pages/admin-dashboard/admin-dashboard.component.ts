import { Component, OnInit, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AdminService, AdminStats } from '../../services/admin.service';
import { ContadorVisitasService, ResumenVisitas } from '../../../../core/services/contador-visitas.service';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class AdminDashboardComponent implements OnInit {
  private adminService = inject(AdminService);

  private contador = inject(ContadorVisitasService);

  stats   = signal<AdminStats | null>(null);
  visitas = signal<ResumenVisitas | null>(null);
  loading = signal(true);
  // Al entrar aquí como admin, este navegador ya quedó fuera del contador.
  excluido = signal(this.contador.excluido);

  // Barras de los últimos 30 días, en proporción al día con más visitantes.
  barras = computed(() => {
    const dias = this.visitas()?.porDia ?? [];
    const max = Math.max(1, ...dias.map(d => d.visitantes));
    return dias.map(d => ({ ...d, alto: Math.round((d.visitantes / max) * 100) }));
  });

  async ngOnInit(): Promise<void> {
    const [stats, visitas] = await Promise.all([this.adminService.getStats(), this.contador.resumen()]);
    this.stats.set(stats);
    this.visitas.set(visitas);
    this.excluido.set(this.contador.excluido);
    this.loading.set(false);
  }
}