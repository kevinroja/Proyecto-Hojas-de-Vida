/**
 * PDF del acta: dibuja la hoja "Acta de Entrega" del .xlsx YA diligenciado (el que produce exportarXlsx),
 * leyendo anchos, altos, combinadas, bordes, rellenos, fuentes y logo. No hay un formato duplicado en código:
 * si cambia la plantilla oficial, el PDF cambia con ella. Una página carta, ajustada a la hoja.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const attr = (s, n) => new RegExp(`(?:^|\\s)${n}="([^"]*)"`).exec(s)?.[1];
const des = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, '&');
const textoDe = (x) => des([...x.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
// Los espacios subrayados del texto legal (para llenar a mano) se dibujan como "_".
const subrayados = (si) => si.replace(/<r>[\s\S]*?<\/r>/g, (run) => (/<u(\s[^>]*)?\/>/.test(run)
  ? run.replace(/(<t[^>]*>)([\s\S]*?)(<\/t>)/, (_, a, t, c) => a + (t.trim() ? t : '_'.repeat(Math.round(t.length / 2))) + c) : run));
const lista = (x, tag) => [...(x.match(new RegExp(`<${tag}(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</${tag}>)`, 'g')) ?? [])];
const bloque = (x, tag) => new RegExp(`<${tag}[ >][\\s\\S]*?</${tag}>`).exec(x)?.[0] ?? '';
const numCol = (c) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const ref = (r) => { const m = /^([A-Z]+)(\d+)$/.exec(r); return [numCol(m[1]), Number(m[2])]; };

function colores(tema) {
  const hex = (n) => new RegExp(`<a:${n}>[\\s\\S]*?(?:val|lastClr)="([0-9A-F]{6})"`).exec(tema)?.[1];
  const t = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map(hex);
  return (tag) => {
    if (!tag) return null;
    let h = attr(tag, 'rgb')?.slice(-6);
    if (!h && attr(tag, 'theme') !== undefined) h = t[Number(attr(tag, 'theme'))];
    if (!h) h = { 8: '000000', 64: '000000', 9: 'FFFFFF', 10: 'FF0000', 22: 'C0C0C0' }[attr(tag, 'indexed')];
    if (!h) return null;
    const tinte = Number(attr(tag, 'tint') ?? 0);
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (tinte < 0 ? v * (1 + tinte) : v + (1 - v) * tinte));
    return rgb(r, g, b);
  };
}

function leerHoja(bytes) {
  const z = unzipSync(bytes);
  const leer = (p) => (z[p] ? strFromU8(z[p]) : '');
  const hoja = leer('xl/worksheets/sheet1.xml');
  const estilos = leer('xl/styles.xml');
  const color = colores(leer('xl/theme/theme1.xml'));
  const cadenas = lista(leer('xl/sharedStrings.xml'), 'si').map((si) => textoDe(subrayados(si)));

  const fuentes = lista(bloque(estilos, 'fonts'), 'font').map((f) => ({
    negrita: /<b\s*\/>|<b val="(1|true)"/.test(f), cursiva: /<i\s*\/>/.test(f),
    tam: Number(/<sz val="([\d.]+)"/.exec(f)?.[1] ?? 10), color: color(/<color [^>]*>/.exec(f)?.[0]),
  }));
  const rellenos = lista(bloque(estilos, 'fills'), 'fill').map((f) => (/patternType="solid"/.test(f) ? color(/<fgColor [^>]*>/.exec(f)?.[0]) : null));
  const bordes = lista(bloque(estilos, 'borders'), 'border').map((b) => Object.fromEntries(['left', 'right', 'top', 'bottom'].map((l) => {
    const m = new RegExp(`<${l} style="(\\w+)"`).exec(b);
    if (!m) return [l, null];
    const tag = new RegExp(`<${l} style="\\w+">\\s*(<color [^>]*>)`).exec(b)?.[1];
    return [l, { g: m[1] === 'thick' ? 3 : m[1].startsWith('medium') ? 2 : 1, color: color(tag) ?? rgb(0, 0, 0) }];
  })));
  const xfs = lista(bloque(estilos, 'cellXfs'), 'xf').map((x) => ({
    fuente: fuentes[Number(attr(x, 'fontId') ?? 0)], relleno: rellenos[Number(attr(x, 'fillId') ?? 0)],
    borde: bordes[Number(attr(x, 'borderId') ?? 0)],
    h: /horizontal="(\w+)"/.exec(x)?.[1], v: /vertical="(\w+)"/.exec(x)?.[1] ?? 'bottom', ajustar: /wrapText="(1|true)"/.test(x),
  }));

  const celdas = new Map();
  const altos = new Map();
  for (const fila of lista(hoja, 'row')) {
    const cab = /<row [^>]*>/.exec(fila)[0];
    const n = Number(attr(cab, 'r'));
    altos.set(n, attr(cab, 'hidden') === '1' ? 0 : Number(attr(cab, 'ht') ?? 13.2));
    for (const m of fila.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, r, atr, dentro = ''] = m;
      const tipo = attr(atr, 't');
      const v = /<v>([\s\S]*?)<\/v>/.exec(dentro)?.[1];
      let texto = tipo === 'inlineStr' ? textoDe(dentro) : v === undefined ? '' : tipo === 's' ? cadenas[Number(v)] : des(v);
      // Fechas: las únicas celdas numéricas con este rango son las de fecha (serie de Excel).
      if (!tipo && Number(v) > 40000 && Number(v) < 70000) {
        const d = new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000);
        texto = [d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCFullYear()].join('/');
      }
      celdas.set(r, { texto, estilo: xfs[Number(attr(atr, 's') ?? 0)] });
    }
  }

  const anchos = [];
  for (const c of lista(hoja, 'col')) {
    for (let i = Number(attr(c, 'min')); i <= Math.min(Number(attr(c, 'max')), 100); i++) {
      anchos[i] = attr(c, 'hidden') === '1' ? 0 : Number(attr(c, 'width')) * 5.05; // calibrado contra el PDF que exporta Excel
    }
  }
  const combinadas = [...hoja.matchAll(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map((m) => [...ref(m[1]), ...ref(m[2])]);

  // Área usada: área de impresión si existe; si no, hasta la última celda con contenido o combinada.
  const area = /_xlnm\.Print_Area"[^>]*localSheetId="0"[^>]*>[^<]*?!\$A\$1:\$([A-Z]+)\$(\d+)</.exec(leer('xl/workbook.xml'));
  let maxC = 1; let maxF = 1;
  if (area) { maxC = numCol(area[1]); maxF = Number(area[2]); } else {
    for (const [r, c] of celdas) if (c.texto) { const [col, f] = ref(r); maxC = Math.max(maxC, col); maxF = Math.max(maxF, f); }
    for (const [, , c, f] of combinadas) { maxC = Math.max(maxC, c); maxF = Math.max(maxF, f); }
  }

  const imagenes = [];
  const rels = leer('xl/drawings/_rels/drawing1.xml.rels');
  for (const a of lista(leer('xl/drawings/drawing1.xml'), 'xdr:twoCellAnchor')) {
    const id = /r:embed="([^"]+)"/.exec(a)?.[1];
    if (!id) continue;
    const destino = attr(lista(rels, 'Relationship').find((x) => attr(x, 'Id') === id), 'Target').split('/').pop();
    const punto = (t) => { const b = bloque(a, t); const n = (k) => Number(new RegExp(`<xdr:${k}>(\\d+)<`).exec(b)[1]); return { col: n('col'), dx: n('colOff') / 12700, fila: n('row'), dy: n('rowOff') / 12700 }; };
    imagenes.push({ datos: z[`xl/media/${destino}`], png: destino.endsWith('.png'), de: punto('xdr:from'), a: punto('xdr:to') });
  }
  const margen = (n) => Number(new RegExp(`<pageMargins[^>]* ${n}="([\\d.]+)"`).exec(hoja)?.[1] ?? 0.25) * 72;
  const escala = Number(/<pageSetup[^>]* scale="(\d+)"/.exec(hoja)?.[1] ?? 100) / 100;
  return { celdas, altos, anchos, combinadas, maxC, maxF, imagenes, escala, izquierda: margen('left'), superior: margen('top') };
}

export async function exportarPdf(xlsx) {
  const h = leerHoja(xlsx);
  const xs = [0]; const ys = [0];
  for (let c = 1; c <= h.maxC; c++) xs[c] = xs[c - 1] + (h.anchos[c] ?? 44);
  for (let f = 1; f <= h.maxF; f++) ys[f] = ys[f - 1] + (h.altos.get(f) ?? 13.2);

  const pdf = await PDFDocument.create();
  const [W, H] = [612, 792];
  const pagina = pdf.addPage([W, H]);
  // Misma escala y márgenes de "Configurar página"; solo se reduce si no cupiera.
  const [mx, my] = [h.izquierda, h.superior];
  const k = Math.min(h.escala, (W - 2 * mx) / xs[h.maxC], (H - my - 18) / ys[h.maxF]);
  const X = (x) => mx + x * k;
  const Y = (y) => H - my - y * k;
  const F = {};
  for (const [n, f] of Object.entries({ n: 'Helvetica', b: 'HelveticaBold', i: 'HelveticaOblique', bi: 'HelveticaBoldOblique' })) F[n] = await pdf.embedFont(StandardFonts[f]);
  const soportados = new Set(F.n.getCharacterSet());
  const limpiar = (t) => [...t.replace(/\r/g, '').replace(/\t/g, ' ')].map((ch) => (ch === '\n' || soportados.has(ch.codePointAt(0)) ? ch : '?')).join('');

  const rango = new Map(); const tapadas = new Set(); const internos = new Map();
  for (const [c1, f1, c2, f2] of h.combinadas) {
    for (let c = c1; c <= c2; c++) for (let f = f1; f <= f2; f++) {
      tapadas.add(`${c},${f}`);
      internos.set(`${c},${f}`, { left: c > c1, right: c < c2, top: f > f1, bottom: f < f2 });
    }
    tapadas.delete(`${c1},${f1}`);
    rango.set(`${c1},${f1}`, [c2, f2]);
  }
  const porPosicion = new Map([...h.celdas].map(([r, c]) => [ref(r).join(','), c]));
  const dentro = [...porPosicion].map(([p, c]) => [p.split(',').map(Number), c]).filter(([[c, f]]) => c <= h.maxC && f <= h.maxF);

  for (const [[c, f], { estilo }] of dentro) {
    if (estilo?.relleno) pagina.drawRectangle({ x: X(xs[c - 1]), y: Y(ys[f]), width: (xs[c] - xs[c - 1]) * k, height: (ys[f] - ys[f - 1]) * k, color: estilo.relleno });
  }
  const trazos = [];
  for (const [[c, f], { estilo }] of dentro) {
    const b = estilo?.borde; if (!b) continue;
    const [i, d, a, z] = [X(xs[c - 1]), X(xs[c]), Y(ys[f - 1]), Y(ys[f])];
    for (const [lado, p, q] of [['left', [i, a], [i, z]], ['right', [d, a], [d, z]], ['top', [i, a], [d, a]], ['bottom', [i, z], [d, z]]]) {
      if (b[lado] && !internos.get(`${c},${f}`)?.[lado]) trazos.push({ start: { x: p[0], y: p[1] }, end: { x: q[0], y: q[1] }, thickness: b[lado].g * k, color: b[lado].color });
    }
  }
  // Primero los claros, para que el borde negro de la celda vecina quede encima.
  const claridad = (t) => t.color.red + t.color.green + t.color.blue;
  for (const t of trazos.sort((u, v) => claridad(v) - claridad(u))) pagina.drawLine(t);

  for (const [[c, f], { texto, estilo }] of dentro) {
    if (!texto || tapadas.has(`${c},${f}`)) continue;
    const [c2, f2] = rango.get(`${c},${f}`) ?? [c, f];
    const fu = estilo?.fuente ?? { tam: 10 };
    const fuente = F[`${fu.negrita ? 'b' : ''}${fu.cursiva ? 'i' : ''}` || 'n'];
    let izq = xs[c - 1]; let der = xs[Math.min(c2, h.maxC)];
    const alto = ys[Math.min(f2, h.maxF)] - ys[f - 1];
    const al = estilo?.h === 'centerContinuous' ? 'center' : estilo?.h;
    // Como Excel: el texto sin ajuste se extiende sobre las celdas vacías de la derecha.
    if (!estilo?.ajustar && !rango.has(`${c},${f}`) && al !== 'center' && al !== 'right') {
      for (let n = c + 1; n <= h.maxC && !porPosicion.get(`${n},${f}`)?.texto && !tapadas.has(`${n},${f}`) && !rango.has(`${n},${f}`); n++) der = xs[n];
    }
    const ancho = der - izq - 3;
    let tam = fu.tam; let lineas;
    const partir = () => limpiar(texto).split('\n').flatMap((p) => {
      if (!estilo?.ajustar) return [p];
      const out = ['']; 
      for (const pal of p.split(' ')) {
        const junto = out.at(-1) ? `${out.at(-1)} ${pal}` : pal;
        if (!out.at(-1) || fuente.widthOfTextAtSize(junto, tam) <= ancho) out[out.length - 1] = junto; else out.push(pal);
      }
      return out;
    });
    // Reduce la letra hasta que quepa a lo ancho y a lo alto.
    for (lineas = partir(); tam > 4 && (lineas.some((l) => fuente.widthOfTextAtSize(l, tam) > ancho) || lineas.length * tam * 1.15 > alto + 1); lineas = partir()) tam -= 0.25;
    const total = lineas.length * tam * 1.15;
    const arriba = estilo?.v === 'top' ? ys[f - 1] : estilo?.v === 'center' ? ys[f - 1] + (alto - total) / 2 : ys[f - 1] + alto - total - 1;
    lineas.forEach((l, i) => {
      const w = fuente.widthOfTextAtSize(l, tam);
      const x = al === 'center' ? (izq + der - w) / 2 : al === 'right' ? der - w - 1.5 : izq + 1.5;
      pagina.drawText(l, { x: X(x), y: Y(arriba + i * tam * 1.15 + tam * 0.9), size: tam * k, font: fuente, color: fu.color ?? rgb(0, 0, 0) });
    });
  }

  for (const img of h.imagenes) {
    const im = img.png ? await pdf.embedPng(img.datos) : await pdf.embedJpg(img.datos);
    const [x1, x2] = [xs[img.de.col] + img.de.dx, xs[img.a.col] + img.a.dx];
    const [y1, y2] = [ys[img.de.fila] + img.de.dy, ys[img.a.fila] + img.a.dy];
    pagina.drawImage(im, { x: X(x1), y: Y(y2), width: (x2 - x1) * k, height: (y2 - y1) * k });
  }
  return pdf.save();
}
