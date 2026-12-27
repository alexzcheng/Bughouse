/* Sounds are worked out from what makes them, so there are no audio files. A struck thing rings at
   a few fixed pitches (its modes), each dying away at its own rate; the contact adds a tick of
   noise. A weighted piece on a wooden board is low and dead, wood on wood is higher and
   shorter, and the few musical signals are the wooden bars of a marimba. */
let ctx, out, muted = false;
try { muted = localStorage.getItem("bh:mute") === "1"; } catch {}
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem("bh:mute", v ? "1" : "0"); } catch {} }

// [pitch in Hz, strength, time in seconds to fall to a third]
const BOARD = [[148, 1, .034], [236, .75, .026], [391, .5, .018], [642, .3, .011], [1080, .16, .007], [1730, .08, .004]];
const WOOD = [[1180, .7, .010], [1960, .55, .007], [3120, .35, .005], [4650, .15, .003]];
const BAR = [[1, 1, .26], [3.98, .22, .07], [9.6, .06, .022]];
// Add one strike to a run of samples.
function strike(d, rate, at, modes, gain, { tick = .3, pitch = 1, soft = .0012 } = {}) {
  const first = Math.floor(at * rate);
  for (const [f, a, fall] of modes) {
    if (f * pitch > rate * .45) continue;
    const w = 2 * Math.PI * f * pitch / rate, phase = Math.random() * .6, last = Math.min(d.length, first + Math.ceil(fall * 7 * rate));
    for (let i = first; i < last; i++) { const t = (i - first) / rate; d[i] += gain * a * Math.sin(w * (i - first) + phase) * Math.exp(-t / fall) * Math.min(1, t / soft); }
  }
  // Felt takes the edge off the contact: noise through a gentle low-pass.
  let low = 0;
  for (let i = first, n = Math.min(d.length, first + Math.ceil(.016 * rate)); i < n; i++) { const t = (i - first) / rate; low += ((Math.random() * 2 - 1) - low) * .35; d[i] += gain * tick * low * Math.exp(-t / .0026) * Math.min(1, t / .0004); }
}
const note = (semitones) => 440 * 2 ** (semitones / 12);
const tune = (gap, gain, ...notes) => ({ long: notes.length * gap + 1.1, make: (d, r) => notes.forEach((n, i) => strike(d, r, i * gap, BAR, gain, { pitch: note(n), tick: .12, soft: .003 })) });
const thud = (d, r, at, g, pitch = 1) => { strike(d, r, at, BOARD, g, { pitch: pitch * (.95 + Math.random() * .1) }); strike(d, r, at + .017, BOARD, g * .22, { pitch: pitch * 1.12, tick: .1 }); };
const SOUNDS = {
  move: { long: .3, takes: 4, make: (d, r) => thud(d, r, 0, .5) },
  far: { long: .3, takes: 3, make: (d, r) => thud(d, r, 0, .11, .9) },
  // One piece knocks the other, then takes its place.
  capture: { long: .4, takes: 4, make: (d, r) => { strike(d, r, 0, WOOD, .26, { pitch: .94 + Math.random() * .12 }); thud(d, r, .062, .56, .94); } },
  drop: { long: .34, takes: 3, make: (d, r) => { strike(d, r, 0, WOOD, .07); thud(d, r, .002, .58, .84); } },
  castle: { long: .5, takes: 2, make: (d, r) => { thud(d, r, 0, .46); thud(d, r, .13, .5, 1.12); } },
  check: { long: 1.2, make: (d, r) => { thud(d, r, 0, .5); strike(d, r, .03, BAR, .15, { pitch: note(5), tick: 0, soft: .003 }); } },
  // A piece from your partner is put in your tray.
  arrive: { long: .3, takes: 3, make: (d, r) => { strike(d, r, 0, WOOD, .15, { pitch: .62 + Math.random() * .06 }); strike(d, r, .048, WOOD, .07, { pitch: .7 }); } },
  talk: tune(.09, .09, 10, 15),
  tick: { long: .2, make: (d, r) => strike(d, r, 0, WOOD, .16, { pitch: .8 }) },
  start: tune(.13, .17, -7, 0),
  // A chess clock heard close to.
  low: { long: 1.2, make: (d, r) => [0, .25, .5, .75].forEach((t, i) => strike(d, r, t, WOOD, .22, { pitch: i % 2 ? .78 : 1 })) },
  won: tune(.12, .17, -7, -3, 0, 5), lost: tune(.17, .15, 0, -4, -7), drawn: tune(.17, .15, -7, -7),
};
const cut = {};     // name -> takes, made once: starting a finished sound costs nothing in the middle of a game
export function render(name, rate) {
  const s = SOUNDS[name], d = new Float32Array(Math.ceil(s.long * rate));
  s.make(d, rate);
  for (let i = 0, n = Math.floor(.01 * rate); i < n; i++) d[d.length - 1 - i] *= i / n;
  return d;
}
function takes(name) {
  return cut[name] ??= Array.from({ length: SOUNDS[name].takes || 1 }, () => {
    const d = render(name, ctx.sampleRate), b = ctx.createBuffer(1, d.length, ctx.sampleRate);
    b.copyToChannel(d, 0);
    return b;
  });
}
export function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
    out = ctx.createDynamicsCompressor(); out.threshold.value = -8; out.ratio.value = 6; out.connect(ctx.destination);
    // Get the rest ready a few at a time, so the first of each is as prompt as the last.
    const names = Object.keys(SOUNDS), next = () => { if (names.length) { takes(names.shift()); setTimeout(next, 30); } };
    setTimeout(next, 0);
  }
  if (ctx.state !== "running") ctx.resume();
  return ctx;
}
addEventListener("pointerdown", () => { if (!muted && ctx?.state !== "running") audio(); });

export function play(name) {
  if (muted) return;
  try {
    audio();
    const all = takes(name), s = ctx.createBufferSource();
    s.buffer = all[Math.floor(Math.random() * all.length)];
    s.connect(out); s.start();
  } catch {}
}
// The sound of a move, from how it is written.
export const soundOf = (san) => /[+#]/.test(san) ? "check" : san.includes("x") ? "capture" : san.includes("@") ? "drop" : san.startsWith("O") ? "castle" : "move";
