/**
 * Errores de la capa de fuentes de datos. Cada error lleva un código estable
 * (para que la interfaz decida qué mostrar) y un mensaje listo para el operador.
 */
export const MENSAJES = {
  PERMISO_DENEGADO:
    'No se concedió el permiso de lectura sobre el archivo del inventario. Pulsar "Actualizar" de nuevo y aceptar el permiso que solicita el navegador.',
  ARCHIVO_EN_LA_NUBE:
    'No se pudo leer el archivo del inventario. Si OneDrive lo mantiene como "solo en línea", marcarlo como "Mantener siempre en este dispositivo" y reintentar. Tampoco debe estar bloqueado por otro programa.',
  ARCHIVO_BLOQUEADO:
    'El archivo del inventario no pudo leerse tras varios intentos. Puede estar bloqueado por otro programa o en proceso de sincronización; reintentar en unos minutos.',
  ARCHIVO_INCOMPLETO:
    'El archivo del inventario se leyó incompleto o dañado (posible sincronización en curso). Esperar a que OneDrive termine y reintentar.',
  ARCHIVO_NO_ENCONTRADO:
    'El archivo del inventario ya no está en la ubicación recordada (fue movido, renombrado o eliminado). Seleccionarlo de nuevo.',
  ARCHIVO_ILEGIBLE: 'El archivo seleccionado no es un libro de Excel (.xlsx) legible.',
  ESTRUCTURA_INVALIDA: 'El archivo no tiene la estructura esperada del inventario.',
  SELECCION_CANCELADA: 'Selección de archivo cancelada.',
};

export class ErrorFuente extends Error {
  /**
   * @param {keyof typeof MENSAJES} codigo
   * @param {{mensaje?:string, detalle?:any}} [extra]
   */
  constructor(codigo, { mensaje, detalle } = {}) {
    super(mensaje ?? MENSAJES[codigo] ?? codigo);
    this.name = 'ErrorFuente';
    this.codigo = codigo;
    this.detalle = detalle ?? null;
  }
}
