/** Dobles de prueba para la capa de fuentes: archivos, handles e IndexedDB falsos (sin datos reales). */

export const bytesZip = (n = 64) => { const b = new Uint8Array(n); b[0] = 0x50; b[1] = 0x4b; return b; };

export const errorDom = (name, msg) => Object.assign(new Error(msg ?? name), { name });

export function archivoFalso({ bytes = bytesZip(), nombre = 'inventario.xlsx', modificado = 1_700_000_000_000, tamano, leer } = {}) {
  return {
    name: nombre,
    size: tamano ?? bytes.length,
    lastModified: modificado,
    arrayBuffer: leer ?? (async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
  };
}

/** Handle que PROHÍBE cualquier intento de escritura: si el código lo toca, la prueba falla. */
export function handleFalso({ permiso = 'granted', alPedir = 'granted', getFile, pedirLanza } = {}) {
  const llamadas = { query: 0, request: 0, getFile: 0 };
  const base = {
    name: 'inventario.xlsx',
    kind: 'file',
    llamadas,
    async queryPermission() { llamadas.query++; return permiso; },
    async requestPermission() { llamadas.request++; if (pedirLanza) throw pedirLanza; return alPedir; },
    async getFile() { llamadas.getFile++; return getFile ? getFile(llamadas.getFile) : archivoFalso(); },
  };
  return new Proxy(base, {
    get(t, p) {
      if (['createWritable', 'remove', 'move'].includes(p)) throw new Error(`Escritura prohibida: ${String(p)}`);
      return t[p];
    },
  });
}

export const sinEspera = async () => {};

/** IndexedDB mínimo (una base, un almacén) para probar el contenedor del handle. */
export function idbFalso() {
  const bases = new Map();
  return {
    bases,
    open(nombre) {
      const req = {};
      queueMicrotask(() => {
        let datos = bases.get(nombre);
        const nueva = !datos;
        if (nueva) { datos = new Map(); bases.set(nombre, datos); }
        req.result = {
          createObjectStore() { return {}; },
          close() {},
          transaction() {
            const tx = {};
            const op = (fn) => {
              const r = {};
              queueMicrotask(() => { r.result = fn(); r.onsuccess?.(); queueMicrotask(() => tx.oncomplete?.()); });
              return r;
            };
            tx.objectStore = () => ({
              get: (k) => op(() => datos.get(k)),
              put: (v, k) => op(() => { datos.set(k, v); return k; }),
              delete: (k) => op(() => { datos.delete(k); }),
            });
            return tx;
          },
        };
        if (nueva) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}
