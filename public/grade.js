/* Grading a finished game. Stockfish scores one board at a time, so each move is judged on
   the boards added together: its own board, plus what the pieces it hands over are worth next door. */
import { INDEX, NAME } from "/board.js";
import * as engine from "/engine.js";
const { TEAM, points, chance, forTeam0 } = engine;

export const GRADES = {
  brilliant: ["Brilliant", "!!"], great: ["Great", "!"], best: ["Best", "", "star"], excellent: ["Excellent", "", "check"], good: ["Good", "", "dot"],
  forced: ["Forced", "", "arrow"], inaccuracy: ["Inaccuracy", "?!"], mistake: ["Mistake", "?"], blunder: ["Blunder", "??"],
};
const WORTH = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 99 };
const WORD = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen" };

// ---- just enough chess to follow a line and count attackers ------------------
const color = (ch) => (ch === ch.toUpperCase() ? 0 : 1);
const RAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const HOPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const on = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
export function attackers(pos, sq, by) {
  const f = sq & 7, r = sq >> 3, out = [], is = (q, t) => pos[q] !== "." && color(pos[q]) === by && t.includes(pos[q].toUpperCase());
  for (const [x, y] of HOPS) if (on(f + x, r + y) && is((r + y) * 8 + f + x, "N")) out.push((r + y) * 8 + f + x);
  const pawn = by === 0 ? r - 1 : r + 1;
  for (const x of [f - 1, f + 1]) if (on(x, pawn) && is(pawn * 8 + x, "P")) out.push(pawn * 8 + x);
  RAYS.forEach(([x, y], i) => {
    for (let k = 1; on(f + x * k, r + y * k); k++) {
      const q = (r + y * k) * 8 + f + x * k;
      if (pos[q] === ".") continue;
      if (is(q, i < 4 ? "RQ" : "BQ") || (k === 1 && is(q, "K"))) out.push(q);
      break;
    }
  });
  return out;
}
// What `by` wins by starting to take on a square, if both sides take sensibly.
function takes(pos, sq, by) {
  if (pos[sq] === ".") return 0;
  const from = attackers(pos, sq, by).sort((a, b) => WORTH[pos[a].toUpperCase()] - WORTH[pos[b].toUpperCase()])[0];
  if (from === undefined) return 0;
  const next = [...pos]; next[sq] = pos[from]; next[from] = ".";
  if (pos[from].toUpperCase() === "K" && attackers(next, sq, 1 - by).length) return 0;
  return Math.max(0, WORTH[pos[sq].toUpperCase()] - takes(next, sq, 1 - by));
}
// Play an engine move on {pos, promoted, turn}. Returns the piece type taken, or null.
function push(p, mv) {
  const to = INDEX(mv.slice(2, 4)), us = p.turn;
  p.turn = 1 - us;
  if (mv[1] === "@") { p.pos[to] = us ? mv[0].toLowerCase() : mv[0]; return null; }
  const from = INDEX(mv), ch = p.pos[from], type = ch.toUpperCase();
  if (type === "K" && ((p.pos[to] !== "." && color(p.pos[to]) === us) || Math.abs(from - to) === 2)) {
    const right = to > from, row = from & ~7, rook = p.pos[to] !== "." ? to : right ? from + 3 : from - 4, r = p.pos[rook];
    p.pos[from] = p.pos[rook] = "."; p.pos[row + (right ? 6 : 2)] = ch; p.pos[row + (right ? 5 : 3)] = r;
    return null;
  }
  let at = to;
  if (type === "P" && p.pos[to] === "." && (from & 7) !== (to & 7)) at = to + (us ? 8 : -8);
  const took = p.pos[at] === "." ? null : p.promoted.has(at) ? "P" : p.pos[at].toUpperCase();
  p.pos[at] = "."; p.promoted.delete(at);
  p.pos[from] = "."; p.pos[to] = mv[4] ? (us ? mv[4] : mv[4].toUpperCase()) : ch;
  if (p.promoted.delete(from) || mv[4]) p.promoted.add(to);
  return took;
}
// Short notation for an engine move.
export function san(state, mv) {
  if (mv[1] === "@") return mv;
  const pos = [...state.pos], from = INDEX(mv), to = INDEX(mv.slice(2, 4)), type = pos[from].toUpperCase(), us = color(pos[from]);
  if (type === "K" && ((pos[to] !== "." && color(pos[to]) === us) || Math.abs(from - to) === 2)) return to > from ? "O-O" : "O-O-O";
  const x = pos[to] !== "." || (type === "P" && (from & 7) !== (to & 7)) ? "x" : "";
  if (type === "P") return (x && NAME(from)[0] + "x") + NAME(to) + (mv[4] ? "=" + mv[4].toUpperCase() : "");
  const twins = attackers(pos, to, us).filter((q) => q !== from && pos[q] === pos[from]);
  const which = !twins.length ? "" : twins.every((q) => (q & 7) !== (from & 7)) ? NAME(from)[0] : twins.every((q) => q >> 3 !== from >> 3) ? NAME(from)[1] : NAME(from);
  return type + which + x + NAME(to);
}

// ---- the review ---------------------------------------------------------------
export class Review {
  constructor(game) {
    this.game = game; this.rules = game.rules;
    this.steps = game.record;                       // every move and hand-over, in order
    this.frames = [game.opening];                   // all boards before step i is frames[i]
    for (const s of this.steps) this.frames.push(this.frames.at(-1).map((b, i) => s.set[i] || b));
    this.grades = [];                               // step -> {grade, loss, best, ...}
    this.odds = [];                                 // frame -> team 0's winning chances
    this.known = new Map();                         // position -> the best look at it so far
    this.asked = new Map();                         // searches already made or under way
    this.pass = 0; this.ticked = new Set();         // how far the work has got
    this.version = 0; this.done = false;
  }
  seat(i) { const s = this.steps[i]; return s.m ? s.b * 2 + this.frames[i][s.b].turn : s.seat; }
  nodes(share = 1) { return "nodes " + Math.round(Review.PASSES[this.pass] * share); }
  get progress() {
    const all = Review.PASSES.reduce((a, b) => a + b, 0), before = Review.PASSES.slice(0, this.pass).reduce((a, b) => a + b, 0);
    return this.done ? 1 : (before + Review.PASSES[this.pass] * this.ticked.size / (this.steps.length + 1)) / all;
  }
  // Boards repeat between moves, so each search is made once and shared.
  look(state, share = 1) {
    const place = engine.fen(state, this.rules), strength = Review.PASSES[this.pass] * share;
    const old = this.asked.get(place);
    if (old && old.strength >= strength) return old.got;
    const got = engine.search(state, this.rules, this.nodes(share)).then(([line]) => {
      const seen = { strength, line, pts: points(line, state) };
      if (!(this.known.get(place)?.strength > strength)) this.known.set(place, seen);
      return seen;
    });
    this.asked.set(place, { strength, got });
    return got;
  }
  target(seat) {
    const b = seat >> 1, n = this.game.opening.length;
    return n === 2 ? [1 - b] : this.rules.loop ? [(b + 1) % 3] : b === 1 ? [0, 2] : [1];
  }
  /* Pieces a line sends to other boards: the move, the answer, and any taking that follows. */
  swaps(state, pv) {
    const p = { pos: [...state.pos], promoted: new Set(state.promoted), turn: state.turn }, got = [[], []];
    for (let i = 0; i < pv.length && i < 8; i++) {
      const us = p.turn, took = push(p, pv[i]);
      if (took) got[us].push(took);
      else if (i > 1) break;
    }
    return got;
  }
  // What some pieces add to a team's side of a board, in centipawns.
  async gain(state, hand, types, share) {
    const pockets = state.pockets.map((q) => ({ ...q }));
    for (const t of types) pockets[hand][t]++;
    const [was, now] = await Promise.all([this.look(state, share), this.look({ ...state, pockets }, share)]);
    return Math.max(0, Math.min(1500, (now.pts - was.pts) * (state.turn === hand ? 1 : -1)));
  }
  // What those pieces are worth there, in centipawns for the player to move on board b.
  async parcel(frame, b, got) {
    const us = frame[b].turn;
    let sum = 0;
    for (const c of [0, 1]) {
      if (!got[c].length) continue;
      const seat = b * 2 + c, team = TEAM[seat];
      let most = 0;
      for (const o of this.target(seat)) most = Math.max(most, await this.gain(frame[o], (team + o) & 1, got[c], .3));
      sum += c === us ? most : -most;
    }
    return sum;
  }
  async total(frame) {        // team 0's score over every board
    const looks = await Promise.all(frame.map((state) => this.look(state)));
    return looks.reduce((sum, l, b) => sum + forTeam0(b, frame[b], l.pts), 0);
  }

  /* The whole game quickly, then again in depth. Moves are worked on side by side. */
  async run(alive, told) {
    while (this.job) await this.job.catch(() => {});
    if (this.done || !alive()) return;
    this.job = this.work(alive, told);
    try { await this.job; } finally { this.job = null; }
  }
  async work(alive, told) {
    const hands = (await engine.hire()) + 1, won = this.game.result.winner;
    for (; this.pass < Review.PASSES.length; this.pass++, this.ticked.clear()) {
      const left = [...Array(this.steps.length + 1).keys()].filter((i) => !this.ticked.has(i));
      const one = async () => {
        for (let i; alive() && (i = left.shift()) !== undefined;) {
          const total = this.total(this.frames[i]), step = this.steps[i], grade = !step ? null : step.m ? this.judge(i) : this.judgeGift(i);
          // However it ended, the last point is the result.
          const odds = i < this.steps.length ? chance(await total) : won === null ? 50 : won ? 0 : 100;
          const g = await grade;
          this.odds[i] = odds;
          if (g) this.grades[i] = g;
          this.ticked.add(i); this.version++;
          told();
        }
      };
      await Promise.all(Array.from({ length: hands }, one));
      if (!alive()) return;
    }
    this.pass--; this.done = true; this.version++;
    this.asked.clear();
    engine.trim();
    told();
  }

  // The middle player's choice of board: the piece is tried on both, as things stood when it was handed over.
  // Searched three times as deep as a move: any less and the better board changes from one run to the next.
  async judgeGift(i) {
    const { seat, give, to } = this.steps[i], frame = this.frames[i], team = TEAM[seat], other = 2 - to;
    const [here, there, total] = await Promise.all([...[to, other].map((o) => this.gain(frame[o], (team + o) & 1, [give], 3)), this.total(frame)]);
    const now = team ? -total : total, loss = Math.max(0, chance(now + there) - chance(now + here));
    return { grade: this.scale(loss), loss, here, there, other };
  }
  scale(loss) { return loss < .5 ? "best" : loss < 2 ? "excellent" : loss < 5 ? "good" : loss < 10 ? "inaccuracy" : loss < 20 ? "mistake" : "blunder"; }

  async judge(i) {
    const s = this.steps[i], frame = this.frames[i], state = frame[s.b], after = this.frames[i + 1], us = state.turn, sign = TEAM[s.b * 2 + us] === 0 ? 1 : -1;
    const mv = s.m.slice(0, 5), first = await this.look(state), best = first.line;
    let others = 0;
    for (const [b, o] of frame.entries()) if (b !== s.b) others += sign * forTeam0(b, o, (await this.look(o)).pts);
    const out = { san: s.san, sent: null };
    if (s.legal === 1 || !best) return { ...out, grade: "forced", loss: 0 };
    const same = best.move === mv, mates = s.san.endsWith("#");
    const mine = same ? best : (await engine.search(state, this.rules, this.nodes(.7), { only: mv }))[0];
    if (!mine) return { ...out, grade: "good", loss: 0 };
    const pays = async (line) => this.parcel(frame, s.b, this.swaps(state, line.pv));
    const worth = await pays(mine), other = same ? worth : await pays(best);
    // Promoting by taking a piece also hurts the player it came from.
    let theft = 0;
    if (s.m.length > 5) {
      const o = s.m.length > 7 ? +s.m[7] : 1 - s.b;
      theft = sign * (forTeam0(o, after[o], (await this.look(after[o])).pts) - forTeam0(o, frame[o], (await this.look(frame[o])).pts));
    }
    const could = chance(others + first.pts + other + (best.move[4] ? theft : 0)), did = mates ? 100 : chance(others + points(mine, state) + worth + theft);
    const loss = same || mates ? 0 : Math.max(0, could - did);
    Object.assign(out, { loss, had: could, has: did, best: best.move, bestSan: san(state, best.move), same });
    if (worth > 80 && this.swaps(state, [mv])[us].length) out.sent = [this.swaps(state, [mv])[us][0], worth];
    let grade = this.scale(loss);
    if (loss < 2 && !mates && s.legal > 3) grade = await this.special(i, grade, did, others, state, after[s.b], mv, best, same) || grade;
    return { ...out, grade };
  }
  /* Brilliant: a sound sacrifice a quick look misses. Great: the only good move, and not an obvious one. */
  async special(i, grade, did, others, state, then, mv, best, same) {
    const to = INDEX(mv.slice(2, 4)), type = (mv[1] === "@" ? mv[0] : state.pos[INDEX(mv)]).toUpperCase();
    const taken = state.pos[to] === "." ? 0 : WORTH[state.pos[to].toUpperCase()];
    if (state.last?.[1] === to && taken) return null;           // simply taking back
    const [quick] = await engine.search(state, this.rules, "nodes 1200");
    if (!quick || quick.move === mv) return null;
    const lost = type === "K" ? 0 : takes([...then.pos], to, 1 - state.turn) - taken;
    const [, second] = await engine.search(state, this.rules, this.nodes(.8), { lines: 2 });
    const next = second ? chance(others + points(second, state)) : 0;
    if (lost >= 2 && type !== "P" && did >= 45 && next < 90) return "brilliant";
    return same && did >= 35 && did - next >= 10 ? "great" : null;
  }

  // ---- summing up
  players() {
    return this.game.names.map((name, seat) => {
      const mine = this.grades.filter((g, i) => g && this.steps[i].m && this.seat(i) === seat);       // moves only
      const counts = Object.fromEntries(Object.keys(GRADES).map((k) => [k, mine.filter((g) => g.grade === k).length]));
      // Lichess's accuracy: per move from the chances it lost, then the plain and harmonic means averaged.
      const each = mine.filter((g) => g.grade !== "forced").map((g) => Math.max(3, Math.min(100, 103.1668 * Math.exp(-.04354 * g.loss) - 3.1669)));
      const accuracy = each.length ? (each.reduce((a, b) => a + b, 0) / each.length + each.length / each.reduce((a, b) => a + 1 / b, 0)) / 2 : null;
      return { name, seat, team: TEAM[seat], counts, accuracy, moves: mine.length };
    });
  }
  explain(i) {
    const g = this.grades[i], s = this.steps[i];
    if (!g) return "";
    if (!s.m) {
      const worth = (cp) => cp < 10 ? "almost nothing" : `about +${(cp / 100).toFixed(1)}`, a = worth(g.here), b = worth(g.there), on = `on board ${s.to + 1}`, off = `on board ${g.other + 1}`;
      const both = a === b ? `The ${WORD[s.give]} is worth ${a} on either board.` : `The ${WORD[s.give]} is worth ${a} ${on} and ${b.replace(/^about /, a[1] === "b" ? "" : "about ")} ${off}.`;
      return both + (g.loss < 2 ? (g.there > g.here + 20 ? " Either board was fine here." : "") : ` Better was board ${g.other + 1}.`);
    }
    const cost = Math.round(g.loss), then = this.target(this.seat(i));
    const say = {
      brilliant: "A sacrifice that works, and an easy one to miss.", great: "The only move that holds it together.", best: "The best move on the board.",
      excellent: "Almost as good as the best move.", good: "A solid move, but there was a better one.", forced: "The only legal move.",
      inaccuracy: `A little off. It cost ${cost}% of the winning chances.`, mistake: `This cost ${cost}% of the winning chances.`, blunder: `This threw away ${cost}% of the winning chances.`,
    }[g.grade];
    if (s.san.endsWith("#")) return "Checkmate.";
    return say + (g.sent ? ` The ${WORD[g.sent[0]]} it sends is worth about +${(g.sent[1] / 100).toFixed(1)} on board ${then.length > 1 ? "1 or 3" : then[0] + 1}.` : "");
  }
}
// Positions per search, each time round. Going deeper takes much longer and barely changes the grades.
Review.PASSES = [10000, 50000];
