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

  function toggle() {
    on = !on;
    save();
    if (on) unlock();
    return on;
  }

  function isOn() {
    return on;
  }

  return { load, unlock, toggle, isOn, slap, click, take, flip, good, fail, newOrder, urgent };
})();
