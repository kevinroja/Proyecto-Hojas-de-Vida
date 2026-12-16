import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libroDePrueba } from './util/libroDePrueba.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { reporteCalidad } from '../src/calidad/reporteCalidad.js';

const libro = libroDePrueba();
const { resumen, hallazgos } = reporteCalidad(construirModelo(libro), libro);
const de = (regla) => hallazgos.filter((h) => h.regla === regla);

test('R01 huérfanos: texto libre y nota al pie, con pista', () => {
  assert.equal(de('R01').length, 2);
  assert.ok(de('R01').some((h) => h.oracleId === 'Equipo para garantia'));
  assert.ok(de('R01').some((h) => /nota o un total/.test(h.detalle)));
});

test('R02 genéricos: un hallazgo agrupado por código y hoja', () => {
  assert.equal(de('R02').length, 1);
  assert.match(de('R02')[0].detalle, /NO figura en Staff_control/);
});

test('R03 serial duplicado ignora mayúsculas y recorta espacios', () => {
  assert.equal(de('R03').length, 2);
});

test('R04 solo audita serial en computador y monitor (no en docking/kit/headset)', () => {
  const hojas = new Set(de('R04').map((h) => h.hoja));
  assert.deepEqual([...hojas].sort(), ['Computer', 'Monitor']);
});

test('R05 activo fijo faltante en computador / monitor', () => {
  assert.equal(de('R05').length, 1);
});

test('R06 persona con equipos sin correo; R08 no vigentes con equipos; R11 sin computador', () => {
  assert.equal(de('R06').length, 1); // Beto
  assert.equal(de('R08').length, 2); // Beto y Caro
  assert.equal(de('R11').length, 0);
});

test('R07 persona con dos computadores es informativo', () => {
  assert.equal(de('R07').length, 1);
  assert.equal(de('R07')[0].severidad, 'info');
});

test('R09 error de fórmula, R10 estado con variante, R12 id duplicado, R13 sin id, R14 genérico en Staff', () => {
  assert.equal(de('R09').length, 1);
  assert.equal(de('R10').length, 1);
  assert.equal(de('R12').length, 1);
  assert.equal(de('R13').length, 1);
  assert.equal(de('R14').length, 1);
});

test('resumen coherente', () => {
  assert.equal(resumen.personas, 3);
  assert.equal(resumen.personasConActivos, 3);
  assert.equal(resumen.personasConComputador, 3);
  assert.equal(resumen.activosHuerfanos, 2);
  assert.equal(resumen.filasConCodigoNoEncontrado, 3); // 2 huérfanos + 1 genérico fuera de Staff
  assert.equal(resumen.totalHallazgos, hallazgos.length);
});
