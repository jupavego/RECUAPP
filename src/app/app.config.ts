import {
  ApplicationConfig,
  ErrorHandler,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { APP_BASE_HREF } from '@angular/common';
import { routes } from './app.routes';
import { baseDeLaRuta } from './core/base-ruta';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { versionarDatosInterceptor } from './core/datos/url-datos';
import { ManejadorErrores } from './core/monitoreo';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // Rutas bajo /girardota cuando se entra por ahí; los archivos siguen en la raíz (core/base-ruta.ts).
    { provide: APP_BASE_HREF, useFactory: baseDeLaRuta },
    provideRouter(
      routes,
      // anchorScrolling: un enlace con fragmento (p. ej. /quienes-somos#biblioteca) baja hasta esa sección.
      // La subida al inicio en cada navegación la hace app.component, salvo dentro del recorrido (core/recorrido.ts),
      // que se desplaza a la sección pedida en vez de saltar arriba.
      withInMemoryScrolling({ scrollPositionRestoration: 'disabled', anchorScrolling: 'enabled' })
    ),
    // versionarDatosInterceptor: data/x → data/x?v=<huella>, para la caché permanente de los datos (core/datos/url-datos.ts).
    provideHttpClient(withInterceptors([versionarDatosInterceptor, errorInterceptor])),
    // Reporta a Sentry cualquier error no capturado (bugs de runtime,
    // no solo errores HTTP). Sin DSN, Sentry ni se descarga y el error
    // queda en consola, como con el manejador de Angular (core/monitoreo.ts).
    { provide: ErrorHandler, useClass: ManejadorErrores },
  ],
};
