/** Fuente de respaldo: el operador elige el archivo (selector/input). Equivale al flujo actual. */
import { leerArchivo } from './lectura.js';

/**
 * @param {{elegir: () => Promise<File>, opcionesLectura?: object}} p
 */
export function crearFuenteArchivoLocal({ elegir, opcionesLectura = {} }) {
  return {
    id: 'archivo-local',
    etiqueta: 'Archivo local (selección manual)',
    async recordado() { return null; },
    async olvidar() {},
    async obtenerLibro() {
      const archivo = await elegir();
      return leerArchivo(async () => archivo, opcionesLectura);
    },
  };
}
