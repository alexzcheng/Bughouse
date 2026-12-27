// The jukebox: three original tunes, played live by small synthesised instruments.
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
let noise;
function hiss(c) {
  if (noise?.sampleRate !== c.sampleRate) {
    noise = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}
function voice(c, out, t, dur, gain, attack = .006) {
  const g = c.createGain();
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  g.connect(out);
  return g;
}
function osc(c, to, type, f, t, dur) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(t + dur + .02); return o; }
const low = (c, to, f) => { const l = c.createBiquadFilter(); l.type = "lowpass"; l.frequency.value = f; l.connect(to); return l; };
const band = {
  piano: (c, o, t, n, d = .5, g = .07) => { const v = voice(c, o, t, d, g); osc(c, v, "triangle", hz(n), t, d); osc(c, voice(c, o, t, d * .5, g * .35), "sine", hz(n + 12), t, d * .5); },
  bass: (c, o, t, n, d = .34, g = .3) => { osc(c, low(c, voice(c, o, t, d, g), 620), "triangle", hz(n), t, d); band.brush(c, o, t, .03, .02); },
  sax: (c, o, t, n, d = .3, g = .06) => { const v = low(c, voice(c, o, t, d, g, .03), 1500), a = osc(c, v, "sawtooth", hz(n) * .985, t, d); a.frequency.exponentialRampToValueAtTime(hz(n), t + .05); },
  croon: (c, o, t, n, d = .8, g = .075) => { const v = voice(c, o, t, d, g, .07), a = osc(c, v, "sine", hz(n), t, d), w = c.createOscillator(), wg = c.createGain(); w.frequency.value = 5.2; wg.gain.value = hz(n) * .006; w.connect(wg).connect(a.frequency); w.start(t); w.stop(t + d); osc(c, voice(c, o, t, d, g * .25, .07), "triangle", hz(n), t, d); },
  organ: (c, o, t, n, d = .14, g = .035) => { const v = voice(c, o, t, d, g); osc(c, v, "square", hz(n), t, d); osc(c, v, "sine", hz(n + 12), t, d); },
  brush: (c, o, t, d = .07, g = .07, f = 5200) => { const s = c.createBufferSource(), h = c.createBiquadFilter(); s.buffer = hiss(c); h.type = "highpass"; h.frequency.value = f; s.connect(h).connect(voice(c, o, t, d, g, .002)); s.start(t, Math.random() * .3); s.stop(t + d + .02); },
  snare: (c, o, t, g = .13) => { band.brush(c, o, t, .13, g, 1700); osc(c, voice(c, o, t, .08, g * .6), "triangle", 190, t, .08); },
  kick: (c, o, t, g = .34) => osc(c, voice(c, o, t, .16, g), "sine", 110, t, .16).frequency.exponentialRampToValueAtTime(42, t + .12),
};
// Twelve-bar blues: which chord (in semitones above the key) each bar sits on.
const BLUES = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7];
// step(c, out, t, bar, i): schedule eighth-note i of a bar. `eighth` is its length in seconds.
export const SONGS = [
  { name: "Booth for two", note: "Slow doo-wop", bars: 8, steps: 12, eighth: .272, swing: 0,
    tune: [[0, 0, 76, 5], [0, 6, 74, 2], [0, 8, 72, 4], [1, 0, 72, 3], [1, 3, 71, 3], [1, 6, 69, 6], [2, 0, 69, 3], [2, 3, 72, 3], [2, 6, 77, 5], [3, 0, 74, 6], [3, 6, 71, 3], [3, 9, 74, 3], [4, 0, 79, 5], [4, 6, 76, 3], [4, 9, 72, 3], [5, 0, 76, 6], [5, 6, 72, 3], [5, 9, 69, 3], [6, 0, 77, 3], [6, 3, 76, 3], [6, 6, 74, 6], [7, 0, 72, 9]],
    step(c, o, t, bar, i) {
      const [root, ...ch] = [[36, 60, 64, 67], [33, 57, 60, 64], [41, 57, 60, 65], [43, 59, 62, 67], [36, 60, 64, 67], [33, 57, 60, 64], [41, 57, 60, 65], [43, 59, 62, 67]][bar];
      ch.forEach((n) => band.piano(c, o, t, n, .3, i % 3 ? .026 : .042));
      if (i === 0 || i === 6) { band.bass(c, o, t, i ? root + 7 : root, .75, .26); band.kick(c, o, t, .2); }
      if (i === 5 || i === 11) band.bass(c, o, t, root + (i === 5 ? 4 : 9), .25, .16);
      if (i === 3 || i === 9) band.snare(c, o, t, .08);
      if (i % 3 === 0) band.brush(c, o, t, .05, .025);
      if (i === 0) ch.forEach((n) => band.croon(c, o, t, n, 2.9, .012));
      for (const [b, s, n, len] of this.tune) if (b === bar && s === i) band.croon(c, o, t, n, len * this.eighth * 1.05);
    } },
  { name: "Short stack shuffle", note: "Rockabilly", bars: 12, steps: 8, eighth: .182, swing: .33,
    step(c, o, t, bar, i) {
      const r = 45 + BLUES[bar], walk = [0, 4, 7, 9], down = [12, 9, 7, 4];
      if (i % 2 === 0) { band.bass(c, o, t, r - 12 + (bar % 2 ? down : walk)[i / 2], .3, .32); band.brush(c, o, t, .05, .035); } else band.brush(c, o, t, .03, .028);
      if (i === 2 || i === 6) band.snare(c, o, t, .12); if (i === 0 || i === 4) band.kick(c, o, t, .26);
      const top = i % 4 < 2 ? 7 : 9;
      band.sax(c, o, t, r, .11, .03); band.sax(c, o, t, r + top, .11, .03);
      const lick = bar % 4 === 3 ? [24, 22, 19, 18, 17, 15, 12, null] : bar % 2 ? [null, null, 12, 15, 16, null, 19, 21] : [];
      if (lick[i] != null) band.piano(c, o, t, r + lick[i], .26, .085);
    } },
  { name: "Blue plate twist", note: "Dance floor", bars: 12, steps: 8, eighth: .197, swing: 0,
    step(c, o, t, bar, i) {
      const r = 43 + BLUES[bar], last = bar === 11;
      if ([0, 3, 4, 6].includes(i)) band.bass(c, o, t, r - 12 + { 0: 0, 3: 0, 4: 7, 6: 9 }[i], .26, .3);
      if (i % 2) [r + 12, r + 16, r + 19, r + 22].forEach((n) => band.organ(c, o, t, n, .1, .016));
      if (i === 0 || i === 4 || i === 5) band.kick(c, o, t, .28);
      if (i === 2 || i === 6) { band.snare(c, o, t, .12); band.brush(c, o, t + .012, .06, .06, 1300); }
      band.brush(c, o, t, .03, i % 2 ? .035 : .022, 7000);
      const riff = last ? [24, null, 22, null, 19, 18, 17, null] : bar % 2 ? [null, null, null, 19, 21, 22, 21, 19] : [16, null, 19, 21, null, 19, null, null];
      if (riff[i] != null) band.sax(c, o, t, r + riff[i], .19, .06);
    } },
];
export const songLength = (s) => s.bars * s.steps * s.eighth;
// Schedule every note that starts in [from, to), counted in steps since the song began at t0.
export function schedule(c, out, song, t0, k) {
  const i = k % song.steps, bar = Math.floor(k / song.steps) % song.bars;
  song.step(c, out, t0 + (k + (i % 2 ? song.swing : 0)) * song.eighth, bar, i);
}

let now = null;       // {song, t0, k, out, timer}
let volume = .55;
export const playing = () => now?.song ?? null;
export function setVolume(v) { volume = v; if (now) now.out.gain.setTargetAtTime(v * v * 1.3, now.c.currentTime, .05); }
export function stop() {
  if (!now) return;
  const { c, out, timer } = now;
  clearInterval(timer); now = null;
  out.gain.cancelScheduledValues(c.currentTime); out.gain.setTargetAtTime(0, c.currentTime, .06);
  setTimeout(() => out.disconnect(), 500);
}
export function start(c, song) {
  stop();
  const out = c.createGain(), squash = c.createDynamicsCompressor();
  out.gain.value = volume * volume * 1.3;
  out.connect(squash).connect(c.destination);
  const me = now = { song, c, out, t0: c.currentTime + .1, k: 0 };
  // Far enough ahead that a background tab, whose timers run once a second, keeps time.
  const fill = () => { while (me.t0 + me.k * song.eighth < c.currentTime + 1.6) schedule(c, out, song, me.t0, me.k++); };
  fill(); me.timer = setInterval(fill, 250);
}
