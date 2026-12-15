import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ForoResumen, ForosService, Hilo, Respuesta, haceCuanto } from '../../services/foros.service';
import { Actividad, ActividadesService } from '../../services/actividades.service';
import { ActividadBoletaComponent } from '../../components/actividad-boleta.component';
import { Encuentro, EncuentrosService } from '../../services/encuentros.service';

type Modulo = 'foros' | 'actividades' | 'territorial' | 'mercado';

/**
 * Portada de «Interactuemos»: la casa de los módulos para participar. Cada módulo es una tarjeta con una
 * muestra de lo que tiene adentro; al tocarla se abre un panel debajo para ver qué hay sin salir de la
 * portada (por defecto, Foros). Lo próximo y las conversaciones también se abren en su sitio.
 * Los módulos nuevos se suman aquí y al menú desplegable.
 */
@Component({
  selector: 'app-interactuemos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, ActividadBoletaComponent],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" id="ix-inicio">
  <div class="ix__marco ix__marco--ancho">
    <header class="cab2">
      <div>
        <h1>Interactuemos</h1>
        <p>Aquí Girardota conversa y se encuentra. Baja con el scroll para recorrer todo lo que hay, o toca una tarjeta para ir directo a su sección. Leer es libre; para participar solo necesitas una cuenta.</p>
      </div>
      <dl class="pulso" aria-label="Pulso de Girardota">
        <div><dt>conversaciones</dt><dd>{{ conversaciones() }}</dd></div>
        <div><dt>{{ proximas().length === 1 ? 'próxima actividad' : 'próximas actividades' }}</dt><dd>{{ proximas().length }}</dd></div>
        <div><dt>{{ agenda().length === 1 ? 'encuentro' : 'encuentros' }}</dt><dd>{{ agenda().length }}</dd></div>
      </dl>
    </header>

    <!-- las tarjetas de cada módulo: tocarlas abre su panel -->
    <div class="puertas" role="group" aria-label="Módulos">
      <button type="button" class="puerta" style="--c:#CF4F7A" [attr.aria-current]="abierto() === 'foros' ? 'true' : null" aria-controls="sec-foros" (click)="alternar('foros')">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg></span>
          <span><span class="puerta__t">Foros</span><span class="puerta__s">{{ foros().length }} foros · {{ respuestas() }} {{ respuestas() === 1 ? 'respuesta' : 'respuestas' }}</span></span>
        </span>
        <span class="prev">
          @if (recientes()[0]; as h) { <em>Lo último</em><b>{{ h.titulo }}</b> } @else { <em>Foros</em><b>Opina, propone y conversa con tus vecinos y con la alcaldía.</b> }
        </span>
        <span class="puerta__pie"><span><b>{{ conversaciones() }}</b> {{ conversaciones() === 1 ? 'conversación' : 'conversaciones' }}</span><span class="ver">{{ abierto() === 'foros' ? 'Estás aquí' : 'Ver abajo' }} <i aria-hidden="true">↓</i></span></span>
      </button>

      <button type="button" class="puerta" style="--c:#D35400" [attr.aria-current]="abierto() === 'actividades' ? 'true' : null" aria-controls="sec-actividades" (click)="alternar('actividades')">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9.5 15l1.8 1.8 3.7-3.6"/></svg></span>
          <span><span class="puerta__t">Actividades</span><span class="puerta__s">{{ secretarias() }} {{ secretarias() === 1 ? 'secretaría convoca' : 'secretarías convocan' }}</span></span>
        </span>
        <span class="prev">
          @if (proximas()[0]; as a) { <em>Lo próximo</em><b>{{ a.titulo }}</b> } @else { <em>Cartelera</em><b>Talleres, jornadas y encuentros que abren las secretarías.</b> }
        </span>
        <span class="puerta__pie"><span><b>{{ proximas().length }}</b> {{ proximas().length === 1 ? 'próxima' : 'próximas' }}</span><span class="ver">{{ abierto() === 'actividades' ? 'Estás aquí' : 'Ver abajo' }} <i aria-hidden="true">↓</i></span></span>
      </button>

      <button type="button" class="puerta" style="--c:#7B5EA7" [attr.aria-current]="abierto() === 'territorial' ? 'true' : null" aria-controls="sec-territorial" (click)="alternar('territorial')">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 22v-7M7 15h10l-5-12zM3 22h18"/></svg></span>
          <span><span class="puerta__t">Interacción territorial</span><span class="puerta__s">Encuentros de vecinos</span></span>
        </span>
        <span class="prev">
          @if (agenda()[0]; as e) { <em>Lo próximo</em><b>{{ e.titulo }}</b> } @else { <em>Aún sin encuentros</em><b>Sé el primero en organizar uno en tu cancha o parque.</b> }
        </span>
        <span class="puerta__pie"><span><b>{{ agenda().length }}</b> {{ agenda().length === 1 ? 'próximo' : 'próximos' }}</span><span class="ver">{{ abierto() === 'territorial' ? 'Estás aquí' : 'Ver abajo' }} <i aria-hidden="true">↓</i></span></span>
      </button>

      <button type="button" class="puerta puerta--dev" style="--c:#B7791F" [attr.aria-current]="abierto() === 'mercado' ? 'true' : null" aria-controls="sec-mercado" (click)="alternar('mercado')">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 9l1.5-5h15L21 9a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0z"/><path d="M5 12v8h14v-8M10 20v-4h4v4"/></svg></span>
          <span><span class="puerta__t">Mercado Local <span class="puerta__dev">En desarrollo</span></span><span class="puerta__s">Productores y emprendedores</span></span>
        </span>
        <span class="prev"><em>Próximamente</em><b>Que los vecinos compren cerca de casa.</b></span>
        <span class="puerta__pie"><span></span><span class="ver">{{ abierto() === 'mercado' ? 'Estás aquí' : 'Ver abajo' }} <i aria-hidden="true">↓</i></span></span>
      </button>
    </div>

    <!-- el resto de Interactuemos, en una sola página: se baja con el scroll -->
    <section class="bloque" id="sec-foros" style="--c:#CF4F7A" aria-labelledby="t-foros">
      <header class="bloque__cab">
        <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg></span>
        <div><h2 id="t-foros">Foros</h2><p>Opina, propone y conversa con tus vecinos y con la alcaldía.</p></div>
        <a class="bloque__ir" routerLink="/interactuemos/foros">Entrar a los foros →</a>
      </header>
      @if (cargando()) { <p class="cargando" aria-live="polite">Cargando los foros…</p> } @else {
        <div class="pgrid">
          @for (f of foros(); track f.id) {
            <a class="pitem" [routerLink]="['/interactuemos', f.id]" [style.--k]="f.color">
              <b>{{ f.nombre }}</b>
              <small>{{ f.conversaciones }} {{ f.conversaciones === 1 ? 'conversación' : 'conversaciones' }} · {{ f.respuestas }} {{ f.respuestas === 1 ? 'respuesta' : 'respuestas' }}</small>
              <span>{{ f.descripcion }}</span>
            </a>
          }
        </div>
        <h3 class="sub">Se está conversando</h3>
        @if (foros().length > 1) {
          <div class="fil" role="group" aria-label="Filtrar por foro">
            <button type="button" [class.on]="!filtro()" (click)="filtro.set(null)">Todos</button>
            @for (f of foros(); track f.id) { <button type="button" [class.on]="filtro() === f.id" (click)="filtro.set(f.id)">{{ f.nombre }}</button> }
          </div>
        }
        @if (visibles().length) {
          <ul class="hilos">
            @for (h of visibles(); track h.id) {
              <li class="hilo2" [style.--c]="color(h.foro)" [class.is-abierto]="hiloAbierto() === h.id">
                <button type="button" class="hilo2__cab" [attr.aria-expanded]="hiloAbierto() === h.id" (click)="abrirHilo(h)">
                  <span class="hoja hoja--suave hoja--peq" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/></svg></span>
                  <span class="hilo-fila__cuerpo">
                    <span class="hilo-fila__t">{{ h.titulo }}</span>
                    <span class="hilo-fila__meta">
                      <span class="chip">{{ nombreForo(h.foro) }}</span>
                      <span [class.sin]="!h.respuestas">{{ h.respuestas ? h.respuestas + (h.respuestas === 1 ? ' respuesta' : ' respuestas') : 'Sé el primero en responder' }}</span>
                      <span>{{ hace(h.ultima_actividad) }}</span>
                    </span>
                  </span>
                  <i class="flecha" aria-hidden="true">▾</i>
                </button>
                @if (hiloAbierto() === h.id) {
                  <div class="det">
                    @if (h.cuerpo) { <p class="texto texto--corto">{{ h.cuerpo }}</p> }
                    @if (respuestasDe()[h.id]; as rs) {
                      @if (rs.length) {
                        <div class="rep"><span class="rep__av" aria-hidden="true">{{ ini(rs[0].autor_nombre) }}</span>
                          <div><small>{{ rs[0].autor_nombre }} · {{ hace(rs[0].creado) }}</small><p class="texto texto--corto">{{ rs[0].cuerpo }}</p></div></div>
                      } @else { <p class="peek__txt">Aún nadie ha respondido. Tu voz puede abrir la conversación.</p> }
                    } @else { <p class="peek__txt">Cargando…</p> }
                    <a class="abrir" [routerLink]="['/interactuemos', h.foro, h.id]">{{ h.respuestas ? 'Abrir la conversación completa →' : 'Responder →' }}</a>
                  </div>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="vacio">{{ filtro() ? 'Este foro aún no tiene conversaciones.' : 'Todavía no hay conversaciones.' }} <a routerLink="/interactuemos/foros">Abre la primera</a></p>
        }
      }
    </section>

    <section class="bloque" id="sec-actividades" style="--c:#D35400" aria-labelledby="t-act">
      <header class="bloque__cab">
        <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9.5 15l1.8 1.8 3.7-3.6"/></svg></span>
        <div><h2 id="t-act">Actividades</h2><p>Talleres, jornadas y encuentros que abren las secretarías. Marca «Me interesa» y no te los pierdas.</p></div>
        <a class="bloque__ir" routerLink="/interactuemos/actividades">Ver la cartelera →</a>
      </header>
      @if (cargando()) { <p class="cargando" aria-live="polite">Cargando la cartelera…</p> }
      @else if (proximas().length) {
        <ul class="lista lista--2">
          @for (a of proximas().slice(0, 6); track a.id) {
            <li class="item">
              <app-actividad-boleta [actividad]="a" [compacta]="true" />
              <button type="button" class="mas" [attr.aria-expanded]="actAbierta() === a.id" (click)="actAbierta.set(actAbierta() === a.id ? null : a.id)">
                {{ actAbierta() === a.id ? 'Ocultar detalle' : 'Ver detalle' }} <i aria-hidden="true">▾</i>
              </button>
              @if (actAbierta() === a.id) {
                <div class="det">
                  @if (a.descripcion) { <p class="texto">{{ a.descripcion }}</p> }
                  <p class="det__datos">
                    <span>{{ a.interesados }} {{ a.interesados === 1 ? 'persona interesada' : 'personas interesadas' }}</span>
                    @if (a.cupos) { <span>{{ a.cupos }} cupos</span> }
                    <span>{{ a.costo || 'Gratis' }}</span>
                  </p>
                  <a class="abrir" [routerLink]="['/interactuemos/actividades', a.id]">Abrir la actividad →</a>
                </div>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="vacio">Aún no hay actividades programadas. Cuando una secretaría publique una, te llegará un aviso.</p>
      }
    </section>

    <section class="bloque" id="sec-territorial" style="--c:#7B5EA7" aria-labelledby="t-terr">
      <header class="bloque__cab">
        <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 22v-7M7 15h10l-5-12zM3 22h18"/></svg></span>
        <div><h2 id="t-terr">Interacción territorial</h2><p>Encuentros que organizan los vecinos en canchas, parques y casas de cultura. Marca «Voy» u organiza el tuyo.</p></div>
        <a class="bloque__ir" routerLink="/interactuemos/espacios">Ver la agenda →</a>
      </header>
      @if (cargando()) { <p class="cargando" aria-live="polite">Cargando la agenda…</p> }
      @else if (agenda().length) {
        <ul class="lista lista--2">@for (e of agenda().slice(0, 6); track e.id) { <li><app-actividad-boleta [actividad]="comoActividad(e)" [compacta]="true" /></li> }</ul>
      } @else {
        <p class="peek__txt">Todavía no hay encuentros. Así se organiza uno:</p>
        <ol class="pasos">
          <li>Escoge un espacio público: cancha, parque o casa de cultura.</li>
          <li>Cuenta qué harás, cuándo y para quiénes.</li>
          <li>La alcaldía lo revisa y se publica en la agenda.</li>
          <li>Tus vecinos marcan «Voy».</li>
        </ol>
      }
    </section>

    <section class="bloque bloque--dev" id="sec-mercado" style="--c:#B7791F" aria-labelledby="t-mer">
      <header class="bloque__cab">
        <span class="hoja" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 9l1.5-5h15L21 9a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0z"/><path d="M5 12v8h14v-8M10 20v-4h4v4"/></svg></span>
        <div><h2 id="t-mer">Mercado Local <span class="puerta__dev">En desarrollo</span></h2><p>Un lugar para que productores y emprendedores de Girardota muestren lo que hacen y los vecinos les compren cerca.</p></div>
        <a class="bloque__ir" routerLink="/interactuemos/mercado">Conocer lo que viene →</a>
      </header>
    </section>

    <p class="subir"><button type="button" (click)="subir()">↑ Volver al inicio</button></p>
  </div>
</main>
`,
  styles: [`
    .ix__marco--ancho { max-width: 1120px; }
    .cab2 { display: flex; flex-wrap: wrap; gap: 1.2rem; justify-content: space-between; align-items: flex-end; margin-bottom: 1.6rem; }
    .cab2 h1 { font-family: var(--font-heading); font-size: clamp(1.8rem, 3.4vw, 2.4rem); margin: 0 0 .3rem; line-height: 1.1; }
    .cab2 p { margin: 0; color: var(--txt2); max-width: 60ch; line-height: 1.55; }
    .pulso { display: flex; gap: .6rem; margin: 0; }
    .pulso div { background: var(--sup); border: 1px solid var(--borde); border-radius: 14px; padding: .5rem .9rem; text-align: center; min-width: 88px; display: flex; flex-direction: column-reverse; }
    .pulso dd { margin: 0; font-family: var(--font-heading); font-size: 1.3rem; font-weight: 800; line-height: 1.1; }
    .pulso dt { font-size: .72rem; color: var(--txt3); font-weight: 600; }

    .puertas { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1rem; margin-bottom: 1.2rem; }
    .puerta { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: .85rem; padding: 1.2rem; border-radius: 22px; text-align: left;
      font: inherit; color: inherit; cursor: pointer; background: var(--sup); border: 1px solid var(--borde);
      transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
    .puerta::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 90px; pointer-events: none;
      background: linear-gradient(180deg, color-mix(in srgb, var(--c) 20%, transparent), transparent); }
    .puerta:hover, .puerta:focus-visible { transform: translateY(-3px); border-color: var(--c); box-shadow: 0 14px 32px color-mix(in srgb, var(--c) 20%, transparent); }
    .puerta[aria-current='true'] { border-color: var(--c); box-shadow: 0 14px 32px color-mix(in srgb, var(--c) 26%, transparent); }
    .puerta--dev { border-style: dashed; }
    .puerta__cab { position: relative; display: flex; gap: .8rem; align-items: center; }
    .puerta__cab .hoja { width: 46px; height: 46px; }
    .puerta__t { display: block; font-family: var(--font-heading); font-size: 1.12rem; font-weight: 800; line-height: 1.2; }
    .puerta__s { display: block; font-size: .78rem; font-weight: 600; color: var(--txt3); }
    .puerta__dev { display: inline-block; vertical-align: middle; margin-left: .3rem; padding: 1px 8px; border-radius: 999px; font-family: var(--font-body, inherit);
      font-size: .62rem; font-weight: 800; color: #7A4B00; background: repeating-linear-gradient(135deg, #FFD65C 0 6px, #FFE9A3 6px 12px); }
    .prev { position: relative; flex: 1; min-height: 68px; padding: .7rem .85rem; border-radius: 14px; font-size: .86rem; color: var(--txt2);
      background: color-mix(in srgb, var(--txt) 5%, var(--sup)); }
    .prev em { display: block; font-style: normal; font-size: .68rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--c); }
    .prev b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--txt); font-size: .9rem; line-height: 1.3; }
    .puerta__pie { position: relative; display: flex; justify-content: space-between; align-items: center; font-size: .8rem; color: var(--txt3); }
    .puerta__pie b { color: var(--c); font-size: 1rem; }
    .ver { color: var(--c); font-weight: 800; }
    .ver i, .flecha { display: inline-block; font-style: normal; transition: transform .2s; }
    
    @keyframes entra { from { opacity: 0; transform: translateY(-6px); } }
    .peek__txt { margin: .2rem 0 1rem; color: var(--txt2); line-height: 1.55; }
    .pgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .7rem; }
    .pitem { display: grid; gap: .2rem; padding: .85rem 1rem; border-radius: 14px; text-decoration: none; color: inherit; border-left: 4px solid var(--k, var(--c));
      background: color-mix(in srgb, var(--txt) 5%, var(--sup)); transition: background .15s; }
    .pitem:hover, .pitem:focus-visible { background: color-mix(in srgb, var(--k, var(--c)) 14%, var(--sup)); }
    .pitem b { font-family: var(--font-heading); }
    .pitem small { color: var(--txt3); }
    .pitem span { font-size: .86rem; color: var(--txt2); line-height: 1.45; }
    .pasos { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: .7rem; counter-reset: p; }
    .pasos li { padding: .85rem 1rem; border-radius: 14px; font-size: .88rem; color: var(--txt2); background: color-mix(in srgb, var(--txt) 5%, var(--sup)); }
    .pasos li::before { counter-increment: p; content: counter(p); display: inline-grid; place-items: center; width: 24px; height: 24px; margin-right: .5rem;
      border-radius: 50%; background: var(--c); color: #fff; font-weight: 800; font-size: .78rem; }

    .bloque { margin: 0 0 2.6rem; scroll-margin-top: 1rem; }
    .bloque__cab { display: flex; flex-wrap: wrap; align-items: center; gap: .9rem 1rem; margin-bottom: 1.1rem; padding-bottom: 1rem; border-bottom: 2px solid color-mix(in srgb, var(--c) 30%, transparent); }
    .bloque__cab > div { flex: 1; min-width: 220px; }
    .bloque__cab h2 { margin: 0 0 .15rem; font-family: var(--font-heading); font-size: 1.4rem; }
    .bloque__cab p { margin: 0; color: var(--txt2); line-height: 1.5; font-size: .93rem; }
    .bloque__ir { background: var(--c); color: #fff; padding: .5rem 1.1rem; border-radius: 99px; font-weight: 800; font-size: .86rem; text-decoration: none; min-height: 36px; display: inline-flex; align-items: center; }
    .bloque__ir:hover { filter: brightness(.93); }
    .bloque--dev .bloque__cab { border-bottom-style: dashed; }
    .sub { font-family: var(--font-heading); font-size: 1.05rem; margin: 1.6rem 0 .8rem; }
    .lista--2 { grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); align-items: start; }
    .subir { text-align: center; margin: 0; }
    .subir button { background: none; border: 1px solid var(--borde); border-radius: 99px; padding: .5rem 1.2rem; font: inherit; font-weight: 700; color: var(--txt2); cursor: pointer; min-height: 40px; }
    .seccion-t a { font-family: var(--font-body, inherit); font-size: .88rem; font-weight: 700; color: var(--c); text-decoration: none; }
    .seccion-t a:hover { text-decoration: underline; }
    .lista { list-style: none; margin: 0; padding: 0; display: grid; gap: .8rem; }
    .item { display: grid; gap: .3rem; }
    .mas { justify-self: end; background: none; border: 0; cursor: pointer; font: inherit; font-size: .8rem; font-weight: 800; color: #D35400; min-height: 32px; padding: 0 .4rem; }
    .mas[aria-expanded='true'] i { display: inline-block; transform: rotate(180deg); }

    .det { margin-top: .3rem; padding: .9rem 1rem; border-radius: 14px; border: 1px dashed var(--borde); display: grid; gap: .6rem; animation: entra .25s ease; font-size: .9rem; color: var(--txt2); }
    .det__datos { display: flex; flex-wrap: wrap; gap: .4rem 1rem; margin: 0; font-size: .82rem; color: var(--txt3); font-weight: 600; }
    .texto--corto { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
    .abrir { color: var(--c); font-weight: 800; text-decoration: none; justify-self: start; }
    .abrir:hover { text-decoration: underline; }
    .rep { display: flex; gap: .6rem; }
    .rep__av { width: 30px; height: 30px; border-radius: 50%; flex: none; display: grid; place-items: center; background: var(--c); color: #fff; font-weight: 800; font-size: .7rem; }
    .rep div { background: color-mix(in srgb, var(--txt) 5%, var(--sup)); padding: .5rem .8rem; border-radius: 4px 14px 14px 14px; min-width: 0; }
    .rep small { color: var(--txt3); }
    .rep p { margin: .1rem 0 0; }

    .fil { display: flex; flex-wrap: wrap; gap: .4rem; margin: 0 0 .9rem; }
    .fil button { padding: .3rem .85rem; border-radius: 99px; border: 1px solid var(--borde); background: transparent; color: var(--txt2); font: inherit; font-weight: 700; font-size: .8rem; cursor: pointer; min-height: 32px; }
    .fil button.on { background: #CF4F7A; border-color: #CF4F7A; color: #fff; }

    .hilo2 { border-radius: 16px; background: var(--sup); border: 1px solid var(--borde); transition: border-color .15s; }
    .hilo2:hover, .hilo2.is-abierto { border-color: var(--c); }
    .hilo2 .det { margin: 0 1rem 1rem; }
    .hilo2__cab { width: 100%; display: flex; gap: .9rem; align-items: flex-start; padding: 1rem 1.1rem; background: none; border: 0; text-align: left; font: inherit; color: inherit; cursor: pointer; }
    .hilo2__cab .hilo-fila__t, .hilo2__cab .hilo-fila__meta { display: block; }
    .hilo2__cab .hilo-fila__meta { display: flex; }
    .hilo2 .sin { color: var(--c); font-weight: 700; }
    .flecha { margin-left: auto; color: var(--txt3); align-self: center; }
    .is-abierto .flecha { transform: rotate(180deg); }
    @media (prefers-reduced-motion: reduce) {
      .puerta, .pitem, .flecha, .ver i { transition: none; } .puerta:hover { transform: none; } .peek, .det { animation: none; }
    }
  `],
})
export class InteractuemosComponent {
  private foroSrv = inject(ForosService);
  private actSrv = inject(ActividadesService);
  private encSrv = inject(EncuentrosService);

  readonly foros = signal<ForoResumen[]>([]);
  readonly recientes = signal<Hilo[]>([]);
  readonly proximas = signal<Actividad[]>([]);
  readonly agenda = signal<Encuentro[]>([]);
  readonly cargando = signal(true);

  /** módulo con el panel abierto; al entrar se ve Foros */
  readonly abierto = signal<Modulo | null>('foros');
  readonly actAbierta = signal<string | null>(null);
  readonly hiloAbierto = signal<string | null>(null);
  readonly filtro = signal<string | null>(null);
  readonly respuestasDe = signal<Record<string, Respuesta[]>>({});

  readonly conversaciones = computed(() => this.foros().reduce((s, f) => s + f.conversaciones, 0));
  readonly respuestas = computed(() => this.foros().reduce((s, f) => s + f.respuestas, 0));
  readonly secretarias = computed(() => new Set(this.proximas().filter(a => a.dependencia !== 'ciudadania').map(a => a.dependencia)).size);
  readonly visibles = computed(() => this.recientes().filter(h => !this.filtro() || h.foro === this.filtro()));

  readonly hace = haceCuanto;
  readonly ini = (n: string) => (n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();

  private destroyRef = inject(DestroyRef);
  private bloqueoHasta = 0;

  constructor() { this.cargar(); afterNextRender(() => this.vigilar()); }

  private async cargar(): Promise<void> {
    // cada módulo carga por su lado: si uno falla, el otro se muestra igual
    await Promise.all([
      this.foroSrv.foros().then(f => this.foros.set(f)).catch(() => {}),
      this.foroSrv.recientes(8).then(r => this.recientes.set(r)).catch(() => {}),
      this.encSrv.agenda().then(e => this.agenda.set(e.filter(x => x.estado === 'publicada'))).catch(() => {}),
      this.actSrv.proximas({ limite: 30 }).then(a => this.proximas.set(a.filter(x => x.estado === 'publicada'))).catch(() => {}),
    ]);
    this.cargando.set(false);
  }

  /** tocar una tarjeta lleva a su sección, más abajo en la misma página */
  alternar(m: Modulo): void {
    this.abierto.set(m);
    this.bloqueoHasta = Date.now() + 1800; // mientras dura el desplazamiento, manda la tarjeta tocada
    this.ir(`sec-${m}`);
  }

  subir(): void { this.ir('ix-inicio'); }

  private ir(id: string): void {
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
  }

  /** mientras se baja, la tarjeta del módulo que se está leyendo queda marcada (la última sección que ya pasó el 40 % de la pantalla) */
  private vigilar(): void {
    const orden: Modulo[] = ['foros', 'actividades', 'territorial', 'mercado'];
    let espera = false;
    const medir = () => {
      espera = false;
      if (Date.now() < this.bloqueoHasta) return;
      let activo: Modulo = 'foros';
      for (const m of orden) {
        const el = document.getElementById(`sec-${m}`);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.4) activo = m;
      }
      // al llegar al final de la página, la última sección nunca alcanza el 40 %: se da por leída
      const ultimo = document.getElementById('sec-mercado');
      if (ultimo && ultimo.getBoundingClientRect().bottom <= window.innerHeight + 4) activo = 'mercado';
      if (activo !== this.abierto()) this.abierto.set(activo);
    };
    // en captura, para oír el scroll venga de la ventana o de un contenedor del sitio
    const alMover = () => { if (!espera) { espera = true; setTimeout(medir, 60); } };
    document.addEventListener('scroll', alMover, { capture: true, passive: true });
    this.destroyRef.onDestroy(() => document.removeEventListener('scroll', alMover, { capture: true }));
  }

  /** abre o cierra una conversación; la primera respuesta se pide solo cuando se abre */
  async abrirHilo(h: Hilo): Promise<void> {
    if (this.hiloAbierto() === h.id) { this.hiloAbierto.set(null); return; }
    this.hiloAbierto.set(h.id);
    if (h.respuestas && !this.respuestasDe()[h.id]) {
      const rs = await this.foroSrv.respuestas(h.id).catch(() => [] as Respuesta[]);
      this.respuestasDe.update(m => ({ ...m, [h.id]: rs }));
    } else if (!h.respuestas) {
      this.respuestasDe.update(m => ({ ...m, [h.id]: [] }));
    }
  }

  /** un encuentro se dibuja con la misma boleta que una actividad */
  comoActividad(e: Encuentro): Actividad { return e as unknown as Actividad; }

  color(id: string): string { return this.foros().find(f => f.id === id)?.color ?? '#CF4F7A'; }
  nombreForo(id: string): string { return this.foros().find(f => f.id === id)?.nombre ?? ''; }
}
