import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';

/** Idea de lo que traerá el módulo; sin datos ni servicios hasta que se defina el alcance. */
interface Pronto { t: string; d: string; g: string; }

/**
 * Mercado Local: módulo de Interactuemos aún en construcción. Esta página solo anuncia lo que viene
 * (sin consultas a la base de datos) para que el menú y la portada ya lo muestren con su insignia.
 */
@Component({
  selector: 'app-mercado',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix" style="--c:#B7791F">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span><span>Mercado Local</span>
    </nav>

    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M3 9l1.5-5h15L21 9a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0z"/><path d="M5 12v8h14v-8M10 20v-4h4v4"/></svg>
      </span>
      <div>
        <h1>Mercado Local <span class="dev">En desarrollo</span></h1>
        <p>Estamos construyendo un rincón para que productores, artesanos y emprendedores de Girardota muestren lo que hacen y sus vecinos les compren cerca.</p>
      </div>
    </header>

    <div class="obra" role="status">
      <span class="obra__ico" aria-hidden="true">🚧</span>
      <p><b>Este módulo aún no está disponible.</b> Lo que ves abajo es lo que se está planeando; puede cambiar antes de abrirse.</p>
    </div>

    <ul class="pronto">
      @for (p of pronto; track p.t) {
        <li>
          <span class="pronto__g" aria-hidden="true">{{ p.g }}</span>
          <div>
            <h2>{{ p.t }} <span class="chip">Próximamente</span></h2>
            <p>{{ p.d }}</p>
          </div>
        </li>
      }
    </ul>

    <p class="volver"><a class="btn btn--quieto" routerLink="/interactuemos">Volver a Interactuemos</a></p>
  </div>
</main>
`,
  styles: [`
    .dev { display: inline-block; vertical-align: middle; margin-left: .5rem; padding: 3px 11px; border-radius: 999px; font-family: var(--font-body, inherit);
      font-size: .72rem; font-weight: 800; color: #7A4B00; border: 1px solid #E0A800; background: repeating-linear-gradient(135deg, #FFD65C 0 6px, #FFE9A3 6px 12px); }
    .obra { display: flex; gap: .9rem; align-items: center; margin: 1.4rem 0; padding: 1rem 1.2rem; border-radius: 16px; border: 2px dashed #E0A800;
      background: repeating-linear-gradient(135deg, rgba(255,214,92,.22) 0 14px, rgba(255,233,163,.12) 14px 28px); }
    .obra p { margin: 0; line-height: 1.5; }
    .obra__ico { font-size: 1.6rem; }
    .pronto { list-style: none; margin: 0 0 1.6rem; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1rem; }
    .pronto li { display: flex; gap: .9rem; padding: 1.1rem 1.2rem; border-radius: 16px; background: var(--sup); border: 1px dashed var(--borde); opacity: .92; }
    .pronto__g { font-size: 1.7rem; line-height: 1; }
    .pronto h2 { margin: 0 0 .3rem; font-size: 1.05rem; }
    .pronto p { margin: 0; color: var(--txt2); line-height: 1.5; font-size: .92rem; }
    .pronto .chip { margin-left: .3rem; font-size: .66rem; vertical-align: middle; }
    .volver { margin: 0; }
  `],
})
export class MercadoComponent {
  readonly pronto: Pronto[] = [
    { g: '🧺', t: 'Puestos y productos', d: 'Cada productor tendrá su vitrina con fotos, precios y de qué vereda o barrio viene.' },
    { g: '📍', t: 'Cerca de ti', d: 'Encuentra quién vende qué en tu barrio o vereda, y verlo en el mapa 3D.' },
    { g: '🗓️', t: 'Ferias y mercados campesinos', d: 'Fechas y lugares de las ferias, conectadas con la agenda de Interacción territorial.' },
    { g: '🤝', t: 'Contacto directo', d: 'Habla con quien produce, sin intermediarios. Los pagos no pasan por la plataforma.' },
  ];
}
