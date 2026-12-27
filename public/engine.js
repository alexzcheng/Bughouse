// Fairy-Stockfish, running in this browser. It judges one bughouse board at a time;
// putting the boards together is up to us (see `total`).
import { NAME } from "/board.js";

const DIR = "/fairy-stockfish-1.1.12/";
export const TEAM = [0, 1, 1, 0, 0, 1];
export const CREDIT = [["Licence", DIR + "Copying.txt"], ["Authors", DIR + "AUTHORS"], ["Source code", "https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/1.1.12"]];
// Bughouse without drops on the opponent's back rank.
const HOUSE = "[housebug:bughouse]\ndropRegionWhite = *1 *2 *3 *4 *5 *6 *7\ndropRegionBlack = *2 *3 *4 *5 *6 *7 *8\n";

let broken = null;
// It needs shared memory. Safari 26.2 has it, but crashes on it (WebKit bug 303387).
export function usable() {
  if (broken === null) broken = !(self.crossOriginIsolated && self.SharedArrayBuffer && self.WebAssembly) || /version\/26\.2\b/i.test(navigator.userAgent);
  return !broken;
}

let script, boot = null;
class Cook {
  // Send some commands and collect what it says up to the line that ends the answer.
  ask(commands, end) {
    return new Promise((done) => {
      const said = [];
      this.heard = (line) => { said.push(line); if (line.startsWith(end)) { this.heard = null; done(said); } };
      for (const c of commands) this.sf.postMessage(c);
    });
  }
  async load() {
    script ??= new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = DIR + "stockfish.js"; s.onload = ok; s.onerror = no;
      document.head.append(s);
    });
    await script;
    this.sf = await self.Stockfish({ wasmMemory: memory() });
    this.sf.addMessageListener((line) => this.heard?.(line));
    const said = await this.ask(["uci"], "uciok");
    if (!said.some((l) => l.includes("var bughouse"))) throw new Error("no bughouse");
    this.sf.FS.writeFile("/house.ini", HOUSE);
    await this.ask(["setoption name Use NNUE value false", "setoption name Threads value 1", "setoption name Hash value 16", "setoption name VariantPath value /house.ini", "isready"], "readyok");
    return this;
  }
}
function memory() {
  // Phones may refuse the 2 GB the engine would otherwise reserve.
  for (const maximum of [4096, 2048]) try { return new WebAssembly.Memory({ initial: 2048, maximum, shared: true }); } catch { /* try less */ }
  throw new Error("no memory");
}
const cooks = [], idle = [], line = [];      // every copy, those with nothing to do, and searches waiting for one
const free = (cook) => { const next = line.shift(); next ? next(cook) : idle.push(cook); };
const take = () => idle.length ? Promise.resolve(idle.pop()) : new Promise((r) => line.push(r));
const add = async () => { const cook = await new Cook().load(); cooks.push(cook); free(cook); };
export function start() {
  return boot ??= Promise.race([usable() ? add() : Promise.reject(new Error("unsupported")), new Promise((_, no) => setTimeout(no, 30000, new Error("too slow")))])
    .catch((e) => { broken = true; throw e; });
}
/* Bring in more copies for a review. They work side by side, one core each. A phone has less
   memory to give, so it gets two; everyone else keeps two cores back for the page itself. */
export const staff = () => (matchMedia("(pointer: coarse)").matches ? 2 : Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)));
let hiring = null;
export async function hire(n = staff()) {
  await start();
  hiring ??= Promise.allSettled(Array.from({ length: Math.max(0, n - cooks.length) }, add)).then(() => { hiring = null; });
  return n;
}
// Send the extra copies home, once they are idle.
export function trim() {
  for (const cook of [...idle]) if (cooks.length > 1) {
    idle.splice(idle.indexOf(cook), 1); cooks.splice(cooks.indexOf(cook), 1);
    cook.sf.terminate?.();
  }
}

export function fen(s, rules) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = "", gap = 0;
    for (let f = 0; f < 8; f++) {
      const q = r * 8 + f, ch = s.pos[q];
      if (ch === ".") { gap++; continue; }
      row += (gap || "") + ch + (s.promoted.includes(q) ? "~" : ""); gap = 0;
    }
    rows.push(row + (gap || ""));
  }
  const hand = s.pockets.map((p, c) => Object.entries(p).map(([t, n]) => (c ? t.toLowerCase() : t).repeat(n)).join("")).join("");
  // Fischer random names each rook by its file.
  const castles = Object.entries(s.castling).map(([k, q]) => rules.fischer ? (k < "a" ? "ABCDEFGH" : "abcdefgh")[q & 7] : k).join("");
  return `${rows.join("/")}[${hand}] ${s.turn ? "b" : "w"} ${castles || "-"} ${s.ep === null ? "-" : NAME(s.ep)} 0 1`;
}

/* Search a position. go: "nodes 50000" or "movetime 300". only: the one move to look at.
   lines: how many of the best moves to rank. Moves the house rules forbid are left out.
   Returns [{move, cp, mate, pv}], best first; cp and mate are for the side to move. */
export async function search(state, rules, go, { only, lines = 1, tag } = {}) {
  await start();
  const cook = await take();
  try {
    cook.tag = tag;
    const want = only ? 1 : lines + state.banned.length, house = `${rules.backRank} ${!!rules.fischer}`;
    if (cook.house !== house) {
      cook.house = house;
      await cook.ask([`setoption name UCI_Chess960 value ${!!rules.fischer}`, `setoption name UCI_Variant value ${rules.backRank ? "bughouse" : "housebug"}`, "ucinewgame", "isready"], "readyok");
    }
    const said = await cook.ask([`setoption name MultiPV value ${want}`, "position fen " + fen(state, rules), `go ${go}${only ? " searchmoves " + only : ""}`], "bestmove");
    const found = [];
    for (const l of said) {
      const m = l.match(/ multipv (\d+) score (cp|mate) (-?\d+)( \w+bound)?.* pv (.+)$/);
      if (!m || (m[4] && found[m[1] - 1])) continue;
      const pv = m[5].split(" ");
      found[m[1] - 1] = { move: pv[0], cp: m[2] === "cp" ? +m[3] : null, mate: m[2] === "mate" ? +m[3] : null, pv };
      const speed = l.match(/ nodes (\d+) nps (\d+)/);
      if (speed && speed[1] > 5000) search.nps = +speed[2];
    }
    return found.filter((f) => f && !state.banned.includes(f.move)).slice(0, lines);
  } finally { cook.tag = null; free(cook); }
}
export const hush = (tag) => cooks.forEach((c) => c.tag === tag && c.heard && c.sf.postMessage("stop"));

// ---- scores -----------------------------------------------------------------
const MATE = 3000;
// The nearer the mate the surer it is: people miss long ones.
const mating = (n) => 1200 + 1800 / Math.sqrt(n);
/* Centipawns for the side to move, with mates and special cases on the same scale. */
export function points(line, state) {
  if (!line) return state.check !== null ? -MATE : -700;       // mated, or stuck until a piece arrives
  if (line.mate !== null) return line.mate ? Math.sign(line.mate) * mating(Math.abs(line.mate)) : -MATE;
  // The engine marks a mate that needs a piece nobody holds yet with a score in this band.
  if (needsPiece(line)) return Math.sign(line.cp) * 900;
  return Math.max(-1200, Math.min(1200, line.cp));
}
export const needsPiece = (line) => !!line && line.mate === null && Math.abs(line.cp) >= 1324 && Math.abs(line.cp) <= 1442;
/* From centipawns to winning chances, 0 to 100. The curve Lichess uses for chess (.0037) is far
   too sure of itself here: over 18 bot games a lead said much less about the result (.0003 fitted
   best). People are steadier than bots, so this sits between: a knight up is about 61%. */
export const chance = (cp) => 100 / (1 + Math.exp(-.0015 * cp));
// One board's score as seen by team 0.
export const forTeam0 = (b, state, pts) => (TEAM[b * 2 + state.turn] === 0 ? pts : -pts);
