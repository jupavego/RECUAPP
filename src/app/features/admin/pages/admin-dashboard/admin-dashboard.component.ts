import { Component, OnInit, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AdminService, AdminStats } from '../../services/admin.service';
import { ContadorVisitasService, ResumenVisitas } from '../../../../core/services/contador-visitas.service';
import { EstadoMensaje, MOTIVOS, Mensaje, MensajesService } from '../../../../core/services/mensajes.service';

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
  private mensajesSrv = inject(MensajesService);

  /** mensajes de la ciudadanía a las secretarías; null si no se pudieron leer */
  mensajes = signal<Mensaje[] | null>(null);
  nuevos = computed(() => (this.mensajes() ?? []).filter(m => m.estado === 'nuevo').length);
  private nombresMotivo = new Map(MOTIVOS.map(m => [m.k, m.n]));

  stats   = signal<AdminStats | null>(null);
  visitas = signal<ResumenVisitas | null>(null);
  loading = signal(true);
  // Al entrar aquí como admin, este navegador ya quedó fuera del contador.
  excluido = signal(this.contador.excluido);

  // Barras de los últimos 30 días, en proporción al día con más visitantes.
  // Los días sin visitas quedan como una marca tenue en la base, no como barra.
  barras = computed(() => {
    const dias = this.visitas()?.porDia ?? [];
    const max = Math.max(1, ...dias.map(d => d.visitantes));
    return dias.map((d, i) => ({
      ...d,
      alto: Math.round((d.visitantes / max) * 100),
      fecha: i === dias.length - 1 ? 'hoy' : fechaCorta(d.dia),
    }));
  });

  // Fechas bajo el eje: el primer día, el del medio y hoy.
  ejeFechas = computed(() => {
    const b = this.barras();
    return b.length ? [b[0].fecha, b[Math.floor(b.length / 2)].fecha, b[b.length - 1].fecha] : [];
  });

  async ngOnInit(): Promise<void> {
    const [stats, visitas, mensajes] = await Promise.all([this.adminService.getStats(), this.contador.resumen(), this.mensajesSrv.listar()]);
    this.stats.set(stats);
    this.visitas.set(visitas);
    this.mensajes.set(mensajes);
    this.excluido.set(this.contador.excluido);
    this.loading.set(false);
  }

  motivo(k: string): string { return this.nombresMotivo.get(k as never) ?? k; }

  fecha(iso: string): string {
    return new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  async marcar(m: Mensaje, estado: EstadoMensaje): Promise<void> {
    if (await this.mensajesSrv.marcar(m.id, estado)) {
      this.mensajes.update(l => (l ?? []).map(x => x.id === m.id ? { ...x, estado } : x));
    }
  }
}

/** '2026-11-03' → '3 nov' (sin pasar por zona horaria) */
function fechaCorta(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${meses[m - 1]}`;
}
