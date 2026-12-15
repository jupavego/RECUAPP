import { CAFE, Ensamble, type ModeladorCategoria, type Modelo, TEJA } from './ensamble';

/* T19a · Patrimonio: estación del ferrocarril, yacimientos, hallazgos y sitios arqueológicos. Los modelos son los de siempre, movidos sin cambios desde utils/equipamientos.ts. */

/**
 * Patrimonio: la estación del ferrocarril (edificio de andén con alero, reloj y vías), un yacimiento (foso y carpa),
 * un punto de hallazgo (mojón de piedras con estaca) o un sitio arqueológico (montículo con círculo de piedras).
 */
export function patrimonio(e: Ensamble, tipo: string, rnd: () => number): Modelo {
  if (/inter[eé]s cultural/.test(tipo)) {
    e.caja(30, 6, 8, '#e0cfa5', 0, 0, -4)
      .cuatroAguas(34, 3, 12, TEJA, 0, 6, -4)
      .caja(8, 9, 8, '#e0cfa5', -10, 0, -4).cuatroAguas(9.6, 3, 9.6, TEJA, -10, 9, -4)
      .cil(1.2, 1.2, 0.3, '#f5f5f4', -10, 6.2, 0.1, 16)
      .caja(26, 0.4, 5, '#9a8f7a', 0, 0, 4.5).caja(26, 0.3, 5.4, CAFE, 0, 3.8, 5)
      .ventanas(3, 3.4, '#5b3a29', -6, 0.4, 0).ventanas(3, 3.4, '#5b3a29', 0, 0.4, 0).ventanas(3, 3.4, '#5b3a29', 6, 0.4, 0);
    for (const x of [-12, -4, 4, 12]) e.cil(0.25, 0.25, 3.4, '#374151', x, 0.4, 7, 6);
    e.caja(46, 0.12, 0.25, '#4b5563', 0, 0.5, 12).caja(46, 0.12, 0.25, '#4b5563', 0, 0.5, 13.5);
    for (let k = 0; k < 22; k++) e.caja(0.4, 0.15, 2.4, '#5b3a29', -22.5 + k * 2.1, 0.3, 12.75);
    e.arbol(18, -10, 8);
    return { piezas: e.piezas, radio: 30, losa: [50, 30] };
  }
  const piedra = ['#8d8a82', '#a09c92', '#7c7a74'];
  if (/hallazgo/.test(tipo)) {
    e.monticulo(3, 0.8, '#8a6a3f', 0, 0, 0);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + rnd() * 0.4;
      e.caja(0.8 + rnd() * 0.5, 0.6 + rnd() * 0.5, 0.7 + rnd() * 0.4, piedra[k % 3], Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8, rnd() * 3);
    }
    e.cil(0.06, 0.06, 2.2, '#e5e7eb', 3.4, 0, 1.4, 5).caja(0.7, 0.45, 0.05, '#f97316', 3.7, 1.7, 1.4);
    return { piezas: e.piezas, radio: 6 };
  }
  if (/yacimiento/.test(tipo)) {
    e.caja(10, 0.25, 7, '#8a6a3f', 0, 0, 0).caja(8, 0.3, 5, '#5b4430', 0, 0.05, 0)
      .caja(0.2, 1, 7, '#c4a574', 5, 0, 0).caja(0.2, 1, 7, '#c4a574', -5, 0, 0).caja(10, 1, 0.2, '#c4a574', 0, 0, 3.5).caja(10, 1, 0.2, '#c4a574', 0, 0, -3.5)
      .dosAguas(5, 2.4, 6, '#e8e0cc', 11, 0, 0, Math.PI / 2).monticulo(3.4, 1.4, '#8a6a3f', -9, 0, 3);
    return { piezas: e.piezas, radio: 16 };
  }
  // sitio arqueológico: montículo central, círculo de piedras erguidas y un letrero
  e.monticulo(8, 2.6, '#8a6a3f', 0, 0, 0);
  const n = 9;
  for (let k = 0; k < n; k++) {
    const a = k * (Math.PI * 2 / n) + rnd() * 0.2, r = 10 + rnd() * 1.2;
    e.caja(0.9 + rnd() * 0.4, 1.8 + rnd() * 1.8, 0.7 + rnd() * 0.3, piedra[k % 3], Math.cos(a) * r, 0, Math.sin(a) * r, rnd() * 2);
  }
  e.caja(0.2, 1.6, 0.2, '#6b4423', 8, 0, 12).caja(2, 1.2, 0.15, CAFE, 8, 1.5, 12).arbol(-14, -8, 8);
  return { piezas: e.piezas, radio: 16 };
}

export const PATRIMONIO: ModeladorCategoria = {
  categoria: 'patrimonio',
  modelar: (e, tipo, _t, rnd) => patrimonio(e, tipo.toLowerCase(), rnd),
};
