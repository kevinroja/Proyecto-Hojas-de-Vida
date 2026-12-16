/**
 * ActaData: el objeto único que alimenta el PDF y el Excel (para que no se desfasen).
 * Reglas (acordadas): un acta por computador; el principal lleva los periféricos;
 * monitores: 2 en el formulario y el resto en Observaciones; monitor sin serial -> activo fijo;
 * docking/headset Sí/No con cantidad; kit = referencia o No; correo faltante = vacío + advertencia.
 */
import { equiposDePersona } from '../dominio/modelo.js';

const MARCAS = [
  [/^(hp|hewlett)/i, 'HP'],
  [/^(lenovo|thinkpad|portatil lenovo|portátil lenovo)/i, 'Lenovo'],
  [/^(dell)/i, 'Dell'],
  [/^(macbook|apple)/i, 'Apple'],
  [/^(asus)/i, 'ASUS'],
  [/^(acer)/i, 'Acer'],
  [/^(samsung|monitor_samsung)/i, 'Samsung'],
  [/^(monitor_arzopa|arzopa)/i, 'Arzopa'],
  [/^(lg)\b/i, 'LG'],
];

/** Marca por tabla de prefijos conocidos; null si no se reconoce (se advierte, no se inventa). */
export function inferirMarca(texto) {
  const t = (texto ?? '').trim();
  for (const [re, marca] of MARCAS) if (re.test(t)) return marca;
  return null;
}

/** Texto de un monitor para la casilla "Marca y/o modelo". */
function describirMonitor(m) {
  const marca = inferirMarca(m.subItem);
  const base = (m.subItem ?? '').replace(/^monitor_?/i, '').trim();
  return [marca && marca.toLowerCase() === base.toLowerCase() ? marca : base, m.modelo].filter(Boolean).join(' ').trim() || null;
}

function aSiNo(grupo) {
  return grupo.tiene ? (grupo.cantidad > 1 ? `Sí (${grupo.cantidad})` : 'Sí') : 'No';
}

/**
 * Construye las actas de UNA persona (una por computador). [] si no tiene computador.
 * @returns {Array<object>} ActaData[]
 */
export function construirActas(modelo, oracleId, { fecha = new Date(), tecnico = null } = {}) {
  const eq = equiposDePersona(modelo, oracleId);
  if (!eq.persona || eq.computadores.length === 0) return [];
  const p = eq.persona;

  return eq.computadores.map((pc, i) => {
    const esPrincipal = i === 0;
    const advertencias = [];
    const adv = (codigo, detalle) => advertencias.push({ codigo, detalle });

    if (!p.correo) adv('SIN_CORREO', 'La persona no tiene correo corporativo válido');
    if (!p.vigente) adv('NO_VIGENTE', `Estado de contratación: ${p.estado ?? 'sin estado'}`);
    if (eq.computadores.length > 1) adv('VARIOS_COMPUTADORES', `${eq.computadores.length} computadores: esta acta corresponde al ${esPrincipal ? 'principal' : 'adicional'}`);
    if (!pc.serial) adv('COMPUTADOR_SIN_SERIAL', 'El computador no tiene serial');
    if (pc.activoPendiente) adv('ACTIVO_PENDIENTE', 'El computador tiene el activo fijo pendiente de asignar');
    else if (!pc.activoFijo) adv('COMPUTADOR_SIN_ACTIVO', 'El computador no tiene activo fijo');

    const marca = inferirMarca(pc.subItem);
    if (!marca) adv('MARCA_NO_IDENTIFICADA', `No se reconoce la marca en "${pc.subItem ?? 'sin descripción'}"`);

    // Datos técnicos (referencias.db): `tecnico` es el resolutor de src/tecnico/paraActa.js (opcional)
    const t = tecnico ? tecnico(pc) : null;
    if (t && !t.referencia) adv('SIN_REFERENCIA', 'No se determinó la referencia estándar: los datos técnicos pueden estar incompletos');
    if (t?.verificar) adv('TECNICO_POR_VERIFICAR', t.nota ?? 'Datos técnicos por verificar');

    // Periféricos: solo en el acta del computador principal
    const monitores = esPrincipal ? eq.monitores : [];
    const idMonitor = (m) => {
      if (m.serial) return m.serial;
      if (m.activoFijo) {
        adv('MONITOR_SIN_SERIAL', `Monitor sin serial: se muestra el activo fijo ${m.activoFijo}`);
        return m.activoFijo;
      }
      adv('MONITOR_SIN_ID', m.activoPendiente ? 'Monitor sin serial y con el activo fijo pendiente de asignar' : 'Monitor sin serial ni activo fijo');
      return null;
    };
    const ids = monitores.map(idMonitor);
    const descripciones = [...new Set(monitores.map(describirMonitor).filter(Boolean))];

    const obs = [];
    if (monitores.length > 2) {
      adv('MONITORES_EXTRA', `${monitores.length} monitores: del 3.º en adelante van en Observaciones`);
      monitores.slice(2).forEach((m, j) => obs.push(`Monitor ${j + 3}: ${describirMonitor(m) ?? 'sin descripción'} - ${ids[j + 2] ?? 'sin identificación'}`));
    }

    return {
      persona: { oracleId: p.oracleId, nombre: p.nombre, correo: p.correo, area: p.division },
      activoEncabezado: pc.activoFijo ?? pc.serial,
      esPrincipal,
      computador: {
        marca,
        modelo: pc.subItem,
        serie: pc.serial,
        ram: t?.ram ?? pc.ram,
        activoFijo: pc.activoFijo,
      },
      tecnico: t,
      monitores: {
        cantidad: monitores.length,
        descripcion: descripciones.join(' / ') || null,
        serial1: ids[0] ?? null,
        serial2: ids[1] ?? null,
      },
      comboteclado: esPrincipal ? (eq.kit.tiene ? eq.kit.referencias.join(' / ') || 'Sí' : 'No') : null,
      docking: esPrincipal ? aSiNo(eq.docking) : null,
      headset: esPrincipal ? aSiNo(eq.headset) : null,
      fechaEntrega: fecha,
      observaciones: obs.join('\n') || null,
      advertencias,
    };
  });
}

/**
 * Todas las actas generables + informe de quién queda fuera y por qué.
 * @returns {{actas:Array, excluidas:Array<{oracleId,nombre,motivo,detalle}>, resumen:object}}
 */
export function construirTodas(modelo, opciones) {
  const actas = [];
  const excluidas = [];
  for (const oracleId of modelo.personas.keys()) {
    const hechas = construirActas(modelo, oracleId, opciones);
    if (hechas.length) { actas.push(...hechas); continue; }
    const tiene = modelo.activos.some((a) => a.clase === 'asignado' && a.codigoEmpleado === oracleId);
    if (tiene) {
      const p = modelo.personas.get(oracleId);
      excluidas.push({ oracleId, nombre: p.nombre, motivo: 'SIN_COMPUTADOR', detalle: 'Tiene otros activos pero ningún computador' });
    }
  }
  const conAdv = actas.filter((a) => a.advertencias.length).length;
  return {
    actas,
    excluidas,
    resumen: {
      actas: actas.length,
      personasConActa: new Set(actas.map((a) => a.persona.oracleId)).size,
      actasConAdvertencias: conAdv,
      personasExcluidas: excluidas.length,
      activosGenericosExcluidos: modelo.activos.filter((a) => a.clase === 'generico').length,
      activosHuerfanosExcluidos: modelo.activos.filter((a) => a.clase === 'huerfano').length,
    },
  };
}
