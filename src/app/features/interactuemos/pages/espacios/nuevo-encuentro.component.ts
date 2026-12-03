import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { map } from 'rxjs/operators';
import { SessionService } from '../../../../core/services/session.service';
import { irAIngresar } from '../../services/foros.service';
import { CAMPOS_PLAN, CampoPlan, NOMBRE_CAMPO, PlanCatalogoService, SIN_PLAN, SeleccionPlan } from '../../services/plan-catalogo.service';
import { ActividadesService, TIPOS, TipoActividad, Zona, diaLargo, planADatos } from '../../services/actividades.service';
import {
  DatosEncuentro, ESTADOS_ENCUENTRO, Encuentro, EncuentrosService, Espacio, LISTA_TIPOS_ESPACIO, NORMAS, TIPOS_ENCUENTRO, TIPOS_ESPACIO,
  TipoEspacio, aIso, comoLlegar, deIso,
} from '../../services/encuentros.service';

const MIN_TITULO = 5, MAX_TITULO = 140, MIN_DESC = 10, MAX_DESC = 4000;
const HORAS_MIN = 72;

/**
 * Organizar un encuentro en un espacio público, en tres pasos: 1) el espacio (solo del catálogo),
 * 2) qué y cuándo, 3) las normas y la vista previa. Con ?editar=<id> corrige uno propio
 * (si estaba publicado y cambia fecha, lugar o cupos, vuelve a revisión).
 */
@Component({
  selector: 'app-nuevo-encuentro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" [style.--c]="'#7B5EA7'">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span>
      <a routerLink="/interactuemos/espacios">Interacción territorial</a><span aria-hidden="true">›</span>
      <span>{{ editando() ? 'Editar encuentro' : 'Organizar un encuentro' }}</span>
    </nav>

    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4M17 11a2.5 2.5 0 1 0 0-5M16.5 14.6c2.4.2 4 2 4.5 4.4"/></svg>
      </span>
      <div>
        <h1>{{ editando() ? 'Editar tu encuentro' : 'Organiza un encuentro' }}</h1>
        <p>Elige un espacio público, cuenta qué van a hacer y cuándo, y acepta las normas. Lo revisamos antes de publicarlo,
          normalmente en menos de 48 horas.</p>
      </div>
    </header>

    @if (!session.isLoggedIn()) {
      <section class="caja invita">
        <p>Para organizar un encuentro necesitas una cuenta: así te avisamos cuando lo revisemos y la gente sabe quién convoca.</p>
        <button type="button" class="btn btn--pri" (click)="ingresar()">Ingresar</button>
      </section>
    } @else if (errCarga()) {
      <p class="aviso-err" role="alert">{{ errCarga() }} <a routerLink="/interactuemos/espacios/mios">Ver mis encuentros</a></p>
    } @else if (enviado(); as ok) {
      <section class="caja enviada" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg>
        <div>
          <h2>{{ ok.titulo }}</h2>
          <p>{{ ok.texto }}</p>
          <div class="acciones acciones--izq">
            <a class="btn btn--pri" routerLink="/interactuemos/espacios/mios">Ver mis encuentros</a>
            <a class="btn btn--quieto" routerLink="/interactuemos/espacios">Volver a la agenda</a>
          </div>
        </div>
      </section>
    } @else {
      <ol class="pasos" aria-label="Pasos">
        @for (p of [1, 2, 3]; track p) {
          <li [class.on]="paso() === p" [class.hecho]="paso() > p" [attr.aria-current]="paso() === p ? 'step' : null">
            <b>{{ p }}</b>{{ ['El espacio', 'Qué y cuándo', 'Normas y envío'][p - 1] }}
          </li>
        }
      </ol>

      @if (original(); as o) {
        @if (o.estado === 'cambios' && o.revision_nota) {
          <p class="pedido"><b>Te pidieron estos cambios:</b> {{ o.revision_nota }}</p>
        }
        @if (o.estado === 'publicada') {
          <p class="pedido pedido--suave">Está publicado. Si cambias la fecha, la hora, el espacio o los cupos, vuelve a revisión y les avisamos a los inscritos. Los textos se pueden corregir sin eso.</p>
        }
      }

      <form class="caja" novalidate (submit)="siguiente($event)">
        <!-- 1 · el espacio -->
        @if (paso() === 1) {
          <h2 class="paso-t">¿Dónde será?</h2>
          <p class="nota">Solo espacios públicos del catálogo. ¿Falta uno? Escríbenos desde «Contacto» y lo sumamos.</p>
          <div class="busca">
            <input type="search" [value]="q()" (input)="q.set($any($event.target).value)" placeholder="Busca por nombre: placa, parque, coliseo…" aria-label="Buscar espacio" />
            <div class="chips" role="group" aria-label="Tipo de espacio">
              @for (t of tiposEsp; track t) {
                <button type="button" class="fchip" [style.--t]="infoEsp[t].c" [class.on]="fTipo() === t" (click)="fTipo.set(fTipo() === t ? '' : t)">{{ infoEsp[t].n }}</button>
              }
            </div>
          </div>
          <ul class="esp" role="radiogroup" aria-label="Espacio">
            @for (s of espaciosVisibles(); track s.id) {
              <li>
                <button type="button" role="radio" class="esp__op" [class.on]="espacio() === s.id" [attr.aria-checked]="espacio() === s.id"
                        [style.--t]="infoEsp[s.tipo].c" (click)="espacio.set(s.id)">
                  <span class="esp__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="infoEsp[s.tipo].d" /></svg></span>
                  <span class="esp__n">{{ s.nombre }}<small>{{ infoEsp[s.tipo].n }}@if (nombreZona(s.zona); as z) { · {{ z }} }@if (s.capacidad) { · hasta {{ s.capacidad }} personas }</small></span>
                </button>
              </li>
            } @empty {
              <li class="nota">No encontramos espacios con esa búsqueda.</li>
            }
          </ul>
          @if (intento() && !espacio()) { <p class="err">Elige un espacio.</p> }
          @if (espacioSel(); as s) {
            <p class="elegido">Elegiste <b>{{ s.nombre }}</b>. <a [href]="llegar(s)" target="_blank" rel="noopener">Verlo en el mapa ↗</a></p>
          }
        }

        <!-- 2 · qué y cuándo -->
        @if (paso() === 2) {
          <h2 class="paso-t">¿Qué van a hacer y cuándo?</h2>
          <div class="tipos" role="radiogroup" aria-label="Tipo de encuentro">
            @for (t of tipos; track t) {
              <button type="button" role="radio" class="tipo" [class.on]="tipo() === t" [attr.aria-checked]="tipo() === t" [style.--t]="info[t].c" (click)="tipo.set(t)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="info[t].d" /></svg>{{ info[t].n }}
              </button>
            }
          </div>
          <label class="campo">
            <span>Nombre del encuentro</span>
            <input type="text" [attr.maxlength]="maxTitulo" [value]="titulo()" (input)="titulo.set(val($event))"
                   placeholder="Ej.: Partido amistoso de los sábados" [attr.aria-invalid]="intento() && !tituloOk()" />
            <span class="campo__pie">
              @if (intento() && !tituloOk()) { <span class="err">Escribe al menos {{ minTitulo }} caracteres.</span> } @else { <span></span> }
              <span>{{ titulo().length }}/{{ maxTitulo }}</span>
            </span>
          </label>
          <label class="campo">
            <span>¿De qué se trata?</span>
            <textarea rows="5" [attr.maxlength]="maxDesc" [value]="descripcion()" (input)="descripcion.set(val($event))"
                      placeholder="Qué van a hacer, cómo es la dinámica, si hay que saber algo antes" [attr.aria-invalid]="intento() && !descOk()"></textarea>
            <span class="campo__pie">
              @if (intento() && !descOk()) { <span class="err">Escribe al menos {{ minDesc }} caracteres.</span> } @else { <span></span> }
              <span>{{ descripcion().length }}/{{ maxDesc }}</span>
            </span>
          </label>
          <div class="rejilla">
            <label class="campo">
              <span>Fecha</span>
              <input type="date" [value]="fecha()" [attr.min]="fechaMin" [attr.max]="fechaMax" (input)="fecha.set(val($event))" [attr.aria-invalid]="intento() && !fechaOk()" />
            </label>
            <div class="rejilla rejilla--2">
              <label class="campo">
                <span>Empieza</span>
                <input type="time" [value]="hora()" (input)="hora.set(val($event))" />
              </label>
              <label class="campo">
                <span>Termina <em class="nota">opcional</em></span>
                <input type="time" [value]="horaFin()" (input)="horaFin.set(val($event))" [attr.aria-invalid]="intento() && !finOk()" />
              </label>
            </div>
          </div>
          @if (intento() && !fechaOk()) { <p class="err">Elige una fecha y hora al menos 3 días (72 horas) después de ahora y como máximo a 90 días: así alcanzamos a revisarlo.</p> }
          @if (intento() && fechaOk() && !finOk()) { <p class="err">La hora de terminar tiene que ser después de la de empezar.</p> }
          <div class="rejilla">
            <label class="campo">
              <span>Cupos</span>
              <input type="number" min="2" [attr.max]="cupoMax()" inputmode="numeric" [value]="cupos()" (input)="cupos.set(val($event))" [attr.aria-invalid]="intento() && !cuposOk()" />
              <span class="nota">Entre 2 y {{ cupoMax() }}. Cuando se llenen, la gente se anota en lista de espera.</span>
              @if (intento() && !cuposOk()) { <span class="err">Revisa los cupos.</span> }
            </label>
            @if (!editando()) {
              <label class="campo">
                <span>¿Se repite?</span>
                <select [value]="repetir()" (change)="repetir.set(val($event))">
                  <option value="1">Solo esa fecha</option>
                  @for (n of [2, 3, 4, 5, 6]; track n) { <option [value]="n">Cada semana, {{ n }} veces</option> }
                </select>
                <span class="nota">Las fechas de la serie se revisan juntas.</span>
              </label>
            }
            <label class="campo">
              <span>Dirigido a <em class="nota">opcional</em></span>
              <input type="text" maxlength="160" [value]="publico()" (input)="publico.set(val($event))" placeholder="Ej.: todas las edades, principiantes" />
            </label>
            <label class="campo">
              <span>Qué llevar <em class="nota">opcional</em></span>
              <input type="text" maxlength="600" [value]="requisitos()" (input)="requisitos.set(val($event))" placeholder="Ej.: ropa cómoda, agua, balón si tienes" />
            </label>
          </div>
          <label class="campo">
            <span>Contacto público <em class="nota">opcional: lo verá cualquiera</em></span>
            <input type="text" maxlength="200" [value]="contacto()" (input)="contacto.set(val($event))" placeholder="Ej.: grupo de WhatsApp del barrio, o nada" />
          </label>

          <fieldset class="plan-rel">
            <legend>¿Se relaciona con el plan de desarrollo? <em class="nota">opcional</em></legend>
            @if (catalogo.datos()) {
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
            } @else { <p class="nota">Cargando el plan…</p> }
          </fieldset>
        }

        <!-- 3 · normas y envío -->
        @if (paso() === 3) {
          <h2 class="paso-t">Las normas de los encuentros</h2>
          <ul class="normas">
            @for (n of normas; track $index) { <li>{{ n }}</li> }
          </ul>
          @if (!mayorEdad()) {
            <label class="casilla">
              <input type="checkbox" [checked]="declaroEdad()" (change)="declaroEdad.set($any($event.target).checked)" />
              <span><b>Declaro que soy mayor de 18 años.</b> Solo lo preguntamos una vez.</span>
            </label>
            @if (intento() && !declaroEdad()) { <p class="err">Solo las personas mayores de edad pueden organizar encuentros.</p> }
          }
          <label class="casilla">
            <input type="checkbox" [checked]="aceptoNormas()" (change)="aceptoNormas.set($any($event.target).checked)" />
            <span><b>Acepto las normas</b> y respondo por lo que publico.</span>
          </label>
          @if (intento() && !aceptoNormas()) { <p class="err">Para enviarlo tienes que aceptar las normas.</p> }

          <h3 class="paso-sub">Así se verá</h3>
          <div class="previa" [style.--t]="info[tipo()].c">
            <span class="previa__eti">{{ info[tipo()].n }} · Organizado por vecinos</span>
            <b class="previa__t">{{ titulo() }}</b>
            <span>{{ cuandoTxt() }}@if (repetirN() > 1) { · cada semana, {{ repetirN() }} veces }</span>
            <span>{{ espacioSel()?.nombre }}</span>
            <span>Gratis · {{ cupos() }} cupos</span>
          </div>
        }

        @if (errEnvio(); as e) { <p class="aviso-err" role="alert">{{ e }}</p> }
        <div class="acciones">
          @if (paso() > 1) { <button type="button" class="btn btn--quieto" (click)="paso.set(paso() - 1); intento.set(false)">Atrás</button> }
          @else { <a class="btn btn--quieto" routerLink="/interactuemos/espacios">Cancelar</a> }
          <button type="submit" class="btn btn--pri" [disabled]="enviando()">
            {{ paso() < 3 ? 'Siguiente' : enviando() ? 'Enviando…' : (editando() ? 'Guardar cambios' : 'Enviar a revisión') }}
          </button>
        </div>
      </form>
    }
  </div>
</main>
`,
  styles: [`
    .pasos { list-style: none; display: flex; gap: .5rem; margin: 0 0 1.2rem; padding: 0; flex-wrap: wrap; }
    .pasos li { display: inline-flex; align-items: center; gap: .45rem; padding: .3rem .8rem .3rem .35rem; border-radius: 99px; font-size: .88rem;
      font-weight: 600; color: var(--txt3); background: var(--sup); border: 1px solid var(--borde); }
    .pasos b { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 4px 50% 50% 50%; background: var(--borde); color: var(--txt2); font-size: .8rem; }
    .pasos li.on { color: var(--txt); border-color: var(--c); }
    .pasos li.on b, .pasos li.hecho b { background: var(--c); color: #fff; }
    .paso-t { font-family: var(--font-heading); font-size: 1.15rem; margin: 0 0 .5rem; }
    .paso-sub { font-size: .8rem; text-transform: uppercase; letter-spacing: .08em; color: var(--txt3); margin: 1.4rem 0 .6rem; }
    .pedido { padding: .85rem 1rem; border-radius: 12px; margin: 0 0 1rem; background: color-mix(in srgb, #D35400 10%, transparent); line-height: 1.45; white-space: pre-line; }
    .pedido--suave { background: color-mix(in srgb, #D99A14 10%, transparent); }

    .busca { display: grid; gap: .6rem; margin: .8rem 0; }
    .busca input { font: inherit; color: inherit; width: 100%; box-sizing: border-box; min-height: 44px; padding: .6rem .85rem; border-radius: 10px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); }
    .chips { display: flex; gap: .45rem; flex-wrap: wrap; }
    .fchip { --t: var(--c); display: inline-flex; align-items: center; min-height: 36px; padding: .25rem .8rem; border-radius: 99px; border: 1px solid var(--borde);
      background: var(--sup); color: var(--txt2); font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; }
    .fchip.on { background: color-mix(in srgb, var(--t) 14%, var(--sup)); border-color: var(--t); color: color-mix(in srgb, var(--t) 80%, #000); }
    .esp { list-style: none; margin: 0; padding: 0; display: grid; gap: .45rem; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      max-height: 420px; overflow-y: auto; padding: 2px; }
    .esp__op { --t: var(--c); width: 100%; display: flex; gap: .65rem; align-items: center; text-align: left; padding: .55rem .7rem; min-height: 52px;
      border-radius: 12px; border: 1.5px solid var(--borde); background: var(--sup); color: inherit; font: inherit; cursor: pointer; }
    .esp__op:hover { border-color: var(--t); }
    .esp__op.on { border-color: var(--t); background: color-mix(in srgb, var(--t) 10%, var(--sup)); }
    .esp__ico { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 4px 50% 50% 50%;
      background: color-mix(in srgb, var(--t) 13%, transparent); color: var(--t); }
    .esp__ico svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .esp__n { display: grid; font-weight: 600; font-size: .92rem; line-height: 1.3; }
    .esp__n small { font-weight: 500; font-size: .78rem; color: var(--txt3); }
    .elegido { margin: .9rem 0 0; }
    .elegido a { color: var(--c); font-weight: 700; }

    .tipos { display: flex; flex-wrap: wrap; gap: .45rem; margin: .6rem 0 1rem; }
    .tipo { --t: #6B7F6E; display: inline-flex; align-items: center; gap: .4rem; min-height: 40px; padding: .4rem .8rem; border-radius: 99px;
      border: 1px solid var(--borde); background: transparent; color: var(--txt2); font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; }
    .tipo svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .tipo:hover { border-color: var(--t); color: var(--t); }
    .tipo.on { background: var(--t); border-color: var(--t); color: #fff; }
    .rejilla { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1rem; }
    .rejilla--2 { gap: 0 .7rem; }
    .ancho { grid-column: 1 / -1; }
    @media (max-width: 599.98px) { .rejilla:not(.rejilla--2) { grid-template-columns: 1fr; } }
    .campo select { font: inherit; color: inherit; width: 100%; min-height: 44px; padding: .55rem .7rem; border-radius: 10px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); }
    .campo em, legend em { font-style: normal; font-weight: 500; }
    .plan-rel { border: 0; padding: 0; margin: .6rem 0 0; min-width: 0; }
    .plan-rel legend { font-weight: 700; font-size: .9rem; margin-bottom: .6rem; padding: 0; }

    .normas { margin: .4rem 0 1.2rem; padding-left: 1.2rem; display: grid; gap: .45rem; line-height: 1.45; color: var(--txt2); }
    .casilla { display: flex; gap: .7rem; align-items: flex-start; padding: .8rem .9rem; margin-bottom: .6rem; border-radius: 12px;
      border: 1px solid var(--borde); background: var(--color-background-secondary, #F5F0EA); cursor: pointer; line-height: 1.45; }
    .casilla input { flex: none; width: 22px; height: 22px; margin: 0; accent-color: var(--c); }
    .previa { --t: var(--c); display: grid; gap: .25rem; padding: 1rem 1.1rem; border-radius: 14px; border-left: 5px solid var(--t);
      background: color-mix(in srgb, var(--t) 7%, var(--sup)); }
    .previa__eti { font-size: .74rem; font-weight: 800; text-transform: uppercase; letter-spacing: .07em; color: var(--t); }
    .previa__t { font-family: var(--font-heading); font-size: 1.15rem; }
    .previa span:first-letter { text-transform: uppercase; }

    .enviada { display: flex; gap: 1rem; align-items: flex-start; }
    .enviada > svg { flex: none; width: 40px; height: 40px; fill: none; stroke: var(--c); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .enviada h2 { font-family: var(--font-heading); margin: 0 0 .35rem; font-size: 1.2rem; }
    .enviada p { margin: 0 0 .9rem; color: var(--txt2); }
    .acciones--izq { justify-content: flex-start; }
  `],
})
export class NuevoEncuentroComponent {
  readonly session = inject(SessionService);
  private srv = inject(EncuentrosService);
  private act = inject(ActividadesService);
  private router = inject(Router);
  private ruta = inject(ActivatedRoute);
  readonly catalogo = inject(PlanCatalogoService);

  readonly editarId = toSignal(this.ruta.queryParamMap.pipe(map(q => q.get('editar'))), { initialValue: null });
  readonly editando = computed(() => !!this.editarId());

  readonly tipos = TIPOS_ENCUENTRO;
  readonly info = TIPOS;
  readonly tiposEsp = LISTA_TIPOS_ESPACIO;
  readonly infoEsp = TIPOS_ESPACIO;
  readonly normas = NORMAS;
  readonly campos = CAMPOS_PLAN;
  readonly nombreCampo = NOMBRE_CAMPO;
  readonly minTitulo = MIN_TITULO; readonly maxTitulo = MAX_TITULO;
  readonly minDesc = MIN_DESC; readonly maxDesc = MAX_DESC;
  readonly fechaMin = fechaLocal(new Date(Date.now() + HORAS_MIN * 3600e3));
  readonly fechaMax = fechaLocal(new Date(Date.now() + 90 * 86400e3));

  readonly espacios = signal<Espacio[]>([]);
  readonly zonas = signal<Zona[]>([]);
  readonly original = signal<Encuentro | null>(null);
  readonly mayorEdad = signal(false);
  readonly errCarga = signal<string | null>(null);

  readonly paso = signal(1);
  readonly q = signal('');
  readonly fTipo = signal<TipoEspacio | ''>('');
  readonly espacio = signal('');
  readonly tipo = signal<TipoActividad>('encuentro');
  readonly titulo = signal('');
  readonly descripcion = signal('');
  readonly fecha = signal('');
  readonly hora = signal('08:00');
  readonly horaFin = signal('');
  readonly cupos = signal('20');
  readonly repetir = signal('1');
  readonly publico = signal('');
  readonly requisitos = signal('');
  readonly contacto = signal('');
  readonly plan = signal<SeleccionPlan>(SIN_PLAN);
  readonly opciones = computed(() => this.catalogo.opciones(this.plan()));
  readonly declaroEdad = signal(false);
  readonly aceptoNormas = signal(false);

  readonly intento = signal(false);
  readonly enviando = signal(false);
  readonly errEnvio = signal<string | null>(null);
  readonly enviado = signal<{ titulo: string; texto: string } | null>(null);

  readonly espacioSel = computed(() => this.espacios().find(s => s.id === this.espacio()) ?? null);
  readonly espaciosVisibles = computed(() => {
    const q = sinTildes(this.q().trim()), t = this.fTipo();
    return this.espacios().filter(s => (s.activo || s.id === this.espacio()) && (!t || s.tipo === t) && (!q || sinTildes(s.nombre).includes(q)));
  });
  readonly cupoMax = computed(() => this.espacioSel()?.capacidad ?? 200);
  readonly repetirN = computed(() => Number(this.repetir()) || 1);

  readonly tituloOk = computed(() => this.titulo().trim().length >= MIN_TITULO);
  readonly descOk = computed(() => this.descripcion().trim().length >= MIN_DESC);
  private readonly inicioIso = computed(() => (this.fecha() && this.hora() ? aIso(this.fecha(), this.hora()) : null));
  readonly fechaOk = computed(() => {
    const i = this.inicioIso(); if (!i) return false;
    const o = this.original();
    if (o && o.inicio === i) return true;                // sin cambiar la fecha no se vuelve a exigir el plazo
    const ms = Date.parse(i) - Date.now();
    return ms >= HORAS_MIN * 3600e3 && ms <= 90 * 86400e3;
  });
  readonly finOk = computed(() => !this.horaFin() || this.horaFin() > this.hora());
  readonly cuposOk = computed(() => { const n = Number(this.cupos()); return Number.isInteger(n) && n >= 2 && n <= this.cupoMax(); });
  readonly cuandoTxt = computed(() => (this.inicioIso() ? `${diaLargo(this.inicioIso()!)}, ${this.hora()}${this.horaFin() ? ' – ' + this.horaFin() : ''}` : ''));

  constructor() {
    this.catalogo.cargar();
    this.srv.espacios().then(e => this.espacios.set(e)).catch(() => this.errCarga.set('No pudimos cargar los espacios. Recarga la página.'));
    this.act.zonas().then(z => this.zonas.set(z));
    effect(() => {
      const u = this.session.user()?.id, id = this.editarId();
      untracked(() => { if (u) this.preparar(u, id); });
    });
  }

  private async preparar(usuario: string, id: string | null): Promise<void> {
    this.mayorEdad.set(await this.srv.mayorEdadDeclarado(usuario));
    if (!id) { this.original.set(null); return; }
    const e = await this.srv.encuentro(id, true).catch(() => null);
    if (!e || e.autor !== usuario) { this.errCarga.set('No encontramos ese encuentro entre los tuyos.'); return; }
    if (!['en_revision', 'cambios', 'publicada'].includes(e.estado)) {
      this.errCarga.set(`Este encuentro está «${ESTADOS_ENCUENTRO[e.estado].n.toLowerCase()}» y ya no se puede editar.`); return;
    }
    this.original.set(e);
    const ini = deIso(e.inicio);
    this.espacio.set(e.espacio ?? ''); this.tipo.set(e.tipo); this.titulo.set(e.titulo); this.descripcion.set(e.descripcion);
    this.fecha.set(ini.fecha); this.hora.set(ini.hora); this.horaFin.set(e.fin ? deIso(e.fin).hora : '');
    this.cupos.set(String(e.cupos ?? 20)); this.publico.set(e.publico ?? ''); this.requisitos.set(e.requisitos ?? '');
    this.contacto.set(e.contacto ?? '');
    this.plan.set({ sector: e.plan_sector ?? '', linea: e.plan_linea ?? '', programa: e.plan_programa ?? '', producto: e.plan_producto ?? '' } as SeleccionPlan);
    this.aceptoNormas.set(true);
  }

  val(e: Event): string { return (e.target as HTMLInputElement).value; }
  ingresar(): void { irAIngresar(this.router); }
  elegirPlan(c: CampoPlan, id: string): void { this.plan.set(this.catalogo.ajustar({ ...this.plan(), [c]: id }, c)); }
  nombreZona(z: string | null): string { return z ? this.zonas().find(x => x.codigo === z)?.nombre ?? '' : ''; }
  llegar(s: Espacio): string { return comoLlegar(s.lat, s.lng); }

  async siguiente(ev: Event): Promise<void> {
    ev.preventDefault();
    this.intento.set(true);
    this.errEnvio.set(null);
    if (this.paso() === 1) {
      if (!this.espacio()) return;
      this.paso.set(2); this.intento.set(false); return;
    }
    if (this.paso() === 2) {
      if (!this.tituloOk() || !this.descOk() || !this.fechaOk() || !this.finOk() || !this.cuposOk()) return;
      this.paso.set(3); this.intento.set(false); return;
    }
    if ((!this.mayorEdad() && !this.declaroEdad()) || !this.aceptoNormas() || this.enviando()) return;
    await this.enviar();
  }

  private async enviar(): Promise<void> {
    this.enviando.set(true);
    if (!this.mayorEdad()) {
      const e = await this.srv.declararMayorEdad();
      if (e) { this.enviando.set(false); this.errEnvio.set(e); return; }
      this.mayorEdad.set(true);
    }
    const t = (s: string) => s.trim() || null;
    const datos: DatosEncuentro = {
      espacio: this.espacio(), titulo: this.titulo().trim(), descripcion: this.descripcion().trim(), tipo: this.tipo(),
      inicio: this.inicioIso()!, fin: this.horaFin() ? aIso(this.fecha(), this.horaFin()) : null,
      cupos: Number(this.cupos()), publico: t(this.publico()), requisitos: t(this.requisitos()), contacto: t(this.contacto()),
      ...planADatos(this.plan()),
    };
    const o = this.original();
    if (o) {
      // si no tocó la hora de inicio, se manda tal cual (evita diferencias de segundos)
      if (deIso(o.inicio).fecha === this.fecha() && deIso(o.inicio).hora === this.hora()) datos.inicio = o.inicio;
      const r = await this.srv.editar(o.id, datos);
      this.enviando.set(false);
      if (r.error) { this.errEnvio.set(r.error); return; }
      this.enviado.set(r.estado === 'en_revision'
        ? { titulo: 'Cambios enviados a revisión', texto: o.estado === 'publicada'
            ? 'Como cambiaste la fecha, el lugar o los cupos, lo revisamos de nuevo. Les avisamos a los inscritos.'
            : 'Te avisamos en cuanto lo revisemos, normalmente en menos de 48 horas.' }
        : { titulo: 'Cambios guardados', texto: 'Ya se ven en la ficha del encuentro.' });
      return;
    }
    datos.repetir = this.repetirN();
    datos.acepto_normas = true;
    const r = await this.srv.crear(datos);
    this.enviando.set(false);
    if (r.error) { this.errEnvio.set(r.error); return; }
    this.enviado.set({
      titulo: '¡Listo! Tu encuentro está en revisión',
      texto: 'Te avisamos en cuanto lo aprobemos, normalmente en menos de 48 horas. Mientras tanto no aparece en la agenda pública.',
    });
  }
}

function fechaLocal(d: Date): string { return d.toLocaleDateString('en-CA'); }
function sinTildes(s: string): string { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
