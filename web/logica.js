/**
 * Lógica pura de la interfaz (sin DOM): formato, filtros y textos.
 * Se prueba en Node; web/app.js solo la conecta con la página.
 */

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const dos = (n) => String(n).padStart(2, '0');
const quitarTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const normalizar = (s) => quitarTildes(String(s ?? '')).toLowerCase();

/** dd/mm/aaaa hh:mm en hora local del equipo. */
export function formatearFechaHora(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '—';
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

export function textoUltimaLectura(origen) {
  if (!origen) return '';
  return `Última lectura: ${formatearFechaHora(origen.leidoEn)} · archivo modificado: ${formatearFechaHora(origen.modificado)} · ${origen.nombre}`;
}

export function textoBotonActualizar(recordado) {
  return recordado ? 'Actualizar desde el inventario' : 'Seleccionar inventario';
}

/** Identificador estable de un acta dentro de la sesión (para conservar la selección al actualizar). */
export const claveActa = (a) => `${a.persona.oracleId}|${a.activoEncabezado ?? ''}|${a.computador?.serie ?? ''}`;

/** Búsqueda sin distinguir mayúsculas ni tildes; todos los términos deben aparecer. */
export function filtrarActas(actas, { texto = '', soloAdvertencias = false } = {}) {
  const terminos = normalizar(texto).trim().split(/\s+/).filter(Boolean);
  return actas.filter((a) => {
    if (soloAdvertencias && a.advertencias.length === 0) return false;
    if (terminos.length === 0) return true;
    const pajar = normalizar([
      a.persona.nombre, a.persona.oracleId, a.persona.correo, a.activoEncabezado,
      a.computador?.serie, a.computador?.activoFijo, a.monitores?.serial1, a.monitores?.serial2,
    ].filter(Boolean).join(' '));
    return terminos.every((t) => pajar.includes(t));
  });
}

/** Indicadores de la parte superior. */
export function tarjetasResumen({ resumenActas, modelo }) {
  return [
    { etiqueta: 'Personas en el inventario', valor: modelo.personas.size },
    { etiqueta: 'Actas generables', valor: resumenActas.actas },
    { etiqueta: 'Personas con acta', valor: resumenActas.personasConActa },
    { etiqueta: 'Actas con advertencias', valor: resumenActas.actasConAdvertencias },
    { etiqueta: 'Personas sin acta', valor: resumenActas.personasExcluidas },
    { etiqueta: 'Activos genéricos excluidos', valor: resumenActas.activosGenericosExcluidos },
    { etiqueta: 'Activos huérfanos excluidos', valor: resumenActas.activosHuerfanosExcluidos },
  ];
}

// ---------- Resumen de cambios entre cargas ----------
const eq = (e) => `${e.tipo} ${e.serial ?? e.activoFijo ?? 'sin id'}${e.subItem ? ` – ${e.subItem}` : ''}`;
const dueno = (cod) => cod ?? 'stock';

/** @returns {null | {sinCambios:boolean, categorias:Array<{clave,etiqueta,cantidad,items:string[]}>}} */
export function resumenCambios(c) {
  if (!c) return null;
  const cats = [
    ['personasNuevas', 'Personas nuevas', c.personasNuevas.map((p) => `${p.nombre ?? 'Sin nombre'} (${p.oracleId})`)],
    ['personasRetiradas', 'Personas retiradas', c.personasRetiradas.map((p) => `${p.nombre ?? 'Sin nombre'} (${p.oracleId})`)],
    ['equiposNuevos', 'Equipos nuevos', c.equiposNuevos.map((e) => `${eq(e)} → ${dueno(e.codigoEmpleado)}`)],
    ['equiposRetirados', 'Equipos retirados', c.equiposRetirados.map((e) => `${eq(e)} (estaba con ${dueno(e.codigoEmpleado)})`)],
    ['equiposReasignados', 'Equipos reasignados', c.equiposReasignados.map((e) => `${eq(e)}: ${dueno(e.de)} → ${dueno(e.a)}`)],
  ];
  return {
    sinCambios: c.sinCambios,
    categorias: cats.map(([clave, etiqueta, items]) => ({ clave, etiqueta, cantidad: items.length, items })),
  };
}

/** Limita listas largas para no saturar la pantalla. */
export function recortarLista(items, max = 200) {
  return { visibles: items.slice(0, max), restantes: Math.max(0, items.length - max) };
}

// ---------- Mensajes ----------
/**
 * Traduce un error a un aviso de pantalla.
 * @returns {{nivel:'error'|'info', mensaje:string, detalles:string[]}}
 */
export function mensajeError(e, { hayCargaPrevia = false } = {}) {
  const conserva = hayCargaPrevia ? ' Se conserva la carga anterior.' : '';
  if (e && e.name === 'ErrorFuente') {
    if (e.codigo === 'SELECCION_CANCELADA') return { nivel: 'info', mensaje: e.message, detalles: [] };
    if (e.codigo === 'ESTRUCTURA_INVALIDA') {
      return {
        nivel: 'error',
        mensaje: `El archivo no tiene la estructura esperada del inventario.${conserva}`,
        detalles: (e.detalle?.errores ?? []).map((x) => x.mensaje),
      };
    }
    return { nivel: 'error', mensaje: `${e.message}${conserva}`, detalles: [] };
  }
  return { nivel: 'error', mensaje: `Error inesperado: ${e?.message ?? e}.${conserva}`, detalles: [] };
}

export const advertenciasEstructura = (validacion) => (validacion?.advertencias ?? []).map((a) => a.mensaje);

/** Aviso (no bloqueante) si el archivo elegido no se llama como el inventario esperado. */
export function avisoNombreArchivo(nombre, esperado = 'GCOE_IT_STOCK_INVENTORY.xlsx') {
  const normal = String(nombre ?? '').toLowerCase().replace(/\s*\(\d+\)(?=\.xlsx$)/, '');
  if (normal === esperado.toLowerCase()) return null;
  return `El archivo seleccionado se llama "${nombre}"; se esperaba "${esperado}". Verificar que sea el inventario correcto.`;
}

// ---------- Nombres de archivo ----------
const limpio = (s) => quitarTildes(String(s ?? '')).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');

export function nombreArchivoActa(acta) {
  return `${['Acta', limpio(acta.persona.oracleId), limpio(acta.activoEncabezado)].filter(Boolean).join('_')}.xlsx`;
}

/** Evita nombres repetidos dentro del zip: a.xlsx, a_2.xlsx, a_3.xlsx... */
export function nombresUnicos(nombres) {
  const vistos = new Map();
  return nombres.map((n) => {
    const veces = (vistos.get(n) ?? 0) + 1;
    vistos.set(n, veces);
    return veces === 1 ? n : n.replace(/(\.[^.]+)$/, `_${veces}$1`);
  });
}

export function nombreZipLote(fecha) {
  return `Actas_${fecha.getFullYear()}${dos(fecha.getMonth() + 1)}${dos(fecha.getDate())}.zip`;
}
