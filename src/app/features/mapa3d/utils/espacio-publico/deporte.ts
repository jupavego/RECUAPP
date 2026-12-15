import * as THREE from 'three';
import { Ensamble, LIMA, type ModeladorCategoria, type Modelo, VIDRIO } from './ensamble';

/* T19a · Deporte: coliseo, canchas, placas cubiertas, piscina y pistas. Los modelos son los de siempre, movidos sin cambios desde utils/equipamientos.ts. */

/** Escenarios deportivos: cancha de fútbol con graderías, placa cubierta con cubierta en arco, pista de patinaje o de bicrós. */
function deporte(e: Ensamble, tipo: string): Modelo {
  const linea = '#f5f5f4';
  if (/coliseo/.test(tipo)) {
    // coliseo cubierto: caja con zócalo y franja azul, cubierta metálica en arco con testeros, acceso con pórtico y ventanería
    const w = 54, d = 34, h = 9, r = d / 2 + 1, alto = r * 0.5;
    e.caja(w + 8, 0.3, d + 10, '#9aa0a6', 0, 0, 0).caja(w, h, d, '#d9dde1', 0, 0.3, 0).caja(w + 0.4, 1.2, d + 0.4, '#6b7280', 0, 0.3, 0)
      .caja(w + 0.2, 1, d + 0.2, '#1f6f8b', 0, h - 1.4, 0);
    const arco = new THREE.CylinderGeometry(r, r, w + 2, 20, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2);
    arco.scale(1, 0.5, 1).translate(0, h + 0.3, 0);
    e.piezas.push({ g: arco, color: '#8e99a4' });
    for (const s of [-1, 1]) {
      const testero = new THREE.Shape();
      testero.absellipse(0, 0, r, alto, 0, Math.PI, false, 0);
      e.piezas.push({ g: new THREE.ExtrudeGeometry(testero, { depth: 0.4, bevelEnabled: false }).translate(0, 0, -0.2).rotateY(Math.PI / 2).translate(s * (w / 2 + 1), h + 0.3, 0), color: '#cfd5da' });
      e.caja(0.3, 4.5, d - 8, VIDRIO, s * (w / 2 + 0.1), 2.6, 0);
    }
    e.caja(w - 10, 1.8, 0.3, VIDRIO, 0, 3.4, d / 2 + 0.1).caja(w - 10, 1.8, 0.3, VIDRIO, 0, 3.4, -d / 2 - 0.1)
      .caja(14, 6, 4, '#e5e7eb', 0, 0.3, d / 2 + 2).caja(15, 0.5, 5, '#1f6f8b', 0, 6.3, d / 2 + 2.2).caja(8, 3.6, 0.3, '#2b4c5c', 0, 0.3, d / 2 + 4.1)
      .arbol(-w / 2 - 2, d / 2 + 5, 8).arbol(w / 2 + 2, d / 2 + 5, 8);
    return { piezas: e.piezas, radio: 38, losa: [w + 8, d + 10] };
  }
  if (/f[uú]tbol|sint[eé]tica/.test(tipo)) {
    const est = /engramada/.test(tipo), w = est ? 88 : 62, d = est ? 46 : 38;
    e.caja(w + 6, 0.3, d + 6, '#9aa0a6', 0, 0, 0).caja(w, 0.2, d, /sint/.test(tipo) ? '#2f9a4a' : '#4d9a3a', 0, 0.3, 0)
      .caja(w, 0.05, 0.4, linea, 0, 0.5, d / 2 - 0.2).caja(w, 0.05, 0.4, linea, 0, 0.5, -d / 2 + 0.2)
      .caja(0.4, 0.05, d, linea, w / 2 - 0.2, 0.5, 0).caja(0.4, 0.05, d, linea, -w / 2 + 0.2, 0.5, 0)
      .caja(0.3, 0.05, d, linea, 0, 0.5, 0).oval(4.5, 4.5, 0.05, linea, 0, 0.5, 0, 0.9)
      .caja(0.3, 0.05, 11, linea, w / 2 - 3, 0.5, 0).caja(0.3, 0.05, 11, linea, -w / 2 + 3, 0.5, 0);
    for (const s of [-1, 1]) {
      const x = s * (w / 2);
      e.caja(0.3, 2.4, 0.3, linea, x, 0.5, -3.7).caja(0.3, 2.4, 0.3, linea, x, 0.5, 3.7).caja(0.3, 0.3, 7.7, linea, x, 2.6, 0);
    }
    if (/engramada/.test(tipo)) {
      // estadio: graderío de 6 filas a lo largo del costado, con cubierta azul sobre columnas
      for (let k = 0; k < 6; k++) e.caja(w - 4, 0.9, 1.7, k % 2 ? '#d4d4d8' : '#a8afb7', 0, 0.3 + k * 0.9, -d / 2 - 3 - k * 1.7);
      e.caja(w - 2, 0.35, 11, '#2563eb', 0, 7.4, -d / 2 - 8);
      for (const x of [-w / 2 + 2, -w / 4, 0, w / 4, w / 2 - 2]) e.caja(0.4, 7.1, 0.4, '#6b7280', x, 0.3, -d / 2 - 12.5);
      return { piezas: e.piezas, radio: 40, losa: [w + 8, d + 24] };
    }
    for (let k = 0; k < 3; k++) e.caja(40, 0.7, 1.6, '#9ca3af', 0, 0.3 + k * 0.7, -d / 2 - 3 - k * 1.6);
    e.caja(42, 0.25, 6, LIMA, 0, 4.2, -d / 2 - 5.6).caja(0.3, 3.9, 0.3, '#6b7280', -19, 0.3, -d / 2 - 8).caja(0.3, 3.9, 0.3, '#6b7280', 19, 0.3, -d / 2 - 8);
    return { piezas: e.piezas, radio: 40, losa: [w + 8, d + 20] };
  }
  if (/polideportiva|placa/.test(tipo)) {
    e.caja(32, 0.3, 20, '#9aa0a6', 0, 0, 0).caja(28, 0.2, 16, '#3b6ea8', 0, 0.3, 0)
      .caja(0.3, 0.05, 16, linea, 0, 0.5, 0).caja(28, 0.05, 0.3, linea, 0, 0.5, 8).caja(28, 0.05, 0.3, linea, 0, 0.5, -8)
      .caja(0.3, 0.05, 16, linea, 14, 0.5, 0).caja(0.3, 0.05, 16, linea, -14, 0.5, 0).oval(3, 3, 0.05, linea, 0, 0.5, 0, 0.9);
    for (const s of [-1, 1]) e.caja(0.3, 3, 0.3, '#6b7280', s * 13.6, 0.5, 0).caja(0.3, 0.3, 2.4, '#e5e7eb', s * 13.6, 3.2, 0);
    for (const x of [-14, 0, 14]) for (const z of [-9, 9]) e.cil(0.3, 0.3, 6.5, '#6b7280', x, 0.3, z, 6);
    const arco = new THREE.CylinderGeometry(11, 11, 31, 18, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2);
    arco.scale(1, 0.38, 1).translate(0, 6.8, 0);
    e.piezas.push({ g: arco, color: '#cbd5e1' });
    e.caja(32, 0.3, 0.3, '#6b7280', 0, 6.7, 9).caja(32, 0.3, 0.3, '#6b7280', 0, 6.7, -9)
      .caja(26, 0.7, 1.4, '#9ca3af', 0, 0.3, -11.5).arbol(-16, 12, 8);
    return { piezas: e.piezas, radio: 22, losa: [34, 24] };
  }
  if (/patinaje/.test(tipo)) {
    e.oval(22, 13, 0.3, '#9aa0a6', 0, 0, 0).oval(19.5, 10.5, 0.1, '#d4d4d8', 0, 0.3, 0, 0.58).oval(8, 4.2, 0.2, '#4d9a3a', 0, 0.3, 0)
      .oval(19.6, 10.6, 1, '#e5e7eb', 0, 0.3, 0, 0.97).oval(8.3, 4.5, 0.6, '#e5e7eb', 0, 0.3, 0, 0.96)
      .caja(10, 2.6, 5, '#e5e7eb', 0, 0, -18).caja(10.6, 0.4, 5.6, LIMA, 0, 2.6, -18)
      .arbol(-20, 14, 7).arbol(20, 14, 7);
    return { piezas: e.piezas, radio: 26, losa: [48, 36] };
  }
  if (/piscina/.test(tipo)) {
    // piscina con borde, carriles, escaleras, piscina infantil, sillas de sol y una cubierta con sombra
    const w = 46, d = 24, AGUA = '#38bdf8', BORDE = '#f1f5f9';
    e.caja(w + 18, 0.3, d + 20, '#d9d3c4', 0, 0, 0)
      .caja(w + 3, 0.8, 1.5, BORDE, 0, 0.3, d / 2 + 0.75).caja(w + 3, 0.8, 1.5, BORDE, 0, 0.3, -d / 2 - 0.75)
      .caja(1.5, 0.8, d, BORDE, w / 2 + 0.75, 0.3, 0).caja(1.5, 0.8, d, BORDE, -w / 2 - 0.75, 0.3, 0)
      .caja(w, 0.65, d, AGUA, 0, 0.3, 0);
    for (let k = -2; k <= 2; k++) e.caja(w - 4, 0.05, 0.3, '#1d4ed8', 0, 0.96, k * 4.4);
    for (const s of [-1, 1]) e.cil(0.25, 0.25, 2, '#c5cbd1', s * (w / 2 - 3), 0.3, d / 2 + 0.2, 6).cil(0.25, 0.25, 2, '#c5cbd1', s * (w / 2 - 6), 0.3, d / 2 + 0.2, 6);
    e.caja(0.3, 0.05, d, '#e5e7eb', -w / 2 + 2, 0.96, 0)                                      // línea de la zona de salida
      .caja(16, 0.8, 12, BORDE, w / 2 + 18, 0.3, -4).caja(14, 0.9, 10, '#67e8f9', w / 2 + 18, 0.3, -4);  // piscina infantil
    for (let k = 0; k < 6; k++) e.caja(2.2, 0.7, 5, '#fef3c7', -w / 2 + 4 + k * 4, 0.3, d / 2 + 6.5).caja(2.2, 1.3, 1, '#fef3c7', -w / 2 + 4 + k * 4, 0.8, d / 2 + 9);
    for (const x of [-12, 12]) for (const z of [-d / 2 - 7, -d / 2 - 12]) e.cil(0.3, 0.3, 6, '#6b7280', x, 0.3, z, 6);
    e.caja(28, 0.3, 7.5, '#ef4444', 0, 6.2, -d / 2 - 9.5).arbol(-w / 2 - 6, -d / 2 - 6, 8).arbol(w / 2 + 6, d / 2 + 8, 8);
    return { piezas: e.piezas, radio: 40, losa: [w + 22, d + 22] };
  }
  // bicrós: óvalo de tierra con una fila de lomos y rampa de partida
  e.oval(28, 16, 0.3, '#9aa0a6', 0, 0, 0).oval(24, 12, 0.25, '#a8774a', 0, 0.3, 0, 0.62);
  for (let k = 0; k < 7; k++) e.monticulo(2.8, 1.6, '#8a5f36', -16 + k * 5.4, 0.3, -10);
  for (let k = 0; k < 5; k++) e.monticulo(2.6, 1.4, '#8a5f36', 14 - k * 5.4, 0.3, 10);
  e.caja(8, 3.4, 5, '#6b7280', -22, 0.3, 0).caja(8.4, 0.3, 5.4, LIMA, -22, 3.7, 0).caja(0.3, 1.6, 12, '#c4342d', -26, 0.3, 0)
    .caja(18, 0.5, 5, '#9ca3af', 0, 0.3, 19).arbol(-24, 14, 7);
  return { piezas: e.piezas, radio: 32, losa: [60, 38] };
}

export const DEPORTE: ModeladorCategoria = {
  categoria: 'deporte',
  modelar: (e, _tipo, t) => deporte(e, t),
};
