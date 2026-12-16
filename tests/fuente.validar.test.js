import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarEstructura } from '../src/fuente/validar.js';
import { libroConEstructura } from './util/libroFuente.js';

const cods = (l) => l.map((e) => e.codigo);

test('estructura completa: válida y sin errores', () => {
  const v = validarEstructura(libroConEstructura());
  assert.equal(v.ok, true);
  assert.deepEqual(v.errores, []);
});

test('hoja faltante: error bloqueante que nombra la hoja', () => {
  const v = validarEstructura(libroConEstructura({ sinHoja: 'KIT' }));
  assert.equal(v.ok, false);
  assert.deepEqual(v.errores.map((e) => [e.codigo, e.hoja]), [['HOJA_FALTANTE', 'KIT']]);
});

test('columna requerida ausente: error con hoja y columna', () => {
  const v = validarEstructura(libroConEstructura({ sinColumna: ['Computer', 'Employee_Code'] }));
  assert.equal(v.ok, false);
  assert.deepEqual(v.errores.map((e) => [e.codigo, e.hoja, e.columna]), [['COLUMNA_FALTANTE', 'Computer', 'Employee_Code']]);
  assert.match(v.errores[0].mensaje, /Employee_Code/);
});

test('columna con alternativas: basta una; sin ninguna es error y las lista', () => {
  const libro = libroConEstructura({ sinColumna: ['Computer', 'Activo Fijo GCoE'] });
  libro.hojas.Computer.columnas.push('Activo Gallagher'); // la alternativa sí existe
  assert.equal(validarEstructura(libro).ok, true);
  const v = validarEstructura(libroConEstructura({ sinColumna: ['Computer', 'Activo Fijo GCoE'] }));
  assert.equal(v.ok, false);
  assert.match(v.errores[0].mensaje, /"Activo Fijo GCoE" o "Activo Gallagher"/);
});

test('encabezado en otra fila: el mensaje indica dónde parece estar', () => {
  const libro = libroConEstructura();
  libro.hojas.Monitor = { columnas: ['Col A'], filas: [{ _fila: 2, 'Col A': 'texto' }, { _fila: 3, 'Col A': ' Employee_Code ' }] };
  const v = validarEstructura(libro);
  const e = v.errores.find((x) => x.hoja === 'Monitor' && x.columna === 'Employee_Code');
  assert.match(e.mensaje, /fila 3/);
  assert.match(e.mensaje, /se esperaba en la fila 1/);
});

test('Staff_control: el encabezado se espera en la fila 2', () => {
  const libro = libroConEstructura();
  libro.hojas.Staff_control = { columnas: [], filas: [{ _fila: 4, x: 'Oracle ID' }] };
  const e = validarEstructura(libro).errores.find((x) => x.columna === 'Oracle ID');
  assert.match(e.mensaje, /se esperaba en la fila 2/);
});

test('hoja sin filas: solo advertencia', () => {
  const libro = libroConEstructura();
  libro.hojas.Headset.filas = [];
  const v = validarEstructura(libro);
  assert.equal(v.ok, true);
  assert.deepEqual(v.advertencias.map((a) => [a.codigo, a.hoja]), [['HOJA_VACIA', 'Headset']]);
});

test('columnas opcionales ausentes: advertencia, no error (serial en Docking no es obligatorio)', () => {
  const v = validarEstructura(libroConEstructura({ sinColumnas: [['Computer', 'RAM'], ['Docking', 'Serial']] }));
  assert.equal(v.ok, true);
  assert.ok(cods(v.advertencias).every((c) => c === 'COLUMNA_OPCIONAL_FALTANTE'));
  const ids = v.advertencias.map((a) => `${a.hoja}|${a.columna}`);
  assert.ok(ids.includes('Computer|RAM') && ids.includes('Docking|Serial'));
});
