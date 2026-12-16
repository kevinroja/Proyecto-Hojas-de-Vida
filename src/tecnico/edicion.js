/**
 * Edición manual de referencias.db desde la interfaz (crear / editar / borrar una referencia del catálogo).
 * Reglas: todo valor pasa por normalizarCampo; lo editado queda con origen "Edición manual" (la reimportación
 * no lo pisa); cada cambio se escribe en historial_cambios; una referencia con equipos o alias NO se borra
 * (se desactiva con activa = 0). Funciones sobre el adaptador `db` (ver adaptadorSqlJs.js).
 */
import { CAMPOS_TECNICOS, normalizarCampo, normalizarTextoCorto } from './normalizadores.js';
import { ORIGEN_EDICION_MANUAL } from './valores.js';

const CAMPOS = ['marca', ...CAMPOS_TECNICOS.filter((c) => c !== 'ram_gb'), 'nota']; // la RAM es por equipo
const nulo = (v) => (v === undefined || v === '' ? null : v);
const opciones = (o) => ({ editor: 'Edición manual', autorizacion: null, fecha: new Date().toISOString(), ...o });

/** Valida y normaliza un borrador. @returns {{valores:object, errores:Object<string,string>}} */
export function validarReferencia(borrador) {
  const errores = {};
  const valores = {};
  const nombre = normalizarTextoCorto(borrador.nombre, { max: 80, nombre: 'Referencia' });
  if (nombre.error) errores.nombre = nombre.error;
  else if (!nombre.valor) errores.nombre = 'La referencia estándar es obligatoria';
  valores.nombre = nombre.valor;
  for (const c of CAMPOS) {
    const r = c === 'marca' ? normalizarTextoCorto(borrador[c], { max: 40, nombre: 'Marca' })
      : c === 'nota' ? normalizarTextoCorto(borrador[c], { max: 500, nombre: 'Nota' })
      : normalizarCampo(c, borrador[c]);
    if (r.error) errores[c] = r.error;
    valores[c] = r.valor;
  }
  return { valores, errores };
}

function historial(db, { fecha, editor, autorizacion, id, campo, antes, despues, accion }) {
  const t = (v) => (v === null || v === undefined ? null : String(v));
  db.ejecutar(
    `INSERT INTO historial_cambios (fecha, editor, autorizacion, entidad, entidad_id, campo, antes, despues, accion)
     VALUES (?, ?, ?, 'referencia', ?, ?, ?, ?, ?)`,
    [fecha, editor, autorizacion, id, campo, t(antes), t(despues), accion],
  );
}

const marcarManual = (db, id, campo, fecha) => db.ejecutar(
  `INSERT INTO dato_origen (entidad, entidad_id, campo, origen, fecha) VALUES ('referencia', ?, ?, ?, ?)
   ON CONFLICT (entidad, entidad_id, campo) DO UPDATE SET origen = excluded.origen, fecha = excluded.fecha`,
  [id, campo, ORIGEN_EDICION_MANUAL, fecha],
);

function errorSiHay(db, valores, errores, idActual = null) {
  if (!errores.nombre) {
    const otra = db.consultar('SELECT id FROM referencia WHERE nombre = ?', [valores.nombre])[0];
    if (otra && otra.id !== idActual) errores.nombre = `Ya existe la referencia "${valores.nombre}"`;
  }
  if (Object.keys(errores).length) throw Object.assign(new Error('Datos no válidos'), { errores });
}

/** Lista para la tabla: cada referencia con cuántos equipos y alias la usan. */
export function listarReferencias(db) {
  return db.consultar(`
    SELECT r.*, (SELECT COUNT(*) FROM equipo e WHERE e.referencia_id = r.id) AS equipos,
                (SELECT COUNT(*) FROM alias_referencia a WHERE a.referencia_id = r.id) AS alias
    FROM referencia r ORDER BY r.nombre`);
}

/** Crea una referencia. @throws {Error} con .errores ({campo: mensaje}) si el borrador no es válido */
export function crearReferencia(db, borrador, o = {}) {
  const op = opciones(o);
  const { valores, errores } = validarReferencia(borrador);
  errorSiHay(db, valores, errores);
  return db.transaccion(() => {
    const cols = ['nombre', ...CAMPOS];
    db.ejecutar(`INSERT INTO referencia (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => nulo(valores[c])));
    const id = db.consultar('SELECT id FROM referencia WHERE nombre = ?', [valores.nombre])[0].id;
    for (const c of cols) if (nulo(valores[c]) !== null) marcarManual(db, id, c, op.fecha);
    historial(db, { ...op, id, campo: null, antes: null, despues: valores.nombre, accion: 'insert' });
    return id;
  });
}

/** Actualiza solo lo que cambió y registra antes/después de cada campo. @returns {number} campos modificados */
export function actualizarReferencia(db, id, borrador, o = {}) {
  const op = opciones(o);
  const actual = db.consultar('SELECT * FROM referencia WHERE id = ?', [id])[0];
  if (!actual) throw new Error('La referencia no existe');
  const { valores, errores } = validarReferencia(borrador);
  errorSiHay(db, valores, errores, id);
  const cambios = ['nombre', ...CAMPOS].filter((c) => nulo(actual[c]) !== nulo(valores[c]));
  if (!cambios.length) return 0;
  db.transaccion(() => {
    db.ejecutar(`UPDATE referencia SET ${cambios.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cambios.map((c) => nulo(valores[c])), id]);
    for (const c of cambios) {
      if (nulo(valores[c]) !== null) marcarManual(db, id, c, op.fecha);
      else db.ejecutar("DELETE FROM dato_origen WHERE entidad = 'referencia' AND entidad_id = ? AND campo = ?", [id, c]);
      historial(db, { ...op, id, campo: c, antes: actual[c], despues: valores[c], accion: 'update' });
    }
  });
  return cambios.length;
}

/**
 * Borra una referencia sin uso; si la usan equipos o alias, la desactiva (activa = 0) y lo informa.
 * @returns {{accion:'borrada'|'desactivada', equipos:number, alias:number}}
 */
export function borrarReferencia(db, id, o = {}) {
  const op = opciones(o);
  const r = db.consultar('SELECT * FROM referencia WHERE id = ?', [id])[0];
  if (!r) throw new Error('La referencia no existe');
  const equipos = db.consultar('SELECT COUNT(*) AS n FROM equipo WHERE referencia_id = ?', [id])[0].n;
  const alias = db.consultar('SELECT COUNT(*) AS n FROM alias_referencia WHERE referencia_id = ?', [id])[0].n;
  return db.transaccion(() => {
    if (equipos || alias) {
      db.ejecutar('UPDATE referencia SET activa = 0 WHERE id = ?', [id]);
      historial(db, { ...op, id, campo: 'activa', antes: 1, despues: 0, accion: 'update' });
      return { accion: 'desactivada', equipos, alias };
    }
    db.ejecutar("DELETE FROM dato_origen WHERE entidad = 'referencia' AND entidad_id = ?", [id]);
    db.ejecutar('DELETE FROM referencia WHERE id = ?', [id]);
    historial(db, { ...op, id, campo: null, antes: r.nombre, despues: null, accion: 'delete' });
    return { accion: 'borrada', equipos, alias };
  });
}
