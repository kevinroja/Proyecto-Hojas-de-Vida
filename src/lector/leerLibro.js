/**
 * Lectura del Excel con SheetJS. Funciona igual en Node y en el navegador:
 * recibe los bytes del archivo (no toca el disco).
 *
 * - Lee el VALOR calculado de las fórmulas (no la fórmula).
 * - Las celdas con error de fórmula (#N/A, #REF!...) se devuelven como null
 *   y se registran en `errores`, para poder reportarlas.
 * - Limpia los encabezados.
 */
import * as XLSX from 'xlsx';
import { limpiarEncabezado } from '../dominio/normalizar.js';

/**
 * @param {ArrayBuffer|Uint8Array|Buffer} datos  Bytes del .xlsx
 * @param {Array<{nombre:string, filaEncabezado?:number}>} hojas  Hojas a leer
 * @returns {{hojas: Object, errores: Array, hojasFaltantes: string[]}}
 */
export function leerLibro(datos, hojas) {
  const wb = XLSX.read(datos, {
    type: 'array',
    cellDates: true,
    cellFormula: false,
    cellStyles: false,
    cellHTML: false,
    sheets: hojas.map((h) => h.nombre),
  });

  const resultado = { hojas: {}, errores: [], hojasFaltantes: [] };

  for (const { nombre, filaEncabezado = 1 } of hojas) {
    const ws = wb.Sheets[nombre];
    if (!ws || !ws['!ref']) {
      resultado.hojasFaltantes.push(nombre);
      continue;
    }
    const rango = XLSX.utils.decode_range(ws['!ref']);
    const filaEnc0 = filaEncabezado - 1; // base 0

    // Encabezados (se ignoran los vacíos; si hay repetidos gana el primero)
    const columnas = []; // { indice, nombre }
    const vistos = new Set();
    for (let c = rango.s.c; c <= rango.e.c; c++) {
      const celda = ws[XLSX.utils.encode_cell({ r: filaEnc0, c })];
      const enc = limpiarEncabezado(celda ? celda.v : '');
      if (enc && !vistos.has(enc)) {
        vistos.add(enc);
        columnas.push({ indice: c, nombre: enc });
      }
    }

    const filas = [];
    for (let r = filaEnc0 + 1; r <= rango.e.r; r++) {
      const fila = { _fila: r + 1 }; // número de fila tal como se ve en Excel
      let tieneDatos = false;
      for (const { indice, nombre: col } of columnas) {
        const celda = ws[XLSX.utils.encode_cell({ r, c: indice })];
        let valor = null;
        if (celda) {
          if (celda.t === 'e') {
            resultado.errores.push({ hoja: nombre, fila: r + 1, columna: col, valor: celda.w ?? String(celda.v) });
          } else if (celda.v !== undefined && celda.v !== '') {
            valor = celda.v;
          }
        }
        if (valor !== null) tieneDatos = true;
        fila[col] = valor;
      }
      if (tieneDatos) filas.push(fila);
    }
    resultado.hojas[nombre] = { columnas: columnas.map((c) => c.nombre), filas };
  }
  return resultado;
}
