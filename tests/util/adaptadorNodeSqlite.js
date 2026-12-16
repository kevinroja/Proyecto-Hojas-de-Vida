/** Adaptador de prueba sobre node:sqlite (mismo motor SQLite que sql.js). Solo para pruebas en Node ≥ 22. */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function hayNodeSqlite() {
  try { require('node:sqlite'); return true; } catch { return false; }
}

export function crearBasePrueba() {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const limpiar = (p) => p.map((x) => (x === undefined ? null : x));
  let profundidad = 0;
  return {
    ejecutar(sql, params = []) { const r = db.prepare(sql).run(...limpiar(params)); return { cambios: Number(r.changes) }; },
    consultar(sql, params = []) { return db.prepare(sql).all(...limpiar(params)).map((f) => ({ ...f })); },
    ejecutarScript(sql) { db.exec(sql); },
    transaccion(fn) {
      if (profundidad > 0) return fn();
      db.exec('BEGIN');
      profundidad++;
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { profundidad--; }
    },
    cerrar() { db.close(); },
  };
}
