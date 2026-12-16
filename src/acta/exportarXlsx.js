/**
 * Excel del acta: NO se regenera el libro. Se abre la plantilla oficial (.xlsx = zip),
 * se escriben solo los valores en las celdas del mapa dentro de sheet1.xml y se reempaqueta.
 * Así se conservan logo, celdas combinadas, bordes, colores y configuración de impresión.
 * Se elimina la hoja "Hoja de Vida" (decisión 2: solo se usa "Acta de Entrega").
 * Funciona igual en Node y en el navegador (recibe y devuelve bytes).
 */
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { valoresDeActa } from './mapaPlantilla.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const colANum = (col) => [...col].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const partirCelda = (ref) => { const m = /^([A-Z]+)(\d+)$/.exec(ref); return { col: m[1], fila: Number(m[2]) }; };

function xmlCelda(ref, estilo, tipo, valor) {
  const s = estilo ? ` s="${estilo}"` : '';
  if (tipo === 'fecha') return `<c r="${ref}"${s}><v>${valor}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(valor)}</t></is></c>`;
}

/**
 * Escribe un valor en una celda del XML de la hoja, conservando su estilo (atributo s).
 * Si la celda no existe, la inserta en su fila respetando el orden de columnas.
 */
export function escribirCelda(xml, ref, tipo, valor) {
  const { col, fila } = partirCelda(ref);
  const reCelda = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  const m = reCelda.exec(xml);
  if (m) {
    const estilo = /\ss="(\d+)"/.exec(m[1])?.[1];
    return xml.replace(reCelda, () => xmlCelda(ref, estilo, tipo, valor));
  }
  const reFila = new RegExp(`(<row r="${fila}"[^>]*>)([\\s\\S]*?)(</row>)`);
  const f = reFila.exec(xml);
  if (!f) throw new Error(`La fila ${fila} no existe en la plantilla (celda ${ref})`);
  const nueva = xmlCelda(ref, null, tipo, valor);
  const celdas = [...f[2].matchAll(/<c r="([A-Z]+)\d+"[\s\S]*?(?:\/>|<\/c>)/g)];
  const despues = celdas.find((c) => colANum(c[1]) > colANum(col));
  const cuerpo = despues ? f[2].replace(despues[0], nueva + despues[0]) : f[2] + nueva;
  return xml.replace(reFila, () => f[1] + cuerpo + f[3]);
}

/** Quita la hoja "Hoja de Vida" del paquete (workbook, relaciones, tipos de contenido y propiedades). */
function quitarHoja(archivos, nombre) {
  let wb = strFromU8(archivos['xl/workbook.xml']);
  const reSheet = new RegExp(`<sheet [^>]*name="${nombre}"[^>]*r:id="([^"]+)"[^>]*/>`);
  const s = reSheet.exec(wb);
  if (!s) return;
  wb = wb.replace(reSheet, '');
  archivos['xl/workbook.xml'] = strToU8(wb);

  let rels = strFromU8(archivos['xl/_rels/workbook.xml.rels']);
  const reRel = new RegExp(`<Relationship [^>]*Id="${s[1]}"[^>]*/>`);
  const destino = /Target="([^"]+)"/.exec(reRel.exec(rels)[0])[1].replace(/^\/?(xl\/)?/, '');
  archivos['xl/_rels/workbook.xml.rels'] = strToU8(rels.replace(reRel, ''));

  const ruta = `xl/${destino}`;
  const rutaRels = ruta.replace('worksheets/', 'worksheets/_rels/') + '.rels';
  let ct = strFromU8(archivos['[Content_Types].xml']);
  const quitarParte = (parte) => {
    delete archivos[parte];
    ct = ct.replace(new RegExp(`<Override [^>]*PartName="/${parte}"[^>]*/>`), '');
  };
  // Dibujos (logos) y configuración de impresora que solo usaba la hoja eliminada
  if (archivos[rutaRels]) {
    for (const t of strFromU8(archivos[rutaRels]).matchAll(/Target="\.\.\/(drawings|printerSettings)\/([^"]+)"/g)) {
      const parte = `xl/${t[1]}/${t[2]}`;
      delete archivos[`xl/${t[1]}/_rels/${t[2]}.rels`];
      quitarParte(parte);
    }
  }
  quitarParte(ruta);
  delete archivos[rutaRels];
  archivos['[Content_Types].xml'] = strToU8(ct);

  if (archivos['docProps/app.xml']) {
    let app = strFromU8(archivos['docProps/app.xml']);
    app = app.replace(new RegExp(`<vt:lpstr>${nombre}</vt:lpstr>`), '')
      .replace(/(<vt:lpstr>Worksheets<\/vt:lpstr><\/vt:variant><vt:variant><vt:i4>)\d+/, '$11')
      .replace(/(<TitlesOfParts><vt:vector size=")(\d+)/, (_, a, n) => a + (Number(n) - 1));
    archivos['docProps/app.xml'] = strToU8(app);
  }
}

/**
 * @param {Uint8Array} plantilla  Bytes del Acta de Entrega oficial (.xlsx)
 * @param {object} acta           ActaData (ver construirActa.js)
 * @returns {Uint8Array}          .xlsx listo para guardar
 */
export function exportarXlsx(plantilla, acta) {
  const archivos = unzipSync(plantilla);
  const ruta = 'xl/worksheets/sheet1.xml';
  if (!archivos[ruta]) throw new Error('La plantilla no tiene xl/worksheets/sheet1.xml');
  let xml = strFromU8(archivos[ruta]);
  for (const { celda, tipo, valor } of valoresDeActa(acta)) xml = escribirCelda(xml, celda, tipo, valor);
  archivos[ruta] = strToU8(xml);
  quitarHoja(archivos, 'Hoja de Vida');
  return zipSync(archivos, { level: 6 });
}
