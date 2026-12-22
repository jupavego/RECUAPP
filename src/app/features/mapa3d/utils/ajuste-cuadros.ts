/**
 * T47 · Ajuste en marcha: con la cámara en movimiento se mide cada cuánto sale un cuadro; si no llega a 30 por segundo se
 * baja un escalón de calidad y, si sobra tiempo un buen rato, se recupera. Solo decide el escalón; lo aplica el mapa.
 *
 * Escalones (se suman): 1 = densidad de píxeles 1 mientras se mueve · 2 = teselas más gruesas · 3 = las sombras no se
 * repintan mientras se mueve · 4 = densidad 0,75 mientras se mueve.
 */
export const ESCALON_MAX = 4;
/** muestras por decisión (~0,8 s a 30 cuadros por segundo) */
const VENTANA = 24;
/** el cuadro (ms) que 7 de cada 10 cuadros no pasan: por encima no se llega a 30 por segundo (33,3 ms en 60 Hz, con holgura) */
const LENTO_MS = 36;
/** mediana (ms) por debajo de la cual va sobrado (60 cuadros) */
const HOLGADO_MS = 19;
/** ventanas holgadas seguidas para recuperar un escalón */
const PARA_SUBIR = 5;

export class AjusteCuadros {
  escalon = 0;
  private muestras: number[] = [];
  private holgadas = 0;
  /** el mejor escalón que se permite: si al recuperar volvió a ir lento, no se intenta otra vez */
  private piso = 0;
  /** ventanas desde la última vez que recuperó un escalón */
  private desdeSubida = Infinity;
  private descartar = 2;

  /**
   * Un cuadro dibujado `ms` después del anterior, los dos con la cámara en movimiento. Devuelve true si cambió el escalón.
   * Un tirón suelto (una tesela que llega, un sombreador que se compila) no pesa: se decide con el percentil 70 de la ventana.
   */
  muestra(ms: number): boolean {
    if (this.descartar > 0) { this.descartar--; return false; }
    this.muestras.push(Math.min(ms, 250));
    if (this.muestras.length < VENTANA) return false;
    const orden = this.muestras.sort((a, b) => a - b);
    const mediana = (orden[VENTANA / 2 - 1] + orden[VENTANA / 2]) / 2;
    const p70 = orden[Math.floor(VENTANA * 0.7)];
    this.muestras = [];
    this.desdeSubida++;
    if (p70 > LENTO_MS) {
      this.holgadas = 0;
      if (this.desdeSubida <= 3) this.piso = Math.min(ESCALON_MAX, this.escalon + 1);
      this.desdeSubida = Infinity;
      if (this.escalon >= ESCALON_MAX) return false;
      this.escalon++;
    } else {
      this.holgadas = mediana < HOLGADO_MS ? this.holgadas + 1 : 0;
      if (this.holgadas < PARA_SUBIR || this.escalon <= this.piso) return false;
      this.holgadas = 0;
      this.escalon--;
      this.desdeSubida = 0;
    }
    this.descartar = 2;   // el primer cuadro tras el cambio rehace búferes
    return true;
  }
}
