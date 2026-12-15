import { ErrorHandler, Injectable } from '@angular/core';

/**
 * Sentry se carga aparte y solo si hay DSN (environment.sentryDsn). Antes se importaba de forma estática en main.ts y
 * app.config.ts y su SDK (~100 kB) iba en el paquete inicial aunque, sin DSN, nunca se inicializaba.
 * Mientras no ha cargado (o si no hay DSN), los errores se escriben en consola como hace el ErrorHandler de Angular;
 * los de esos primeros instantes no llegan a Sentry.
 */
let manejadorSentry: ErrorHandler | null = null;

export async function iniciarMonitoreo(dsn: string, produccion: boolean): Promise<void> {
  const Sentry = await import('@sentry/angular');
  Sentry.init({
    dsn,
    environment: produccion ? 'production' : 'development',
    // Sin performance tracing — solo errores. Mantiene el consumo bajo
    // el free tier de Sentry (5,000 errores/mes) sin gastarlo en trazas.
    tracesSampleRate: 0,
    // console.error() no se reporta a Sentry por defecto — solo excepciones
    // no capturadas y promesas rechazadas. Esto agrega errores internos de
    // librerías de terceros que solo logueaban a consola.
    integrations: [
      Sentry.captureConsoleIntegration({ levels: ['error'] }),
    ],
  });
  manejadorSentry = Sentry.createErrorHandler();
}

/** Reporta a Sentry cualquier error no capturado cuando Sentry ya cargó; si no, lo deja en consola. */
@Injectable()
export class ManejadorErrores implements ErrorHandler {
  handleError(error: unknown): void {
    if (manejadorSentry) manejadorSentry.handleError(error);
    else console.error(error);
  }
}
