import { Component, OnInit, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { JuegoService } from '../../../../core/services/juego.service';
import { AdminService } from '../../services/admin.service';
import { Profile } from '../../../../core/models/profile.model';
import { Logro, NivelLogro, POBLACIONES } from '../../../../core/models/juego.model';
import { InsigniaComponent } from '../../../../shared/components/insignia/insignia.component';

interface FilaRanking { user_id: string; nombre: string | null; audiencia: string; dane: string | null; dependencia: string | null; puntos: number; }
interface ResumenPoblacion { respondieron: number | null; grupos: { grupo: string; personas: number | null }[]; }

/**
 * /admin/juego: catálogo de logros (activar y ajustar puntos), puntos manuales, clasificación e
 * indicadores de participación (audiencias, equidad de género y población, solo agregada).
 */
@Component({
  selector: 'app-admin-juego',
  standalone: true,
  imports: [RouterModule, InsigniaComponent],
  templateUrl: './admin-juego.component.html',
  styleUrl: './admin-juego.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class AdminJuegoComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly juego    = inject(JuegoService);
  private readonly admin    = inject(AdminService);

  readonly cargando  = signal(true);
  readonly logros    = signal<Logro[]>([]);
  readonly ranking   = signal<FilaRanking[]>([]);
  readonly usuarios  = signal<Profile[]>([]);
  readonly poblacion = signal<ResumenPoblacion | null>(null);
  readonly filtroAud = signal('');
  readonly mensaje   = signal<{ ok: boolean; texto: string } | null>(null);
  /** copia editable de los niveles de cada logro */
  readonly borrador  = signal<Record<string, NivelLogro[]>>({});

  // puntos manuales
  readonly mUsuario = signal('');
  readonly mPuntos  = signal(10);
  readonly mMotivo  = signal('');

  readonly indicadores = computed(() => {
    const u = this.usuarios().filter(p => p.role !== 'admin');
    const conSexo = u.filter(p => p.sexo === 'mujer' || p.sexo === 'hombre');
    const mujeres = conSexo.filter(p => p.sexo === 'mujer').length;
    return {
      total: u.length,
      completos: u.filter(p => p.registro_completo).length,
      ciudadanos: u.filter(p => p.audiencia === 'ciudadano').length,
      empresas: u.filter(p => p.audiencia === 'empresa').length,
      funcionarios: u.filter(p => p.audiencia === 'funcionario').length,
      pctMujeres: conSexo.length ? Math.round(100 * mujeres / conSexo.length) : null,
      declararon: conSexo.length,
    };
  });

  readonly nombrePoblacion = new Map<string, string>([
    ...POBLACIONES.map(p => [p.v, p.t] as [string, string]),
    ['ninguna', 'Ninguno'],
    ['prefiero_no_decir', 'Prefiere no responder'],
  ]);

  async ngOnInit(): Promise<void> {
    const [l, u, pob] = await Promise.all([
      this.supabase.from('logros').select('*').order('orden'),
      this.admin.getUsers(),
      this.supabase.rpc('resumen_poblacion', { p_dane: null }),
    ]);
    this.logros.set((l.data ?? []) as Logro[]);
    this.borrador.set(Object.fromEntries(this.logros().map(x => [x.codigo, x.niveles.map(n => ({ ...n }))])));
    this.usuarios.set(u);
    this.poblacion.set((pob.data ?? null) as ResumenPoblacion | null);
    await this.cargarRanking();
    this.cargando.set(false);
  }

  async cargarRanking(): Promise<void> {
    const { data } = await this.supabase.rpc('admin_ranking', { p_audiencia: this.filtroAud() || null, p_dane: null, p_limite: 50 });
    this.ranking.set((data ?? []) as FilaRanking[]);
  }

  async filtrarRanking(aud: string): Promise<void> {
    this.filtroAud.set(aud);
    await this.cargarRanking();
  }

  editarNivel(codigo: string, i: number, campo: 'n' | 'puntos', valor: string): void {
    this.borrador.update(b => {
      const niveles = (b[codigo] ?? []).map(n => ({ ...n }));
      if (campo === 'n') niveles[i].n = valor.trim() === 'todas' ? 'todas' : Math.max(1, Number(valor) || 1);
      else niveles[i].puntos = Math.max(0, Math.round(Number(valor) || 0));
      return { ...b, [codigo]: niveles };
    });
  }

  cambiado(l: Logro): boolean {
    return JSON.stringify(l.niveles) !== JSON.stringify(this.borrador()[l.codigo]);
  }

  async guardarLogro(l: Logro): Promise<void> {
    const niveles = this.borrador()[l.codigo];
    const { error } = await this.supabase.from('logros').update({ niveles }).eq('codigo', l.codigo);
    if (error) { this.avisar(false, 'No se pudo guardar: ' + error.message); return; }
    this.logros.update(ls => ls.map(x => x.codigo === l.codigo ? { ...x, niveles } : x));
    this.juego.olvidarCatalogo();
    // un umbral más bajo puede dejar a gente que ya lo cumple: pagarle ahora
    const { data } = await this.supabase.rpc('admin_reevaluar_logro', { p_codigo: l.codigo });
    this.avisar(true, `«${l.nombre}» guardado.` + (data ? ` Se pagaron ${data} niveles pendientes.` : ''));
  }

  async alternarActivo(l: Logro): Promise<void> {
    const activo = !l.activo;
    const { error } = await this.supabase.from('logros').update({ activo }).eq('codigo', l.codigo);
    if (error) { this.avisar(false, 'No se pudo cambiar: ' + error.message); return; }
    this.logros.update(ls => ls.map(x => x.codigo === l.codigo ? { ...x, activo } : x));
    this.juego.olvidarCatalogo();
  }

  async otorgar(): Promise<void> {
    if (!this.mUsuario() || !this.mPuntos() || this.mMotivo().trim().length < 3) return;
    const { error } = await this.supabase.rpc('admin_otorgar_puntos', {
      p_user: this.mUsuario(), p_puntos: this.mPuntos(), p_motivo: this.mMotivo().trim(),
    });
    if (error) { this.avisar(false, 'No se pudo otorgar: ' + error.message); return; }
    this.avisar(true, 'Puntos registrados.');
    this.mMotivo.set('');
    await this.cargarRanking();
  }

  private avisar(ok: boolean, texto: string): void {
    this.mensaje.set({ ok, texto });
    setTimeout(() => this.mensaje.set(null), 5000);
  }

  textoRegla(l: Logro): string {
    const r = l.regla;
    switch (r.tipo) {
      case 'primera_vez': return `Primera vez: ${r.evento}${r.objeto ? ' / ' + r.objeto : ''}`;
      case 'contador':    return `Cuenta veces: ${r.evento}`;
      case 'distintos':   return `Distintos: ${r.evento}`;
      case 'racha':       return `Racha de días: ${r.evento}`;
      case 'compuesto':   return `Compuesto de ${r.logros?.length ?? 0} logros`;
      default:            return 'Manual';
    }
  }
}
