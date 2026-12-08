let ctx = null, noiseBuf = null;

function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  } catch (e) { ctx = null; }
}

function tone(freq, dur, vol, type = 'square') {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(); o.stop(ctx.currentTime + dur);
}

// varredura de frequência (usada pelo rifle de energia)
function sweep(f0, f1, dur, vol, type = 'sawtooth') {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(t); o.stop(t + dur);
}

export const sfx = {
  init,
  // p = perfil da arma: { pitch, lp, gain, thump, zap }
  shot(vol = 1, own = false, p = {}) {
    if (!ctx || vol <= 0.02) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = p.pitch || 1;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = (p.lp || 1700) * (own ? 1.8 : 1);
    const g = ctx.createGain(); g.gain.value = 0.35 * vol * (own ? 1 : 0.8) * (p.gain || 1);
    s.connect(f); f.connect(g); g.connect(ctx.destination); s.start();
    if (p.thump) tone(p.thump, 0.14, 0.22 * vol * (own ? 1 : 0.7), 'sine');
    if (p.zap) sweep(1900, 280, 0.12, 0.09 * vol * (own ? 1 : 0.7));
  },
  hit() { tone(1300, 0.05, 0.12); },
  hurt() { tone(110, 0.18, 0.25, 'sawtooth'); },
  kill() { tone(760, 0.08, 0.14); setTimeout(() => tone(980, 0.08, 0.14), 70); },
  reload() { tone(320, 0.07, 0.1); setTimeout(() => tone(240, 0.07, 0.1), 120); },
  draw() { tone(520, 0.04, 0.08); setTimeout(() => tone(380, 0.05, 0.08), 60); },
};
