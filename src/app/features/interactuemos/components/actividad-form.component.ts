import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { ActividadBoletaComponent } from './actividad-boleta.component';
import {
  Actividad, ActividadesService, DatosActividad, EspacioPublico, LISTA_TIPOS, Modalidad, Propuesta, TIPOS, TipoActividad, Zona, planADatos,
} from '../services/actividades.service';
import { CAMPOS_PLAN, CampoPlan, NOMBRE_CAMPO, PlanCatalogoService, SIN_PLAN, SeleccionPlan } from '../services/plan-catalogo.service';

const MIN_TITULO = 5, MAX_TITULO = 140, MIN_DESC = 10, MAX_DESC = 4000;

/** «2026-12-13» y «09:00» del navegador → ISO; '' si falta algo */
function aIso(fecha: string, horaTxt: string): string {
  if (!fecha || !horaTxt) return '';
  const d = new Date(`${fecha}T${horaTxt}`);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}
const dos = (n: number) => String(n).padStart(2, '0');
const fechaLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
const horaLocal = (iso: string) => { const d = new Date(iso); return `${dos(d.getHours())}:${dos(d.getMinutes())}`; };
const esHttps = (u: string) => /^https:\/\/\S+\.\S+/.test(u);

/**
 * Formulario para publicar o editar una actividad de una secretaría: qué es, cuándo, dónde (un espacio
 * público del catálogo, una dirección o en línea), los datos de servicio (público, cupos, costo, inscripción,
 * contacto) y, si se quiere, con qué parte del plan de desarrollo se relaciona. Muestra la boleta en vivo.
 */
@Component({
  selector: 'app-actividad-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [ActividadBoletaComponent],
  styleUrls: ['../interactuemos.styles.scss'],
  template: `
<form class="af ix-form" novalidate (submit)="guardar($event)" [style.--c]="colorTipo()">
  <div class="af__cols">
    <div class="af__campos">
      <!-- 1 · qué -->
      <fieldset class="paso">
        <legend><b>1</b> ¿Qué actividad es?</legend>
        <div class="tipos" role="radiogroup" aria-label="Tipo de actividad">
          @for (t of tipos; track t) {
            <button type="button" role="radio" class="tipo" [class.on]="tipo() === t" [attr.aria-checked]="tipo() === t"
                    [style.--t]="info[t].c" (click)="tipo.set(t)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="info[t].d" /></svg>{{ info[t].n }}
            </button>
          }
        </div>
        <label class="campo">
          <span>Nombre de la actividad</span>
          <input type="text" [attr.maxlength]="maxTitulo" [value]="titulo()" (input)="titulo.set(val($event))"
                 placeholder="Ej.: Taller de huertas caseras en El Totumo" [attr.aria-invalid]="intento() && !tituloOk()" />
          <span class="campo__pie">
            @if (intento() && !tituloOk()) { <span class="err">Escribe al menos {{ minTitulo }} caracteres.</span> } @else { <span></span> }
            <span>{{ titulo().length }}/{{ maxTitulo }}</span>
          </span>
        </label>
        <label class="campo">
          <span>De qué se trata</span>
          <textarea rows="5" [attr.maxlength]="maxDesc" [value]="descripcion()" (input)="descripcion.set(val($event))"
                    placeholder="Qué se va a hacer, para qué sirve y qué se llevan quienes vengan" [attr.aria-invalid]="intento() && !descOk()"></textarea>
          <span class="campo__pie">
            @if (intento() && !descOk()) { <span class="err">Escribe al menos {{ minDesc }} caracteres.</span> } @else { <span></span> }
            <span>{{ descripcion().length }}/{{ maxDesc }}</span>
          </span>
        </label>
      </fieldset>

      <!-- 2 · cuándo -->
      <fieldset class="paso">
        <legend><b>2</b> ¿Cuándo?</legend>
        <div class="rejilla rejilla--3">
          <label class="campo">
            <span>Fecha</span>
            <input type="date" [value]="fecha()" [attr.min]="hoy" (input)="fecha.set(val($event))" [attr.aria-invalid]="intento() && !inicio()" />
          </label>
          <label class="campo">
            <span>Empieza</span>
            <input type="time" [value]="horaIni()" (input)="horaIni.set(val($event))" [attr.aria-invalid]="intento() && !inicio()" />
          </label>
          <label class="campo">
            <span>Termina <em>opcional</em></span>
            <input type="time" [value]="horaFin()" (input)="horaFin.set(val($event))" [attr.aria-invalid]="intento() && !finOk()" />
          </label>
        </div>
        <label class="check">
          <input type="checkbox" [checked]="variosDias()" (change)="variosDias.set(marcado($event))" />
          <span>Dura varios días</span>
        </label>
        @if (variosDias()) {
          <label class="campo campo--corto">
            <span>Último día</span>
            <input type="date" [value]="fechaFin()" [attr.min]="fecha() || hoy" (input)="fechaFin.set(val($event))" [attr.aria-invalid]="intento() && !finOk()" />
          </label>
        }
        @if (intento() && !inicio()) { <p class="err">Elige la fecha y la hora en que empieza.</p> }
        @else if (intento() && !finOk()) { <p class="err">La hora de cierre debe ser después de la de inicio.</p> }
      </fieldset>

      <!-- 3 · dónde -->
      <fieldset class="paso">
        <legend><b>3</b> ¿Dónde?</legend>
        <div class="segmentos" role="radiogroup" aria-label="Modalidad">
          @for (m of modalidades; track m.v) {
            <button type="button" role="radio" [class.on]="modalidad() === m.v" [attr.aria-checked]="modalidad() === m.v" (click)="modalidad.set(m.v)">{{ m.n }}</button>
          }
        </div>

        @if (modalidad() !== 'virtual') {
          <label class="campo">
            <span>Espacio público <em>busca en el catálogo o escribe uno nuevo</em></span>
            <input type="text" list="af-espacios" [value]="lugar()" (input)="elegirLugar(val($event))" maxlength="200"
                   placeholder="Ej.: Coliseo Metropolitano, Parque principal, placa del barrio…" [attr.aria-invalid]="intento() && !lugarOk()" />
            <datalist id="af-espacios">
              @for (e of espacios(); track e.nombre) { <option [value]="e.nombre">{{ e.tipo }}</option> }
            </datalist>
            @if (espacio(); as e) {
              <span class="encontrado">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                {{ e.tipo }} del mapa territorial{{ e.zona ? ' · ' + e.zona : '' }}: queda ubicada en el mapa.
              </span>
            }
          </label>
          <div class="rejilla">
            <label class="campo">
              <span>Dirección o referencia <em>opcional si eliges un espacio</em></span>
              <input type="text" [value]="direccion()" (input)="direccion.set(val($event))" maxlength="200" placeholder="Ej.: Carrera 16 # 11-37, frente a la iglesia" />
            </label>
            <label class="campo">
              <span>Barrio o vereda <em>opcional</em></span>
              <select [value]="zona()" (change)="zona.set(val($event))">
                <option value="">Sin indicar</option>
                <optgroup label="Barrios">
                  @for (z of barrios(); track z.codigo) { <option [value]="z.codigo" [selected]="z.codigo === zona()">{{ z.nombre }}</option> }
                </optgroup>
                <optgroup label="Veredas">
                  @for (z of veredas(); track z.codigo) { <option [value]="z.codigo" [selected]="z.codigo === zona()">{{ z.nombre }}</option> }
                </optgroup>
              </select>
            </label>
          </div>
          @if (intento() && !lugarOk()) { <p class="err">Indica el espacio o la dirección donde será.</p> }
        }
        @if (modalidad() !== 'presencial') {
          <label class="campo">
            <span>Enlace para conectarse</span>
            <input type="url" [value]="enlaceVirtual()" (input)="enlaceVirtual.set(val($event))" maxlength="300"
                   placeholder="https://meet.google.com/…" [attr.aria-invalid]="intento() && !virtualOk()" />
            @if (intento() && !virtualOk()) { <span class="err">Pega un enlace que empiece por https://</span> }
          </label>
        }
      </fieldset>

      <!-- 4 · datos para quien va -->
      <fieldset class="paso">
        <legend><b>4</b> Lo que hay que saber para ir</legend>
        <div class="rejilla">
          <label class="campo">
            <span>Dirigida a <em>opcional</em></span>
            <input type="text" [value]="publico()" (input)="publico.set(val($event))" maxlength="160" placeholder="Ej.: jóvenes de 14 a 28 años, toda la familia" />
          </label>
          <label class="campo">
            <span>Cupos <em>vacío = sin límite</em></span>
            <input type="number" min="1" max="100000" inputmode="numeric" [value]="cupos()" (input)="cupos.set(val($event))" placeholder="Ej.: 30" />
          </label>
        </div>
        <div class="rejilla">
          <div class="campo">
            <span>Costo</span>
            <div class="segmentos segmentos--peq" role="radiogroup" aria-label="Costo">
              <button type="button" role="radio" [class.on]="gratis()" [attr.aria-checked]="gratis()" (click)="gratis.set(true)">Gratis</button>
              <button type="button" role="radio" [class.on]="!gratis()" [attr.aria-checked]="!gratis()" (click)="gratis.set(false)">Tiene costo</button>
            </div>
            @if (!gratis()) {
              <input type="text" [value]="costo()" (input)="costo.set(val($event))" maxlength="80" placeholder="Ej.: $10.000 por persona" [attr.aria-invalid]="intento() && !costoOk()" />
            }
          </div>
          <label class="campo">
            <span>Contacto <em>opcional</em></span>
            <input type="text" [value]="contacto()" (input)="contacto.set(val($event))" maxlength="200" placeholder="Teléfono, WhatsApp o correo de la secretaría" />
          </label>
        </div>
        <label class="campo">
          <span>Cómo inscribirse <em>opcional</em></span>
          <input type="text" [value]="inscripcion()" (input)="inscripcion.set(val($event))" maxlength="300" placeholder="Ej.: llegar 15 minutos antes; inscripciones en la secretaría" />
        </label>
        <label class="campo">
          <span>Enlace de inscripción <em>opcional</em></span>
          <input type="url" [value]="inscripcionUrl()" (input)="inscripcionUrl.set(val($event))" maxlength="300" placeholder="https://forms.gle/…" [attr.aria-invalid]="intento() && !inscUrlOk()" />
          @if (intento() && !inscUrlOk()) { <span class="err">El enlace debe empezar por https://</span> }
        </label>
        <label class="campo">
          <span>Qué llevar o requisitos <em>opcional</em></span>
          <input type="text" [value]="requisitos()" (input)="requisitos.set(val($event))" maxlength="600" placeholder="Ej.: documento de identidad, ropa cómoda, hidratación" />
        </label>
      </fieldset>

      <!-- 5 · plan de desarrollo -->
      <fieldset class="paso plan-rel">
        <legend><b>5</b> ¿Con qué parte del plan de desarrollo se relaciona? <em>Opcional</em></legend>
        <p class="nota">Así la ciudadanía ve qué meta del plan se mueve con esta actividad. Cada lista se ajusta a lo ya elegido; un programa o un producto completan lo demás.</p>
        @if (!catalogo.datos()) {
          <p class="nota">Cargando el plan…</p>
        } @else {
          <div class="rejilla">
            @for (c of campos; track c) {
              <label class="campo" [class.ancho]="c === 'producto' || c === 'programa'">
                <span>{{ nombreCampo[c] }}</span>
                <select [value]="plan()[c]" (change)="elegirPlan(c, val($event))">
                  <option value="">{{ plan()[c] ? 'Quitar' : 'Cualquiera' }}</option>
                  @for (o of opciones()[c]; track o.id) { <option [value]="o.id" [selected]="o.id === plan()[c]">{{ o.nombre }}</option> }
                </select>
              </label>
            }
          </div>
          @if (hayPlan()) { <button type="button" class="limpiar" (click)="plan.set(sinPlan)">Quitar la relación con el plan</button> }
        }
      </fieldset>
    </div>

    <!-- vista previa: así se verá en el muro -->
    <aside class="af__previa" aria-label="Vista previa">
      <p class="af__previa-t">Así se verá en el muro</p>
      <app-actividad-boleta [actividad]="previa()" [enlace]="false" />
      <p class="nota">
        @if (editando()) { Si cambias la fecha o el lugar, avisamos a quienes marcaron «Me interesa». }
        @else if (propuesta()) { Al aprobarla se publica, se avisa a todas las personas con cuenta y {{ propuesta()!.autor_nombre }} recibe un aviso propio. }
        @else { Al publicarla, la verán en Interactuemos y les llegará un aviso a todas las personas con cuenta. }
      </p>
    </aside>
  </div>

  @if (errEnvio(); as e) { <p class="aviso-err" role="alert">{{ e }}</p> }
  <div class="acciones">
    <button type="button" class="btn btn--quieto" (click)="cancelar.emit()">Cancelar</button>
    <button type="submit" class="btn btn--pri" [disabled]="enviando()">
      {{ enviando() ? 'Guardando…' : (editando() ? 'Guardar cambios' : (propuesta() ? 'Aprobar, publicar y avisar' : 'Publicar y avisar')) }}
    </button>
  </div>
</form>
`,
  styles: [`
    .af { --c: #CF4F7A; --borde: var(--color-border-tertiary, #C8D9C0); --sup: var(--color-background-primary, #FCF9F6);
      --txt2: var(--color-text-secondary, #4A5A4D); --txt3: var(--color-text-tertiary, #6F8470); }
    .af__cols { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1.5rem; align-items: start; }
    .af__previa { position: sticky; top: 1rem; display: grid; gap: .6rem; }
    .af__previa-t { margin: 0; font-size: .78rem; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; color: var(--txt3, #6F8470); }
    @media (max-width: 899.98px) { .af__cols { grid-template-columns: 1fr; } .af__previa { position: static; order: -1; } }

    .paso { border: 0; padding: 0; margin: 0 0 1.6rem; min-width: 0; }
    .paso legend { display: flex; align-items: center; gap: .55rem; padding: 0; margin-bottom: .9rem;
      font-family: var(--font-heading); font-weight: 700; font-size: 1.05rem; }
    .paso legend b { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 4px 50% 50% 50%;
      background: var(--c); color: #fff; font-size: .85rem; font-family: inherit; }
    .paso legend em, .campo em { font-style: normal; font-weight: 500; font-size: .8rem; color: var(--txt3, #6F8470); margin-left: .3rem; }

    .tipos { display: flex; flex-wrap: wrap; gap: .45rem; margin-bottom: 1rem; }
    .tipo { --t: #6B7F6E; display: inline-flex; align-items: center; gap: .4rem; min-height: 40px; padding: .4rem .8rem;
      border-radius: 99px; border: 1px solid var(--borde); background: transparent; color: var(--txt2); font: inherit;
      font-size: .88rem; font-weight: 600; cursor: pointer; }
    .tipo svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .tipo:hover { border-color: var(--t); color: var(--t); }
    .tipo.on { background: var(--t); border-color: var(--t); color: #fff; }

    .rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1rem; }
    .rejilla--3 { grid-template-columns: 1.4fr 1fr 1fr; }
    .ancho { grid-column: 1 / -1; }
    .campo--corto { max-width: 260px; }
    @media (max-width: 599.98px) { .rejilla, .rejilla--3 { grid-template-columns: 1fr; } }

    .campo select { font: inherit; color: inherit; width: 100%; min-height: 44px; padding: .55rem .7rem; border-radius: 10px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); text-overflow: ellipsis; }
    .campo select:focus { outline: 2px solid var(--c); outline-offset: 1px; }
    .campo input[aria-invalid="true"], .campo textarea[aria-invalid="true"] { border-color: var(--color-text-danger, #C0392B); }

    .check { display: inline-flex; align-items: center; gap: .5rem; min-height: 44px; font-size: .92rem; cursor: pointer; margin-bottom: .5rem; }
    .check input { width: 18px; height: 18px; accent-color: var(--c); }

    .segmentos { display: inline-flex; padding: 3px; border-radius: 12px; background: var(--color-background-secondary, #F5F0EA);
      border: 1px solid var(--borde); margin-bottom: 1rem; }
    .segmentos button { min-height: 38px; padding: .3rem 1rem; border: 0; border-radius: 9px; background: transparent;
      font: inherit; font-weight: 600; font-size: .9rem; color: var(--txt2); cursor: pointer; }
    .segmentos button.on { background: var(--sup); color: var(--c); box-shadow: 0 1px 4px rgb(0 0 0 / .1); }
    .segmentos--peq { margin-bottom: .45rem; }

    .encontrado { display: inline-flex; gap: .35rem; align-items: center; font-size: .82rem; color: #3B7D22; }
    .encontrado svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.4; }
    p.err { margin: -.4rem 0 1rem; }

    .plan-rel > .nota { margin: -.4rem 0 .9rem; }
    .limpiar { background: none; border: 0; padding: 0; min-height: 36px; color: var(--txt2); font: inherit; font-size: .85rem;
      text-decoration: underline; cursor: pointer; }
  `],
})
export class ActividadFormComponent {
  readonly dependencia = input.required<{ id: string; nombre: string }>();
  /** si viene, se edita esa actividad */
  readonly actividad = input<Actividad | null>(null);
  /** si viene, se programa y publica esa propuesta ciudadana (aprobar_propuesta, 023) */
  readonly propuesta = input<Propuesta | null>(null);
  readonly guardada = output<string>();
  readonly cancelar = output<void>();

  private srv = inject(ActividadesService);
  readonly catalogo = inject(PlanCatalogoService);

  readonly tipos = LISTA_TIPOS;
  readonly info = TIPOS;
  readonly modalidades: { v: Modalidad; n: string }[] = [
    { v: 'presencial', n: 'Presencial' }, { v: 'virtual', n: 'En línea' }, { v: 'mixta', n: 'Las dos' },
  ];
  readonly hoy = fechaLocal(new Date().toISOString());
  readonly minTitulo = MIN_TITULO; readonly maxTitulo = MAX_TITULO;
  readonly minDesc = MIN_DESC; readonly maxDesc = MAX_DESC;

  // campos
  readonly tipo = signal<TipoActividad>('encuentro');
  readonly titulo = signal('');
  readonly descripcion = signal('');
  readonly fecha = signal('');
  readonly horaIni = signal('');
  readonly horaFin = signal('');
  readonly variosDias = signal(false);
  readonly fechaFin = signal('');
  readonly modalidad = signal<Modalidad>('presencial');
  readonly lugar = signal('');
  readonly direccion = signal('');
  readonly zona = signal('');
  readonly enlaceVirtual = signal('');
  readonly publico = signal('');
  readonly cupos = signal('');
  readonly gratis = signal(true);
  readonly costo = signal('');
  readonly contacto = signal('');
  readonly inscripcion = signal('');
  readonly inscripcionUrl = signal('');
  readonly requisitos = signal('');

  // catálogos
  readonly espacios = signal<EspacioPublico[]>([]);
  readonly zonas = signal<Zona[]>([]);
  readonly barrios = computed(() => this.zonas().filter(z => z.clase === 'barrio'));
  readonly veredas = computed(() => this.zonas().filter(z => z.clase !== 'barrio'));
  /** el espacio del catálogo que coincide con lo escrito (da las coordenadas) */
  readonly espacio = computed(() => {
    const n = this.lugar().trim().toLowerCase();
    return n ? this.espacios().find(e => e.nombre.toLowerCase() === n) ?? null : null;
  });

  // plan
  readonly campos = CAMPOS_PLAN;
  readonly nombreCampo = NOMBRE_CAMPO;
  readonly sinPlan = SIN_PLAN;
  readonly plan = signal<SeleccionPlan>(SIN_PLAN);
  readonly opciones = computed(() => this.catalogo.opciones(this.plan()));
  readonly hayPlan = computed(() => CAMPOS_PLAN.some(c => this.plan()[c]));

  // validación
  readonly intento = signal(false);
  readonly enviando = signal(false);
  readonly errEnvio = signal<string | null>(null);
  readonly editando = computed(() => !!this.actividad());
  readonly inicio = computed(() => aIso(this.fecha(), this.horaIni()));
  readonly fin = computed(() => {
    if (!this.horaFin()) return this.variosDias() && this.fechaFin() ? aIso(this.fechaFin(), '23:59') : '';
    return aIso(this.variosDias() && this.fechaFin() ? this.fechaFin() : this.fecha(), this.horaFin());
  });
  readonly tituloOk = computed(() => this.titulo().trim().length >= MIN_TITULO);
  readonly descOk = computed(() => this.descripcion().trim().length >= MIN_DESC);
  readonly finOk = computed(() => !this.fin() || !this.inicio() || this.fin() > this.inicio());
  readonly lugarOk = computed(() => this.modalidad() === 'virtual' || this.lugar().trim().length >= 2 || this.direccion().trim().length >= 3);
  readonly virtualOk = computed(() => this.modalidad() === 'presencial' || esHttps(this.enlaceVirtual().trim()));
  readonly inscUrlOk = computed(() => !this.inscripcionUrl().trim() || esHttps(this.inscripcionUrl().trim()));
  readonly costoOk = computed(() => this.gratis() || this.costo().trim().length > 0);
  readonly valido = computed(() => this.tituloOk() && this.descOk() && !!this.inicio() && this.finOk() && this.lugarOk()
    && this.virtualOk() && this.inscUrlOk() && this.costoOk());

  readonly colorTipo = computed(() => TIPOS[this.tipo()].c);

  constructor() {
    this.catalogo.cargar();
    this.srv.espacios().then(e => this.espacios.set(e));
    this.srv.zonas().then(z => this.zonas.set(z));
    // al editar, el formulario arranca con lo guardado
    effect(() => { const a = this.actividad(); if (a) untracked(() => this.llenar(a)); });
    effect(() => { const p = this.propuesta(); if (p) untracked(() => this.desdePropuesta(p)); });
  }

  private llenar(a: Actividad): void {
    this.tipo.set(a.tipo); this.titulo.set(a.titulo); this.descripcion.set(a.descripcion);
    this.fecha.set(fechaLocal(a.inicio)); this.horaIni.set(horaLocal(a.inicio));
    if (a.fin) {
      const otroDia = fechaLocal(a.fin) !== fechaLocal(a.inicio);
      this.variosDias.set(otroDia); if (otroDia) this.fechaFin.set(fechaLocal(a.fin));
      this.horaFin.set(horaLocal(a.fin));
    }
    this.modalidad.set(a.modalidad); this.lugar.set(a.lugar ?? ''); this.direccion.set(a.direccion ?? '');
    this.zona.set(a.zona ?? ''); this.enlaceVirtual.set(a.enlace_virtual ?? '');
    this.publico.set(a.publico ?? ''); this.cupos.set(a.cupos ? String(a.cupos) : '');
    this.gratis.set(!a.costo); this.costo.set(a.costo ?? ''); this.contacto.set(a.contacto ?? '');
    this.inscripcion.set(a.inscripcion ?? ''); this.inscripcionUrl.set(a.inscripcion_url ?? ''); this.requisitos.set(a.requisitos ?? '');
    this.plan.set({ sector: a.plan_sector ?? '', linea: a.plan_linea ?? '', programa: a.plan_programa ?? '', producto: a.plan_producto ?? '' });
  }

  /** arranca con lo que propuso la ciudadanía; fecha y hora quedan para que la secretaría las fije */
  private desdePropuesta(p: Propuesta): void {
    this.tipo.set(p.tipo); this.titulo.set(p.titulo); this.descripcion.set(p.descripcion);
    if (p.fecha_sugerida && p.fecha_sugerida >= this.hoy) this.fecha.set(p.fecha_sugerida);
    const hora: Record<string, string> = { manana: '09:00', tarde: '15:00', noche: '18:30' };
    if (p.franja_sugerida && hora[p.franja_sugerida]) this.horaIni.set(hora[p.franja_sugerida]);
    this.lugar.set(p.lugar_sugerido ?? ''); this.zona.set(p.zona ?? ''); this.publico.set(p.publico ?? '');
    this.plan.set({ sector: p.plan_sector ?? '', linea: p.plan_linea ?? '', programa: p.plan_programa ?? '', producto: p.plan_producto ?? '' });
  }

  val(e: Event): string { return (e.target as HTMLInputElement).value; }
  marcado(e: Event): boolean { return (e.target as HTMLInputElement).checked; }

  /** al elegir un espacio del catálogo se completan la dirección y la vereda si están vacías */
  elegirLugar(v: string): void {
    this.lugar.set(v);
    const e = this.espacio();
    if (!e) return;
    if (!this.direccion().trim() && e.direccion) this.direccion.set(e.direccion);
    if (!this.zona() && e.zona) {
      const z = this.zonas().find(x => x.nombre.toLowerCase() === e.zona!.toLowerCase());
      if (z) this.zona.set(z.codigo);
    }
  }

  elegirPlan(c: CampoPlan, id: string): void { this.plan.set(this.catalogo.ajustar({ ...this.plan(), [c]: id }, c)); }

  private datos(): DatosActividad {
    const presencial = this.modalidad() !== 'virtual';
    const e = presencial ? this.espacio() : null;
    const t = (s: string) => s.trim() || null;
    return {
      dane: this.srv.dane, dependencia: this.dependencia().id,
      titulo: this.titulo().trim(), descripcion: this.descripcion().trim(), tipo: this.tipo(),
      inicio: this.inicio(), fin: this.fin() || null, modalidad: this.modalidad(),
      lugar: presencial ? t(this.lugar()) : null, direccion: presencial ? t(this.direccion()) : null,
      zona: presencial ? (this.zona() || null) : null, lat: e?.lat ?? null, lng: e?.lng ?? null,
      enlace_virtual: this.modalidad() !== 'presencial' ? t(this.enlaceVirtual()) : null,
      publico: t(this.publico()), cupos: Number(this.cupos()) > 0 ? Math.round(Number(this.cupos())) : null,
      costo: this.gratis() ? null : t(this.costo()), contacto: t(this.contacto()),
      inscripcion: t(this.inscripcion()), inscripcion_url: t(this.inscripcionUrl()), requisitos: t(this.requisitos()),
      ...planADatos(this.plan()),
    };
  }

  /** la boleta en vivo, con lo que va escrito */
  readonly previa = computed<Actividad>(() => {
    const d = this.datos();
    const manana = new Date(Date.now() + 86400e3); manana.setHours(9, 0, 0, 0);
    return {
      ...d, id: this.actividad()?.id ?? 'previa', dependencia_nombre: this.dependencia().nombre, autor_nombre: '',
      titulo: d.titulo || 'Nombre de la actividad', descripcion: d.descripcion,
      inicio: d.inicio || manana.toISOString(),
      fin: d.fin && d.inicio && d.fin > d.inicio ? d.fin : null,
      lugar: d.lugar ?? (d.modalidad === 'virtual' ? null : 'Lugar por definir'),
      estado: 'publicada', interesados: this.actividad()?.interesados ?? 0, creado: '', actualizado: '',
    };
  });

  async guardar(ev: Event): Promise<void> {
    ev.preventDefault();
    this.intento.set(true);
    if (!this.valido() || this.enviando()) return;
    this.enviando.set(true); this.errEnvio.set(null);
    const prop = this.propuesta();
    const r = prop ? await this.srv.aprobar(prop.id, this.datos()) : await this.srv.guardar(this.actividad()?.id ?? null, this.datos());
    this.enviando.set(false);
    if (r.error || !r.id) { this.errEnvio.set(r.error ?? 'No pudimos guardar.'); return; }
    this.guardada.emit(r.id);
  }
}
