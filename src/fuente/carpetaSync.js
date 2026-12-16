/**
 * Fuente "carpeta sincronizada" (opción A): el inventario vive en SharePoint, la biblioteca se
 * sincroniza con OneDrive y la herramienta lee ese archivo con la File System Access API.
 * Solo lectura: no se usa createWritable ni se guarda ninguna copia de los datos.
 */
import { ErrorFuente } from './errores.js';
import { leerArchivo } from './lectura.js';

/**
 * @param {{selector: () => Promise<FileSystemFileHandle>, almacen: object, opcionesLectura?: object}} p
 */
export function crearFuenteCarpetaSync({ selector, almacen, opcionesLectura = {} }) {
  // Un fallo del almacén (p. ej. IndexedDB bloqueado) nunca debe impedir cargar el inventario.
  const seguro = async (fn, defecto = null) => { try { return await fn(); } catch { return defecto; } };

  async function elegirHandle() {
    const handle = await selector();
    await seguro(() => almacen.guardar({ handle, nombre: handle.name }));
    return handle;
  }

  async function asegurarPermiso(handle) {
    if (typeof handle.queryPermission !== 'function') return;
    try {
      let estado = await handle.queryPermission({ mode: 'read' });
      if (estado !== 'granted' && typeof handle.requestPermission === 'function') {
        estado = await handle.requestPermission({ mode: 'read' }); // requiere un clic del operador
      }
      if (estado !== 'granted') throw new ErrorFuente('PERMISO_DENEGADO');
    } catch (e) {
      if (e instanceof ErrorFuente) throw e;
      throw new ErrorFuente('PERMISO_DENEGADO', { detalle: { error: e?.name } });
    }
  }

  return {
    id: 'carpeta-sincronizada',
    etiqueta: 'Inventario en carpeta sincronizada (SharePoint/OneDrive)',

    async recordado() {
      const r = await seguro(() => almacen.obtener());
      return r ? { nombre: r.nombre } : null;
    },

    async olvidar() { await seguro(() => almacen.olvidar()); },

    /** @param {{elegir?:boolean}} [o]  elegir=true fuerza seleccionar otro archivo */
    async obtenerLibro({ elegir = false } = {}) {
      let handle = null;
      if (!elegir) handle = (await seguro(() => almacen.obtener()))?.handle ?? null;
      if (!handle) handle = await elegirHandle();
      try {
        await asegurarPermiso(handle);
        return await leerArchivo(() => handle.getFile(), opcionesLectura);
      } catch (e) {
        if (e instanceof ErrorFuente && e.codigo === 'ARCHIVO_NO_ENCONTRADO') await seguro(() => almacen.olvidar());
        throw e;
      }
    },
  };
}
