// Uso: node scripts/verificar-dist.js dist/index.html
const fs = require('fs');
const ruta = process.argv[2] || 'dist/index.html';
const html = fs.readFileSync(ruta, 'utf8');
const errores = [], avisos = [];

if (html.includes('/*__APP__*/')) errores.push('El marcador /*__APP__*/ sigue en el archivo: el JS no se inyectó.');

const abre = [...html.matchAll(/<script\b[^>]*>/gi)];
const cierra = [...html.matchAll(/<\/script>/gi)];
if (abre.length !== cierra.length) errores.push(`<script> abiertos=${abre.length} y </script> cerrados=${cierra.length}: hay un cierre dentro del bundle.`);

// Extrae el script inline y comprueba que es JavaScript válido
const ini = html.indexOf('<script>');
const fin = html.lastIndexOf('</script>');
if (ini < 0 || fin < ini) errores.push('No se encontró el bloque <script> inline.');
else {
  const js = html.slice(ini + 8, fin);
  try { new Function(js); } catch (e) { errores.push('El JS inyectado no se puede analizar: ' + e.message); }
  if (js.length < 50000) avisos.push('El bundle es muy pequeño (' + js.length + ' bytes).');
}

// Todos los ids que usa el HTML deben existir una sola vez
const ids = [...html.slice(0, ini).matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
if (dup.length) errores.push('ids duplicados: ' + [...new Set(dup)].join(', '));

// Todo getElementById("x") del JS debe existir en el HTML
if (ini >= 0 && fin > ini) {
  const js = html.slice(ini + 8, fin);
  const usados = new Set([...js.matchAll(/getElementById\(\s*["'`]([A-Za-z0-9_-]+)["'`]\s*\)/g)].map(m => m[1]));
  const faltan = [...usados].filter(id => !ids.includes(id));
  if (faltan.length) errores.push('El JS busca ids que no existen en el HTML: ' + faltan.join(', '));
  // Funciones tipo Se("id") minificadas: se revisan los ids conocidos de la tarjeta de base
  for (const id of ['abrirBase','crearBase','guardarBase','nBase','tabReferencias','vistaReferencias','tablaRef','dlgRef'])
    if (js.includes('"' + id + '"') && !ids.includes(id)) errores.push('Falta el id en el HTML: ' + id);
}

// wasm embebido: no debe haber fetch de .wasm
if (/fetch\(\s*["'`][^"'`]*\.wasm/.test(html)) errores.push('El bundle intenta cargar un .wasm por fetch (fallará en file://).');

console.log(`${ruta}: ${(html.length/1024).toFixed(0)} KB`);
avisos.forEach(a => console.log('AVISO:', a));
if (errores.length) { errores.forEach(e => console.log('ERROR:', e)); process.exit(1); }
console.log('OK: estructura válida.');
