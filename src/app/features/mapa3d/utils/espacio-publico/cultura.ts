import { CONCRETO, Ensamble, type ModeladorCategoria, type Modelo, ROSA, TEJA, VIDRIO } from './ensamble';

/* T19a · Cultura: casa de la cultura, biblioteca y demás escenarios culturales. Los modelos son los de siempre, movidos sin cambios desde utils/equipamientos.ts. */

/**
 * Casa de la cultura: casona en U de un piso alrededor de un patio con fuente, techos de teja, corredor de postes de madera,
 * puerta rosada y un mural de colores en la pared lateral.
 */
function casaCultura(e: Ensamble): Modelo {
  const muro = '#f3ead8', madera = '#7c5a3a';
  e.caja(36, 5, 9, muro, 0, 0, -8).cuatroAguas(38, 3.4, 11, TEJA, 0, 5, -8)
    .caja(9, 5, 17, muro, -13.5, 0, 0.5).cuatroAguas(11, 3.4, 19, TEJA, -13.5, 5, 0.5)
    .caja(9, 5, 17, muro, 13.5, 0, 0.5).cuatroAguas(11, 3.4, 19, TEJA, 13.5, 5, 0.5)
    .caja(18, 0.15, 16, '#d8cdb8', 0, 0, 0.5)
    .cil(2.3, 2.5, 0.9, '#9ca3af', 0, 0.15, 2, 16).cil(1.8, 1.8, 0.5, '#7fc4e3', 0, 0.9, 2, 16).cil(0.3, 0.3, 2, '#cbd5e1', 0, 0.9, 2, 8)
    .caja(18, 0.3, 2.4, madera, 0, 3.7, -4.7);
  for (const x of [-8, -4, 0, 4, 8]) e.cil(0.2, 0.2, 3.7, madera, x, 0, -3.6, 6);
  e.caja(2.6, 3.2, 0.3, ROSA, 0, 0, -3.45).caja(6, 0.9, 0.3, '#fff', 0, 4.1, -3.4)
    .ventanas(2.4, 1.7, VIDRIO, -7, 1.3, -3.5).ventanas(2.4, 1.7, VIDRIO, 7, 1.3, -3.5)
    .ventanas(2.4, 1.7, VIDRIO, -12, 1.3, -3.5).ventanas(2.4, 1.7, VIDRIO, 12, 1.3, -3.5)
    .ventanas(2.4, 1.7, VIDRIO, -9, 1.3, -12.5, true).ventanas(2.4, 1.7, VIDRIO, 9, 1.3, -12.5, true);
  // mural en la pared exterior del ala izquierda
  ['#f59e0b', '#be185d', '#1d4ed8', '#16a34a'].forEach((c, k) => e.caja(0.25, 3.2, 3.6, c, -18.2, 0.9, -5.5 + k * 4.2));
  e.caja(0.4, 0.4, 3.2, madera, -10.2, 3.8, 9.6).caja(0.4, 0.4, 3.2, madera, 10.2, 3.8, 9.6)
    .mastil(11, 8, 12, ROSA).arbol(-20, 12, 8).arbol(20, 12, 8).arbol(0, 14, 7);
  return { piezas: e.piezas, radio: 26, losa: [42, 34] };
}

/**
 * Biblioteca: edificio moderno de dos pisos, planta baja de vidrio, piso alto en voladizo con aletas rosadas contra el sol,
 * terraza de lectura con bancas y una pila de libros a la entrada.
 */
function biblioteca(e: Ensamble): Modelo {
  e.caja(26, 4, 13, '#f4f1ec', 0, 0, -4)
    .caja(22, 3, 0.3, '#8fd0e8', 0, 0.5, 2.6)
    .caja(30, 4.6, 16, '#f4f1ec', 0, 4, -3)
    .caja(26, 2.6, 0.3, VIDRIO, 0, 4.9, 5.1)
    .caja(31, 0.6, 17, '#6b7280', 0, 8.6, -3)
    .caja(14, 0.4, 8, '#9ca3af', -6, 9.2, -6)
    .caja(31, 0.15, 16, '#e5e7eb', 0, 0, 0);
  for (let k = 0; k < 8; k++) e.caja(0.5, 4.6, 0.7, ROSA, -14 + k * 4, 4, 5.4);
  e.caja(7, 0.4, 3.4, ROSA, -6, 3.5, 3.4).caja(0.3, 3.5, 0.3, '#e5e7eb', -9, 0, 4.8).caja(0.3, 3.5, 0.3, '#e5e7eb', -3, 0, 4.8)
    .caja(2.4, 3, 0.3, '#374151', -6, 0, 2.7)
    .caja(24, 0.3, 4.4, '#d9d2c3', 0, 0, 7).caja(22, 0.3, 2.4, '#e3dccf', 0, 0.3, 9.4)
    .caja(2.6, 0.5, 0.8, '#7c5a3a', -6, 0.6, 9).caja(2.6, 0.5, 0.8, '#7c5a3a', 6, 0.6, 9)
    .caja(3, 0.6, 2, '#dc2626', 15, 0, 9).caja(2.6, 0.6, 1.8, '#2563eb', 15.1, 0.6, 9).caja(2.8, 0.6, 2, '#f59e0b', 14.9, 1.2, 9).caja(2.2, 0.6, 1.6, '#16a34a', 15, 1.8, 9)
    .mastil(10, -17, 8, ROSA).arbol(-19, 12, 8).arbol(20, 4, 8);
  return { piezas: e.piezas, radio: 25, losa: [38, 28] };
}

/** Escuela de música o escenario cultural: fachada clásica con pórtico de columnas, frontón y gradas. Emisora: caseta con mástil. */
function cultura(e: Ensamble, tipo: string): Modelo {
  if (/casa de (la )?cultura/.test(tipo)) return casaCultura(e);
  if (/biblioteca/.test(tipo)) return biblioteca(e);
  if (/emisora/.test(tipo)) {
    e.caja(12, 4, 9, '#e5e7eb', 0, 0, 0).caja(12.4, 0.6, 9.4, ROSA, 0, 4, 0).ventanas(8, 1.2, VIDRIO, 0, 1.6, 4.5)
      .caja(4, 0.4, 4, CONCRETO, 12, 0, 0);
    const bandas = 8, seg = 46 / bandas;
    for (let k = 0; k < bandas; k++) e.cil(0.45 - 0.3 * ((k + 1) / bandas), 0.45 - 0.3 * (k / bandas), seg, k % 2 ? '#e5e7eb' : '#c4342d', 12, seg * k, 0, 6);
    e.caja(3, 0.3, 3, '#e5e7eb', 12, 30, 0).arbol(-9, 6, 7);
    return { piezas: e.piezas, radio: 18, losa: [32, 16] };
  }
  e.caja(30, 8, 15, '#efe3d0', 0, 0, -3)
    .dosAguas(17, 5, 31, '#9d174d', 0, 8, -3, Math.PI / 2)
    .caja(32, 1, 17, '#d9c9ae', 0, 7.2, -3)
    .caja(24, 0.8, 4, '#d9c9ae', 0, 7, 9.5)
    .dosAguas(5, 3.4, 26, ROSA, 0, 7.8, 9.5, Math.PI / 2)
    .caja(26, 0.6, 3.2, '#d9c9ae', 0, 0.9, 10)
    .caja(26, 0.6, 3, '#e3d6bf', 0, 0.3, 11.4)
    .caja(5, 5.8, 0.4, '#5b3a29', 0, 0.9, 4.6);
  for (let k = 0; k < 6; k++) e.cil(0.7, 0.8, 6, '#f5ecd9', -10 + k * 4, 1.5, 10, 12);
  e.ventanas(5, 3, VIDRIO, -9.5, 2, 4.5).ventanas(5, 3, VIDRIO, 9.5, 2, 4.5).arbol(-19, 14, 8).arbol(19, 14, 8);
  return { piezas: e.piezas, radio: 28, losa: [36, 30] };
}

export const CULTURA: ModeladorCategoria = {
  categoria: 'cultura',
  modelar: (e, _tipo, t) => cultura(e, t),
};
