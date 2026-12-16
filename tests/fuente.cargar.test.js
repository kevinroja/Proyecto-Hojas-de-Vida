import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorFuente } from '../src/fuente/errores.js';
import { cargarInventario, crearGestorInventario, hojasDelInventario } from '../src/fuente/cargar.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { libroConEstructura } from './util/libroFuente.js';
import { bytesZip } from './util/fuenteFalsa.js';

const fuenteCon = (bytes = bytesZip()) => ({
  id: 'prueba',
  async obtenerLibro() { return { bytes, nombre: 'inv.xlsx', modificado: new Date(2026, 10, 27), tamano: bytes.length }; },
});
const AHORA = () => new Date(2026, 10, 27, 9, 0);
const base = { construir: construirModelo, ahora: AHORA };

test('hojasDelInventario: Staff_control con encabezado en la fila 2 y las 5 hojas de activos en la fila 1', () => {
  const h = hojasDelInventario();
  assert.deepEqual(h[0], { nombre: 'Staff_control', filaEncabezado: 2 });
  assert.deepEqual(h.slice(1).map((x) => x.nombre), ['Computer', 'Monitor', 'Docking', 'KIT', 'Headset']);
  assert.ok(h.slice(1).every((x) => x.filaEncabezado === 1));
});

test('primera carga: devuelve modelo, validación, origen y sin comparación', async () => {
  const r = await cargarInventario(fuenteCon(), { ...base, leer: () => libroConEstructura() });
  assert.equal(r.modelo.personas.size, 1);
  assert.equal(r.cambios, null);
  assert.deepEqual(r.origen, { fuente: 'prueba', nombre: 'inv.xlsx', modificado: new Date(2026, 10, 27), tamano: 64, leidoEn: AHORA() });
});

test('segunda carga: compara contra la anterior', async () => {
  const primera = await cargarInventario(fuenteCon(), { ...base, leer: () => libroConEstructura() });
  const c = (id) => ({ 'Oracle ID': id, Name: `P${id}`, Division: 'A', 'Correo Corporativo': 'a@t.com', 'Hiring process status': 'Hired' });
  const segunda = await cargarInventario(fuenteCon(), { ...base, anterior: primera, leer: () => libroConEstructura({ filasPersonas: [c('100'), c('200')] }) });
  assert.deepEqual(segunda.cambios.personasNuevas.map((p) => p.oracleId), ['200']);
});

test('estructura inválida: ESTRUCTURA_INVALIDA con el detalle de cada problema', async () => {
  await assert.rejects(
    cargarInventario(fuenteCon(), { ...base, leer: () => libroConEstructura({ sinColumna: ['Monitor', 'Serial'] }) }),
    (e) => e instanceof ErrorFuente && e.codigo === 'ESTRUCTURA_INVALIDA' && /Monitor/.test(e.message) && e.detalle.errores.length === 1,
  );
});

test('archivo que SheetJS no puede abrir: ARCHIVO_ILEGIBLE', async () => {
  await assert.rejects(
    cargarInventario(fuenteCon(), { ...base, leer: () => { throw new Error('zip corrupto'); } }),
    (e) => e instanceof ErrorFuente && e.codigo === 'ARCHIVO_ILEGIBLE',
  );
});

test('errores de la fuente se propagan tal cual', async () => {
  const fuente = { id: 'x', obtenerLibro: async () => { throw new ErrorFuente('PERMISO_DENEGADO'); } };
  await assert.rejects(cargarInventario(fuente, { ...base, leer: () => libroConEstructura() }), (e) => e.codigo === 'PERMISO_DENEGADO');
});

test('gestor: una carga inválida conserva la carga vigente; la siguiente válida la reemplaza', async () => {
  let libro = libroConEstructura();
  const gestor = crearGestorInventario({ fuente: fuenteCon(), leer: () => libro, ...base });
  assert.equal(gestor.actual, null);
  const buena = await gestor.actualizar();
  assert.equal(gestor.actual, buena);

  libro = libroConEstructura({ sinHoja: 'Computer' });
  await assert.rejects(gestor.actualizar(), (e) => e.codigo === 'ESTRUCTURA_INVALIDA');
  assert.equal(gestor.actual, buena); // intacta

  libro = libroConEstructura();
  const nueva = await gestor.actualizar();
  assert.notEqual(nueva, buena);
  assert.equal(nueva.cambios.sinCambios, true);
});
