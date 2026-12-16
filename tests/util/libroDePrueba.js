/**
 * Arma en memoria un Excel pequeño con la misma forma que el inventario real
 * (Staff_control con encabezado en la fila 2, hojas de activos con encabezado en la fila 1)
 * y lo pasa por el lector real. Así las pruebas no dependen de datos de empleados.
 */
import * as XLSX from 'xlsx';
import { leerLibro } from '../../src/lector/leerLibro.js';
import { HOJA_PERSONAS, HOJAS_ACTIVOS } from '../../src/dominio/config.js';

const ERR_NA = { t: 'e', v: 42, w: '#N/A' };
const d = (iso) => new Date(iso + 'T00:00:00Z');

export function libroDePrueba() {
  const staffEnc = [' Oracle ID', 'Name', 'Designation', 'Correo Corporativo', 'Hiring process status', 'Reporting Officer', 'Computer'];
  const staff = [
    [], // fila 1 vacía, como en el inventario real
    staffEnc,
    ['100', 'Ana Prueba', 'Analista', 'Ana@Test.com', 'Hired', 'Jefe Uno'],
    [200, 'Beto Prueba', 'Analista', ERR_NA, 'Dismissed', 'Jefe Uno'], // id numérico + correo con #N/A
    ['300', 'Caro Prueba', 'Analista', 'caro@test.com', 'dismissed', 'Jefe Dos'], // variante de estado
    ['Office_Connecta_80', 'Office_Connecta_80', null, null, 'Hired', null], // genérico en Staff
    ['100', 'Ana Repetida', null, null, 'Hired', null], // Oracle ID duplicado
    [null, 'Sin Id Persona', null, null, null, null], // nombre sin id
    [null, null, null, null, null, null, 'NO'], // fila fantasma: solo una fórmula con valor, como en el inventario real
  ];

  const encActivo = ['Item', 'Sub_Item', 'SubCategory', 'Serial', 'Employee_Code'];
  const computer = [
    [...encActivo, 'Activo Fijo GCoE', 'Activo Gallagher', 'Nombre PC', 'Purchase_Month'],
    ['Computer', 'HP Uno', 'HP Std', 'ABC1 ', 100, 'GCoE-1', 1001, 'BOGNABC1', d('2025-07-01')],
    ['Computer', 'Lenovo Dos', 'Lenovo', 'abc1', '200', 'GCoE-2', 1002, null, d('2025-07-01')], // serial repetido (otra capitalización)
    ['Computer', 'MacBook', 'Apple', 'M1', 300, 'GCoE-3', 1003, null, d('2026-05-01')],
    ['Computer', 'HP Dos', 'HP Std', 'H2', 300, 'GCoE-4', 1004, null, d('2025-07-01')],
    ['Computer', 'HP Sin Datos', 'HP Std', null, null, null, null, null, null], // en stock, sin serial ni activo
    ['Computer', 'HP Garantía', 'HP Std', 'G1', 'Equipo para garantia', 'GCoE-5', null, null, null],
    ['Computer', 'HP Oficina', 'HP Std', 'O1', 'Office_Calle_120', 'GCoE-6', null, null, null],
  ];
  const monitor = [
    [...encActivo, 'Activo Fijo GCOE', 'Activo Fijo Gallagher', 'Modelo'],
    ['Monitor', 'Samsung', 'Std', null, 100, 'GCoE-M1', null, null],
  ];
  const docking = [
    [...encActivo, 'Activo Fijo'],
    ['Docking', 'Dock A', 'Std', null, 100, null],
    ['Docking', 'Dock B', 'Std', null, 100, null],
    [null, null, null, null, 'Revisado con datos del 22/06 IT con 46 en stock', null], // nota al pie
    [null, null, null, null, null, null], // ruido
  ];
  const kit = [
    [...encActivo, 'Activo Fijo'],
    ['KIT', 'Logitech MK470', 'Logitech', null, 100, null],
    ['KIT', 'Logitech MK470', 'Logitech', null, 100, null],
  ];
  const headset = [
    [...encActivo, 'Activo Fijo'],
    ['Headset', 'Diadema H390', null, null, 100, null],
  ];

  const wb = XLSX.utils.book_new();
  const hojas = { [HOJA_PERSONAS.nombre]: staff, Computer: computer, Monitor: monitor, Docking: docking, KIT: kit, Headset: headset };
  for (const [nombre, aoa] of Object.entries(hojas)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), nombre);
  }
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellDates: true });
  return leerLibro(new Uint8Array(bytes), [
    { nombre: HOJA_PERSONAS.nombre, filaEncabezado: HOJA_PERSONAS.filaEncabezado },
    ...Object.keys(HOJAS_ACTIVOS).map((nombre) => ({ nombre, filaEncabezado: 1 })),
  ]);
}
