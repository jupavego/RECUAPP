import { Ensamble, type ModeladorCategoria, type Modelo, ROJO, VIDRIO } from './ensamble';

/* T19a · Justicia: estación de policía y personería. Los modelos son los de siempre, movidos sin cambios desde utils/equipamientos.ts. */

/** Estación de policía (bloque con franja verde, torre de comunicaciones y patio de vehículos) o personería (edificio cívico con columnas). */
function justicia(e: Ensamble, tipo: string): Modelo {
  if (/polic/.test(tipo)) {
    e.caja(24, 7, 12, '#e8eaed', 0, 0, -4)
      .caja(24.4, 1.4, 12.4, '#1b5e3b', 0, 4.6, -4)
      .caja(25, 0.7, 13, '#6b7280', 0, 7, -4)
      .ventanas(18, 1.5, VIDRIO, 0, 1.4, 2).ventanas(18, 1.5, VIDRIO, 0, 1.4, -10, true)
      .caja(3, 3.2, 0.3, '#1e3a5f', 8, 0, 2.1).caja(8, 0.5, 4, '#1b5e3b', 8, 3.8, 4)
      .caja(0.4, 3.8, 0.4, '#e5e7eb', 4.4, 0, 5.6).caja(0.4, 3.8, 0.4, '#e5e7eb', 11.6, 0, 5.6)
      .caja(6, 2.6, 6, '#e8eaed', -9, 7.7, -8).caja(6.6, 0.5, 6.6, '#1b5e3b', -9, 10.3, -8)
      .cil(0.2, 0.3, 14, '#9ca3af', -9, 10.8, -8, 6).caja(1.4, 0.6, 1.4, '#2563eb', -9, 24.8, -8)
      .caja(26, 0.2, 14, '#6b7280', 4, 0, 11).caja(5, 1.5, 2.2, '#f5f5f4', -6, 0.2, 11).caja(5, 1.5, 2.2, '#f5f5f4', 2, 0.2, 11)
      .caja(5, 0.35, 2.2, '#1b5e3b', -6, 1, 11).caja(5, 0.35, 2.2, '#1b5e3b', 2, 1, 11)
      .mastil(10, 17, 4, '#1b5e3b').arbol(-16, 8, 7);
    return { piezas: e.piezas, radio: 24, losa: [38, 28] };
  }
  e.caja(22, 8, 12, '#ece6da', 0, 0, -3)
    .caja(24, 0.9, 14, '#c9bda5', 0, 8, -3)
    .caja(22.4, 0.8, 12.4, ROJO, 0, 6.8, -3)
    .ventanas(18, 1.5, VIDRIO, 0, 1.6, 3).ventanas(18, 1.5, VIDRIO, 0, 4.6, 3)
    .caja(18, 0.6, 3.4, '#c9bda5', 0, 5.8, 5.2)
    .caja(18, 0.6, 3.6, '#e3d6bf', 0, 0, 5.2);
  for (let k = 0; k < 5; k++) e.cil(0.6, 0.7, 5.4, '#f5ecd9', -8 + k * 4, 0.6, 5.2, 12);
  e.caja(3.4, 3.6, 0.3, '#5b3a29', 0, 0.6, 3.1).mastil(11, 14, 8, ROJO).arbol(-16, 8, 7);
  return { piezas: e.piezas, radio: 22, losa: [32, 24] };
}

export const JUSTICIA: ModeladorCategoria = {
  categoria: 'justicia',
  modelar: (e, _tipo, t) => justicia(e, t),
};
