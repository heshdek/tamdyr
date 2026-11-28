// render.js — отрисовка Canvas 2D. Игровой логики здесь нет.
// Рисует всё кодом; если в assets/ есть PNG и CONFIG.loadPngs = true, берёт картинки оттуда.
const Render = (() => {
  const TAU = Math.PI * 2;
  const sprites = {};
  let cv = null;      // верхний слой: всё, что движется (очищается каждый кадр)
  let g = null;
  let bgCv = null;    // нижний слой: фон, плашка HUD, подсказка (перерисовывается редко)
  let bgG = null;
  let staticKey = '';
  let dprCap = 2;     // снижается сам, если телефон не успевает (см. adapt)
  let slowFrames = 0;
  let L = null;
  let dpr = 1;
  let scale = 1;
  let ox = 0;
  let oy = 0;

  // Разметка в «логических» координатах (480x800 портрет, 800x480 альбом).
  // Canvas масштабируется под экран, поэтому всё одинаково на телефоне и на ПК.
  function makeLayout(portrait) {
    if (portrait) {
      return {
        portrait: true, W: 480, H: 800, breadR: 44,
        hud: { h: 96 },
        score: { x: 16, y: 40 },
        streak: { x: 16, y: 72 },
        hearts: { x: 262, y: 66, gap: 30, r: 11 },
        sound: { x: 336, y: 12, w: 44, h: 44 },
        pause: { x: 392, y: 12, w: 44, h: 44 },
        orders: [0, 1, 2, 3, 4].map(i => ({ x: 16 + i * 90, y: 108, w: 82, h: 84 })),
        tam: { cx: 240, mouthY: 300, bottomY: 606, rx: 168, ry: 40 },
        slots: [[120, 384], [240, 384], [360, 384], [120, 504], [240, 504], [360, 504]],
        wallY: 300, groundY: 640,
        dough: { x: 110, y: 712, r: 48 },
        hint: { x: 172, y: 746, w: 176, lh: 14 },
        logo: { x: 362, y: 690, w: 106, h: 98 },
        btn: { w: 250, h: 64, y0: 400, step: 100 },
        menu: { y0: 350, step: 72 },   // 5 кнопок меню: не заходят на логотип
        titleDY: -170
      };
    }
    return {
      portrait: false, W: 800, H: 480, breadR: 38,
      hud: { h: 64 },
      score: { x: 16, y: 42 },
      streak: { x: 210, y: 42 },
      hearts: { x: 420, y: 34, gap: 28, r: 10 },
      sound: { x: 698, y: 10, w: 40, h: 40 },
      pause: { x: 748, y: 10, w: 40, h: 40 },
      orders: [0, 1, 2, 3, 4].map(i => ({ x: 648, y: 74 + i * 79, w: 136, h: 72 })),
      tam: { cx: 330, mouthY: 146, bottomY: 416, rx: 150, ry: 32 },
      slots: [[250, 240], [330, 240], [410, 240], [250, 340], [330, 340], [410, 340]],
      wallY: 170, groundY: 416,
      dough: { x: 96, y: 230, r: 44 },
      hint: { x: 20, y: 330, w: 150, lh: 15 },
      logo: { x: 20, y: 396, w: 112, h: 72 },
      btn: { w: 240, h: 52, y0: 220, step: 68 },
      menu: { y0: 176, step: 58 },
      titleDY: -110
    };
  }

  function fit() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    L = makeLayout(h >= w);
    scale = Math.min(w / L.W, h / L.H);
    ox = (w - L.W * scale) / 2;
    oy = (h - L.H * scale) / 2;
    dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    bgCv.width = cv.width;
    bgCv.height = cv.height;
    staticKey = '';
  }

  // Автокачество: если кадры долго идут медленнее ~38 к/с, снижаем разрешение отрисовки (2 → 1.5 → 1).
  function adapt(dt) {
    if (dt > 0.026) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 2);
    if (slowFrames > 90 && dprCap > 1) {
      dprCap = Math.max(1, dprCap - 0.5);
      slowFrames = 0;
      fit();
    }
  }

  function toDesign(cx, cy) {
    return { x: (cx - ox) / scale, y: (cy - oy) / scale };
  }

  function toClient(x, y) {
    return { x: ox + x * scale, y: oy + y * scale };
  }

  function layout() {
    return L;
  }

  // Грузит PNG. Не нашлись — не страшно, на месте будет рисунок кодом.
  // Игра стартует, когда всё загрузилось (или через 4 сек).
  function loadSprites() {
    if (!CONFIG.loadPngs) return Promise.resolve();
    const jobs = Object.keys(CONFIG.assets).map(key => new Promise(res => {
      const img = new Image();
      img.onload = () => { sprites[key] = img; res(); };
      img.onerror = () => res();
      const file = CONFIG.assets[key];
      // в однофайловой версии (tamdyr.html) картинки вшиты как data:URI
      const inl = window.TAMDYR_ASSETS && window.TAMDYR_ASSETS[file];
      img.src = inl || CONFIG.assetPath + file + '?v=' + CONFIG.version;
    }));
    return Promise.race([Promise.all(jobs), new Promise(res => setTimeout(res, 4000))]);
  }

  let readyPromise = Promise.resolve();

  function setup(canvas) {
    cv = canvas;
    g = cv.getContext('2d');
    bgCv = document.getElementById('bg');
    if (!bgCv) {
      bgCv = document.createElement('canvas');
      bgCv.id = 'bg';
      cv.parentNode.insertBefore(bgCv, cv);
    }
    bgG = bgCv.getContext('2d', { alpha: false });
    fit();
    window.addEventListener('resize', fit);
    readyPromise = loadSprites();
  }

  function whenReady() {
    return readyPromise;
  }

  // ---------- мелкие помощники ----------

  // Заранее уменьшенные копии картинок: уменьшать большую PNG каждый кадр дорого.
  const scaledCache = new WeakMap();
  function scaled(img, w) {
    const bw = Math.max(16, Math.ceil(w / 16) * 16);
    if (bw >= img.width) return img;
    let m = scaledCache.get(img);
    if (!m) { m = new Map(); scaledCache.set(img, m); }
    let c = m.get(bw);
    if (!c) {
      let src = img, sw = img.width, sh = img.height;
      while (sw / 2 >= bw) {                 // уменьшаем ступенями по 2 — так чище
        const t = document.createElement('canvas');
        t.width = Math.round(sw / 2); t.height = Math.round(sh / 2);
        t.getContext('2d').drawImage(src, 0, 0, t.width, t.height);
        src = t; sw = t.width; sh = t.height;
      }
      c = document.createElement('canvas');
      c.width = bw;
      c.height = Math.max(1, Math.round(bw * img.height / img.width));
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(src, 0, 0, c.width, c.height);
      m.set(bw, c);
    }
    return c;
  }
  // Во сколько раз текущее преобразование увеличивает рисунок (для выбора размера копии).
  function devScale() {
    const m = g.getTransform();
    return Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
  }

  function rr(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function text(s, x, y, font, color, shadow) {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    if (shadow) {
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillText(s, x + 1.5, y + 2);
      g.fillStyle = color;
    }
    g.fillText(s, x, y);
  }

  function wrap(s, maxW) {
    const out = [];
    let cur = '';
    for (const w of s.split(' ')) {
      const t = cur ? cur + ' ' + w : w;
      if (g.measureText(t).width > maxW && cur) {
        out.push(cur);
        cur = w;
      } else {
        cur = t;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  function heart(x, y, s, filled) {
    g.beginPath();
    g.moveTo(x, y + s * 0.9);
    g.bezierCurveTo(x - s * 1.3, y + s * 0.2, x - s * 0.9, y - s * 0.9, x, y - s * 0.35);
    g.bezierCurveTo(x + s * 0.9, y - s * 0.9, x + s * 1.3, y + s * 0.2, x, y + s * 0.9);
    g.closePath();
    if (filled) {
      g.fillStyle = '#e8553a';
      g.fill();
    } else {
      g.strokeStyle = 'rgba(255,200,160,0.5)';
      g.lineWidth = 2;
      g.stroke();
    }
  }

  // Псевдослучайное число по seed — чтобы пятна и горошины не прыгали кадр к кадру.
  function rnd(seed, i) {
    const v = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
    return v - Math.floor(v);
  }

  // ---------- фон и тамдыр ----------

  function drawBackground() {
    const bgImg = sprites[L.portrait ? 'background_portrait' : 'background_landscape'];
    if (bgImg) {
      g.drawImage(bgImg, 0, 0, L.W, L.H);
      return;
    }
    const W = L.W, H = L.H, wy = L.wallY, gy = L.groundY;

    // небо на закате
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#4b3050');
    sky.addColorStop(0.35, '#b96a4a');
    sky.addColorStop(0.7, '#f0b070');
    sky.addColorStop(1, '#a86a3a');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // дувал — глиняная стена с кладкой
    const wall = g.createLinearGradient(0, wy, 0, gy);
    wall.addColorStop(0, '#d49a6a');
    wall.addColorStop(1, '#a86a40');
    g.fillStyle = wall;
    g.fillRect(0, wy, W, gy - wy);
    g.strokeStyle = 'rgba(90,45,20,0.18)';
    g.lineWidth = 1.5;
    for (let row = 0, y = wy; y < gy; row++, y += 22) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
      for (let x = (row % 2) * 30; x < W; x += 60) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 22);
        g.stroke();
      }
    }

    // тень от навеса на верхней части дувала
    const shade = g.createLinearGradient(0, wy, 0, wy + 90);
    shade.addColorStop(0, 'rgba(40,18,8,0.45)');
    shade.addColorStop(1, 'rgba(40,18,8,0)');
    g.fillStyle = shade;
    g.fillRect(0, wy, W, 90);

    // земля двора
    const ground = g.createLinearGradient(0, gy, 0, H);
    ground.addColorStop(0, '#c9915c');
    ground.addColorStop(1, '#8e5f34');
    g.fillStyle = ground;
    g.fillRect(0, gy, W, H - gy);

    // вечерняя виньетка
    const vig = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.45, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(20,8,0,0.45)');
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
  }

  // ---------- 3D-вид (фон с тамдыром из tools/gen_assets.js) ----------
  // Активен, когда загружен фон и есть js/tamdyr_view.js.
  function view() {
    const tv = window.TAMDYR_VIEW;
    if (!tv) return null;
    const key = L.portrait ? 'portrait' : 'landscape';
    return sprites['background_' + key] ? tv[key] : null;
  }

  function mouthPath(v) {
    g.beginPath();
    v.mouth.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
  }

  // Саксаул на поде: корявые ветки, обугленные концы тлеют. Геометрия строится один раз.
  let saxCache = null;
  function saxaulBranches(v) {
    if (saxCache && saxCache.v === v) return saxCache.list;
    const f = v.fire;
    let seed = 1234567;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const list = [];
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * TAU + rnd() * 0.5;
      const r0 = 0.82 + rnd() * 0.2, r1 = 0.05 + rnd() * 0.2;
      const x0 = f.x + Math.cos(ang) * f.rx * r0, y0 = f.y + Math.sin(ang) * f.ry * r0;
      const a1 = ang + (rnd() - 0.5) * 0.8;
      const x1 = f.x + Math.cos(a1) * f.rx * r1, y1 = f.y + Math.sin(a1) * f.ry * r1;
      const n = 8, pts = [[x0, y0]];
      for (let k = 1; k <= n; k++) {
        const tt = k / n, j = k < n ? 1 : 0.3;
        pts.push([x0 + (x1 - x0) * tt + (rnd() - 0.5) * f.rx * 0.22 * j, y0 + (y1 - y0) * tt + (rnd() - 0.5) * f.ry * 0.22 * j]);
      }
      const twigs = [];
      for (let k = 0; k < 3; k++) {
        const p = pts[1 + Math.floor(rnd() * (n - 3))];
        const ta = ang + Math.PI + (rnd() - 0.5) * 2.4, tl = f.rx * (0.1 + 0.12 * rnd());
        twigs.push([p[0], p[1], p[0] + Math.cos(ta) * tl, p[1] + Math.sin(ta) * tl * 0.85]);
      }
      list.push({ pts, twigs, w0: f.rx * (0.13 + 0.06 * rnd()), ph: rnd() * 10 });
    }
    list.sort((a, b) => a.pts[0][1] - b.pts[0][1]);
    saxCache = { v, list };
    return list;
  }

  // Рисует дерево (кора, сучки, тени) — вызывается один раз в заготовку.
  function paintWood(list) {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const br of list) {
      const P = br.pts, n = P.length;
      const seg = (k, w, color, dx, dy) => {
        g.strokeStyle = color;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(P[k][0] + dx, P[k][1] + dy);
        g.lineTo(P[k + 1][0] + dx, P[k + 1][1] + dy);
        g.stroke();
      };
      for (const tw of br.twigs) {      // сучки
        g.strokeStyle = '#2e2420';
        g.lineWidth = br.w0 * 0.4;
        g.beginPath(); g.moveTo(tw[0], tw[1]); g.lineTo(tw[2], tw[3]); g.stroke();
      }
      for (let k = 0; k < n - 1; k++) seg(k, br.w0 * (1 - 0.55 * k / (n - 1)) * 1.25, 'rgba(15,8,5,0.55)', 1.5, 2);
      for (let k = 0; k < n - 1; k++) {  // кора; ближе к огню — уголь
        const w = br.w0 * (1 - 0.55 * k / (n - 1));
        const burnt = k / (n - 1);
        seg(k, w, burnt > 0.5 ? '#16100d' : burnt > 0.3 ? '#2e2420' : '#4d4038', 0, 0);
        if (burnt < 0.5) seg(k, w * 0.28, 'rgba(150,135,120,0.35)', -w * 0.22, -w * 0.25);
      }
    }
  }

  let woodCache = null;
  function woodLayer(v) {
    const S = dpr * scale;
    if (woodCache && woodCache.v === v && woodCache.S === S) return woodCache;
    const list = saxaulBranches(v);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const br of list) {
      br.pts.forEach(p => add(p[0], p[1]));
      br.twigs.forEach(t => { add(t[0], t[1]); add(t[2], t[3]); });
    }
    x0 -= 14; y0 -= 14; x1 += 14; y1 += 14;
    const c = document.createElement('canvas');
    c.width = Math.ceil((x1 - x0) * S);
    c.height = Math.ceil((y1 - y0) * S);
    const prev = g;
    g = c.getContext('2d');
    g.setTransform(S, 0, 0, S, -x0 * S, -y0 * S);
    paintWood(list);
    g = prev;
    woodCache = { v, S, c, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    return woodCache;
  }

  function drawSaxaul(G, v) {
    const t = G.clock;
    const wl = woodLayer(v);
    g.drawImage(wl.c, wl.x, wl.y, wl.w, wl.h);
    // тлеющие трещины: три уровня яркости, по одному stroke на уровень
    const buckets = [[], [], []];
    for (const br of saxaulBranches(v)) {
      const P = br.pts, n = P.length;
      for (let k = Math.floor(n * 0.4); k < n - 1; k++) {
        const a = 0.5 + 0.5 * Math.sin(t * 3 + br.ph + k * 1.7);
        buckets[a < 0.33 ? 0 : a < 0.66 ? 1 : 2].push(P[k], P[k + 1]);
      }
    }
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.lineWidth = v.fire.rx * 0.035;
    const cols = ['rgba(255,90,20,0.4)', 'rgba(255,120,25,0.65)', 'rgba(255,160,40,0.9)'];
    buckets.forEach((segs, bi) => {
      if (!segs.length) return;
      g.strokeStyle = cols[bi];
      g.beginPath();
      for (let j = 0; j < segs.length; j += 2) {
        const A = segs[j], B = segs[j + 1];
        for (const [u0, u1] of [[0.1, 0.4], [0.6, 0.9]]) {
          g.moveTo(A[0] + (B[0] - A[0]) * u0, A[1] + (B[1] - A[1]) * u0);
          g.lineTo(A[0] + (B[0] - A[0]) * u1, A[1] + (B[1] - A[1]) * u1);
        }
      }
      g.stroke();
    });
    g.restore();
  }

  // Заготовки огня: отсвет и два вида языков пламени (рисуются один раз).
  let fireSpr = null;
  function fireSprites() {
    if (fireSpr) return fireSpr;
    const mkc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const glow = mkc(128, 128), gg = glow.getContext('2d');
    const gr = gg.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,150,60,1)');
    gr.addColorStop(0.4, 'rgba(255,100,30,0.36)');
    gr.addColorStop(1, 'rgba(255,80,20,0)');
    gg.fillStyle = gr;
    gg.fillRect(0, 0, 128, 128);
    const tongue = stops => {
      const c = mkc(64, 160), x = c.getContext('2d');
      const lg = x.createLinearGradient(0, 160, 0, 0);
      stops.forEach(st => lg.addColorStop(st[0], st[1]));
      x.fillStyle = lg;
      x.beginPath();
      x.moveTo(4, 160);
      x.bezierCurveTo(-2, 104, 22, 48, 32, 0);
      x.bezierCurveTo(42, 52, 66, 108, 60, 160);
      x.closePath();
      x.fill();
      return c;
    };
    fireSpr = {
      glow,
      outer: tongue([[0, 'rgba(255,190,80,0.6)'], [0.45, 'rgba(255,110,25,0.42)'], [1, 'rgba(220,50,0,0)']]),
      inner: tongue([[0, 'rgba(255,250,210,0.75)'], [0.5, 'rgba(255,215,90,0.45)'], [1, 'rgba(255,170,40,0)']])
    };
    return fireSpr;
  }

  // Живой огонь на дне тамдыра: отсвет, горящий саксаул, языки пламени, искры.
  function drawFire(G, v) {
    const t = G.clock, f = v.fire, sp = fireSprites();
    const flick = 0.85 + 0.15 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23);
    g.save();
    g.globalCompositeOperation = 'lighter';
    const R = f.rx * 1.9;
    g.globalAlpha = 0.55 * flick;
    g.drawImage(sp.glow, f.x - R, f.y - f.ry * 0.4 - R * 0.75, R * 2, R * 1.5);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    drawSaxaul(G, v);                    // ветки поверх отсвета — тёмное дерево на фоне жара
    g.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 2; layer++) {
      const n = layer ? 4 : 7;
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * (layer ? 1.0 : 1.5);
        const ph = i * 1.9 + layer * 4.1;
        const bx = f.x + u * f.rx * 0.6 + Math.sin(t * 1.7 + ph) * 2;
        const by = f.y + f.ry * 0.3 * (1 - u * u);
        const h = f.ry * (layer ? 0.8 : 1.1) * (1 + 0.35 * Math.sin(t * 5.3 + ph) + 0.2 * Math.sin(t * 12.7 + ph * 2)) * (1 - 0.3 * Math.abs(u));
        const w = f.rx * (layer ? 0.16 : 0.28) * (1 - 0.25 * Math.abs(u));
        const sway = Math.sin(t * 3.1 + ph) * w * 1.1;
        g.save();
        g.translate(bx, by);
        g.transform(1, 0, -sway / h, 1, 0, 0);   // наклон языка
        g.drawImage(layer ? sp.inner : sp.outer, -w * 1.1, -h, w * 2.2, h);
        g.restore();
      }
    }
    for (let i = 0; i < 16; i++) {       // искры
      const ph = (t * 0.5 + i * 0.173) % 1;
      const sx = f.x + Math.sin(i * 12.9) * f.rx * 0.8 + Math.sin(t * 2 + i) * 3;
      const sy = f.y - ph * f.ry * 3.2;
      g.fillStyle = 'rgba(255,' + (180 + (i % 3) * 20) + ',80,' + ((1 - ph) * 0.9) + ')';
      g.fillRect(sx - 1.1, sy - 1.1, 2.2, 2.2);
    }
    g.restore();
  }

  // Центр слота i в дизайн-координатах.
  function slotCenter(i) {
    const v = view();
    if (v) return [v.slots[i].x, v.slots[i].y];
    return L.slots[i];
  }

  // Какой чурек под точкой (x,y). В 3D-виде учитываем наклон лепёшки на стенке.
  function slotAt(breads, x, y) {
    const v = view();
    let best = -1, bestD = Infinity;
    for (let i = 0; i < breads.length; i++) {
      if (!breads[i]) continue;
      let d;
      if (v) {
        const s = v.slots[i];
        const dx = x - s.x, dy = y - s.y, det = s.a * s.d - s.c * s.b;
        const uu = (s.d * dx - s.c * dy) / det, vv = (-s.b * dx + s.a * dy) / det;
        const sd = Math.hypot(dx, dy);
        // сплюснутые боковые лепёшки узкие: засчитываем и тап рядом с центром
        if (Math.hypot(uu, vv) > 1.35 && sd > 34) continue;
        d = sd;
      } else {
        const p = L.slots[i];
        d = Math.hypot(x - p[0], y - p[1]) / (L.breadR + 8);
        if (d > 1) continue;
      }
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  // Свободное место под тапом (внутри горловины — ближайшее свободное к пальцу).
  function emptySlotAt(breads, x, y) {
    const v = view();
    let best = -1, bestD = Infinity;
    for (let i = 0; i < breads.length; i++) {
      if (breads[i]) continue;
      const c = slotCenter(i);
      const d = Math.hypot(x - c[0], y - c[1]);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) return -1;
    if (v) {
      // внутри контура горловины?
      let inside = false;
      const m = v.mouth;
      for (let i = 0, j = m.length - 1; i < m.length; j = i++) {
        if ((m[i][1] > y) !== (m[j][1] > y) && x < (m[j][0] - m[i][0]) * (y - m[i][1]) / (m[j][1] - m[i][1]) + m[i][0]) inside = !inside;
      }
      return inside ? best : -1;
    }
    return bestD <= L.breadR * 1.6 ? best : -1;
  }

  // Едва заметные отметки свободных мест на стенке — видно, куда можно прилепить.
  function drawEmptySlots(G) {
    const v = view();
    g.save();
    g.fillStyle = 'rgba(255,230,190,0.10)';
    g.strokeStyle = 'rgba(255,230,190,0.22)';
    for (let i = 0; i < G.breads.length; i++) {
      if (G.breads[i]) continue;
      g.save();
      if (v) {
        const s = v.slots[i];
        g.transform(s.a, s.b, s.c, s.d, s.x, s.y);
        g.lineWidth = 0.05;
        g.beginPath(); g.arc(0, 0, 0.9, 0, TAU); g.fill(); g.stroke();
      } else {
        const p = L.slots[i];
        g.lineWidth = 2;
        g.beginPath(); g.arc(p[0], p[1], L.breadR * 0.9, 0, TAU); g.fill(); g.stroke();
      }
      g.restore();
    }
    g.restore();
  }

  // Рамка вокруг чурека: прогресс выпечки или «готов» (пульсирует).
  function breadRing(G, b, r, lw) {
    g.lineWidth = lw;
    if (b.burnt) return;
    if (b.stage === 4) {
      g.strokeStyle = 'rgba(255,220,90,' + (0.55 + 0.35 * Math.sin(G.clock * 6)) + ')';
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    } else {
      const f = Math.min(1, b.t / CONFIG.bakeTime);
      g.strokeStyle = 'rgba(255,240,200,0.55)';
      g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * f); g.stroke();
    }
  }

  // Угли в горловине: жар и мерцание рисуются кодом, чтобы они «жили».
  function drawCoals(G, cx, cy, irx, iry) {
    const t = G.clock;
    const flick = 0.85 + 0.15 * Math.sin(t * 9) + 0.05 * Math.sin(t * 23);
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, irx, iry, 0, 0, TAU);
    g.clip();
    const glow = g.createRadialGradient(cx, cy, 4, cx, cy, irx * 1.1);
    glow.addColorStop(0, 'rgba(255,200,90,' + (0.9 * flick) + ')');
    glow.addColorStop(0.35, 'rgba(255,120,30,' + (0.55 * flick) + ')');
    glow.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = glow;
    g.fillRect(cx - irx, cy - iry, irx * 2, iry * 2);
    for (let i = 0; i < 14; i++) {
      const second = i > 6;
      const u = -0.85 + (i % 7) * 0.28 + (second ? 0.14 : 0);
      const x = cx + u * irx * 0.9;
      const y = cy + (second ? 0.35 : -0.15) * iry * 0.9 + Math.sin(i * 2.3 + t * 3) * 1.5;
      const r = irx * (0.05 + 0.02 * (i % 3));
      const pulse = 0.6 + 0.4 * Math.sin(t * 2.2 + i * 1.7);
      g.globalAlpha = 0.9;                       // зола
      g.fillStyle = '#3a1c10';
      g.beginPath(); g.ellipse(x, y, r * 1.15, r * 0.7, 0, 0, TAU); g.fill();
      g.globalAlpha = (0.6 + 0.4 * pulse) * flick; // раскалённое ядро
      g.fillStyle = i % 2 ? '#ff6a14' : '#ffb13a';
      g.beginPath(); g.ellipse(x, y, r * 0.85, r * 0.5, 0, 0, TAU); g.fill();
      g.globalAlpha = 0.5 * pulse * flick;       // белый жар
      g.fillStyle = '#fff0b0';
      g.beginPath(); g.ellipse(x - r * 0.1, y - r * 0.1, r * 0.4, r * 0.22, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    g.restore();

    // отсвет жара на кромке тамдыра
    g.save();
    g.globalCompositeOperation = 'lighter';
    const rim = g.createRadialGradient(cx, cy, irx * 0.7, cx, cy, irx * 1.35);
    rim.addColorStop(0, 'rgba(255,120,40,' + (0.22 * flick) + ')');
    rim.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = rim;
    g.beginPath();
    g.ellipse(cx, cy, irx * 1.35, iry * 1.9, 0, 0, TAU);
    g.fill();
    g.restore();
  }

  function drawTamdyr(G) {
    const v = view();
    if (v) { drawFire(G, v); return; }   // сам тамдыр уже на 3D-фоне
    const T = L.tam, cx = T.cx, my = T.mouthY, by = T.bottomY, rx = T.rx, ry = T.ry;
    const t = G.clock;

    // тень на земле
    g.fillStyle = 'rgba(60,30,12,0.35)';
    g.beginPath();
    g.ellipse(cx, by + 6, rx * 1.02, ry * 0.7, 0, 0, TAU);
    g.fill();

    if (sprites.tamdyr) {
      // спрайт 800x840: горловина в (400,130), внешний rx 357, внутренний край на 38/17 меньше
      const s = (2 * rx * 1.12) / 800;
      g.drawImage(sprites.tamdyr, cx - 400 * s, my - 130 * s, 800 * s, 840 * s);
      drawCoals(G, cx, my + 4 * s, (357 - 38) * s, (82 - 17) * s);
      return;
    }

    // корпус — глиняная бочка
    g.beginPath();
    g.moveTo(cx - rx, my);
    g.bezierCurveTo(cx - rx - 14, my + (by - my) * 0.5, cx - rx * 0.92, by - 6, cx - rx * 0.72, by);
    g.lineTo(cx + rx * 0.72, by);
    g.bezierCurveTo(cx + rx * 0.92, by - 6, cx + rx + 14, my + (by - my) * 0.5, cx + rx, my);
    g.closePath();
    const body = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    body.addColorStop(0, '#4a2513');
    body.addColorStop(0.25, '#9a5530');
    body.addColorStop(0.5, '#c47a45');
    body.addColorStop(0.75, '#9a5530');
    body.addColorStop(1, '#4a2513');
    g.fillStyle = body;
    g.fill();

    // обручи из глины
    g.strokeStyle = 'rgba(60,28,12,0.45)';
    g.lineWidth = 3;
    for (const f of [0.42, 0.66, 0.86]) {
      g.beginPath();
      g.ellipse(cx, my + (by - my) * f, rx * 0.98, 10, 0, 0, Math.PI);
      g.stroke();
    }

    // трещины в стенках
    const cracks = [
      [[-0.6, 0.25], [-0.5, 0.38], [-0.56, 0.46], [-0.44, 0.56]],
      [[0.3, 0.3], [0.36, 0.42], [0.28, 0.5], [0.34, 0.6], [0.3, 0.7]],
      [[0.7, 0.6], [0.62, 0.7], [0.66, 0.8]],
      [[-0.2, 0.7], [-0.26, 0.8], [-0.2, 0.9]]
    ];
    g.strokeStyle = 'rgba(30,14,6,0.55)';
    g.lineWidth = 2;
    for (const c of cracks) {
      g.beginPath();
      c.forEach(([u, v], i) => {
        const x = cx + u * rx * 0.9;
        const y = my + v * (by - my);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      });
      g.stroke();
    }

    // горловина: тёмный обод и жар внутри
    g.fillStyle = '#6e3b1e';
    g.beginPath();
    g.ellipse(cx, my, rx, ry, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#2a1409';
    g.beginPath();
    g.ellipse(cx, my + 4, rx - 14, ry - 8, 0, 0, TAU);
    g.fill();

    drawCoals(G, cx, my + 4, rx - 14, ry - 8);

    g.strokeStyle = '#a8643a';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(cx, my, rx, ry, 0, 0, TAU);
    g.stroke();
  }

  // ---------- чурек ----------

  // Рисует чурек в точке (0,0). stage 1–4, burnt — сгоревший.
  function drawBread(r, stage, flipped, burnt, seed) {
    const img = sprites[burnt ? 'bread_burnt' : 'bread_stage' + stage];
    g.save();
    if (flipped) g.scale(-1, 1); // вторая сторона: зеркалим
    if (img) {
      const s = (r * 2) / 0.88;   // в PNG чурек занимает 88% картинки, остальное — тень
      g.drawImage(scaled(img, s * devScale()), -s / 2, -s / 2, s, s);
      g.restore();
      return;
    }

    const pal = burnt
      ? { c0: '#3a2212', c1: '#1b0f07', dot: '#120903', spot: '#000' }
      : stage === 1 ? { c0: '#fbf3dc', c1: '#e6d6ad', dot: '#d7c191', spot: '#ffffff' }
      : stage === 2 ? { c0: '#f6e3b0', c1: '#dcc07e', dot: '#c59d52', spot: '#fff8e6' }
      : stage === 3 ? { c0: '#f0c060', c1: '#c98a2e', dot: '#a86a20', spot: '#ffe9a8' }
      : { c0: '#c98241', c1: '#7d4319', dot: '#5a2d10', spot: '#8a4b1c' };

    const gr = g.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r);
    gr.addColorStop(0, pal.c0);
    gr.addColorStop(1, pal.c1);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();

    // приподнятые края (стадия 3 и дальше)
    if (stage >= 3 || burnt) {
      g.strokeStyle = pal.c1;
      g.lineWidth = r * 0.14;
      g.beginPath();
      g.arc(0, 0, r * 0.93, 0, TAU);
      g.stroke();
    }

    // пузыри и светлые пятна (стадия 2 и дальше)
    if (stage >= 2 && !burnt) {
      const n = stage === 2 ? 10 : 14;
      for (let i = 0; i < n; i++) {
        const a = rnd(seed, i) * TAU;
        const d = Math.sqrt(rnd(seed, i + 50)) * r * 0.8;
        g.fillStyle = pal.spot;
        g.globalAlpha = 0.35 + 0.4 * rnd(seed, i + 99);
        g.beginPath();
        g.arc(Math.cos(a) * d, Math.sin(a) * d, r * (0.03 + 0.05 * rnd(seed, i + 7)), 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // коричневые пятна (готово)
    if (stage === 4 && !burnt) {
      for (let i = 0; i < 8; i++) {
        const a = rnd(seed, i + 200) * TAU;
        const d = Math.sqrt(rnd(seed, i + 260)) * r * 0.75;
        g.fillStyle = 'rgba(70,30,8,0.45)';
        g.beginPath();
        g.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 0.14, r * 0.09, a, 0, TAU);
        g.fill();
      }
    }

    // горошины goçak по кругу
    g.fillStyle = pal.dot;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.beginPath();
      g.arc(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.055, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  function drawBreads(G) {
    const v = view();
    for (let i = 0; i < G.breads.length; i++) {
      const b = G.breads[i];
      if (!b) continue;
      // появление: шлепок — чуть сплющен и крупнее, потом становится нормальным
      const k = b.age < 0.18 ? 1.25 - 0.25 * (b.age / 0.18) : 1;
      g.save();
      if (v) {
        // лепёшка на наклонной стенке: аффинное преобразование круга в эллипс
        const s = v.slots[i];
        g.transform(s.a, s.b, s.c, s.d, s.x, s.y);
        g.scale(k, 2 - k);
        drawBread(1, b.stage, b.flipped, b.burnt, b.seed);
        const dark = clamp01((1 - s.light) * 0.5, 0, 0.4);   // внутри тамдыра темнее
        g.fillStyle = 'rgba(40,16,4,' + dark + ')';
        g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill();
        breadRing(G, b, 1.12, 0.07);
      } else {
        const p = L.slots[i];
        g.translate(p[0], p[1]);
        g.scale(k, 2 - k);
        drawBread(L.breadR, b.stage, b.flipped, b.burnt, b.seed);
        breadRing(G, b, L.breadR + 5, 3);
      }
      g.restore();
    }
  }

  function clamp01(x, a, b) { return x < a ? a : x > b ? b : x; }

  // ---------- тесто, HUD, заказы ----------

  function drawDough(G) {
    const d = L.dough;
    const pulse = G.doughPulse || 0;
    // доска под тестом
    g.fillStyle = '#6b3f1f';
    g.beginPath();
    g.ellipse(d.x, d.y + d.r * 0.9, d.r * 1.2, d.r * 0.28, 0, 0, TAU);
    g.fill();

    if (sprites.dough) {
      const s = (d.r * 2) / 0.84;   // в PNG тесто занимает 84% картинки
      g.save();
      g.translate(d.x, d.y + d.r * 0.1);
      g.scale(1 + pulse * 0.12, 1 - pulse * 0.12);
      g.drawImage(scaled(sprites.dough, s * devScale()), -s / 2, -s / 2, s, s);
      g.restore();
    } else {
      g.save();
      g.translate(d.x, d.y);
      g.scale(1 + pulse * 0.12, 1 - pulse * 0.12);
      const gr = g.createRadialGradient(-d.r * 0.3, -d.r * 0.35, d.r * 0.1, 0, 0, d.r);
      gr.addColorStop(0, '#fffaf0');
      gr.addColorStop(0.7, '#eadcb8');
      gr.addColorStop(1, '#c9b385');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, d.r, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath();
      g.ellipse(-d.r * 0.3, -d.r * 0.35, d.r * 0.22, d.r * 0.12, -0.5, 0, TAU);
      g.fill();
      g.restore();
    }
    text(Lang.t('dough'), d.x, d.y + d.r + 22, 'bold 14px system-ui, sans-serif', '#4a2a12');
  }

  function drawIcons(G) {
    const s = L.sound, p = L.pause;
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    rr(s.x, s.y, s.w, s.h, 10);
    g.fillStyle = 'rgba(60,30,14,0.7)';
    g.fill();
    g.fillStyle = '#ffe2a8';
    g.beginPath();
    g.moveTo(cx - 12, cy - 4);
    g.lineTo(cx - 6, cy - 4);
    g.lineTo(cx + 2, cy - 10);
    g.lineTo(cx + 2, cy + 10);
    g.lineTo(cx - 6, cy + 4);
    g.lineTo(cx - 12, cy + 4);
    g.closePath();
    g.fill();
    g.strokeStyle = '#ffe2a8';
    g.lineWidth = 2.5;
    g.beginPath();
    if (Sfx.isOn()) {
      [8, 14].forEach(r => {
        g.moveTo(cx + 2 + r * Math.cos(-0.9), cy + r * Math.sin(-0.9));
        g.arc(cx + 2, cy, r, -0.9, 0.9);
      });
    } else {
      g.moveTo(cx + 6, cy - 6);
      g.lineTo(cx + 16, cy + 6);
      g.moveTo(cx + 16, cy - 6);
      g.lineTo(cx + 6, cy + 6);
    }
    g.stroke();

    rr(p.x, p.y, p.w, p.h, 10);
    g.fillStyle = 'rgba(60,30,14,0.7)';
    g.fill();
    g.fillStyle = '#ffe2a8';
    g.fillRect(p.x + p.w / 2 - 8, p.y + 11, 5, 22);
    g.fillRect(p.x + p.w / 2 + 3, p.y + 11, 5, 22);
  }

  function drawHUDPanel() {
    const H = L.hud.h;
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, 'rgba(34,18,8,0.88)');
    grd.addColorStop(1, 'rgba(34,18,8,0.6)');
    g.fillStyle = grd;
    g.fillRect(0, 0, L.W, H);
    g.fillStyle = 'rgba(255,200,120,0.6)';
    g.fillRect(0, H - 2, L.W, 2);
  }

  function drawHUD(G) {

    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = 'bold 26px system-ui, sans-serif';
    g.fillStyle = '#ffe2a8';
    g.fillText(Lang.t('score') + ': ' + G.score, L.score.x, L.score.y);
    g.font = '16px system-ui, sans-serif';
    g.fillStyle = '#f3c98a';
    g.fillText(Lang.t('streak') + ': ' + G.streak, L.streak.x, L.streak.y);

    const hr = L.hearts;
    for (let i = 0; i < CONFIG.maxMistakes; i++) {
      heart(hr.x + i * hr.gap, hr.y, hr.r, i < CONFIG.maxMistakes - G.mistakes);
    }
    drawIcons(G);
  }

  function drawOrders(G) {
    L.orders.forEach((c, i) => {
      const o = G.orders[i];
      const leftSec = o ? Math.max(0, CONFIG.orderTimeout - (G.time - o.born)) : 0;
      const hurry = o && leftSec <= CONFIG.orderUrgent;
      const pulse = hurry ? 0.5 + 0.5 * Math.sin(G.clock * 8) : 0;
      rr(c.x, c.y, c.w, c.h, 10);
      g.fillStyle = !o ? 'rgba(30,16,8,0.35)' : hurry ? 'rgba(255,' + Math.round(228 - 40 * pulse) + ',' + Math.round(200 - 60 * pulse) + ',0.97)' : 'rgba(255,240,210,0.96)';
      g.fill();
      g.lineWidth = hurry ? 2.5 + pulse * 1.5 : 2;
      g.strokeStyle = !o ? 'rgba(255,220,160,0.35)' : hurry ? 'rgba(210,60,30,' + (0.6 + 0.4 * pulse) + ')' : '#7a4a1e';
      g.stroke();
      if (!o) return;

      // подпись и секунды до конца
      g.textBaseline = 'alphabetic';
      g.font = 'bold 12px system-ui, sans-serif';
      g.fillStyle = '#5a3414';
      g.textAlign = 'left';
      g.fillText(Lang.t('order'), c.x + 8, c.y + 16);
      g.textAlign = 'right';
      g.fillStyle = hurry ? '#c0392b' : '#7a5a3a';
      g.fillText(Math.ceil(leftSec) + '', c.x + c.w - 8, c.y + 16);

      // картинка заказанного чурека (стадия 4)
      const r = Math.min(19, (c.h - 40) / 2);
      g.save();
      g.translate(c.x + c.w / 2, c.y + 22 + r);
      drawBread(r, 4, false, false, 7 + i);
      g.restore();

      // полоска времени до пропажи заказа
      const left = leftSec / CONFIG.orderTimeout;
      const by = c.y + c.h - 12;
      rr(c.x + 8, by, c.w - 16, 6, 3);
      g.fillStyle = 'rgba(90,50,20,0.25)';
      g.fill();
      if (left > 0.01) {
        g.fillStyle = hurry ? '#d4502f' : left > 0.5 ? '#6fae4a' : '#e0a030';
        rr(c.x + 8, by, (c.w - 16) * left, 6, 3);
        g.fill();
      }
    });
  }

  function drawHint() {
    const h = L.hint;
    g.font = '11px system-ui, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    const v = view();
    g.shadowColor = v ? 'rgba(255,245,225,0.9)' : 'rgba(0,0,0,0.6)';
    g.shadowBlur = 3;
    g.fillStyle = v ? '#3a2412' : '#fff1d6';
    wrap(Lang.t('hint'), h.w).forEach((ln, i) => g.fillText(ln, h.x, h.y + i * h.lh));
    g.shadowBlur = 0;
  }

  function drawPopups(G) {
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    for (const p of G.popups) {
      const k = p.age / p.life;
      g.globalAlpha = 1 - k;
      g.font = 'bold 17px system-ui, sans-serif';
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(40,18,6,0.85)';
      g.strokeText(p.text, p.x, p.y - k * 30);
      g.fillStyle = p.color;
      g.fillText(p.text, p.x, p.y - k * 30);
    }
    g.globalAlpha = 1;
  }

  function drawLogo() {
    const l = L.logo;
    if (sprites.logo) {
      const k = Math.min(l.w / sprites.logo.width, l.h / sprites.logo.height);
      const w = sprites.logo.width * k, h = sprites.logo.height * k;
      g.drawImage(scaled(sprites.logo, w * devScale()), l.x + (l.w - w) / 2, l.y + (l.h - h) / 2, w, h);
      return;
    }
    rr(l.x, l.y, l.w, l.h, 12);
    g.fillStyle = 'rgba(30,16,8,0.7)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#e8b46a';
    g.stroke();
    text('bugra', l.x + l.w / 2, l.y + l.h / 2 + 8, 'bold 24px Georgia, serif', '#ffd98a');
  }

  // ---------- кнопки и экраны ----------

  // Список кнопок текущего экрана. Тот же список используется для попаданий тапа.
  function buttons(G) {
    const out = [];
    const b = L.btn;
    const at = (id, cy) => out.push({ id, x: L.W / 2 - b.w / 2, y: cy - b.h / 2, w: b.w, h: b.h });
    switch (G.state) {
      case 'menu':
        at('start', L.menu.y0);
        at('record', L.menu.y0 + L.menu.step);
        at('sound', L.menu.y0 + 2 * L.menu.step);
        at('music', L.menu.y0 + 3 * L.menu.step);
        at('lang', L.menu.y0 + 4 * L.menu.step);
        break;
      case 'paused':
        at('resume', b.y0);
        at('restart', b.y0 + b.step);
        at('menu', b.y0 + 2 * b.step);
        break;
      case 'over':
        at('restart', b.y0 + 80);
        at('menu', b.y0 + 80 + b.step);
        break;
      default: // playing: иконки в шапке
        out.push({ id: 'sound', x: L.sound.x, y: L.sound.y, w: L.sound.w, h: L.sound.h, icon: true });
        out.push({ id: 'pause', x: L.pause.x, y: L.pause.y, w: L.pause.w, h: L.pause.h, icon: true });
    }
    return out;
  }

  function labelOf(G, id) {
    switch (id) {
      case 'record': return G.showRecord ? [Lang.t('recordValue', G.record), Lang.t('back')] : [Lang.t('record'), ''];
      case 'sound': return [Lang.t(Sfx.isOn() ? 'soundOn' : 'soundOff'), ''];
      case 'music': return [Lang.t(Sfx.isMusicOn() ? 'musicOn' : 'musicOff'), ''];
      default: return [Lang.t(id), ''];   // start, lang, resume, restart, menu
    }
  }

  function drawButtons(G) {
    const small = L.btn.h < 60;
    for (const b of buttons(G)) {
      if (b.icon) continue;
      const pair = labelOf(G, b.id);
      const grd = g.createLinearGradient(0, b.y, 0, b.y + b.h);
      grd.addColorStop(0, '#f7d183');
      grd.addColorStop(1, '#c4802e');
      rr(b.x, b.y, b.w, b.h, 14);
      g.fillStyle = grd;
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = '#4a2410';
      g.stroke();
      const cx = b.x + b.w / 2;
      const font = (small ? 'bold 20px' : 'bold 22px') + ' system-ui, sans-serif';
      if (pair[1]) {
        text(pair[0], cx, b.y + b.h * 0.45, font, '#2a1409');
        text(pair[1], cx, b.y + b.h * 0.45 + 16, '12px system-ui, sans-serif', '#4a2410');
      } else {
        text(pair[0], cx, b.y + b.h / 2 + 7, font, '#2a1409');
      }
    }
  }

  function dim(a) {
    g.fillStyle = 'rgba(12,6,3,' + a + ')';
    g.fillRect(0, 0, L.W, L.H);
  }

  function drawOverlay(G) {
    const cx = L.W / 2, y0 = L.btn.y0;
    if (G.state === 'menu') {
      dim(0.4);
      const my = L.menu.y0 + L.titleDY;
      text('TAMDYR', cx, my, 'bold 56px Georgia, serif', '#ffd98a', true);
      text(Lang.t('subtitle'), cx, my + 34, '16px system-ui, sans-serif', '#f6dcb0', true);
    } else if (G.state === 'paused') {
      dim(0.55);
      text(Lang.t('pause'), cx, y0 - 110, 'bold 44px Georgia, serif', '#ffd98a', true);
    } else if (G.state === 'over') {
      dim(0.6);
      text(Lang.t('gameOver'), cx, y0 - 110, 'bold 40px Georgia, serif', '#ffd98a', true);
      text(Lang.t('score') + ': ' + G.score, cx, y0 - 60, 'bold 24px system-ui, sans-serif', '#fff3d6', true);
      text(Lang.t('recordValue', G.record), cx, y0 - 32, '18px system-ui, sans-serif', '#f3c98a', true);
      if (G.newRecord) text(Lang.t('newRecord'), cx, y0 - 6, 'bold 18px system-ui, sans-serif', '#ffb36b', true);
    }
  }

  function drawPopupsOnTop() {}

  // ---------- главная отрисовка ----------

  // Нижний слой: перерисовываем только при смене экрана, ориентации, размера или загрузке картинок.
  function drawStatic(G) {
    const key = [L.portrait, G.state, Lang.current(), Object.keys(sprites).length, cv.width, cv.height].join('|');
    if (key === staticKey) return;
    staticKey = key;
    const prev = g;
    g = bgG;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1c120c';
    g.fillRect(0, 0, bgCv.width, bgCv.height);
    g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    drawBackground();
    if (G.state !== 'menu') {
      drawHUDPanel();
      drawHint();
    }
    if (G.state === 'playing') drawLogo();
    g = prev;
  }

  // Верхний слой: очищаем и рисуем только то, что двигается.
  function draw(G) {
    drawStatic(G);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);

    g.save();
    if (G.shake > 0) {
      const sh = G.shake * 12;
      g.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    }
    drawTamdyr(G);
    if (G.state === 'playing') drawEmptySlots(G);
    drawBreads(G);
    if (G.state !== 'menu') drawDough(G);
    g.restore();

    if (G.state !== 'menu') {
      drawHUD(G);
      drawOrders(G);
      drawPopups(G);      // поверх карточек заказов, чтобы надписи не прятались
    }
    drawOverlay(G);
    if (G.state !== 'playing') drawLogo();
    drawButtons(G);
  }

  return { setup, whenReady, adapt, draw, layout, buttons, toDesign, toClient, slotAt, slotCenter, emptySlotAt };
})();
