/**
 * Acceso a datos de referencias.db sobre un adaptador de base de datos.
 * Regla clave: lo editado a mano (origen "Edición manual") NUNCA lo pisa una reimportación.
 */
import { CAMPOS_TECNICOS } from './normalizadores.js';
import { claveAlias, claveEquipo, serialNormalizado } from './referencias.js';
import { ORIGEN_EDICION_MANUAL } from './valores.js';
import { ORIGEN_CATALOGO } from './importador.js';

const CAMPOS_REFERENCIA = ['marca', ...CAMPOS_TECNICOS.filter((c) => c !== 'ram_gb'), 'nota'];
const CAMPOS_EQUIPO = ['serial', 'sub_item', 'activo_fijo', 'activo_pendiente', ...CAMPOS_TECNICOS, 'nota_tecnica'];

const nulo = (v) => (v === undefined ? null : v);
const igual = (a, b) => nulo(a) === nulo(b);
const texto = (v) => (v === null || v === undefined ? null : String(v));

/**
 * Guarda el plan de planificarImportacion(). Idempotente: repetirla no cambia nada.
 * @returns {object} cuántas filas se crearon / actualizaron
 */
export function guardarImportacion(db, plan, { fecha = new Date().toISOString(), editor = 'Importación', autorizacion = null } = {}) {
  const stats = {
    referencias: { nuevos: 0, actualizados: 0 }, alias: { nuevos: 0, actualizados: 0 },
    equipos: { nuevos: 0, actualizados: 0 }, cola: { nuevas: 0 }, protegidosPorEdicionManual: 0,
  };

  db.transaccion(() => {
    const manual = new Set(db.consultar('SELECT entidad, entidad_id, campo FROM dato_origen WHERE origen = ?', [ORIGEN_EDICION_MANUAL])
      .map((r) => `${r.entidad}|${r.entidad_id}|${r.campo}`));

    const registrar = (entidad, id, campo, antes, despues) => db.ejecutar(
      `INSERT INTO historial_cambios (fecha, editor, autorizacion, entidad, entidad_id, campo, antes, despues, accion)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'importacion')`,
      [fecha, editor, autorizacion, entidad, id, campo, texto(antes), texto(despues)],
    );
    const origen = (entidad, id, campo, o, nota = null) => db.ejecutar(
      `INSERT INTO dato_origen (entidad, entidad_id, campo, origen, fecha, nota) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (entidad, entidad_id, campo) DO UPDATE SET origen = excluded.origen, fecha = excluded.fecha, nota = excluded.nota`,
      [entidad, id, campo, o, fecha, nota],
    );

    /**
     * Inserta o sincroniza una fila.
     * campos: [{ col, valor, campo?, origen? }]  (campo = nombre para origen/protección; por defecto col)
     */
    const sincronizar = ({ tabla, entidad, clave, campos, contar }) => {
      const where = Object.keys(clave).map((c) => `${c} = ?`).join(' AND ');
      const valoresClave = Object.values(clave);
      const existente = db.consultar(`SELECT * FROM ${tabla} WHERE ${where}`, valoresClave)[0];

      if (!existente) {
        const cols = [...Object.keys(clave), ...campos.map((c) => c.col)];
        const vals = [...valoresClave, ...campos.map((c) => nulo(c.valor))];
        db.ejecutar(`INSERT INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, vals);
        const id = db.consultar(`SELECT id FROM ${tabla} WHERE ${where}`, valoresClave)[0].id;
        for (const c of campos) if (nulo(c.valor) !== null && c.origen) origen(entidad, id, c.campo ?? c.col, c.origen.origen, c.origen.nota ?? null);
        stats[contar].nuevos++;
        return id;
      }

      const cambios = [];
      for (const c of campos) {
        if (manual.has(`${entidad}|${existente.id}|${c.campo ?? c.col}`)) { stats.protegidosPorEdicionManual++; continue; }
        if (!igual(existente[c.col], c.valor)) cambios.push(c);
      }
      if (cambios.length) {
        db.ejecutar(`UPDATE ${tabla} SET ${cambios.map((c) => `${c.col} = ?`).join(', ')} WHERE id = ?`, [...cambios.map((c) => nulo(c.valor)), existente.id]);
        for (const c of cambios) {
          registrar(entidad, existente.id, c.campo ?? c.col, existente[c.col], c.valor);
          if (nulo(c.valor) !== null && c.origen) origen(entidad, existente.id, c.campo ?? c.col, c.origen.origen, c.origen.nota ?? null);
        }
        stats[contar].actualizados++;
      }
      return existente.id;
    };

    // ---- Referencias ----
    const idRef = new Map();
    for (const r of plan.referencias) {
      const id = sincronizar({
        tabla: 'referencia', entidad: 'referencia', contar: 'referencias', clave: { nombre: r.nombre },
        campos: CAMPOS_REFERENCIA.map((c) => ({ col: c, valor: r[c], origen: c === 'nota' ? null : { origen: ORIGEN_CATALOGO } })),
      });
      idRef.set(r.nombre, id);
    }
    const idDe = (nombre) => (nombre ? idRef.get(nombre) ?? db.consultar('SELECT id FROM referencia WHERE nombre = ?', [nombre])[0]?.id ?? null : null);

    // ---- Alias ----
    for (const a of plan.alias) {
      sincronizar({
        tabla: 'alias_referencia', entidad: 'alias', contar: 'alias', clave: { clave: a.clave },
        campos: [
          { col: 'texto_original', valor: a.textoOriginal },
          { col: 'referencia_id', valor: idDe(a.referencia), campo: 'destino', origen: { origen: 'Hoja Equipos (importación)' } },
          { col: 'por_definir', valor: a.porDefinir, campo: 'destino' },
        ],
      });
    }

    // ---- Equipos ----
    for (const e of plan.equipos) {
      sincronizar({
        tabla: 'equipo', entidad: 'equipo', contar: 'equipos', clave: { serial_norm: e.serial_norm, sub_item_norm: e.sub_item_norm },
        campos: [
          ...CAMPOS_EQUIPO.map((c) => ({ col: c, valor: c === 'activo_pendiente' ? (e[c] ? 1 : 0) : e[c], origen: e.origenes?.[c] })),
          { col: 'referencia_id', valor: idDe(e.referencia), campo: 'referencia', origen: e.origenes?.referencia },
        ],
      });
    }

    // ---- Cola de revisión: no se pisa lo ya resuelto ----
    for (const c of plan.cola) {
      const antes = db.consultar('SELECT id FROM cola_revision WHERE tipo = ? AND clave = ?', [c.tipo, c.clave]).length;
      if (antes) continue;
      db.ejecutar('INSERT INTO cola_revision (tipo, clave, valor_original, motivo, creada) VALUES (?, ?, ?, ?, ?)',
        [c.tipo, c.clave, texto(c.valor_original), texto(c.motivo), fecha]);
      stats.cola.nuevas++;
    }

    db.ejecutar(
      `INSERT INTO historial_cambios (fecha, editor, autorizacion, entidad, accion, detalle) VALUES (?, ?, ?, 'importacion', 'importacion', ?)`,
      [fecha, editor, autorizacion, JSON.stringify(stats)],
    );
  });
  return stats;
}

/** Catálogo completo en memoria: referencias (con sus orígenes) y tabla de alias lista para resolverReferencia(). */
export function cargarCatalogo(db) {
  const referencias = new Map();
  const porId = new Map();
  for (const r of db.consultar('SELECT * FROM referencia')) {
    r.origenes = {};
    referencias.set(r.nombre, r);
    porId.set(r.id, r);
  }
  for (const o of db.consultar("SELECT entidad_id, campo, origen, nota FROM dato_origen WHERE entidad = 'referencia'")) {
    if (porId.has(o.entidad_id)) porId.get(o.entidad_id).origenes[o.campo] = { origen: o.origen, nota: o.nota };
  }
  const alias = new Map();
  for (const a of db.consultar('SELECT * FROM alias_referencia')) {
    alias.set(a.clave, { textoOriginal: a.texto_original, referencia: a.referencia_id ? porId.get(a.referencia_id)?.nombre ?? null : null, porDefinir: a.por_definir });
  }
  return { referencias, alias };
}

/** Datos propios de un equipo (con sus orígenes) o null si no está en la base. */
export function obtenerEquipo(db, serial, subItem) {
  const e = db.consultar('SELECT * FROM equipo WHERE serial_norm = ? AND sub_item_norm = ?', [serialNormalizado(serial), claveAlias(subItem)])[0];
  if (!e) return null;
  e.origenes = {};
  for (const o of db.consultar("SELECT campo, origen, nota FROM dato_origen WHERE entidad = 'equipo' AND entidad_id = ?", [e.id])) {
    e.origenes[o.campo] = { origen: o.origen, nota: o.nota };
  }
  e.referencia = e.referencia_id ? db.consultar('SELECT nombre FROM referencia WHERE id = ?', [e.referencia_id])[0]?.nombre ?? null : null;
  return e;
}

/** Opciones de configuración ya tipadas. */
export function leerConfig(db) {
  const c = Object.fromEntries(db.consultar('SELECT clave, valor FROM config').map((r) => [r.clave, r.valor]));
  return { imprimirRamSinVerificar: c.imprimir_ram_sin_verificar === '1' };
}

export { claveEquipo };
