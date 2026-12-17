/**
 * Empaqueta la interfaz en UN solo archivo: dist/index.html (CSS y JS incrustados).
 * Formato iife, sin módulos sueltos ni scripts externos: funciona abierto desde disco (file://).
 *
 * Uso:  npm install && npm run build
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const salida = resolve(raiz, 'dist/index.html');

let esbuild;
try {
  esbuild = await import('esbuild');
} catch {
  console.error('Falta esbuild (dependencia de desarrollo). Ejecutar: npm install');
  process.exit(1);
}

// Si la compilación falla no debe quedar un dist viejo que parezca el nuevo.
rmSync(salida, { force: true });

let resultado;
try {
  resultado = await esbuild.build({
    entryPoints: [resolve(raiz, 'web/app.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    write: false,
    legalComments: 'none',
    // Ramas de Node de sql.js (require("fs"), "path", "crypto"): nunca se ejecutan en el navegador.
    // Se declaran con y sin prefijo "node:" porque sql.js usa el nombre sin prefijo.
    external: ['fs', 'path', 'crypto', 'node:fs', 'node:path', 'node:crypto'],
    loader: { '.wasm': 'binary' }, // sql.js: el motor SQLite viaja dentro del HTML (funciona desde file://)
    logLevel: 'warning',
  });
} catch (e) {
  console.error('\nLA COMPILACIÓN FALLÓ. No se generó dist/index.html (se borró el anterior para evitar confusiones).');
  process.exit(1);
}

// Evita que "</script" o "<!--" dentro del código rompan la etiqueta del HTML.
const js = resultado.outputFiles[0].text
  .replace(/<\/script/gi, '<\\/script')
  .replace(/<!--/g, '<\\!--');
const plantilla = readFileSync(resolve(raiz, 'web/index.html'), 'utf8');
const css = readFileSync(resolve(raiz, 'web/estilos.css'), 'utf8');
const logo = readFileSync(resolve(raiz, 'web/logo.png')).toString('base64');
const base = plantilla
  .replace('/*__CSS__*/', () => css)
  .replace('__LOGO__', () => `data:image/png;base64,${logo}`);
const partes = base.split('/*__APP__*/');
if (partes.length !== 2) throw new Error('web/index.html debe contener el marcador /*__APP__*/ exactamente una vez');
// Concatenación (no String.replace): el JS puede contener $&, $` o $' sin que se interpreten.
const html = partes[0] + js + partes[1];

// Comprobaciones de que el resultado funciona desde file://
if (/<script[^>]+(src|type="module")/i.test(html)) throw new Error('El HTML generado no debe cargar scripts externos ni módulos');
if (!/^\s*\(/.test(js)) throw new Error('El JS generado no es una función autoejecutable (iife)');
if ((html.match(/<script/gi) || []).length !== (html.match(/<\/script>/gi) || []).length) throw new Error('Etiquetas <script> desbalanceadas en el HTML generado');
if (!html.includes('id="abrirBase"')) throw new Error('web/index.html es una versión vieja: no tiene la tarjeta "3. Base de referencias"');

mkdirSync(resolve(raiz, 'dist'), { recursive: true });
writeFileSync(salida, html);
console.log(`dist/index.html generado (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`);
