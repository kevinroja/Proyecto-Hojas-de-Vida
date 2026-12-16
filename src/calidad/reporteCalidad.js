/**
 * Reporte de calidad de datos. No corrige nada: DETECTA y REPORTA.
 * Cada hallazgo tiene: regla, severidad, hoja, fila (de Excel), oracleId, detalle.
 *
 * Severidad: 'alta' (rompe o falsea un acta), 'media' (hay que corregir en el
 * inventario), 'info' (conviene saberlo, no es un error).
 */
import { HOJAS_ACTIVOS } from '../dominio/config.js';
import { claveSerial } from '../dominio/normalizar.js';

export const REGLAS = {
  R01: 'Activo con código de empleado que no existe en Staff_control (huérfano)',
  R02: 'Activo con código genérico (no es una persona): excluido de las actas',
  R03: 'Serial duplicado',
  R04: 'Activo sin serial (computador / monitor)',
  R05: 'Activo sin número de activo fijo (computador / monitor)',
  R06: 'Persona con equipos pero sin correo corporativo válido',
  R07: 'Persona con más de un computador',
  R08: 'Equipo asignado a una persona que no está vigente (Dismissed / No-Hired)',
  R09: 'Celda con error de fórmula (#N/A, #REF!...)',
  R10: 'Estado de contratación escrito con variantes',
  R11: 'Persona con equipos pero sin computador (el acta no tendría activo principal)',
  R12: 'Oracle ID duplicado en Staff_control',
  R13: 'Fila de Staff_control con nombre pero sin Oracle ID',
  R14: 'Código genérico dentro de Staff_control (no es una persona): excluido de las actas',
  R15: 'Activo fijo pendiente de asignar ("Pendiente Activo") en computador / monitor',
};

/**
 * @param {ReturnType<import('../dominio/modelo.js').construirModelo>} modelo
 * @param {{errores?:Array}} libro  Resultado de leerLibro() (para los errores de fórmula)
 */
export function reporteCalidad(modelo, libro = { errores: [] }) {
  const hallazgos = [];
  const add = (regla, severidad, h) => hallazgos.push({ regla, severidad, descripcionRegla: REGLAS[regla], ...h });

  const { personas, activos, lectura } = modelo;

  // --- Activos: huérfanos y genéricos ---
  for (const a of activos) {
    if (a.clase === 'huerfano') {
      add('R01', 'alta', {
        hoja: a.hoja, fila: a.fila, oracleId: a.codigoEmpleado,
        detalle: a.sinIdentificacion
          ? `Fila sin activo identificable (sin descripción, serial ni activo fijo) con código "${a.codigoEmpleado}". Parece una nota o un total, no un activo` + (a.pista ? `. ${a.pista}` : '')
          : `Código "${a.codigoEmpleado}" no existe en Staff_control (${a.subItem ?? 'sin descripción'}, activo ${a.activoFijo ?? 'sin activo fijo'})` + (a.pista ? `. ${a.pista}` : ''),
      });
    }
  }

  // R02 se agrupa por hoja y código: un código como Office_Connecta_80 puede tener cientos de activos.
  const genericos = new Map();
  for (const a of activos) {
    if (a.clase !== 'generico') continue;
    const k = `${a.hoja}|${a.codigoEmpleado}`;
    if (!genericos.has(k)) genericos.set(k, { hoja: a.hoja, codigo: a.codigoEmpleado, filas: [] });
    genericos.get(k).filas.push(a.fila);
  }
  for (const g of genericos.values()) {
    const enStaff = modelo.genericosEnStaff.has(g.codigo);
    add('R02', 'info', {
      hoja: g.hoja, fila: g.filas.length === 1 ? g.filas[0] : `${g.filas.length} filas`, oracleId: g.codigo,
      detalle: `Código genérico "${g.codigo}" con ${g.filas.length} activo(s) en ${g.hoja} (${enStaff ? 'figura en Staff_control' : 'NO figura en Staff_control'}): no se incluyen en ningún acta`,
    });
  }

  // --- Seriales duplicados (solo hojas con serial obligatorio) ---
  const porSerial = new Map();
  for (const a of activos) {
    if (!HOJAS_ACTIVOS[a.hoja].serialObligatorio) continue;
    const clave = claveSerial(a.serial);
    if (!clave) continue;
    const k = `${a.hoja}|${clave}`;
    if (!porSerial.has(k)) porSerial.set(k, []);
    porSerial.get(k).push(a);
  }
  for (const lista of porSerial.values()) {
    if (lista.length < 2) continue;
    for (const a of lista) {
      add('R03', 'alta', {
        hoja: a.hoja, fila: a.fila, oracleId: a.codigoEmpleado,
        detalle: `Serial "${a.serial}" repetido en ${lista.length} filas (${lista.map((x) => x.fila).join(', ')})`,
      });
    }
  }

  // --- Sin serial / sin activo fijo ---
  for (const a of activos) {
    const cfg = HOJAS_ACTIVOS[a.hoja];
    if (cfg.serialObligatorio && !a.serial) {
      add('R04', 'media', {
        hoja: a.hoja, fila: a.fila, oracleId: a.codigoEmpleado,
        detalle: `${a.subItem ?? 'Activo'} sin serial (activo ${a.activoFijo ?? 'sin activo fijo'})`,
      });
    }
    if (cfg.activoFijoObligatorio && !a.activoFijo && !a.activoPendiente) {
      add('R05', 'media', {
        hoja: a.hoja, fila: a.fila, oracleId: a.codigoEmpleado,
        detalle: `${a.subItem ?? 'Activo'} sin número de activo fijo (serial ${a.serial ?? 'sin serial'})`,
      });
    }
  }

  // Activo pendiente: no es lo mismo que "sin activo" (R05); se reporta aparte.
  for (const a of activos) {
    if (!a.activoPendiente || !HOJAS_ACTIVOS[a.hoja].activoFijoObligatorio) continue;
    add('R15', 'media', {
      hoja: a.hoja, fila: a.fila, oracleId: a.codigoEmpleado,
      detalle: `${a.subItem ?? 'Activo'} con activo fijo pendiente de asignar (serial ${a.serial ?? 'sin serial'})`,
    });
  }

  // --- Por persona ---
  const activosDe = new Map(); // oracleId -> activos asignados
  for (const a of activos) {
    if (a.clase !== 'asignado') continue;
    if (!activosDe.has(a.codigoEmpleado)) activosDe.set(a.codigoEmpleado, []);
    activosDe.get(a.codigoEmpleado).push(a);
  }
  let personasConComputador = 0;
  for (const [oracleId, lista] of activosDe) {
    const p = personas.get(oracleId);
    const computadores = lista.filter((a) => a.tipo === 'computador');
    if (computadores.length > 0) personasConComputador++;

    if (!p.correo) {
      add('R06', 'media', {
        hoja: 'Staff_control', fila: p._fila, oracleId,
        detalle: `${p.nombre ?? oracleId} tiene ${lista.length} activo(s) y no tiene correo corporativo válido (estado ${p.estado ?? 'sin estado'})`,
      });
    }
    if (computadores.length > 1) {
      add('R07', 'info', {
        hoja: 'Computer', fila: computadores.map((c) => c.fila).join(', '), oracleId,
        detalle: `${p.nombre ?? oracleId} tiene ${computadores.length} computadores (${computadores.map((c) => c.activoFijo ?? c.serial ?? 'sin id').join(', ')}): confirmar cuál es el principal`,
      });
    }
    if (!p.vigente) {
      add('R08', 'media', {
        hoja: 'Staff_control', fila: p._fila, oracleId,
        detalle: `${p.nombre ?? oracleId} figura como ${p.estado ?? 'sin estado'} y conserva ${lista.length} activo(s): ${lista.map((a) => a.tipo).join(', ')}`,
      });
    }
    if (computadores.length === 0) {
      add('R11', 'info', {
        hoja: 'Staff_control', fila: p._fila, oracleId,
        detalle: `${p.nombre ?? oracleId} tiene ${lista.length} activo(s) (${lista.map((a) => a.tipo).join(', ')}) pero ningún computador`,
      });
    }
  }

  // --- Errores de fórmula, estados y duplicados de lectura ---
  for (const e of libro.errores ?? []) {
    add('R09', 'media', { hoja: e.hoja, fila: e.fila, oracleId: null, detalle: `Columna "${e.columna}" con ${e.valor}` });
  }
  for (const v of lectura.estadosConVariante) {
    add('R10', 'info', { hoja: 'Staff_control', fila: personas.get(v.oracleId)?._fila ?? null, oracleId: v.oracleId, detalle: `Estado escrito "${v.original}"` });
  }
  for (const d of lectura.idsDuplicados) {
    add('R12', 'alta', { hoja: 'Staff_control', fila: d.filas.join(', '), oracleId: d.oracleId, detalle: `Oracle ID repetido en las filas ${d.filas.join(', ')}` });
  }
  for (const g of lectura.personasGenericas) {
    add('R14', 'info', { hoja: 'Staff_control', fila: g.fila, oracleId: g.oracleId, detalle: `"${g.oracleId}" figura en Staff_control como si fuera una persona; se excluye` });
  }
  for (const fila of lectura.filasPersonaSinId) {
    add('R13', 'info', { hoja: 'Staff_control', fila, oracleId: null, detalle: 'Fila con nombre pero sin Oracle ID (se ignora)' });
  }

  // --- Resumen ---
  const cuenta = (fn) => activos.filter(fn).length;
  const porRegla = {};
  for (const h of hallazgos) porRegla[h.regla] = (porRegla[h.regla] ?? 0) + 1;

  const resumen = {
    personas: personas.size,
    personasGenericasExcluidas: lectura.personasGenericas.length,
    filasFantasmaStaff: lectura.filasFantasma,
    personasVigentes: [...personas.values()].filter((p) => p.vigente).length,
    personasSinCorreo: [...personas.values()].filter((p) => !p.correo).length,
    personasConActivos: activosDe.size,
    personasConComputador,
    activosLeidos: activos.length,
    activosAsignados: cuenta((a) => a.clase === 'asignado'),
    activosEnStock: cuenta((a) => a.clase === 'stock'),
    activosGenericos: cuenta((a) => a.clase === 'generico'),
    activosGenericosFueraDeStaff: cuenta((a) => a.clase === 'generico' && !modelo.genericosEnStaff.has(a.codigoEmpleado)),
    activosHuerfanos: cuenta((a) => a.clase === 'huerfano'),
    activosConActivoPendiente: cuenta((a) => a.activoPendiente),
    // Equivale al "10" de la demo: filas cuyo código no existe en Staff_control
    filasConCodigoNoEncontrado: cuenta((a) => a.clase === 'huerfano' || (a.clase === 'generico' && !modelo.genericosEnStaff.has(a.codigoEmpleado))),
    activosPorHoja: Object.fromEntries(Object.keys(HOJAS_ACTIVOS).map((h) => [h, cuenta((a) => a.hoja === h)])),
    hallazgosPorRegla: porRegla,
    totalHallazgos: hallazgos.length,
  };

  return { resumen, hallazgos };
}
