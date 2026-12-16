import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolverActivoFijo, construirModelo } from '../src/dominio/modelo.js';
import { construirActas, construirTodas } from '../src/acta/construirActa.js';
import { reporteCalidad } from '../src/calidad/reporteCalidad.js';

const GCOE = 'Activo Fijo GCoE';
const GALL = 'Activo Gallagher';
const cols = [GCOE, GALL];
const codigos = (a) => a.advertencias.map((x) => x.codigo);

test('activo fijo: GCoE primero y, si no hay, Gallagher', () => {
  assert.deepEqual(resolverActivoFijo({ [GCOE]: 'GCoE-1', [GALL]: 'G-1' }, cols), { activoFijo: 'GCoE-1', pendiente: false });
  assert.deepEqual(resolverActivoFijo({ [GCOE]: null, [GALL]: 'G-1' }, cols), { activoFijo: 'G-1', pendiente: false });
  assert.deepEqual(resolverActivoFijo({ [GCOE]: '0', [GALL]: 'G-1' }, cols), { activoFijo: 'G-1', pendiente: false });
});

test('"Pendiente Activo" es un activo pendiente: se salta al Gallagher; sin Gallagher queda pendiente', () => {
  assert.deepEqual(resolverActivoFijo({ [GCOE]: 'Pendiente Activo', [GALL]: 'G-1' }, cols), { activoFijo: 'G-1', pendiente: false });
  assert.deepEqual(resolverActivoFijo({ [GCOE]: 'Pendiente Activo' }, cols), { activoFijo: null, pendiente: true });
  assert.deepEqual(resolverActivoFijo({ [GCOE]: '  pendiente   activo ', [GALL]: 'Pendiente' }, cols), { activoFijo: null, pendiente: true });
});

test('sin ningún activo: ni real ni pendiente', () => {
  assert.deepEqual(resolverActivoFijo({ [GCOE]: null, [GALL]: '0' }, cols), { activoFijo: null, pendiente: false });
});

test('un nombre que solo empieza con "pendiente" no se confunde con el texto de relleno', () => {
  assert.deepEqual(resolverActivoFijo({ [GCOE]: 'Pendiente-123' }, cols), { activoFijo: 'Pendiente-123', pendiente: false });
});

// ---------- Integración con modelo, actas y calidad ----------
let n = 3;
const f = (o) => ({ _fila: n++, ...o });
const libro = () => ({
  errores: [], hojasFaltantes: [],
  hojas: {
    Staff_control: { filas: [
      f({ 'Oracle ID': 1, Name: 'Ana', Division: 'X', 'Correo Corporativo': 'a@t.com', 'Hiring process status': 'Hired' }),
      f({ 'Oracle ID': 2, Name: 'Beto', Division: 'X', 'Correo Corporativo': 'b@t.com', 'Hiring process status': 'Hired' }),
      f({ 'Oracle ID': 3, Name: 'Caro', Division: 'X', 'Correo Corporativo': 'c@t.com', 'Hiring process status': 'Hired' }),
      f({ 'Oracle ID': 4, Name: 'Dani', Division: 'X', 'Correo Corporativo': 'd@t.com', 'Hiring process status': 'Hired' }),
    ] },
    Computer: { filas: [
      f({ Employee_Code: 1, Sub_Item: 'HPProBook440G10', Serial: 'S1', [GCOE]: 'Pendiente Activo', [GALL]: 'G-1' }), // cae al Gallagher
      f({ Employee_Code: 2, Sub_Item: 'HPProBook440G10', Serial: 'S2', [GCOE]: 'Pendiente Activo' }),               // pendiente
      f({ Employee_Code: 3, Sub_Item: 'HPProBook440G10', Serial: 'S3' }),                                           // sin activo
      f({ Employee_Code: 4, Sub_Item: 'HPProBook440G10', Serial: 'S4', [GCOE]: 'GCoE-4' }),                         // normal
    ] },
    Monitor: { filas: [
      f({ Employee_Code: 2, Sub_Item: 'Monitor_Samsung', 'Activo Fijo GCOE': 'Pendiente Activo' }),                  // sin serial y pendiente
    ] },
    Docking: { filas: [] }, KIT: { filas: [] }, Headset: { filas: [] },
  },
});
const lib = libro();
const modelo = construirModelo(lib);
const acta = (id) => construirActas(modelo, id, { fecha: new Date(2026, 10, 12) })[0];

test('modelo: activoPendiente solo cuando no hay ningún activo real', () => {
  const pc = (serial) => modelo.activos.find((a) => a.hoja === 'Computer' && a.serial === serial);
  assert.deepEqual([pc('S1').activoFijo, pc('S1').activoPendiente], ['G-1', false]);
  assert.deepEqual([pc('S2').activoFijo, pc('S2').activoPendiente], [null, true]);
  assert.deepEqual([pc('S3').activoFijo, pc('S3').activoPendiente], [null, false]);
  assert.deepEqual([pc('S4').activoFijo, pc('S4').activoPendiente], ['GCoE-4', false]);
});

test('acta: el Gallagher alimenta el encabezado; pendiente y sin activo dan alertas distintas', () => {
  assert.equal(acta('1').activoEncabezado, 'G-1');
  assert.deepEqual(codigos(acta('1')).filter((c) => /ACTIVO/.test(c)), []);
  assert.ok(codigos(acta('2')).includes('ACTIVO_PENDIENTE'));
  assert.ok(!codigos(acta('2')).includes('COMPUTADOR_SIN_ACTIVO'));
  assert.ok(codigos(acta('3')).includes('COMPUTADOR_SIN_ACTIVO'));
  assert.ok(!codigos(acta('3')).includes('ACTIVO_PENDIENTE'));
  assert.deepEqual(codigos(acta('4')), []);
});

test('acta con activo pendiente: el encabezado no imprime el texto de relleno', () => {
  assert.equal(acta('2').activoEncabezado, 'S2'); // sin activo real, se usa el serial
  assert.doesNotMatch(String(acta('2').activoEncabezado), /pendiente/i);
});

test('monitor sin serial y con activo pendiente: alerta específica', () => {
  const mon = acta('2').advertencias.find((a) => a.codigo === 'MONITOR_SIN_ID');
  assert.match(mon.detalle, /pendiente de asignar/);
});

test('calidad: R15 reporta los pendientes y R05 solo los que no tienen nada', () => {
  const { resumen, hallazgos } = reporteCalidad(modelo, lib);
  const de = (r) => hallazgos.filter((h) => h.regla === r);
  assert.equal(de('R15').length, 2); // computador S2 y el monitor
  assert.deepEqual(de('R05').map((h) => `${h.hoja}`), ['Computer']); // solo S3
  assert.equal(resumen.activosConActivoPendiente, 2);
});

test('construirTodas sigue generando un acta por computador', () => {
  assert.equal(construirTodas(modelo, { fecha: new Date(2026, 10, 12) }).actas.length, 4);
});
