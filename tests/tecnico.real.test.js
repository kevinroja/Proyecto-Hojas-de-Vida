/**
 * Prueba contra el archivo de control REAL. Se salta si no se indica:
 *   HV_REFERENCIAS=/ruta/Referencias_computadores.xlsx npm test
 * Comprueba que el importador reproduce la hoja Equipos (551 equipos) sin inventar nada.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { leerLibro } from '../src/lector/leerLibro.js';
import { leerArchivoReferencias } from '../src/tecnico/lectorReferencias.js';
import { compararConHojaEquipos } from './util/golden.js';

const ruta = process.env.HV_REFERENCIAS;
const hayArchivo = Boolean(ruta && existsSync(ruta));

test('archivo de referencias real: el plan reproduce la hoja Equipos', { skip: !hayArchivo && 'defina HV_REFERENCIAS' }, () => {
  const filas = leerArchivoReferencias(new Uint8Array(readFileSync(ruta)), leerLibro);
  const { plan, distintos } = compararConHojaEquipos(filas);

  assert.equal(plan.equipos.length, filas.equipos.length, 'un equipo por fila de la hoja Equipos');
  assert.deepEqual(plan.discrepancias, [], 'la regla del serial 5CD y los alias reproducen la referencia de cada equipo');
  assert.deepEqual(plan.cola.filter((c) => c.tipo === 'alias_en_conflicto' || c.tipo === 'equipo_duplicado' || c.tipo === 'equipo_sin_serial'), []);
  assert.deepEqual(plan.advertencias, [], 'todos los valores del archivo se pueden normalizar');
  assert.deepEqual(distintos, [], 'los valores efectivos de los equipos que no son Mac coinciden con la hoja');
  // Activo fijo: "Pendiente Activo" no se guarda como activo
  assert.ok(plan.equipos.every((e) => !/pendiente/i.test(e.activo_fijo ?? '')));
});
