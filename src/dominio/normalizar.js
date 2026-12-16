/**
 * Funciones puras de limpieza. No dependen de Excel ni del navegador,
 * por eso son fáciles de probar.
 */

/** Quita espacios sobrantes y saltos de línea de un encabezado: " Oracle ID" -> "Oracle ID". */
export function limpiarEncabezado(h) {
  if (h === null || h === undefined) return '';
  return String(h).replace(/\s+/g, ' ').trim();
}

/** Texto limpio o null si está vacío. */
export function limpiarTexto(v) {
  if (v === null || v === undefined) return null;
  const t = String(v).replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
}

/**
 * Normaliza un Oracle ID / código de empleado a texto.
 * En el Excel aparece como número en unas filas y como texto en otras.
 * Devuelve null si está vacío o es 0 (= sin asignar).
 */
export function normalizarId(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v === 0) return null;
    return String(Math.trunc(v));
  }
  let t = String(v).trim();
  t = t.replace(/\.0+$/, ''); // "5180569.0" -> "5180569"
  if (t === '' || t === '0') return null;
  return t;
}

/** Serial limpio (sin espacios sobrantes) o null. Se conserva la capitalización. */
export function normalizarSerial(v) {
  return limpiarTexto(v);
}

/** Clave para comparar seriales sin distinguir mayúsculas. */
export function claveSerial(v) {
  const s = normalizarSerial(v);
  return s ? s.toUpperCase() : null;
}

/** Correo válido en minúsculas, o null (vacío, "0", "#N/A", sin @). */
export function normalizarCorreo(v) {
  const t = limpiarTexto(v);
  if (!t || !t.includes('@')) return null;
  return t.toLowerCase();
}

/**
 * Unifica las variantes de escritura del estado de contratación.
 * Devuelve { estado, variante } donde variante es true si el texto original
 * no estaba escrito en la forma canónica ("dismissed", "DIsmissed"...).
 */
export function normalizarEstado(v) {
  const t = limpiarTexto(v);
  if (!t) return { estado: null, variante: false };
  const mapa = { hired: 'Hired', dismissed: 'Dismissed', 'no-hired': 'No-Hired' };
  const canon = mapa[t.toLowerCase()];
  if (!canon) return { estado: t, variante: false };
  return { estado: canon, variante: canon !== t };
}

/** Devuelve la fecha si es un Date válido (SheetJS entrega Date con cellDates), si no null. */
export function normalizarFecha(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;
  return null;
}
