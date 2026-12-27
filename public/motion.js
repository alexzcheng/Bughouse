// Everything that moves. Each capture is one short story told with real physics: a steel
// spatula slides under the piece, flicks it into the air, and it turns over once on its way
// to the reserve it belongs to. If that is yours, it comes through the window at the end of
// your counter, rings the bell and runs along the rail as an order ticket. All of it is
// decoration: the move is played, and the piece can be used, before any of this starts.
import { SPATULA, RING, BELL } from "/art.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const still = () => calm.matches || document.hidden;
const box = (cls, html = "") => Object.assign(document.createElement("div"), { className: cls, innerHTML: html });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Done when it has played, or when it should have: a covered window may stop drawing, and nothing may pile up there.
const over = (a) => Promise.race([a.finished.catch(() => {}), wait(a.effect.getComputedTiming().endTime + 150)]);
const mix = (a, b, t) => a + (b - a) * t;
export const LAUNCH = 80;       // ms after the move that a taken piece leaves its square

// A throw from one box to another: steady sideways speed, gravity up and down, one full turn.
// Its shadow keeps to the counter, which is what makes the height read.
export async function toss(piece, a, b, delay = LAUNCH) {
  if (still()) return;
  const air = box("air pc " + piece), shade = box("air shade");
  const from = Math.min(a.width, a.height), size = Math.min(b.width, b.height) * .92;
  const [x0, y0, x1, y1] = [a.left + a.width / 2, a.top + a.height / 2, b.left + b.width / 2, b.top + b.height / 2];
  const far = Math.hypot(x1 - x0, y1 - y0), lift = Math.max(from * 1.25, 46 + far * .13), time = Math.min(660, 400 + far * .3), turn = x1 < x0 ? -360 : 360;
  for (const e of [shade, air]) { e.style.width = e.style.height = from + "px"; document.body.append(e); }
  const up = [], down = [], N = 30;
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = mix(x0, x1, t) - from / 2, ground = mix(y0, y1, t) - from / 2, high = 4 * t * (1 - t), k = mix(1, size / from, 1 - (1 - t) ** 1.8);
    up.push({ transform: `translate(${x}px, ${ground - lift * high}px) rotate(${turn * t}deg) scale(${k * (1 + .24 * high)})`, opacity: 1 });
    down.push({ transform: `translate(${x + lift * high * .18}px, ${ground + from * .12}px) scale(${k * (1 - .25 * high)})`, opacity: .8 - .5 * high });
  }
  shade.animate(down, { duration: time, delay, fill: "forwards" });
  await over(air.animate(up, { duration: time, delay, fill: "forwards" }));
  air.remove(); shade.remove();
}

// The spatula: in under the piece, a flick, and back the way it came. It lies on the squares,
// beneath every piece, so it never hides the position. up: it comes from the top of the board.
export function scoop(board, at, up, right) {
  if (still()) return;
  const el = box("fx scoop", `<div>${SPATULA}</div>`), blade = el.firstChild, angle = (up ? -1 : 1) * (right ? 128 : 52);
  el.style.transform = `${at} rotate(${angle}deg)`;
  board.append(el);
  const f = (x, s, r, o, offset, easing) => ({ transform: `translateX(${x}%) scale(${s}) rotate(${r}deg)`, opacity: o, offset, easing });
  over(blade.animate([f(95, 1, 0, 0, 0, "cubic-bezier(.1, .7, .3, 1)"), f(3, 1, 0, 1, .17, "cubic-bezier(.2, 0, .3, 1)"), f(-7, 1.13, up ? 9 : -9, 1, .3, "cubic-bezier(.4, 0, .4, 1)"),
    f(2, 1, 0, 1, .42, "cubic-bezier(.6, 0, .9, .5)"), f(120, 1, 0, 0, 1)], { duration: 470, fill: "both" })).then(() => el.remove());
  // A few specks of hot fat, thrown the way the piece went.
  for (let i = 0; i < 5; i++) {
    const s = box("fx speck"), dx = (right ? 1 : -1) * (30 + i * 23 + Math.random() * 14), h = 45 + Math.random() * 55, frames = [];
    for (let k = 0; k <= 10; k++) { const t = k / 10; frames.push({ transform: `${at} translate(${dx * t}%, ${-h * 4 * t * (1 - t) + 34 * t}%)`, opacity: t < .7 ? 1 : (1 - t) / .3 }); }
    s.append(box("")); s.style.setProperty("--d", 5 + (i * 7) % 5 + "%");
    board.append(s);
    over(s.animate(frames, { duration: 330 + i * 28, delay: LAUNCH, fill: "both" })).then(() => s.remove());
  }
}

// A cup set down leaves a ring on the counter: where a piece was last dropped in.
export function ring(board, at, turn) {
  if (still()) return;
  const el = box("fx ring-mark", RING);
  el.style.transform = `${at} rotate(${turn}deg)`;
  board.append(el);
  over(el.animate([{ opacity: 0 }, { opacity: .85, offset: .05 }, { opacity: .7, offset: .45 }, { opacity: 0 }], { duration: 2600, delay: 110, fill: "both", easing: "linear" })).then(() => el.remove());
}

const play = (el, frames, time) => { if (!still()) return el.animate(frames, time); };
// Put down from a height: it falls faster and faster, gives a little, and stands.
export const setDown = (el, high) => play(el, [{ scale: high ? 1.5 : 1.14, transform: `translateY(${high ? -34 : -7}%)`, easing: "cubic-bezier(.55, 0, .9, .45)" }, { scale: "1.05 .92", transform: "translateY(3%)", offset: high ? .5 : .4, easing: "ease-out" },
  { scale: ".985 1.03", transform: "translateY(-1%)", offset: .74, easing: "ease-in-out" }, { scale: 1, transform: "none" }], { duration: high ? 300 : 210 });
export const hop = (el, time) => play(el, [{ scale: 1, transform: "none", easing: "cubic-bezier(.2, .6, .4, 1)" }, { scale: 1.2, transform: "translateY(-20%)", easing: "cubic-bezier(.6, 0, .8, .4)" }, { scale: 1, transform: "none" }], { duration: time });
// A king with no way out is tipped over, as at a real board.
export function topple(el) {
  el.getAnimations().forEach((a) => a.cancel());
  el.classList.add("down");
  play(el, [{ rotate: "0deg", easing: "cubic-bezier(.7, 0, 1, .6)" }, { rotate: "88deg", offset: .42, easing: "ease-out" }, { rotate: "74deg", offset: .58, easing: "ease-in" }, { rotate: "86deg", offset: .74, easing: "ease-out" }, { rotate: "81deg", offset: .86, easing: "ease-in" }, { rotate: "84deg" }], { duration: 760, delay: 220, fill: "backwards" });
}
// Anything hanging from a rail: a pendulum that loses a little each swing.
export function swing(el, angle = 13, time = 900) {
  const frames = [];
  for (let i = 0; i <= 32; i++) { const t = i / 32; frames.push({ rotate: `${(angle * Math.exp(-3.6 * t) * Math.cos(t * Math.PI * 5) * (1 - t * t)).toFixed(2)}deg` }); }
  return play(el, frames, { duration: time });
}

// ---- the window ----------------------------------------------------------------------
export const passWindow = () => Object.assign(box("pass", BELL), { title: "The pass: pieces from your partner arrive here" });

// slot: the clip it belongs on; from: the box it was taken from, if we saw that; ring: sounds the bell.
export async function deliver(piece, from, bar, slot, delay, bell) {
  const hatch = bar.querySelector(".pass"), rail = bar.querySelector(".pocket");
  if (still()) { bell?.(); return; }
  if (!hatch) { if (from) await toss(piece, from, slot.getBoundingClientRect(), delay); return swing(slot); }
  slot.classList.add("due");
  try {
    if (from) await toss(piece, from, hatch.getBoundingClientRect(), delay);
    else await wait(delay);
    bell?.();
    hatch.classList.add("lit");
    clearTimeout(hatch.off);
    hatch.off = setTimeout(() => hatch.classList.remove("lit"), 700);
    const [plunger, dome] = hatch.querySelectorAll("g");
    plunger.animate([{ transform: "none" }, { transform: "translateY(2.500px)", offset: .3 }, { transform: "none" }], { duration: 170, easing: "ease-out" });
    swing(dome, 7, 420);
    const slip = box("sliding", `<div class="pc ${piece}"></div>`), r = rail.getBoundingClientRect(), h = hatch.getBoundingClientRect(), k = r.width / rail.offsetWidth || 1;
    rail.append(slip);
    const start = (h.left - r.left) / k, frames = [];
    // It leans back as it is pushed off, and forward as it stops.
    for (let i = 0; i <= 20; i++) { const t = i / 20, e = 1 - (1 - t) ** 2.6; frames.push({ transform: `translateX(${mix(start, slot.offsetLeft, e)}px) rotate(${(-17 * Math.sin(Math.min(1, t * 1.6) * Math.PI)).toFixed(2)}deg)` }); }
    await over(slip.animate(frames, { duration: 360 }));
    slip.remove();
  } finally { slot.classList.remove("due"); }
  swing(slot, 15);
}
