/**
 * Comprobación "dorada": el plan de importación debe reproducir los valores de la hoja Equipos.
 * Los equipos Mac se comparan aparte (su referencia se unificó y el catálogo les aporta datos nuevos).
 */
import { planificarImportacion } from '../../src/tecnico/importador.js';
import { CAMPOS_TECNICOS, normalizarCampo } from '../../src/tecnico/normalizadores.js';
import { claveEquipo } from '../../src/tecnico/referencias.js';
import { valoresTecnicos } from '../../src/tecnico/valores.js';

const COLUMNA = {
  procesador: 'Procesador', velocidad_ghz: 'Velocidad (GHz)', nucleos: 'Núcleos', bus_mhz: 'Bus (MHz)', ram_gb: 'RAM (GB)',
  almacenamiento: 'Almacenamiento', tecnologia: 'Tecnología', sistema_operativo: 'Sistema operativo', office: 'Office', antivirus: 'Antivirus',
};

export function compararConHojaEquipos({ catalogo, equipos }) {
  const plan = planificarImportacion({ catalogo, equipos });
  const refs = new Map(plan.referencias.map((r) => [r.nombre, r]));
  const propios = new Map(plan.equipos.map((e) => [claveEquipo(e.serial, e.sub_item), e]));
  const distintos = [];
  const distintosMac = [];
  for (const f of equipos) {
    const e = propios.get(claveEquipo(f.Serial, f['Sub_Item original']));
    if (!e) continue;
    const ef = valoresTecnicos({ referencia: e.referencia ? refs.get(e.referencia) : null, equipo: e });
    const esMac = /macbook/i.test(`${f['Referencia estándar final']} ${f['Sub_Item original']}`);
    for (const c of CAMPOS_TECNICOS) {
      if (!COLUMNA[c]) continue;
      const hoja = normalizarCampo(c, f[COLUMNA[c]]).valor;
      const efectivo = ef.campos[c].valor;
      if (hoja === efectivo) continue;
      (esMac ? distintosMac : distintos).push({ serial: f.Serial, campo: c, hoja, efectivo });
    }
  }
  return { plan, distintos, distintosMac };
}
