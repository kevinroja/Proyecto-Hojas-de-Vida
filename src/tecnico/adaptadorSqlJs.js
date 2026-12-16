/**
 * Adaptador de sql.js (SQLite en WebAssembly) a la interfaz mínima que usa esta capa:
 *   ejecutar(sql, params) -> {cambios}   consultar(sql, params) -> [objetos]
 *   ejecutarScript(sql)                  transaccion(fn)
 * @param {import('sql.js').Database} db
 */
export function adaptarSqlJs(db) {
  const limpiar = (params) => params.map((p) => (p === undefined ? null : p));
  let profundidad = 0;
  return {
    ejecutar(sql, params = []) {
      db.run(sql, limpiar(params));
      return { cambios: db.getRowsModified() };
    },
    consultar(sql, params = []) {
      const st = db.prepare(sql);
      try {
        st.bind(limpiar(params));
        const filas = [];
        while (st.step()) filas.push(st.getAsObject());
        return filas;
      } finally {
        st.free();
      }
    },
    ejecutarScript(sql) { db.exec(sql); },
    transaccion(fn) {
      if (profundidad > 0) return fn();
      db.run('BEGIN');
      profundidad++;
      try {
        const r = fn();
        db.run('COMMIT');
        return r;
      } catch (e) {
        db.run('ROLLBACK');
        throw e;
      } finally {
        profundidad--;
      }
    },
    /** Bytes del archivo .db (para guardar en disco). */
    exportar() { return db.export(); },
    cerrar() { db.close(); },
  };
}
