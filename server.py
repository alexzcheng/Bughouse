#!/usr/bin/env python3
"""Bughouse server. Standard library only:  python3 server.py [--port 8000]"""
import argparse
import asyncio
import gzip
import json
import os
import random
import re
import secrets
import socket
import time
from functools import lru_cache
from pathlib import Path

from bughouse import bot
from bughouse.game import TEAM
from bughouse.room import MAX_PEOPLE, TIME_CONTROLS, Room
from bughouse.ws import Closed, WebSocket, accept_key

PUBLIC = Path(__file__).resolve().parent / "public"
TYPES = {".jpg": "image/jpeg", ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
         ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8"}
# The analysis engine runs in the browser on shared memory, which browsers only
# allow on pages that send these two headers.
ISOLATED = "Cross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\n"
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"       # no I, L or O
MAX_ROOMS = 500
EMPTY_ROOM_TTL = 120
MAX_CONNECTIONS = 2000

now = time.monotonic


class Live:
    """A Room plus the sockets watching it."""
    def __init__(self, room):
        self.room = room
        self.socks = {}         # pid -> WebSocket
        self.chat = []
        self.thinking = set()   # (table id, game number, board, ply) bots are on

    def push_state(self):
        t = now()
        self.room.dirty = False
        for pid, ws in list(self.socks.items()):
            ws.send(json.dumps({"t": "state", "s": self.room.snapshot(t, pid)}, separators=(",", ":")))

    def say(self, text, sender=None, to=None):
        """to=None is the whole room; otherwise a list of player ids."""
        line = {"t": "chat", "text": text, "from": sender and sender.name,
                "id": sender and sender.id, "team": to is not None}
        if to is None:
            self.chat = (self.chat + [line])[-60:]
        for pid, ws in list(self.socks.items()):
            if to is None or pid in to:
                ws.send(json.dumps(line))

    def flush(self):
        for text in self.room.log:
            self.say(text)
        self.room.log.clear()
        if self.room.dirty:
            self.push_state()


rooms = {}
connections = 0
tasks = set()


def spawn(coro):
    task = asyncio.create_task(coro)
    tasks.add(task)
    task.add_done_callback(tasks.discard)


# -- bots ---------------------------------------------------------------------
async def bot_move(live, table, seat, key):
    try:
        await asyncio.sleep(random.uniform(0.7, 2.4))
        if table.state != "live" or table.number != key[1]:
            return
        # A partner's capture can arrive while the bot thinks, so look afresh.
        board = table.game.boards[seat // 2].copy()
        board.others = [(suffix, o.copy()) for suffix, o in board.others]    # the search runs in another thread
        mv = await asyncio.to_thread(bot.choose, board)
        if mv and table.state == "live" and table.number == key[1]:
            game = table.game
            live.room.move(table.seats[seat], mv, now())
            if game.chooses(seat):
                bot.give_all(game, seat, now())
            live.flush()
        elif not mv:
            await asyncio.sleep(0.5)        # waiting on the partner for a blocker
    finally:
        live.thinking.discard(key)


def run_bots(live):
    t = now()
    for table in live.room.tables:
        if table.state != "live" or t < table.game.started_at:
            continue
        for b, board in enumerate(table.game.boards):
            seat = b * 2 + board.turn
            key = (table.id, table.number, b, board.ply)
            if live.room.is_bot(table.seats[seat]) and key not in live.thinking:
                live.thinking.add(key)
                spawn(bot_move(live, table, seat, key))


async def ticker():
    last_ping = now()
    while True:
        await asyncio.sleep(0.1)
        t = now()
        ping = t - last_ping > 20
        if ping:
            last_ping = t
        for code, live in list(rooms.items()):
            try:
                live.room.tick(t)
                run_bots(live)
                live.flush()
            except Exception as e:      # one broken room must not stop the rest
                print(f"room {code}: {e!r}")
            if ping:
                for ws in list(live.socks.values()):
                    ws.ping()
            if live.socks:
                live.room.empty_since = None
            elif live.room.empty_since is None:
                live.room.empty_since = t
            elif t - live.room.empty_since > EMPTY_ROOM_TTL:
                del rooms[code]


# -- one connected browser ----------------------------------------------------
def clean(value, limit):
    text = re.sub(r"[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]", " ", str(value or ""))
    return re.sub(r"\s+", " ", text).strip()[:limit]


def room_list():
    out = []
    for live in rooms.values():
        r = live.room
        if r.public and live.socks:
            out.append({"code": r.code, "tc": r.tc, "boards": r.boards, "running": r.running,
                        "players": [p.name for p in r.players.values()]})
    return sorted(out, key=lambda r: -len(r["players"]))[:30]


def enter(ws, msg):
    """Handle create / join. Returns (live, player), or None after an error."""
    def fail(text):
        ws.send(json.dumps({"t": "error", "text": text}))

    if msg.get("t") == "create":
        if len(rooms) >= MAX_ROOMS:
            return fail("The server is full right now. Try again in a few minutes.")
        code = next(c for c in iter(lambda: "".join(secrets.choice(CODE_ALPHABET) for _ in range(4)), None)
                    if c not in rooms)
        tc = msg.get("tc") if msg.get("tc") in TIME_CONTROLS else "3+0"
        live = rooms[code] = Live(Room(code, bool(msg.get("public", True)), tc, 3 if msg.get("boards") == 3 else 2))
    else:
        live = rooms.get(clean(msg.get("room"), 8).upper())
        if not live:
            return fail("That room has closed or the code is wrong.")

    room = live.room
    token = msg.get("token")
    player = next((p for p in room.players.values() if token and not p.bot and p.token == token), None)
    if player:
        old = live.socks.pop(player.id, None)
        if old:
            old.send(json.dumps({"t": "replaced"}))
            spawn(old.close())
        room.set_connected(player.id, True, now())
    else:
        if len(room.players) >= MAX_PEOPLE:
            return fail("That room is full.")
        player = room.join(clean(msg.get("name"), 16) or f"Guest {random.randint(100, 999)}", now())
        room.log.append(f"{player.name} joined")
    live.socks[player.id] = ws
    ws.send(json.dumps({"t": "joined", "room": room.code, "id": player.id, "token": player.token,
                        "name": player.name, "chat": live.chat}))
    return live, player


def handle(live, player, msg):
    room, pid, t = live.room, player.id, now()
    kind, host = msg.get("t"), live.room.host == player.id
    if kind == "move":
        mv = msg.get("m")
        if isinstance(mv, str) and 4 <= len(mv) <= 8:
            room.move(pid, mv, t)
    elif kind == "give":
        room.give(pid, msg.get("piece"), msg.get("board"), t)
    elif kind == "seat" and isinstance(msg.get("seat"), int):
        room.take_seat(pid, msg["seat"], t)
    elif kind == "review":
        ws = live.socks.get(pid)
        game = next((g for g in room.games if g["id"] == msg.get("id")), None)
        if ws and game:
            ws.send(json.dumps({"t": "review", "game": game}, separators=(",", ":")))
    elif kind == "reading":
        room.set_reading(pid, bool(msg.get("on")), t)
    elif kind == "ready":
        room.set_ready(pid, bool(msg.get("on")), t)
    elif kind == "startnow" and host:
        room.start_now(t)
    elif kind == "resign":
        room.resign(pid, t)
    elif kind == "draw":
        room.vote_draw(pid, bool(msg.get("on")), t)
    elif kind == "sitout":
        room.set_sit_out(pid, bool(msg.get("on")), t)
    elif kind == "chat":
        text = clean(msg.get("text"), 200)
        table, seat = room.seat_of(pid)
        if text and msg.get("team") and table:
            live.say(text, player, [p for i, p in enumerate(table.seats) if TEAM[i] == TEAM[seat]])
        elif text:
            live.say(text, player)
    elif kind == "start" and host:
        room.start(t)
    elif kind == "shuffle" and host:
        room.shuffle()
    elif kind == "lobby" and host:
        room.to_lobby(t)
    elif kind == "bot" and host:
        room.add_bot(t)
    elif kind == "tc" and host and msg.get("tc") in TIME_CONTROLS:
        room.tc = msg["tc"]
        room.dirty = True
    elif kind == "rules" and host and isinstance(msg.get("set"), dict):
        room.set_rules(msg["set"])
    elif kind == "kick" and host and msg.get("id") in room.players and msg["id"] != pid:
        target = msg["id"]
        room.remove(target, t, "was removed by the host")
        ws = live.socks.pop(target, None)
        if ws:
            ws.send(json.dumps({"t": "kicked"}))
            spawn(ws.close())


async def client(ws):
    live = player = None
    budget, last = 30.0, now()          # simple token bucket against floods
    try:
        while True:
            raw = await ws.recv()
            t = now()
            budget, last = min(30.0, budget + (t - last) * 12), t
            if budget < 1:
                continue
            budget -= 1
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(msg, dict):
                continue
            kind = msg.get("t")
            if kind == "rooms":
                ws.send(json.dumps({"t": "rooms", "rooms": room_list()}))
            elif kind in ("create", "join") and not live:
                got = enter(ws, msg)
                if got:
                    live, player = got
                    live.room.dirty = True
                    live.flush()
            elif live and live.socks.get(player.id) is ws:
                if kind == "leave":
                    live.socks.pop(player.id)
                    live.room.remove(player.id, now())
                    live.flush()
                    live = player = None
                else:
                    handle(live, player, msg)
                    live.flush()
    except Closed:
        pass
    finally:
        if live and live.socks.get(player.id) is ws:
            del live.socks[player.id]
            live.room.set_connected(player.id, False, now())
            live.flush()
        await ws.close()


# -- http ---------------------------------------------------------------------
@lru_cache
def engine_file(name):
    """The engine never changes under its versioned folder, so compress it once."""
    return gzip.compress((PUBLIC / name).read_bytes(), 9)


async def on_connection(reader, writer):
    global connections
    connections += 1
    try:
        if connections > MAX_CONNECTIONS:
            return
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)
        lines = head.decode("latin-1").split("\r\n")
        method, target, *_ = lines[0].split(" ") + ["", ""]
        headers = {k.strip().lower(): v.strip() for k, _, v in (l.partition(":") for l in lines[1:] if l)}
        path = target.split("?")[0]

        if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
            writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                          f"Sec-WebSocket-Accept: {accept_key(headers.get('sec-websocket-key', ''))}\r\n\r\n").encode())
            sock = writer.get_extra_info("socket")
            if sock:
                sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            await client(WebSocket(reader, writer))
            return

        status, ctype, body, extra = "404 Not Found", "text/plain", b"Not found", "Cache-Control: no-cache\r\n"
        if method not in ("GET", "HEAD"):
            status, body = "405 Method Not Allowed", b"Method not allowed"
        elif path == "/" or re.fullmatch(r"/r/[A-Za-z]{1,8}", path):
            status, ctype, body = "200 OK", TYPES[".html"], (PUBLIC / "index.html").read_bytes()
        elif re.fullmatch(r"/[\w-]+\.(css|js|svg|jpg)", path) and (PUBLIC / path[1:]).is_file():
            f = PUBLIC / path[1:]
            status, ctype, body = "200 OK", TYPES[f.suffix], f.read_bytes()
        elif re.fullmatch(r"/fairy-stockfish-[\d.]+/[A-Za-z][A-Za-z.]*", path) and (PUBLIC / path[1:]).is_file():
            f = PUBLIC / path[1:]
            status, ctype, extra = "200 OK", TYPES.get(f.suffix, "text/plain"), "Cache-Control: public, max-age=31536000, immutable\r\nVary: Accept-Encoding\r\n"
            if "gzip" in headers.get("accept-encoding", ""):
                body, extra = await asyncio.to_thread(engine_file, path[1:]), extra + "Content-Encoding: gzip\r\n"
            else:
                body = f.read_bytes()
        writer.write((f"HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n"
                      f"{extra}{ISOLATED}X-Content-Type-Options: nosniff\r\n"
                      "Connection: close\r\n\r\n").encode() + (b"" if method == "HEAD" else body))
        await writer.drain()
    except (asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError,
            ConnectionError, OSError):
        pass
    finally:
        connections -= 1
        writer.close()


def lan_address():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))    # picks an interface; sends nothing
            return s.getsockname()[0]
    except OSError:
        return None


async def main():
    ap = argparse.ArgumentParser(description="Bughouse server")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)))
    ap.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"),
                    help="0.0.0.0 lets others on your network join; 127.0.0.1 keeps it to this computer")
    args = ap.parse_args()
    server = await asyncio.start_server(on_connection, args.host, args.port)
    spawn(ticker())
    print(f"Bughouse is running:  http://localhost:{args.port}", flush=True)
    if args.host == "0.0.0.0" and lan_address():
        print(f"On your network:      http://{lan_address()}:{args.port}", flush=True)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
