// audio.js — все звуки синтезируются через Web Audio API, файлы не нужны.
// Вместо музыки — живой тамдыр: гул пламени, треск саксаула, шипение лепёшек на горячей стенке.
// Звуки действий мягкие: шлепок теста, «тинь» готовности, «хлоп» снятия, перезвон за заказ.
// Внимание: здесь нельзя обращаться к CONFIG на верхнем уровне — она объявлена в game.js.
const Sfx = (() => {
  let ctx = null;
  let master = null;
  let revIn = null;          // вход короткого тёплого эха для колокольчиков
  let noiseBuf = null;       // короткий белый шум для щелчков (не зацикливается)
  let whiteLong = null;      // длинный бесшовный белый шум (шипение)
  let brownLong = null;      // длинный бесшовный «бурый» шум (гул пламени)
  let on = true;

  function load() {
    try { on = localStorage.getItem(CONFIG.soundKey) !== 'off'; } catch (e) { on = true; }
  }

  function save() {
    try { localStorage.setItem(CONFIG.soundKey, on ? 'on' : 'off'); } catch (e) { /* хранилища нет — не страшно */ }
  }

  // Бесшовная петля: хвост плавно переходит в начало, поэтому нет щелчка и «жужжания» на стыке.
  function loopBuffer(sec, brown) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), X = Math.floor(sr * 0.25);
    const raw = new Float32Array(len + X);
    let b = 0, peak = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { b = 0.985 * b + 0.15 * w; raw[i] = b; } else raw[i] = w;
      peak = Math.max(peak, Math.abs(raw[i]));
    }
    const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      let v = raw[i];
      if (i < X) { const k = i / X; v = raw[i] * k + raw[len + i] * (1 - k); }
      d[i] = v / (peak || 1);
    }
    return buf;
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
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      whiteLong = loopBuffer(6, false);
      brownLong = loopBuffer(6, true);
      const rev = ctx.createConvolver();
      rev.buffer = makeIR(1.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.3;
      rev.connect(wet);
      wet.connect(master);
      revIn = ctx.createGain();
      revIn.connect(rev);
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

  // ---------- кирпичики звуков ----------

  // Шумовой удар: фильтрованный шум с атакой и затуханием.
  function noiseHit(t, o) {
    const src = ctx.createBufferSource();
    src.buffer = o.buf || noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.dest || master);
    const maxOff = Math.max(0, src.buffer.duration - o.dur - 0.05);
    src.start(t, Math.random() * maxOff, o.dur + 0.03);
  }

  // Тон с мягкой атакой и затуханием (и необязательным скольжением высоты).
  function tone(t, o) {
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g);
    if (o.lp) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lp;
      g.connect(lp);
      lp.connect(master);
      if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; lp.connect(s); s.connect(revIn); }
    } else {
      g.connect(master);
      if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(revIn); }
    }
    osc.start(t);
    osc.stop(t + o.dur + 0.05);
  }

  // Колокольчик: основной тон + тихие «колокольные» обертоны, долгое мягкое затухание.
  function bell(t, f, gain, dur) {
    tone(t, { f, gain, dur, attack: 0.004, send: 0.5 });
    tone(t, { f: f * 2.76, gain: gain * 0.18, dur: dur * 0.35, attack: 0.003, send: 0.5 });
    tone(t, { f: f * 5.4, gain: gain * 0.06, dur: dur * 0.18, attack: 0.002, send: 0.5 });
  }

  // Шипение теста на горячей глине.
  function sizzle(t, dur, gain) {
    const src = ctx.createBufferSource();
    src.buffer = whiteLong;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3200;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 8500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(master);
    src.start(t, Math.random() * 5, dur + 0.05);
  }

  // ---------- звуки действий ----------

  // Шлепок теста о стенку: мягкий влажный «шлёп», вес теста и шипение на горячей глине.
  function slap() {
    if (!live()) return;
    const t = ctx.currentTime;
    noiseHit(t, { type: 'lowpass', f: 1300, q: 0.7, gain: 0.5, dur: 0.09 });
    noiseHit(t + 0.004, { type: 'bandpass', f: 520, q: 0.9, gain: 0.3, dur: 0.12 });
    tone(t, { f: 140, f2: 70, gain: 0.3, dur: 0.15, attack: 0.003 });
    sizzle(t + 0.04, 1.1, 0.045);
  }

  // Чурек готов: светлый мягкий «тинь».
  let lastClick = 0;
  function click() {
    if (!live()) return;
    const t = ctx.currentTime;
    if (t - lastClick < 0.25) return;      // несколько готовых сразу — один «тинь», а не звон
    lastClick = t;
    bell(t, 1046.5, 0.09, 0.6);
  }

  // Сняли чурек без заказа: мягкий «хлоп» — корочка отходит от стенки.
  function take() {
    if (!live()) return;
    const t = ctx.currentTime;
    noiseHit(t, { type: 'bandpass', f: 500, f2: 1600, q: 1.1, gain: 0.16, dur: 0.12 });
    tone(t, { f: 520, f2: 760, gain: 0.07, dur: 0.12, attack: 0.004 });
  }

  // Заказ выполнен: «хлоп» и короткий приятный перезвон (ля мажор, вверх).
  function good() {
    if (!live()) return;
    take();
    const t = ctx.currentTime + 0.05;
    bell(t, 880.0, 0.08, 0.9);
    bell(t + 0.09, 1108.7, 0.075, 0.9);
    bell(t + 0.18, 1318.5, 0.07, 1.1);
  }

  // Глухой мягкий звук: сгоревший или сырой чурек убрали со стенки.
  function flip() {
    if (!live()) return;
    const t = ctx.currentTime;
    noiseHit(t, { type: 'lowpass', f: 700, q: 0.7, gain: 0.22, dur: 0.08 });
    tone(t, { f: 120, f2: 80, gain: 0.15, dur: 0.1, attack: 0.003 });
  }

  // Ошибка: дружелюбное мягкое «о-оу» вниз, без резкости.
  function fail() {
    if (!live()) return;
    const t = ctx.currentTime;
    tone(t, { type: 'triangle', f: 392, gain: 0.1, dur: 0.22, attack: 0.02, lp: 1400 });
    tone(t + 0.2, { type: 'triangle', f: 311, f2: 290, gain: 0.1, dur: 0.38, attack: 0.02, lp: 1400 });
  }

  function crackle() { /* треск теперь в звуке огня (fire) */ }

  // ---------- живой огонь вместо музыки ----------
  let fire = null, firePlaying = false, crackleTimer = null, nextPop = 0, bakingN = -1;

  function pop(t) {
    const big = Math.random() < 0.04;
    if (big) {                         // треснуло полено саксаула
      noiseHit(t, { type: 'bandpass', f: 700 + Math.random() * 900, q: 1.3, gain: 0.09, dur: 0.035, dest: fire.out });
      noiseHit(t + 0.015 + Math.random() * 0.02, { type: 'bandpass', f: 2500 + Math.random() * 2500, q: 1.5, gain: 0.035, dur: 0.012, dest: fire.out });
    } else {                           // мелкие искорки
      noiseHit(t, { type: 'bandpass', f: 1800 + Math.random() * 4500, q: 1.2, gain: 0.012 + Math.random() * 0.03, dur: 0.006 + Math.random() * 0.012, dest: fire.out });
    }
  }

  function scheduleCrackles() {
    const now = ctx.currentTime;
    while (nextPop < now + 0.3) {
      pop(nextPop);
      nextPop += 0.09 + Math.random() * Math.random() * 0.9;     // реже и неровно, как тлеющий костёр
    }
  }

  function fireStart() {
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(CONFIG.musicVolume, t + 4);   // огонь разгорается медленно
    out.connect(master);
    const nodes = [];
    const loop = (buf, off) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(t, off); nodes.push(s); return s; };
    const lfo = (hz, depth, target) => { const o = ctx.createOscillator(); o.frequency.value = hz; const g = ctx.createGain(); g.gain.value = depth; o.connect(g); g.connect(target); o.start(t); nodes.push(o); };

    // гул пламени: ровный, мягкий, без давящего низа
    const roar = loop(brownLong, Math.random() * 5);
    const rh = ctx.createBiquadFilter(); rh.type = 'highpass'; rh.frequency.value = 160;
    const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 700;
    const rg = ctx.createGain(); rg.gain.value = 0.3;
    roar.connect(rh); rh.connect(rl); rl.connect(rg); rg.connect(out);
    lfo(0.03, 0.02, rg.gain);          // едва заметное, очень медленное движение

    // языки пламени: мягкий «шорох», полоса медленно гуляет
    const fl = loop(whiteLong, Math.random() * 5);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.6;
    const fg = ctx.createGain(); fg.gain.value = 0.028;
    fl.connect(bp); bp.connect(fg); fg.connect(out);
    lfo(0.04, 120, bp.frequency);       // окраска меняется плавно, без волн громкости

    // шипение лепёшек на стенках (громкость зависит от числа лепёшек)
    const sz = loop(whiteLong, Math.random() * 5);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3800;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8000;
    const szg = ctx.createGain(); szg.gain.value = 0.0001;
    sz.connect(hp); hp.connect(lp); lp.connect(szg); szg.connect(out);

    fire = { out, nodes, szg };
    bakingN = -1;
    nextPop = t + 0.3;
    scheduleCrackles();
    crackleTimer = setInterval(scheduleCrackles, 100);
    firePlaying = true;
  }

  function fireStop() {
    if (!firePlaying) return;
    clearInterval(crackleTimer);
    crackleTimer = null;
    firePlaying = false;
    const old = fire;
    fire = null;
    const t = ctx.currentTime;
    old.out.gain.cancelScheduledValues(t);
    old.out.gain.setValueAtTime(Math.max(0.0001, old.out.gain.value), t);
    old.out.gain.linearRampToValueAtTime(0.0001, t + 0.6);
    setTimeout(() => {
      old.nodes.forEach(n => { try { n.stop(); } catch (e) { /* уже остановлен */ } });
      old.out.disconnect();
    }, 700);
  }

  // Каждый кадр из игры: должен ли сейчас звучать огонь.
  function music(want) {
    const can = want && on && ctx && ctx.state === 'running';
    if (can && !firePlaying) fireStart();
    else if (!can && firePlaying) fireStop();
  }

  // Сколько лепёшек печётся — от этого громкость шипения.
  function baking(n) {
    if (!fire || n === bakingN) return;
    bakingN = n;
    fire.szg.gain.setTargetAtTime(Math.max(0.0001, Math.min(n, 6) * 0.009), ctx.currentTime, 0.6);
  }

  function toggle() {
    on = !on;
    save();
    if (on) unlock();
    else fireStop();
    return on;
  }

  function isOn() {
    return on;
  }

  return {
    load, unlock, toggle, isOn, slap, crackle, click, take, flip, good, fail, music, baking,
    musicPlaying: () => firePlaying
  };
})();
