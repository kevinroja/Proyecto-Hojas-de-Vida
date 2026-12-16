/**
 * Compara dos cargas del inventario (modelos de dominio/modelo.js) para informar qué cambió.
 * Equipos = computadores y monitores (los que se identifican por serial o activo fijo).
 * Clave del equipo: tipo + serial (sin distinguir mayúsculas); sin serial, el activo fijo.
 * Limitación: si a un equipo se le completa el serial entre cargas, figura como retirado y nuevo.
 */
import { claveSerial } from '../dominio/normalizar.js';

const TIPOS = new Set(['computador', 'monitor']);

function indexarEquipos(modelo) {
  const indice = new Map();
  for (const a of modelo.activos) {
    if (!TIPOS.has(a.tipo)) continue;
    const serial = claveSerial(a.serial);
    const clave = serial ? `${a.tipo}|S:${serial}` : a.activoFijo ? `${a.tipo}|A:${a.activoFijo.toUpperCase()}` : null;
    if (clave && !indice.has(clave)) indice.set(clave, a);
  }
  return indice;
}

const equipo = (a) => ({ tipo: a.tipo, serial: a.serial, activoFijo: a.activoFijo, subItem: a.subItem, codigoEmpleado: a.codigoEmpleado });
const persona = (p) => ({ oracleId: p.oracleId, nombre: p.nombre });

/** @returns {null | object} null en la primera carga (no hay con qué comparar) */
export function compararInventarios(anterior, nuevo) {
  if (!anterior) return null;

  const personasNuevas = [...nuevo.personas.values()].filter((p) => !anterior.personas.has(p.oracleId)).map(persona);
  const personasRetiradas = [...anterior.personas.values()].filter((p) => !nuevo.personas.has(p.oracleId)).map(persona);

  const antes = indexarEquipos(anterior);
  const ahora = indexarEquipos(nuevo);
  const equiposNuevos = [];
  const equiposRetirados = [];
  const equiposReasignados = [];
  for (const [k, a] of ahora) {
    const previo = antes.get(k);
    if (!previo) equiposNuevos.push(equipo(a));
    else if ((previo.codigoEmpleado ?? null) !== (a.codigoEmpleado ?? null)) {
      equiposReasignados.push({ ...equipo(a), de: previo.codigoEmpleado ?? null, a: a.codigoEmpleado ?? null });
    }
  }
  for (const [k, a] of antes) if (!ahora.has(k)) equiposRetirados.push(equipo(a));

  const sinCambios = ![personasNuevas, personasRetiradas, equiposNuevos, equiposRetirados, equiposReasignados].some((l) => l.length);
  return { personasNuevas, personasRetiradas, equiposNuevos, equiposRetirados, equiposReasignados, sinCambios };
}
