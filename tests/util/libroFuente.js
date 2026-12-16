/**
 * Libro sintético con la MISMA forma que devuelve leerLibro(), generado a partir de dominio/config.js,
 * para probar la validación y la carga sin SheetJS.
 */
import { HOJA_PERSONAS, HOJAS_ACTIVOS } from '../../src/dominio/config.js';

const primero = (c) => (Array.isArray(c) ? c[0] : c);

/** @param {{sinHoja?:string, sinColumna?:[string,string], sinColumnas?:Array<[string,string]>, filasPersonas?:Array}} o */
export function libroConEstructura({ sinHoja, sinColumna, sinColumnas = [], filasPersonas } = {}) {
  const quitar = new Set([...(sinColumna ? [sinColumna] : []), ...sinColumnas].map(([h, c]) => `${h}|${c}`));
  const hojas = {};
  const hojasFaltantes = [];
  const armar = (nombre, columnasCfg, fila) => {
    if (nombre === sinHoja) { hojasFaltantes.push(nombre); return; }
    const columnas = Object.values(columnasCfg).flatMap((c) => (Array.isArray(c) ? [c[0]] : [c])).filter((c) => !quitar.has(`${nombre}|${c}`));
    const f = Object.fromEntries(Object.entries(fila).filter(([c]) => columnas.includes(c)));
    hojas[nombre] = { columnas, filas: [{ _fila: 3, ...f }] };
  };

  const c = HOJA_PERSONAS.columnas;
  const personas = filasPersonas ?? [{ [c.oracleId]: '100', [c.nombre]: 'Ana Prueba', [c.division]: 'Área X', [c.correo]: 'ana@test.com', [c.estado]: 'Hired' }];
  armar(HOJA_PERSONAS.nombre, c, personas[0]);
  if (hojas[HOJA_PERSONAS.nombre]) hojas[HOJA_PERSONAS.nombre].filas = personas.map((p, i) => ({ _fila: 3 + i, ...p }));

  for (const [hoja, cfg] of Object.entries(HOJAS_ACTIVOS)) {
    const k = cfg.columnas;
    armar(hoja, k, {
      [k.codigoEmpleado]: '100',
      [k.subItem]: `X-${hoja}`,
      [k.serial]: `S-${hoja}`,
      [primero(k.activoFijo)]: `AF-${hoja}`,
    });
  }
  return { hojas, errores: [], hojasFaltantes };
}
