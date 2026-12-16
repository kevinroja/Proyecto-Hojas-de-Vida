// Inyecta el bundle JS en la plantilla HTML de forma segura.
// Sustituye al html.replace('/*__APP__*/', js) de build.js.
const MARCADOR = '/*__APP__*/';

function inyectar(html, js) {
  const i = html.indexOf(MARCADOR);
  if (i < 0) throw new Error('No se encontró el marcador ' + MARCADOR + ' en la plantilla');
  if (html.indexOf(MARCADOR, i + 1) >= 0) throw new Error('El marcador aparece más de una vez');
  // 1) Evita que "</script" dentro del bundle cierre la etiqueta antes de tiempo.
  // 2) "<!--" también puede alterar el parseo dentro de <script> en HTML.
  const seguro = js
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
  // 3) Concatenación (no String.replace): evita la interpretación de $&, $', $` y $$.
  return html.slice(0, i) + seguro + html.slice(i + MARCADOR.length);
}

module.exports = { inyectar, MARCADOR };
