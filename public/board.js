import { pieceClass } from "/pieces.js";
import { still, scoop, ring, setDown, hop, topple, LAUNCH } from "/motion.js";

export const NAME = (s) => "abcdefgh"[s & 7] + ((s >> 3) + 1);
export const INDEX = (n) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8;
export const START = "RNBQKBNR" + "P".repeat(8) + ".".repeat(32) + "p".repeat(8) + "rnbqkbnr";
// Before a Fischer random game nobody knows the back row yet.
export const UNKNOWN = START.replace(/[^Pp]/g, ".");
const SLIDE = 140;      // ms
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
  // Pieces are placed with the translate property: rotate and scale then turn about the piece, not the board.
  spot(s) { return this.xy(s).map((n) => n * 100 + "%").join(" "); }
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
        if (from === this.dragging) { this.dragging = null; setDown(el); }
        else if (!fresh) this.slide(el, from, s);
      } else {
        el = div("pc " + pieceClass(ch));
        this.el.append(el);
      }
      el.style.translate = this.spot(s);
      this.pieces.set(s, { ch, el });
    }
    for (const [s, p] of this.pieces) p.el.classList.toggle("was", promoted.includes(s));
    const live = last && !fresh && added.includes(last[1]);
    // Dropped in: set down on the square, and like any cup it leaves a ring.
    if (live && last[0] === null) {
      setDown(this.pieces.get(last[1]).el, !this.byHand);
      ring(this.el, this.at(last[1]), last[1] * 67 % 360);
    }
    for (const [s, p] of gone) {
      // What is left over was taken (en passant, from beside the arrival). It lies there until the spatula has it.
      if (live && !still()) { this.take(s, p); setTimeout(() => p.el.remove(), LAUNCH + 12); }
      else p.el.remove();
    }
  }
  // sends(piece, box): app.js says which way a taken piece travels, and throws it there.
  take(s, p) {
    const r = this.el.getBoundingClientRect(), [x, y] = this.xy(s), w = r.width / 8, white = p.ch === p.ch.toUpperCase();
    const right = this.sends ? this.sends(pieceClass(p.ch), p.el.classList.contains("was"), new DOMRect(r.left + x * w, r.top + y * w, w, w)) : true;
    scoop(this.el, this.at(s), white !== !!this.flip, right);
  }

  slide(el, from, to) {
    if (still()) return false;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ translate: this.spot(from), zIndex: 5 }, { translate: this.spot(to), zIndex: 5 }], { duration: SLIDE, easing: "cubic-bezier(.3, .1, .2, 1)" });
    if (/N$/.test(el.className)) hop(el, SLIDE + 30);
    return true;
  }
  // s: the square of a king that has been mated, or null.
  fall(s) {
    if (s === (this.fallen ?? null)) return;
    if (this.fallen != null) this.pieces.get(this.fallen)?.el.classList.remove("down");
    this.fallen = s;
    if (s !== null && this.pieces.has(s)) topple(this.pieces.get(s).el);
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
    p.el.style.translate = `${cx - r.left - c / 2}px ${cy - r.top - c / 2}px`;
  }
  // Put a dragged piece back on its square (after a move it is already placed).
  endDrag() {
    const p = this.pieces.get(this.dragging);
    if (p) { p.el.classList.remove("drag"); p.el.style.translate = this.spot(this.dragging); }
    this.dragging = null;
  }
}
