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

export const sfx = {
  init,
  shot(vol = 1, own = false) {
    if (!ctx || vol <= 0.02) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = own ? 3200 : 1700;
    const g = ctx.createGain(); g.gain.value = 0.35 * vol * (own ? 1 : 0.8);
    s.connect(f); f.connect(g); g.connect(ctx.destination); s.start();
  },
  hit() { tone(1300, 0.05, 0.12); },
  hurt() { tone(110, 0.18, 0.25, 'sawtooth'); },
  kill() { tone(760, 0.08, 0.14); setTimeout(() => tone(980, 0.08, 0.14), 70); },
  reload() { tone(320, 0.07, 0.1); setTimeout(() => tone(240, 0.07, 0.1), 120); },
};
