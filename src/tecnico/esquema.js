/**
 * Esquema de datos/referencias.db (solo datos técnicos de equipos; NO contiene datos de personas).
 * Las reglas de validación viven aquí (CHECK, claves foráneas, triggers) para que valgan también
 * cuando se modifica la base desde la consola SQL.
 * `db` es un adaptador (ver adaptadorSqlJs.js): { ejecutar, consultar, ejecutarScript, transaccion }.
 */
export const VERSION_ESQUEMA = 1;

const CAMPOS_TECNICOS_SQL = `
  procesador TEXT,
  velocidad_ghz REAL CHECK (velocidad_ghz IS NULL OR velocidad_ghz BETWEEN 0.3 AND 8),
  nucleos INTEGER CHECK (nucleos IS NULL OR nucleos BETWEEN 1 AND 256),
  bus_mhz INTEGER CHECK (bus_mhz IS NULL OR bus_mhz BETWEEN 100 AND 20000),
  %RAM%
  almacenamiento TEXT CHECK (almacenamiento IS NULL OR almacenamiento GLOB '[0-9]* [GT]B'),
  tecnologia TEXT CHECK (tecnologia IS NULL OR tecnologia IN ('SSD', 'HDD')),
  sistema_operativo TEXT,
  office TEXT,
  antivirus TEXT,
  otros TEXT`;

const RAM_SQL = 'ram_gb INTEGER CHECK (ram_gb IS NULL OR ram_gb BETWEEN 1 AND 4096),';

export const DDL = `
CREATE TABLE meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);

CREATE TABLE referencia (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  marca TEXT,
  ${CAMPOS_TECNICOS_SQL.replace('%RAM%', '')},
  nota TEXT,
  activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0, 1))
);

CREATE TABLE alias_referencia (
  id INTEGER PRIMARY KEY,
  clave TEXT NOT NULL UNIQUE,
  texto_original TEXT NOT NULL,
  referencia_id INTEGER REFERENCES referencia (id),
  por_definir TEXT,
  CHECK (referencia_id IS NOT NULL OR por_definir IS NOT NULL)
);

CREATE TABLE equipo (
  id INTEGER PRIMARY KEY,
  serial_norm TEXT NOT NULL,
  sub_item_norm TEXT NOT NULL,
  serial TEXT NOT NULL,
  sub_item TEXT,
  activo_fijo TEXT,
  activo_pendiente INTEGER NOT NULL DEFAULT 0 CHECK (activo_pendiente IN (0, 1)),
  referencia_id INTEGER REFERENCES referencia (id),
  ${CAMPOS_TECNICOS_SQL.replace('%RAM%', RAM_SQL)},
  nota_tecnica TEXT,
  UNIQUE (serial_norm, sub_item_norm)
);

CREATE TABLE dato_origen (
  entidad TEXT NOT NULL CHECK (entidad IN ('referencia', 'equipo', 'alias')),
  entidad_id INTEGER NOT NULL,
  campo TEXT NOT NULL,
  origen TEXT NOT NULL,
  fecha TEXT NOT NULL,
  nota TEXT,
  PRIMARY KEY (entidad, entidad_id, campo)
);

CREATE TABLE cola_revision (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL,
  clave TEXT NOT NULL,
  valor_original TEXT,
  motivo TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'resuelta', 'descartada')),
  creada TEXT NOT NULL,
  UNIQUE (tipo, clave)
);

CREATE TABLE historial_cambios (
  id INTEGER PRIMARY KEY,
  fecha TEXT NOT NULL,
  editor TEXT,
  autorizacion TEXT,
  entidad TEXT NOT NULL,
  entidad_id INTEGER,
  campo TEXT,
  antes TEXT,
  despues TEXT,
  accion TEXT NOT NULL CHECK (accion IN ('importacion', 'insert', 'update', 'delete', 'restaurar')),
  detalle TEXT
);

CREATE INDEX idx_equipo_referencia ON equipo (referencia_id);
CREATE INDEX idx_equipo_activo ON equipo (activo_fijo);
CREATE INDEX idx_historial_entidad ON historial_cambios (entidad, entidad_id);

CREATE TRIGGER historial_sin_update BEFORE UPDATE ON historial_cambios
BEGIN SELECT RAISE(ABORT, 'El historial de cambios no se puede modificar'); END;
CREATE TRIGGER historial_sin_delete BEFORE DELETE ON historial_cambios
BEGIN SELECT RAISE(ABORT, 'El historial de cambios no se puede borrar'); END;

CREATE VIEW v_equipo_efectivo AS
SELECT
  e.id, e.serial, e.sub_item, e.activo_fijo, e.activo_pendiente,
  r.nombre AS referencia, r.marca,
  COALESCE(e.procesador, r.procesador) AS procesador,
  COALESCE(e.velocidad_ghz, r.velocidad_ghz) AS velocidad_ghz,
  COALESCE(e.nucleos, r.nucleos) AS nucleos,
  COALESCE(e.bus_mhz, r.bus_mhz) AS bus_mhz,
  e.ram_gb AS ram_gb,
  COALESCE(e.almacenamiento, r.almacenamiento) AS almacenamiento,
  COALESCE(e.tecnologia, r.tecnologia) AS tecnologia,
  COALESCE(e.sistema_operativo, r.sistema_operativo) AS sistema_operativo,
  COALESCE(e.office, r.office) AS office,
  COALESCE(e.antivirus, r.antivirus) AS antivirus,
  COALESCE(e.otros, r.otros) AS otros,
  e.nota_tecnica
FROM equipo e LEFT JOIN referencia r ON r.id = e.referencia_id;
`;

export const CONFIG_POR_DEFECTO = { imprimir_ram_sin_verificar: '0' };

/** Crea una base nueva con el esquema vigente. */
export function crearEsquema(db) {
  db.ejecutarScript('PRAGMA foreign_keys = ON;');
  db.ejecutarScript(DDL);
  db.ejecutar('INSERT INTO meta (clave, valor) VALUES (?, ?)', ['version_esquema', String(VERSION_ESQUEMA)]);
  for (const [k, v] of Object.entries(CONFIG_POR_DEFECTO)) db.ejecutar('INSERT INTO config (clave, valor) VALUES (?, ?)', [k, v]);
}

export function versionEsquema(db) {
  try {
    return Number(db.consultar("SELECT valor FROM meta WHERE clave = 'version_esquema'")[0]?.valor ?? 0);
  } catch {
    return 0;
  }
}
