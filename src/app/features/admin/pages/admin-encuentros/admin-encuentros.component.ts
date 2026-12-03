import { Component, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ActividadesService, TIPOS, Zona, diaLargo, franja } from '../../../interactuemos/services/actividades.service';
import {
  EncuentrosService, Espacio, LISTA_TIPOS_ESPACIO, MOTIVOS_REPORTE, Pendiente, TIPOS_ESPACIO, comoLlegar,
} from '../../../interactuemos/services/encuentros.service';

type Decision = 'aprobar' | 'cambios' | 'rechazar';

/**
 * /admin/encuentros: bandeja de revisión de los encuentros que organiza la ciudadanía en los espacios públicos
 * (025), ordenados por la fecha del encuentro, con choques de agenda e historial de quien organiza.
 * Pestaña «Espacios»: el catálogo (024), para sumar o corregir espacios sin migración.
 */
@Component({
  selector: 'app-admin-encuentros',
  standalone: true,
  imports: [DatePipe, RouterModule],
  styleUrl: './admin-encuentros.component.scss',
  encapsulation: ViewEncapsulation.None,
  template: `
<div class="admin-page ae">
  <div class="admin-page__header">
    <h1 class="admin-page__title">Encuentros en espacios públicos</h1>
    <a routerLink="/admin/dashboard" class="btn-back">Volver</a>
  </div>

  <div class="ae__tabs" role="tablist">
    <button type="button" role="tab" [attr.aria-selected]="tab() === 'revision'" [class.is-on]="tab() === 'revision'" (click)="tab.set('revision')">
      Por revisar <span>{{ pendientes().length }}</span>
    </button>
    <button type="button" role="tab" [attr.aria-selected]="tab() === 'espacios'" [class.is-on]="tab() === 'espacios'" (click)="tab.set('espacios')">
      Espacios <span>{{ espacios().length }}</span>
    </button>
  </div>

  @if (error()) { <p class="ae__err" role="alert">{{ error() }}</p> }

  @if (cargando()) {
    <div class="admin-loading"><span class="spinner"></span></div>
  } @else if (tab() === 'revision') {
    <p class="ae__ayuda">Ordenados por la fecha del encuentro: los más próximos primero. Lo que llega a su fecha sin aprobarse vence solo.
      Al aprobar se avisa al organizador y a quienes siguen el espacio o la zona.</p>
    <ul class="ae__lista">
      @for (p of pendientes(); track p.id) {
        <li class="ae__item" [class.is-oculta]="p.estado === 'oculta'">
          <div class="ae__cab">
            <span class="ae__tipo" [style.color]="tipo(p).c">{{ tipo(p).n }}</span>
            @if (p.estado === 'oculta') { <span class="ae__sello ae__sello--malo">Oculto por {{ p.reportes.length }} reportes</span> }
            @if (p.fechas_serie > 1) { <span class="ae__sello">Serie de {{ p.fechas_serie }} semanas</span> }
            <b>{{ p.autor_nombre }}</b>
            <time [attr.datetime]="p.creado">enviado {{ p.creado | date:'d MMM, h:mm a' }}</time>
          </div>
          <h2 class="ae__t"><a [routerLink]="['/interactuemos/actividades', p.id]" target="_blank">{{ p.titulo }}</a></h2>
          <p class="ae__cuando"><b>{{ dia(p.inicio) }}, {{ horas(p) }}</b> · {{ p.espacio_nombre }} ({{ infoEsp[p.espacio_tipo].n }})
            · {{ p.cupos }} cupos · <a [href]="llegar(p)" target="_blank" rel="noopener">mapa ↗</a></p>
          <p class="ae__txt">{{ p.descripcion }}</p>
          @if (p.publico || p.requisitos || p.contacto) {
            <p class="ae__extra">
              @if (p.publico) { <span><b>Para:</b> {{ p.publico }}</span> }
              @if (p.requisitos) { <span><b>Llevar:</b> {{ p.requisitos }}</span> }
              @if (p.contacto) { <span><b>Contacto público:</b> {{ p.contacto }}</span> }
            </p>
          }

          <div class="ae__info">
            <div>
              <h3>Choques en el espacio</h3>
              @if (p.choques.length) {
                <ul>
                  @for (c of p.choques; track c.id) {
                    <li><b>{{ dia(c.inicio) }}, {{ horas(c) }}</b> · {{ c.titulo }} · {{ c.organiza === 'ciudadania' ? 'vecinos' : c.dependencia_nombre }} ({{ estadoChoque(c.estado) }})</li>
                  }
                </ul>
              } @else { <p>Sin choques: el espacio está libre a esa hora.</p> }
            </div>
            <div>
              <h3>Quien organiza</h3>
              <p>{{ p.historial.aprobados }} aprobados · {{ p.historial.rechazados }} rechazados · {{ p.historial.reportes }} reportes recibidos</p>
              <p>{{ p.historial.mayor_edad ? 'Declaró ser mayor de edad el ' + (p.historial.mayor_edad | date:'d MMM y') : 'Sin declaración de mayoría de edad' }}</p>
            </div>
            @if (p.reportes.length) {
              <div>
                <h3>Reportes</h3>
                <ul>
                  @for (r of p.reportes; track $index) { <li>{{ motivos[r.motivo] }}@if (r.detalle) { : «{{ r.detalle }}» }</li> }
                </ul>
              </div>
            }
          </div>

          @if (p.estado === 'oculta') {
            <div class="ae__acc">
              <button type="button" (click)="republicar(p)" [disabled]="guardando() === p.id">Volver a publicar</button>
              <span class="ae__ayuda">Si no corresponde, déjalo oculto o cancélalo desde su ficha.</span>
            </div>
          } @else {
            <textarea class="field-input ae__nota" rows="2" maxlength="1000"
                      placeholder="Nota para quien organiza (obligatoria para pedir cambios o rechazar, mínimo 10 caracteres)"
                      [value]="notas()[p.id] || ''" (input)="escribir(p.id, $any($event.target).value)"
                      [attr.aria-label]="'Nota para ' + p.autor_nombre"></textarea>
            <div class="ae__acc">
              @if (p.fechas_serie > 1) {
                <label class="ae__serie"><input type="checkbox" [checked]="serie()[p.id] !== false" (change)="marcarSerie(p.id, $any($event.target).checked)" />
                  Aplicar a las {{ p.fechas_serie }} fechas</label>
              }
              <button type="button" (click)="decidir(p, 'rechazar')" [disabled]="guardando() === p.id">Rechazar</button>
              <button type="button" (click)="decidir(p, 'cambios')" [disabled]="guardando() === p.id">Pedir cambios</button>
              <button type="button" class="ae__ok" (click)="decidir(p, 'aprobar')" [disabled]="guardando() === p.id">Aprobar y publicar</button>
            </div>
          }
        </li>
      } @empty {
        <li class="admin-table__empty">No hay encuentros por revisar.</li>
      }
    </ul>
  } @else {
    <!-- catálogo de espacios -->
    <p class="ae__ayuda">Solo los espacios de esta lista se pueden elegir para un encuentro. El identificador no se cambia después
      (minúsculas, números y guiones). La dependencia queda lista para cuando la revisión se delegue a las secretarías.</p>
    <form class="ae__form" (submit)="guardarEspacio($event)">
      <h2>{{ editandoEsp() ? 'Editar «' + form().nombre + '»' : 'Agregar un espacio' }}</h2>
      <div class="ae__grid">
        <label>Identificador<input class="field-input" [value]="form().id" [readOnly]="editandoEsp()" (input)="campo('id', $any($event.target).value)" placeholder="placa-la-ceiba" /></label>
        <label>Nombre<input class="field-input" [value]="form().nombre" (input)="campo('nombre', $any($event.target).value)" /></label>
        <label>Tipo
          <select class="filter-select" [value]="form().tipo" (change)="campo('tipo', $any($event.target).value)">
            @for (t of tiposEsp; track t) { <option [value]="t" [selected]="form().tipo === t">{{ infoEsp[t].n }}</option> }
          </select>
        </label>
        <label>Barrio o vereda
          <select class="filter-select" (change)="campo('zona', $any($event.target).value)">
            <option value="">Sin indicar</option>
            @for (z of zonas(); track z.codigo) { <option [value]="z.codigo" [selected]="form().zona === z.codigo">{{ z.nombre }} ({{ z.clase }})</option> }
          </select>
        </label>
        <label>Dirección<input class="field-input" [value]="form().direccion ?? ''" (input)="campo('direccion', $any($event.target).value)" /></label>
        <label>Latitud<input class="field-input" type="number" step="0.000001" [value]="form().lat" (input)="campo('lat', +$any($event.target).value)" /></label>
        <label>Longitud<input class="field-input" type="number" step="0.000001" [value]="form().lng" (input)="campo('lng', +$any($event.target).value)" /></label>
        <label>Capacidad (opcional)<input class="field-input" type="number" min="2" [value]="form().capacidad ?? ''" (input)="campo('capacidad', $any($event.target).value ? +$any($event.target).value : null)" /></label>
        <label>Dependencia
          <select class="filter-select" (change)="campo('dependencia', $any($event.target).value)">
            <option value="">Sin asignar</option>
            @for (d of dependencias(); track d.id) { <option [value]="d.id" [selected]="form().dependencia === d.id">{{ d.nombre }}</option> }
          </select>
        </label>
        <label class="ae__check"><input type="checkbox" [checked]="form().activo" (change)="campo('activo', $any($event.target).checked)" /> Activo</label>
      </div>
      <div class="ae__acc">
        @if (editandoEsp()) { <button type="button" (click)="nuevoEspacio()">Cancelar</button> }
        <button type="submit" class="ae__ok" [disabled]="guardando() === 'espacio'">{{ editandoEsp() ? 'Guardar cambios' : 'Agregar espacio' }}</button>
      </div>
    </form>

    <div class="admin-table-wrapper">
      <table class="admin-table">
        <thead><tr><th>Espacio</th><th>Tipo</th><th>Zona</th><th>Capacidad</th><th>Dependencia</th><th></th></tr></thead>
        <tbody>
          @for (s of espacios(); track s.id) {
            <tr [class.ae__inactivo]="!s.activo">
              <td><b>{{ s.nombre }}</b><br /><small>{{ s.id }}</small></td>
              <td>{{ infoEsp[s.tipo].n }}</td>
              <td>{{ nombreZona(s.zona) }}</td>
              <td>{{ s.capacidad ?? '—' }}</td>
              <td>{{ s.dependencia ?? '—' }}</td>
              <td><button type="button" class="ae__mini" (click)="editarEspacio(s)">Editar</button></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  }
</div>
`,
})
export class AdminEncuentrosComponent {
  private srv = inject(EncuentrosService);
  private act = inject(ActividadesService);

  readonly tab = signal<'revision' | 'espacios'>('revision');
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly pendientes = signal<Pendiente[]>([]);
  readonly espacios = signal<Espacio[]>([]);
  readonly zonas = signal<Zona[]>([]);
  readonly dependencias = signal<{ id: string; nombre: string }[]>([]);
  readonly notas = signal<Record<string, string>>({});
  readonly serie = signal<Record<string, boolean>>({});
  readonly guardando = signal<string | null>(null);

  readonly tiposEsp = LISTA_TIPOS_ESPACIO;
  readonly infoEsp = TIPOS_ESPACIO;
  readonly motivos = MOTIVOS_REPORTE;
  readonly dia = diaLargo;
  readonly horas = franja;

  private readonly vacio: Espacio = { id: '', dane: '05308', nombre: '', tipo: 'deportivo', zona: null, direccion: null, lat: 6.3773, lng: -75.4464, capacidad: null, dependencia: 'inder', activo: true };
  readonly form = signal<Espacio>({ ...this.vacio });
  readonly editandoEsp = computed(() => this.espacios().some(s => s.id === this.form().id) && this.form().id !== '');

  constructor() {
    this.cargar();
    this.act.zonas().then(z => this.zonas.set(z));
    this.act.dependencias().then(d => this.dependencias.set(d));
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const [p, e] = await Promise.all([this.srv.bandeja(), this.srv.espacios()]);
      this.pendientes.set(p); this.espacios.set(e);
    } catch (e) {
      this.error.set('No pudimos cargar la bandeja. ¿Ya corriste las migraciones 024 y 025 en el SQL Editor?');
      console.error(e);
    } finally { this.cargando.set(false); }
  }

  tipo(p: Pendiente) { return TIPOS[p.tipo] ?? TIPOS.otra; }
  llegar(p: Pendiente): string { return comoLlegar(p.lat ?? 0, p.lng ?? 0); }
  nombreZona(z: string | null): string { return z ? this.zonas().find(x => x.codigo === z)?.nombre ?? z : '—'; }
  estadoChoque(e: string): string { return ({ publicada: 'publicada', en_revision: 'en revisión', cambios: 'con cambios pedidos' } as Record<string, string>)[e] ?? e; }
  escribir(id: string, t: string): void { this.notas.set({ ...this.notas(), [id]: t }); }
  marcarSerie(id: string, v: boolean): void { this.serie.set({ ...this.serie(), [id]: v }); }

  async decidir(p: Pendiente, d: Decision): Promise<void> {
    const nota = (this.notas()[p.id] ?? '').trim() || null;
    if (d !== 'aprobar' && (nota?.length ?? 0) < 10) { this.error.set('Para pedir cambios o rechazar, escribe una nota de al menos 10 caracteres.'); return; }
    this.error.set(null); this.guardando.set(p.id);
    const r = await this.srv.revisar(p.id, d, nota, this.serie()[p.id] !== false);
    this.guardando.set(null);
    if (r.error) { this.error.set(r.error); return; }
    this.pendientes.set(this.pendientes().filter(x => x.id !== p.id));
  }

  async republicar(p: Pendiente): Promise<void> {
    this.guardando.set(p.id);
    const e = await this.srv.republicar(p.id);
    this.guardando.set(null);
    if (e) { this.error.set(e); return; }
    this.pendientes.set(this.pendientes().filter(x => x.id !== p.id));
  }

  // ── catálogo ──
  campo<K extends keyof Espacio>(k: K, v: Espacio[K]): void { this.form.set({ ...this.form(), [k]: v === '' ? null : v } as Espacio); }
  editarEspacio(s: Espacio): void { this.form.set({ ...s }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  nuevoEspacio(): void { this.form.set({ ...this.vacio }); }

  async guardarEspacio(ev: Event): Promise<void> {
    ev.preventDefault();
    const f = this.form();
    if (!f.nombre?.trim() || !f.id) { this.error.set('Falta el identificador o el nombre.'); return; }
    this.error.set(null); this.guardando.set('espacio');
    const e = await this.srv.guardarEspacio(f);
    this.guardando.set(null);
    if (e) { this.error.set(e); return; }
    this.espacios.set(await this.srv.espacios());
    this.nuevoEspacio();
  }
}
