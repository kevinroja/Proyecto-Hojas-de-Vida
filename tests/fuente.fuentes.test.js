import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorFuente } from '../src/fuente/errores.js';
import { leerArchivo } from '../src/fuente/lectura.js';
import { crearFuenteArchivoLocal } from '../src/fuente/archivoLocal.js';
import { crearFuenteCarpetaSync } from '../src/fuente/carpetaSync.js';
import { crearAlmacenMemoria, crearAlmacenIndexedDB } from '../src/fuente/almacen.js';
import { crearFuenteDeNavegador, crearSelectorHandle, elegirArchivoPorInput } from '../src/fuente/navegador.js';
import { archivoFalso, handleFalso, errorDom, bytesZip, sinEspera, idbFalso } from './util/fuenteFalsa.js';

const codigo = (c) => (e) => e instanceof ErrorFuente && e.codigo === c;
const OPC = { esperar: sinEspera, tiempoMaxMs: 25 };

// ---------- Archivo local ----------
test('archivo local: devuelve bytes, nombre y fecha de modificación', async () => {
  const f = crearFuenteArchivoLocal({ elegir: async () => archivoFalso({ nombre: 'inv.xlsx', modificado: 1_700_000_000_000 }) });
  const r = await f.obtenerLibro();
  assert.equal(r.nombre, 'inv.xlsx');
  assert.equal(r.modificado.getTime(), 1_700_000_000_000);
  assert.equal(r.bytes.length, 64);
  assert.equal(r.tamano, 64);
});

// ---------- Carpeta sincronizada: selección y permisos ----------
test('carpeta sincronizada: sin handle guardado se pide elegir y se recuerda solo el handle y el nombre', async () => {
  const almacen = crearAlmacenMemoria();
  const h = handleFalso();
  let llamadas = 0;
  const f = crearFuenteCarpetaSync({ selector: async () => { llamadas++; return h; }, almacen, opcionesLectura: OPC });
  assert.equal(await f.recordado(), null);
  await f.obtenerLibro();
  assert.equal(llamadas, 1);
  assert.deepEqual(Object.keys(await almacen.obtener()).sort(), ['handle', 'nombre']);
  assert.deepEqual(await f.recordado(), { nombre: 'inventario.xlsx' });
});

test('con handle recordado y permiso concedido: lee sin pedir permiso ni volver a elegir', async () => {
  const almacen = crearAlmacenMemoria();
  const h = handleFalso({ permiso: 'granted' });
  await almacen.guardar({ handle: h, nombre: h.name });
  const f = crearFuenteCarpetaSync({ selector: async () => { throw new Error('no debe elegir'); }, almacen, opcionesLectura: OPC });
  const r = await f.obtenerLibro();
  assert.equal(r.nombre, 'inventario.xlsx');
  assert.equal(h.llamadas.request, 0);
});

test('elegir=true fuerza seleccionar otro archivo', async () => {
  const almacen = crearAlmacenMemoria();
  await almacen.guardar({ handle: handleFalso(), nombre: 'viejo.xlsx' });
  const nuevo = handleFalso();
  const f = crearFuenteCarpetaSync({ selector: async () => nuevo, almacen, opcionesLectura: OPC });
  await f.obtenerLibro({ elegir: true });
  assert.equal(nuevo.llamadas.getFile, 1);
});

test('permiso en "prompt": se solicita; si se deniega o la solicitud falla, PERMISO_DENEGADO', async () => {
  const hOk = handleFalso({ permiso: 'prompt', alPedir: 'granted' });
  const f1 = crearFuenteCarpetaSync({ selector: async () => hOk, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await f1.obtenerLibro();
  assert.equal(hOk.llamadas.request, 1);

  const hNo = handleFalso({ permiso: 'prompt', alPedir: 'denied' });
  const f2 = crearFuenteCarpetaSync({ selector: async () => hNo, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await assert.rejects(f2.obtenerLibro(), codigo('PERMISO_DENEGADO'));

  const hErr = handleFalso({ permiso: 'prompt', pedirLanza: errorDom('SecurityError') });
  const f3 = crearFuenteCarpetaSync({ selector: async () => hErr, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await assert.rejects(f3.obtenerLibro(), codigo('PERMISO_DENEGADO'));
});

test('solo lectura: el handle prohíbe createWritable/remove/move y la carga no lo toca', async () => {
  const h = handleFalso();
  const f = crearFuenteCarpetaSync({ selector: async () => h, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await assert.doesNotReject(f.obtenerLibro());
  assert.throws(() => h.createWritable, /Escritura prohibida/);
});

test('un almacén que falla no impide cargar el inventario', async () => {
  const roto = { guardar: async () => { throw new Error('IDB bloqueado'); }, obtener: async () => { throw new Error('IDB bloqueado'); }, olvidar: async () => { throw new Error('x'); } };
  const f = crearFuenteCarpetaSync({ selector: async () => handleFalso(), almacen: roto, opcionesLectura: OPC });
  assert.equal((await f.obtenerLibro()).nombre, 'inventario.xlsx');
  assert.equal(await f.recordado(), null);
});

// ---------- Lectura robusta ----------
test('archivo en la nube: NotReadableError o tiempo excedido -> ARCHIVO_EN_LA_NUBE', async () => {
  const hNR = handleFalso({ getFile: async () => { throw errorDom('NotReadableError'); } });
  const f1 = crearFuenteCarpetaSync({ selector: async () => hNR, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await assert.rejects(f1.obtenerLibro(), (e) => codigo('ARCHIVO_EN_LA_NUBE')(e) && /Mantener siempre en este dispositivo/.test(e.message));

  const colgado = archivoFalso({ leer: () => new Promise(() => {}) });
  await assert.rejects(leerArchivo(async () => colgado, { ...OPC, reintentos: 2 }), codigo('ARCHIVO_EN_LA_NUBE'));
});

test('fallo transitorio: reintenta y acierta a la 3.ª; si siempre falla -> ARCHIVO_BLOQUEADO', async () => {
  const h = handleFalso({ getFile: (n) => { if (n < 3) throw errorDom('NoModificationAllowedError'); return archivoFalso(); } });
  const f = crearFuenteCarpetaSync({ selector: async () => h, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await f.obtenerLibro();
  assert.equal(h.llamadas.getFile, 3);

  const hMal = handleFalso({ getFile: () => { throw new Error('ocupado'); } });
  const f2 = crearFuenteCarpetaSync({ selector: async () => hMal, almacen: crearAlmacenMemoria(), opcionesLectura: OPC });
  await assert.rejects(f2.obtenerLibro(), codigo('ARCHIVO_BLOQUEADO'));
  assert.equal(hMal.llamadas.getFile, 3);
});

test('lectura incompleta: tamaño distinto o firma ZIP inválida -> ARCHIVO_INCOMPLETO; se recupera si luego llega completo', async () => {
  await assert.rejects(leerArchivo(async () => archivoFalso({ tamano: 999 }), OPC), codigo('ARCHIVO_INCOMPLETO'));
  await assert.rejects(leerArchivo(async () => archivoFalso({ bytes: new Uint8Array(64) }), OPC), codigo('ARCHIVO_INCOMPLETO'));
  await assert.rejects(leerArchivo(async () => archivoFalso({ bytes: new Uint8Array(0) }), OPC), codigo('ARCHIVO_INCOMPLETO'));
  let n = 0;
  const r = await leerArchivo(async () => archivoFalso({ bytes: ++n < 2 ? new Uint8Array(64) : bytesZip() }), OPC);
  assert.equal(r.bytes[0], 0x50);
  assert.equal(n, 2);
});

test('archivo movido o borrado: ARCHIVO_NO_ENCONTRADO sin reintentos y se olvida el handle', async () => {
  const almacen = crearAlmacenMemoria();
  const h = handleFalso({ getFile: async () => { throw errorDom('NotFoundError'); } });
  await almacen.guardar({ handle: h, nombre: h.name });
  const f = crearFuenteCarpetaSync({ selector: async () => { throw new Error('no'); }, almacen, opcionesLectura: OPC });
  await assert.rejects(f.obtenerLibro(), codigo('ARCHIVO_NO_ENCONTRADO'));
  assert.equal(h.llamadas.getFile, 1);
  assert.equal(await almacen.obtener(), null);
});

// ---------- Almacén IndexedDB ----------
test('almacén IndexedDB: guarda solo handle y nombre, recupera y olvida', async () => {
  const idb = idbFalso();
  const almacen = crearAlmacenIndexedDB(idb);
  assert.equal(await almacen.obtener(), null);
  const h = handleFalso();
  await almacen.guardar({ handle: h, nombre: 'inventario.xlsx', extra: 'no debe guardarse' });
  const r = await almacen.obtener();
  assert.deepEqual(Object.keys(r).sort(), ['handle', 'nombre']);
  assert.equal(r.handle, h);
  await almacen.olvidar();
  assert.equal(await almacen.obtener(), null);
});

test('sin IndexedDB disponible: el almacén cae a memoria', async () => {
  const almacen = crearAlmacenIndexedDB(undefined);
  await almacen.guardar({ handle: handleFalso(), nombre: 'a.xlsx' });
  assert.equal((await almacen.obtener()).nombre, 'a.xlsx');
});

// ---------- Navegador ----------
test('sin showOpenFilePicker cae a la selección manual; con la API usa la carpeta sincronizada', () => {
  assert.equal(crearFuenteDeNavegador({ ventana: {}, documento: {} }).id, 'archivo-local');
  const conApi = crearFuenteDeNavegador({ ventana: { showOpenFilePicker: async () => [] }, documento: {} });
  assert.equal(conApi.id, 'carpeta-sincronizada');
});

test('selector de handle: devuelve el primero; AbortError -> SELECCION_CANCELADA', async () => {
  const h = handleFalso();
  assert.equal(await crearSelectorHandle({ showOpenFilePicker: async () => [h] })(), h);
  const cancelar = crearSelectorHandle({ showOpenFilePicker: async () => { throw errorDom('AbortError'); } });
  await assert.rejects(cancelar(), codigo('SELECCION_CANCELADA'));
});

function documentoFalso(archivo) {
  const input = { escuchas: {}, files: [], addEventListener(t, fn) { this.escuchas[t] = fn; }, click() { this.files = archivo ? [archivo] : []; this.escuchas[archivo ? 'change' : 'cancel']?.(); } };
  return { createElement: () => input, input };
}

test('selección por input: resuelve con el archivo y rechaza al cancelar', async () => {
  const f = archivoFalso();
  const doc = documentoFalso(f);
  assert.equal(await elegirArchivoPorInput(doc), f);
  assert.equal(doc.input.accept, '.xlsx');
  await assert.rejects(elegirArchivoPorInput(documentoFalso(null)), codigo('SELECCION_CANCELADA'));
});
