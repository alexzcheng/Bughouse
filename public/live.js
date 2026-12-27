// Live evals for people watching a game: a bar beside each board, White's share against Black's.
import { h } from "/dom.js";
import * as engine from "/engine.js";

export const gauge = () => h("div.bar-eval", { role: "img" }, h("i"), h("b"));
/* white: centipawns for White, or null while unknown. flip: Black at the bottom. */
export function setGauge(el, white, line, flip, turn) {
  el.classList.toggle("flip", flip); el.classList.toggle("idle", white === null);
  const share = white === null ? 50 : Math.max(4, Math.min(96, engine.chance(white)));
  el.firstChild.style.height = share + "%";
  const text = white === null ? "" : line?.mate ? "M" + Math.abs(line.mate) : Math.abs(white) >= 3000 ? "#" : (Math.abs(white) / 100).toFixed(Math.abs(white) < 995 ? 1 : 0);
  el.lastChild.textContent = text;
  el.classList.toggle("dark", white !== null && white < 0);
  const who = white === null ? "Working it out" : Math.abs(white) < 30 ? "About even" : `${white > 0 ? "White" : "Black"} is better`;
  const label = engine.needsPiece(line) ? `${white > 0 ? "White" : "Black"} wins if the right piece arrives` : text ? `${who} (${text})` : who;
  if (el.title !== label) { el.title = label; el.setAttribute("aria-label", label); }
}
export const forWhite = (state, pts) => (state.turn ? -pts : pts);

const LOOKS = [200, 700, 2500];     // ms per visit; each picks up where the last left off
/* source() gives {id, rules, boards} to watch, or null. told() is called when a score changes. */
export class Live {
  constructor(source, told) { this.source = source; this.told = told; this.seen = []; this.id = null; }
  key(g, b) { return engine.fen(g.boards[b], g.rules); }
  // White's score on a board, or null. An old score stays up until the new one is in.
  read(b) { return this.seen[b] || null; }
  poke() {
    const g = this.source();
    if (g && g.id !== this.id) { this.id = g.id; this.seen = []; }
    if (this.busy !== undefined && (!g || this.key(g, this.busy) !== this.at)) engine.hush("live");
    if (g && !this.running && engine.usable()) this.run();
  }
  async run() {
    this.running = true;
    try {
      for (let g; (g = this.source()) && g.id === this.id;) {
        // Whichever board has had the least thought about its present position.
        const looks = g.boards.map((_, b) => this.seen[b]?.key === this.key(g, b) ? this.seen[b].looks : 0);
        const b = looks.indexOf(Math.min(...looks));
        if (looks[b] >= LOOKS.length) break;
        const state = g.boards[b];
        this.busy = b; this.at = this.key(g, b);
        const [line] = await engine.search(state, g.rules, "movetime " + LOOKS[looks[b]], { tag: "live" });
        this.busy = undefined;
        if (this.id !== g.id) continue;
        this.seen[b] = { key: this.at, looks: looks[b] + 1, line, state, pts: engine.points(line, state) };
        this.told();
      }
    } catch { this.told(); }        // the engine would not start: the bars go away
    this.busy = undefined; this.running = false;
  }
}
