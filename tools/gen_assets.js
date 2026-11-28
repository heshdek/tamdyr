// Генератор графики Tamdyr: рисует все PNG в assets/ и js/tamdyr_view.js.
// Запуск (нужны Node и пакет playwright):  node tools/gen_assets.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets');
const SPRITES = [
  ['bread_stage1.png', 'gen.bread(1)'],
  ['bread_stage2.png', 'gen.bread(2)'],
  ['bread_stage3.png', 'gen.bread(3)'],
  ['bread_stage4.png', 'gen.bread(4)'],
  ['bread_burnt.png', 'gen.bread(5)'],
  ['dough.png', 'gen.dough()']
  // logo.png — настоящий логотип bugra, не генерируется
];

function save(file, url) {
  const buf = Buffer.from(url.split(',')[1], 'base64');
  fs.writeFileSync(path.join(OUT, file), buf);
  return buf.length;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(__dirname, 'gen_browser.js') });

  for (const [file, expr] of SPRITES) {
    const t0 = Date.now();
    const url = await page.evaluate(e => window.gen.png(eval(e)), expr);
    console.log(file.padEnd(28), (save(file, url) / 1024).toFixed(0).padStart(6) + ' KB', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }

  // 3D-сцены: фон с тамдыром + координаты слотов/горловины/огня
  const views = {};
  for (const [name, portrait] of [['portrait', true], ['landscape', false]]) {
    const t0 = Date.now();
    const r = await page.evaluate(pt => {
      const s = window.gen.scene(pt, 2);
      return { url: s.canvas.toDataURL('image/png'), view: s.view };
    }, portrait);
    const file = 'background_' + name + '.png';
    console.log(file.padEnd(28), (save(file, r.url) / 1024).toFixed(0).padStart(6) + ' KB', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    views[name] = r.view;
  }
  const js = '// Сгенерировано tools/gen_assets.js — не править руками.\n' +
    '// Где на 3D-фоне лепёшки (центр + аффинная матрица круга), горловина (для обрезки) и огонь. Единицы — дизайн-координаты.\n' +
    'window.TAMDYR_VIEW = ' + JSON.stringify(views) + ';\n';
  fs.writeFileSync(path.join(ROOT, 'js', 'tamdyr_view.js'), js);
  console.log('js/tamdyr_view.js'.padEnd(28), (js.length / 1024).toFixed(1) + ' KB');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
