import { pieceClass } from "/pieces.js";

export const NAME = (s) => "abcdefgh"[s & 7] + ((s >> 3) + 1);
export const INDEX = (n) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8;
export const START = "RNBQKBNR" + "P".repeat(8) + ".".repeat(32) + "p".repeat(8) + "rnbqkbnr";
const div = (cls) => { const e = document.createElement("div"); e.className = cls; return e; };

export class BoardView {
  constructor() {
    this.el = div("board");
    this.pieces = new Map();    // square -> {ch, el}
    this.marks = [];
    this.flip = null;
    this.dragging = null;       // square whose piece follows the pointer
    new ResizeObserver(() => this.el.style.setProperty("--cell", this.el.clientWidth / 8 + "px")).observe(this.el);
  }

  xy(s) {
    const f = s & 7, r = s >> 3;
    return this.flip ? [7 - f, r] : [f, 7 - r];
  }
  place(el, s) {
    const [x, y] = this.xy(s);
    el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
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
    this.el.querySelectorAll(".coord").forEach((e) => e.remove());
    for (let i = 0; i < 8; i++) {
      const rank = div("coord r " + (i % 2 ? "on-d" : "on-l"));
      rank.textContent = flip ? i + 1 : 8 - i;
      rank.style.top = i * 12.5 + .8 + "%";
      const file = div("coord f " + (i % 2 ? "on-l" : "on-d"));
      file.textContent = "abcdefgh"[flip ? 7 - i : i];
      file.style.right = (7 - i) * 12.5 + .8 + "%";
      this.el.append(rank, file);
    }
    for (const { el } of this.pieces.values()) el.remove();
    this.pieces.clear();
  }

  setPosition(pos, last, promoted = []) {
    const fresh = this.pieces.size === 0;
    const gone = new Map(), added = [];
    for (const [s, p] of this.pieces) if (pos[s] !== p.ch) { gone.set(s, p); this.pieces.delete(s); }
    for (let s = 0; s < 64; s++) if (pos[s] !== "." && !this.pieces.has(s)) added.push(s);
    for (const s of added) {
      const ch = pos[s];
      // Reuse the element that left another square, so it slides over.
      let from = null;
      if (last && last[1] === s && last[0] !== null && gone.has(last[0])) from = last[0];
      else if (!(last && last[1] === s && last[0] === null))
        for (const [g, p] of gone) if (p.ch === ch) { from = g; break; }
      let el;
      if (from !== null) {
        el = gone.get(from).el;
        gone.delete(from);
        el.className = "pc " + pieceClass(ch);
      } else {
        el = div("pc " + pieceClass(ch) + (fresh ? "" : " land"));
        this.el.append(el);
      }
      this.pieces.set(s, { ch, el });
      this.place(el, s);
    }
    for (const p of gone.values()) p.el.remove();
    for (const [s, p] of this.pieces) {
      p.el.classList.toggle("was", promoted.includes(s));
      if (s !== this.dragging) { p.el.classList.remove("drag"); this.place(p.el, s); }
    }
  }

  // list of [square, class]
  setMarks(list) {
    const key = JSON.stringify(list);
    if (key === this.markKey) return;
    this.markKey = key;
    this.marks.forEach((m) => m.remove());
    this.marks = list.map(([s, cls]) => { const e = div("sq " + cls); this.place(e, s); return e; });
    // marks go under the pieces, which come later in the stacking order
    this.el.prepend(...this.marks);
    this.markKey = key;
  }

  dragTo(s, cx, cy) {
    const p = this.pieces.get(s);
    if (!p) return;
    this.dragging = s;
    const r = this.el.getBoundingClientRect(), c = r.width / 8;
    p.el.classList.add("drag");
    p.el.style.transform = `translate(${cx - r.left - c / 2}px, ${cy - r.top - c / 2}px)`;
  }
  endDrag(snap = false) {
    const p = this.pieces.get(this.dragging);
    this.dragging = null;
    if (!p) return;
    for (const [s, q] of this.pieces) if (q === p) this.place(p.el, s);
    if (snap) { p.el.offsetWidth; }     // land where it was let go, without a slide
    p.el.classList.remove("drag");
  }
}
