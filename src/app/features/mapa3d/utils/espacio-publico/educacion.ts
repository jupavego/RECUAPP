import { AZUL, CONCRETO, Ensamble, type ModeladorCategoria, type Modelo, TEJA, VIDRIO } from './ensamble';

/* T19a · Educación: escuela rural o urbana y el colegio urbano a la medida de su manzana (modelo especial «colegio-urbano», T19b). Los modelos son los de siempre, movidos sin cambios desde utils/equipamientos.ts. */

/** Escuela o colegio: urbano en L de dos pisos con patio y bandera; rural de un piso con techo a dos aguas. */
function escuela(e: Ensamble, rural: boolean): Modelo {
  if (rural) {
    e.caja(24, 4, 8, '#f0e6d0', 0, 0, -3)
      .dosAguas(10, 2.8, 26, TEJA, 0, 4, -3, Math.PI / 2)
      .caja(24.4, 0.6, 8.4, AZUL, 0, 3.2, -3)
      .ventanas(20, 1.3, VIDRIO, 0, 1.4, 1).ventanas(20, 1.3, VIDRIO, 0, 1.4, -7, true)
      .caja(2, 2.6, 0.3, AZUL, 8, 0, 1.1)
      .caja(26, 0.2, 12, CONCRETO, 0, 0, 7)
      .caja(0.3, 1.2, 8, '#374151', 8, 0, 8).caja(0.3, 1.2, 8, '#374151', -8, 0, 8)
      .mastil(9, 11, 11, AZUL).arbol(-13, 10, 8);
    return { piezas: e.piezas, radio: 22, losa: [32, 26] };
  }
  e.caja(36, 8, 12, '#f1e7cf', 0, 0, -6)
    .caja(36.4, 0.9, 12.4, AZUL, 0, 7.1, -6)
    .caja(37, 0.7, 13, '#b0413e', 0, 8, -6)
    .caja(12, 8, 14, '#f1e7cf', -12, 0, 7)
    .caja(12.4, 0.9, 14.4, AZUL, -12, 7.1, 7)
    .caja(13, 0.7, 15, '#b0413e', -12, 8, 7)
    .ventanas(34, 1.5, VIDRIO, 0, 1.6, 0).ventanas(34, 1.5, VIDRIO, 0, 5, 0)
    .ventanas(34, 1.5, VIDRIO, 0, 1.6, -12, true).ventanas(34, 1.5, VIDRIO, 0, 5, -12, true)
    .ventanas(8, 1.5, VIDRIO, -12, 1.6, 14).ventanas(8, 1.5, VIDRIO, -12, 5, 14)
    .caja(7, 0.5, 4, AZUL, 8, 3.6, 2).caja(0.4, 3.6, 0.4, '#e5e7eb', 5, 0, 3.6).caja(0.4, 3.6, 0.4, '#e5e7eb', 11, 0, 3.6)
    .caja(3, 3.2, 0.3, '#374151', 8, 0, 0.1)
    .caja(26, 0.2, 14, CONCRETO, 9, 0, 14)
    .caja(0.2, 0.2, 14, '#fff', 9, 0.2, 14).caja(10, 0.2, 0.2, '#fff', 9, 0.2, 14)
    .mastil(12, 24, 6, AZUL).arbol(-22, 18, 8).arbol(22, 18, 7);
  return { piezas: e.piezas, radio: 32, losa: [50, 32] };
}

/**
 * Colegio urbano a la medida de su manzana [W, D] (se hizo sobre la I. E. Colombia de Girardota): ala larga de aulas de dos pisos con
 * techo de teja a lo largo de la calle (+z), una segunda ala perpendicular en un extremo, y entre ambas el patio de concreto con cancha
 * pintada, mástil y árboles. Frente hacia −z.
 */
function colegioUrbano(e: Ensamble, [W, D]: [number, number]): Modelo {
  const MURO = '#efe2c6', LADRILLO = '#a8553a';
  e.caja(W, 0.2, D, '#d2d5d8', 0, 0, 0);
  const largo = W - 4, ala = D - 6;
  e.caja(largo, 9, 11, MURO, 0, 0.2, D / 2 - 7).caja(largo + 0.8, 0.8, 11.8, LADRILLO, 0, 9.2, D / 2 - 7).dosAguas(13, 3.4, largo + 1, TEJA, 0, 10, D / 2 - 7, Math.PI / 2);
  e.ventanas(largo - 4, 1.5, VIDRIO, 0, 1.8, D / 2 - 12.5, true).ventanas(largo - 4, 1.5, VIDRIO, 0, 5.8, D / 2 - 12.5, true);
  e.caja(11, 9, ala, MURO, -W / 2 + 7, 0.2, -3).caja(11.8, 0.8, ala + 0.8, LADRILLO, -W / 2 + 7, 9.2, -3).dosAguas(12, 3.4, ala + 1, TEJA, -W / 2 + 7, 10, -3);
  for (let k = 0; k < 4; k++) e.caja(0.3, 1.6, 3.2, VIDRIO, -W / 2 + 12.7, 2.2, -12 + k * 6).caja(0.3, 1.6, 3.2, VIDRIO, -W / 2 + 12.7, 6, -12 + k * 6);
  e.caja(34, 0.25, 15, '#c4c9ce', 10, 0.2, -2).caja(28, 0.1, 11, '#3b6ea8', 10, 0.45, -2)                         // patio con cancha pintada
    .caja(0.25, 0.05, 11, '#f5f5f4', 10, 0.55, -2).oval(2.4, 2.4, 0.05, '#f5f5f4', 10, 0.55, -2, 0.9);
  e.caja(4, 3, 0.4, '#374151', -W / 2 + 13, 0.2, D / 2 - 12.7).caja(8, 0.5, 3, AZUL, -W / 2 + 13, 3.4, D / 2 - 14);   // portería de acceso
  e.mastil(12, W / 2 - 6, -D / 2 + 5, AZUL).arbol(W / 2 - 4, -D / 2 + 3, 8).arbol(-4, -D / 2 + 2, 7).arbol(W / 2 - 3, 4, 7);
  return { piezas: e.piezas, radio: Math.max(W, D) / 2, losa: [W, D], huella: [W, D] };
}

export const EDUCACION: ModeladorCategoria = {
  categoria: 'educacion',
  modelar: (e, tipo) => escuela(e, /rural/i.test(tipo)),
  especiales: { 'colegio-urbano': (e, medidas) => colegioUrbano(e, medidas ?? [68, 30]) },
};
