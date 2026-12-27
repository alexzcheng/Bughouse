/* Everything that moves. The rule: a piece moves only when a hand would have moved it, along the
   shortest path, and it stops dead because it is heavy. Nothing here delays play: the move
   has been made, and a piece in reserve can be used, before any of this starts. */
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const still = () => calm.matches || document.hidden;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Done when it has played, or when it should have: a covered window may stop drawing.
const over = (a) => Promise.race([a.finished.catch(() => {}), wait(a.effect.getComputedTiming().endTime + 150)]);
const play = (el, frames, time) => { if (!still()) return el.animate(frames, time); };
export const LAUNCH = 90;       // ms after the move that a taken piece leaves its square
const EASE = "cubic-bezier(.3, .05, .15, 1)";

// How long a slide takes: longer for a longer way, but never long. d is in squares.
export const slideTime = (d) => Math.min(210, 120 + d * 16);
export const slide = (el, from, to, d) => play(el, [{ translate: from, zIndex: 5 }, { translate: to, zIndex: 5 }], { duration: slideTime(d), easing: EASE });
// Put down on its square: from the hand, or (high) dropped in from reserve by someone else.
export const setDown = (el, high) => play(el, high ? [{ scale: 1.32, opacity: 0 }, { opacity: 1, offset: .4 }, { scale: 1, opacity: 1 }] : [{ scale: 1.1 }, { scale: 1 }],
  { duration: high ? 190 : 110, easing: high ? "cubic-bezier(.4, 0, .6, 1)" : "ease-out" });

/* A taken piece crosses from its square to the reserve it belongs to: the one long movement in
   the game, because it is the one that matters on the other board. */
export async function carry(piece, a, b) {
  if (still()) return;
  const el = Object.assign(document.createElement("div"), { className: "carry pc " + piece });
  const from = Math.min(a.width, a.height), k = Math.min(b.width, b.height) / from;
  const x0 = a.left + a.width / 2 - from / 2, y0 = a.top + a.height / 2 - from / 2, x1 = b.left + b.width / 2 - from / 2, y1 = b.top + b.height / 2 - from / 2;
  el.style.width = el.style.height = from + "px";
  document.body.append(el);
  const lift = Math.min(28, Math.hypot(x1 - x0, y1 - y0) * .06);
  await over(el.animate([
    { transform: `translate(${x0}px, ${y0}px)`, easing: "cubic-bezier(.4, 0, .8, .6)" },
    { transform: `translate(${(x0 + x1) / 2}px, ${(y0 + y1) / 2 - lift}px) scale(${(1.08 + k) / 2})`, offset: .45, easing: "cubic-bezier(.2, .4, .2, 1)" },
    { transform: `translate(${x1}px, ${y1}px) scale(${k})` },
  ], { duration: Math.min(520, 300 + Math.hypot(x1 - x0, y1 - y0) * .22), delay: LAUNCH, fill: "backwards" }));
  el.remove();
}
// from: the square it was taken from, if we saw that. It waits, faint, in its place until the piece arrives.
export async function deliver(piece, from, slot, landed) {
  if (from && !still()) {
    slot.classList.add("due");
    try { await carry(piece, from, slot.getBoundingClientRect()); } finally { slot.classList.remove("due"); }
  }
  if (landed) landed();
  play(slot, [{ backgroundColor: "var(--accent)" }, { backgroundColor: "transparent" }], { duration: 700, easing: "ease-out", pseudoElement: "::after" });
}
// A king with no way out is laid down, as at a real board.
export function topple(el) {
  el.getAnimations().forEach((a) => a.cancel());
  el.classList.add("down");
  play(el, [{ rotate: "0deg", easing: "cubic-bezier(.6, 0, .9, .5)" }, { rotate: "86deg", offset: .72, easing: "ease-out" }, { rotate: "82.5deg", offset: .86, easing: "ease-in" }, { rotate: "84deg" }], { duration: 620, delay: 260, fill: "backwards" });
}
