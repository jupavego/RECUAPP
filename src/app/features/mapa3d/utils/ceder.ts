/**
 * T46 · Ceder el hilo principal por tiempo.
 *
 * El armado de la escena es JavaScript síncrono: mientras una tarea dura 3 s la página no atiende un toque. Estas
 * funciones parten un bucle largo en tramos de unos pocos milisegundos: entre tramo y tramo el navegador atiende los
 * eventos y dibuja un cuadro. El trabajo total es el mismo (más una pequeña pausa por tramo); lo que cambia es que ninguna
 * tarea larga bloquea la página.
 */

/** Una vuelta al bucle de eventos. `scheduler.yield()` (Chrome 129+) vuelve antes que cualquier otra tarea pendiente. */
export function pausa(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise<void>(r => setTimeout(r, 0));
}

/** Tramo de trabajo antes de ceder, en ms (un cuadro a 60 Hz dura 16). */
export const TRAMO_MS = 10;

/**
 * Devuelve una función que, llamada dentro de un bucle, cede el hilo cuando el tramo actual pasó de `ms`.
 * Uso: `const ceder = cedente(); for (...) { ...; await ceder(); }`. La llamada barata (no toca el bucle de eventos).
 */
export function cedente(ms = TRAMO_MS): () => Promise<void> {
  let t0 = performance.now();
  return async () => {
    if (performance.now() - t0 < ms) return;
    await pausa();
    t0 = performance.now();
  };
}
