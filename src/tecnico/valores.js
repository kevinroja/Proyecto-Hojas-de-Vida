/**
 * Valor técnico efectivo de un equipo: dato propio del equipo > catálogo de su referencia > vacío.
 * Cada valor conserva su origen. Funciones puras (los objetos vienen de la base de datos).
 */
import { CAMPOS_TECNICOS, formatearVelocidad, formatearBus, formatearRam } from './normalizadores.js';

export const ORIGEN_RAM_TIPICA = 'Típico del modelo (sin verificar)';
export const ORIGEN_EDICION_MANUAL = 'Edición manual';

const hay = (v) => v !== null && v !== undefined && v !== '';

/**
 * @param {{referencia?:object|null, equipo?:object|null}} p
 *   referencia: { campos..., origenes?:{campo:{origen,nota}}, nota? }
 *   equipo:     { campos..., origenes?:{campo:{origen,nota}}, nota_tecnica? }
 * @returns {{campos:Object<string,{valor:any,fuente:'equipo'|'referencia'|null,origen:string|null}>, nota:string|null, verificar:boolean}}
 */
export function valoresTecnicos({ referencia = null, equipo = null } = {}) {
  const campos = {};
  for (const c of CAMPOS_TECNICOS) {
    if (hay(equipo?.[c])) {
      campos[c] = { valor: equipo[c], fuente: 'equipo', origen: equipo.origenes?.[c]?.origen ?? null };
    } else if (hay(referencia?.[c])) {
      campos[c] = { valor: referencia[c], fuente: 'referencia', origen: referencia.origenes?.[c]?.origen ?? 'Catálogo' };
    } else {
      campos[c] = { valor: null, fuente: null, origen: null };
    }
  }
  const nota = equipo?.nota_tecnica ?? referencia?.nota ?? null;
  return { campos, nota, verificar: /verificar/i.test(nota ?? '') };
}

/**
 * Valores listos para imprimir en el acta (texto con su unidad; null = celda vacía).
 * @param {{imprimirRamSinVerificar?:boolean}} config  Por defecto la RAM "típica sin verificar" NO se imprime.
 */
export function valoresParaActa(valores, { imprimirRamSinVerificar = false } = {}) {
  const v = (c) => valores.campos[c].valor;
  const ramSinVerificar = valores.campos.ram_gb.origen === ORIGEN_RAM_TIPICA;
  return {
    procesador: v('procesador'),
    velocidad: formatearVelocidad(v('velocidad_ghz')),
    nucleos: hay(v('nucleos')) ? String(v('nucleos')) : null,
    bus: formatearBus(v('bus_mhz')),
    ram: ramSinVerificar && !imprimirRamSinVerificar ? null : formatearRam(v('ram_gb')),
    almacenamiento: v('almacenamiento'),
    tecnologia: v('tecnologia'),
    sistemaOperativo: v('sistema_operativo'),
    office: v('office'),
    antivirus: v('antivirus'),
    otros: v('otros'),
  };
}
