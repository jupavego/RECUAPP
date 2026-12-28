// Modelos de árbol compartidos por todas las teselas (arboles.glb), para los scripts que leen el tileset.
// scripts/compartir_arboles.mjs deja en cada tesela las instancias de los árboles y un triángulo sin área en lugar del modelo;
// el nodo dice cuál es en extras.modelo.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const ARCHIVO_MODELOS = 'arboles.glb';

/** id del modelo → su primitiva, o un mapa vacío si las teselas aún llevan los modelos dentro. */
export async function leerModelos(io, carpeta) {
  const ruta = join(carpeta, ARCHIVO_MODELOS), modelos = new Map();
  if (!existsSync(ruta)) return modelos;
  const doc = await io.readBinary(readFileSync(ruta));
  for (const n of doc.getRoot().listNodes()) modelos.set(n.getExtras().modelo, n.getMesh().listPrimitives()[0]);
  return modelos;
}

/** La primitiva de un nodo de tesela: la del modelo compartido si el nodo lo pide; si no, la suya. */
export function primitivaDe(nodo, prim, modelos) {
  const id = nodo.getExtras().modelo;
  if (!id) return prim;
  const m = modelos.get(id);
  if (!m) throw new Error(`el modelo de árbol ${id} no está en ${ARCHIVO_MODELOS}`);
  return m;
}
