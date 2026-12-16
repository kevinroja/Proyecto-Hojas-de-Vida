/**
 * Mapa campo -> celda de la hoja "Acta de Entrega" (GTI-FR-002 v3, 25/06/2025).
 * ÚNICO archivo que se toca si cambia el formato oficial.
 * Cada celda es la esquina superior izquierda de su rango combinado.
 *
 * Fase 3: procesador, velocidad, núcleos, bus, almacenamiento (+ tecnología) y software salen de referencias.db.
 * Siguen vacíos: celular, adaptador, "Otro" del hardware.
 * Se dejan tal cual la plantilla: AB5 (fecha de emisión del formato), V7 (X en GCoE), N8 (Rentado).
 */
export const HOJA_ACTA = 'Acta de Entrega';

export const CELDAS = {
  activoEncabezado: { celda: 'A5', tipo: 'texto' }, // texto fijo con el activo: "Activo:____X____"
  oracleId: { celda: 'E7', tipo: 'texto' },
  correo: { celda: 'Z7', tipo: 'texto' },
  nombre: { celda: 'E8', tipo: 'texto' },
  area: { celda: 'AC8', tipo: 'texto' },
  marca: { celda: 'E10', tipo: 'texto' },
  modelo: { celda: 'E11', tipo: 'texto' },
  serie: { celda: 'E12', tipo: 'texto' },
  ram: { celda: 'E14', tipo: 'texto' },
  procesador: { celda: 'E13', tipo: 'texto' },
  velocidad: { celda: 'J13', tipo: 'texto' },
  nucleos: { celda: 'O13', tipo: 'texto' },
  bus: { celda: 'J14', tipo: 'texto' },
  almacenamiento: { celda: 'E16', tipo: 'texto' }, // "512 GB SSD": las casillas SSD/HDD del formato son rótulos, no casillas
  sistemaOperativo: { celda: 'D19', tipo: 'texto' },
  office: { celda: 'I19', tipo: 'texto' },
  antivirus: { celda: 'O19', tipo: 'texto' },
  otros: { celda: 'X19', tipo: 'texto' },
  monitorCantidad: { celda: 'Y10', tipo: 'texto' },
  monitorDescripcion: { celda: 'Z10', tipo: 'texto' },
  monitorSerial1: { celda: 'Y11', tipo: 'texto' },
  monitorSerial2: { celda: 'Y12', tipo: 'texto' },
  comboteclado: { celda: 'Y13', tipo: 'texto' },
  docking: { celda: 'E17', tipo: 'texto' },
  headset: { celda: 'M17', tipo: 'texto' },
  usuarioResponsable: { celda: 'A24', tipo: 'texto' },
  ubicacion: { celda: 'G24', tipo: 'texto' },
  fecha: { celda: 'P24', tipo: 'fecha' },
  firma: { celda: 'X24', tipo: 'texto' },
  observaciones: { celda: 'A26', tipo: 'texto' },
};

/** Fecha -> número de serie de Excel (días desde 1899-12-30, sin hora). */
export function serieExcel(fecha) {
  const d = Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  return Math.round((d - Date.UTC(1899, 11, 30)) / 86400000);
}

/**
 * ActaData -> lista plana { celda, tipo, valor } que alimenta el exportador de Excel
 * (y sirve para verificar el resultado). Solo incluye campos con valor.
 */
export function valoresDeActa(acta) {
  const v = {
    activoEncabezado: `Activo:____${acta.activoEncabezado ?? ''}____`,
    oracleId: acta.persona.oracleId,
    correo: acta.persona.correo,
    nombre: acta.persona.nombre,
    area: acta.persona.area,
    marca: acta.computador?.marca,
    modelo: acta.computador?.modelo,
    serie: acta.computador?.serie,
    ram: acta.computador?.ram,
    procesador: acta.tecnico?.procesador,
    velocidad: acta.tecnico?.velocidad,
    nucleos: acta.tecnico?.nucleos,
    bus: acta.tecnico?.bus,
    almacenamiento: [acta.tecnico?.almacenamiento, acta.tecnico?.tecnologia].filter(Boolean).join(' ') || null,
    sistemaOperativo: acta.tecnico?.sistemaOperativo,
    office: acta.tecnico?.office,
    antivirus: acta.tecnico?.antivirus,
    otros: acta.tecnico?.otros,
    monitorCantidad: acta.monitores.cantidad ? String(acta.monitores.cantidad) : null,
    monitorDescripcion: acta.monitores.descripcion,
    monitorSerial1: acta.monitores.serial1,
    monitorSerial2: acta.monitores.serial2,
    comboteclado: acta.comboteclado,
    docking: acta.docking,
    headset: acta.headset,
    usuarioResponsable: acta.persona.nombre,
    fecha: acta.fechaEntrega,
    observaciones: acta.observaciones,
  };
  return Object.entries(v)
    .filter(([, valor]) => valor !== null && valor !== undefined && valor !== '')
    .map(([campo, valor]) => ({
      campo,
      celda: CELDAS[campo].celda,
      tipo: CELDAS[campo].tipo,
      valor: CELDAS[campo].tipo === 'fecha' ? serieExcel(valor) : valor,
    }));
}
