// Собирает tamdyr.html — один файл со всем внутри (код + картинки), работает без интернета.
// Запуск:  node tools/build_single.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// картинки → data:URI
const assets = {};
for (const f of fs.readdirSync(path.join(ROOT, 'assets'))) {
  if (f.endsWith('.png')) assets[f] = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', f)).toString('base64');
}

// скрипты → внутрь HTML
let n = 0;
html = html.replace(/<script src="([^"?]+)(\?[^"]*)?"><\/script>/g, (m, src) => {
  n++;
  const js = fs.readFileSync(path.join(ROOT, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script>\n// ---- ' + src + ' ----\n' + js + '\n</script>';
});
if (n === 0 || /<script src=/.test(html)) throw new Error('не все скрипты встроены');

const pre = '<script>window.TAMDYR_SINGLE = true;\nwindow.TAMDYR_ASSETS = ' + JSON.stringify(assets) + ';</script>\n';
html = html.replace('<script>', pre + '<script>');

const out = path.join(ROOT, 'tamdyr.html');
fs.writeFileSync(out, html);
console.log('tamdyr.html:', (fs.statSync(out).size / 1048576).toFixed(2), 'MB,', n, 'скриптов,', Object.keys(assets).length, 'картинок');
