/**
 * Orquesta una carga del inventario: fuente -> bytes -> lectura -> validación -> modelo -> cambios.
 * `leer` y `construir` se inyectan (en la app: leerLibro y construirModelo), de modo que esta capa
 * no depende de SheetJS y se prueba con datos sintéticos.
 */
import { HOJA_PERSONAS, HOJAS_ACTIVOS } from '../dominio/config.js';
import { ErrorFuente } from './errores.js';
import { validarEstructura } from './validar.js';
import { compararInventarios } from './comparar.js';

/** Hojas a leer y su fila de encabezado (misma lista que usa scripts/reporte.js). */
export function hojasDelInventario() {
  return [
    { nombre: HOJA_PERSONAS.nombre, filaEncabezado: HOJA_PERSONAS.filaEncabezado },
    ...Object.keys(HOJAS_ACTIVOS).map((nombre) => ({ nombre, filaEncabezado: 1 })),
  ];
}

/**
 * @returns {Promise<{libro, modelo, validacion, cambios, origen}>}
 * @throws {ErrorFuente} sin efectos sobre `anterior`
 */
export async function cargarInventario(fuente, { leer, construir, anterior = null, opcionesFuente = {}, ahora = () => new Date() }) {
  const origen = await fuente.obtenerLibro(opcionesFuente);

  let libro;
  try {
    libro = leer(origen.bytes, hojasDelInventario());
  } catch (e) {
    throw new ErrorFuente('ARCHIVO_ILEGIBLE', { detalle: { error: e?.message } });
  }

  const validacion = validarEstructura(libro);
  if (!validacion.ok) {
    throw new ErrorFuente('ESTRUCTURA_INVALIDA', {
      mensaje: `El archivo no tiene la estructura esperada del inventario: ${validacion.errores.map((e) => e.mensaje).join('; ')}`,
      detalle: validacion,
    });
  }

  const modelo = construir(libro);
  return {
    libro,
    modelo,
    validacion,
    cambios: compararInventarios(anterior?.modelo ?? null, modelo),
    origen: { fuente: fuente.id, nombre: origen.nombre, modificado: origen.modificado, tamano: origen.tamano, leidoEn: ahora() },
  };
}

/**
 * Mantiene la carga vigente en MEMORIA (nunca en disco). Una carga fallida no la reemplaza.
 */
export function crearGestorInventario({ fuente, leer, construir, ahora }) {
  let actual = null;
  return {
    get actual() { return actual; },
    async actualizar(opcionesFuente = {}) {
      const nueva = await cargarInventario(fuente, { leer, construir, anterior: actual, opcionesFuente, ahora });
      actual = nueva;
      return nueva;
    },
  };
}
