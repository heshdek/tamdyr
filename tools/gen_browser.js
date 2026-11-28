// gen_browser.js — генератор реалистичных PNG для Tamdyr. Запускается в браузере (см. gen_assets.js).
// Всё рисуется кодом: шум, карты высот, освещение по нормалям, трещины, сажа.
(function () {
  const TAU = Math.PI * 2;

  // ---------- шум и математика ----------
  const H32 = (x, y, s) => {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  function vn(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = H32(xi, yi, s), b = H32(xi + 1, yi, s), c = H32(xi, yi + 1, s), d = H32(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, o) {
    let f = 0, a = 0.5, n = 0;
    for (let i = 0; i < o; i++) { f += a * vn(x, y, s + i * 17); n += a; x *= 2; y *= 2; a *= 0.5; }
    return f / n;
  }
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  const mixc = (c1, c2, t) => [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function ramp(st, v) {
    if (v <= st[0][0]) return st[0][1].slice();
    for (let i = 1; i < st.length; i++) {
      if (v <= st[i][0]) {
        const a = st[i - 1], b = st[i];
        return mixc(a[1], b[1], (v - a[0]) / (b[0] - a[0]));
      }
    }
    return st[st.length - 1][1].slice();
  }

  // Мягкая тень под спрайтом: силуэт, размытый и сдвинутый.
  function withShadow(tmp, N, dx, dy, blur, alpha) {
    const cv = mk(N, N), cx = cv.getContext('2d');
    const sh = mk(N, N), sx = sh.getContext('2d');
    sx.drawImage(tmp, 0, 0);
    sx.globalCompositeOperation = 'source-in';
    sx.fillStyle = 'rgb(20,8,2)';
    sx.fillRect(0, 0, N, N);
    cx.filter = 'blur(' + blur + 'px)';
    cx.globalAlpha = alpha;
    cx.drawImage(sh, dx, dy);
    cx.filter = 'none';
    cx.globalAlpha = 1;
    cx.drawImage(tmp, 0, 0);
    return cv;
  }

  // ---------- ЧУРЕК ----------
  // stage: 1 сырой, 2 пузыри, 3 золотистый, 4 готов, 5 сгоревший. Диаметр = 0.88 от размера картинки.
  function bread(stage) {
    const N = 384, C = N / 2, R = N * 0.44;
    const rand = rng(500 + stage * 131);

    // впадинки goçak — кольцами от края к центру
    const dim = [];
    const ring = (rr, n, rad, off) => {
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + off; dim.push([Math.cos(a) * rr, Math.sin(a) * rr, rad]); }
    };
    ring(0.70 * R, 28, 0.036 * R, 0);
    ring(0.54 * R, 20, 0.034 * R, 0.1);
    ring(0.37 * R, 13, 0.032 * R, 0.3);
    ring(0.19 * R, 6, 0.03 * R, 0);
    dim.push([0, 0, 0.035 * R]);

    // пузыри
    const nb = [0, 9, 14, 18, 12][stage - 1];
    const bub = [];
    for (let i = 0; i < nb; i++) {
      const a = rand() * TAU, d = Math.sqrt(rand()) * 0.75 * R;
      bub.push([Math.cos(a) * d, Math.sin(a) * d, (0.05 + 0.07 * rand()) * R, 5 + 7 * rand()]);
    }

    const hf = new Float32Array(N * N), dd = new Float32Array(N * N), bb = new Float32Array(N * N);
    const al = new Float32Array(N * N), rrA = new Float32Array(N * N);
    const rimH = [3, 4, 9, 10, 9][stage - 1];

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const dx = x - C, dy = y - C, ang = Math.atan2(dy, dx), i = y * N + x;
        const edge = 1 + 0.05 * (fbm(Math.cos(ang) * 1.5 + 7, Math.sin(ang) * 1.5 + 7, 3, 3) - 0.5);
        const rr = Math.hypot(dx, dy) / R / edge;
        rrA[i] = rr;
        al[i] = clamp((1 - rr) / 0.012);
        if (al[i] <= 0) continue;
        let h = 5 * (1 - rr * rr) + rimH * Math.exp(-Math.pow((rr - 0.9) / 0.07, 2)) - 8 * sstep(0.93, 1.0, rr);
        h += 1.8 * (fbm(x * 0.05, y * 0.05, 7, 4) - 0.5) + 0.6 * (vn(x * 0.35, y * 0.35, 9) - 0.5);
        let d = 0;
        for (const q of dim) {
          const e = ((dx - q[0]) ** 2 + (dy - q[1]) ** 2) / (q[2] * q[2]);
          if (e < 9) d += Math.exp(-e);
        }
        d = Math.min(d, 1.2);
        h -= 2.2 * d;
        dd[i] = d;
        let bs = 0;
        for (const q of bub) {
          const e = ((dx - q[0]) ** 2 + (dy - q[1]) ** 2) / (q[2] * q[2]);
          if (e < 9) { const gg = Math.exp(-e); h += q[3] * gg; bs += gg; }
        }
        hf[i] = h;
        bb[i] = Math.min(bs, 1);
      }
    }

    const base = [0.0, 0.1, 0.3, 0.5, 1.12][stage - 1];
    const RAMP = [[0, [245, 236, 212]], [0.2, [238, 210, 150]], [0.5, [216, 162, 76]], [0.75, [160, 92, 38]], [0.95, [88, 46, 19]], [1.2, [26, 15, 9]]];
    const specAmt = [0.14, 0.1, 0.22, 0.16, 0.03][stage - 1];
    const out = new ImageData(N, N), o = out.data;
    let lx = -0.55, ly = -0.65, lz = 0.55;
    const ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll; lz /= ll;
    let hx = lx, hy = ly, hz = lz + 1;
    const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;

    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const i = y * N + x;
        if (al[i] <= 0) continue;
        const rr = rrA[i];
        const m = fbm(x * 0.018, y * 0.018, 21, 4) - 0.5;
        const fr = vn(x * 0.22, y * 0.22, 23);
        let b = base + m * (stage >= 3 ? 0.5 : 0.25);
        if (stage === 2) b += bb[i] * 0.06;
        else if (stage >= 3) b += bb[i] * 0.26;
        if (stage >= 3) b += sstep(0.8, 0.97, rr) * 0.14;
        b += (hf[i] / 12) * 0.1;
        if (stage === 4) b += sstep(0.62, 0.74, fbm(x * 0.03, y * 0.03, 29, 4)) * 0.2;
        if (stage === 5) b += sstep(0.5, 0.7, fbm(x * 0.03, y * 0.03, 29, 4)) * 0.3;
        if (stage >= 3 && fr > 0.9) b += 0.08;
        b = clamp(b, 0, 1.2);
        let c = ramp(RAMP, b);

        if (stage <= 2) {                       // мука: светлее в ямках и пятнами
          const fl = (fr > 0.82 ? 0.5 : 0) + 0.35 * dd[i];
          c = mixc(c, [250, 246, 236], clamp(fl) * 0.5);
        }
        if (stage === 2) c = mixc(c, [250, 240, 215], bb[i] * 0.5); // светлые пятна от пузырей
        if (stage === 5 && vn(x * 0.5, y * 0.5, 31) > 0.9) c = mixc(c, [92, 90, 86], 0.5);

        const gx = (hf[i + 1] - hf[i - 1]) * 0.5, gy = (hf[i + N] - hf[i - N]) * 0.5;
        let nx = -gx * 1.7, ny = -gy * 1.7, nz = 1;
        const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        const diff = clamp(nx * lx + ny * ly + nz * lz);
        const shade = 0.48 + 0.8 * diff;
        const ao = (1 - 0.18 * dd[i]) * (1 - 0.35 * sstep(0.86, 1, rr));
        const spec = Math.pow(clamp(nx * hx + ny * hy + nz * hz), 26) * specAmt * 255;
        const p = i * 4;
        o[p] = c[0] * shade * ao + spec;
        o[p + 1] = c[1] * shade * ao + spec;
        o[p + 2] = c[2] * shade * ao + spec * 0.95;
        o[p + 3] = al[i] * 255;
      }
    }
    const tmp = mk(N, N);
    tmp.getContext('2d').putImageData(out, 0, 0);
    return withShadow(tmp, N, 5, 8, 5, 0.5);
  }

  // ---------- ТЕСТО ----------
  function dough() {
    const N = 256, C = N / 2, R = N * 0.42;
    const hf = new Float32Array(N * N), al = new Float32Array(N * N), rrA = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const dx = x - C, dy = y - C, ang = Math.atan2(dy, dx), i = y * N + x;
        const edge = 1 + 0.09 * (fbm(Math.cos(ang) * 1.3 + 4, Math.sin(ang) * 1.3 + 4, 3, 3) - 0.5);
        const rr = Math.hypot(dx, dy) / R / edge;
        rrA[i] = rr;
        al[i] = clamp((1 - rr) / 0.014);
        if (al[i] <= 0) continue;
        let h = R * 0.85 * Math.sqrt(Math.max(0, 1 - rr * rr));
        h += 7 * (fbm(x * 0.02, y * 0.02, 5, 4) - 0.5) + 1.2 * (vn(x * 0.3, y * 0.3, 7) - 0.5);
        // складка теста
        const cx = x - (C - 10), cy = y - (C + 30);
        const dist = Math.abs(Math.hypot(cx, cy) - R * 0.55);
        h -= 7 * Math.exp(-Math.pow(dist / 3.5, 2)) * sstep(0.9, 0.4, rr) * (cy > -10 ? 1 : 0.2);
        hf[i] = h;
      }
    }
    const out = new ImageData(N, N), o = out.data;
    let lx = -0.5, ly = -0.65, lz = 0.58;
    const ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll; lz /= ll;
    let hx = lx, hy = ly, hz = lz + 1;
    const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const i = y * N + x;
        if (al[i] <= 0) continue;
        const gx = (hf[i + 1] - hf[i - 1]) * 0.5, gy = (hf[i + N] - hf[i - N]) * 0.5;
        let nx = -gx * 0.9, ny = -gy * 0.9, nz = 1;
        const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        const diff = clamp(nx * lx + ny * ly + nz * lz);
        const wrap = 0.55 + 0.6 * diff + 0.18 * (1 - diff);       // подповерхностное рассеяние: тени тёплые
        let c = [244, 232, 202];
        c = mixc(c, [226, 200, 160], (1 - diff) * 0.5);
        const flour = clamp((vn(x * 0.7, y * 0.7, 41) - 0.78) * 4) * (0.5 + 0.8 * sstep(-0.2, 0.9, (x - C + y - C) / R));
        c = mixc(c, [253, 251, 246], flour * 0.7);
        const spec = Math.pow(clamp(nx * hx + ny * hy + nz * hz), 30) * 0.3 * 255;
        const ao = 1 - 0.4 * sstep(0.78, 1.0, rrA[i]);
        const p = i * 4;
        o[p] = c[0] * wrap * ao + spec;
        o[p + 1] = c[1] * wrap * ao + spec;
        o[p + 2] = c[2] * wrap * ao + spec;
        o[p + 3] = al[i] * 255;
      }
    }
    const tmp = mk(N, N);
    tmp.getContext('2d').putImageData(out, 0, 0);
    return withShadow(tmp, N, 4, 8, 5, 0.45);
  }

  // ---------- ТАМДЫР ----------
  // Константы совпадают с render.js (TAM_SPR): 800x840, горловина в (400,130), rx 357, ry 82, низ 780.
  function tamdyr() {
    const W = 800, H = 840, MX = 400, MY = 130, RX = 357, RY = 82, BY = 780;
    const hw = t => { t = clamp(t); return RX - 100 * Math.pow(t, 2.2) + 14 * Math.sin(Math.PI * t); };

    // 1. глина по пикселям: цилиндрическое освещение, шум, сажа
    const clay = mk(W, H), cg = clay.getContext('2d');
    const id = cg.createImageData(W, H), d = id.data;
    for (let y = 0; y < H; y++) {
      const t = (y - MY) / (BY - MY);
      const w_ = y <= MY ? RX : hw(t);
      const sootRow = y <= MY ? 0.3 : 1 - sstep(0, 0.5, t);
      const dirt = sstep(0.82, 1.05, t);
      for (let x = 0; x < W; x++) {
        const nx = clamp((x - MX) / w_, -1, 1);
        const fine = fbm(x * 0.03, y * 0.03, 5, 5);
        const large = fbm(x * 0.005, y * 0.005, 11, 4);
        const mid = fbm(x * 0.012, y * 0.02, 13, 4);
        const coil = Math.sin((y + 22 * fbm(x * 0.008, y * 0.008, 3, 3)) / 30 * TAU);
        const bump = (fine - 0.5) * 0.45 + coil * 0.06;
        const nxp = clamp(nx + bump * 0.35, -1, 1);
        const dif = clamp(-0.62 * nxp + 0.64 * Math.sqrt(1 - nxp * nxp) + 0.1);
        const shade = 0.26 + 0.98 * dif;
        let col = [mix(140, 200, large), mix(80, 128, large), mix(48, 82, large)];
        col = mixc(col, [206, 156, 108], sstep(0.55, 0.8, mid) * 0.22);
        const sm = sootRow * (0.45 + 0.9 * (fbm(x * 0.018, y * 0.0035, 8, 4) - 0.3));
        col = mixc(col, [26, 19, 16], clamp(sm * 1.5) * 0.9);
        col = mixc(col, [78, 52, 34], dirt * 0.5 * (0.5 + fine));
        const grain = (vn(x * 0.9, y * 0.9, 17) - 0.5) * 16;
        const p = (y * W + x) * 4;
        d[p] = col[0] * shade + grain;
        d[p + 1] = col[1] * shade + grain;
        d[p + 2] = col[2] * shade + grain;
        d[p + 3] = 255;
      }
    }
    cg.putImageData(id, 0, 0);

    const cv = mk(W, H), g = cv.getContext('2d');
    const bodyPath = ctx => {
      ctx.beginPath();
      ctx.moveTo(MX - RX, MY);
      for (let y = MY; y <= BY; y += 6) ctx.lineTo(MX - hw((y - MY) / (BY - MY)), y);
      const h1 = hw(1);
      for (let x = -h1; x <= h1; x += 6) ctx.lineTo(MX + x, BY + 58 * Math.sqrt(Math.max(0, 1 - (x / h1) ** 2)));
      for (let y = BY; y >= MY; y -= 6) ctx.lineTo(MX + hw((y - MY) / (BY - MY)), y);
      ctx.closePath();
    };
    g.save(); bodyPath(g); g.clip(); g.drawImage(clay, 0, 0); g.restore();
    g.save(); g.beginPath(); g.ellipse(MX, MY, RX, RY, 0, 0, TAU); g.clip(); g.drawImage(clay, 0, 0); g.restore();

    // 2. затемнение к земле и боковые тени
    g.save(); bodyPath(g); g.clip();
    let gr = g.createLinearGradient(0, 640, 0, 840);
    gr.addColorStop(0, 'rgba(20,10,4,0)'); gr.addColorStop(1, 'rgba(20,10,4,0.6)');
    g.fillStyle = gr; g.fillRect(0, 640, W, 200);
    gr = g.createLinearGradient(MX - RX, 0, MX + RX, 0);
    gr.addColorStop(0, 'rgba(255,150,80,0.10)'); gr.addColorStop(0.2, 'rgba(255,150,80,0)');
    gr.addColorStop(0.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(10,4,2,0.38)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.restore();

    // 3. трещины в стенках
    const cr = mk(W, H), cc = cr.getContext('2d'), R3 = rng(2024);
    cc.strokeStyle = 'rgba(22,10,4,0.92)'; cc.lineCap = 'round';
    function crack(x, y, a, len, w, depth) {
      let px = x, py = y;
      for (let s = 0; s < len; s += 5) {
        a += (R3() - 0.5) * 0.55;
        const nx = px + Math.cos(a) * 5, ny = py + Math.sin(a) * 5;
        cc.lineWidth = Math.max(0.6, w * (1 - (s / len) * 0.8));
        cc.beginPath(); cc.moveTo(px, py); cc.lineTo(nx, ny); cc.stroke();
        px = nx; py = ny;
        if (depth < 2 && R3() < 0.018) crack(px, py, a + (R3() < 0.5 ? -1 : 1) * (0.6 + R3() * 0.6), (len - s) * 0.5, w * 0.7, depth + 1);
      }
    }
    for (let i = 0; i < 9; i++) {
      const t = 0.12 + R3() * 0.7;
      crack(MX + (R3() * 2 - 1) * hw(t) * 0.85, MY + t * (BY - MY), Math.PI / 2 + (R3() - 0.5) * 0.9, 110 + R3() * 220, 4 + R3() * 3, 0);
    }
    for (let i = 0; i < 4; i++) crack(MX + (R3() * 2 - 1) * (RX - 70), MY + RY * 0.7, Math.PI / 2 + (R3() - 0.5) * 0.7, 90 + R3() * 120, 3, 0);
    for (let i = 0; i < 12; i++) {
      const t = 0.1 + R3() * 0.85;
      crack(MX + (R3() * 2 - 1) * hw(t) * 0.9, MY + t * (BY - MY), R3() * TAU, 18 + R3() * 40, 1.6, 2);
    }
    g.save(); bodyPath(g); g.clip();
    g.filter = 'blur(1.4px)'; g.globalAlpha = 0.55; g.drawImage(cr, 0, 0);
    g.filter = 'none'; g.globalAlpha = 0.9; g.drawImage(cr, 0, 0);
    g.restore();

    // 4. горловина: толстый обод и тёмное нутро (угли рисует игра, чтобы мерцали)
    g.save();
    g.beginPath(); g.ellipse(MX, MY, RX, RY, 0, 0, TAU); g.ellipse(MX, MY + 4, RX - 38, RY - 17, 0, 0, TAU);
    g.clip('evenodd');
    gr = g.createLinearGradient(MX - RX, MY - RY, MX + RX, MY + RY);
    gr.addColorStop(0, 'rgba(255,225,190,0.20)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.filter = 'blur(7px)'; g.strokeStyle = 'rgba(12,6,3,0.75)'; g.lineWidth = 18;
    g.beginPath(); g.ellipse(MX, MY + 4, RX - 38, RY - 17, 0, 0, TAU); g.stroke();   // копоть на кромке
    g.filter = 'none';
    g.restore();

    g.save();
    g.beginPath(); g.ellipse(MX, MY + 4, RX - 38, RY - 17, 0, 0, TAU); g.clip();
    gr = g.createRadialGradient(MX, MY + 40, 10, MX, MY + 20, RX - 30);
    gr.addColorStop(0, 'rgb(64,26,12)'); gr.addColorStop(0.6, 'rgb(26,11,5)'); gr.addColorStop(1, 'rgb(8,4,2)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.restore();

    g.lineWidth = 3; g.strokeStyle = 'rgba(255,225,190,0.28)';
    g.beginPath(); g.ellipse(MX, MY, RX - 2, RY - 2, 0, Math.PI * 1.08, Math.PI * 1.95); g.stroke();   // блик на верхней кромке
    g.lineWidth = 4; g.strokeStyle = 'rgba(8,3,1,0.85)';
    g.beginPath(); g.ellipse(MX, MY + 4, RX - 38, RY - 17, 0, 0, TAU); g.stroke();
    return cv;
  }

  // ---------- ФОН: дворик на закате ----------
  function bg(portrait) {
    const W = portrait ? 720 : 1200, H = portrait ? 1200 : 720;
    const wallY = (portrait ? 300 / 800 : 170 / 480) * H;
    const groundY = (portrait ? 640 / 800 : 416 / 480) * H;
    const gStart = groundY - 45;

    // небо
    const sky = mk(W, H), sg = sky.getContext('2d');
    const si = sg.createImageData(W, H), sd = si.data;
    const SR = [[0, [40, 38, 86]], [0.4, [118, 70, 122]], [0.72, [212, 110, 102]], [1, [250, 172, 102]]];
    const sunX = W * 0.2, sunY = wallY * 0.97;
    for (let y = 0; y < H; y++) {
      const t = clamp(y / wallY);
      for (let x = 0; x < W; x++) {
        let c = ramp(SR, t);
        const d2 = (x - sunX) ** 2 + ((y - sunY) * 1.6) ** 2;
        const glow = Math.exp(-d2 / (2 * (W * 0.3) ** 2));
        c = mixc(c, [255, 200, 120], glow * 0.65);
        let cl = sstep(0.5, 0.78, fbm(x * 0.0032 + 3, y * 0.012, 41, 5));
        cl *= clamp(0.6 + 0.8 * fbm(x * 0.0015, y * 0.02, 44, 3));
        const cloudCol = mixc([140, 86, 128], [255, 196, 140], clamp(t * 1.1 + glow * 0.5));
        c = mixc(c, cloudCol, clamp(cl * 0.7));
        const p = (y * W + x) * 4;
        sd[p] = c[0]; sd[p + 1] = c[1]; sd[p + 2] = c[2]; sd[p + 3] = 255;
      }
    }
    sg.putImageData(si, 0, 0);

    // дальние холмы и деревья за дувалом
    const r2 = rng(77);
    sg.fillStyle = 'rgba(78,54,90,0.6)';
    sg.beginPath(); sg.moveTo(0, wallY + 20);
    for (let x = 0; x <= W; x += 6) sg.lineTo(x, wallY - 30 - 45 * fbm(x * 0.004, 0.5, 81, 3));
    sg.lineTo(W, wallY + 20); sg.closePath(); sg.fill();
    const nT = portrait ? 7 : 12;
    for (let i = 0; i < nT; i++) {
      const x = r2() * W;
      const gr = sg.createLinearGradient(x - 30, 0, x + 30, 0);
      gr.addColorStop(0, 'rgb(104,72,70)'); gr.addColorStop(1, 'rgb(26,30,38)');
      sg.fillStyle = gr;
      if (true) {                    // тополь
        const h = 130 + r2() * 110, w = 16 + r2() * 10;
        for (let k = 0; k < 26; k++) {
          const yy = wallY + 10 - k * (h / 26);
          const ww = w * (0.35 + 0.65 * Math.sin(Math.PI * (k / 26) * 0.95 + 0.3)) * (0.8 + 0.4 * r2());
          sg.beginPath(); sg.ellipse(x + (r2() - 0.5) * 4, yy, ww, (h / 26) * 1.4, 0, 0, TAU); sg.fill();
        }
      } else {                     // раскидистое дерево
        const cy = wallY - 40 - r2() * 40, rad = 34 + r2() * 30;
        for (let k = 0; k < 9; k++) {
          sg.beginPath();
          sg.arc(x + (r2() - 0.5) * rad * 1.8, cy + (r2() - 0.5) * rad * 0.8, rad * (0.5 + 0.5 * r2()), 0, TAU);
          sg.fill();
        }
        sg.fillRect(x - 4, cy, 8, wallY - cy + 10);
      }
    }
    const haze = sg.createLinearGradient(0, wallY - 120, 0, wallY + 10);
    haze.addColorStop(0, 'rgba(240,160,110,0)'); haze.addColorStop(1, 'rgba(240,160,110,0.35)');
    sg.fillStyle = haze; sg.fillRect(0, wallY - 120, W, 140);

    // дувал и земля по пикселям
    const wl = mk(W, H), wg = wl.getContext('2d');
    const wi = wg.createImageData(W, H), wd = wi.data;
    const bw = W * 0.085, bh = bw * 0.46;
    const vh = gStart - wallY;
    for (let y = Math.floor(wallY - 14); y < H; y++) {
      for (let x = 0; x < W; x++) {
        const top = wallY + 8 * (fbm(x * 0.02, 3.3, 66, 3) - 0.5) * 2;
        if (y < top) continue;
        const gBound = gStart + 6 * (fbm(x * 0.03, 9.1, 67, 3) - 0.5);
        let c, light;
        if (y < gBound) {
          const v = y - top;
          const patch = fbm(x * 0.004, y * 0.004, 61, 5);
          const trow = fbm(x * 0.003, y * 0.02, 62, 4);
          const bump = fbm(x * 0.05, y * 0.05, 63, 3), bx = fbm(x * 0.05 + 0.5, y * 0.05 + 0.5, 63, 3);
          c = [mix(198, 214, patch), mix(144, 160, patch), mix(102, 114, patch)];
          const tr = (trow - 0.5) * 14;
          c = [c[0] + tr, c[1] + tr, c[2] + tr * 0.8];
          const row = Math.floor(y / bh), xs = (x + (row & 1) * bw / 2) % bw, ys = y % bh;
          const seam = Math.max(1 - sstep(0, 2.4, xs), 1 - sstep(0, 2.4, bw - xs), 1 - sstep(0, 2.4, ys));
          const vis = seam * sstep(0.5, 0.66, fbm(x * 0.006, y * 0.006, 64, 3));
          c = c.map(k => k * (1 - 0.22 * vis));
          const sp = sstep(0.7, 0.73, fbm(x * 0.008, y * 0.008, 65, 4));
          c = mixc(c, [168, 116, 80], sp * 0.7);
          light = (1.08 - 0.38 * (x / W)) * (0.66 + 0.34 * sstep(0, vh * 0.7, v)) * (1 + (bump - bx) * 0.45 + (vn(x * 0.5, y * 0.5, 68) - 0.5) * 0.05);
          if (v < 16) { light *= 0.82; if (v < 3) light *= 1.15; }       // глиняный козырёк дувала
          light *= 1 - 0.28 * sstep(vh - 60, vh, v);
        } else {
          const g0 = y - gBound;
          const fine = fbm(x * 0.05, y * 0.05, 71, 4), coarse = fbm(x * 0.01, y * 0.01, 72, 4), ln = fbm(x * 0.003, y * 0.02, 73, 3);
          c = [mix(160, 196, coarse), mix(120, 150, coarse), mix(78, 100, coarse)];
          const gk = (0.88 + 0.24 * fine) * (0.94 + 0.12 * ln);
          const gn = (vn(x * 0.8, y * 0.8, 74) - 0.5) * 14;
          c = [c[0] * gk + gn, c[1] * gk + gn, c[2] * gk + gn];
          light = (1.05 - 0.3 * (x / W)) * (1 - 0.35 * (1 - sstep(0, 50, g0))) * (1 - 0.25 * ((y - gStart) / (H - gStart)));
        }
        const p = (y * W + x) * 4;
        wd[p] = c[0] * light; wd[p + 1] = c[1] * light; wd[p + 2] = c[2] * light; wd[p + 3] = 255;
      }
    }
    wg.putImageData(wi, 0, 0);

    // сборка
    const cv = mk(W, H), g = cv.getContext('2d');
    g.drawImage(sky, 0, 0);
    g.drawImage(wl, 0, 0);

    // галька на земле
    const r3 = rng(311);
    for (let i = 0; i < (portrait ? 150 : 200); i++) {
      const x = r3() * W, y = gStart + 12 + r3() * (H - gStart - 12), s = 1.5 + r3() * 3.5;
      g.fillStyle = 'rgba(104,80,54,0.7)';
      g.beginPath(); g.ellipse(x, y, s, s * 0.6, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(232,202,160,0.45)';
      g.beginPath(); g.ellipse(x - s * 0.3, y - s * 0.25, s * 0.45, s * 0.25, 0, 0, TAU); g.fill();
    }
    // сухая трава у основания стены
    g.lineCap = 'round';
    for (let x = 0; x < W; x += 9 + r3() * 8) {
      const n = 3 + Math.floor(r3() * 4);
      for (let k = 0; k < n; k++) {
        const h = 14 + r3() * 26, lean = (r3() - 0.5) * 22;
        g.strokeStyle = 'rgba(' + (120 + r3() * 40) + ',' + (104 + r3() * 30) + ',60,0.85)';
        g.lineWidth = 1 + r3() * 1.2;
        g.beginPath(); g.moveTo(x + k * 2, gStart + 6);
        g.quadraticCurveTo(x + k * 2 + lean * 0.4, gStart - h * 0.6, x + k * 2 + lean, gStart - h);
        g.stroke();
      }
    }

    // тень от навеса: полосы камыша, размытый край
    g.save();
    g.filter = 'blur(12px)';
    g.fillStyle = 'rgba(24,10,8,0.40)';
    g.beginPath();
    g.moveTo(-30, wallY - 20); g.lineTo(W * 0.82, wallY - 20); g.lineTo(W * 0.64, wallY + 140); g.lineTo(-30, wallY + 200);
    g.closePath(); g.fill();
    g.restore();
    g.save();
    g.beginPath();
    g.moveTo(0, wallY); g.lineTo(W * 0.8, wallY); g.lineTo(W * 0.63, wallY + 130); g.lineTo(0, wallY + 190);
    g.closePath(); g.clip();
    g.strokeStyle = 'rgba(20,8,4,0.10)'; g.lineWidth = 3;
    for (let x = 6; x < W; x += 14) { g.beginPath(); g.moveTo(x, wallY); g.lineTo(x, wallY + 220); g.stroke(); }
    g.restore();

    // вечерний свет и виньетка
    g.save();
    g.globalCompositeOperation = 'soft-light';
    const warm = g.createLinearGradient(0, 0, 0, H);
    warm.addColorStop(0, 'rgba(120,80,160,0.25)'); warm.addColorStop(0.5, 'rgba(255,170,90,0.45)'); warm.addColorStop(1, 'rgba(255,150,70,0.35)');
    g.fillStyle = warm; g.fillRect(0, 0, W, H);
    g.restore();
    const vig = g.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.4, W / 2, H * 0.5, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(15,6,2,0)'); vig.addColorStop(1, 'rgba(15,6,2,0.5)');
    g.fillStyle = vig; g.fillRect(0, 0, W, H);
    return cv;
  }

  // ---------- ЛОГОТИП bugra (запасной, если нет своего) ----------
  function logo() {
    const W = 432, H = 392;
    const cv = mk(W, H), g = cv.getContext('2d');
    function rr(x, y, w, h, r) {
      g.beginPath(); g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    }
    rr(14, 14, W - 28, H - 28, 40);
    let gr = g.createRadialGradient(W / 2, H * 0.35, 20, W / 2, H / 2, 260);
    gr.addColorStop(0, 'rgb(74,44,24)'); gr.addColorStop(1, 'rgb(26,14,8)');
    g.fillStyle = gr; g.fill();
    gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#f6d78a'); gr.addColorStop(0.5, '#b9852e'); gr.addColorStop(1, '#f0cd7c');
    g.lineWidth = 9; g.strokeStyle = gr; g.stroke();
    rr(30, 30, W - 60, H - 60, 28); g.lineWidth = 2.5; g.strokeStyle = 'rgba(246,215,138,0.6)'; g.stroke();

    // орнамент гёль
    const oct = (cx, cy, r, rot) => {
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + rot; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      g.closePath();
    };
    oct(W / 2, 130, 74, Math.PI / 8);
    g.fillStyle = 'rgb(146,30,26)'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#e8bd62'; g.stroke();
    oct(W / 2, 130, 50, 0);
    g.fillStyle = 'rgb(40,18,12)'; g.fill(); g.lineWidth = 3; g.stroke();
    g.fillStyle = '#e8bd62';
    g.beginPath(); g.moveTo(W / 2, 100); g.lineTo(W / 2 + 22, 130); g.lineTo(W / 2, 160); g.lineTo(W / 2 - 22, 130); g.closePath(); g.fill();
    g.fillStyle = 'rgb(146,30,26)';
    g.beginPath(); g.arc(W / 2, 130, 8, 0, TAU); g.fill();

    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = 'bold 112px Georgia, serif';
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 8; g.shadowOffsetY = 4;
    gr = g.createLinearGradient(0, 240, 0, 320);
    gr.addColorStop(0, '#fbe6a6'); gr.addColorStop(1, '#c08a30');
    g.fillStyle = gr;
    g.fillText('bugra', W / 2, 308);
    return cv;
  }


  // ================== 3D-СЦЕНА: тамдыр сверху (трассировка лучей по SDF) ==================
  const H3 = (x, y, z, s) => {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1103515245) + Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  function vn3(x, y, z, s) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let xf = x - xi, yf = y - yi, zf = z - zi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
    const l = (a, b, t) => a + (b - a) * t;
    const c000 = H3(xi, yi, zi, s), c100 = H3(xi + 1, yi, zi, s), c010 = H3(xi, yi + 1, zi, s), c110 = H3(xi + 1, yi + 1, zi, s);
    const c001 = H3(xi, yi, zi + 1, s), c101 = H3(xi + 1, yi, zi + 1, s), c011 = H3(xi, yi + 1, zi + 1, s), c111 = H3(xi + 1, yi + 1, zi + 1, s);
    return l(l(l(c000, c100, xf), l(c010, c110, xf), yf), l(l(c001, c101, xf), l(c011, c111, xf), yf), zf);
  }
  function fbm3(x, y, z, s, o) {
    let f = 0, a = 0.5, n = 0;
    for (let i = 0; i < o; i++) { f += a * vn3(x, y, z, s + i * 13); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
    return f / n;
  }
  // край ячейки Вороного: маленькое значение = трещина
  function worleyEdge(u, v, s) {
    const xi = Math.floor(u), yi = Math.floor(v);
    let f1 = 9, f2 = 9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy;
      const px = cx + H32(cx, cy, s), py = cy + H32(cx, cy, s + 7);
      const d = Math.hypot(px - u, py - v);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return f2 - f1;
  }
  function smin(a, b, k) { const h = clamp(0.5 + 0.5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); }
  function smax(a, b, k) { return -smin(-a, -b, k); }

  // Геометрия (y вверх, горловина на y=0, внутренний радиус 1)
  const T3 = {
    MOUTH: 1.0, LIP: 1.32, FLOOR: -1.6, BASE: -2.0, SLOPE_IN: 0.21,
    rIn: y => 1.0 - 0.21 * (-Math.min(0, y)),
    rOut: y => 1.32 + 0.72 * Math.sin(clamp(-y / 2.0) * Math.PI * 0.62),
    slopeOut: y => 0.72 * Math.PI * 0.62 / 2.0 * Math.cos(clamp(-y / 2.0) * Math.PI * 0.62)
  };
  // Позиции лепёшек на внутренней стенке: [y, азимут°]
  const SLOTS3 = [[-0.37, 38], [-0.37, 90], [-0.37, 142], [-1.03, 20], [-1.03, 90], [-1.03, 160]];
  const BREAD_R3 = 0.305;
  const FIRE3 = [0, -1.48, 0];

  function sdf3(x, y, z) {
    const q = Math.hypot(x, z);
    const yo = Math.min(0, Math.max(T3.BASE, y));
    const so = T3.slopeOut(yo);
    const dOut = (q - T3.rOut(yo)) / Math.sqrt(1 + so * so);
    let solid = smax(dOut, y, 0.07);
    const dWall = (q - T3.rIn(y)) / Math.sqrt(1 + T3.SLOPE_IN * T3.SLOPE_IN);
    const dCav = smax(dWall, T3.FLOOR - y, 0.05);
    solid = smax(solid, -dCav, 0.06);
    return Math.min(solid, y - T3.BASE);
  }

  function makeCam(W, H, o) {
    const e = o.elev * Math.PI / 180;
    const T = o.target;
    const C = [T[0], T[1] + o.dist * Math.sin(e), T[2] - o.dist * Math.cos(e)];
    let f = [T[0] - C[0], T[1] - C[1], T[2] - C[2]];
    const fl = Math.hypot(f[0], f[1], f[2]); f = f.map(v => v / fl);
    let r = [f[2], 0, -f[0]];
    const rl = Math.hypot(r[0], r[1], r[2]); r = r.map(v => v / rl);
    const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    const tanf = Math.tan(o.fovy * Math.PI / 360);
    const cam = { W, H, C, f, r, u, tanf, shift: 0 };
    cam.project = P => {
      const v = [P[0] - C[0], P[1] - C[1], P[2] - C[2]];
      const zf = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
      const sx = (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / zf;
      const sy = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / zf - cam.shift;
      return [W / 2 + sx * (H / 2) / tanf, H / 2 - sy * (H / 2) / tanf];
    };
    cam.ray = (px, py) => {
      const sx = (px - W / 2) / (H / 2) * tanf;
      const sy = (H / 2 - py) / (H / 2) * tanf + cam.shift;
      const d = [f[0] + r[0] * sx + u[0] * sy, f[1] + r[1] * sx + u[1] * sy, f[2] + r[2] * sx + u[2] * sy];
      const l = Math.hypot(d[0], d[1], d[2]);
      return [d[0] / l, d[1] / l, d[2] / l];
    };
    // сдвиг объектива: центр горловины в нужный пиксель по вертикали
    const p0 = cam.project([0, 0, 0]);
    cam.shift = (o.mouthPy - p0[1]) / ((H / 2) / tanf);
    return cam;
  }

  function march3(o, d, tmax) {
    let t = 0.05;
    for (let i = 0; i < 480; i++) {
      const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
      const h = sdf3(x, y, z);
      if (h < 0.0003 * t + 0.0002) return t;
      t += h * 0.7;
      if (t > tmax) return -1;
    }
    return t;
  }
  function normal3(x, y, z) {
    const e = 0.0015;
    const a = sdf3(x + e, y - e, z - e), b = sdf3(x - e, y - e, z + e), c = sdf3(x - e, y + e, z - e), d = sdf3(x + e, y + e, z + e);
    let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }
  function softShadow(p, L) {
    let res = 1, t = 0.03;
    for (let i = 0; i < 110; i++) {
      const h = sdf3(p[0] + L[0] * t, p[1] + L[1] * t, p[2] + L[2] * t);
      res = Math.min(res, 9 * h / t);
      t += clamp(h, 0.008, 0.1);
      if (res < 0.002 || t > 6) break;
    }
    return clamp(res);
  }
  function ao3(p, n) {
    let occ = 0, sca = 1;
    for (let i = 1; i <= 5; i++) {
      const h = 0.03 + 0.09 * i;
      const d = sdf3(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h);
      occ += (h - d) * sca;
      sca *= 0.72;
    }
    return clamp(1 - 1.8 * occ);
  }
  const lin = c => Math.pow(c / 255, 2.2);
  const linc = c => [lin(c[0]), lin(c[1]), lin(c[2])];

  // Материал и освещение точки. Возвращает линейный RGB.
  let SUN = [-0.45, 0.8, -0.4];
  { const l = Math.hypot(SUN[0], SUN[1], SUN[2]); SUN = SUN.map(v => v / l); }
  function shade3(p, n, withShadow) {
    const [x, y, z] = p, q = Math.hypot(x, z);
    let alb, emis = [0, 0, 0], interior = false;
    if (y < T3.BASE + 0.012 || (q > 1.97 && y < T3.BASE + 0.05)) { // земля двора
      const big = fbm(x * 0.6 + 9, z * 0.6, 91, 4), mid = fbm(x * 3, z * 3, 92, 3), fine = fbm(x * 25, z * 25, 93, 2);
      alb = mixc([200, 172, 132], [226, 204, 166], big);
      alb = alb.map(c => c * (0.88 + 0.16 * mid + 0.1 * (fine - 0.5)));
      const speck = vn(x * 55, z * 55, 94);
      if (speck > 0.9) alb = mixc(alb, [140, 118, 92], (speck - 0.9) * 8);
    } else if (y <= T3.FLOOR + 0.015 && q < T3.rIn(T3.FLOOR) + 0.03) {  // под: кирпич и угли
      interior = true;
      const bw = 0.2, bh = 0.1, row = Math.floor(z / bh), u = x + (row & 1) * bw / 2;
      const fu = ((u % bw) + bw) % bw, fv = ((z % bh) + bh) % bh;
      const mortar = Math.min(fu, bw - fu, fv * 2, (bh - fv) * 2) < 0.012;
      alb = mortar ? [44, 30, 24] : mixc([120, 62, 38], [92, 48, 30], H32(Math.floor(u / bw), row, 95));
      const ash = fbm(x * 5, z * 5, 96, 3);
      alb = mixc(alb, [70, 64, 60], sstep(0.45, 0.7, ash) * 0.6);
      const coal = sstep(0.5, 0.62, fbm(x * 9 + 1, z * 9, 98, 3)) * (1 - sstep(0.25, 0.6, q));
      alb = mixc(alb, [34, 26, 22], coal * 0.9);
      const ember = sstep(0.6, 0.72, fbm(x * 14 + 3, z * 14, 97, 3)) * coal;
      emis = [1.0 * ember * 1.8, 0.3 * ember * 1.8, 0.05 * ember * 1.8];
    } else if (q < T3.rIn(y) + 0.035 && y < -0.04) {               // внутренняя стенка: копоть
      interior = true;
      const dep = sstep(-0.1, -1.5, y);
      alb = mixc([118, 76, 50], [52, 33, 24], dep);
      const nn = fbm3(x * 4, y * 4, z * 4, 101, 4);
      alb = alb.map(c => c * (0.78 + 0.44 * nn));
      const ang = Math.atan2(z, x);
      const cr = worleyEdge(ang * 1.4 + 0.4 * (vn(ang * 6, y * 6, 102) - 0.5), y * 1.5, 103);
      const crm = sstep(0.5, 0.65, fbm3(x * 1.5, y * 1.5, z * 1.5, 104, 2));
      alb = alb.map(c => c * (1 - 0.18 * crm * (1 - sstep(0.0, 0.025, cr))));
      alb = mixc(alb, [40, 26, 20], sstep(0.55, 0.75, fbm3(x * 2, y * 6, z * 2, 105, 3)) * 0.35);
    } else {                                                      // светлая глина: обод и купол
      const nn = fbm3(x * 2.5, y * 2.5, z * 2.5, 111, 4), fine = vn3(x * 30, y * 30, z * 30, 112);
      alb = mixc([200, 166, 122], [226, 196, 152], nn);
      alb = alb.map(c => c * (0.93 + 0.12 * fine));
      let u, v;
      if (n[1] > 0.6) { u = x * 2.2; v = z * 2.2; }
      else { const ang = Math.atan2(z, x); u = ang * T3.rOut(Math.min(0, y)) * 2.2; v = y * 2.2; }
      const wob = 0.25 * (fbm(u * 1.5, v * 1.5, 113, 3) - 0.5);
      const e1 = worleyEdge(u + wob, v - wob, 114);
      const e2 = worleyEdge(u * 2.6 + wob * 2, v * 2.6, 115);
      const m2 = sstep(0.45, 0.6, fbm(u * 0.7, v * 0.7, 116, 3));
      const crack = Math.max(1 - sstep(0.0, 0.045, e1), (1 - sstep(0.0, 0.04, e2)) * m2 * 0.8);
      alb = mixc(alb, [126, 104, 84], crack * 0.85);
      // копоть на внутренней кромке
      if (y > -0.2) alb = mixc(alb, [70, 52, 40], (1 - sstep(1.0, 1.16, q)) * 0.7);
      // земля прилипла к низу купола
      alb = mixc(alb, [180, 150, 112], sstep(-1.5, -1.95, y) * 0.5);
    }
    const A = linc(alb);
    const ndl = Math.max(0, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]);
    const sh = withShadow && ndl > 0 ? softShadow(p, SUN) : (ndl > 0 ? 1 : 0);
    const ao = ao3(p, n);
    const cav = interior ? 0.18 + 0.82 * sstep(T3.FLOOR, 0.05, y) : 1;
    const sky = 0.5 + 0.5 * n[1];
    const sunC = [1.12, 1.0, 0.82], skyC = [0.4, 0.44, 0.52], gndC = [0.34, 0.27, 0.18];
    let fire = [0, 0, 0];
    if (interior || q < 1.15) {
      const v = [FIRE3[0] - x, FIRE3[1] - y, FIRE3[2] - z];
      const dl = Math.hypot(v[0], v[1], v[2]) || 1;
      const nd = Math.max(0, (n[0] * v[0] + n[1] * v[1] + n[2] * v[2]) / dl);
      const att = 2.4 / (1 + 3.2 * dl * dl);
      fire = [1.0 * att * nd, 0.42 * att * nd, 0.14 * att * nd];
    }
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const amb = (skyC[k] * sky + gndC[k] * (1 - sky) * 0.6) * ao * cav;
      out[k] = A[k] * (sunC[k] * ndl * sh + amb + fire[k]) + emis[k];
    }
    return out;
  }
  const tone = v => 255 * Math.pow(1 - Math.exp(-v * 1.25), 1 / 2.2);

  // Рендер полноэкранной сцены + данные о слотах для игры (в дизайн-координатах).
  function scene(portrait, ss) {
    ss = ss || 1;
    const W = portrait ? 720 : 1200, H = portrait ? 1200 : 720;
    const DES = 1.5;  // пиксели картинки на 1 дизайн-единицу (480x800 / 800x480)
    const opt = portrait
      ? { elev: 64, dist: 4.4, target: [0, -0.55, 0.12], fovy: 52, mouthPy: 440 * DES }
      : { elev: 64, dist: 4.4, target: [0, -0.55, 0.12], fovy: 37, mouthPy: 262 * DES };
    const RW = W * ss, RH = H * ss;
    const cam = makeCam(RW, RH, Object.assign({}, opt, { mouthPy: opt.mouthPy * ss }));
    const cv = mk(RW, RH), g = cv.getContext('2d');
    const img = g.createImageData(RW, RH), d = img.data;
    for (let py = 0; py < RH; py++) {
      for (let px = 0; px < RW; px++) {
        const dir = cam.ray(px + 0.5, py + 0.5);
        const t = march3(cam.C, dir, 30);
        const i = (py * RW + px) * 4;
        let col;
        if (t < 0) col = [0.6, 0.55, 0.45];
        else {
          const p = [cam.C[0] + dir[0] * t, cam.C[1] + dir[1] * t, cam.C[2] + dir[2] * t];
          const n = normal3(p[0], p[1], p[2]);
          col = shade3(p, n, true);
        }
        d[i] = tone(col[0]); d[i + 1] = tone(col[1]); d[i + 2] = tone(col[2]); d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    let outCv = cv;
    if (ss !== 1) {
      outCv = mk(W, H);
      const og = outCv.getContext('2d');
      og.imageSmoothingQuality = 'high';
      og.drawImage(cv, 0, 0, W, H);
    }

    // --- данные для игры ---
    const toDes = P => { const s = cam.project(P); return [s[0] / ss / DES, s[1] / ss / DES]; };
    const slots = SLOTS3.map(([y, deg]) => {
      const a = deg * Math.PI / 180, r = T3.rIn(y);
      const cs = Math.cos(a), sn = Math.sin(a);
      const P = [r * cs, y, r * sn];
      const nIn = [-cs, 0.21, -sn];                 // нормаль стенки внутрь
      const t1 = [sn, 0, -cs];                      // вдоль стенки по горизонтали
      let t2 = [0.21 * cs, 1, 0.21 * sn];           // вверх по стенке
      const l2 = Math.hypot(t2[0], t2[1], t2[2]); t2 = t2.map(v => v / l2);
      const P0 = [P[0] + nIn[0] * 0.03, P[1] + nIn[1] * 0.03, P[2] + nIn[2] * 0.03];
      const c = toDes(P0);
      const p1 = toDes([P0[0] + t1[0] * BREAD_R3, P0[1], P0[2] + t1[2] * BREAD_R3]);
      const p2 = toDes([P0[0] - t2[0] * BREAD_R3, P0[1] - t2[1] * BREAD_R3, P0[2] - t2[2] * BREAD_R3]);
      // освещённость точки (как у стенки, но со светлым тестом)
      const nl = Math.hypot(nIn[0], nIn[1], nIn[2]);
      const nn = nIn.map(v => v / nl);
      const L = shade3(P0, nn, true);
      const A = linc([132, 92, 62]);
      const lum = (L[0] / A[0] * 0.3 + L[1] / A[1] * 0.55 + L[2] / A[2] * 0.15);
      // видна ли точка с камеры
      const dirv = [P0[0] - cam.C[0], P0[1] - cam.C[1], P0[2] - cam.C[2]];
      const dist = Math.hypot(dirv[0], dirv[1], dirv[2]);
      const th = march3(cam.C, dirv.map(v => v / dist), 30);
      return {
        x: +c[0].toFixed(2), y: +c[1].toFixed(2),
        a: +(p1[0] - c[0]).toFixed(3), b: +(p1[1] - c[1]).toFixed(3),
        c: +(p2[0] - c[0]).toFixed(3), d: +(p2[1] - c[1]).toFixed(3),
        light: +clamp(lum / 1.6, 0.25, 1.1).toFixed(3),
        visible: th > dist - 0.06
      };
    });
    const mouth = [];
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * TAU;
      const p = toDes([Math.cos(a) * 0.985, -0.005, Math.sin(a) * 0.985]);
      mouth.push([+p[0].toFixed(1), +p[1].toFixed(1)]);
    }
    const fc = toDes(FIRE3), fr = toDes([0.55, FIRE3[1], 0]), fz = toDes([0, FIRE3[1], 0.55]);
    const fire = { x: +fc[0].toFixed(1), y: +fc[1].toFixed(1), rx: +Math.abs(fr[0] - fc[0]).toFixed(1), ry: +Math.abs(fz[1] - fc[1]).toFixed(1) };
    return { canvas: outCv, view: { slots, mouth, fire } };
  }

  window.gen = {
    bread, dough, tamdyr, logo,
    scene,
    bgPortrait: () => bg(true),
    bgLandscape: () => bg(false),
    png: c => c.toDataURL('image/png')
  };
})();
