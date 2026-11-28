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

  // ================== МУЗЫКА: мягкий дутар (Karplus–Strong), бурдон и тихий деп ==================
  // Всё синтезируется: щипок струны — короткий шум, прогнанный через линию задержки с затуханием.
  const NOTE = {
    A2: 110.0, E3: 164.81, A3: 220.0, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63,
    F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25
  };
  // Фразы в размере 6/8: [нота, длительность в восьмых]. Лад — ля минор (эолийский), как у дутарных напевов.
  const PH = {
    A:  [['E4', 2], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['A3', 3], ['C4', 1], ['B3', 1], ['A3', 1]],
    A2: [['E4', 2], ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1], ['E4', 3], ['D4', 1], ['C4', 1], ['B3', 1]],
    B:  [['A4', 2], ['G4', 1], ['E4', 1], ['G4', 1], ['A4', 1], ['C5', 2], ['B4', 1], ['A4', 3]],
    B2: [['G4', 1], ['A4', 1], ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1], ['E4', 3], ['E4', 1], ['D4', 1], ['C4', 1]],
    C:  [['D4', 2], ['E4', 1], ['F4', 1], ['E4', 1], ['D4', 1], ['C4', 2], ['B3', 1], ['A3', 3]]
  };
  const SONG = ['A', 'A2', 'B', 'B2', 'A', 'C'];
  const EIGHTH = 0.25;            // сек на восьмую: спокойный темп
  let slots = null;               // по восьмым: что звучит в каждой
  let pluckBufs = null;
  let musicGain = null, musicTimer = null, musicWant = false, musicPlaying = false;
  let slotIdx = 0, nextSlotTime = 0;

  function buildSong() {
    slots = [];
    for (const name of SONG) {
      for (const [n, d] of PH[name]) {
        const s = { notes: [] };
        s.notes.push({ f: n, vel: 0.55, dur: d });
        slots.push(s);
        for (let k = 1; k < d; k++) slots.push({ notes: [], tremolo: n });   // длинная нота — дутарное тремоло
      }
    }
  }

  function makePluck(freq) {
    const sr = ctx.sampleRate, N = Math.max(2, Math.round(sr / freq)), len = Math.floor(sr * 1.8);
    const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    const ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
    for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++) ring[i] = 0.5 * (ring[i] + ring[(i + 1) % N]); // мягче атака
    let idx = 0, peak = 0;
    const decay = 0.9965;
    for (let i = 0; i < len; i++) {
      const nx = (idx + 1) % N, v = ring[idx];
      d[i] = v;
      ring[idx] = decay * 0.5 * (v + ring[nx]);
      idx = nx;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    const fade = Math.floor(sr * 0.08);
    for (let i = 0; i < len; i++) {
      d[i] /= peak || 1;
      if (i > len - fade) d[i] *= (len - i) / fade;
    }
    return buf;
  }

  function pluck(name, t, vel, dur) {
    const src = ctx.createBufferSource();
    src.buffer = pluckBufs[name];
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    const end = t + dur;
    g.gain.setTargetAtTime(0, end, 0.18);
    src.connect(g);
    g.connect(musicGain);
    src.start(t);
    src.stop(Math.min(t + 1.8, end + 1.0));
  }

  function dep(t, strong) {        // деп (бубен): глухой удар и лёгкий звон
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(strong ? 95 : 120, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(strong ? 0.35 : 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(musicGain);
    o.start(t); o.stop(t + 0.22);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 1.2;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(strong ? 0.07 : 0.045, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(f); f.connect(g2); g2.connect(musicGain);
    src.start(t, Math.random() * 0.2, 0.08);
  }

  function scheduleMusic() {
    while (nextSlotTime < ctx.currentTime + 0.5) {
      const t = nextSlotTime, s = slots[slotIdx], beat = slotIdx % 6;
      for (const n of s.notes) pluck(n.f, t, n.vel, n.dur * EIGHTH);
      if (s.tremolo) pluck(s.tremolo, t, 0.22, EIGHTH * 0.9);
      if (beat === 0) { pluck('A2', t, 0.32, EIGHTH * 3); pluck('E3', t, 0.2, EIGHTH * 3); dep(t, true); }
      if (beat === 3) { pluck('A2', t, 0.22, EIGHTH * 3); dep(t, false); }
      slotIdx = (slotIdx + 1) % slots.length;
      nextSlotTime += EIGHTH;
    }
  }

  function musicStart() {
    if (!pluckBufs) {
      pluckBufs = {};
      for (const k in NOTE) pluckBufs[k] = makePluck(NOTE[k]);
      buildSong();
    }
    if (!musicGain) {
      musicGain = ctx.createGain();
      musicGain.connect(master);
    }
    const t = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(0.0001, t);
    musicGain.gain.linearRampToValueAtTime(CONFIG.musicVolume, t + 1.2);   // плавное вступление
    nextSlotTime = t + 0.1;
    scheduleMusic();
    musicTimer = setInterval(scheduleMusic, 100);
    musicPlaying = true;
  }

  function musicStop() {
    if (!musicPlaying) return;
    clearInterval(musicTimer);
    musicTimer = null;
    const t = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(musicGain.gain.value, t);
    musicGain.gain.linearRampToValueAtTime(0.0001, t + 0.4);
    musicPlaying = false;
  }

  // Вызывается каждый кадр: want — должна ли играть музыка сейчас.
  function music(want) {
    musicWant = want;
    const can = musicWant && on && ctx && ctx.state === 'running';
    if (can && !musicPlaying) musicStart();
    else if (!can && musicPlaying) musicStop();
  }

  function toggle() {
    on = !on;
    save();
    if (on) unlock();
    else if (musicPlaying) musicStop();
    return on;
  }

  function isOn() {
    return on;
  }

  return { load, unlock, toggle, isOn, slap, crackle, click, flip, good, fail, music, musicPlaying: () => musicPlaying };
})();
