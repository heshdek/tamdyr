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

  // ================== МУЗЫКА: медитативный эмбиент ==================
  // Тёплый гул (как бурдон дутара) + редкий мягкий напев флейты (как тюйдук) + долгое эхо.
  // Никаких ударов и щипков: всё на синусах с плавным вступлением и затуханием.
  const NOTE = {
    G2: 98.0, A2: 110.0, E3: 164.81, A3: 220.0, B3: 246.94, C4: 261.63, D4: 293.66,
    E4: 329.63, G4: 392.0, A4: 440.0
  };
  // Мотивы флейты: [нота или null (тишина), секунды]. Пентатоника ля минор — без резких интервалов.
  const PHRASES = [
    [['E4', 2.4], ['D4', 1.2], ['C4', 1.2], ['A3', 3.6], [null, 2.6]],
    [['C4', 1.6], ['D4', 1.6], ['E4', 1.8], ['G4', 1.2], ['E4', 3.4], [null, 2.8]],
    [['E4', 2.4], ['D4', 1.2], ['C4', 1.2], ['A3', 3.6], [null, 2.6]],
    [['A4', 2.8], ['G4', 1.2], ['E4', 1.6], ['D4', 3.4], [null, 3.0]],
    [['C4', 1.6], ['D4', 1.6], ['E4', 1.8], ['G4', 1.2], ['E4', 3.4], [null, 2.8]],
    [['E4', 1.8], ['C4', 1.6], ['D4', 1.2], ['A3', 4.4], [null, 4.0]]
  ];
  const SCALE = ['A3', 'C4', 'D4', 'E4', 'G4', 'A4'];
  // Четвёртый голос гула медленно ходит — гармония «переливается»
  const PAD_COLOR = ['C4', 'D4', 'C4', 'B3'];

  let musicGain = null, reverb = null, revSend = null;
  let pad = null, musicTimer = null, musicWant = false, musicPlaying = false;
  let phraseIdx = 0, noteIdx = 0, nextNoteTime = 0, colorIdx = 0, nextColorTime = 0;

  function makeIR(sec) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec);
    const b = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return b;
  }

  function ensureMusicBus() {
    if (musicGain) return;
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.0001;
    musicGain.connect(master);
    reverb = ctx.createConvolver();
    reverb.buffer = makeIR(2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.7;
    reverb.connect(wet);
    wet.connect(musicGain);
    revSend = ctx.createGain();
    revSend.gain.value = 1;
    revSend.connect(reverb);
  }

  // Гул: на каждый тон два чуть расстроенных синуса, общий мягкий фильтр, который медленно «дышит».
  function startPad(t) {
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.11, t + 4);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 650;
    filt.Q.value = 0.5;
    filt.connect(out);
    out.connect(musicGain);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    out.connect(send);
    send.connect(revSend);
    const nodes = [];
    const lfo = ctx.createOscillator();                 // очень медленное раскрытие фильтра
    lfo.frequency.value = 0.035;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 260;
    lfo.connect(lfoG); lfoG.connect(filt.frequency);
    lfo.start(t); nodes.push(lfo);
    const breathe = ctx.createOscillator();             // лёгкое «дыхание» громкости
    breathe.frequency.value = 0.07;
    const bG = ctx.createGain();
    bG.gain.value = 0.025;
    breathe.connect(bG); bG.connect(out.gain);
    breathe.start(t); nodes.push(breathe);
    const voices = [['A2', 1.0], ['E3', 0.7], ['A3', 0.45], [PAD_COLOR[0], 0.28]];
    const oscs = voices.map(([n, v]) => {
      const vg = ctx.createGain();
      vg.gain.value = v * 0.5;
      vg.connect(filt);
      const pair = [0, 5].map(cents => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = NOTE[n];
        o.detune.value = cents;
        o.connect(vg);
        o.start(t);
        nodes.push(o);
        return o;
      });
      return pair;
    });
    return { out, nodes, color: oscs[3] };
  }

  // Флейта: синус + тихая октава, плавная атака, вибрато появляется постепенно, лёгкое дыхание.
  function flute(name, t, dur, vel) {
    const f = NOTE[name];
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vel, t + 0.45);
    env.gain.setValueAtTime(vel, t + Math.max(0.5, dur - 0.2));
    env.gain.setTargetAtTime(0.0001, t + Math.max(0.5, dur - 0.2), 0.45);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    env.connect(lp);
    lp.connect(musicGain);
    const send = ctx.createGain();
    send.gain.value = 0.8;
    lp.connect(send);
    send.connect(revSend);
    const stopAt = t + dur + 3;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    o.connect(env);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(f * 2, t);
    const g2 = ctx.createGain();
    g2.gain.value = 0.08;
    o2.connect(g2); g2.connect(env);
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.6;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.005, t + 0.9);
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const br = ctx.createBufferSource();               // дыхание флейтиста
    br.buffer = noiseBuf;
    br.loop = true;
    const bf = ctx.createBiquadFilter();
    bf.type = 'bandpass'; bf.frequency.value = f * 1.5; bf.Q.value = 1.5;
    const bg = ctx.createGain();
    bg.gain.value = 0.05;
    br.connect(bf); bf.connect(bg); bg.connect(env);
    [o, o2, vib, br].forEach(n => { n.start(t); n.stop(stopAt); });
  }

  function scheduleMusic() {
    const now = ctx.currentTime;
    while (nextNoteTime < now + 0.6) {
      const ph = PHRASES[phraseIdx];
      let [name, dur] = ph[noteIdx];
      if (name && Math.random() < 0.15) {              // лёгкая вариация: соседняя ступень лада
        const k = SCALE.indexOf(name) + (Math.random() < 0.5 ? -1 : 1);
        if (k >= 0 && k < SCALE.length) name = SCALE[k];
      }
      if (name) flute(name, nextNoteTime, dur, 0.13);
      nextNoteTime += dur;
      noteIdx++;
      if (noteIdx >= ph.length) { noteIdx = 0; phraseIdx = (phraseIdx + 1) % PHRASES.length; }
    }
    if (pad && now > nextColorTime) {                  // раз в ~20 сек плавно меняем окраску гула
      colorIdx = (colorIdx + 1) % PAD_COLOR.length;
      const f = NOTE[PAD_COLOR[colorIdx]];
      pad.color.forEach(o => o.frequency.setTargetAtTime(f, now, 2.5));
      nextColorTime = now + 20;
    }
  }

  function musicStart() {
    ensureMusicBus();
    const t = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), t);
    musicGain.gain.linearRampToValueAtTime(CONFIG.musicVolume, t + 3);   // очень плавное вступление
    if (!pad) pad = startPad(t);
    nextNoteTime = t + 2.5;
    nextColorTime = t + 20;
    scheduleMusic();
    musicTimer = setInterval(scheduleMusic, 200);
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
    musicGain.gain.linearRampToValueAtTime(0.0001, t + 1.2);
    const old = pad;
    pad = null;
    if (old) setTimeout(() => {                         // гасим гул после затухания
      if (musicPlaying && pad === null) return;         // успели снова включить — новый гул уже свой
      old.nodes.forEach(n => { try { n.stop(); } catch (e) { /* уже остановлен */ } });
      old.out.disconnect();
    }, 1400);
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
