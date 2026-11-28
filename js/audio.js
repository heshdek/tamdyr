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

  // ================== МУЗЫКА: светлый народный напев ==================
  // Ре мажор, 6/8, лёгкий «пританцовывающий» шаг. Переборы как у калимбы, напев мягким свистком,
  // тихий бас. Чередуются куплет (с напевом) и проигрыш (только переборы) — не надоедает.
  // Без ударных и резких атак.
  const F = {
    G2: 98.0, A2: 110.0, C3: 130.81, D3: 146.83,
    C4: 261.63, 'C#4': 277.18, D4: 293.66, E4: 329.63, 'F#4': 369.99, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, 'C#5': 554.37, D5: 587.33, E5: 659.25
  };
  // 8 тактов: бас, аккорд для перебора, напев [нота|null, восьмые]
  const BARS = [
    { bass: 'D3', arp: ['D4', 'F#4', 'A4'], mel: [['A4', 2], ['F#4', 1], ['A4', 1], ['B4', 1], ['A4', 1]] },
    { bass: 'G2', arp: ['D4', 'G4', 'B4'], mel: [['G4', 2], ['B4', 1], ['D5', 3]] },
    { bass: 'A2', arp: ['C#4', 'E4', 'A4'], mel: [['C#5', 2], ['B4', 1], ['A4', 1], ['G4', 1], ['E4', 1]] },
    { bass: 'D3', arp: ['D4', 'F#4', 'A4'], mel: [['F#4', 3], [null, 3]] },
    { bass: 'D3', arp: ['D4', 'F#4', 'A4'], mel: [['D5', 2], ['C#5', 1], ['D5', 1], ['E5', 1], ['D5', 1]] },
    { bass: 'C3', arp: ['C4', 'E4', 'G4'], mel: [['C5', 2], ['A4', 1], ['G4', 1], ['A4', 1], ['C5', 1]] },  // народный до-бекар
    { bass: 'G2', arp: ['D4', 'G4', 'B4'], mel: [['B4', 2], ['A4', 1], ['G4', 3]] },
    { bass: 'D3', arp: ['D4', 'F#4', 'A4'], mel: [['A4', 2], ['F#4', 1], ['E4', 1], ['D4', 2]] }
  ];
  const ARP = [0, 1, 2, 1, 2, 1];        // перебор внутри такта
  const EIGHTH = 0.2;                    // ~100 ударов в минуту по четвертям с точкой — бодро, но не спешно
  let melAt = null;                      // для каждого такта: позиция → [нота, длительность]
  let musicGain = null, revSend = null, musicTimer = null, musicWant = false, musicPlaying = false;
  let slot = 0, nextSlotTime = 0;

  function prepSong() {
    melAt = BARS.map(bar => {
      const m = {};
      let pos = 0;
      for (const [n, d] of bar.mel) { if (n) m[pos] = [n, d]; pos += d; }
      return m;
    });
  }

  function makeIR(sec) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec);
    const b = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    }
    return b;
  }

  function ensureMusicBus() {
    if (musicGain) return;
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.0001;
    musicGain.connect(master);
    const rev = ctx.createConvolver();
    rev.buffer = makeIR(1.5);             // короткое светлое эхо, не «зал»
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    rev.connect(wet);
    wet.connect(musicGain);
    revSend = ctx.createGain();
    revSend.connect(rev);
  }

  function voiceOut(node, send) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;            // срезаем звон — звук мягкий
    node.connect(lp);
    lp.connect(musicGain);
    const sg = ctx.createGain();
    sg.gain.value = send;
    lp.connect(sg);
    sg.connect(revSend);
  }

  // Калимба: чистый тон + тихий обертон, мягкая (не щёлкающая) атака и звонкое затухание.
  function kalimba(name, t, vel) {
    const f = F[name];
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(env);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 3;
    const e2 = ctx.createGain();
    e2.gain.setValueAtTime(0.0001, t);
    e2.gain.linearRampToValueAtTime(vel * 0.18, t + 0.01);
    e2.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o2.connect(e2);
    e2.connect(env);
    voiceOut(env, 0.3);
    o.start(t); o.stop(t + 1);
    o2.start(t); o2.stop(t + 0.25);
  }

  // Тихий бас: синус с мягким вступлением.
  function bass(name, t, vel, dur) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel, t + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = F[name];
    o.connect(env);
    voiceOut(env, 0.1);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // Напев: мягкий «свисток» — синус + тихая октава, лёгкое вибрато, чуть дыхания.
  function whistle(name, t, dur, vel) {
    const f = F[name];
    const end = t + Math.max(0.12, dur - 0.04);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel, t + 0.05);
    env.gain.setValueAtTime(vel, end);
    env.gain.setTargetAtTime(0.0001, end, 0.08);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(env);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.1;
    o2.connect(g2); g2.connect(env);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.004, t + 0.25);
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const br = ctx.createBufferSource();
    br.buffer = noiseBuf;
    br.loop = true;
    const bf = ctx.createBiquadFilter();
    bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 2;
    const bg = ctx.createGain();
    bg.gain.value = 0.03;
    br.connect(bf); bf.connect(bg); bg.connect(env);
    voiceOut(env, 0.4);
    const stopAt = end + 0.6;
    [o, o2, vib, br].forEach(n => { n.start(t); n.stop(stopAt); });
  }

  function scheduleMusic() {
    while (nextSlotTime < ctx.currentTime + 0.5) {
      const t = nextSlotTime;
      const barI = Math.floor(slot / 6) % BARS.length, pos = slot % 6;
      const verse = Math.floor(slot / 48) % 2 === 0;   // 8 тактов куплет, 8 тактов проигрыш
      const bar = BARS[barI];
      kalimba(bar.arp[ARP[pos]], t, pos === 0 ? 0.1 : 0.065);
      if (pos === 0) bass(bar.bass, t, 0.16, 1.0);
      if (pos === 3) bass(bar.bass, t, 0.08, 0.5);
      const m = melAt[barI][pos];
      if (m) {
        if (verse) whistle(m[0], t, m[1] * EIGHTH, 0.09);
        else if (pos === 0) kalimba(m[0], t, 0.08);    // в проигрыше напев только намёком
      }
      slot = (slot + 1) % (BARS.length * 6 * 2);
      nextSlotTime += EIGHTH;
    }
  }

  function musicStart() {
    ensureMusicBus();
    if (!melAt) prepSong();
    const t = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), t);
    musicGain.gain.linearRampToValueAtTime(CONFIG.musicVolume, t + 1.5);
    slot = 0;
    nextSlotTime = t + 0.15;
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
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), t);
    musicGain.gain.linearRampToValueAtTime(0.0001, t + 0.6);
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
