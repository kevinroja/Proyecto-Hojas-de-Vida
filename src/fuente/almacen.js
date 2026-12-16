/**
 * Almacén del "handle" del archivo del inventario (para no volver a elegirlo cada vez).
 * Guarda SOLO { handle, nombre }: ningún dato del inventario ni de empleados.
 */
const BD = 'hv-fuente';
const TABLA = 'handles';
const CLAVE = 'inventario';

export function crearAlmacenMemoria() {
  let registro = null;
  return {
    async guardar({ handle, nombre }) { registro = { handle, nombre }; },
    async obtener() { return registro; },
    async olvidar() { registro = null; },
  };
}

function abrir(idb) {
  return new Promise((resolver, rechazar) => {
    const req = idb.open(BD, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(TABLA);
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rechazar(req.error ?? new Error('No se pudo abrir IndexedDB'));
  });
}

async function ejecutar(idb, modo, fn) {
  const db = await abrir(idb);
  try {
    return await new Promise((resolver, rechazar) => {
      const tx = db.transaction(TABLA, modo);
      const req = fn(tx.objectStore(TABLA));
      tx.oncomplete = () => resolver(req.result);
      tx.onerror = () => rechazar(tx.error ?? new Error('Error de IndexedDB'));
      tx.onabort = tx.onerror;
    });
  } finally {
    db.close?.();
  }
}

/** IndexedDB real del navegador; si no existe, cae a memoria (se pierde al cerrar). */
export function crearAlmacenIndexedDB(idb) {
  if (!idb) return crearAlmacenMemoria();
  return {
    guardar: ({ handle, nombre }) => ejecutar(idb, 'readwrite', (s) => s.put({ handle, nombre }, CLAVE)).then(() => {}),
    obtener: async () => (await ejecutar(idb, 'readonly', (s) => s.get(CLAVE))) ?? null,
    olvidar: () => ejecutar(idb, 'readwrite', (s) => s.delete(CLAVE)).then(() => {}),
  };
}
