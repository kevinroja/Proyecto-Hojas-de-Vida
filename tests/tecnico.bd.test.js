import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearBasePrueba, hayNodeSqlite } from './util/adaptadorNodeSqlite.js';
import { filasSinteticas } from './util/filasReferencias.js';
import { crearEsquema, versionEsquema, VERSION_ESQUEMA } from '../src/tecnico/esquema.js';
import { planificarImportacion } from '../src/tecnico/importador.js';
import { guardarImportacion, cargarCatalogo, obtenerEquipo, leerConfig } from '../src/tecnico/repositorio.js';
import { resolverReferencia } from '../src/tecnico/referencias.js';
import { valoresTecnicos, valoresParaActa } from '../src/tecnico/valores.js';

const opciones = { skip: !hayNodeSqlite() && 'node:sqlite no disponible (requiere Node 22 o superior)' };
const FECHA = '2026-11-29T10:00:00.000Z';

function baseConDatos() {
  const db = crearBasePrueba();
  crearEsquema(db);
  const plan = planificarImportacion(filasSinteticas());
  const stats = guardarImportacion(db, plan, { fecha: FECHA, editor: 'Prueba', autorizacion: 'T-1' });
  return { db, plan, stats };
}
const cuenta = (db, tabla, donde = '1=1', p = []) => db.consultar(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`, p)[0].n;

test('esquema: versión, configuración por defecto y tablas', opciones, () => {
  const db = crearBasePrueba();
  crearEsquema(db);
  assert.equal(versionEsquema(db), VERSION_ESQUEMA);
  assert.deepEqual(leerConfig(db), { imprimirRamSinVerificar: false });
  const tablas = db.consultar("SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => t.name).sort();
  assert.deepEqual(tablas, ['alias_referencia', 'cola_revision', 'config', 'dato_origen', 'equipo', 'historial_cambios', 'meta', 'referencia']);
  assert.equal(versionEsquema(crearBasePrueba()), 0); // base vacía
});

test('restricciones del esquema: valores inválidos y referencias inexistentes se rechazan', opciones, () => {
  const { db } = baseConDatos();
  const mal = (sql, p = []) => assert.throws(() => db.ejecutar(sql, p));
  mal("UPDATE referencia SET tecnologia = 'NVMe' WHERE nombre = 'HP ProBook 440'");
  mal("UPDATE referencia SET almacenamiento = '512gb' WHERE nombre = 'HP ProBook 440'");
  mal("UPDATE referencia SET velocidad_ghz = 99 WHERE nombre = 'HP ProBook 440'");
  mal("UPDATE equipo SET ram_gb = 0 WHERE serial = 'ABC0000002'");
  mal("UPDATE equipo SET referencia_id = 9999 WHERE serial = 'ABC0000002'");
  mal("INSERT INTO alias_referencia (clave, texto_original) VALUES ('x', 'x')"); // sin destino ni "por definir"
  mal("INSERT INTO dato_origen (entidad, entidad_id, campo, origen, fecha) VALUES ('otra', 1, 'c', 'o', 'f')");
  mal("DELETE FROM referencia WHERE nombre = 'HP ProBook 440'"); // tiene equipos
  db.ejecutar("UPDATE referencia SET almacenamiento = '2 TB', tecnologia = 'HDD' WHERE nombre = 'HP ProBook 440'"); // válido
});

test('el historial es de solo agregar: no se modifica ni se borra', opciones, () => {
  const { db } = baseConDatos();
  assert.throws(() => db.ejecutar("UPDATE historial_cambios SET editor = 'otro'"), /no se puede modificar/);
  assert.throws(() => db.ejecutar('DELETE FROM historial_cambios'), /no se puede borrar/);
});

test('importación: crea referencias, alias, equipos y cola; registra quién y con qué autorización', opciones, () => {
  const { db, stats } = baseConDatos();
  assert.deepEqual([stats.referencias.nuevos, stats.alias.nuevos, stats.equipos.nuevos, stats.cola.nuevas], [6, 6, 8, 5]);
  assert.equal(cuenta(db, 'referencia'), 6);
  assert.equal(cuenta(db, 'alias_referencia'), 6);
  assert.equal(cuenta(db, 'equipo'), 8);
  assert.equal(cuenta(db, 'cola_revision', "estado = 'pendiente'"), 5);
  const h = db.consultar("SELECT * FROM historial_cambios WHERE entidad = 'importacion'")[0];
  assert.deepEqual([h.editor, h.autorizacion, h.accion, h.fecha], ['Prueba', 'T-1', 'importacion', FECHA]);
  assert.equal(JSON.parse(h.detalle).equipos.nuevos, 8);
});

test('importación idempotente: repetirla no cambia nada (solo anota la corrida)', opciones, () => {
  const { db, plan } = baseConDatos();
  const antes = cuenta(db, 'historial_cambios');
  const s = guardarImportacion(db, plan, { fecha: FECHA });
  assert.deepEqual([s.referencias.nuevos, s.referencias.actualizados, s.alias.nuevos, s.alias.actualizados, s.equipos.nuevos, s.equipos.actualizados, s.cola.nuevas], [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(cuenta(db, 'historial_cambios'), antes + 1);
  assert.equal(cuenta(db, 'equipo'), 8);
});

test('una reimportación actualiza lo no editado y deja el cambio en el historial', opciones, () => {
  const { db } = baseConDatos();
  const f = filasSinteticas();
  f.catalogo[0].Núcleos = 12; // el catálogo cambia: ProBook de 10 a 12 núcleos
  const s = guardarImportacion(db, planificarImportacion(f), { fecha: FECHA });
  assert.equal(s.referencias.actualizados, 1);
  assert.equal(db.consultar("SELECT nucleos FROM referencia WHERE nombre = 'HP ProBook 440'")[0].nucleos, 12);
  const h = db.consultar("SELECT campo, antes, despues, accion FROM historial_cambios WHERE campo = 'nucleos'")[0];
  assert.deepEqual(h, { campo: 'nucleos', antes: '10', despues: '12', accion: 'importacion' });
});

test('lo editado a mano NUNCA lo pisa una reimportación', opciones, () => {
  const { db, plan } = baseConDatos();
  const id = db.consultar("SELECT id FROM referencia WHERE nombre = 'HP ProBook 440'")[0].id;
  db.ejecutar('UPDATE referencia SET nucleos = 14 WHERE id = ?', [id]);
  db.ejecutar("INSERT INTO dato_origen (entidad, entidad_id, campo, origen, fecha) VALUES ('referencia', ?, 'nucleos', 'Edición manual', ?) ON CONFLICT (entidad, entidad_id, campo) DO UPDATE SET origen = excluded.origen", [id, FECHA]);
  const eid = db.consultar("SELECT id FROM equipo WHERE serial = '5CD0000001'")[0].id;
  db.ejecutar('UPDATE equipo SET ram_gb = 24 WHERE id = ?', [eid]);
  db.ejecutar("INSERT INTO dato_origen (entidad, entidad_id, campo, origen, fecha) VALUES ('equipo', ?, 'ram_gb', 'Edición manual', ?) ON CONFLICT (entidad, entidad_id, campo) DO UPDATE SET origen = excluded.origen", [eid, FECHA]);

  const f = filasSinteticas();
  f.catalogo[0].Núcleos = 12;
  const s = guardarImportacion(db, planificarImportacion(f), { fecha: FECHA });
  assert.equal(db.consultar('SELECT nucleos FROM referencia WHERE id = ?', [id])[0].nucleos, 14);
  assert.equal(db.consultar('SELECT ram_gb FROM equipo WHERE id = ?', [eid])[0].ram_gb, 24);
  assert.ok(s.protegidosPorEdicionManual >= 2);
  guardarImportacion(db, plan, { fecha: FECHA }); // incluso con el plan original
  assert.equal(db.consultar('SELECT nucleos FROM referencia WHERE id = ?', [id])[0].nucleos, 14);
});

test('la cola de revisión no pierde lo ya resuelto al reimportar', opciones, () => {
  const { db, plan } = baseConDatos();
  db.ejecutar("UPDATE cola_revision SET estado = 'resuelta' WHERE tipo = 'referencia_sin_catalogo'");
  guardarImportacion(db, plan, { fecha: FECHA });
  assert.equal(cuenta(db, 'cola_revision', "estado = 'resuelta'"), 1);
  assert.equal(cuenta(db, 'cola_revision'), 5);
});

test('importación atómica: si falla una fila no queda nada a medias', opciones, () => {
  const db = crearBasePrueba();
  crearEsquema(db);
  const plan = planificarImportacion(filasSinteticas());
  plan.equipos[1].tecnologia = 'NVMe'; // salta la normalización: la restricción de la base lo rechaza
  assert.throws(() => guardarImportacion(db, plan, { fecha: FECHA }));
  for (const t of ['referencia', 'alias_referencia', 'equipo', 'cola_revision', 'historial_cambios']) assert.equal(cuenta(db, t), 0, t);
});

test('catálogo en memoria: alias listos para resolver y referencias con su origen', opciones, () => {
  const { db } = baseConDatos();
  const cat = cargarCatalogo(db);
  assert.equal(cat.referencias.size, 6);
  assert.equal(cat.referencias.get('HP ProBook 440').origenes.nucleos.origen, 'Catálogo');
  assert.equal(resolverReferencia({ subItem: 'HP Probook 440 G10', serial: 'Z1' }, cat.alias).referencia, 'HP ProBook 440');
  assert.equal(resolverReferencia({ subItem: 'HPEliteBook840G11', serial: '5CD1234' }, cat.alias).referencia, 'HP ProBook 440'); // regla 5CD
  assert.equal(resolverReferencia({ subItem: 'Equipo Portatil', serial: 'Z1' }, cat.alias).estado, 'por_definir');
});

test('equipo por serial + Sub_Item: sin distinguir mayúsculas ni espacios; desconocido -> null', opciones, () => {
  const { db } = baseConDatos();
  const e = obtenerEquipo(db, ' 5cd0000001 ', 'HP Probook 440 G10');
  assert.equal(e.serial, '5CD0000001');
  assert.equal(e.referencia, 'HP ProBook 440');
  assert.equal(e.ram_gb, 16);
  assert.equal(e.origenes.ram_gb.origen, 'Típico del modelo (sin verificar)');
  assert.equal(obtenerEquipo(db, '5CD0000001', 'Otro modelo'), null);
  assert.equal(obtenerEquipo(db, 'NOEXISTE', 'HPProbook440G10'), null);
});

test('mismo serial con otro Sub_Item es otro equipo (la clave no es solo el serial)', opciones, () => {
  const { db } = baseConDatos();
  const f = filasSinteticas();
  f.equipos.push({ ...f.equipos[0], 'Sub_Item original': 'HPEliteBook840G11', 'Referencia estándar final': 'HP EliteBook 840', 'Activo Fijo GCoE': 'GCoE-99' });
  guardarImportacion(db, planificarImportacion(f), { fecha: FECHA });
  assert.equal(cuenta(db, 'equipo', "serial = '5CD0000001'"), 2);
});

test('vista v_equipo_efectivo: hereda del catálogo y respeta el dato propio', opciones, () => {
  const { db } = baseConDatos();
  const v = (serial) => db.consultar('SELECT * FROM v_equipo_efectivo WHERE serial = ?', [serial])[0];
  const p = v('5CD0000001');
  assert.deepEqual([p.referencia, p.nucleos, p.sistema_operativo, p.ram_gb, p.procesador], ['HP ProBook 440', 10, 'Windows 11', 16, 'Core i7']);
  const mac = v('MAC0000001');
  assert.deepEqual([mac.referencia, mac.procesador, mac.almacenamiento, mac.ram_gb, mac.sistema_operativo], ['Apple MacBook Pro', 'Apple M5 Max', '2 TB', 128, 'macOS']);
  assert.equal(v('PORT0000006').referencia, null); // sin referencia: no se inventa nada
});

test('de la base al acta: valores efectivos y opción de imprimir la RAM sin verificar', opciones, () => {
  const { db } = baseConDatos();
  const cat = cargarCatalogo(db);
  const e = obtenerEquipo(db, '5CD0000001', 'HPProbook440G10');
  const valores = valoresTecnicos({ referencia: cat.referencias.get(e.referencia), equipo: e });
  assert.equal(valores.campos.nucleos.fuente, 'referencia');
  assert.equal(valores.campos.ram_gb.fuente, 'equipo');
  assert.equal(valoresParaActa(valores, leerConfig(db)).ram, null); // por defecto no se imprime
  db.ejecutar("UPDATE config SET valor = '1' WHERE clave = 'imprimir_ram_sin_verificar'");
  assert.equal(leerConfig(db).imprimirRamSinVerificar, true);
  const a = valoresParaActa(valores, leerConfig(db));
  assert.deepEqual([a.ram, a.velocidad, a.bus, a.sistemaOperativo], ['16 GB', '1,70 GHz', '3200 MHz', 'Windows 11']);
});
