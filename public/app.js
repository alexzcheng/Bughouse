import { installPieces, pieceClass } from "/pieces.js";
import { BoardView, NAME, INDEX, START, UNKNOWN } from "/board.js";
import { play, isMuted, setMuted, audio } from "/sound.js";
import { RULES, houseRules } from "/rules.js";
import { toss, deliver, swing, passWindow, still } from "/motion.js";
import { neon, coaster, jukebox, interior, COIL } from "/art.js";
import { kitchen, call } from "/kitchen.js";
import * as music from "/music.js";
import { h, fill } from "/dom.js";
import { Live, tube, pour, forWhite } from "/live.js";
import { ReviewScreen } from "/review.js";
import * as engine from "/engine.js";

const $ = (id) => document.getElementById(id);
document.documentElement.style.setProperty("--coil", `url("data:image/svg+xml,${encodeURIComponent(COIL)}")`);
document.querySelector(".logo").innerHTML = neon(9);
// Seat = board * 2 + colour. A team's colours alternate from board to board.
const TEAM = [0, 1, 1, 0, 0, 1];
const seatOn = (team, b) => b * 2 + ((team + b) & 1);
const MODES = { 2: ["Normal", "4 players, 2 boards"], 3: ["6 player", "6 players, 3 boards"] };
const TYPES = ["P", "N", "B", "R", "Q"];
const WORD = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen" };
const TCS = ["1+0", "2+0", "3+0", "3+2", "5+0", "5+3", "10+0"];
// Callouts to your partner, and what each one means.
const SAYS = [["Go go go!", "Move now"], ["Sit!", "Stall, don't move"], ["I have mate!", "I can win if you help me now"], ["Nice!", "Well played"],
  ["Hold the pawns!", "Don't give them pawns"], ["86 the queen", "Stop feeding them queens"], ["Trade pieces", "Swap pieces off"], ["Don't trade", "Keep pieces on"]];
const store = (area, k, v) => {
  try {
    if (v === undefined) return area.getItem("bh:" + k);
    v === null ? area.removeItem("bh:" + k) : area.setItem("bh:" + k, v);
  } catch { return null; }
};

// Personal display choices, kept in this browser.
const prefs = { dots: true, bell: true, evals: true, tiles: "red", pieces: "counter", ...JSON.parse(store(localStorage, "prefs") || "{}") };

function toast(text) {
  $("toast").textContent = text; $("toast").hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { $("toast").hidden = true; }, 2600);
}
// Everyone gets a paper coaster with their initial on it.
const avatar = (p) => h("div.ava" + (p ? "" : ".none"), { innerHTML: p ? coaster(p.name, p.bot) : "" });
const showPieces = () => installPieces(prefs.pieces === "standard");
showPieces();
const showTiles = () => { document.documentElement.dataset.tiles = prefs.tiles; };
showTiles();
const savePrefs = () => store(localStorage, "prefs", JSON.stringify(prefs));

// ---- connection -------------------------------------------------------------
let ws, S = null, recvAt = 0, code = null, wantHome = false, retry = 0, roomList = [], homeError = "";
const chat = [];
const send = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));
const roomInPath = () => (location.pathname.match(/^\/r\/([A-Za-z]{1,8})$/) || [])[1]?.toUpperCase() || null;

function connect() {
  ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
  const mine = ws;
  ws.onopen = () => {
    retry = 0; $("offline").hidden = true;
    const c = code || roomInPath(), token = c && store(sessionStorage, "token:" + c);
    if (token) send({ t: "join", room: c, token, name: myName() });
    else { showHome(); send({ t: "rooms" }); }
  };
  ws.onmessage = (e) => { if (mine === ws) receive(JSON.parse(e.data)); };
  ws.onclose = () => {
    if (mine !== ws || wantHome) return;
    $("offline").hidden = false;
    setTimeout(connect, Math.min(4000, 400 * 2 ** retry++));
  };
}
// Free hosts sleep when no traffic comes in; an open room counts as in use.
setInterval(() => code && send({ t: "hi" }), 60000);
const myName = () => store(localStorage, "name") || "";

function receive(m) {
  if (m.t === "state") {
    const prev = S;
    S = m.s; recvAt = performance.now();
    react(prev);
    // Your next game comes first; the review keeps what it has worked out.
    if (review.open && isSeated()) { review.close(); toast("Your game is on. The review is saved under Games."); }
    render();
  } else if (m.t === "review") {
    if (!S || isSeated()) return;
    $("room").hidden = true;
    review.show(m.game, code + m.game.id, S.you);
    send({ t: "reading", on: true });
  } else if (m.t === "joined") {
    code = m.room; homeError = "";
    store(sessionStorage, "token:" + code, m.token);
    if (roomInPath() !== code) history.pushState(null, "", "/r/" + code);
    chat.length = 0; chat.push(...m.chat);
    feedDirty();
    $("home").hidden = true; $("room").hidden = review.open;
    if (review.open) send({ t: "reading", on: true });
  } else if (m.t === "chat") {
    chat.push(m);
    if (chat.length > 120) chat.shift();
    if (m.team && m.id !== S?.you) { bubble(m.text, m.id); play("talk"); }
    feedDirty();
  } else if (m.t === "rooms") {
    roomList = m.rooms; renderHome();
  } else if (m.t === "error") {
    if (code || roomInPath()) store(sessionStorage, "token:" + (code || roomInPath()), null);
    homeError = m.text; exitRoom(roomInPath() && /closed|wrong/.test(m.text));
  } else if (m.t === "kicked") {
    store(sessionStorage, "token:" + code, null);
    homeError = "The host removed you from that room."; exitRoom(true);
  } else if (m.t === "replaced") {
    wantHome = true;
    $("offline").textContent = "This seat is open in another tab."; $("offline").hidden = false;
  }
}
function exitRoom(clearPath) {
  S = null; code = null; review.close(); act.reset(); $("dialog").close();
  if (clearPath) history.pushState(null, "", "/");
  showHome(); send({ t: "rooms" });
}
addEventListener("popstate", () => location.reload());
setInterval(() => { if (!$("home").hidden && !document.hidden) send({ t: "rooms" }); }, 4000);

// ---- home -------------------------------------------------------------------
const review = new ReviewScreen($("review"), {
  onclose: () => { send({ t: "reading", on: false }); $("room").hidden = !S; if (S) render(); },
  sound: (san) => play(/[+#]/.test(san) ? "check" : san.includes("x") ? "capture" : san.includes("@") ? "drop" : "move"),
});
const homeUI = { boards: 2, tc: "3+0", public: true };
function showHome() {
  $("room").hidden = true; $("home").hidden = false;
  $("code").hidden = $("leave").hidden = true;
  document.title = "Bughouse";
  renderHome();
}
// The game in the window plays a few moves over and over. [from or piece, to]
const DEMO = "R.BQ.RK." + "PPP..PPP" + "..N..N.." + "..BpP..." + "...n...." + "..n..q.." + "ppp..ppp" + "r.b..rk.";
const DEMO_MOVES = [["c3", "d5"], ["f6", "d6"], ["B", "g5"], ["n", "f4"], ["g5", "f4"], ["d6", "f4"], ["d5", "f4"], ["p", "h3"], ["R", "e1"], ["h3", "g2"], ["g1", "g2"]];
function playDemo(view, top, bottom) {
  let pos, k = -1, hands;
  const show = () => [[top, "pnbrq"], [bottom, "PNBRQ"]].forEach(([bar, keys], c) => {
    bar.querySelectorAll(".slot").forEach((el, i) => { const n = hands[keys[i]] || 0; el.classList.toggle("has", n > 0); el.lastChild.textContent = n || ""; });
    bar.querySelector(".clock").classList.toggle("run", (k < 0 ? 0 : k % 2) === (c ? 0 : 1));
  });
  // Its captures belong to the board next door, so they fly out past the window frame.
  view.sends = (piece, _, rect) => { const f = view.el.closest(".show").getBoundingClientRect(); toss(piece, rect, new DOMRect(f.right - 34, f.top + f.height * .2, 26, 26)); return true; };
  const step = () => {
    if (k >= 0 && ($("home").hidden || document.hidden)) return;
    if (k < 0 || k >= DEMO_MOVES.length) {
      pos = [...DEMO]; hands = { p: 2, n: 1, P: 1, B: 1, R: 1 }; k = 0;
      view.setPosition(pos.join(""), null);
      view.setMarks([]);
      return show();
    }
    const [a, b] = DEMO_MOVES[k++], to = INDEX(b), from = a.length > 1 ? INDEX(a) : null;
    if (from === null) { pos[to] = a; hands[a]--; } else { pos[to] = pos[from]; pos[from] = "."; }
    view.setPosition(pos.join(""), [from, to]);
    view.setMarks([[to, "hl"], ...(from === null ? [] : [[from, "hl"]])]);
    show();
  };
  step(); setInterval(step, 1700);
}
function renderHome() {
  if ($("home").hidden) return;
  const home = $("home");
  if (!home.firstChild) {
    const demo = new BoardView();
    demo.orient(false);
    const bar = (name, color, time) => h("div.bar", null, avatar({ name }),
      h("div.who", null, h("b", null, name)),
      h("div.pocket", null, TYPES.map((t) => h("div.slot", null, h("div.pc." + color + t), h("i")))),
      flaps(h("div.clock." + color), time));
    const top = bar("Dot", "b", "1:47"), bottom = bar("Earl", "w", "1:52");
    home.append(
      h("div.sky", { "aria-hidden": "true" }, h("div.roof", null, h("div.sign", { innerHTML: neon(7) }), h("div.hours", null, "Open all night"))),
      h("div.trim"),
      h("div.front", null,
        h("div.show", { "aria-hidden": "true" }, h("div.inside", { innerHTML: interior() }), h("div.stage", null, top, demo.el, bottom),
          h("div.sill", null, ["wK", "bP", "wP", "wB", "wR", "wQ"].map((k) => h("div.it." + k)))),
        h("div.panel", null, h("div", { id: "homeForm" }), h("div.rooms", { id: "homeRooms" }))),
      h("div.skirt"), h("div.walk"));
    playDemo(demo, top, bottom);
  }
  const inv = roomInPath();
  fill($("homeForm"), [inv, homeUI, homeError], () => {
    const name = h("input.field", { id: "name", maxLength: 16, placeholder: "Your name", value: $("name")?.value || myName(), autocomplete: "nickname" });
    const go = (m) => {
      const v = name.value.trim();
      if (!v) { name.focus(); homeError = "We need a name for the order."; renderHome(); $("name").focus(); return; }
      store(localStorage, "name", v); send({ ...m, name: v });
    };
    homeUI.go = go;
    const err = homeError && h("div.err", { role: "alert" }, homeError);
    if (inv) return h("form.stack", { onsubmit: (e) => { e.preventDefault(); go({ t: "join", room: inv }); } },
      h("h1", null, "Join room ", h("em", null, inv)), h("p", null, "Tell us your name and take a seat."),
      h("div", null, h("label.lab", { htmlFor: "name" }, "Name"), name), err,
      h("button.btn.go", { type: "submit" }, "Grab a booth"),
      h("button.btn", { type: "button", onclick: () => { history.pushState(null, "", "/"); homeError = ""; renderHome(); } }, "Back to all rooms"));
    const joinCode = h("input.field", { id: "joinCode", maxLength: 8, placeholder: "Room code", "aria-label": "Room code", autocapitalize: "characters", autocomplete: "off" });
    return h("div.stack", null,
      h("h1", null, homeUI.boards === 3 ? "Three grills, one lunch rush" : "Two grills, one lunch rush"),
      h("p", null, homeUI.boards === 3 ? "Bughouse chess, three against three. Every piece you take goes to a teammate."
        : "Bughouse chess, two against two. Every piece you take goes to your partner."),
      h("div.seg.modes", { role: "group", "aria-label": "Game" }, [2, 3].map((n) => h("button", { type: "button", "aria-pressed": String(n === homeUI.boards), onclick: () => { homeUI.boards = n; renderHome(); } },
        MODES[n][0], h("small", null, MODES[n][1])))),
      h("div", null, h("label.lab", { htmlFor: "name" }, "Name"), name), err,
      h("div", null, h("span.lab", null, "Minutes + seconds per move"),
        h("div.seg", null, TCS.map((tc) => h("button", { type: "button", "aria-pressed": String(tc === homeUI.tc), onclick: () => { homeUI.tc = tc; renderHome(); } }, tc)))),
      h("label.check", null, h("input", { type: "checkbox", checked: homeUI.public, onchange: (e) => { homeUI.public = e.target.checked; } }), "List this room so anyone can join"),
      h("button.btn.go", { onclick: () => go({ t: "create", boards: homeUI.boards, tc: homeUI.tc, public: homeUI.public }) }, "Create room"),
      h("form.row", { onsubmit: (e) => { e.preventDefault(); if (joinCode.value.trim()) go({ t: "join", room: joinCode.value.trim() }); else joinCode.focus(); } },
        joinCode, h("button.btn", { type: "submit" }, "Grab a booth")));
  });
  $("homeRooms").hidden = !!inv;
  fill($("homeRooms"), roomList, () => [h("span.lab", null, "Open rooms"),
    ...(roomList.length ? roomList.map((r) => h("button.room-row", { onclick: () => homeUI.go({ t: "join", room: r.code }) },
      h("b", null, r.players.join(", ")), h("span", null, `${r.players.length} ${r.players.length === 1 ? "player" : "players"}`), h("span", null, MODES[r.boards][0]), h("span", null, r.tc)))
      : [h("div.quiet", null, "All quiet. Create a room and share the link.")])]);
}

// ---- room skeleton ----------------------------------------------------------
const ui = { table: null, tab: "Chat", team: true, moves: 0, dismissed: null, resignArm: 0 };
const cols = [0, 1, 2].map((i) => {
  const view = new BoardView();
  const bars = [h("div"), h("div")];
  const milk = tube(), overlay = h("div"), steal = h("div.steal", { hidden: true, role: "status" }, "Take a piece"), flow = h("div.flow");
  view.el.append(overlay, steal);
  return { view, bars, milk, overlay, steal, flow, el: h("div.col." + (i ? "two" : "one"), null, bars[0], h("div.with", null, milk, view.el), bars[1], flow) };
});
// A taken piece is thrown to the reserve of whoever gets it. The boards say what was taken as
// they are redrawn; the throws start once every bar is up to date (serve).
let taken = [], grown = [];
cols.forEach((col, i) => {
  col.view.sends = (piece, promoted, rect) => {
    const g = viewTable()?.game, b = layout[i]?.b;
    if (!g || b === undefined) return true;
    const c = piece[0] === "b" ? 1 : 0, to = targetOf(g, b * 2 + 1 - c), j = to === null ? -1 : layout.findIndex((l) => l?.b === to);
    taken.push({ piece, type: promoted ? "P" : piece[1], rect, c, j });
    return j < 0 || cols[j].el.getBoundingClientRect().left >= col.el.getBoundingClientRect().left;
  };
});
const signals = h("div.signals", null,
  h("div.need", null, h("span", null, "Need a"), TYPES.map((t) => h("button", { title: `Need a ${WORD[t]}!`, "aria-label": "Ask your partner for a " + WORD[t], onclick: () => say(`Need a ${WORD[t]}!`) }, h("div.pc.w" + t)))),
  h("div.says", null, SAYS.map(([s, title]) => h("button", { title, onclick: () => say(s) }, s))));
const say = (text) => send({ t: "chat", team: true, text });

const card = h("div.card"), foot = h("div.row");
const feedNav = h("nav"), feedBody = h("div.body");
const sayInput = h("input.field", { maxLength: 200, placeholder: "Message", "aria-label": "Message" });
const teamBtn = h("button", { type: "button", onclick: () => { ui.team = !ui.team; render(); sayInput.focus(); } });
const sayForm = h("form.say", { onsubmit: (e) => {
  e.preventDefault();
  if (sayInput.value.trim()) send({ t: "chat", text: sayInput.value, team: ui.team && isSeated() });
  sayInput.value = "";
} }, teamBtn, sayInput, h("button", { type: "submit" }, "Send"));
const feed = h("div.feed", null, feedNav, feedBody, sayForm), odds = h("div.odds", { hidden: true }), side = h("div.side", null, card, odds, feed, foot);
$("room").append(cols[0].el, h("div.pair", null, cols[1].el, cols[2].el), side);

// ---- reading the state ------------------------------------------------------
const P = (id) => S.players[id];
const names = (ids) => { const n = ids.filter((i) => i && P(i)).map((i) => P(i).name); return [n.slice(0, -1).join(", "), n.at(-1)].filter(Boolean).join(" & "); };
const trio = () => S.boards === 3;
const partnerName = (t, seat, b) => P(t.seats[seatOn(TEAM[seat], b)])?.name || "your teammate";
// The board that gets a seat's captures, or null if the player hands them over (Game.target on the server).
function targetOf(g, seat) {
  const b = seat >> 1;
  return g.boards.length === 2 ? 1 - b : g.rules.loop ? (b + 1) % 3 : b === 1 ? null : 1;
}
// The board a promotion takes its piece from.
const sourceOf = (m, b) => m.length > 7 ? +m[7] : 1 - b;
// King and rook squares, before and after, if a legal move castles (Board.castle on the server).
function castleOf(pos, mv) {
  if (mv[1] === "@") return null;
  const from = INDEX(mv), to = INDEX(mv.slice(2, 4)), rook = { K: "R", k: "r" }[pos[from]];
  if (!rook) return null;
  const r = pos[to] === rook ? to : Math.abs(to - from) === 2 ? (to > from ? from + 3 : from - 4) : null;
  if (r === null) return null;
  const row = from & ~7, [k, t] = r > from ? [6, 5] : [2, 3];
  return { from, to: row + k, rook: r, rookTo: row + t };
}
const elapsed = () => performance.now() - recvAt;
const canPlay = (id) => P(id) && P(id).on && !P(id).sitOut;
const isHost = () => S.host === S.you;
const isSeated = () => S.tables.some((t) => t.state === "live" && t.seats.includes(S.you));
// The queue as it will be served: people first, then bots.
const line = () => { const q = S.queue.filter(canPlay); return [...q.filter((p) => !P(p).bot), ...q.filter((p) => P(p).bot)]; };

function viewTable() {
  let t = S.tables.find((t) => t.state === "live" && t.seats.includes(S.you))
    || S.tables.find((t) => t.id === ui.table) || S.tables.find((t) => t.state === "live") || S.tables[0];
  ui.table = t.id;
  return t;
}
const mySeat = (t) => (t.state === "lobby" ? -1 : t.seats.indexOf(S.you));
function clockOf(g, b, c) {
  const run = !g.result && g.boards[b].turn === c && elapsed() >= g.startsIn;
  return [Math.max(0, g.boards[b].clocks[c] - (run ? elapsed() - g.startsIn : 0)), run];
}
function clockText(ms) {
  if (ms < 20000) return `0:${(Math.floor(ms / 100) / 10).toFixed(1).padStart(4, "0")}`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ---- live evals, for people watching ----------------------------------------
const watching = () => {
  if (!S || !prefs.evals || review.open || $("room").hidden || isSeated() || !engine.usable()) return null;
  const t = viewTable();
  return t.game && t.state === "live" ? { id: S.code + t.id + "/" + t.number, rules: t.game.rules, boards: t.game.boards } : null;
};
const live = new Live(() => (document.hidden ? null : watching()), () => renderEvals());
document.addEventListener("visibilitychange", () => live.poke());
function renderEvals() {
  const g = watching();
  live.poke();
  let sum = 0, all = !!g;
  cols.forEach((col, i) => {
    col.el.classList.toggle("evals", !!g); col.milk.hidden = !g;
    if (!g || !layout[i]) return;
    const { b, bottom } = layout[i], got = live.read(b);
    pour(col.milk, got && forWhite(got.state, got.pts), got?.line, bottom === 1);
    if (got) sum += engine.forTeam0(b, got.state, got.pts); else all = false;
  });
  odds.hidden = !g;
  if (!g) return;
  const t = viewTable(), one = all ? Math.max(1, Math.min(99, Math.round(engine.chance(sum)))) : null, pair = (k) => names(t.seats.filter((_, i) => TEAM[i] === k));
  fill(odds, [t.seats, S.players, one], () => [h("div", null, h("span", null, pair(0)), h("span", null, pair(1))),
    h("div.meter", { role: "img", "aria-label": one === null ? "Working out who is winning" : `${pair(0)} have a ${one}% chance of winning` }, h("i", { style: `width:${one ?? 50}%` }), h("b", null, one === null ? "" : one + "%"), h("b", null, one === null ? "" : 100 - one + "%"))]);
}

// ---- playing: select, drag, drop, premove -----------------------------------
const act = {
  sel: null,        // {from} or {drop}
  pre: null,        // {from|drop, to}
  steal: null,      // {from, to}: promoting, choosing a piece on the other board
  promo: null,      // the piece picker, for normal promotion
  drag: null, lowAt: null,
  reset() { this.sel = this.pre = this.steal = null; this.cancelDrag(); this.closePromo(); },
  ctx() {
    if (!S) return null;
    const t = viewTable(), seat = mySeat(t);
    if (seat < 0 || t.state !== "live" || t.game.result) return null;
    const b = seat >> 1, c = seat & 1, bd = t.game.boards[b];
    return { t, g: t.game, b, c, bd, turn: bd.turn === c && elapsed() >= t.game.startsIn };
  },
  own(x, ch) { return ch !== "." && (ch === ch.toUpperCase()) === (x.c === 0); },
  options(x, sel, to) {
    const found = x.g.legal.filter((m) => sel.drop ? m === sel.drop + "@" + NAME(to) : m.slice(0, 4) === NAME(sel.from) + NAME(to));
    // In Fischer random, moving the king to where castling puts it works too, unless it can simply step there.
    return found.length || sel.drop ? found : x.g.legal.filter((m) => m.startsWith(NAME(sel.from)) && castleOf(x.bd.pos, m)?.to === to);
  },
  attempt(x, sel, to) {
    this.sel = null;
    if (!x.turn) { this.pre = { ...sel, to }; return render(); }
    const opts = this.options(x, sel, to);
    if (opts.length > 1 && x.g.rules.steal) this.steal = { from: sel.from, to };
    else if (opts.length > 1) this.askPromo(x, sel, to);
    else if (opts.length) this.commit(x, opts[0]);
    else this.explain(x, sel, to);
    render();
  },
  askPromo(x, sel, to) {
    this.closePromo();
    const v = cols[0].view, [cx, cy] = v.xy(to);
    this.promo = h("div.promo", { onpointerdown: (e) => e.stopPropagation() }, ["Q", "N", "R", "B"].map((k) =>
      h("button.pc." + (x.c ? "b" : "w") + k, { "aria-label": "Promote to " + WORD[k], onclick: () => {
        this.closePromo();
        const now = this.ctx(), mv = NAME(sel.from) + NAME(to) + k.toLowerCase();
        if (now?.turn && now.g.legal.includes(mv)) this.commit(now, mv);
        render();
      } })));
    this.promo.style.left = cx * 12.5 + "%";
    this.promo.style[cy === 0 ? "top" : "bottom"] = 0;
    v.el.append(this.promo);
  },
  closePromo() { this.promo?.remove(); this.promo = null; },
  // Say why, when a move fails for a reason that isn't plain from the board.
  explain(x, sel, to) {
    if (x.bd.check !== null) return;
    const rank = x.c ? 8 - (to >> 3) : (to >> 3) + 1;
    if (!sel.drop) {
      const near = Math.abs((sel.from & 7) - (to & 7)) <= 1 && Math.abs((sel.from >> 3) - (to >> 3)) === 1;
      if (x.g.rules.steal && rank === 8 && near && x.bd.pos[sel.from].toUpperCase() === "P" && !x.g.legal.some((m) => m.length > 5)) toast(`No piece to take on ${x.g.boards.length > 2 ? "another" : "the other"} board yet`);
    } else if (x.bd.pos[to] !== ".") return;
    else if (sel.drop === "P" && (rank === 1 || rank === 8)) toast("Pawns can't go on the first or last rank");
    else if (sel.drop !== "P" && rank === 8 && !x.g.rules.backRank) toast("Drops on the opponent's back rank are off");
    else toast("Drop checkmate is off");
  },
  commit(x, mv) {
    send({ t: "move", m: mv });
    // Show it straight away; the server's next state confirms or reverts it.
    this.steal = null;
    const { bd, c, g, b } = x, pos = [...bd.pos], to = INDEX(mv.slice(2, 4));
    const mineLeft = clockOf(g, b, c)[0], castle = castleOf(pos, mv), took = !castle && pos[to] !== ".";
    if (mv[1] === "@") { pos[to] = c ? mv[0].toLowerCase() : mv[0]; bd.pockets[c][mv[0]]--; bd.last = [null, to]; }
    else if (castle) {
      const king = pos[castle.from], rook = pos[castle.rook];
      pos[castle.from] = pos[castle.rook] = "."; pos[castle.to] = king; pos[castle.rookTo] = rook;
      bd.last = [castle.from, castle.to];
    } else {
      const from = INDEX(mv), ch = pos[from];
      pos[to] = mv[4] ? (c ? mv[4] : mv[4].toUpperCase()) : ch; pos[from] = "."; bd.last = [from, to];
      const kept = bd.promoted.includes(from) || mv.length === 5;
      bd.promoted = bd.promoted.filter((s) => s !== from && s !== to);
      if (kept) bd.promoted.push(to);
    }
    if (mv.length > 5) {
      const o = g.boards[sourceOf(mv, b)], s = INDEX(mv.slice(5, 7));
      o.pos = o.pos.slice(0, s) + "." + o.pos.slice(s + 1); o.pockets[c].P++; o.stolen = s;
    }
    bd.pos = pos.join(""); bd.stolen = null; bd.turn = 1 - c; bd.check = null; bd.stuck = false; g.legal = [];
    bd.clocks[c] = mineLeft; bd.clocks[1 - c] += Math.max(0, elapsed() - g.startsIn);
    bd.shown = true;
    play(mv[1] === "@" ? "drop" : took ? "capture" : "move");
  },
  // Middle of three boards: what we captured and still have to hand over.
  holding(x) { return x && x.g.boards.length > 2 && !x.g.rules.loop && x.b === 1 ? x.g.held[TEAM[x.b * 2 + x.c]] : []; },
  give(piece, board) {
    const x = this.ctx(), held = this.holding(x);
    if (!held.includes(piece)) return;
    send({ t: "give", piece, board });
    held.splice(held.indexOf(piece), 1);
    x.g.boards[board].pockets[1 - x.c][piece]++;
    play("drop");
    render();
  },
  tryPremove() {
    const x = this.ctx();
    if (!x || !x.turn || !this.pre) return;
    const p = this.pre; this.pre = null;
    const m = this.options(x, p, p.to);
    // A queued promotion takes the best piece there is.
    if (m.length) this.commit(x, m.sort((a, z) => "qrbn".indexOf(a[4]) - "qrbn".indexOf(z[4]))[0]);
  },
  boardDown(e) {
    const x = this.ctx();
    if (!x) return;
    e.preventDefault();
    if (e.button === 2) { this.reset(); return render(); }
    if (e.button) return;
    const s = cols[0].view.squareAt(e.clientX, e.clientY);
    if (this.steal || this.promo) { this.closePromo(); this.steal = this.sel = null; return render(); }
    if (s === null) return;
    const mine = this.own(x, x.bd.pos[s]);
    const castles = mine && x.turn && this.sel && !this.sel.drop && this.options(x, this.sel, s).length > 0;
    if (this.sel && this.sel.from !== s && (!mine || castles)) return this.attempt(x, this.sel, s);
    if (!mine) { this.sel = this.pre = null; return render(); }
    this.pre = null;
    this.startDrag(e, { from: s }, this.sel?.from === s);
  },
  pocketDown(e, type) {
    const x = this.ctx();
    if (!x || e.button || x.bd.pockets[x.c][type] < 1) return;
    e.preventDefault();
    this.pre = this.steal = null; this.closePromo();
    this.startDrag(e, { drop: type }, this.sel?.drop === type);
  },
  startDrag(e, sel, was) {
    this.cancelDrag();
    this.sel = sel;
    this.drag = { sel, was, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    render();
  },
  dragMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.moved = true;
    const v = cols[0].view;
    if (d.sel.drop) {
      const size = v.el.clientWidth / 8, x = this.ctx();
      if (!d.ghost && x) { d.ghost = h("div.pc.ghost-pc." + (x.c ? "b" : "w") + d.sel.drop); document.body.append(d.ghost); }
      if (d.ghost) Object.assign(d.ghost.style, { width: size + "px", height: size + "px", translate: `${e.clientX - size / 2}px ${e.clientY - size / 2}px` });
    } else v.dragTo(d.sel.from, e.clientX, e.clientY);
    const aim = v.squareAt(e.clientX, e.clientY);
    d.ghost?.classList.toggle("slip", aim === null);
    if (aim !== d.aim) { d.aim = aim; render(); }
  },
  dragEnd(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const x = this.ctx(), v = cols[0].view, s = v.squareAt(e.clientX, e.clientY);
    d.ghost?.remove(); this.drag = null;
    if (!d.moved) { if (d.was) this.sel = null; }
    // The move is played while the piece is still in hand, so it lands where it
    // was let go. endDrag() then only returns pieces that did not move.
    else if (x && s !== null && s !== d.sel.from && (!d.sel.drop || !x.turn || x.bd.pos[s] === ".")) { v.byHand = true; this.attempt(x, d.sel, s); v.byHand = false; }
    else this.sel = null;
    v.endDrag();
    render();
  },
  cancelDrag() {
    this.drag?.ghost?.remove(); this.drag = null;
    cols[0].view.endDrag();
  },
  marks(x) {
    const out = [];
    if (this.steal) out.push([this.steal.from, "hl"], [this.steal.to, "take"]);
    if (this.pre) { out.push([this.pre.to, "pre"]); if (!this.pre.drop) out.push([this.pre.from, "pre"]); }
    if (this.sel) {
      if (this.sel.from !== undefined) out.push([this.sel.from, "hl"]);
      if (x.turn && prefs.dots) {
        const head = this.sel.drop ? this.sel.drop + "@" : NAME(this.sel.from), seen = new Set();
        for (const m of x.g.legal) if (m.startsWith(head)) {
          seen.add(INDEX(m.slice(2, 4)));
          const castle = castleOf(x.bd.pos, m);
          if (castle && castle.to !== castle.from) seen.add(castle.to);
        }
        for (const s of seen) out.push([s, x.bd.pos[s] === "." ? "dot" : "ring"]);
      }
    }
    if (this.drag?.moved && this.drag.aim !== null && this.drag.aim !== undefined) out.push([this.drag.aim, "aim"]);
    return out;
  },
};
cols[0].view.el.addEventListener("pointerdown", (e) => act.boardDown(e));
// Promoting: pick the piece straight off a partner's board.
for (const i of [1, 2]) cols[i].view.el.addEventListener("pointerdown", (e) => {
  const x = act.ctx(), held = act.holding(x);
  // Holding a capture: a click anywhere on a teammate's board hands it over.
  if (!act.steal && held.length && !e.button) { e.preventDefault(); return act.give(held[0], layout[i].b); }
  if (!act.steal || !x?.turn || e.button) return;
  e.preventDefault();
  const s = cols[i].view.squareAt(e.clientX, e.clientY);
  const mv = act.options(x, act.steal, act.steal.to).find((m) => sourceOf(m, x.b) === layout[i].b && INDEX(m.slice(5, 7)) === s);
  if (mv) { act.commit(x, mv); render(); }
});
cols[0].view.el.addEventListener("contextmenu", (e) => { if (act.ctx()) e.preventDefault(); });
addEventListener("pointermove", (e) => act.dragMove(e));
addEventListener("pointerup", (e) => act.dragEnd(e));
addEventListener("pointercancel", () => { act.cancelDrag(); act.sel = null; if (S) render(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && S) { act.reset(); render(); } });

// ---- reacting to changes: sounds, premoves ----------------------------------
function react(prev) {
  const t = viewTable(), old = prev?.tables.find((o) => o.id === t.id), seat = mySeat(t);
  if (act.drag && !act.ctx()) act.reset();
  if (!t.game) return;
  const g = t.game, isNew = !old?.game || old.number !== t.number;
  if (isNew) {
    act.reset(); act.lowAt = null; ui.resignArm = 0;
    clearTimeout(react.t);
    if (t.state === "live") {
      play("start"); call("Kitchen's open!", "happy");
      // White's first premove fires the moment the clocks start.
      react.t = setTimeout(() => { act.tryPremove(); if (S) render(); }, g.startsIn + 20);
    }
    return;
  }
  const og = old.game, near = seat >= 0 ? seat >> 1 : 0;
  for (const b of g.boards.keys()) {
    const now = g.boards[b], was = og.boards[b];
    if (now.moves.length > was.moves.length && !(b === near && was.shown)) {
      const san = now.moves.at(-1);
      play(b !== near && seat >= 0 ? "far" : /[+#]/.test(san) ? "check" : san.includes("x") ? "capture" : san.includes("@") ? "drop" : "move");
    }
  }
  if (seat >= 0) {
    const c = seat & 1, now = g.boards[near].pockets[c], was = og.boards[near].pockets[c];
    incoming = TYPES.flatMap((k) => Array(Math.max(0, now[k] - was[k])).fill(k));
    if (incoming.length) call(`Order up! ${listing(incoming).replace(/^a/, "A")}`, "happy");
    // Drop a selection the opponent has just captured out from under us.
    const x = act.ctx();
    if (x && act.sel?.from !== undefined && !act.own(x, x.bd.pos[act.sel.from])) { act.cancelDrag(); act.sel = null; }
    if (act.promo && !x?.turn) act.closePromo();
    // The choice of pieces changes as the other board moves on.
    if (act.steal && !(x?.turn && act.options(x, act.steal, act.steal.to).length)) { act.steal = null; if (x?.turn) toast("Nothing left to take"); }
    if (newCheck(g, og, near, c)) call("Fire on your grill!", "sweat", 6000);
    else sentOut(t, g, og, near, seat);
    const lost = og.boards[near].stolen === null && g.boards[near].stolen !== null;
    if (lost) toast(`An opponent promoted and took your ${WORD[og.boards[near].pos[g.boards[near].stolen].toUpperCase()] || "piece"}. You get their pawn.`);
  }
  if (g.result && !og.result) {
    act.reset();
    const won = seat >= 0 && g.result.winner === TEAM[seat];
    call(g.result.winner === null || seat < 0 ? "Check, please!" : won ? "Compliments to the chef!" : "Grab an apron.", won ? "happy" : "", 0);
    play(g.result.winner === null ? "tick" : seat < 0 || g.result.winner === TEAM[seat] ? "won" : "lost");
    play("print");
  }
  act.tryPremove();
}

const newCheck = (g, og, b, c) => g.boards[b].check !== null && og.boards[b].check === null && g.boards[b].turn === c;
const listing = (ks) => ks.map((k) => "a " + WORD[k]).join(" and ");
// Your capture reaching a teammate, as the cook sees it.
function sentOut(t, g, og, near, seat) {
  if (!g.boards[near].moves.at(-1)?.includes("x") || (g.boards[near].moves.length - 1 & 1) !== (seat & 1)) return;
  for (const b of g.boards.keys()) {
    const mate = seatOn(TEAM[seat], b), c = mate & 1;
    if (b === near) continue;
    const got = TYPES.filter((k) => g.boards[b].pockets[c][k] > og.boards[b].pockets[c][k]);
    if (got.length) return call(`${listing(got).replace(/^a/, "A")} for ${P(t.seats[mate])?.name || "your partner"}`);
  }
}
// Pieces that have just reached your reserve, shown by the pass once the page is drawn.
let incoming = [];
function serve() {
  const throws = taken, more = grown;
  taken = []; grown = []; incoming = [];
  for (const { piece, type, rect, c, j } of throws) {
    // The middle of three boards has yet to choose: it waits by the teammates' boards.
    if (j < 0) { if (!cols[1].flow.hidden) toss(piece, rect, cols[1].flow.getBoundingClientRect()); continue; }
    const pos = layout[j].bottom === c ? 1 : 0, bar = cols[j].bars[pos], slot = bar.querySelectorAll(".slot")[TYPES.indexOf(type)];
    if (!slot) continue;
    slot.flying = (slot.flying || 0) + 1;
    deliver(piece[0] + type, rect, bar, slot, undefined, bar.classList.contains("own") ? ding : null).finally(() => { slot.flying--; });
  }
  for (const { slot, bar, piece, mine } of more) if (!slot.flying) mine ? deliver(piece, null, bar, slot, 0, ding) : swing(slot);
}
const ding = () => { if (prefs.bell) play("bell"); };

let bubbleTimer;
function bubble(text, from) {
  document.querySelector(".bubble")?.remove();
  if (!isSeated()) return;
  const { seats } = viewTable(), bar = cols.find((_, i) => layout[i] && seats[layout[i].b * 2 + layout[i].bottom] === from)?.bars[1];
  if (!bar) return;
  bar.style.position = "relative";
  bar.append(h("div.bubble", null, text));
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => document.querySelector(".bubble")?.remove(), 4500);
}

// ---- rendering --------------------------------------------------------------
// Three boards: is the window wide enough to put teammates' names beside their
// boards, and does that make the boards bigger than stacking them would?
function fitWide() {
  const beside = innerWidth - 384 - (innerHeight - 230) - 158, stacked = (innerHeight - 420) / 2;
  // On a short window stacked boards would run off the bottom, so settle for smaller ones beside.
  $("room").classList.toggle("wide", innerWidth > 1000 && beside > (stacked < 208 ? 235 : Math.max(310, stacked + 20)));
}
// The kitchen window sits above the chat, or on narrow screens under your partner's board.
function placeKitchen(on) {
  kitchen.hidden = !on;
  const home = innerWidth <= 1000 && !trio() ? cols[1].el : side;
  if (kitchen.parentNode !== home) home.insertBefore(kitchen, home === side ? feed : null);
}
addEventListener("resize", fitWide);
fitWide();
const layout = [null, null, null];     // per column: {b, bottom} for the clock loop
function render() {
  if (!S || $("room").hidden) return;
  const t = viewTable(), seat = mySeat(t), playing = seat >= 0, g = t.game, lobby = t.state === "lobby";
  $("room").classList.toggle("playing", playing); $("room").classList.toggle("trio", trio());
  $("room").classList.toggle("setup", trio() && lobby);
  // Two small boards leave no room under them for the quick messages.
  if (trio() && signals.parentNode !== side) side.insertBefore(signals, feed);
  else if (!trio() && signals.parentNode !== cols[1].el) cols[1].el.append(signals);
  const team = playing ? TEAM[seat] : 0, left = playing ? seat >> 1 : 0;
  $("code").hidden = $("leave").hidden = false;
  fill($("code"), S.code, () => ["Room ", h("em", null, S.code), h("span", null, " · Copy link")]);

  const order = [left, ...[0, 1, 2].filter((b) => b !== left)], stealing = act.steal && act.ctx();
  cols.forEach((col, i) => {
    const b = order[i];
    col.el.hidden = b >= S.boards;
    if (col.el.hidden) { layout[i] = null; return; }
    const bottom = TEAM[b * 2] === team ? 0 : 1, bd = g?.boards[b];
    layout[i] = { b, bottom };
    col.view.orient(bottom === 1);
    col.view.setPosition(bd?.pos || (S.rules.fischer ? UNKNOWN : START), bd?.last, bd?.promoted);
    const x = i === 0 ? act.ctx() : null, marks = [];
    if (bd?.last) for (const s of bd.last) if (s !== null) marks.push([s, "hl"]);
    if (bd && bd.check !== null) marks.push([bd.check, "chk"]);
    if (bd && bd.stolen !== null) marks.push([bd.stolen, "stolen"]);
    if (x) marks.push(...act.marks(x));
    const takes = i && stealing ? act.options(stealing, act.steal, act.steal.to).filter((m) => sourceOf(m, stealing.b) === b) : [];
    for (const m of takes) marks.push([INDEX(m.slice(5, 7)), "take"]);
    col.view.el.classList.toggle("choose", takes.length > 0 || (i > 0 && !act.steal && act.holding(act.ctx()).length > 0));
    col.steal.hidden = !takes.length;
    col.view.setMarks(marks);
    col.view.el.classList.toggle("live", !!x); col.view.el.classList.toggle("mine", !!x);
    for (const pos of [0, 1]) renderBar(col.bars[pos], t, b, pos ? bottom : 1 - bottom, i === 0 && playing && pos === 1, i === 0);
    renderFlow(col.flow, t, seat, b);
    col.view.fall(g?.result?.reason === "checkmate" && g.result.board === b ? bd.pos.indexOf(bd.turn ? "k" : "K") : null);
  });
  signals.hidden = !playing || t.state !== "live";
  placeKitchen(!lobby);
  renderEvals();
  renderOverlay(t, seat);
  renderCard(t, seat);
  renderFeed(t, seat);
  renderFoot(t, seat);
  renderSettings();
  tickClocks();
  serve();
  const x = act.ctx();
  document.title = x?.turn ? "Your move · Bughouse" : `Room ${S.code} · Bughouse`;
}

function renderBar(el, t, b, c, mine, hatch) {
  const seat = b * 2 + c, id = t.seats[seat], p = id && P(id), g = t.game;
  if (t.state === "lobby") {
    el.className = "bar";
    const label = `Team ${TEAM[seat] + 1}`;
    fill(el, ["lobby", seat, id, p], () => p
      ? h("button.seat", { title: id === S.you ? "Your seat" : `Swap seats with ${p.name}`, onclick: () => send({ t: "seat", seat }) },
        avatar(p, id), h("div.who", null, h("b", null, p.name + (id === S.you ? " (you)" : "")), h("small", null, c ? "Black" : "White")),
        h("span.tag.t" + TEAM[seat], null, label))
      : h("button.seat.open", { onclick: () => send({ t: "seat", seat }) }, h("div.who", null, "Open seat, " + (c ? "Black" : "White")), h("span.tag.t" + TEAM[seat], null, label)));
    return;
  }
  el.className = "bar" + (mine ? " own" : "") + (trio() && g && mySeat(t) >> 1 !== b ? " small" : "");
  const bd = g?.boards[b], king = t.champs.includes(id), color = c ? "b" : "w";
  const away = p && !p.on, stuck = bd?.stuck && bd.turn === c && t.state === "live";
  const note = away ? "Reconnecting…" : stuck ? (bd.check !== null ? "Waiting for a piece to block" : "No moves, waiting for a piece")
    : king && t.streak > 1 ? `${t.streak} in a row` : p ? `${p.wins} won, ${p.losses} lost` : "";
  fill(el, ["bar", seat, id, p?.name, king, note, mine, !!g], () => [
    avatar(p, id),
    h("div.who", null, h("b", null, king && h("span.crown", { title: "On the hill" }), p ? p.name : g ? "Left the room" : "Open seat"),
      h(away || stuck ? "small.warn" : "small", { title: note }, note)),
    g && h("div.pocket", null, TYPES.map((k) => mine
      ? h("button.slot.mine", { "aria-label": `Drop a ${WORD[k]}`, onpointerdown: (e) => act.pocketDown(e, k) }, h("div.pc." + color + k), h("i"))
      : h("div.slot", null, h("div.pc." + color + k), h("i")))),
    g && h("div.clock." + color), g && hatch && !el.classList.contains("small") && passWindow()]);
  if (!bd) return;
  el.querySelectorAll(".slot").forEach((s, i) => {
    const n = bd.pockets[c][TYPES[i]], had = +(s.dataset.n ?? n);
    s.classList.toggle("has", n > 0);
    s.classList.toggle("on", mine && act.sel?.drop === TYPES[i]);
    s.lastChild.textContent = n || "";
    if (n > had) grown.push({ slot: s, bar: el, piece: color + TYPES[i], mine });
    s.dataset.n = n;
  });
}

// With three boards: a line under each board saying where captures travel.
function renderFlow(el, t, seat, b) {
  const g = t.game, mine = seat >> 1;
  el.hidden = !trio() || (seat >= 0 && b === mine);
  if (el.hidden) return;
  const loop = (g && t.state !== "lobby" ? g.rules : S.rules).loop;
  if (seat < 0) {
    const to = loop ? (b + 1) % 3 + 1 : b === 1 ? "1 or 3" : 2;
    return fill(el, ["watch", b, to], () => `Board ${b + 1}. Captures go to board ${to}`);
  }
  const team = TEAM[seat], color = (team + b) & 1 ? "b" : "w";
  if (!loop && mine === 1) {
    const held = act.holding(act.ctx()), name = partnerName(t, seat, b);
    return fill(el, ["give", b, held, name], () => held.length
      ? h("div.give", null, h("b", null, "Give"), TYPES.filter((k) => held.includes(k)).map((k) => {
        const n = held.filter((o) => o === k).length;
        return h("button", { title: `Give the ${WORD[k]} to ${name}`, "aria-label": `Give the ${WORD[k]} to ${name}`, onclick: () => act.give(k, b) }, h("div.pc." + color + k), n > 1 && h("i", null, n));
      }))
      : h("span", null, "Can get your captures"));
  }
  const gets = targetOf(g, seat) === b, sends = targetOf(g, seatOn(team, b)), deciding = sends === null && g.held[team][0];
  const text = deciding ? `Choosing who gets the ${WORD[deciding]}` : gets ? "Gets your captures" : sends === mine ? "Sends you captures" : `Sends captures to ${partnerName(t, seat, sends)}`;
  fill(el, ["flow", text], () => h("span", { title: text }, text));
}

// The bill: what a team got through, added up from the move lists.
function bill(t, team) {
  let sent = 0, dropped = 0, checks = 0;
  t.game.boards.forEach((bd, b) => bd.moves.forEach((san, k) => {
    if (TEAM[b * 2 + (k & 1)] !== team) return;
    if (san.includes("x")) sent++;
    if (san[1] === "@") dropped++;
    if (/[+#]/.test(san)) checks++;
  }));
  const row = (n, what) => h("li", null, h("span", null, `${n} ${what}`), h("b", null, `$${n}.00`));
  return h("ul.bill", null, row(sent, sent === 1 ? "piece captured" : "pieces captured"), row(dropped, dropped === 1 ? "piece dropped" : "pieces dropped"), row(checks, checks === 1 ? "check given" : "checks given"),
    h("li.sum", null, h("span", null, "Total"), h("b", null, `$${sent + dropped + checks}.00`)));
}

const gameId = (t) => t.id + "-" + t.number;
const REASON = { checkmate: "by checkmate", timeout: "on time", resignation: "by resignation", abandonment: "because a player left", repetition: "by repetition", agreement: "by agreement" };
function renderOverlay(t, seat) {
  const box = cols[0].overlay, g = t.game, key = t.id + "/" + t.number;
  const between = t.state === "break" || t.state === "short";
  if (t.state === "live" && g.startsIn - elapsed() > 0) return fill(box, "count", () => h("div.big", null, h("span", null, "Order up!"), h("b", { id: "big" })));
  if (!between || ui.dismissed === key) return fill(box, null, () => []);
  fill(box, [key, t.state, t.next, t.reading, t.ready, S.games.length, S.host, seat, S.tables.length, S.players], () => {
    const r = g?.result, won = r && seat >= 0 && r.winner === TEAM[seat];
    const winners = r && r.winner !== null ? t.seats.filter((_, i) => TEAM[i] === r.winner) : [];
    const title = !r ? `Table ${t.id} is opening` : r.winner === null ? "Draw" : seat < 0 ? `${names(winners)} win` : won ? "You won!" : "You lost";
    const next = t.next, inNext = next?.flat().includes(S.you), rest = line().filter((p) => !S.tables.some((o) => o.next?.flat().includes(p)));
    const spot = rest.indexOf(S.you);
    const youText = !canPlay(S.you) ? "You're sitting out" : next?.[0].includes(S.you) && r ? (r.winner !== null || S.queue.length ? "You stay on" : "You play again")
      : inNext ? "You're up next" : S.tables.some((o) => o.next?.flat().includes(S.you)) ? "You're up next at another table"
        : spot >= 0 && next ? (spot < S.boards ? "You play the game after this one" : `You're number ${spot + 1} in line`) : null;
    const ready = t.ready.includes(S.you), people = (next?.flat() || []).filter((p) => P(p) && !P(p).bot).length;
    const missing = S.boards * 2 - Object.keys(S.players).filter(canPlay).length;
    const again = box.printed === key;      // it prints once per game, not on every update
    box.printed = key;
    return h("div.result" + (again ? ".again" : ""), { onpointerdown: (e) => e.stopPropagation() },
      h("div.top" + (won ? ".won" : ""), null, r && h("p", null, "Check, please"), h("h2", null, title), r && h("p", null, REASON[r.reason] + (r.board !== null && r.board !== undefined && seat >= 0 ? (r.board === seat >> 1 ? " on your board" : trio() ? ` on ${partnerName(t, seat, r.board)}'s board` : " on your partner's board") : ""))),
      h("button.x", { "aria-label": "Close", onclick: () => { ui.dismissed = key; render(); } }, "×"),
      h("div.roll", null, h("div.in", null,
        r && [bill(t, seat >= 0 ? TEAM[seat] : r.winner ?? 0), h("div.stamp", null, r.winner === null ? "Split the check" : seat < 0 || won ? "Paid in full" : "Dish duty")],
        next ? [h("div.versus", null, h("div", null, names(next[0])), h("i", null, "vs"), h("div", null, names(next[1]))),
          h("div.count", { "data-count": "Next game in " })]
          : h("div", null, missing > 0 ? `Waiting for ${missing} more ${missing === 1 ? "player" : "players"}` : "Waiting for another table to finish"),
        youText && h("div.you", null, youText),
        h("div.row.after", null, r && S.games.some((o) => o.id === gameId(t)) && h("button.btn.small.look", { onclick: () => send({ t: "review", id: gameId(t) }) }, "Review the game"),
          inNext && h("button.btn.small.skip", { "aria-pressed": String(ready), title: people > 1 ? "The game starts once everyone playing is ready" : "", onclick: () => send({ t: "ready", on: !ready }) }, ready ? `Ready (${t.ready.length} of ${people})` : "Next game")),
        inNext && !ready && t.ready.length > 0 && h("div", null, `${names(t.ready)} ${t.ready.length > 1 ? "are" : "is"} ready to play`),
        isHost() && h("div.row", null, t.reading.length > 0 && h("button.btn.small", { onclick: () => send({ t: "startnow" }) }, "Don't wait"), !next && missing > 0 && h("button.btn.small", { onclick: () => send({ t: "bot" }) }, "Hire a bot"),
          !S.tables.some((o) => o.state === "live") && h("button.btn.small", { onclick: () => send({ t: "lobby" }) }, "Change teams")))));
  });
}

function renderCard(t, seat) {
  if (t.state === "lobby") {
    const open = t.seats.filter((s) => !s).length, ready = t.seats.every((s) => s && canPlay(s));
    return fill(card, ["lobby", S.tc, S.rules, S.host, open, ready, S.queue, S.players, t.seats], () => h("div.stack.lobby", null,
      h("div.stack", null, h("h2", null, "Set the table", h("small", null, MODES[S.boards][1])),
      h("div", null, h("span.lab", null, "Invite people with this link"),
        h("div.row", null, h("input.field", { readOnly: true, value: location.origin + "/r/" + S.code, "aria-label": "Invite link", onfocus: (e) => e.target.select() }),
          h("button.btn.small", { style: "flex:none", onclick: copyLink }, "Copy"))),
      h("div", null, h("span.lab", null, "Minutes + seconds per move"),
        h("div.seg", null, TCS.map((tc) => h("button", { disabled: !isHost(), "aria-pressed": String(tc === S.tc), onclick: () => send({ t: "tc", tc }) }, tc))))),
      h("div.rules", null, ruleSwitches()),
      h("div.stack", null, isHost() ? [h("div.row", null,
        h("button.btn", { onclick: () => send({ t: "bot" }) }, "Hire a bot"),
        h("button.btn", { onclick: () => send({ t: "shuffle" }) }, "Shuffle teams")),
      h("button.btn.go", { disabled: !ready, onclick: () => send({ t: "start" }) }, open ? `Waiting for ${open} more` : "Start game")]
        : h("div.quiet", null, open ? `Waiting for ${open} more ${open === 1 ? "player" : "players"}.` : `Waiting for ${P(S.host)?.name} to start.`),
      h("div.quiet", null, trio() ? "Click a seat to take it. Each team has one player on every board." : "Click a seat to take it. Partners play opposite colours on the two boards."),
      S.queue.length > 0 && h("div", null, h("span.lab", null, "Playing after the first game"), queueList()))));
  }
  const total = Object.keys(S.players).filter(canPlay).length, me = P(S.you), size = S.boards * 2, short = size * 2 - total;
  const open = t.state === "break" && ui.dismissed === t.id + "/" + t.number;
  fill(card, [t.id, t.game?.rules, t.champs, t.streak, t.state, S.queue, S.players, S.host, open, S.tables.map((o) => [o.id, o.next, o.state])], () => [
    S.tables.length > 1 && h("div.tabs", null, S.tables.map((o) => h("button", { "aria-pressed": String(o.id === t.id), disabled: seat >= 0 && t.state === "live",
      onclick: () => { ui.table = o.id; render(); } }, `Table ${S.tables.indexOf(o) + 1}`))),
    h("h2", null, "King of the hill", open && h("small", { "data-count": "Next game in " })),
    t.champs.length ? h("div.king", null, h("span.crown"), h("div", null, h("b", null, names(t.champs)),
      h("small", null, t.streak > 1 ? `${t.streak} wins in a row` : t.streak ? "1 win" : "Holding the table")))
      : h("div.quiet", null, "Winners of this game stay on."),
    S.queue.length > 0 && queueList(),
    t.game && houseRules(t.game.rules).length > 0 && h("div.house", null, h("b", null, "House rules: "), houseRules(t.game.rules).join(", ")),
    isHost() && total > size + S.boards && short > 0 && S.tables.length === 1 && h("div.stack", null,
      h("div.quiet", { style: "margin-top:10px" }, `With ${total} people, someone has to wait two games. ${short === 1 ? "One bot opens" : `${short} bots open`} a second table.`),
      h("button.btn.small", { onclick: () => send({ t: "bot" }) }, "Hire a bot")),
    (total > size || me.sitOut) && h("button.btn.small", { style: "margin-top:12px", onclick: () => send({ t: "sitout", on: !me.sitOut }) },
      me.sitOut ? "Rejoin the line" : isSeated() ? "Sit out after this game" : "Sit out")]);
}
function queueList() {
  const l = line(), upNow = S.tables.flatMap((o) => o.next?.flat() || []);
  const waiting = l.filter((p) => !upNow.includes(p)), order = [...l.filter((p) => upNow.includes(p)), ...waiting];
  const others = S.queue.filter((p) => !canPlay(p));
  return h("ol.line", null, [...order, ...others].map((id) => {
    const i = order.indexOf(id), next = upNow.includes(id) || (!upNow.length && i >= 0 && i < S.boards);
    return h("li" + (id === S.you ? ".me" : ""), null, h("span", null, i < 0 ? "–" : i + 1), h("b", null, P(id).name),
      h("em" + (next ? ".next" : ""), null, i < 0 ? (P(id).on ? "Sitting out" : "Away") : next ? "Next game" : P(id).bot ? "Spare" : ""));
  }));
}

const mate = () => trio() ? "Team" : "Partner";
let feedVersion = 0;
const feedDirty = () => { feedVersion++; if (S) render(); };
function renderFeed(t, seat) {
  fill(feedNav, ui.tab, () => ["Chat", "Moves", "Players", "Games"].map((n) => h("button", { "aria-pressed": String(n === ui.tab), onclick: () => { ui.tab = n; render(); } }, n)));
  sayForm.hidden = ui.tab !== "Chat";
  const seated = isSeated();
  teamBtn.hidden = !seated;
  teamBtn.textContent = ui.team ? mate() : "Everyone";
  teamBtn.setAttribute("aria-pressed", String(ui.team));
  teamBtn.title = "Switch who sees your message";
  const stick = feedBody.scrollHeight - feedBody.scrollTop - feedBody.clientHeight < 60 || feedBody._tab !== ui.tab;
  const before = feedBody._key;
  // Each move list keeps its own place, and follows the game unless scrolled up.
  const spots = [...feedBody.querySelectorAll(".moves")].map((m) => m.scrollHeight - m.scrollTop - m.clientHeight < 30 ? null : m.scrollTop);
  if (ui.tab === "Chat") fill(feedBody, ["chat", feedVersion], () => chat.map((m) => m.from
    ? h("p.msg", null, m.team && h("span.to", null, mate()), h("b", null, m.from + ": "), m.text) : h("p.msg.sys", null, m.text)));
  else if (ui.tab === "Moves") fill(feedBody, ["moves", t.id, t.number, seat, ui.moves, S.players, t.game?.boards.map((b) => b.moves.length)], () => t.game
    // Three lists don't fit side by side, so pick one.
    ? [trio() && h("div.seg.pick", null, layout.map((l, i) => h("button", { "aria-pressed": String(i === ui.moves), onclick: () => { ui.moves = i; render(); } },
      seat < 0 ? `Board ${l.b + 1}` : i ? partnerName(t, seat, l.b) : "You"))),
    h("div.boards", null, (trio() ? [ui.moves] : [0, 1]).map((i) => {
      const { b } = layout[i], mv = t.game.boards[b].moves, rows = [];
      for (let k = 0; k < mv.length; k += 2) rows.push(h("span", null, k / 2 + 1), h(k === mv.length - 1 ? "b.new" : "b", null, mv[k]), h(k + 1 === mv.length - 1 ? "b.new" : "b", null, mv[k + 1] || ""));
      return h("section", null, !trio() && h("h3", null, seat >= 0 ? (i ? "Partner" : "You") : `Board ${b + 1}`), h("div.moves", null, rows));
    }))] : h("div.quiet", null, "No moves yet."));
  else if (ui.tab === "Games") fill(feedBody, ["games", S.games, seated], () => S.games.length
    ? S.games.map((g) => { const side = (k) => g.names.filter((_, i) => TEAM[i] === k).join(" & "), w = g.result.winner; return h("div.past", null,
      h("div", null, h("b", null, w === null ? `${side(0)} and ${side(1)} drew` : `${side(w)} beat ${side(1 - w)}`), h("small", null, `${REASON[g.result.reason]}, ${g.moves} moves`)),
      h("button.btn.small", { disabled: seated, title: seated ? "You can review games between games" : "", onclick: () => send({ t: "review", id: g.id }) }, "Review")); })
    : h("div.quiet", null, "Finished games show up here, ready to review."));
  else fill(feedBody, ["players", S.players, S.host, S.tables.map((o) => [o.state, o.seats])], () => Object.entries(S.players)
    .sort(([, a], [, b]) => b.wins - a.wins || a.losses - b.losses)
    .map(([id, p]) => h("div.person", null, avatar(p, id),
      h("div.who", null, h("b", null, p.name + (id === S.you ? " (you)" : "")),
        h("small", null, [id === S.host && "Host", p.bot && "Bot", !p.on && "Away", p.sitOut && "Sitting out",
          S.tables.some((o) => o.state === "live" && o.seats.includes(id)) ? "Playing" : null].filter(Boolean).join(", ") || "Waiting")),
      h("span.score", null, `${p.wins}–${p.losses}`),
      isHost() && id !== S.you && h("button.kick", { onclick: () => send({ t: "kick", id }) }, "Remove"))));
  if (feedBody._key !== before && stick && ui.tab !== "Players") feedBody.scrollTop = feedBody.scrollHeight;
  if (feedBody._key !== before) feedBody.querySelectorAll(".moves").forEach((m, i) => { m.scrollTop = spots[i] ?? m.scrollHeight; });
  feedBody.classList.toggle("split", ui.tab === "Moves" && !!t.game);
  feedBody._tab = ui.tab;
}

function renderFoot(t, seat) {
  foot.hidden = seat < 0 || t.state !== "live";
  if (foot.hidden) return;
  const votes = t.game.drawVotes, mine = votes.includes(seat), armed = Date.now() < ui.resignArm;
  fill(foot, [votes, mine, armed], () => [
    h("button.btn.small", { onclick: () => send({ t: "draw", on: !mine }) }, mine ? `Take back draw (${votes.length}/${S.boards * 2})` : votes.length ? `Accept draw (${votes.length}/${S.boards * 2})` : "Offer draw"),
    h("button.btn.small", { onclick: () => {
      if (Date.now() < ui.resignArm) { ui.resignArm = 0; send({ t: "resign" }); }
      else { ui.resignArm = Date.now() + 3000; setTimeout(() => S && render(), 3050); }
      render();
    } }, armed ? "Resign for your team?" : "Resign")]);
}

// Clocks are split-flap: each figure is its own card, and only the ones that change turn over.
function flaps(el, text) {
  if (el.shown === text) return el;
  const slow = !text.includes(".") && el.shown?.length === text.length && !still();
  if (el.childElementCount !== text.length) el.replaceChildren(...[...text].map((ch) => h(ch === ":" || ch === "." ? "u" : "b", null, ch)));
  else [...text].forEach((ch, k) => {
    const card = el.children[k];
    if (card.textContent === ch) return;
    card.textContent = ch;
    if (slow) card.animate([{ transform: "perspective(90px) rotateX(70deg)", filter: "brightness(.55)" }, { transform: "none", filter: "none" }], { duration: 130, easing: "ease-out" });
  });
  el.shown = text;
  return el;
}
// The review says how long the next game will wait.
setInterval(() => {
  const el = review.open && S && document.querySelector("[data-hold]"), t = el && S.tables.find((o) => o.reading.includes(S.you));
  if (el) el.textContent = t ? `Your next game waits up to ${clockText(Math.max(20000, t.holdIn - elapsed()))} while you read.` : "";
}, 500);
function tickClocks() {
  if (!S || $("room").hidden) return;
  const t = S.tables.find((o) => o.id === ui.table), g = t?.game;
  if (g) cols.forEach((col, i) => {
    if (!layout[i]) return;
    for (const pos of [0, 1]) {
      const c = pos ? layout[i].bottom : 1 - layout[i].bottom, el = col.bars[pos].querySelector(".clock");
      if (!el) continue;
      const [ms, run] = clockOf(g, layout[i].b, c);
      flaps(el, clockText(ms));
      el.classList.toggle("run", run); el.classList.toggle("low", ms < 10000);
      if (ms < 10000) el.style.setProperty("--heat", (1 - ms / 10000).toFixed(2));
      if (i === 0 && pos === 1 && run && ms < 15000 && act.ctx() && act.lowAt !== t.number) { act.lowAt = t.number; play("low"); call("Clock's burning!", "sweat", 8000); }
    }
  });
  const big = $("big");
  if (big) {
    const n = Math.ceil((g.startsIn - elapsed()) / 1000);
    if (n <= 0) render();
    else if (big.textContent !== String(n)) { big.textContent = n; play("tick"); }
  }
  if (t?.nextIn !== null && t) for (const el of document.querySelectorAll("[data-count]")) {
    const left = Math.ceil((t.nextIn - elapsed()) / 1000);
    el.textContent = left > 0 || !t.reading.length ? el.dataset.count + Math.max(0, left) : t.reading.includes(S.you) ? "Waiting for you" : `${names(t.reading)} ${t.reading.length > 1 ? "are" : "is"} reading the review`;
  }
}
setInterval(tickClocks, 80);

// ---- settings ---------------------------------------------------------------
const dialog = $("dialog");
const toggle = (label, text, on, change, disabled) => h("label.toggle", null, h("span", null, label, h("small", null, text)),
  h("input.switch", { type: "checkbox", role: "switch", checked: on, disabled, onchange: (e) => change(e.target.checked) }));
const ruleSwitches = () => RULES.filter(([k]) => k in S.rules).map(([k, label, text]) => toggle(label, typeof text === "string" ? text : text(S.rules[k]), S.rules[k], (on) => send({ t: "rules", set: { [k]: on } }), !isHost()));
function openSettings() { dialog.showModal(); renderSettings(); }
function renderSettings() {
  if (!dialog.open) return;
  const host = S && isHost(), live = S?.tables.some((t) => t.state === "live");
  fill(dialog, [S?.rules, host, live, prefs, !!S, isMuted()], () => [
    h("div.set-head", null, h("h2", { id: "setTitle" }, "Settings"), h("button", { "aria-label": "Close settings", onclick: () => dialog.close() }, "×")),
    h("div.set-body", null,
      S && [h("h3", null, "Rules", (live || !host) && h("small", null, host ? "From the next game" : "Set by the host")), ruleSwitches()],
      h("h3", null, "Display"),
      h("div.toggle", null, h("span", null, "Board"), h("div.seg.tiles", { role: "group", "aria-label": "Board" }, [["red", "Red and white"], ["black", "Black and white"]].map(([k, name]) =>
        h("button", { type: "button", "aria-pressed": String(prefs.tiles === k), onclick: () => { prefs.tiles = k; savePrefs(); showTiles(); renderSettings(); } }, name)))),
      h("div.toggle", null, h("span", null, "Pieces"), h("div.seg.tiles", { role: "group", "aria-label": "Pieces" }, [["counter", "Off the counter"], ["standard", "Standard"]].map(([k, name]) =>
        h("button", { type: "button", "aria-pressed": String(prefs.pieces === k), onclick: () => { prefs.pieces = k; savePrefs(); showPieces(); renderSettings(); } }, name)))),
      toggle("Show legal moves", "Dots show where a selected piece can go.", prefs.dots, (on) => { prefs.dots = on; savePrefs(); if (S) render(); renderSettings(); }),
      toggle("Live evals", engine.usable() ? "Shows who's winning while you watch a game. Never while you play." : "This browser can't run Stockfish.", prefs.evals && engine.usable(), (on) => { prefs.evals = on; savePrefs(); if (S) render(); renderSettings(); }, !engine.usable()),
      toggle("Sound", "Moves, captures, checks and messages.", !isMuted(), () => { $("mute").click(); renderSettings(); }),
      toggle("Order bell", "Dings when a piece comes through the pass.", prefs.bell, (on) => { prefs.bell = on; savePrefs(); if (on) play("bell"); renderSettings(); }, isMuted()),
      h("button.btn.small", { onclick: () => { dialog.close(); openJukebox(); } }, "Open the jukebox"),
      h("p.credit", null, "Evals and reviews by Fairy-Stockfish 1.1.12, free software (GPL-3.0). ", engine.CREDIT.map(([t, url], i) => [i ? " · " : "", h("a", { href: url, target: "_blank", rel: "noopener" }, t)])))]);
}
$("settings").onclick = openSettings;

// ---- jukebox ----------------------------------------------------------------
const box = $("jukebox");
let loud = +(store(localStorage, "volume") || 60);
music.setVolume(loud / 100);
function openJukebox() { renderJukebox(); if (!box.open) box.showModal(); }
function renderJukebox() {
  const on = music.playing();
  $("juke").classList.toggle("on", !!on);
  fill(box, [on?.name, loud, isMuted()], () => [
    h("div.jk-art" + (on ? ".on" : ""), { innerHTML: jukebox() }),
    h("div.jk-side", null, h("div.set-head", null, h("h2", { id: "jukeTitle" }, "Jukebox"), h("button", { "aria-label": "Close jukebox", onclick: () => box.close() }, "×")),
      h("div.jk-keys", null, music.SONGS.map((s, i) => h("button", { "aria-pressed": String(s === on), onclick: () => { if (isMuted()) $("mute").click(); s === on ? music.stop() : music.start(audio(), s); renderJukebox(); } },
        h("i", null, "ABC"[i] + "1"), h("span", null, s.name, h("small", null, s === on ? "Playing. Press to stop" : s.note))))),
      h("label.jk-vol", null, "Volume", h("input", { type: "range", min: 5, max: 100, value: loud, oninput: (e) => { loud = +e.target.value; music.setVolume(loud / 100); store(localStorage, "volume", String(loud)); } })))]);
}
$("juke").onclick = openJukebox;
box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

// ---- header -----------------------------------------------------------------
async function copyLink() {
  const url = location.origin + "/r/" + S.code;
  try { await navigator.clipboard.writeText(url); toast("Invite link copied"); }
  catch { prompt("Copy this link", url); }    // clipboard needs https or localhost
}
$("code").onclick = copyLink;
const showMute = () => { $("mute").textContent = isMuted() ? "Sound off" : "Sound on"; $("mute").setAttribute("aria-pressed", String(isMuted())); };
$("mute").onclick = () => { setMuted(!isMuted()); showMute(); if (isMuted()) { music.stop(); renderJukebox(); } if (!isMuted()) play("move"); };
showMute();
$("leave").onclick = () => {
  if (S.tables.some((t) => t.state === "live" && t.seats.includes(S.you)) && !confirm("Leaving now loses this game for your team. Leave anyway?")) return;
  send({ t: "leave" }); store(sessionStorage, "token:" + code, null); exitRoom(true);
};
connect();
