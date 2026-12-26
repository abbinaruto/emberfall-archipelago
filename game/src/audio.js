// Synthesised sound: a wandering pentatonic lute line, sea air, and honest
// thwacks. No audio files, no network — WebAudio oscillators only.

let ctx = null, master = null, muted = false, musicTimer = 0, step = 0;
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659];
const MELODY = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, 1];

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  } catch { ctx = null; }
}

export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }

function tone(freq, dur, type = 'sine', vol = 0.16, slide = 0) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}

export function sfx(name) {
  if (!ctx || muted) return;
  if (name === 'swing') tone(620, 0.14, 'triangle', 0.07, -420);
  else if (name === 'hit') { tone(150, 0.16, 'square', 0.12, -70); tone(880, 0.08, 'triangle', 0.08); }
  else if (name === 'hurt') tone(210, 0.25, 'sawtooth', 0.12, -110);
  else if (name === 'pickup') { tone(784, 0.12, 'sine', 0.14); setTimeout(() => tone(1175, 0.18, 'sine', 0.12), 70); }
  else if (name === 'quest') [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.15), i * 110));
  else if (name === 'splash') tone(320, 0.3, 'sine', 0.08, -180);
  else if (name === 'ring') { tone(1319, 0.5, 'sine', 0.16); tone(1976, 0.4, 'sine', 0.08); }
  else if (name === 'level') [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.45, 'triangle', 0.16), i * 90));
  else if (name === 'talk') tone(494, 0.1, 'triangle', 0.08);
  else if (name === 'craft') { tone(587, 0.15, 'triangle', 0.12); setTimeout(() => tone(880, 0.25, 'triangle', 0.12), 90); }
}

export function updateMusic(dt, night) {
  if (!ctx || muted) return;
  musicTimer -= dt;
  if (musicTimer <= 0) {
    musicTimer = night ? 0.62 : 0.46;
    const note = SCALE[MELODY[step % MELODY.length]];
    tone(note, 0.9, 'triangle', 0.045);
    if (step % 8 === 0) tone(note / 2, 2.2, 'sine', 0.05);
    step++;
  }
}
