import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compararInventarios } from '../src/fuente/comparar.js';

const P = (id, nombre = `P${id}`) => [id, { oracleId: id, nombre }];
const A = (tipo, serial, cod, extra = {}) => ({ tipo, serial, activoFijo: null, subItem: 'X', codigoEmpleado: cod, ...extra });
const M = (personas, activos) => ({ personas: new Map(personas.map((p) => P(...[].concat(p)))), activos });

test('primera carga: no hay comparación', () => {
  assert.equal(compararInventarios(null, M(['1'], [])), null);
});

test('sin diferencias: sinCambios', () => {
  const a = M(['1'], [A('computador', 'S1', '1')]);
  const b = M(['1'], [A('computador', 'S1', '1')]);
  const c = compararInventarios(a, b);
  assert.equal(c.sinCambios, true);
});

test('personas nuevas y retiradas', () => {
  const c = compararInventarios(M(['1', '2'], []), M(['2', '3'], []));
  assert.deepEqual(c.personasNuevas, [{ oracleId: '3', nombre: 'P3' }]);
  assert.deepEqual(c.personasRetiradas, [{ oracleId: '1', nombre: 'P1' }]);
  assert.equal(c.sinCambios, false);
});

test('equipos nuevos y retirados; el serial se compara sin distinguir mayúsculas ni espacios', () => {
  const a = M(['1'], [A('computador', 'abc1', '1'), A('monitor', 'M1', '1')]);
  const b = M(['1'], [A('computador', 'ABC1 ', '1'), A('computador', 'NUEVO', '1')]);
  const c = compararInventarios(a, b);
  assert.deepEqual(c.equiposNuevos.map((e) => e.serial), ['NUEVO']);
  assert.deepEqual(c.equiposRetirados.map((e) => e.serial), ['M1']);
  assert.deepEqual(c.equiposReasignados, []);
});

test('reasignados: cambio de persona y paso de stock a persona', () => {
  const a = M(['1', '2'], [A('computador', 'S1', '1'), A('monitor', 'M1', null)]);
  const b = M(['1', '2'], [A('computador', 'S1', '2'), A('monitor', 'M1', '1')]);
  const c = compararInventarios(a, b);
  assert.deepEqual(c.equiposReasignados.map((e) => [e.serial, e.de, e.a]), [['S1', '1', '2'], ['M1', null, '1']]);
});

test('sin serial se usa el activo fijo; el mismo serial en computador y monitor no se confunde', () => {
  const a = M(['1'], [A('computador', null, '1', { activoFijo: 'af-1' }), A('monitor', 'X', '1')]);
  const b = M(['1'], [A('computador', null, '1', { activoFijo: 'AF-1' }), A('computador', 'X', '1')]);
  const c = compararInventarios(a, b);
  assert.deepEqual(c.equiposNuevos.map((e) => [e.tipo, e.serial]), [['computador', 'X']]);
  assert.deepEqual(c.equiposRetirados.map((e) => [e.tipo, e.serial]), [['monitor', 'X']]);
});

test('docking, kit y headset no entran en la comparación de equipos', () => {
  const c = compararInventarios(M(['1'], []), M(['1'], [A('docking', 'D1', '1'), A('kit', null, '1')]));
  assert.equal(c.sinCambios, true);
});
