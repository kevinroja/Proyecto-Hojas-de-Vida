import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  limpiarEncabezado, limpiarTexto, normalizarId, normalizarSerial, claveSerial,
  normalizarCorreo, normalizarEstado,
} from '../src/dominio/normalizar.js';

test('limpiarEncabezado quita espacios y saltos de línea', () => {
  assert.equal(limpiarEncabezado(' Oracle ID'), 'Oracle ID');
  assert.equal(limpiarEncabezado('Billable To Process \n(Y/N)'), 'Billable To Process (Y/N)');
  assert.equal(limpiarEncabezado(null), '');
});

test('normalizarId unifica número y texto', () => {
  assert.equal(normalizarId(5180569), '5180569');
  assert.equal(normalizarId('5180569'), '5180569');
  assert.equal(normalizarId('  5180569 '), '5180569');
  assert.equal(normalizarId('5180569.0'), '5180569');
});

test('normalizarId trata vacío y 0 como sin asignar', () => {
  for (const v of [null, undefined, '', '  ', 0, '0']) assert.equal(normalizarId(v), null);
});

test('normalizarId conserva códigos no numéricos', () => {
  assert.equal(normalizarId('Office_Connecta_80'), 'Office_Connecta_80');
  assert.equal(normalizarId('5245384-2'), '5245384-2');
});

test('serial: se recorta pero conserva capitalización; la clave ignora mayúsculas', () => {
  assert.equal(normalizarSerial('5CD451FWVN '), '5CD451FWVN');
  assert.equal(claveSerial('abc1 '), 'ABC1');
  assert.equal(claveSerial(null), null);
});

test('correo: válido en minúsculas; inválido o error -> null', () => {
  assert.equal(normalizarCorreo(' Ana@Test.com '), 'ana@test.com');
  for (const v of [null, '', '0', '#N/A', 'sin arroba']) assert.equal(normalizarCorreo(v), null);
});

test('estado: unifica variantes y avisa cuando había variante', () => {
  assert.deepEqual(normalizarEstado('Hired'), { estado: 'Hired', variante: false });
  assert.deepEqual(normalizarEstado('dismissed'), { estado: 'Dismissed', variante: true });
  assert.deepEqual(normalizarEstado('DIsmissed'), { estado: 'Dismissed', variante: true });
  assert.deepEqual(normalizarEstado(null), { estado: null, variante: false });
});
