// The game review: every board side by side, stepping through one shared list of moves.
import { h, fill, icon } from "/dom.js";
import { BoardView, INDEX } from "/board.js";
import { Review, GRADES } from "/grade.js";
import { gauge, setGauge, forWhite } from "/live.js";
import * as engine from "/engine.js";

const TYPES = ["P", "N", "B", "R", "Q"], WORD = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen" };
const REASON = { checkmate: "by checkmate", timeout: "on time", resignation: "by resignation", abandonment: "because a player left", repetition: "by repetition", agreement: "by agreement" };
const reviews = new Map();              // game id -> Review, kept while the page is open
const clock = (t) => t < 20 ? `0:${t.toFixed(1).padStart(4, "0")}` : `${Math.floor(Math.ceil(t) / 60)}:${String(Math.ceil(t) % 60).padStart(2, "0")}`;
const team = (names, side) => names.filter((_, i) => engine.TEAM[i] === side).join(" & ");
export const badge = (g) => h("i.badge." + g, { title: GRADES[g][0], "aria-label": GRADES[g][0] }, GRADES[g][2] ? icon(GRADES[g][2]) : GRADES[g][1]);

export class ReviewScreen {
  constructor(el, { onclose, sound }) {
    this.el = el; this.onclose = onclose; this.sound = sound; this.r = null;
    addEventListener("keydown", (e) => {
      if (!this.r || /INPUT|TEXTAREA/.test(e.target.tagName) || document.querySelector("dialog[open]")) return;
      const to = { ArrowLeft: this.at - 1, ArrowRight: this.at + 1, Home: 0, End: this.r.steps.length }[e.key];
      if (to !== undefined) { e.preventDefault(); this.go(to); }
      if (e.key === "Escape") this.close();
    });
  }
  get open() { return !!this.r; }
  show(game, key, you) {
    this.r = reviews.get(key) || new Review(game);
    reviews.set(key, this.r);
    this.tab = "Moves"; this.at = 0;
    const seat = game.seats.indexOf(you);
    this.side = seat >= 0 ? engine.TEAM[seat] : 0;
    // Your own board first, as when you played.
    const n = game.opening.length, left = seat >= 0 ? seat >> 1 : 0;
    this.cols = [left, ...[...Array(n).keys()].filter((b) => b !== left)].map((b) => this.column(b));
    this.build();
    this.el.hidden = false;
    this.go(1);
    this.work();
  }
  close() { if (this.r) { this.r = null; this.el.hidden = true; this.el.replaceChildren(); this.onclose(); } }
  work() {
    const r = this.r;
    if (r.done) return;
    this.failed = !engine.usable();
    if (this.failed) return this.draw();
    // Results come in fast, so redraw a few times a second at most.
    const told = () => { this.due ??= setTimeout(() => { this.due = null; if (this.r === r) this.draw(); }, 120); };
    r.run(() => this.r === r, told).catch(() => { this.failed = true; if (this.r === r) this.draw(); });
  }

  column(b) {
    const view = new BoardView(), bottom = engine.TEAM[b * 2] === this.side ? 0 : 1, meter = gauge();
    view.orient(bottom === 1);
    const marks = h("div.over");
    view.el.append(marks);
    const bars = [1 - bottom, bottom].map((c) => {
      const name = this.r.game.names[b * 2 + c];
      return h("div.bar", null, h("span.disc", null, h("span.pc." + (c ? "bP" : "wP"))), h("div.who", null, h("b", null, name), h("small", null, c ? "Black" : "White")),
        h("div.pocket", null, TYPES.map((t) => h("div.slot", null, h("div.pc." + (c ? "b" : "w") + t), h("i")))), h("div.time"));
    });
    return { b, view, bottom, meter, marks, bars, el: h("div.col.evals", null, bars[0], h("div.with", null, meter, view.el), bars[1], h("div.flow", null, `Board ${b + 1}`)) };
  }
  build() {
    const g = this.r.game, w = g.result.winner, n = this.r.steps.length;
    const key = (label, name, go) => h("button", { "aria-label": name, title: name, onclick: go }, icon(label));
    this.wait = h("div.wait", { "data-hold": "" });
    this.graph = h("div.graph", { onpointerdown: (e) => { const r = this.graph.getBoundingClientRect(); this.go(Math.round((e.clientX - r.left) / r.width * n)); } });
    this.note = h("div.note", { role: "status" }); this.nav = h("nav"); this.body = h("div.body");
    this.el.style.setProperty("--n", this.cols.length);
    this.el.replaceChildren(h("div.plates" + (this.cols.length > 2 ? ".three" : ""), null, this.cols.map((c) => c.el)),
      h("div.ticket", null,
        h("div.top", null, h("h2", null, "Game review"), h("p", null, (w === null ? "Draw " : `${team(g.names, w)} won `) + REASON[g.result.reason]),
          h("button.x", { "aria-label": "Close the review", onclick: () => this.close() }, icon("close"))),
        this.wait, this.graph, this.note,
        h("div.keys", null, key("first", "First move", () => this.go(0)), key("back", "Back", () => this.go(this.at - 1)), key("next", "Forward", () => this.go(this.at + 1)), key("last", "Last move", () => this.go(n))),
        this.nav, this.body,
        h("p.credit", null, "Analysis by Fairy-Stockfish 1.1.12, free software (GPL-3.0). ", engine.CREDIT.map(([t, url], i) => [i ? " · " : "", h("a", { href: url, target: "_blank", rel: "noopener" }, t)]))));
  }

  go(to) {
    const was = this.at;
    this.at = Math.max(0, Math.min(this.r.steps.length, to));
    const s = this.r.steps[this.at - 1];
    if (this.at === was + 1 && s?.m) this.sound(s.san);
    this.draw();
  }
  draw() {
    const r = this.r, i = this.at, frame = r.frames[i], step = r.steps[i - 1], g = step && r.grades[i - 1];
    const front = this.cols.find((c) => step?.m && c.b === step.b);
    if (front || !i) for (const c of this.cols) c.el.classList.toggle("ahead", c === (front || this.cols[0]));
    for (const c of this.cols) {
      const s = frame[c.b], here = step?.m && step.b === c.b, marks = [];
      c.view.setPosition(s.pos, s.last, s.promoted);
      for (const q of s.last || []) if (q !== null) marks.push([q, "hl"]);
      if (s.check !== null) marks.push([s.check, "chk"]);
      if (s.stolen !== null) marks.push([s.stolen, "stolen"]);
      if (g?.better?.o === c.b) marks.push([g.better.q, "take"]);
      c.view.setMarks(marks);
      c.view.fall(step?.san?.endsWith("#") && here ? s.check : null);
      c.el.classList.toggle("here", !!here);
      const known = r.known.get(engine.fen(s, r.rules));
      c.meter.hidden = !!this.failed;
      setGauge(c.meter, known ? forWhite(s, known.pts) : null, known?.line, c.bottom === 1);
      this.over(c, here && g ? g : null, step, r.frames[i - 1]?.[c.b]);
      c.bars.forEach((bar, k) => {
        const color = k ? c.bottom : 1 - c.bottom;
        bar.querySelectorAll(".slot").forEach((el, t) => { const n = s.pockets[color][TYPES[t]]; el.classList.toggle("has", n > 0); el.lastChild.textContent = n > 1 ? n : ""; });
        bar.lastChild.textContent = step ? clock(step.clocks[c.b][color]) : "";
        bar.classList.toggle("turn", s.turn === color);
      });
    }
    this.drawNote(step, g);
    this.drawGraph();
    fill(this.nav, this.tab, () => ["Moves", "Summary"].map((t) => h("button", { "aria-pressed": String(t === this.tab), onclick: () => { this.tab = t; this.draw(); } }, t)));
    this.tab === "Moves" ? this.drawMoves() : this.drawReport();
  }
  // The grade on the square, and an arrow or a ghost piece for what was better.
  over(c, g, step, before) {
    fill(c.marks, g && [this.at, g.grade, g.best], () => {
      if (!g) return [];
      const spot = (sq) => { const [x, y] = c.view.xy(sq); return [x + .5, y + .5]; }, out = [];
      const [x, y] = spot(this.r.frames[this.at][c.b].last[1]);
      if (!g.same && g.best && !["best", "excellent", "forced", "brilliant"].includes(g.grade)) {
        const [bx, by] = spot(INDEX(g.best.slice(2, 4)));
        if (g.best[1] === "@") out.push(h("div.ghost.pc." + (before.turn ? "b" : "w") + g.best[0], { style: `left:${(bx - .5) * 12.5}%;top:${(by - .5) * 12.5}%` }));
        else {
          const [ax, ay] = spot(INDEX(g.best)), d = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / d, uy = (by - ay) / d, tx = bx - ux * .42, ty = by - uy * .42;
          const holder = h("div.arrow");
          holder.innerHTML = `<svg viewBox="0 0 8 8" aria-hidden="true"><path d="M${ax + ux * .3} ${ay + uy * .3}L${tx} ${ty}"/><polygon points="${bx - ux * .05},${by - uy * .05} ${tx - uy * .24},${ty + ux * .24} ${tx + uy * .24},${ty - ux * .24}"/></svg>`;
          out.push(holder);
        }
      }
      const pin = badge(g.grade);
      pin.style.left = Math.min(7.72, x + .42) * 12.5 + "%"; pin.style.top = Math.max(.28, y - .42) * 12.5 + "%";
      return [...out, pin];
    });
  }
  drawNote(step, g) {
    const r = this.r, name = step && r.game.names[r.seat(this.at - 1)];
    fill(this.note, [this.at, g, this.failed], () => {
      if (!step) return h("p", null, "The opening position.");
      if (!step.m) {
        const what = `${name} hands the ${WORD[step.give]} to ${r.game.names[step.to * 2 + ((engine.TEAM[step.seat] + step.to) & 1)]}`;
        return g ? [h("b", null, badge(g.grade), h("span", null, `${what} `, h("em", { className: g.grade }, GRADES[g.grade][0]))), h("p", null, r.explain(this.at - 1))] : h("p", null, what + ".");
      }
      if (this.failed) return [h("b", null, `${name}: ${step.san}`), h("p", null, "This browser can't run Stockfish, so there are no grades. You can still step through the game.")];
      if (!g) return [h("b", null, `${name}: ${step.san}`), h("p", null, "Not analysed yet.")];
      return [h("b", null, badge(g.grade), h("span", null, `${step.san} `, h("em", { className: g.grade }, GRADES[g.grade][0]))),
        h("p", null, r.explain(this.at - 1), !g.same && g.bestSan && !g.better && !["best", "forced", "excellent", "brilliant"].includes(g.grade) && [" Better was ", h("strong", null, g.bestSan), "."])];
    });
  }
  drawGraph() {
    const r = this.r, n = r.steps.length, up = this.side === 0 ? (v) => 100 - v : (v) => v;
    fill(this.graph, [r.version, this.at, r.done, this.failed], () => {
      if (this.failed) return [];
      const x = (i) => i / n * 300, y = (i) => up(r.odds[i]), known = [...r.odds.keys()].filter((i) => r.odds[i] !== undefined), pts = known.map((i) => `${x(i).toFixed(1)} ${y(i).toFixed(1)}`), end = x(known.at(-1) ?? 0);
      const dots = r.grades.map((g, i) => g && ["brilliant", "great", "mistake", "blunder"].includes(g.grade) && r.odds[i + 1] !== undefined
        ? `<i class="dot ${g.grade}" style="left:${(i + 1) / n * 100}%;top:${y(i + 1)}%"></i>` : "").join("");
      const holder = h("div.plot", { title: "Winning chances through the game. Click to jump." });
      holder.innerHTML = `<svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">${pts.length > 1 ? `<path class="fill" d="M0 100L${pts.join("L")}L${end} 100Z"/><path class="line" d="M${pts.join("L")}"/>` : ""}<path class="half" d="M0 50H300"/><path class="now" d="M${x(this.at)} 0V100"/></svg>${dots}`;
      const now = r.odds[this.at];
      return [holder, h("div.chances", null, h("span", null, team(r.game.names, this.side)), r.done || now !== undefined ? h("b", null, now === undefined ? "" : Math.round(this.side ? 100 - now : now) + "%") : h("b", null, "…"),
        !r.done && h("small", null, `Analysing: ${Math.round(r.progress * 100)}%`))];
    });
  }
  drawMoves() {
    const r = this.r, n = this.cols.length, keep = this.body.querySelector(".rail");
    fill(this.body, ["moves"], () => {
      // Boards are columns; reading down gives the order things happened in.
      const rail = h("div.rail", { style: `--n:${n}` }, this.cols.map((c) => h("h3", null, `Board ${c.b + 1}`)));
      let row = 2, last = -1;
      this.links = [];
      r.steps.forEach((s, i) => {
        const col = this.cols.findIndex((c) => c.b === (s.m ? s.b : s.to));
        if (col <= last) row++;
        last = col;
        const b = h("button" + (s.m ? "" : ".hand"), { style: `grid-area:${row}/${col + 1}`, onclick: () => this.go(i + 1) },
          h("span", null, s.m ? s.san : `+ ${WORD[s.give]}`));
        b.dataset.c = s.m ? r.seat(i) & 1 : "";
        rail.append(b); this.links[i + 1] = b;
      });
      return rail;
    });
    this.links.forEach((b, i) => {
      const g = r.grades[i - 1];
      if (g && b.graded !== g.grade) { b.graded = g.grade; b.querySelector(".badge")?.remove(); b.append(badge(g.grade)); }
      b.classList.toggle("on", i === this.at);
    });
    const on = this.links[this.at];
    if (on && (this.shown !== this.at || !keep)) {
      this.shown = this.at;
      const top = on.offsetTop - this.body.offsetTop;
      if (top < this.body.scrollTop + 40 || top > this.body.scrollTop + this.body.clientHeight - 60) this.body.scrollTop = top - this.body.clientHeight / 2;
    }
  }
  drawReport() {
    const r = this.r;
    fill(this.body, ["report", r.version, r.done, this.failed], () => {
      if (this.failed) return h("p", null, "No summary: this browser can't run Stockfish.");
      const all = r.players(), order = [this.side, 1 - this.side].flatMap((t) => all.filter((p) => p.team === t));
      const cell = (p) => h("th" + (p.team === this.side ? "" : ".them"), { title: p.name }, h("b", null, p.name), h("strong", null, p.accuracy === null ? "–" : p.accuracy.toFixed(1)));
      return [h("table.report", null, h("thead", null, h("tr", null, h("td", null, "Accuracy"), order.map(cell))),
        h("tbody", null, Object.entries(GRADES).map(([k, [name]]) => h("tr." + k, null, h("td", null, badge(k), name), order.map((p) => h("td" + (p.counts[k] ? "" : ".none"), null, p.counts[k])))))),
      h("p.small", null, "Stockfish judges each board on its own, and we add the boards up with what each capture is worth to a teammate. It can't see the clocks or what you said to each other, so take the grades as a good guess.")];
    });
  }
}
