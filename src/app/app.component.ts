import { Component, HostBinding, computed, inject } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { HeaderComponent } from './shared/components/header/header.component';
import { FooterComponent } from './shared/components/footer/footer.component';
import { ConsentBannerComponent } from './shared/components/consent-banner/consent-banner.component';
import { CommonModule } from '@angular/common';
import { filter, map } from 'rxjs/operators';
import { toSignal } from '@angular/core/rxjs-interop';
import { esRecorrido } from './core/recorrido';
import { ContadorVisitasService } from './core/services/contador-visitas.service';
import { AnaliticaService } from './core/services/analitica.service';
import { JuegoService } from './core/services/juego.service';
import { AvisoLogroComponent } from './shared/components/aviso-logro/aviso-logro.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, FooterComponent, ConsentBannerComponent, AvisoLogroComponent, CommonModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  private router = inject(Router);

  private currentUrl = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(e => (e as NavigationEnd).urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  // Header y footer ocultos en /auth/*
  readonly showChrome = computed(() =>
    !this.currentUrl().startsWith('/auth')
  );

  // Quita el padding-top del host cuando no hay chrome (páginas auth)
  @HostBinding('class.no-chrome')
  get isNoChrome(): boolean { return !this.showChrome(); }

  constructor() {
    inject(ContadorVisitasService).iniciar();
    // estadísticas de uso: esperan a que se acepte el aviso de privacidad
    inject(AnaliticaService).iniciar();
    // puntos y logros: arranca con la sesión (registra la visita del día y anuncia lo nuevo)
    inject(JuegoService);

    // Cada página nueva arranca arriba, como antes, salvo las secciones del recorrido (las desplaza la propia página)
    // y los enlaces con fragmento (los baja el enrutador hasta su ancla).
    // Cambiar de pestaña dentro de la ficha de un responsable (/responsables/:dep/…) tampoco sube.
    let anterior = this.router.url;
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(e => {
      const url = e.urlAfterRedirects;
      const ficha = (u: string) => /^\/responsables\/([^/?#]+)/.exec(u)?.[1];
      const mismaFicha = !!ficha(url) && ficha(url) === ficha(anterior);
      anterior = url;
      if (!esRecorrido(url) && !url.includes('#') && !mismaFicha) window.scrollTo(0, 0);
    });
  }
}