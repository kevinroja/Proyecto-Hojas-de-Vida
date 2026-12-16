/**
 * Lee Referencias_computadores.xlsx: hoja Catalogo (encabezado en la fila 4) y hoja Equipos (fila 1).
 * `leer` es leerLibro (se inyecta para no depender de SheetJS en esta capa).
 */
import { HOJAS_REFERENCIAS } from './constantes.js';
import { COLUMNAS_CATALOGO, COLUMNAS_EQUIPOS } from './importador.js';

export function leerArchivoReferencias(bytes, leer) {
  const libro = leer(bytes, HOJAS_REFERENCIAS);
  if (libro.hojasFaltantes.length) throw new Error(`Faltan hojas en el archivo de referencias: ${libro.hojasFaltantes.join(', ')}`);
  const verificar = (hoja, columnas, nombres) => {
    const faltan = nombres.filter((n) => !libro.hojas[hoja].columnas.includes(n));
    if (faltan.length) throw new Error(`Hoja "${hoja}": faltan las columnas ${faltan.map((n) => `"${n}"`).join(', ')}`);
  };
  verificar('Catalogo', libro.hojas.Catalogo, Object.values(COLUMNAS_CATALOGO));
  verificar('Equipos', libro.hojas.Equipos, [COLUMNAS_EQUIPOS.serial, COLUMNAS_EQUIPOS.subItem, COLUMNAS_EQUIPOS.referenciaFinal, COLUMNAS_EQUIPOS.regla]);
  return { catalogo: libro.hojas.Catalogo.filas, equipos: libro.hojas.Equipos.filas };
}
