import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  esc, formatearFechaHora, textoUltimaLectura, textoBotonActualizar, claveActa, filtrarActas, tarjetasResumen,
  resumenCambios, recortarLista, mensajeError, advertenciasEstructura, avisoNombreArchivo,
  nombreArchivoActa, nombresUnicos, nombreZipLote,
} from '../web/logica.js';
import { ErrorFuente } from '../src/fuente/errores.js';

const acta = (id, nombre, extra = {}) => ({
  persona: { oracleId: id, nombre, correo: `${id}@t.com` },
  activoEncabezado: `GCoE-${id}`,
  computador: { serie: `SER${id}`, activoFijo: `GCoE-${id}` },
  monitores: { serial1: null, serial2: null },
  advertencias: [],
  ...extra,
});

test('formato de fecha y hora local; fecha inválida -> raya', () => {
  assert.equal(formatearFechaHora(new Date(2026, 10, 27, 9, 5)), '27/11/2026 09:05');
  assert.equal(formatearFechaHora(new Date('x')), '—');
  assert.equal(formatearFechaHora(null), '—');
});

test('línea de última lectura y texto del botón', () => {
  const o = { leidoEn: new Date(2026, 10, 27, 14, 45), modificado: new Date(2026, 10, 27, 14, 30), nombre: 'inv.xlsx' };
  assert.equal(textoUltimaLectura(o), 'Última lectura: 27/11/2026 14:45 · archivo modificado: 27/11/2026 14:30 · inv.xlsx');
  assert.equal(textoUltimaLectura(null), '');
  assert.equal(textoBotonActualizar(null), 'Seleccionar inventario');
  assert.equal(textoBotonActualizar({ nombre: 'a' }), 'Actualizar desde el inventario');
});

test('esc neutraliza HTML', () => {
  assert.equal(esc('<b a="1">&\'</b>'), '&lt;b a=&quot;1&quot;&gt;&amp;&#39;&lt;/b&gt;');
  assert.equal(esc(null), '');
});

test('búsqueda: sin tildes ni mayúsculas, varios términos, por serial/correo/activo', () => {
  const lista = [acta('100', 'María Pérez'), acta('200', 'Juan Gómez', { advertencias: [{ codigo: 'X', detalle: 'd' }] })];
  assert.equal(filtrarActas(lista, { texto: 'maria' }).length, 1);
  assert.equal(filtrarActas(lista, { texto: 'GÓMEZ ser200' }).length, 1);
  assert.equal(filtrarActas(lista, { texto: 'maria ser200' }).length, 0);
  assert.equal(filtrarActas(lista, { texto: '200@t.com' }).length, 1);
  assert.equal(filtrarActas(lista, { texto: 'gcoe-100' }).length, 1);
  assert.equal(filtrarActas(lista, { texto: '' }).length, 2);
  assert.deepEqual(filtrarActas(lista, { soloAdvertencias: true }).map((a) => a.persona.oracleId), ['200']);
});

test('la búsqueda también encuentra seriales de monitor', () => {
  const a = acta('1', 'Ana', { monitores: { serial1: 'MONX9', serial2: null } });
  assert.equal(filtrarActas([a], { texto: 'monx9' }).length, 1);
});

test('claveActa distingue dos actas de la misma persona', () => {
  const a = acta('1', 'Ana');
  const b = acta('1', 'Ana', { activoEncabezado: 'GCoE-9', computador: { serie: 'OTRA' } });
  assert.notEqual(claveActa(a), claveActa(b));
});

test('tarjetas de resumen', () => {
  const t = tarjetasResumen({
    modelo: { personas: new Map([['1', {}], ['2', {}]]) },
    resumenActas: { actas: 5, personasConActa: 4, actasConAdvertencias: 3, personasExcluidas: 1, activosGenericosExcluidos: 7, activosHuerfanosExcluidos: 2 },
  });
  assert.deepEqual(t.map((x) => x.valor), [2, 5, 4, 3, 1, 7, 2]);
});

test('resumen de cambios: primera carga -> null; categorías con texto legible', () => {
  assert.equal(resumenCambios(null), null);
  const r = resumenCambios({
    personasNuevas: [{ oracleId: '3', nombre: 'Caro' }],
    personasRetiradas: [],
    equiposNuevos: [{ tipo: 'computador', serial: 'S1', subItem: 'HP', codigoEmpleado: '3' }],
    equiposRetirados: [{ tipo: 'monitor', serial: null, activoFijo: 'AF1', codigoEmpleado: null }],
    equiposReasignados: [{ tipo: 'computador', serial: 'S2', subItem: null, de: null, a: '3' }],
    sinCambios: false,
  });
  assert.equal(r.sinCambios, false);
  assert.deepEqual(r.categorias.map((c) => [c.clave, c.cantidad]), [
    ['personasNuevas', 1], ['personasRetiradas', 0], ['equiposNuevos', 1], ['equiposRetirados', 1], ['equiposReasignados', 1]]);
  assert.equal(r.categorias[0].items[0], 'Caro (3)');
  assert.equal(r.categorias[2].items[0], 'computador S1 – HP → 3');
  assert.equal(r.categorias[3].items[0], 'monitor AF1 (estaba con stock)');
  assert.equal(r.categorias[4].items[0], 'computador S2: stock → 3');
});

test('recortarLista limita y cuenta lo restante', () => {
  assert.deepEqual(recortarLista([1, 2, 3], 2), { visibles: [1, 2], restantes: 1 });
  assert.deepEqual(recortarLista([1], 5), { visibles: [1], restantes: 0 });
});

test('mensajes de error: estructura con detalle, cancelación informativa, conserva la carga previa', () => {
  const est = new ErrorFuente('ESTRUCTURA_INVALIDA', { detalle: { errores: [{ mensaje: 'Falta la hoja "KIT"' }] } });
  const m = mensajeError(est, { hayCargaPrevia: true });
  assert.equal(m.nivel, 'error');
  assert.match(m.mensaje, /estructura esperada/);
  assert.match(m.mensaje, /Se conserva la carga anterior/);
  assert.deepEqual(m.detalles, ['Falta la hoja "KIT"']);

  assert.equal(mensajeError(new ErrorFuente('SELECCION_CANCELADA'), { hayCargaPrevia: true }).nivel, 'info');
  assert.doesNotMatch(mensajeError(new ErrorFuente('SELECCION_CANCELADA'), { hayCargaPrevia: true }).mensaje, /conserva/);

  const nube = mensajeError(new ErrorFuente('ARCHIVO_EN_LA_NUBE'));
  assert.match(nube.mensaje, /Mantener siempre en este dispositivo/);
  assert.doesNotMatch(nube.mensaje, /conserva/);

  assert.match(mensajeError(new Error('boom')).mensaje, /Error inesperado: boom/);
});

test('advertencias de estructura y aviso de nombre de archivo', () => {
  assert.deepEqual(advertenciasEstructura({ advertencias: [{ mensaje: 'a' }, { mensaje: 'b' }] }), ['a', 'b']);
  assert.deepEqual(advertenciasEstructura(null), []);
  assert.equal(avisoNombreArchivo('GCOE_IT_STOCK_INVENTORY.xlsx'), null);
  assert.equal(avisoNombreArchivo('gcoe_it_stock_inventory (1).xlsx'), null);
  assert.match(avisoNombreArchivo('otro.xlsx'), /se esperaba "GCOE_IT_STOCK_INVENTORY.xlsx"/);
});

test('nombres de archivo: sin caracteres peligrosos y únicos dentro del zip', () => {
  assert.equal(nombreArchivoActa(acta('100', 'x', { activoEncabezado: 'GCoE 100/ñ' })), 'Acta_100_GCoE_100_n.xlsx');
  assert.equal(nombreArchivoActa(acta('100', 'x', { activoEncabezado: null })), 'Acta_100.xlsx');
  assert.deepEqual(nombresUnicos(['a.xlsx', 'b.xlsx', 'a.xlsx', 'a.xlsx']), ['a.xlsx', 'b.xlsx', 'a_2.xlsx', 'a_3.xlsx']);
  assert.equal(nombreZipLote(new Date(2026, 10, 7)), 'Actas_20261107.zip');
});

// ---------- Comprobaciones estáticas de la interfaz (no sustituyen la prueba en el navegador) ----------
const leer = (r) => readFileSync(new URL(`../${r}`, import.meta.url), 'utf8');

test('web/app.js: cada importación relativa existe y exporta lo que se importa', () => {
  const src = leer('web/app.js');
  const importaciones = [...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'(\.[^']+)'/gs)];
  assert.ok(importaciones.length >= 6);
  for (const [, nombres, ruta] of importaciones) {
    const archivo = new URL(`../web/${ruta}`, import.meta.url);
    assert.ok(existsSync(archivo), `no existe ${ruta}`);
    const codigo = readFileSync(archivo, 'utf8');
    for (const n of nombres.split(',').map((x) => x.trim()).filter(Boolean)) {
      const directo = new RegExp(`export\\s+(async\\s+)?(function|const|class)\\s+${n}\\b`).test(codigo);
      const reexport = new RegExp(`export\\s*\\{[^}]*\\b${n}\\b[^}]*\\}\\s*from`).test(codigo);
      assert.ok(directo || reexport, `${ruta} no exporta ${n}`);
    }
  }
});

test('web/app.js: todos los ids que usa existen en web/index.html', () => {
  const html = leer('web/index.html');
  const usados = new Set([...leer('web/app.js').matchAll(/\$\('([A-Za-z]+)'\)/g)].map((m) => m[1]));
  for (const id of usados) {
    if (id === 'dl') continue; // se crea al pintar el detalle
    assert.ok(html.includes(`id="${id}"`), `falta el id "${id}" en index.html`);
  }
});

test('web/index.html: trae el marcador del script y no carga recursos externos', () => {
  const html = leer('web/index.html');
  assert.equal((html.match(/\/\*__APP__\*\//g) ?? []).length, 1);
  assert.doesNotMatch(html, /(src|href)="https?:/i);
});
