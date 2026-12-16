/**
 * Referencia estándar de un computador (marca + modelo, sin generación) a partir de lo que dice el inventario.
 * Pasos: 1) tabla de alias (escritura de Sub_Item -> referencia)  2) regla del serial 5CD  3) si nada resuelve, cola de revisión.
 * Funciones puras; la tabla de alias se pasa como parámetro (en la app sale de la base de datos).
 */

export const REFERENCIA_PROBOOK = 'HP ProBook 440';

/**
 * Regla del serial: un serial que empieza con 5CD es un HP ProBook. Si el inventario lo registra con
 * otra referencia (EliteBook 840 G11, "Equipo Portatil"), se considera mal categorizado.
 * No se reclasifica: los ZBook (ni un serial que también figura en un ZBook) ni lo que el inventario
 * categoriza como Macbook (contradicción: queda para revisión).
 */
export const REGLA_5CD = {
  nombre: 'Serial 5CD = ProBook (referencia original mal categorizada)',
  prefijo: '5CD',
  destino: REFERENCIA_PROBOOK,
  reclasificables: ['HP EliteBook 840'],
  motivosReclasificables: ['sin marca ni modelo'],
};

/** Clave de comparación: sin tildes, mayúsculas ni separadores ("HP Probook 440 G10" == "HPProbook440G10"). */
export function claveAlias(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * @param {Array<{textoOriginal:string, referencia:string|null, porDefinir?:string|null}>} entradas
 * @returns {Map<string,{textoOriginal,referencia,porDefinir}>} clave -> entrada
 * @throws si dos escrituras con la misma clave apuntan a destinos distintos
 */
export function crearTablaAlias(entradas) {
  const tabla = new Map();
  for (const e of entradas) {
    const k = claveAlias(e.textoOriginal);
    if (!k) continue;
    const nueva = { textoOriginal: e.textoOriginal, referencia: e.referencia ?? null, porDefinir: e.porDefinir ?? null };
    const previa = tabla.get(k);
    if (previa && (previa.referencia !== nueva.referencia || previa.porDefinir !== nueva.porDefinir)) {
      throw new Error(`Alias en conflicto para "${e.textoOriginal}": "${previa.referencia ?? previa.porDefinir}" y "${nueva.referencia ?? nueva.porDefinir}"`);
    }
    if (!previa) tabla.set(k, nueva);
  }
  return tabla;
}

/** Serial en su forma de comparación (sin espacios sobrantes, en mayúsculas). */
export const serialNormalizado = (s) => String(s ?? '').trim().toUpperCase();
const serialMayus = serialNormalizado;

/** Identidad de un equipo: serial + Sub_Item original (el activo fijo no sirve: hay "Pendiente Activo" repetidos). */
export const claveEquipo = (serial, subItem) => `${serialNormalizado(serial)}|${claveAlias(subItem)}`;

/** Contexto que necesita la regla 5CD: seriales que figuran en alguna fila clasificada como ZBook. */
export function construirContextoSeriales(registros, alias) {
  const serialesConZBook = new Set();
  for (const r of registros) {
    const e = alias.get(claveAlias(r.subItem));
    if (e?.referencia && /zbook/i.test(e.referencia) && r.serial) serialesConZBook.add(serialMayus(r.serial));
  }
  return { serialesConZBook };
}

/**
 * @param {{subItem:string, serial?:string, subCategoria?:string}} registro  Una fila de la hoja Computer
 * @returns {{referencia:string|null, estado:'definida'|'por_definir'|'sin_alias', regla:string|null, motivo:string|null, conflicto?:string}}
 */
export function resolverReferencia(registro, alias, contexto = {}, regla = REGLA_5CD) {
  const entrada = alias.get(claveAlias(registro.subItem));
  if (!entrada) {
    return { referencia: null, estado: 'sin_alias', regla: null, motivo: 'La escritura del inventario no está en la tabla de alias' };
  }
  const base = {
    referencia: entrada.referencia,
    estado: entrada.referencia ? 'definida' : 'por_definir',
    regla: 'Por referencia',
    motivo: entrada.porDefinir,
  };
  const serial = serialMayus(registro.serial);
  if (!serial.startsWith(regla.prefijo)) return base;
  const reclasificable = entrada.referencia
    ? regla.reclasificables.includes(entrada.referencia)
    : regla.motivosReclasificables.includes(entrada.porDefinir);
  if (!reclasificable) return base;
  if (/mac/i.test(registro.subCategoria ?? '')) {
    return { ...base, conflicto: 'Serial 5CD pero el inventario lo categoriza como Macbook' };
  }
  if (contexto.serialesConZBook?.has(serial)) {
    return { ...base, conflicto: 'Serial 5CD que también figura en un ZBook' };
  }
  return { referencia: regla.destino, estado: 'definida', regla: regla.nombre, motivo: null };
}
