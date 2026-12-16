/**
 * Modelo de datos: Persona, Activo y Asignación, construido a partir de las
 * filas ya leídas del Excel (ver lector/leerLibro.js).
 *
 *   Persona    -> una fila de Staff_control (clave: Oracle ID, como texto)
 *   Activo     -> una fila de Computer / Monitor / Docking / KIT / Headset
 *   Asignación -> el vínculo Activo.codigoEmpleado == Persona.oracleId
 *
 * Cada activo se clasifica según su Employee_Code:
 *   'asignado'  el código existe en Staff_control
 *   'stock'     no tiene código (el equipo está en bodega)
 *   'generico'  código tipo Office_*: no es una persona -> se EXCLUYE de las actas
 *   'huerfano'  tiene código pero no existe en Staff_control -> se EXCLUYE y se reporta
 */
import {
  HOJA_PERSONAS,
  HOJAS_ACTIVOS,
  PATRON_CODIGO_GENERICO,
  PATRON_ACTIVO_PENDIENTE,
  ESTADO_VIGENTE,
} from './config.js';
import {
  limpiarTexto,
  normalizarId,
  normalizarSerial,
  normalizarCorreo,
  normalizarEstado,
  normalizarFecha,
} from './normalizar.js';

/**
 * Activo fijo de una fila: el primer valor real entre las columnas candidatas, en orden de
 * prioridad (GCoE primero, luego Gallagher). Los vacíos, el "0" y los textos de activo pendiente
 * ("Pendiente Activo") se saltan. Si no hay ninguno real pero se vio un texto pendiente,
 * se informa `pendiente: true` (distinto de "sin activo").
 */
export function resolverActivoFijo(fila, columnas) {
  let pendiente = false;
  for (const col of [].concat(columnas)) {
    const v = limpiarTexto(fila[col]);
    if (v === null || v === '0') continue;
    if (PATRON_ACTIVO_PENDIENTE.test(v)) { pendiente = true; continue; }
    return { activoFijo: v, pendiente: false };
  }
  return { activoFijo: null, pendiente };
}

/** Pista para ayudar a quien corrige el Excel a entender qué hay en un código huérfano. */
function pistaCodigoHuerfano(codigo) {
  if (/gcoe|gallagher/i.test(codigo)) return 'Parece un activo fijo escrito en la columna de código de empleado';
  if (/^\d{1,4}$/.test(codigo)) return 'Número demasiado corto para ser un Oracle ID';
  if (/\s/.test(codigo) && codigo.length >= 8) return 'Parece una nota de texto, no un código';
  return null;
}

/** Clasifica el código de empleado de un activo. */
export function clasificarCodigo(codigo, personas) {
  if (codigo === null) return 'stock';
  if (personas.has(codigo)) return 'asignado';
  if (PATRON_CODIGO_GENERICO.test(codigo)) return 'generico';
  return 'huerfano';
}

/**
 * Construye el modelo completo.
 * @param {{hojas:Object}} libro  Resultado de leerLibro()
 */
export function construirModelo(libro) {
  const personas = new Map(); // oracleId -> Persona
  const lectura = {
    filasPersonaSinId: [], // filas de Staff_control con nombre pero sin Oracle ID
    filasFantasma: 0, // filas de Staff_control sin Oracle ID ni nombre (solo fórmulas): ruido
    personasGenericas: [], // filas de Staff_control con código tipo Office_*: no son personas
    idsDuplicados: [], // { oracleId, filas:[...] }
    estadosConVariante: [], // { oracleId, original }
  };

  // ---------- Personas ----------
  const c = HOJA_PERSONAS.columnas;
  const filasStaff = libro.hojas[HOJA_PERSONAS.nombre]?.filas ?? [];
  const filasPorId = new Map();
  for (const f of filasStaff) {
    const oracleId = normalizarId(f[c.oracleId]);
    if (!oracleId) {
      if (limpiarTexto(f[c.nombre])) lectura.filasPersonaSinId.push(f._fila);
      else lectura.filasFantasma++;
      continue;
    }
    if (PATRON_CODIGO_GENERICO.test(oracleId)) {
      lectura.personasGenericas.push({ oracleId, fila: f._fila });
      continue;
    }
    if (!filasPorId.has(oracleId)) filasPorId.set(oracleId, []);
    filasPorId.get(oracleId).push(f._fila);
    if (personas.has(oracleId)) continue; // gana la primera aparición

    const { estado, variante } = normalizarEstado(f[c.estado]);
    if (variante) lectura.estadosConVariante.push({ oracleId, original: limpiarTexto(f[c.estado]) });

    personas.set(oracleId, {
      oracleId,
      nombre: limpiarTexto(f[c.nombre]),
      cargo: limpiarTexto(f[c.cargo]),
      division: limpiarTexto(f[c.division]),
      pais: limpiarTexto(f[c.pais]),
      ubicacion: limpiarTexto(f[c.ubicacion]),
      correo: normalizarCorreo(f[c.correo]),
      jefeDirecto: limpiarTexto(f[c.jefeDirecto]),
      estado,
      vigente: estado === ESTADO_VIGENTE,
      _fila: f._fila,
    });
  }
  for (const [oracleId, filas] of filasPorId) {
    if (filas.length > 1) lectura.idsDuplicados.push({ oracleId, filas });
  }

  // ---------- Activos ----------
  const activos = [];
  for (const [hoja, cfg] of Object.entries(HOJAS_ACTIVOS)) {
    const filas = libro.hojas[hoja]?.filas ?? [];
    const k = cfg.columnas;
    for (const f of filas) {
      const serial = normalizarSerial(f[k.serial]);
      const { activoFijo, pendiente: activoPendiente } = resolverActivoFijo(f, k.activoFijo);
      const subItem = limpiarTexto(f[k.subItem]);
      const codigoEmpleado = normalizarId(f[k.codigoEmpleado]);
      // Una fila sin identificación propia ni código es ruido (p. ej. solo fórmulas): se ignora.
      // Si tiene código pero no identificación (una nota, un total) se CONSERVA para reportarla.
      const sinIdentificacion = !subItem && !serial && !activoFijo && !activoPendiente;
      if (sinIdentificacion && !codigoEmpleado) continue;
      const clase = clasificarCodigo(codigoEmpleado, personas);
      const fechaCompra = k.fechaCompra
        ? normalizarFecha(f[[].concat(k.fechaCompra).find((col) => normalizarFecha(f[col]))])
        : null;

      activos.push({
        id: `${hoja}:${f._fila}`,
        hoja,
        fila: f._fila,
        tipo: cfg.tipo,
        subItem,
        subCategoria: limpiarTexto(f[k.subCategoria]),
        serial,
        activoFijo,
        activoPendiente,
        nombreEquipo: k.nombreEquipo ? limpiarTexto(f[k.nombreEquipo]) : null,
        especificacion: k.especificacion ? limpiarTexto(f[k.especificacion]) : null,
        ram: k.ram ? limpiarTexto(f[k.ram]) : null,
        modelo: k.modelo ? limpiarTexto(f[k.modelo]) : null,
        fechaCompra,
        codigoEmpleado,
        sinIdentificacion,
        clase,
        pista: clase === 'huerfano' ? pistaCodigoHuerfano(codigoEmpleado) : null,
      });
    }
  }

  // ---------- Asignaciones (solo clase 'asignado') ----------
  const asignaciones = activos
    .filter((a) => a.clase === 'asignado')
    .map((a) => ({ oracleId: a.codigoEmpleado, activoId: a.id }));

  // Códigos genéricos que SÍ aparecen como filas en Staff_control (p. ej. Office_Connecta_80):
  // sus activos son de un puesto/oficina, no de una persona.
  const genericosEnStaff = new Set(lectura.personasGenericas.map((g) => g.oracleId));

  return { personas, activos, asignaciones, lectura, genericosEnStaff };
}

/**
 * Elige el computador "principal" (el del encabezado del acta) cuando hay varios.
 * Regla provisional, pendiente de confirmar: el de compra más reciente;
 * sin fecha queda de último; a igualdad, el primero en la hoja.
 */
export function elegirComputadorPrincipal(computadores) {
  if (computadores.length === 0) return null;
  const orden = [...computadores].sort((a, b) => {
    const ta = a.fechaCompra ? a.fechaCompra.getTime() : -Infinity;
    const tb = b.fechaCompra ? b.fechaCompra.getTime() : -Infinity;
    if (tb !== ta) return tb - ta;
    return a.fila - b.fila;
  });
  return orden[0];
}

/**
 * Todo lo que necesita un acta para una persona, siguiendo las reglas de negocio:
 *  - computador(es) y monitor(es): una fila por activo (el principal va primero)
 *  - docking y headset: solo Sí/No (con cantidad)
 *  - kit: la referencia (Sub_Item) o No
 */
export function equiposDePersona(modelo, oracleId) {
  const persona = modelo.personas.get(oracleId) ?? null;
  const propios = modelo.activos.filter((a) => a.clase === 'asignado' && a.codigoEmpleado === oracleId);
  const de = (tipo) => propios.filter((a) => a.tipo === tipo);

  const principal = elegirComputadorPrincipal(de('computador'));
  const computadores = de('computador').sort((a, b) => (b === principal) - (a === principal));
  const docking = de('docking');
  const headset = de('headset');
  const kits = [...new Set(de('kit').map((a) => a.subItem).filter(Boolean))];

  return {
    persona,
    computadorPrincipal: principal,
    computadores,
    monitores: de('monitor'),
    docking: { tiene: docking.length > 0, cantidad: docking.length },
    headset: { tiene: headset.length > 0, cantidad: headset.length },
    kit: { tiene: de('kit').length > 0, cantidad: de('kit').length, referencias: kits },
  };
}
