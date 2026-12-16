/** Conexión con las APIs del navegador (recibe `ventana` y `documento` para poder probarse sin navegador). */
import { ErrorFuente } from './errores.js';
import { crearFuenteArchivoLocal } from './archivoLocal.js';
import { crearFuenteCarpetaSync } from './carpetaSync.js';
import { crearAlmacenIndexedDB } from './almacen.js';

const TIPOS_XLSX = [{
  description: 'Libro de Excel',
  accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] },
}];

/**
 * Selector con <input type="file">: funciona en cualquier navegador.
 * El input se agrega al documento (oculto) mientras dura la selección: un input suelto puede ser
 * eliminado por el navegador antes de disparar "change" y el botón parecería no hacer nada.
 * Además la promesa SIEMPRE termina: si el navegador no avisa la cancelación, se detecta al volver el foco.
 */
export function elegirArchivoPorInput(documento, { esperaCancelacionMs = 1500 } = {}) {
  return new Promise((resolver, rechazar) => {
    const input = documento.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx';
    if (input.style) input.style.display = 'none';
    documento.body?.appendChild(input);
    const ventana = documento.defaultView;
    let terminado = false;
    const terminar = (fn, valor) => {
      if (terminado) return;
      terminado = true;
      ventana?.removeEventListener?.('focus', alVolverElFoco);
      input.remove?.();
      fn(valor);
    };
    const cancelar = () => terminar(rechazar, new ErrorFuente('SELECCION_CANCELADA'));
    function alVolverElFoco() {
      setTimeout(() => { if (!terminado && !input.files?.[0]) cancelar(); }, esperaCancelacionMs);
    }
    input.addEventListener('change', () => {
      const archivo = input.files?.[0];
      if (archivo) terminar(resolver, archivo); else cancelar();
    });
    input.addEventListener('cancel', cancelar);
    ventana?.addEventListener?.('focus', alVolverElFoco);
    input.click();
  });
}

/** Selector con showOpenFilePicker (devuelve un handle reutilizable). */
export function crearSelectorHandle(ventana) {
  return async () => {
    try {
      const [handle] = await ventana.showOpenFilePicker({ multiple: false, types: TIPOS_XLSX });
      return handle;
    } catch (e) {
      if (e?.name === 'AbortError') throw new ErrorFuente('SELECCION_CANCELADA');
      throw e;
    }
  };
}

/** Elige la mejor fuente disponible: carpeta sincronizada si hay File System Access API; si no, selección manual. */
export function crearFuenteDeNavegador({ ventana = globalThis, documento = globalThis.document, almacen, opcionesLectura } = {}) {
  if (typeof ventana.showOpenFilePicker === 'function') {
    return crearFuenteCarpetaSync({
      selector: crearSelectorHandle(ventana),
      almacen: almacen ?? crearAlmacenIndexedDB(ventana.indexedDB),
      opcionesLectura,
    });
  }
  return crearFuenteArchivoLocal({ elegir: () => elegirArchivoPorInput(documento), opcionesLectura });
}
