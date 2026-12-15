import { Component, OnInit, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { JuegoService } from '../../../../core/services/juego.service';
import { AdminService } from '../../services/admin.service';
import { Aporte, ESTADOS_APORTE, EstadoAporte, Referencia, TIPOS_APORTE, TipoAporte } from '../../../../core/models/juego.model';

/**
 * /admin/aportes: bandeja de aportes de la ciudadanía, por línea, sector, zona y estado.
 * Marcar «Útil» le da puntos al autor (admin_revisar_aporte → evento aporte_util).
 */
@Component({
  selector: 'app-admin-aportes',
  standalone: true,
  imports: [DatePipe, RouterModule],
  templateUrl: './admin-aportes.component.html',
  styleUrl: './admin-aportes.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class AdminAportesComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly juego    = inject(JuegoService);
  private readonly admin    = inject(AdminService);

  readonly estadosTxt = ESTADOS_APORTE;
  readonly estadosLista = Object.keys(ESTADOS_APORTE) as EstadoAporte[];
  readonly tipos = TIPOS_APORTE;

  readonly cargando = signal(true);
  readonly aportes  = signal<Aporte[]>([]);
  readonly lineas   = signal<Referencia[]>([]);
  readonly autores  = signal<Map<string, string>>(new Map());
  private readonly nombres = signal<Map<string, string>>(new Map());

  readonly fEstado = signal<EstadoAporte | ''>('recibido');
  readonly fLinea  = signal('');
  readonly fTipo   = signal<TipoAporte | ''>('');
  readonly respuestas = signal<Record<string, string | undefined>>({});
  readonly guardando  = signal<string | null>(null);

  readonly filtrados = computed(() => this.aportes().filter(a =>
    (!this.fEstado() || a.estado === this.fEstado())
    && (!this.fLinea() || a.linea === this.fLinea())
    && (!this.fTipo() || a.tipo === this.fTipo())));

  readonly porEstado = computed(() => {
    // Partial: un estado sin aportes no tiene clave (la plantilla lo muestra como 0 con ?? 0)
    const c: Partial<Record<string, number>> = {};
    for (const a of this.aportes()) c[a.estado] = (c[a.estado] ?? 0) + 1;
    return c;
  });

  /** aportes por línea estratégica, para ver de un vistazo dónde se concentran */
  readonly porLinea = computed(() => {
    const total = Math.max(1, this.aportes().length);
    return this.lineas().map(l => {
      const n = this.aportes().filter(a => a.linea === l.codigo).length;
      return { l, n, pct: Math.round(100 * n / total) };
    });
  });

  async ngOnInit(): Promise<void> {
    const vacio: Referencia[] = [];
    const [a, usuarios, lineas, sectores, programas, zonas] = await Promise.all([
      this.supabase.from('aportes').select('*').order('creado', { ascending: false }),
      this.admin.getUsers(),
      this.juego.referencias('linea').catch(() => vacio),
      this.juego.referencias('sector').catch(() => vacio),
      this.juego.referencias('programa').catch(() => vacio),
      this.juego.referencias('zona').catch(() => vacio),
    ]);
    const lista = (a.data ?? []) as Aporte[];
    this.aportes.set(lista);
    this.lineas.set(lineas);
    this.autores.set(new Map(usuarios.map(u => [u.id, u.full_name || 'Sin nombre'])));
    this.nombres.set(new Map([...lineas, ...sectores, ...programas, ...zonas].map(r => [`${r.tipo}:${r.codigo}`, r.nombre])));
    this.respuestas.set(Object.fromEntries(lista.map(x => [x.id, x.respuesta ?? ''])));
    this.cargando.set(false);
  }

  nombre(tipo: string, codigo: string | null): string {
    return codigo ? this.nombres().get(`${tipo}:${codigo}`) ?? codigo : '';
  }

  tipoTexto(t: TipoAporte): string {
    return this.tipos.find(x => x.v === t)?.t ?? t;
  }

  escribir(id: string, texto: string): void {
    this.respuestas.update(r => ({ ...r, [id]: texto }));
  }

  async revisar(a: Aporte, estado: EstadoAporte): Promise<void> {
    this.guardando.set(a.id);
    const respuesta = (this.respuestas()[a.id] ?? '').trim();
    const { error } = await this.supabase.rpc('admin_revisar_aporte', {
      p_id: a.id, p_estado: estado, p_respuesta: respuesta || null,
    });
    this.guardando.set(null);
    if (error) { alert('No se pudo guardar: ' + error.message); return; }
    this.aportes.update(l => l.map(x => x.id === a.id
      ? { ...x, estado, respuesta: respuesta || x.respuesta, respondido_en: respuesta ? new Date().toISOString() : x.respondido_en }
      : x));
  }
}
