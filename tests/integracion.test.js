/**
 * Prueba contra el inventario REAL. Se salta si no se indica el archivo:
 *   HV_INVENTARIO=/ruta/GCOE_IT_STOCK_INVENTORY.xlsx npm test
 * Verifica las cifras que se conocían de la demo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { leerLibro } from '../src/lector/leerLibro.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { reporteCalidad } from '../src/calidad/reporteCalidad.js';
import { HOJA_PERSONAS, HOJAS_ACTIVOS } from '../src/dominio/config.js';

const ruta = process.env.HV_INVENTARIO;
const hayArchivo = Boolean(ruta && existsSync(ruta));

test('inventario real: cifras conocidas', { skip: !hayArchivo && 'defina HV_INVENTARIO' }, () => {
  const libro = leerLibro(new Uint8Array(readFileSync(ruta)), [
    { nombre: HOJA_PERSONAS.nombre, filaEncabezado: HOJA_PERSONAS.filaEncabezado },
    ...Object.keys(HOJAS_ACTIVOS).map((nombre) => ({ nombre, filaEncabezado: 1 })),
  ]);
  assert.deepEqual(libro.hojasFaltantes, []);
  const modelo = construirModelo(libro);
  const { resumen } = reporteCalidad(modelo, libro);

  // 563 filas con Oracle ID = 561 personas + 2 códigos genéricos (Office_Connecta_80 / _120)
  assert.equal(modelo.personas.size + modelo.lectura.personasGenericas.length, 563);
  assert.equal(resumen.personas, 561);
  // 10 filas de activos con código que no existe en Staff_control (como en la demo)
  assert.equal(resumen.filasConCodigoNoEncontrado, 10);
  assert.equal(resumen.personasConComputador, 438);
  assert.equal(resumen.hallazgosPorRegla.R03, 4); // 2 seriales de computador repetidos
});
