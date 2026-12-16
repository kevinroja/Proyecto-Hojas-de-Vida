/**
 * Lectura robusta de un archivo del navegador (File). Solo LEE: nunca escribe ni guarda copias.
 *  - Reintenta los fallos transitorios (archivo ocupado, en sincronización, en la nube).
 *  - Verifica que lo leído esté completo: tamaño igual al declarado y firma ZIP ("PK") de un .xlsx.
 *  - Clasifica el error final en un ErrorFuente con código.
 */
import { ErrorFuente } from './errores.js';

const esperarReal = (ms) => new Promise((r) => setTimeout(r, ms));

function conTiempo(promesa, ms) {
  let id;
  const limite = new Promise((_, rechazar) => {
    id = setTimeout(() => rechazar(Object.assign(new Error('Tiempo de lectura excedido'), { name: 'TiempoExcedido' })), ms);
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(id));
}

function estaCompleto(bytes, archivo) {
  if (bytes.length === 0) return false;
  if (typeof archivo.size === 'number' && bytes.length !== archivo.size) return false;
  return bytes[0] === 0x50 && bytes[1] === 0x4b; // firma ZIP
}

/** Errores que no se arreglan reintentando. */
function aErrorFatal(e) {
  if (e instanceof ErrorFuente) return e;
  if (e?.name === 'NotFoundError') return new ErrorFuente('ARCHIVO_NO_ENCONTRADO');
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return new ErrorFuente('PERMISO_DENEGADO');
  return null;
}

/**
 * @param {() => Promise<File>} obtenerArchivo  Se invoca en cada intento (para ver el archivo actualizado)
 * @param {{reintentos?:number, esperaMs?:number, tiempoMaxMs?:number, esperar?:(ms:number)=>Promise<void>}} [opciones]
 * @returns {Promise<{bytes:Uint8Array, nombre:string, modificado:Date, tamano:number}>}
 */
export async function leerArchivo(obtenerArchivo, opciones = {}) {
  const { reintentos = 3, esperaMs = 500, tiempoMaxMs = 30000, esperar = esperarReal } = opciones;
  let causa = 'bloqueado';
  let detalle = null;

  for (let intento = 1; intento <= reintentos; intento++) {
    try {
      const archivo = await obtenerArchivo();
      const bytes = new Uint8Array(await conTiempo(archivo.arrayBuffer(), tiempoMaxMs));
      if (estaCompleto(bytes, archivo)) {
        return { bytes, nombre: archivo.name, modificado: new Date(archivo.lastModified), tamano: bytes.length };
      }
      causa = 'incompleto';
      detalle = { esperado: archivo.size, leido: bytes.length };
    } catch (e) {
      const fatal = aErrorFatal(e);
      if (fatal) throw fatal;
      causa = e?.name === 'TiempoExcedido' || e?.name === 'NotReadableError' ? 'nube' : 'bloqueado';
      detalle = { error: e?.name ?? 'Error' };
    }
    if (intento < reintentos) await esperar(esperaMs * intento);
  }

  const codigo = { nube: 'ARCHIVO_EN_LA_NUBE', incompleto: 'ARCHIVO_INCOMPLETO', bloqueado: 'ARCHIVO_BLOQUEADO' }[causa];
  throw new ErrorFuente(codigo, { detalle });
}
