/**
 * Genera el reporte de calidad de datos a partir del inventario.
 *
 * Uso:  node scripts/reporte.js ruta/al/inventario.xlsx
 * Salida: salida/reporte_calidad.xlsx  y  salida/reporte_calidad.json
 * (la carpeta salida/ está en .gitignore: contiene datos de empleados)
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { leerLibro } from '../src/lector/leerLibro.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { reporteCalidad, REGLAS } from '../src/calidad/reporteCalidad.js';
import { HOJA_PERSONAS, HOJAS_ACTIVOS } from '../src/dominio/config.js';

const ruta = process.argv[2];
if (!ruta) {
  console.error('Uso: node scripts/reporte.js ruta/al/inventario.xlsx');
  process.exit(1);
}

const bytes = new Uint8Array(readFileSync(ruta));
const libro = leerLibro(bytes, [
  { nombre: HOJA_PERSONAS.nombre, filaEncabezado: HOJA_PERSONAS.filaEncabezado },
  ...Object.keys(HOJAS_ACTIVOS).map((nombre) => ({ nombre, filaEncabezado: 1 })),
]);
if (libro.hojasFaltantes.length) console.warn('Hojas no encontradas:', libro.hojasFaltantes.join(', '));

const modelo = construirModelo(libro);
const { resumen, hallazgos } = reporteCalidad(modelo, libro);

mkdirSync('salida', { recursive: true });
writeFileSync('salida/reporte_calidad.json', JSON.stringify({ resumen, hallazgos }, null, 2));

// --- Excel para revisar ---
const orden = { alta: 0, media: 1, info: 2 };
const filasHallazgos = [...hallazgos]
  .sort((a, b) => orden[a.severidad] - orden[b.severidad] || a.regla.localeCompare(b.regla))
  .map((h) => ({ Regla: h.regla, Severidad: h.severidad, Hoja: h.hoja, Fila: h.fila, 'Oracle ID': h.oracleId ?? '', Detalle: h.detalle }));
const filasResumen = [
  ...Object.entries(resumen).filter(([, v]) => typeof v !== 'object').map(([k, v]) => ({ Indicador: k, Valor: v })),
  ...Object.entries(resumen.activosPorHoja).map(([k, v]) => ({ Indicador: `activos en ${k}`, Valor: v })),
  ...Object.entries(resumen.hallazgosPorRegla).map(([k, v]) => ({ Indicador: `${k} · ${REGLAS[k]}`, Valor: v })),
];
const wb = XLSX.utils.book_new();
const wsRes = XLSX.utils.json_to_sheet(filasResumen);
wsRes['!cols'] = [{ wch: 85 }, { wch: 10 }];
const wsHal = XLSX.utils.json_to_sheet(filasHallazgos);
wsHal['!cols'] = [{ wch: 7 }, { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 12 }, { wch: 120 }];
XLSX.utils.book_append_sheet(wb, wsRes, 'Resumen');
XLSX.utils.book_append_sheet(wb, wsHal, 'Hallazgos');
XLSX.writeFile(wb, 'salida/reporte_calidad.xlsx');

console.log(JSON.stringify(resumen, null, 2));
console.log('\nReporte en salida/reporte_calidad.xlsx');
