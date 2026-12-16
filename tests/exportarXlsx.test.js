import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { unzipSync, strFromU8 } from 'fflate';
import { escribirCelda, exportarXlsx } from '../src/acta/exportarXlsx.js';
import { libroActa } from './util/libroActa.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { construirActas } from '../src/acta/construirActa.js';
import { valoresDeActa } from '../src/acta/mapaPlantilla.js';

const XML = '<sheetData><row r="7"><c r="A7" s="3" t="s"><v>5</v></c><c r="E7" s="21"/><c r="Z7" s="60"/></row></sheetData>';

test('escribirCelda: conserva el estilo, escapa XML y reemplaza texto compartido', () => {
  const x = escribirCelda(XML, 'E7', 'texto', 'A & B <1>');
  assert.match(x, /<c r="E7" s="21" t="inlineStr"><is><t xml:space="preserve">A &amp; B &lt;1&gt;<\/t><\/is><\/c>/);
  assert.match(escribirCelda(XML, 'A7', 'texto', 'x'), /<c r="A7" s="3" t="inlineStr">/);
});

test('escribirCelda: fecha como número y celda inexistente insertada en orden de columna', () => {
  assert.match(escribirCelda(XML, 'Z7', 'fecha', 46000), /<c r="Z7" s="60"><v>46000<\/v><\/c>/);
  const x = escribirCelda(XML, 'H7', 'texto', 'h');
  assert.ok(x.indexOf('r="E7"') < x.indexOf('r="H7"') && x.indexOf('r="H7"') < x.indexOf('r="Z7"'));
  assert.throws(() => escribirCelda(XML, 'A99', 'texto', 'x'), /fila 99/);
});

const ruta = process.env.HV_PLANTILLA;
const hayPlantilla = Boolean(ruta && existsSync(ruta));

test('plantilla real: el Excel conserva logo, divisiones y trae los valores', { skip: !hayPlantilla && 'defina HV_PLANTILLA' }, () => {
  const pl = new Uint8Array(readFileSync(ruta));
  const antes = unzipSync(pl);
  const modelo = construirModelo(libroActa());
  const acta = construirActas(modelo, '600', { fecha: new Date(2026, 10, 12) })[0];
  const out = exportarXlsx(pl, acta);
  const z = unzipSync(out);

  // Se conserva todo lo visual: logo, dibujo, hoja, combinadas, estilos
  assert.ok(z['xl/media/image1.png']);
  assert.deepEqual(z['xl/media/image1.png'], antes['xl/media/image1.png']);
  assert.deepEqual(z['xl/styles.xml'], antes['xl/styles.xml']);
  const merges = (b) => (strFromU8(b['xl/worksheets/sheet1.xml']).match(/<mergeCell /g) ?? []).length;
  assert.equal(merges(z), merges(antes));
  // Solo queda la hoja "Acta de Entrega", sin partes huérfanas
  const wb = strFromU8(z['xl/workbook.xml']);
  assert.equal((wb.match(/<sheet /g) ?? []).length, 1);
  assert.ok(!z['xl/worksheets/sheet2.xml']);
  const ct = strFromU8(z['[Content_Types].xml']);
  for (const m of ct.matchAll(/PartName="\/([^"]+)"/g)) assert.ok(z[m[1]], `Content_Types apunta a ${m[1]}, que no existe`);

  // Relectura con SheetJS: cada celda del mapa contiene lo esperado
  const ws = XLSX.read(out, { type: 'array' }).Sheets['Acta de Entrega'];
  assert.deepEqual(Object.keys(XLSX.read(out, { type: 'array' }).Sheets), ['Acta de Entrega']);
  for (const { celda, tipo, valor } of valoresDeActa(acta)) {
    assert.equal(ws[celda]?.v, valor, `celda ${celda}`);
    if (tipo === 'fecha') assert.equal(typeof ws[celda].v, 'number');
  }
  // Texto fijo de la plantilla intacto
  assert.equal(ws.A9.v, '1. DATOS DE HARDWARE');
  assert.equal(ws.A3.v, 'Versión: 3');
});
