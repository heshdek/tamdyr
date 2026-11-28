// audio.js — звуки синтезируются через Web Audio API, файлы не нужны.
// Только короткие мягкие чистые тона (как маримба и колокольчики). Никакого шума и фона:
// ни гула, ни шипения — ничего, что может давить на голову.
// Внимание: здесь нельзя обращаться к CONFIG на верхнем уровне — она объявлена в game.js.
const Sfx = (() => {
  let ctx = null;
  let master = null;
  let soft = null;   // общий мягкий фильтр: срезает всё звонкое и резкое
  let on = true;

  function load() {
    try { on = localStorage.getItem(CONFIG.soundKey) !== 'off'; } catch (e) { on = true; }
    try { musicOn = localStorage.getItem(CONFIG.musicKey) !== 'off'; } catch (e) { musicOn = true; }
  }

  function save() {
    try { localStorage.setItem(CONFIG.soundKey, on ? 'on' : 'off'); } catch (e) { /* хранилища нет — не страшно */ }
  }

  // Создаём AudioContext только после жеста пользователя (требование браузеров, в т.ч. iOS).
  // Ничего тяжёлого здесь нет — первый тап не тормозит.
  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = CONFIG.volume;
      master.connect(ctx.destination);
      soft = ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 2600;
      soft.Q.value = 0.5;
      soft.connect(master);
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function live() {
    return on && ctx && ctx.state === 'running';
  }

  // Мягкая нота: плавная атака, естественное затухание, по желанию — скольжение высоты.
  function note(t, f, gain, dur, o) {
    o = o || {};
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + dur * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + (o.attack || 0.012));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(soft);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Маримба: основной тон + тихая октава, быстро и мягко гаснет.
  function marimba(t, f, gain, dur) {
    note(t, f, gain, dur);
    note(t, f * 2, gain * 0.2, dur * 0.4);
  }

  // Тесто прилепили к стенке: мягкое низкое «пум».
  function slap() {
    if (!live()) return;
    const t = ctx.currentTime;
    note(t, 196, 0.22, 0.22, { f2: 130, attack: 0.008 });
    note(t, 392, 0.05, 0.1, { attack: 0.006 });
  }

  // Чурек готов: тихое светлое «тинь» (один раз, даже если готовы сразу несколько).
  let lastClick = 0;
  function click() {
    if (!live()) return;
    const t = ctx.currentTime;
    if (t - lastClick < 0.3) return;
    lastClick = t;
    marimba(t, 1046.5, 0.07, 0.5);
  }

  // Сняли чурек без заказа: короткое мягкое «плип» вверх.
  function take() {
    if (!live()) return;
    const t = ctx.currentTime;
    marimba(t, 659.3, 0.1, 0.28);
    marimba(t + 0.07, 880, 0.08, 0.3);
  }

  // Заказ выполнен: приятный короткий перезвон из трёх нот вверх (до мажор).
  function good() {
    if (!live()) return;
    const t = ctx.currentTime;
    marimba(t, 523.3, 0.1, 0.45);
    marimba(t + 0.09, 659.3, 0.09, 0.45);
    marimba(t + 0.18, 784, 0.09, 0.5);
    marimba(t + 0.27, 1046.5, 0.07, 0.8);
  }

  // Пришёл новый заказ: мягкое «динь-дон».
  function newOrder() {
    if (!live()) return;
    const t = ctx.currentTime;
    marimba(t, 784, 0.085, 0.5);
    marimba(t + 0.16, 1046.5, 0.075, 0.7);
  }

  // Заказ скоро пропадёт: тихое «тук-тук» пониже — пора поторопиться.
  function urgent() {
    if (!live()) return;
    const t = ctx.currentTime;
    marimba(t, 440, 0.08, 0.22);
    marimba(t + 0.18, 440, 0.08, 0.3);
  }

  // Убрали сгоревший или сырой: тихий глухой «тук».
  function flip() {
    if (!live()) return;
    note(ctx.currentTime, 220, 0.12, 0.14, { f2: 165 });
  }

  // Ошибка: мягкое дружелюбное «о-оу» вниз.
  function fail() {
    if (!live()) return;
    const t = ctx.currentTime;
    note(t, 392, 0.09, 0.25, { type: 'triangle', attack: 0.02 });
    note(t + 0.2, 311, 0.09, 0.4, { type: 'triangle', attack: 0.02, f2: 294 });
  }

  // ================== МУЗЫКА: тихий светлый вальс-шкатулка ==================
  // Учтены пожелания: не громко, не грустно, без ударных, без шума и без длинных тянущихся
  // тонов (они могут «жужжать»). Только короткие мягкие ноты маримбы + лёгкое эхо (задержка, без шума).
  let musicOn = true, musicPlaying = false, musicTimer = null, musicBus = null;
  let mSlot = 0, mNext = 0;
  const NF = {
    'Bb2': 116.54, C3: 130.81, D3: 146.83, F3: 174.61, G3: 196.0, A3: 220.0, 'Bb3': 233.08,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, 'Bb4': 466.16,
    C5: 523.25, D5: 587.33, E5: 659.25
  };
  // 16 тактов 3/4: бас, аккорд (две ноты на 2-ю и 3-ю долю), мелодия [нота|null, доли]
  const WALTZ = [
    ['F3', ['A3', 'C4'], [['A4', 1], ['C5', 1], ['A4', 1]]],
    ['C3', ['G3', 'E4'], [['G4', 2], ['E4', 1]]],
    ['D3', ['F3', 'A3'], [['F4', 1], ['A4', 1], ['D5', 1]]],
    ['C3', ['G3', 'E4'], [['C5', 3]]],
    ['Bb2', ['D3', 'F3'], [['D5', 1], ['C5', 1], ['Bb4', 1]]],
    ['F3', ['A3', 'C4'], [['A4', 2], ['F4', 1]]],
    ['C3', ['G3', 'E4'], [['G4', 1], ['A4', 1], ['G4', 1]]],
    ['F3', ['A3', 'C4'], [['F4', 3]]],
    ['F3', ['A3', 'C4'], [['C5', 1], ['D5', 1], ['C5', 1]]],
    ['C3', ['G3', 'E4'], [['G4', 1], ['C5', 1], ['E5', 1]]],
    ['D3', ['F3', 'A3'], [['D5', 2], ['A4', 1]]],
    ['Bb2', ['D3', 'F3'], [['Bb4', 1], ['C5', 1], ['D5', 1]]],
    ['F3', ['A3', 'C4'], [['C5', 2], ['A4', 1]]],
    ['D3', ['F3', 'A3'], [['F4', 1], ['A4', 1], ['D5', 1]]],
    ['C3', ['G3', 'E4'], [['C5', 1], ['Bb4', 1], ['G4', 1]]],
    ['F3', ['A3', 'C4'], [['F4', 2], [null, 1]]]
  ];
  const BEAT = 0.56;   // спокойный вальс

  function musicNote(t, f, gain, dur) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    const o2 = ctx.createOscillator();     // тихая октава — «деревянный» оттенок маримбы
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(gain * 0.15, t + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.35);
    o2.connect(g2);
    g2.connect(musicBus);
    o2.start(t);
    o2.stop(t + dur * 0.35 + 0.05);
  }

  function ensureMusicBus() {
    if (musicBus) return;
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.0001;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    musicBus.connect(lp);
    lp.connect(master);
    const dl = ctx.createDelay(1);           // лёгкое эхо — без шумового «зала»
    dl.delayTime.value = 0.28;
    const fb = ctx.createGain();
    fb.gain.value = 0.22;
    const wet = ctx.createGain();
    wet.gain.value = 0.25;
    lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(master);
  }

  function scheduleMusic() {
    while (mNext < ctx.currentTime + 0.4) {
      const bar = WALTZ[Math.floor(mSlot / 3) % WALTZ.length], beat = mSlot % 3, t = mNext;
      if (beat === 0) musicNote(t, NF[bar[0]], 0.09, 0.6);                       // бас
      else bar[1].forEach(n => musicNote(t, NF[n], 0.035, 0.35));                 // аккорд
      let pos = 0;
      for (const [n, d] of bar[2]) {                                              // мелодия
        if (pos === beat && n) musicNote(t, NF[n], 0.075, Math.min(1.2, d * BEAT + 0.3));
        pos += d;
      }
      mSlot = (mSlot + 1) % (WALTZ.length * 3);
      mNext += BEAT;
    }
  }

  function musicStart() {
    ensureMusicBus();
    const t = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), t);
    musicBus.gain.linearRampToValueAtTime(CONFIG.musicVolume, t + 2);
    mNext = t + 0.2;
    scheduleMusic();
    musicTimer = setInterval(scheduleMusic, 100);
    musicPlaying = true;
  }

  function musicStop() {
    if (!musicPlaying) return;
    clearInterval(musicTimer);
    musicTimer = null;
    musicPlaying = false;
    const t = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), t);
    musicBus.gain.linearRampToValueAtTime(0.0001, t + 0.5);
  }

  // Каждый кадр из игры: можно ли сейчас играть музыку (не пауза, вкладка видна).
  function music(want) {
    const can = want && on && musicOn && ctx && ctx.state === 'running';
    if (can && !musicPlaying) musicStart();
    else if (!can && musicPlaying) musicStop();
  }

  function toggleMusic() {
    musicOn = !musicOn;
    try { localStorage.setItem(CONFIG.musicKey, musicOn ? 'on' : 'off'); } catch (e) { /* не сохранится — не страшно */ }
    if (musicOn) unlock();
    return musicOn;
  }

  function isMusicOn() {
    return musicOn;
  }

  function toggle() {
    on = !on;
    save();
    if (on) unlock();
    else musicStop();
    return on;
  }

  function isOn() {
    return on;
  }

  return { load, unlock, toggle, isOn, slap, click, take, flip, good, fail, newOrder, urgent, music, toggleMusic, isMusicOn, musicPlaying: () => musicPlaying };
})();
