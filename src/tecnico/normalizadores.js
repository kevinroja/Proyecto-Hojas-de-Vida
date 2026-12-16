/**
 * Normalizadores de los datos técnicos de un equipo. Funciones puras.
 * Todos devuelven { valor, error }:
 *   - vacío            -> { valor: null, error: null }
 *   - válido           -> { valor, error: null }       (valor ya en su forma canónica)
 *   - no normalizable  -> { valor: null, error: '...' } (nada se adivina: va a la cola de revisión)
 */
import { limpiarTexto } from '../dominio/normalizar.js';

const ok = (valor) => ({ valor, error: null });
const VACIO = Object.freeze({ valor: null, error: null });
const mal = (error) => ({ valor: null, error });
const aTexto = (v) => (typeof v === 'number' ? String(v) : limpiarTexto(v));
const aNumero = (s) => Number(String(s).replace(',', '.'));

/** "512gb" / "512 GB" / "1TB" -> "512 GB" / "1 TB". Decimales con coma ("1,5 TB"). */
export function normalizarAlmacenamiento(v) {
  const t = aTexto(v);
  if (!t) return VACIO;
  const m = /^(\d+(?:[.,]\d+)?)\s*(gb|tb)$/i.exec(t);
  if (!m || aNumero(m[1]) <= 0) return mal(`Almacenamiento no válido: "${t}" (formato "512 GB" o "1 TB")`);
  return ok(`${m[1].replace('.', ',')} ${m[2].toUpperCase()}`);
}

/** "1,70" / "1.7" / "1,7 GHz" -> 1.7 (número, GHz). Rechaza MHz y valores fuera de 0,3–8 GHz. */
export function normalizarVelocidad(v) {
  if (v === null || v === undefined) return VACIO;
  const t = aTexto(v);
  if (!t) return VACIO;
  const m = /^(\d+(?:[.,]\d+)?)\s*(ghz)?$/i.exec(t);
  if (!m) return mal(`Velocidad no válida: "${t}" (en GHz, por ejemplo "1,70")`);
  const n = aNumero(m[1]);
  if (n < 0.3 || n > 8) return mal(`Velocidad fuera de rango: "${t}" (se espera entre 0,3 y 8 GHz)`);
  return ok(Math.round(n * 100) / 100);
}

function entero(v, { min, max, unidades = '', nombre }) {
  if (v === null || v === undefined) return VACIO;
  const t = aTexto(v);
  if (!t) return VACIO;
  const m = new RegExp(`^(\\d+)\\s*(?:${unidades})?$`, 'i').exec(t);
  if (!m) return mal(`${nombre} no válido: "${t}"`);
  const n = Number(m[1]);
  if (n < min || n > max) return mal(`${nombre} fuera de rango: "${t}" (se espera entre ${min} y ${max})`);
  return ok(n);
}

export const normalizarNucleos = (v) => entero(v, { min: 1, max: 256, nombre: 'Núcleos' });
export const normalizarBus = (v) => entero(v, { min: 100, max: 20000, unidades: 'mhz|mt/s', nombre: 'Bus' });
/** RAM en GB: "16", "16GB", "16 GB", "16G" -> 16. */
export const normalizarRam = (v) => entero(v, { min: 1, max: 4096, unidades: 'gb|g', nombre: 'RAM' });

/** SSD | HDD (sin distinguir mayúsculas). */
export function normalizarTecnologia(v) {
  const t = aTexto(v);
  if (!t) return VACIO;
  if (/^(ssd|hdd)$/i.test(t)) return ok(t.toUpperCase());
  return mal(`Tecnología no válida: "${t}" (SSD o HDD)`);
}

/**
 * Sistema operativo en su forma corta: "Windows 11 Enterprise" / "Windows 11 Pro" -> "Windows 11";
 * "macOS" / "Mac OS" -> "macOS". Cualquier otro texto se conserva limpio.
 */
export function normalizarSistemaOperativo(v) {
  const t = aTexto(v);
  if (!t) return VACIO;
  const w = /^windows\s*(10|11)\b/i.exec(t);
  if (w) return ok(`Windows ${w[1]}`);
  if (/^mac\s*os\b/i.test(t)) return ok('macOS');
  if (t.length > 40) return mal(`Sistema operativo demasiado largo: "${t}"`);
  return ok(t);
}

/** Texto libre corto (procesador, Office, antivirus, otros). */
export function normalizarTextoCorto(v, { max = 60, nombre = 'Texto' } = {}) {
  const t = aTexto(v);
  if (!t) return VACIO;
  if (t.length > max) return mal(`${nombre} demasiado largo: "${t}" (máximo ${max} caracteres)`);
  return ok(t);
}

export const CAMPOS_TECNICOS = [
  'procesador', 'velocidad_ghz', 'nucleos', 'bus_mhz', 'ram_gb',
  'almacenamiento', 'tecnologia', 'sistema_operativo', 'office', 'antivirus', 'otros',
];

const NORMALIZADORES = {
  procesador: (v) => normalizarTextoCorto(v, { nombre: 'Procesador' }),
  velocidad_ghz: normalizarVelocidad,
  nucleos: normalizarNucleos,
  bus_mhz: normalizarBus,
  ram_gb: normalizarRam,
  almacenamiento: normalizarAlmacenamiento,
  tecnologia: normalizarTecnologia,
  sistema_operativo: normalizarSistemaOperativo,
  office: (v) => normalizarTextoCorto(v, { nombre: 'Office' }),
  antivirus: (v) => normalizarTextoCorto(v, { nombre: 'Antivirus' }),
  otros: (v) => normalizarTextoCorto(v, { max: 120, nombre: 'Otros' }),
};

/** Normaliza el valor de un campo técnico por su nombre de columna. */
export function normalizarCampo(campo, valor) {
  const fn = NORMALIZADORES[campo];
  if (!fn) throw new Error(`Campo técnico desconocido: ${campo}`);
  return fn(valor);
}

// ---------- Formato para imprimir en el acta ----------
export const formatearVelocidad = (n) => (n === null || n === undefined ? null : `${n.toFixed(2).replace('.', ',')} GHz`);
export const formatearBus = (n) => (n === null || n === undefined ? null : `${n} MHz`);
export const formatearRam = (n) => (n === null || n === undefined ? null : `${n} GB`);

// ---------- Datos que vienen dentro del texto del inventario ----------
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** Familia del procesador a partir de un texto: "Core Ultra 7", "Core i7", "Apple M5 Max". null si no se reconoce. */
export function familiaProcesador(texto) {
  const t = String(texto ?? '').replace(/[®™]/g, ' ');
  let m = /core\s*ultra\s*([3579])/i.exec(t);
  if (m) return `Core Ultra ${m[1]}`;
  m = /\bcore\s*i([3579])\b/i.exec(t);
  if (m) return `Core i${m[1]}`;
  m = /\bapple\s*(m\d+)\s*(pro|max|ultra)?\b/i.exec(t);
  if (m) return `Apple ${m[1].toUpperCase()}${m[2] ? ` ${cap(m[2])}` : ''}`;
  m = /\b(M[1-9])\s*(Pro|Max|Ultra)\b/.exec(t);
  if (m) return `Apple ${m[1]} ${m[2]}`;
  m = /\bU([579])\b/.exec(t); // "L14 G6 U7 16G 512G": U7 = Core Ultra 7
  if (m) return `Core Ultra ${m[1]}`;
  return null;
}

/**
 * Datos técnicos que trae el nombre del equipo (Sub_Item): "L14 G6 U7 16G 512G 11P".
 * Por regla del proyecto, prevalecen sobre el catálogo del modelo.
 * Con dos tokens "NNG": el primero es la RAM y el segundo el disco; con uno solo, ≤ 64 es RAM y mayor es disco.
 */
export function datosDelNombre(subItem) {
  const t = String(subItem ?? '');
  const out = {};
  const tokens = [...t.matchAll(/(?<![A-Za-z0-9])(\d{1,4})\s?G(?![A-Za-z0-9])/g)].map((m) => Number(m[1]));
  if (tokens.length >= 2) {
    out.ram_gb = tokens[0];
    out.almacenamiento = `${tokens[1]} GB`;
  } else if (tokens.length === 1) {
    if (tokens[0] <= 64) out.ram_gb = tokens[0];
    else out.almacenamiento = `${tokens[0]} GB`;
  }
  const so = /(?<![A-Za-z0-9])(10|11)P(?![A-Za-z0-9])/.exec(t);
  if (so) out.sistema_operativo = `Windows ${so[1]}`;
  const proc = familiaProcesador(t);
  if (proc) out.procesador = proc;
  return out;
}

/**
 * Datos técnicos de la columna RAM del inventario: "32GB RAM SSD 1TB", "GPU, 128GB, 2TB SSD - Space Black".
 * El primer valor en GB es la RAM; el siguiente (TB, o un segundo GB) es el disco.
 */
export function datosDeColumnaRam(texto) {
  const t = String(texto ?? '');
  const out = {};
  const tokens = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(GB|TB)\b/gi)].map((m) => ({ n: m[1].replace('.', ','), u: m[2].toUpperCase() }));
  const ram = tokens.find((x) => x.u === 'GB');
  if (ram) out.ram_gb = Number(ram.n.replace(',', '.'));
  const disco = tokens.find((x) => x !== ram && !(x.u === 'GB' && !ram));
  if (disco) out.almacenamiento = `${disco.n} ${disco.u}`;
  const tec = /\b(ssd|hdd)\b/i.exec(t);
  if (tec) out.tecnologia = tec[1].toUpperCase();
  return out;
}
