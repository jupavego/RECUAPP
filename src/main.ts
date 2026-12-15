import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { iniciarMonitoreo } from './app/core/monitoreo';
import { environment } from './environments/environment';

// Sin DSN (desarrollo, o si aún no se configuró en producción) Sentry
// ni se descarga — no bloquea nada, solo no reporta (core/monitoreo.ts).
if (environment.sentryDsn) {
  iniciarMonitoreo(environment.sentryDsn, environment.production)
    .catch((err) => console.error('[monitoreo] no se pudo iniciar Sentry:', err));
}

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
