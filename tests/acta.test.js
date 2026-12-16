import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libroActa } from './util/libroActa.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { construirActas, construirTodas, inferirMarca } from '../src/acta/construirActa.js';
import { CELDAS, valoresDeActa, serieExcel } from '../src/acta/mapaPlantilla.js';

const modelo = construirModelo(libroActa());
const FECHA = new Date(2026, 10, 12);
const actas = (id) => construirActas(modelo, id, { fecha: FECHA });
const codigos = (a) => a.advertencias.map((x) => x.codigo);

test('persona completa: encabezado, computador, monitor y periféricos', () => {
  const [a] = actas('100');
  assert.equal(a.activoEncabezado, 'GCoE-100');
  assert.deepEqual(a.persona, { oracleId: '100', nombre: 'Ana Completa', correo: 'ana@test.com', area: 'Área X' });
  assert.deepEqual(a.computador, { marca: 'HP', modelo: 'HPEliteBook840G11', serie: 'SER100', ram: '16GB', activoFijo: 'GCoE-100' });
  assert.deepEqual(a.monitores, { cantidad: 1, descripcion: 'Samsung S24', serial1: 'MON100', serial2: null });
  assert.equal(a.docking, 'Sí (2)');
  assert.equal(a.headset, 'Sí');
  assert.equal(a.comboteclado, 'Combo Teclado y Mouse Logitech MK470 Inalámbrico');
  assert.deepEqual(a.advertencias, []);
});

test('sin correo: queda vacío y se advierte; sin monitor/kit/docking: cantidad 0 y "No"', () => {
  const [a] = actas('200');
  assert.equal(a.persona.correo, null);
  assert.ok(codigos(a).includes('SIN_CORREO'));
  assert.equal(a.monitores.cantidad, 0);
  assert.equal(a.monitores.serial1, null);
  assert.equal(a.docking, 'No');
  assert.equal(a.comboteclado, 'No');
  assert.ok(codigos(a).includes('MARCA_NO_IDENTIFICADA')); // "Equipo Portatil"
});

test('dos computadores: un acta por equipo; el principal (compra más reciente) lleva los periféricos', () => {
  const r = actas('300');
  assert.equal(r.length, 2);
  assert.equal(r[0].computador.serie, 'SER300B');
  assert.equal(r[0].esPrincipal, true);
  assert.equal(r[1].computador.serie, 'SER300A');
  assert.equal(r[1].docking, null);
  assert.equal(r[1].monitores.cantidad, 0);
  assert.ok(codigos(r[1]).includes('VARIOS_COMPUTADORES'));
  assert.equal(r[0].computador.marca, 'Apple');
});

test('tres monitores: 2 en el formulario, el 3.º en Observaciones; monitor sin serial muestra el activo fijo', () => {
  const [a] = actas('600');
  assert.equal(a.monitores.cantidad, 3);
  assert.equal(a.monitores.serial1, 'MON600A');
  assert.equal(a.monitores.serial2, 'GCoE-M600B');
  assert.match(a.observaciones, /Monitor 3: .*MON600C/);
  assert.ok(codigos(a).includes('MONITOR_SIN_SERIAL'));
  assert.ok(codigos(a).includes('MONITORES_EXTRA'));
  assert.ok(codigos(a).includes('COMPUTADOR_SIN_SERIAL'));
  assert.equal(a.activoEncabezado, 'GCoE-600'); // sin serial, el activo fijo sigue siendo el del encabezado
});

test('persona no vigente: se genera con advertencia; sin computador: no hay acta', () => {
  assert.ok(codigos(actas('500')[0]).includes('NO_VIGENTE'));
  assert.deepEqual(actas('400'), []);
  assert.deepEqual(actas('999'), []);
});

test('construirTodas: informe de exclusiones', () => {
  const { actas: todas, excluidas, resumen } = construirTodas(modelo, { fecha: FECHA });
  assert.equal(todas.length, 6);
  assert.deepEqual(excluidas.map((e) => [e.oracleId, e.motivo]), [['400', 'SIN_COMPUTADOR']]);
  assert.equal(resumen.personasConActa, 5);
  assert.equal(resumen.actas, 6);
});

test('inferirMarca: nombres pegados, variantes y desconocidos', () => {
  assert.equal(inferirMarca('HPProbook440G10'), 'HP');
  assert.equal(inferirMarca('HP EliteBook 8 G1i 14 inch Notebook'), 'HP');
  assert.equal(inferirMarca('Portatil Lenovo ThinkPad L14 Gen 6'), 'Lenovo');
  assert.equal(inferirMarca('MacBook Pro 16'), 'Apple');
  assert.equal(inferirMarca('L14 G6 U7 16G 512G'), null);
  assert.equal(inferirMarca('Equipo Portatil'), null);
  assert.equal(inferirMarca(null), null);
});

test('mapa de celdas: ActaData -> celdas, sin vacíos, fecha como serie de Excel', () => {
  const [a] = actas('100');
  const v = Object.fromEntries(valoresDeActa(a).map((x) => [x.campo, x]));
  assert.equal(v.activoEncabezado.celda, 'A5');
  assert.equal(v.activoEncabezado.valor, 'Activo:____GCoE-100____');
  assert.equal(v.serie.celda, 'E12');
  assert.equal(v.docking.valor, 'Sí (2)');
  assert.equal(v.fecha.valor, serieExcel(FECHA));
  assert.equal(v.observaciones, undefined); // sin observaciones no se escribe
  const [b] = actas('200');
  assert.equal(valoresDeActa(b).some((x) => x.campo === 'correo'), false);
});

test('serieExcel: fechas conocidas', () => {
  assert.equal(serieExcel(new Date(2025, 7, 1)), 45870); // AB5 de la plantilla
  assert.equal(serieExcel(new Date(2026, 2, 11)), 46092); // P24 de la plantilla
});

test('mapa de celdas: todas las celdas son únicas y con formato A1', () => {
  const celdas = Object.values(CELDAS).map((c) => c.celda);
  assert.equal(new Set(celdas).size, celdas.length);
  for (const c of celdas) assert.match(c, /^[A-Z]{1,2}\d{1,2}$/);
});
