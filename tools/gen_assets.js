// Генератор PNG для Tamdyr: рисует все спрайты и фоны в assets/.
// Запуск (нужен Node и пакет playwright):  node tools/gen_assets.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'assets');
const JOBS = [
  ['bread_stage1.png', 'gen.bread(1)'],
  ['bread_stage2.png', 'gen.bread(2)'],
  ['bread_stage3.png', 'gen.bread(3)'],
  ['bread_stage4.png', 'gen.bread(4)'],
  ['bread_burnt.png', 'gen.bread(5)'],
  ['dough.png', 'gen.dough()'],
  ['tamdyr.png', 'gen.tamdyr()'],
  ['logo.png', 'gen.logo()'],
  ['background_portrait.png', 'gen.bgPortrait()'],
  ['background_landscape.png', 'gen.bgLandscape()']
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(__dirname, 'gen_browser.js') });
  for (const [file, expr] of JOBS) {
    const t0 = Date.now();
    const url = await page.evaluate(e => window.gen.png(eval(e)), expr);
    const buf = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, file), buf);
    console.log(file.padEnd(28), (buf.length / 1024).toFixed(0).padStart(6) + ' KB', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
