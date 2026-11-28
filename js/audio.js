// audio.js — звуки синтезируются через Web Audio API, файлы не нужны.
// Внимание: здесь нельзя обращаться к CONFIG на верхнем уровне — она объявлена в game.js.
const Sfx = (() => {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let on = true;

  function load() {
    try { on = localStorage.getItem(CONFIG.soundKey) !== 'off'; } catch (e) { on = true; }
  }

  function save() {
    try { localStorage.setItem(CONFIG.soundKey, on ? 'on' : 'off'); } catch (e) { /* хранилища нет — не страшно */ }
  }

  // Создаём AudioContext только после жеста пользователя (требование браузеров, в т.ч. iOS).
  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = CONFIG.volume;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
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

  // Короткий шум с фильтром — основа для шлепка, треска и глухих звуков.
  function burst(t, dur, o) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t, Math.random() * 0.2, dur + 0.02);
  }

  // Тон с плавным изменением частоты.
  function tone(t, dur, f1, f2, type, gain) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // Шлепок теста о стенку: глухой удар + шуршание.
  function slap() {
    if (!live()) return;
    const t = ctx.currentTime;
    burst(t, 0.14, { type: 'lowpass', f: 900, f2: 180, q: 0.7, gain: 0.9 });
    tone(t, 0.12, 180, 60, 'sine', 0.5);
  }

  // Треск углей: несколько коротких щелчков подряд.
  function crackle() {
    if (!live()) return;
    const t = ctx.currentTime;
    const n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      burst(t + i * 0.03 + Math.random() * 0.04, 0.025, {
        type: 'highpass', f: 2000 + Math.random() * 3000, q: 1, gain: 0.08 + Math.random() * 0.08
      });
    }
  }

  // Щелчок готовности: чурек дошёл до стадии 4.
  function click() {
    if (!live()) return;
    const t = ctx.currentTime;
    tone(t, 0.035, 1800, 1800, 'square', 0.08);
    tone(t + 0.045, 0.03, 2600, 2600, 'square', 0.06);
  }

  // Переворот чурека.
  function flip() {
    if (!live()) return;
    const t = ctx.currentTime;
    tone(t, 0.05, 520, 380, 'triangle', 0.25);
  }

  // Успешный заказ.
  function good() {
    if (!live()) return;
    const t = ctx.currentTime;
    tone(t, 0.18, 660, 990, 'sine', 0.25);
  }

  // Ошибка: сырой, сгоревший, пропущенный заказ.
  function fail() {
    if (!live()) return;
    const t = ctx.currentTime;
    tone(t, 0.32, 240, 90, 'sawtooth', 0.12);
    burst(t, 0.3, { type: 'lowpass', f: 400, q: 0.7, gain: 0.3 });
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

  return { load, unlock, toggle, isOn, slap, crackle, click, flip, good, fail };
})();
