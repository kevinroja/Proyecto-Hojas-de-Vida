/**
 * Validación de estructura del inventario ya leído (función pura).
 * Las hojas y columnas esperadas salen de dominio/config.js (único lugar a tocar si cambian).
 *  - Errores (bloquean la carga): hoja faltante o columna requerida ausente.
 *  - Advertencias (no bloquean): hoja sin filas o columna opcional ausente.
 */
import { HOJA_PERSONAS, HOJAS_ACTIVOS } from '../dominio/config.js';
import { limpiarEncabezado } from '../dominio/normalizar.js';

const candidatas = (c) => (Array.isArray(c) ? c : [c]);

const REQUERIDAS_PERSONAS = ['oracleId', 'nombre', 'division', 'correo', 'estado'];

function requisitos() {
  const lista = [{ hoja: HOJA_PERSONAS.nombre, filaEncabezado: HOJA_PERSONAS.filaEncabezado, columnas: HOJA_PERSONAS.columnas, requeridas: REQUERIDAS_PERSONAS }];
  for (const [hoja, cfg] of Object.entries(HOJAS_ACTIVOS)) {
    const requeridas = ['codigoEmpleado', 'subItem'];
    if (cfg.serialObligatorio) requeridas.push('serial');
    if (cfg.activoFijoObligatorio) requeridas.push('activoFijo');
    lista.push({ hoja, filaEncabezado: 1, columnas: cfg.columnas, requeridas });
  }
  return lista;
}

/** Si el encabezado esperado aparece como DATO en las primeras filas, probablemente está en otra fila. */
function buscarEncabezadoEnFilas(datos, nombres) {
  for (const fila of (datos.filas ?? []).slice(0, 10)) {
    for (const v of Object.values(fila)) {
      if (typeof v === 'string' && nombres.includes(limpiarEncabezado(v))) return fila._fila;
    }
  }
  return null;
}

/**
 * @param {{hojas:Object, hojasFaltantes?:string[]}} libro  Resultado de leerLibro()
 * @returns {{ok:boolean, errores:Array, advertencias:Array}}
 */
export function validarEstructura(libro) {
  const errores = [];
  const advertencias = [];
  const faltantes = new Set(libro.hojasFaltantes ?? []);

  for (const req of requisitos()) {
    const datos = libro.hojas?.[req.hoja];
    if (!datos || faltantes.has(req.hoja)) {
      errores.push({ codigo: 'HOJA_FALTANTE', hoja: req.hoja, mensaje: `Falta la hoja "${req.hoja}"` });
      continue;
    }
    const presentes = new Set(datos.columnas ?? []);
    for (const [clave, def] of Object.entries(req.columnas)) {
      const opciones = candidatas(def);
      if (opciones.some((o) => presentes.has(o))) continue;
      const nombres = opciones.map((o) => `"${o}"`).join(' o ');
      if (req.requeridas.includes(clave)) {
        const fila = buscarEncabezadoEnFilas(datos, opciones);
        const pista = fila ? ` (el encabezado parece estar en la fila ${fila}; se esperaba en la fila ${req.filaEncabezado})` : '';
        errores.push({ codigo: 'COLUMNA_FALTANTE', hoja: req.hoja, columna: opciones[0], mensaje: `Hoja "${req.hoja}": falta la columna ${nombres}${pista}` });
      } else {
        advertencias.push({ codigo: 'COLUMNA_OPCIONAL_FALTANTE', hoja: req.hoja, columna: opciones[0], mensaje: `Hoja "${req.hoja}": no se encontró la columna opcional ${nombres}` });
      }
    }
    if ((datos.filas ?? []).length === 0) {
      advertencias.push({ codigo: 'HOJA_VACIA', hoja: req.hoja, mensaje: `La hoja "${req.hoja}" no tiene filas con datos` });
    }
  }
  return { ok: errores.length === 0, errores, advertencias };
}
