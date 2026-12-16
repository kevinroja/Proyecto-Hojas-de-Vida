/**
 * Importación de Referencias_computadores.xlsx (hojas Catalogo y Equipos) a un PLAN de datos.
 * Función pura: recibe filas ya leídas (objetos con los encabezados de cada hoja) y devuelve lo que
 * se debe guardar en la base; no toca disco ni SQLite.
 *
 *  - referencias: una por fila del Catálogo (+ las referencias usadas por los equipos que no tienen catálogo).
 *  - alias: escritura de Sub_Item -> referencia, deducida de la hoja Equipos (regla "Por referencia").
 *  - equipos: uno por fila de Equipos; solo guarda como valor propio lo que DIFIERE del catálogo.
 *  - cola: lo que no se pudo resolver (nada se adivina).
 */
import { limpiarTexto } from '../dominio/normalizar.js';
import { PATRON_ACTIVO_PENDIENTE } from '../dominio/config.js';
import { CAMPOS_TECNICOS, normalizarCampo } from './normalizadores.js';
import { claveAlias, claveEquipo, serialNormalizado, construirContextoSeriales, resolverReferencia } from './referencias.js';

export const ORIGEN_CATALOGO = 'Catálogo';
export const ORIGEN_HOJA_EQUIPOS = 'Hoja Equipos (importación)';

/** Encabezados de las hojas del archivo de control. */
export const COLUMNAS_CATALOGO = {
  nombre: 'Referencia estándar', marca: 'Marca', procesador: 'Procesador', velocidad_ghz: 'Velocidad (GHz)',
  nucleos: 'Núcleos', bus_mhz: 'Bus (MHz)', almacenamiento: 'Almacenamiento', tecnologia: 'Tecnología',
  sistema_operativo: 'Sistema operativo', office: 'Office', antivirus: 'Antivirus', nota: 'Origen / observaciones',
};
export const COLUMNAS_EQUIPOS = {
  serial: 'Serial', activo: 'Activo Fijo GCoE', subItem: 'Sub_Item original', subCategoria: 'SubCategory',
  referenciaFinal: 'Referencia estándar final', regla: 'Regla aplicada', alerta: 'Alerta',
  origenRam: 'Origen de la RAM', nota: 'Nota técnica',
  procesador: 'Procesador', velocidad_ghz: 'Velocidad (GHz)', nucleos: 'Núcleos', bus_mhz: 'Bus (MHz)',
  ram_gb: 'RAM (GB)', almacenamiento: 'Almacenamiento', tecnologia: 'Tecnología', sistema_operativo: 'Sistema operativo',
  office: 'Office', antivirus: 'Antivirus',
};

/** Mac pospuesto: sus escrituras apuntan a "Apple MacBook Pro" y el chip se registra por equipo, no por catálogo. */
export const OPCIONES_POR_DEFECTO = { procesadorPospuesto: ['Apple MacBook Pro'] };

/**
 * Nombre final de la hoja Equipos -> { referencia, porDefinir }.
 * "Apple MacBook Pro 16\"" y "POR DEFINIR (MacBook Pro sin tamaño)" se unifican en "Apple MacBook Pro".
 */
export function unificarReferencia(nombre) {
  const t = limpiarTexto(nombre);
  if (!t) return { referencia: null, porDefinir: 'sin referencia' };
  if (t === 'Apple MacBook Pro 16"') return { referencia: 'Apple MacBook Pro', porDefinir: null };
  const pd = /^POR DEFINIR\s*\((.+)\)$/i.exec(t);
  if (pd) return /^MacBook Pro sin tamaño$/i.test(pd[1]) ? { referencia: 'Apple MacBook Pro', porDefinir: null } : { referencia: null, porDefinir: pd[1] };
  return { referencia: t, porDefinir: null };
}

const primeraPalabra = (s) => String(s).split(/\s+/)[0];

/**
 * @param {{catalogo:Array<object>, equipos:Array<object>}} filas
 * @param {{procesadorPospuesto?:string[]}} [opciones]
 */
export function planificarImportacion({ catalogo, equipos }, opciones = {}) {
  const { procesadorPospuesto } = { ...OPCIONES_POR_DEFECTO, ...opciones };
  const advertencias = [];
  const cola = [];
  const aviso = (hoja, fila, campo, error) => advertencias.push({ hoja, fila, campo, error });

  // ---------- Referencias (Catálogo) ----------
  const referencias = new Map();
  for (const f of catalogo) {
    const nombre = limpiarTexto(f[COLUMNAS_CATALOGO.nombre]);
    if (!nombre) continue;
    const ref = { nombre, marca: limpiarTexto(f[COLUMNAS_CATALOGO.marca]), nota: limpiarTexto(f[COLUMNAS_CATALOGO.nota]), sinCatalogo: false };
    for (const c of CAMPOS_TECNICOS) {
      if (c === 'ram_gb') continue; // la RAM se define por equipo
      const col = COLUMNAS_CATALOGO[c];
      const { valor, error } = col ? normalizarCampo(c, f[col]) : { valor: null, error: null };
      if (error) aviso('Catalogo', f._fila, c, error);
      ref[c] = valor;
    }
    if (procesadorPospuesto.includes(nombre) && ref.procesador) {
      ref.nota = [ref.nota, `Procesador del catálogo original: ${ref.procesador} (pospuesto: el chip de los Mac se registra por equipo).`].filter(Boolean).join(' ');
      ref.procesador = null;
    }
    referencias.set(nombre, ref);
  }

  // ---------- Alias: Sub_Item -> referencia (deducidos de las filas "Por referencia") ----------
  const grupos = new Map(); // clave -> { textoOriginal, destinos: Map(destinoClave -> {referencia, porDefinir}) }
  for (const f of equipos) {
    if (f[COLUMNAS_EQUIPOS.regla] !== 'Por referencia') continue;
    const texto = limpiarTexto(f[COLUMNAS_EQUIPOS.subItem]);
    const k = claveAlias(texto);
    if (!k) continue;
    const dest = unificarReferencia(f[COLUMNAS_EQUIPOS.referenciaFinal]);
    if (!grupos.has(k)) grupos.set(k, { textoOriginal: texto, destinos: new Map() });
    grupos.get(k).destinos.set(`${dest.referencia}|${dest.porDefinir}`, dest);
  }
  const alias = [];
  for (const [clave, g] of grupos) {
    if (g.destinos.size > 1) {
      cola.push({ tipo: 'alias_en_conflicto', clave, valor_original: g.textoOriginal, motivo: `Apunta a ${g.destinos.size} referencias distintas: ${[...g.destinos.values()].map((d) => d.referencia ?? d.porDefinir).join(' / ')}` });
      continue;
    }
    const [dest] = g.destinos.values();
    alias.push({ clave, textoOriginal: g.textoOriginal, referencia: dest.referencia, porDefinir: dest.porDefinir });
  }

  // Referencias usadas que no tienen catálogo técnico: se crean vacías y se piden a revisión
  for (const nombre of new Set([...alias.map((a) => a.referencia), ...equipos.map((f) => unificarReferencia(f[COLUMNAS_EQUIPOS.referenciaFinal]).referencia)])) {
    if (!nombre || referencias.has(nombre)) continue;
    referencias.set(nombre, { nombre, marca: primeraPalabra(nombre), nota: 'Sin catálogo técnico (pendiente de captura de un equipo).', sinCatalogo: true, ...Object.fromEntries(CAMPOS_TECNICOS.filter((c) => c !== 'ram_gb').map((c) => [c, null])) });
    cola.push({ tipo: 'referencia_sin_catalogo', clave: nombre, valor_original: nombre, motivo: 'La referencia no tiene valores técnicos en el catálogo' });
  }

  // ---------- Equipos ----------
  const tabla = new Map(alias.map((a) => [a.clave, a]));
  const registros = equipos.map((f) => ({ subItem: f[COLUMNAS_EQUIPOS.subItem], serial: f[COLUMNAS_EQUIPOS.serial], subCategoria: f[COLUMNAS_EQUIPOS.subCategoria] }));
  const contexto = construirContextoSeriales(registros, tabla);

  const salida = [];
  const vistos = new Set();
  const discrepancias = [];
  for (const f of equipos) {
    const serial = limpiarTexto(f[COLUMNAS_EQUIPOS.serial]);
    const subItem = limpiarTexto(f[COLUMNAS_EQUIPOS.subItem]);
    if (!serial) {
      cola.push({ tipo: 'equipo_sin_serial', clave: `fila ${f._fila ?? '?'}`, valor_original: subItem, motivo: 'Equipo sin serial: no se puede identificar' });
      continue;
    }
    const clave = claveEquipo(serial, subItem);
    if (vistos.has(clave)) {
      cola.push({ tipo: 'equipo_duplicado', clave, valor_original: serial, motivo: 'Serial y Sub_Item repetidos en la hoja Equipos: se conserva la primera fila' });
      continue;
    }
    vistos.add(clave);

    // Referencia: la que resuelve la regla; si el archivo de control dice otra, prevalece el archivo (y se anota)
    const res = resolverReferencia({ subItem, serial, subCategoria: f[COLUMNAS_EQUIPOS.subCategoria] }, tabla, contexto);
    const esperado = unificarReferencia(f[COLUMNAS_EQUIPOS.referenciaFinal]);
    let referencia = res.referencia;
    let origenRef = res.regla;
    if ((esperado.referencia ?? null) !== (res.referencia ?? null)) {
      discrepancias.push({ serial, subItem, resuelta: res.referencia ?? res.motivo, archivo: esperado.referencia ?? esperado.porDefinir });
      referencia = esperado.referencia;
      origenRef = limpiarTexto(f[COLUMNAS_EQUIPOS.regla]) ?? ORIGEN_HOJA_EQUIPOS;
    }
    if (!referencia) {
      cola.push({ tipo: 'referencia_por_definir', clave, valor_original: subItem, motivo: esperado.porDefinir ?? res.motivo ?? 'sin referencia' });
    }
    if (res.conflicto) {
      cola.push({ tipo: 'serial_conflicto', clave, valor_original: serial, motivo: res.conflicto });
    }
    if (/serial repetido/i.test(f[COLUMNAS_EQUIPOS.alerta] ?? '')) {
      cola.push({ tipo: 'serial_repetido', clave, valor_original: serial, motivo: limpiarTexto(f[COLUMNAS_EQUIPOS.alerta]) });
    }

    // Valores técnicos propios: solo lo que difiere del catálogo de su referencia
    const refObj = referencia ? referencias.get(referencia) : null;
    const equipo = {
      serial, sub_item: subItem, serial_norm: serialNormalizado(serial), sub_item_norm: claveAlias(subItem),
      referencia, nota_tecnica: limpiarTexto(f[COLUMNAS_EQUIPOS.nota]),
      origenes: { referencia: { origen: origenRef ?? ORIGEN_HOJA_EQUIPOS } },
    };
    for (const c of CAMPOS_TECNICOS) {
      equipo[c] = null;
      const col = COLUMNAS_EQUIPOS[c];
      if (!col) continue;
      const { valor, error } = normalizarCampo(c, f[col]);
      if (error) { aviso('Equipos', f._fila, c, error); continue; }
      if (valor === null) continue;
      if (refObj && refObj[c] === valor) continue; // igual al catálogo: hereda
      equipo[c] = valor;
      equipo.origenes[c] = { origen: c === 'ram_gb' ? (limpiarTexto(f[COLUMNAS_EQUIPOS.origenRam]) ?? ORIGEN_HOJA_EQUIPOS) : ORIGEN_HOJA_EQUIPOS };
    }

    // Activo fijo (respaldo de identidad): "Pendiente Activo" no es un activo
    const activoCrudo = limpiarTexto(f[COLUMNAS_EQUIPOS.activo]);
    const pendiente = Boolean(activoCrudo && PATRON_ACTIVO_PENDIENTE.test(activoCrudo));
    equipo.activo_fijo = !activoCrudo || activoCrudo === '0' || pendiente ? null : activoCrudo;
    equipo.activo_pendiente = pendiente;
    salida.push(equipo);
  }

  const estadisticas = {
    referencias: referencias.size,
    referenciasSinCatalogo: [...referencias.values()].filter((r) => r.sinCatalogo).length,
    alias: alias.length,
    equipos: salida.length,
    equiposConRamPropia: salida.filter((e) => e.ram_gb !== null).length,
    equiposSinReferencia: salida.filter((e) => !e.referencia).length,
    equiposConActivoPendiente: salida.filter((e) => e.activo_pendiente).length,
    equiposSinActivo: salida.filter((e) => !e.activo_fijo && !e.activo_pendiente).length,
    cola: cola.length,
    advertencias: advertencias.length,
    discrepancias: discrepancias.length,
  };
  return { referencias: [...referencias.values()], alias, equipos: salida, cola, advertencias, discrepancias, estadisticas };
}
