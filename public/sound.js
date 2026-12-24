// Small synthesised sounds, so there are no audio files to load.
let ctx, muted = false;
try { muted = localStorage.getItem("bh:mute") === "1"; } catch {}
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem("bh:mute", v ? "1" : "0"); } catch {} }

function audio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
addEventListener("pointerdown", () => { if (!muted) audio(); }, { once: true });

function tone(freq, at, dur, gain = .15, type = "sine", to = freq) {
  const c = audio(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur);
}
function knock(freq, gain, at = 0) {
  const c = audio(), t = c.currentTime + at, n = Math.floor(c.sampleRate * .06);
  const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 9);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.4; g.gain.value = gain;
  s.connect(f).connect(g).connect(c.destination); s.start(t);
  tone(freq * .28, at, .07, gain * .35, "sine", freq * .16);
}
const SOUNDS = {
  move: () => knock(1100, .9),
  far: () => knock(900, .22),
  capture: () => { knock(1900, 1.1); knock(1000, .9, .035); },
  drop: () => { knock(700, 1.1); },
  check: () => { knock(1100, .9); tone(660, .02, .16, .1, "triangle"); },
  gain: () => tone(880, 0, .1, .05, "triangle", 1200),
  talk: () => { tone(740, 0, .09, .1); tone(990, .08, .13, .1); },
  tick: () => tone(520, 0, .08, .12, "triangle"),
  start: () => { tone(523, 0, .12, .12, "triangle"); tone(784, .1, .22, .12, "triangle"); },
  low: () => { tone(440, 0, .09, .12, "square"); tone(440, .15, .09, .12, "square"); },
  won: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .09, .25, .11, "triangle")),
  lost: () => [440, 370, 311].forEach((f, i) => tone(f, i * .13, .28, .1, "triangle")),
};
export function play(name) { if (!muted) try { SOUNDS[name](); } catch {} }
