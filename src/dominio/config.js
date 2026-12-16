/**
 * Configuración del inventario: qué hojas se leen y cómo se llaman sus columnas.
 * Si el Excel cambia de nombres de columna, este es el ÚNICO archivo que se toca.
 * Todos los nombres de columna se comparan YA limpiados (sin espacios sobrantes).
 */

/** Hoja de personas. Los encabezados están en la fila 2 (la fila 1 está vacía). */
export const HOJA_PERSONAS = {
  nombre: 'Staff_control',
  filaEncabezado: 2, // fila de Excel, base 1
  columnas: {
    oracleId: 'Oracle ID',
    nombre: 'Name',
    cargo: 'Designation',
    division: 'Division',
    pais: 'Project Country',
    ubicacion: 'Location',
    correo: 'Correo Corporativo',
    jefeDirecto: 'Reporting Officer',
    estado: 'Hiring process status',
  },
};

/**
 * Hojas de activos incluidas en el acta (decisión: Memory, Charger, Cellphone,
 * HDMI y Other se omiten). Encabezado en la fila 1.
 *  - activoFijo: lista por prioridad; el primero con valor es el "principal".
 *  - serialObligatorio: solo computador y monitor se auditan por serial.
 */
export const HOJAS_ACTIVOS = {
  Computer: {
    tipo: 'computador',
    serialObligatorio: true,
    activoFijoObligatorio: true,
    columnas: {
      codigoEmpleado: 'Employee_Code',
      subItem: 'Sub_Item',
      subCategoria: 'SubCategory',
      serial: 'Serial',
      nombreEquipo: 'Nombre PC',
      especificacion: 'Especificacion',
      ram: 'RAM',
      fechaCompra: ['Purchase_Month', 'Invoice_Month'],
      activoFijo: ['Activo Fijo GCoE', 'Activo Gallagher'],
    },
  },
  Monitor: {
    tipo: 'monitor',
    serialObligatorio: true,
    activoFijoObligatorio: true,
    columnas: {
      codigoEmpleado: 'Employee_Code',
      subItem: 'Sub_Item',
      subCategoria: 'SubCategory',
      serial: 'Serial',
      modelo: 'Modelo',
      activoFijo: ['Activo Fijo GCOE', 'Activo Fijo Gallagher'],
    },
  },
  Docking: {
    tipo: 'docking',
    serialObligatorio: false,
    activoFijoObligatorio: false,
    columnas: {
      codigoEmpleado: 'Employee_Code',
      subItem: 'Sub_Item',
      subCategoria: 'SubCategory',
      serial: 'Serial',
      activoFijo: ['Activo Fijo'],
    },
  },
  KIT: {
    tipo: 'kit',
    serialObligatorio: false,
    activoFijoObligatorio: false,
    columnas: {
      codigoEmpleado: 'Employee_Code',
      subItem: 'Sub_Item',
      subCategoria: 'SubCategory',
      serial: 'Serial',
      activoFijo: ['Activo Fijo'],
    },
  },
  Headset: {
    tipo: 'headset',
    serialObligatorio: false,
    activoFijoObligatorio: false,
    columnas: {
      codigoEmpleado: 'Employee_Code',
      subItem: 'Sub_Item',
      subCategoria: 'SubCategory',
      serial: 'Serial',
      activoFijo: ['Activo Fijo'],
    },
  },
};

/** Códigos de empleado que NO son personas (oficinas, salas, etc.). */
export const PATRON_CODIGO_GENERICO = /^office_/i;

/**
 * Textos que NO son un activo fijo real: el activo está "pendiente" de asignar
 * (p. ej. "Pendiente Activo"). Se trata como activo pendiente: no se imprime ni sirve
 * como identificador, y se pasa al siguiente activo de la lista (GCoE, luego Gallagher).
 */
export const PATRON_ACTIVO_PENDIENTE = /^pendiente(\s+activo)?$/i;

/** Estado de contratación que cuenta como "persona vigente". */
export const ESTADO_VIGENTE = 'Hired';
