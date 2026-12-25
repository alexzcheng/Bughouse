import { pieceClass } from "/pieces.js";

export const NAME = (s) => "abcdefgh"[s & 7] + ((s >> 3) + 1);
export const INDEX = (n) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8;
export const START = "RNBQKBNR" + "P".repeat(8) + ".".repeat(32) + "p".repeat(8) + "rnbqkbnr";
// Before a Fischer random game nobody knows the back row yet.
export const UNKNOWN = START.replace(/[^Pp]/g, ".");
const SLIDE = 100;      // ms
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const div = (cls) => { const e = document.createElement("div"); e.className = cls; return e; };

export class BoardView {
  constructor() {
    this.el = div("board");
    // Highlights are painted by the squares themselves, so they can't drift
    // from the board pattern however the browser rounds pixels.
    this.grid = div("squares");
    this.el.append(this.grid);
    this.cells = [];            // square -> element
    this.pieces = new Map();    // square -> {ch, el}
    this.flip = null;
    this.dragging = null;       // square whose piece follows the pointer
    new ResizeObserver(() => this.el.style.setProperty("--cell", this.el.clientWidth / 8 + "px")).observe(this.el);
  }

  xy(s) {
    const f = s & 7, r = s >> 3;
    return this.flip ? [7 - f, r] : [f, 7 - r];
  }
  at(s) {
    const [x, y] = this.xy(s);
    return `translate(${x * 100}%, ${y * 100}%)`;
  }
  squareAt(cx, cy) {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor((cx - r.left) / r.width * 8), y = Math.floor((cy - r.top) / r.height * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return this.flip ? y * 8 + 7 - x : (7 - y) * 8 + x;
  }

  orient(flip) {
    if (flip === this.flip) return;
    this.flip = flip;
    this.grid.replaceChildren();
    for (let i = 0; i < 64; i++) {
      const x = i & 7, y = i >> 3, s = flip ? y * 8 + 7 - x : (7 - y) * 8 + x;
      const cell = this.cells[s] = div("");
      cell.base = "cell " + ((x + y) % 2 ? "d" : "l");
      cell.className = cell.base;
      if (x === 0) cell.append(Object.assign(div("coord r"), { textContent: (s >> 3) + 1 }));
      if (y === 7) cell.append(Object.assign(div("coord f"), { textContent: "abcdefgh"[s & 7] }));
      this.grid.append(cell);
    }
    this.markKey = null;
    for (const { el } of this.pieces.values()) el.remove();
    this.pieces.clear();
  }

  setPosition(pos, last, promoted = []) {
    const fresh = this.pieces.size === 0;
    const gone = new Map(), added = [];
    for (const [s, p] of this.pieces) if (pos[s] !== p.ch) { gone.set(s, p); this.pieces.delete(s); }
    for (let s = 0; s < 64; s++) if (pos[s] !== "." && !this.pieces.has(s)) added.push(s);
    let sliding = false;
    for (const s of added) {
      const ch = pos[s], arrived = last && last[1] === s;
      // Reuse the element that left another square, so it slides over.
      let from = null;
      if (arrived && last[0] !== null && gone.has(last[0])) from = last[0];
      else if (!(arrived && last[0] === null))
        for (const [g, p] of gone) if (p.ch === ch) { from = g; break; }
      let el;
      if (from !== null) {
        el = gone.get(from).el;
        gone.delete(from);
        el.className = "pc " + pieceClass(ch);
        // A piece let go by hand is already there: it just settles, no slide.
        if (from === this.dragging) this.dragging = null;
        else if (!fresh && this.slide(el, from, s)) sliding = true;
      } else {
        el = div("pc " + pieceClass(ch));
        this.el.append(el);
      }
      el.style.transform = this.at(s);
      this.pieces.set(s, { ch, el });
    }
    for (const [s, p] of this.pieces) p.el.classList.toggle("was", promoted.includes(s));
    // A captured piece stays put until the capturing piece reaches it.
    for (const [s, p] of gone) {
      if (sliding && last && last[1] === s) setTimeout(() => p.el.remove(), SLIDE * .7);
      else p.el.remove();
    }
  }

  slide(el, from, to) {
    if (calm.matches || document.hidden) return false;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ transform: this.at(from), zIndex: 5 }, { transform: this.at(to), zIndex: 5 }],
      { duration: SLIDE, easing: "cubic-bezier(.2, .6, .35, 1)" });
    return true;
  }

  // list of [square, class]
  setMarks(list) {
    const key = JSON.stringify(list);
    if (key === this.markKey) return;
    this.markKey = key;
    const by = {};
    for (const [s, cls] of list) by[s] = (by[s] || "") + " " + cls;
    this.cells.forEach((c, s) => { c.className = c.base + (by[s] || ""); });
  }

  dragTo(s, cx, cy) {
    const p = this.pieces.get(s);
    if (!p) return;
    this.dragging = s;
    const r = this.el.getBoundingClientRect(), c = r.width / 8;
    p.el.getAnimations().forEach((a) => a.cancel());
    p.el.classList.add("drag");
    p.el.style.transform = `translate(${cx - r.left - c / 2}px, ${cy - r.top - c / 2}px)`;
  }
  // Put a dragged piece back on its square (after a move it is already placed).
  endDrag() {
    const p = this.pieces.get(this.dragging);
    if (p) { p.el.classList.remove("drag"); p.el.style.transform = this.at(this.dragging); }
    this.dragging = null;
  }
}
