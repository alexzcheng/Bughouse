// Small synthesised sounds, so there are no audio files to load.
let ctx, muted = false;
try { muted = localStorage.getItem("bh:mute") === "1"; } catch {}
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem("bh:mute", v ? "1" : "0"); } catch {} }

export function audio() {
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
// Breath, scrape and sizzle: noise through a moving filter.
function hiss(at, dur, gain, from, to, type = "bandpass", q = .8) {
  const c = audio(), t = c.currentTime + at, n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(gain, t + dur * .25); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f).connect(g).connect(c.destination); s.start(t);
}
const SOUNDS = {
  move: () => knock(1100, .9),
  far: () => knock(900, .22),
  // Steel along the grill, a flick, and the sizzle it leaves behind.
  capture: () => { knock(1000, .8); hiss(0, .09, .16, 2600, 5200); tone(2350, .075, .16, .035); tone(3620, .075, .1, .02); hiss(.09, .2, .05, 700, 1900, "bandpass", 1.4); hiss(.1, .42, .035, 6200, 7600, "highpass"); },
  // A plate set down on the counter.
  drop: () => { knock(700, 1.1); tone(2630, .012, .09, .035); tone(3910, .012, .06, .02); },
  check: () => { knock(1100, .9); tone(660, .02, .16, .1, "triangle"); },
  // A counter bell: a bright strike with a slightly sharp overtone, dying away.
  bell: () => { tone(2093, 0, .75, .1); tone(4240, 0, .45, .045); tone(6310, 0, .16, .025); },
  talk: () => { tone(740, 0, .09, .1); tone(990, .08, .13, .1); },
  tick: () => tone(520, 0, .08, .12, "triangle"),
  // A till roll chattering as the bill prints.
  print: () => { for (let i = 0; i < 9; i++) knock(2900, .13, i * .075); },
  start: () => { tone(523, 0, .12, .12, "triangle"); tone(784, .1, .22, .12, "triangle"); },
  low: () => { tone(440, 0, .09, .12, "square"); tone(440, .15, .09, .12, "square"); },
  won: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .09, .25, .11, "triangle")),
  lost: () => [440, 370, 311].forEach((f, i) => tone(f, i * .13, .28, .1, "triangle")),
};
export function play(name) { if (!muted) try { SOUNDS[name](); } catch {} }
