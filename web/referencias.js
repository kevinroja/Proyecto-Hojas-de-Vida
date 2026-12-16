/**
 * Pestaña "Referencias": abre o crea referencias.db (sin datos de personas) y permite ver, agregar, editar y borrar
 * referencias del catálogo. Cada cambio se guarda en el archivo vinculado (File System Access) y avisa a la app.
 */
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import wasm from 'sql.js/dist/sql-wasm.wasm';
import { leerLibro } from '../src/lector/leerLibro.js';
import {
  adaptarSqlJs, crearEsquema, versionEsquema, VERSION_ESQUEMA, leerArchivoReferencias, planificarImportacion,
  guardarImportacion, crearResolutorTecnico, listarReferencias, crearReferencia, actualizarReferencia, borrarReferencia,
} from '../src/tecnico/index.js';
import { esc } from './logica.js';

const $ = (id) => document.getElementById(id);
const COLS = [['nombre', 'Referencia estándar', 1], ['marca', 'Marca'], ['procesador', 'Procesador'], ['velocidad_ghz', 'Velocidad (GHz)'], ['nucleos', 'Núcleos'], ['bus_mhz', 'Bus (MHz)'],
  ['almacenamiento', 'Almacenamiento'], ['tecnologia', 'Tecnología'], ['sistema_operativo', 'Sistema operativo'], ['office', 'Office'], ['antivirus', 'Antivirus'], ['otros', 'Otros'], ['nota', 'Observaciones', 0, 1]];

export function iniciarReferencias({ alCambiar, avisar }) {
  let SQL = null, db = null, handle = null, editando = null;
  const motor = async () => (SQL ??= await initSqlJs({ wasmBinary: wasm }));
  const estado = (t) => { $('nBase').textContent = t; };

  async function guardar() {
    if (!handle) return estado('✓ Base en memoria: usa "Guardar como…" para no perder los cambios');
    try { const w = await handle.createWritable(); await w.write(db.exportar()); await w.close(); estado(`✓ ${handle.name} · guardado`); }
    catch (e) { avisar('error', `No se pudo guardar la base: ${e?.message ?? e}`); }
  }
  function usar(nueva, h, texto) {
    db = nueva; handle = h; $('tabReferencias').hidden = false; $('panel').hidden = false; $('guardarBase').hidden = false; estado(texto); pintar(); alCambiar();
  }

  $('abrirBase').onclick = async () => {
    try {
      const [h] = await showOpenFilePicker({ types: [{ description: 'Base SQLite', accept: { 'application/octet-stream': ['.db'] } }] });
      const d = adaptarSqlJs(new (await motor()).Database(new Uint8Array(await (await h.getFile()).arrayBuffer())));
      if (versionEsquema(d) !== VERSION_ESQUEMA) throw new Error('El archivo no es una base de referencias de esta versión');
      usar(d, h, `✓ ${h.name} · los cambios se guardan solos`);
    } catch (e) { if (e?.name !== 'AbortError') avisar('error', `No se pudo abrir la base: ${e?.message ?? e}`); }
  };
  $('crearBase').addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return;
    try {
      const d = adaptarSqlJs(new (await motor()).Database()); crearEsquema(d);
      const plan = planificarImportacion(leerArchivoReferencias(new Uint8Array(await f.arrayBuffer()), leerLibro));
      guardarImportacion(d, plan);
      usar(d, null, `✓ Importado de ${f.name}: ${plan.estadisticas.referencias} referencias, ${plan.estadisticas.equipos} equipos · usa "Guardar como…"`);
    } catch (e) { avisar('error', `No se pudo importar: ${e?.message ?? e}`); }
  });
  $('guardarBase').onclick = async () => {
    try { handle = await showSaveFilePicker({ suggestedName: 'referencias.db', types: [{ description: 'Base SQLite', accept: { 'application/octet-stream': ['.db'] } }] }); await guardar(); }
    catch (e) { if (e?.name !== 'AbortError') avisar('error', `No se pudo guardar: ${e?.message ?? e}`); }
  };

  function pintar() {
    if (!db) return;
    const fs = listarReferencias(db);
    $('tablaRef').innerHTML = fs.map((r) => `<tr class="${r.activa ? '' : 'nota'}"><td class="a"><button class="sec" data-e="${r.id}">Editar</button> <button class="sec" data-x="${r.id}">Borrar</button></td>`
      + COLS.map(([c]) => `<td>${esc(r[c])}</td>`).join('') + `<td>${r.equipos}</td><td>${r.activa ? '' : 'Inactiva'}</td></tr>`).join('');
    $('conteoRef').textContent = `${fs.length} referencias`;
  }
  function formulario(id) {
    editando = id; const r = id ? listarReferencias(db).find((x) => x.id === id) : {};
    $('dtRef').textContent = id ? 'Editar referencia' : 'Agregar referencia';
    $('fmRef').innerHTML = COLS.map(([c, t, req, area]) => `<label>${t}${req ? ' *' : ''}</label>${area ? `<textarea name="${c}" rows="3">${esc(r[c])}</textarea>` : `<input name="${c}" value="${esc(r[c])}">`}`).join('') + '<div id="errRef" class="msg error" hidden></div>';
    $('dlgRef').showModal();
  }
  $('addRef').onclick = () => formulario(null);
  $('tablaRef').onclick = async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.e) return formulario(Number(b.dataset.e));
    const r = listarReferencias(db).find((x) => x.id === Number(b.dataset.x));
    if (!confirm(`¿Borrar "${r.nombre}"?` + (r.equipos || r.alias ? `\nLa usan ${r.equipos} equipos y ${r.alias} alias: se desactivará, no se borrará.` : ''))) return;
    const res = borrarReferencia(db, r.id); pintar(); await guardar(); alCambiar();
    if (res.accion === 'desactivada') avisar('info', `"${r.nombre}" quedó inactiva (la usan ${res.equipos} equipos).`);
  };
  $('cancelarRef').onclick = () => $('dlgRef').close();
  $('okRef').onclick = async () => {
    const d = Object.fromEntries([...$('fmRef').querySelectorAll('[name]')].map((e) => [e.name, e.value]));
    try { editando ? actualizarReferencia(db, editando, d) : crearReferencia(db, d); }
    catch (e) { if (!e.errores) throw e; const m = $('errRef'); m.hidden = false; m.innerHTML = Object.values(e.errores).map(esc).join('<br>'); return; }
    $('dlgRef').close(); pintar(); await guardar(); alCambiar();
  };
  return { resolutor: () => (db ? crearResolutorTecnico(db) : null) };
}
