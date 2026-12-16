import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libroDePrueba } from './util/libroDePrueba.js';
import { construirModelo, equiposDePersona, elegirComputadorPrincipal } from '../src/dominio/modelo.js';

const libro = libroDePrueba();
const modelo = construirModelo(libro);

test('el lector limpia encabezados y reporta celdas con error', () => {
  assert.ok(libro.hojas.Staff_control.columnas.includes('Oracle ID'));
  assert.deepEqual(libro.errores.map((e) => [e.hoja, e.columna, e.valor]), [['Staff_control', 'Correo Corporativo', '#N/A']]);
});

test('personas: id numérico y texto se unifican, el genérico y el duplicado no cuentan', () => {
  assert.deepEqual([...modelo.personas.keys()].sort(), ['100', '200', '300']);
  assert.equal(modelo.personas.get('100').nombre, 'Ana Prueba'); // gana la primera aparición
  assert.equal(modelo.personas.get('100').correo, 'ana@test.com');
  assert.equal(modelo.personas.get('200').correo, null);
  assert.equal(modelo.personas.get('300').estado, 'Dismissed');
  assert.equal(modelo.personas.get('100').vigente, true);
  assert.equal(modelo.personas.get('300').vigente, false);
});

test('lectura: genéricos, duplicados, filas sin id y fantasmas se registran aparte', () => {
  assert.deepEqual(modelo.lectura.personasGenericas.map((g) => g.oracleId), ['Office_Connecta_80']);
  assert.deepEqual(modelo.lectura.idsDuplicados.map((d) => d.oracleId), ['100']);
  assert.equal(modelo.lectura.filasPersonaSinId.length, 1);
  assert.equal(modelo.lectura.filasFantasma, 1);
});

test('clasificación de activos: asignado, stock, huérfano, genérico', () => {
  const por = (clase) => modelo.activos.filter((a) => a.clase === clase);
  assert.equal(por('huerfano').length, 2); // "Equipo para garantia" + nota al pie de Docking
  assert.equal(por('generico').length, 1);
  assert.equal(por('stock').length, 1);
  assert.equal(modelo.activos.filter((a) => a.hoja === 'Computer' && a.clase === 'asignado').length, 4);
});

test('una nota al pie con código se conserva como huérfana; una fila vacía se ignora', () => {
  const nota = modelo.activos.find((a) => a.hoja === 'Docking' && a.sinIdentificacion);
  assert.ok(nota);
  assert.equal(nota.clase, 'huerfano');
  assert.equal(modelo.activos.filter((a) => a.hoja === 'Docking').length, 3);
});

test('activo fijo: se toma el primero con valor según la prioridad', () => {
  const hp = modelo.activos.find((a) => a.hoja === 'Computer' && a.serial === 'ABC1');
  assert.equal(hp.activoFijo, 'GCoE-1');
  assert.equal(hp.serial, 'ABC1'); // sin el espacio final
});

test('el computador principal es el de compra más reciente', () => {
  const eq = equiposDePersona(modelo, '300');
  assert.equal(eq.computadores.length, 2);
  assert.equal(eq.computadorPrincipal.subItem, 'MacBook');
  assert.equal(eq.computadores[0].subItem, 'MacBook'); // el principal va primero
});

test('sin fecha de compra, el computador con fecha gana y el empate se resuelve por fila', () => {
  const a = { fila: 5, fechaCompra: null };
  const b = { fila: 3, fechaCompra: new Date('2025-01-01') };
  const c = { fila: 2, fechaCompra: null };
  assert.equal(elegirComputadorPrincipal([a, b]), b);
  assert.equal(elegirComputadorPrincipal([a, c]), c);
  assert.equal(elegirComputadorPrincipal([]), null);
});

test('reglas de acta: docking y headset Sí/No con cantidad; kit con referencia', () => {
  const eq = equiposDePersona(modelo, '100');
  assert.deepEqual(eq.docking, { tiene: true, cantidad: 2 });
  assert.deepEqual(eq.headset, { tiene: true, cantidad: 1 });
  assert.deepEqual(eq.kit, { tiene: true, cantidad: 2, referencias: ['Logitech MK470'] });
  assert.equal(eq.monitores.length, 1);
  const sin = equiposDePersona(modelo, '200');
  assert.deepEqual(sin.docking, { tiene: false, cantidad: 0 });
  assert.deepEqual(sin.kit, { tiene: false, cantidad: 0, referencias: [] });
});
