/**
 * Datos técnicos de un computador para el acta: equipo en la base > nombre/columna RAM del inventario > catálogo de su referencia.
 * La base se lee UNA vez por llamada a crearResolutorTecnico (si se edita el catálogo, se crea otro resolutor).
 */
import { cargarCatalogo, obtenerEquipo, leerConfig } from './repositorio.js';
import { resolverReferencia } from './referencias.js';
import { valoresTecnicos, valoresParaActa } from './valores.js';
import { datosDelNombre, datosDeColumnaRam } from './normalizadores.js';

/** @returns {(pc:object)=>object} pc = activo de tipo computador del modelo */
export function crearResolutorTecnico(db) {
  const { referencias, alias } = cargarCatalogo(db);
  const config = leerConfig(db);
  return (pc) => {
    let equipo = pc.serial ? obtenerEquipo(db, pc.serial, pc.subItem) : null;
    const enBase = Boolean(equipo);
    const nombre = equipo?.referencia ?? resolverReferencia({ subItem: pc.subItem, serial: pc.serial, subCategoria: pc.subCategoria }, alias).referencia;
    const referencia = nombre ? referencias.get(nombre) ?? null : null;
    if (!equipo) equipo = { ...datosDelNombre(pc.subItem), ...datosDeColumnaRam(pc.ram) };
    const v = valoresTecnicos({ referencia, equipo });
    return { ...valoresParaActa(v, config), referencia: referencia?.nombre ?? null, enBase, verificar: v.verificar, nota: v.nota };
  };
}
