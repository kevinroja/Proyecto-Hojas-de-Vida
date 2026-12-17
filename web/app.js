/**
 * Interfaz: conecta la página con la lógica. Todo en memoria; no se guarda ningún dato de empleados.
 * Se empaqueta con scripts/build.js (esbuild, iife) en dist/index.html.
 */
import { unzipSync, zipSync } from 'fflate';
import { leerLibro } from '../src/lector/leerLibro.js';
import { construirModelo } from '../src/dominio/modelo.js';
import { construirTodas } from '../src/acta/construirActa.js';
import { exportarXlsx } from '../src/acta/exportarXlsx.js';
import { exportarPdf } from '../src/acta/exportarPdf.js';
import { crearFuenteDeNavegador, crearGestorInventario, leerArchivo } from '../src/fuente/index.js';
import { iniciarReferencias } from './referencias.js';
import {
  esc, formatearFechaHora, textoUltimaLectura, textoBotonActualizar, claveActa, filtrarActas,
  tarjetasResumen, resumenCambios, recortarLista, mensajeError, advertenciasEstructura,
  avisoNombreArchivo, nombreArchivoActa, nombresUnicos, nombreZipLote,
} from './logica.js';

const MAX_LOTE = 500;
const $ = (id) => document.getElementById(id);
const pausa = () => new Promise((r) => setTimeout(r));

const fuenteBase = crearFuenteDeNavegador();
// Archivo elegido con el input visible (siempre funciona, aunque el selector del botón no abra en este navegador).
let archivoDirecto = null;
const fuente = {
  get id() { return archivoDirecto ? 'archivo-local' : fuenteBase.id; },
  recordado: () => fuenteBase.recordado(),
  obtenerLibro: (o) => (archivoDirecto ? leerArchivo(async () => archivoDirecto) : fuenteBase.obtenerLibro(o)),
};
const gestor = crearGestorInventario({ fuente, leer: leerLibro, construir: construirModelo });

const refs = iniciarReferencias({ alCambiar: () => recalcular(), avisar: (n, t) => avisar(n, t) });

const estado = {
  carga: null,        // última carga válida (en memoria)
  actas: [],
  filtradas: [],
  excluidas: [],
  resumenActas: null,
  seleccion: null,    // clave del acta seleccionada
  plantilla: null,    // bytes de la plantilla oficial
};

// ---------- Avisos ----------
let avisos = [];
function avisar(nivel, texto, detalles = []) {
  avisos.push({ nivel, texto, detalles });
  pintarAvisos();
}
function limpiarAvisos() { avisos = []; pintarAvisos(); }
function pintarAvisos() {
  $('mensajes').innerHTML = avisos.map((a) => {
    const lista = a.detalles.length ? `<ul>${a.detalles.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : '';
    return `<div class="msg ${a.nivel}" role="${a.nivel === 'error' ? 'alert' : 'status'}">${esc(a.texto)}${lista}</div>`;
  }).join('');
}

// ---------- Descargas ----------
function descargar(bytes, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
// La fecha del acta es la del día de generación, no la de la carga.
const generarXlsx = (acta) => exportarXlsx(estado.plantilla, { ...acta, fechaEntrega: new Date() });
const generarPdf = (acta) => exportarPdf(generarXlsx(acta));
const nombrePdf = (nombre) => nombre.replace(/\.xlsx$/i, '.pdf');

// ---------- Carga del inventario ----------
function bloquear(b) {
  $('actualizar').disabled = b;
  $('otroArchivo').disabled = b;
}

async function pintarBotones() {
  const rec = await fuente.recordado();
  $('actualizar').textContent = textoBotonActualizar(Boolean(rec));
  $('otroArchivo').hidden = !(rec && fuente.id === 'carpeta-sincronizada');
  $('fuenteEtiqueta').textContent = fuente.id === 'carpeta-sincronizada'
    ? 'GCOE_IT_STOCK_INVENTORY.xlsx · carpeta sincronizada de SharePoint/OneDrive'
    : 'GCOE_IT_STOCK_INVENTORY.xlsx · selección manual (este navegador no permite recordar el archivo)';
  if (!estado.carga) $('nInventario').textContent = rec ? `Archivo recordado: ${rec.nombre}` : '';
}

async function actualizar({ elegir = false } = {}) {
  bloquear(true);
  limpiarAvisos();
  if (estado.carga) $('ultimaLectura').textContent = 'Leyendo el inventario…';
  try {
    aplicarCarga(await gestor.actualizar({ elegir }));
  } catch (e) {
    const m = mensajeError(e, { hayCargaPrevia: Boolean(gestor.actual) });
    avisar(m.nivel, m.mensaje, m.detalles);
    if (estado.carga) $('ultimaLectura').textContent = textoUltimaLectura(estado.carga.origen);
  } finally {
    bloquear(false);
    await pintarBotones();
  }
}

function aplicarCarga(carga) {
  estado.carga = carga;
  const todas = construirTodas(carga.modelo, { fecha: new Date(), tecnico: refs.resolutor() });
  estado.actas = todas.actas;
  estado.excluidas = todas.excluidas;
  estado.resumenActas = todas.resumen;

  const aviso = avisoNombreArchivo(carga.origen.nombre);
  if (aviso) avisar('warn', aviso);
  const obs = advertenciasEstructura(carga.validacion);
  if (obs.length) avisar('info', `Estructura aceptada con ${obs.length} observación(es).`, obs);

  if (!estado.actas.some((a) => claveActa(a) === estado.seleccion)) estado.seleccion = null;
  $('nInventario').textContent = `✓ ${carga.modelo.personas.size} personas · ${carga.modelo.activos.length} activos leídos`;
  $('ultimaLectura').textContent = textoUltimaLectura(carga.origen);
  $('panel').hidden = false;
  pintarCambios();
  pintarResumen();
  pintarLista();
  pintarDetalle();
  pintarExcluidas();
}

/** Reconstruye las actas con el catálogo vigente (tras editar referencias). */
function recalcular() {
  if (!estado.carga) return;
  const todas = construirTodas(estado.carga.modelo, { fecha: new Date(), tecnico: refs.resolutor() });
  Object.assign(estado, { actas: todas.actas, excluidas: todas.excluidas, resumenActas: todas.resumen });
  pintarResumen(); pintarLista(); pintarDetalle(); pintarExcluidas();
}

// ---------- Vistas ----------
function pintarCambios() {
  const sec = $('cambios');
  sec.hidden = false;
  const r = resumenCambios(estado.carga.cambios);
  if (!r) {
    sec.innerHTML = '<h2>Cambios respecto a la lectura anterior</h2><span class="nota">Primera lectura de la sesión: sin comparación.</span>';
    return;
  }
  const cuerpo = r.categorias.map((c) => {
    if (c.cantidad === 0) return `<div class="cero">${esc(c.etiqueta)}: 0</div>`;
    const { visibles, restantes } = recortarLista(c.items);
    const mas = restantes ? `<li class="nota">… y ${restantes} más</li>` : '';
    return `<details><summary>${esc(c.etiqueta)}: <b>${c.cantidad}</b></summary><ul>${visibles.map((i) => `<li>${esc(i)}</li>`).join('')}${mas}</ul></details>`;
  }).join('');
  sec.innerHTML = `<h2>Cambios respecto a la lectura anterior${r.sinCambios ? ' — sin cambios' : ''}</h2>${cuerpo}`;
}

function pintarResumen() {
  $('resumen').innerHTML = tarjetasResumen({ resumenActas: estado.resumenActas, modelo: estado.carga.modelo })
    .map((k) => `<div class="kpi"><b>${k.valor}</b><span>${esc(k.etiqueta)}</span></div>`).join('');
}

function actualizarLote() {
  const b = $('lote');
  b.disabled = !(estado.plantilla && estado.filtradas.length);
  b.title = estado.filtradas.length > MAX_LOTE ? `El filtro tiene ${estado.filtradas.length} actas: se descargan las primeras ${MAX_LOTE}` : '';
  b.textContent = `Descargar lote (zip, máx. ${MAX_LOTE})`;
  $('lotePdf').disabled = b.disabled;
  $('lotePdf').textContent = 'Lote en PDF';
}

function pintarLista() {
  estado.filtradas = filtrarActas(estado.actas, { texto: $('buscar').value, soloAdvertencias: $('soloAdv').checked });
  $('conteo').textContent = `${estado.filtradas.length} de ${estado.actas.length} actas`;
  $('tabla').innerHTML = estado.filtradas.map((a, i) => `
    <tr data-i="${i}" class="${claveActa(a) === estado.seleccion ? 'sel' : ''}">
      <td>${esc(a.persona.nombre)}</td><td>${esc(a.persona.oracleId)}</td><td>${esc(a.activoEncabezado)}</td>
      <td>${esc(a.computador.marca ?? '—')}</td><td>${a.monitores.cantidad}</td>
      <td>${a.advertencias.length ? `<span class="badge">${a.advertencias.length}</span>` : '<span class="ok">✓</span>'}</td>
    </tr>`).join('');
  actualizarLote();
}

function pintarDetalle() {
  const caja = $('detalle');
  const a = estado.actas.find((x) => claveActa(x) === estado.seleccion);
  if (!a) { caja.innerHTML = '<div class="vacio">Selecciona un acta para ver sus datos y descargarla.</div>'; return; }
  const filas = [
    ['Oracle ID', a.persona.oracleId], ['Nombre', a.persona.nombre], ['Correo', a.persona.correo], ['Área', a.persona.area],
    ['Activo (encabezado)', a.activoEncabezado], ['Marca', a.computador.marca], ['Modelo', a.computador.modelo],
    ['Serie', a.computador.serie], ['Memoria RAM', a.computador.ram],
    ['Procesador', a.tecnico?.procesador], ['Velocidad', a.tecnico?.velocidad], ['Núcleos', a.tecnico?.nucleos], ['Bus', a.tecnico?.bus],
    ['Almacenamiento', [a.tecnico?.almacenamiento, a.tecnico?.tecnologia].filter(Boolean).join(' ') || null],
    ['Sistema operativo', a.tecnico?.sistemaOperativo], ['Office', a.tecnico?.office], ['Antivirus', a.tecnico?.antivirus],
    ['Monitores (cantidad)', a.monitores.cantidad || null], ['Monitor (marca/modelo)', a.monitores.descripcion],
    ['Monitor 1 (serial)', a.monitores.serial1], ['Monitor 2 (serial)', a.monitores.serial2],
    ['Combo teclado/mouse', a.comboteclado], ['Docking', a.docking], ['Headset', a.headset],
    ['Observaciones', a.observaciones],
  ];
  const adv = a.advertencias.length ? `<ul class="adv">${a.advertencias.map((x) => `<li>${esc(x.detalle)}</li>`).join('')}</ul>` : '';
  caja.innerHTML = `
    <h3>${esc(a.persona.nombre)}${a.esPrincipal ? '' : ' <small class="nota">(computador adicional)</small>'}</h3>
    <div class="botones"><button id="dl" type="button" ${estado.plantilla ? '' : 'disabled'}>Descargar Excel</button><button id="dlPdf" type="button" ${estado.plantilla ? '' : 'disabled'}>Descargar PDF</button>${estado.plantilla ? '' : '<small class="nota">Cargar la plantilla para habilitar</small>'}</div>
    ${adv}
    <table class="campos">${filas.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v === null || v === undefined || v === '' ? '<span class="nota">—</span>' : esc(v)}</td></tr>`).join('')}</table>`;
}

function pintarExcluidas() {
  const r = estado.resumenActas;
  const filas = estado.excluidas.map((e) => `<tr><td>${esc(e.nombre)}</td><td>${esc(e.oracleId)}</td><td>${esc(e.detalle)}</td></tr>`).join('');
  $('excluidas').innerHTML = `
    <p class="nota">Personas con activos pero sin computador: ${estado.excluidas.length}. Activos genéricos excluidos: ${r.activosGenericosExcluidos}. Activos huérfanos excluidos: ${r.activosHuerfanosExcluidos}.</p>
    ${estado.excluidas.length ? `<table><thead><tr><th>Nombre</th><th>Oracle ID</th><th>Motivo</th></tr></thead><tbody>${filas}</tbody></table>` : '<p class="nota">Ninguna.</p>'}`;
}

// ---------- Eventos ----------
$('actualizar').addEventListener('click', () => actualizar());
$('otroArchivo').addEventListener('click', () => actualizar({ elegir: true }));
$('fInventario').addEventListener('change', async (ev) => {
  const archivo = ev.target.files?.[0];
  ev.target.value = '';
  if (!archivo) return;
  archivoDirecto = archivo;
  try { await actualizar(); } finally { archivoDirecto = null; await pintarBotones(); }
});
$('buscar').addEventListener('input', pintarLista);
$('soloAdv').addEventListener('change', pintarLista);

$('tabla').addEventListener('click', (ev) => {
  const tr = ev.target.closest('tr[data-i]');
  if (!tr) return;
  estado.seleccion = claveActa(estado.filtradas[Number(tr.dataset.i)]);
  pintarLista();
  pintarDetalle();
});

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('act', x === t));
  $('vistaActas').hidden = t.dataset.t !== 'actas';
  $('vistaExcluidas').hidden = t.dataset.t !== 'excluidas';
  $('vistaReferencias').hidden = t.dataset.t !== 'referencias';
}));

$('detalle').addEventListener('click', async (ev) => {
  const pdf = ev.target.id === 'dlPdf';
  if (ev.target.id !== 'dl' && !pdf) return;
  const a = estado.actas.find((x) => claveActa(x) === estado.seleccion);
  if (!a || !estado.plantilla) return;
  try {
    if (pdf) descargar(await generarPdf(a), nombrePdf(nombreArchivoActa(a)), 'application/pdf');
    else descargar(generarXlsx(a), nombreArchivoActa(a), XLSX_MIME);
  } catch (e) {
    avisar('error', `No se pudo generar el ${pdf ? 'PDF' : 'Excel'}: ${e?.message ?? e}`);
  }
});

async function descargarLote(boton, pdf) {
  const lista = estado.filtradas.slice(0, MAX_LOTE);
  if (!estado.plantilla || lista.length === 0) return;
  $('lote').disabled = true;
  $('lotePdf').disabled = true;
  try {
    const nombres = nombresUnicos(lista.map(nombreArchivoActa));
    const entradas = {};
    for (let i = 0; i < lista.length; i++) {
      if (pdf) entradas[nombrePdf(nombres[i])] = await generarPdf(lista[i]);
      else entradas[nombres[i]] = generarXlsx(lista[i]);
      if (i % 10 === 9) { boton.textContent = `Generando ${i + 1}/${lista.length}…`; await pausa(); }
    }
    const zip = nombreZipLote(new Date());
    descargar(zipSync(entradas, { level: 0 }), pdf ? zip.replace(/\.zip$/i, '_PDF.zip') : zip, 'application/zip');
  } catch (e) {
    avisar('error', `No se pudo generar el lote: ${e?.message ?? e}`);
  } finally {
    actualizarLote();
  }
}
$('lote').addEventListener('click', () => descargarLote($('lote'), false));
$('lotePdf').addEventListener('click', () => descargarLote($('lotePdf'), true));

$('fPlantilla').addEventListener('change', async (ev) => {
  const archivo = ev.target.files?.[0];
  if (!archivo) return;
  try {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const partes = unzipSync(bytes, { filter: (f) => f.name === 'xl/worksheets/sheet1.xml' });
    if (!partes['xl/worksheets/sheet1.xml']) throw new Error('no contiene la hoja del acta (xl/worksheets/sheet1.xml)');
    estado.plantilla = bytes;
    $('nPlantilla').textContent = `✓ ${archivo.name} · cargada ${formatearFechaHora(new Date())}`;
  } catch (e) {
    estado.plantilla = null;
    $('nPlantilla').textContent = '';
    avisar('error', `La plantilla no es válida: ${e?.message ?? e}`);
  }
  pintarDetalle();
  actualizarLote();
});

pintarBotones();
