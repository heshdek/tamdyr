// ===================================================================
//  Tamdyr — пекарь чурека. Все настройки выпечки — в CONFIG ниже.
// ===================================================================

const CONFIG = {
  version: '19',                     // при выкладке меняй здесь, в version.txt и в ?v= в index.html
  // --- выпечка ---
  bakeTime: 25,                      // сек от прилипания до готовности (20–30)
  stageStarts: [0, 0.25, 0.5, 1.0],  // доли bakeTime: старт стадий 1, 2, 3 и 4 (готово)
  burnAfter: 5,                      // сек после готовности, потом чурек сгорает
  maxBreads: 6,                      // одновременно на стенках тамдыра (не больше 6)

  // --- заказы ---
  maxOrders: 5,                      // очередь заказов (6 лепёшек на стенке, 5 заказов — есть запас, но не скучно)
  orderMin: 6,                       // интервал между заказами, сек
  orderMax: 8,
  orderTimeout: 40,                  // сек на выполнение заказа
  orderUrgent: 10,                   // за сколько сек до конца заказ «торопит» (звук + мигание)

  // --- очки и ошибки ---
  maxMistakes: 3,                    // ошибок до конца игры
  pointsPerBread: 10,                // очки за заказанный чурек
  streakStep: 2,                     // бонус за каждый шаг серии без ошибок
  streakCap: 10,                     // сколько шагов серии идёт в бонус
  freePoints: 5,                     // готовый чурек, который никто не заказал

  // --- графика и звук ---
  loadPngs: true,                    // true — грузить PNG из assets/; false — рисовать всё кодом
  assetPath: 'assets/',
  assets: {
    logo: 'logo.png',
    dough: 'dough.png',
    background_portrait: 'background_portrait.png',
    background_landscape: 'background_landscape.png',
    bread_stage1: 'bread_stage1.png',
    bread_stage2: 'bread_stage2.png',
    bread_stage3: 'bread_stage3.png',
    bread_stage4: 'bread_stage4.png',
    bread_burnt: 'bread_burnt.png'
  },
  volume: 0.5,                       // общая громкость звуков
  musicVolume: 1.0,                  // громкость фоновой музыки (тише звуков действий)

  // --- хранилище (localStorage, с try/catch) ---
  recordKey: 'tamdyr.record',
  soundKey: 'tamdyr.sound',
  musicKey: 'tamdyr.music'
};

const Game = (() => {
  const SLOTS = 6;
  const G = {
    state: 'menu',          // menu | playing | paused | over
    clock: 0,               // реальное время, для анимаций
    time: 0,                // игровое время, только во время игры
    score: 0,
    streak: 0,
    mistakes: 0,
    record: 0,
    newRecord: false,
    showRecord: false,
    breads: new Array(SLOTS).fill(null),
    orders: [],
    nextOrderIn: 1.5,
    nextCrackle: 1,
    doughPulse: 0,
    popups: [],
    shake: 0
  };

  const rand = (a, b) => a + Math.random() * (b - a);

  function loadRecord() {
    try {
      const v = parseInt(localStorage.getItem(CONFIG.recordKey), 10);
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveRecord(v) {
    try { localStorage.setItem(CONFIG.recordKey, String(v)); } catch (e) { /* без хранилища рекорд не сохранится */ }
  }

  // f — доля выпечки (0..1+). Возвращает стадию 1–4.
  function stageOf(f) {
    let s = 1;
    CONFIG.stageStarts.forEach((v, i) => { if (f >= v - 1e-9) s = i + 1; });
    return s;
  }

  function popup(x, y, s, color) {
    G.popups.push({ x, y, text: s, color, age: 0, life: 0.9 });
  }

  function startGame() {
    G.state = 'playing';
    G.time = 0;
    G.score = 0;
    G.streak = 0;
    G.mistakes = 0;
    G.newRecord = false;
    G.showRecord = false;
    G.breads = new Array(SLOTS).fill(null);
    G.orders = [];
    G.nextOrderIn = 1.5;
    G.nextCrackle = 1;
    G.popups = [];
    G.shake = 0;
    Sfx.unlock();
  }

  function endGame() {
    G.state = 'over';
    G.newRecord = G.score > G.record;
    if (G.newRecord) {
      G.record = G.score;
      saveRecord(G.record);
    }
  }

  // Ошибка: сырой чурек, сгоревший, пропущенный заказ.
  function strike(s, x, y) {
    if (G.state !== 'playing') return;
    const L = Render.layout();
    G.mistakes++;
    G.streak = 0;
    G.shake = 0.35;
    popup(x ?? L.tam.cx, y ?? L.tam.mouthY + 20, s, '#ff8a6a');
    Sfx.fail();
    if (G.mistakes >= CONFIG.maxMistakes) endGame();
  }

  function addScore(pts, x, y) {
    G.score += pts;
    popup(x, y - 20, '+' + pts, '#ffe08a');
  }

  // Заказанный чурек: закрывает самый старый заказ.
  function good(x, y) {
    if (G.orders.length) {
      G.orders.shift();
      G.streak++;
      const bonus = Math.min(G.streak - 1, CONFIG.streakCap) * CONFIG.streakStep;
      addScore(CONFIG.pointsPerBread + bonus, x, y);
      Sfx.good();                // заказ выполнен — перезвон
    } else {
      addScore(CONFIG.freePoints, x, y);
      Sfx.take();                // просто сняли — мягкий «хлоп»
    }
  }

  // Прилепить лепёшку. slot — конкретное место на стенке (если тапнули по тамдыру), иначе первое свободное.
  function slap(slot) {
    const L = Render.layout();
    const count = G.breads.filter(Boolean).length;
    const i = slot >= 0 && !G.breads[slot] ? slot : G.breads.indexOf(null);
    if (i < 0 || count >= CONFIG.maxBreads) {
      popup(L.dough.x, L.dough.y - 60, Lang.t('full'), '#ffd98a');
      return;
    }
    G.breads[i] = { t: 0, age: 0, stage: 1, burnt: false, flipped: false, readyFx: false, seed: Math.random() * 1000 };
    G.doughPulse = 1;
    Sfx.slap();
  }

  function tapBread(i) {
    const b = G.breads[i];
    const [x, y] = Render.slotCenter(i);
    if (b.burnt) {               // сгоревший убираем без очков
      G.breads[i] = null;
      Sfx.flip();
      return;
    }
    if (b.stage < 4) {
      // ещё печётся: без штрафа, только подсказка.
      // Второй тап за 1.5 сек — снять сырым: в заказ не идёт, серия сбрасывается.
      if (b.rawTap && G.time - b.rawTap < 1.5) {
        G.breads[i] = null;
        G.streak = 0;
        popup(x, y - 30, Lang.t('raw'), '#ffd0a0');
        Sfx.flip();
        return;
      }
      b.rawTap = G.time;
      const left = Math.max(1, Math.ceil(CONFIG.bakeTime - b.t));
      popup(x, y - 30, Lang.t('notReady', left), '#fff1c8');
      return;
    }
    G.breads[i] = null;          // готовый — снимаем одним тапом
    good(x, y);
  }

  function playTap(x, y) {
    const L = Render.layout();
    const d = L.dough;
    // тесто: шар, доска под ним и подпись — всё считается
    if (Math.abs(x - d.x) <= d.r * 1.45 && y >= d.y - d.r * 1.35 && y <= d.y + d.r + 34) {
      slap(-1);
      return;
    }
    const best = Render.slotAt(G.breads, x, y);
    if (best >= 0) { tapBread(best); return; }
    // тап по свободному месту в тамдыре — лепим туда
    const empty = Render.emptySlotAt(G.breads, x, y);
    if (empty >= 0) slap(empty);
  }

  function action(id) {
    switch (id) {
      case 'start':
      case 'restart':
        startGame();
        break;
      case 'record':
        G.showRecord = !G.showRecord;
        break;
      case 'sound':
        Sfx.toggle();
        break;
      case 'lang':
        Lang.toggle();
        break;
      case 'music':
        Sfx.toggleMusic();
        break;
      case 'pause':
        if (G.state === 'playing') G.state = 'paused';
        break;
      case 'resume':
        if (G.state === 'paused') G.state = 'playing';
        break;
      case 'menu':
        G.state = 'menu';
        G.showRecord = false;
        break;
    }
  }

  function onPointer(cx, cy) {
    Sfx.unlock();
    const p = Render.toDesign(cx, cy);
    const hit = Render.buttons(G).find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (hit) {
      action(hit.id);
      return;
    }
    if (G.state === 'menu' && G.showRecord) {
      G.showRecord = false;
      return;
    }
    if (G.state === 'playing') playTap(p.x, p.y);
  }

  // Игровая логика: выпечка, заказы, треск углей. Идёт только во время игры.
  function update(dt) {
    G.clock += dt;
    G.doughPulse = Math.max(0, G.doughPulse - dt * 4);
    G.shake = Math.max(0, G.shake - dt);
    for (const p of G.popups) p.age += dt;
    G.popups = G.popups.filter(p => p.age < p.life);
    Sfx.music(G.state !== 'paused' && !document.hidden);

    if (G.state !== 'playing') return;
    G.time += dt;
    const L = Render.layout();
    const T = CONFIG.bakeTime;

    // выпечка
    for (let i = 0; i < SLOTS; i++) {
      const b = G.breads[i];
      if (!b) continue;
      b.t += dt;
      b.age += dt;
      b.stage = stageOf(b.t / T);
      if (!b.readyFx && b.t >= T) {
        b.readyFx = true;
        Sfx.click();
      }
      if (!b.burnt && b.t >= T + CONFIG.burnAfter) {
        b.burnt = true;
        b.stage = 4;
        const [x, y] = Render.slotCenter(i);
        strike(Lang.t('burnt'), x, y - 40);
      }
    }

    // заказы: истёкший — ошибка
    for (let k = G.orders.length - 1; k >= 0; k--) {
      const o = G.orders[k];
      if (!o.urgent && CONFIG.orderTimeout - (G.time - o.born) <= CONFIG.orderUrgent) {
        o.urgent = true;
        Sfx.urgent();              // осталось мало времени — тихое «тук-тук»
      }
      if (G.time - o.born >= CONFIG.orderTimeout) {
        G.orders.splice(k, 1);
        const c = L.orders[Math.min(k, L.orders.length - 1)];
        strike(Lang.t('orderLost'), c.x + c.w / 2, c.y + c.h + 14);
      }
    }
    // заказы: новый каждые orderMin..orderMax секунд, пока есть место в очереди
    if (G.orders.length < CONFIG.maxOrders) {
      G.nextOrderIn -= dt;
      if (G.nextOrderIn <= 0) {
        G.orders.push({ born: G.time, urgent: false });
        Sfx.newOrder();            // пришёл заказ — «динь-дон»
        G.nextOrderIn = rand(CONFIG.orderMin, CONFIG.orderMax);
      }
    } else {
      G.nextOrderIn = rand(CONFIG.orderMin, CONFIG.orderMax);
    }

    // треск углей
  }

  // Автообновление: на сайте (http/https) сверяем версию с version.txt в обход кэша.
  // Если на сервере новее — перезагружаемся на свежую страницу. Только в меню или после конца игры.
  function checkUpdate() {
    if (window.TAMDYR_SINGLE || !/^https?:$/.test(location.protocol) || !window.fetch) return;  // однофайловой версии не нужно
    if (G.state === 'playing' || G.state === 'paused') return;
    fetch('version.txt?t=' + Date.now(), { cache: 'no-store' })
      .then(r => (r.ok ? r.text() : ''))
      .then(v => {
        v = (v || '').trim();
        if (!v || v === CONFIG.version) return;
        if (G.state === 'playing' || G.state === 'paused') return;
        const key = 'tamdyr.reloadedTo';
        let tried = null;
        try { tried = sessionStorage.getItem(key); } catch (e) { /* нет хранилища */ }
        if (tried === v) return;                  // уже перезагружались на эту версию — не зацикливаемся
        try { sessionStorage.setItem(key, v); } catch (e) { /* нет хранилища */ }
        location.replace(location.pathname + '?v=' + encodeURIComponent(v));
      })
      .catch(() => { /* нет сети — играем в то, что есть */ });
  }

  function boot() {
    G.record = loadRecord();
    Sfx.load();
    Lang.load();
    const cv = document.getElementById('c');
    Render.setup(cv);

    cv.addEventListener('pointerdown', e => {
      e.preventDefault();
      onPointer(e.clientX, e.clientY);
    });
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (G.state === 'playing') G.state = 'paused';
        else if (G.state === 'paused') G.state = 'playing';
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && G.state === 'playing') G.state = 'paused';
      if (!document.hidden) checkUpdate();
    });
    checkUpdate();

    // Для проверок в консоли: читать состояние и менять CONFIG.
    window.Tamdyr = { CONFIG, state: G, start: startGame, tap: onPointer, layout: Render.layout, toClient: Render.toClient, slotCenter: Render.slotCenter };

    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      update(dt);
      Render.adapt(dt);
      Render.draw(G);
      requestAnimationFrame(frame);
    }
    // стартуем, когда спрайты загружены, чтобы не мигала запасная графика
    Render.whenReady().then(() => {
      last = performance.now();
      requestAnimationFrame(frame);
    });
  }

  window.addEventListener('DOMContentLoaded', boot);
  return {};
})();
