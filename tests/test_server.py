"""End-to-end: real sockets against the real server, with short breaks."""
import asyncio
import base64
import json
import os
import struct
import unittest

import server
from bughouse import room as room_module


class Client:
    async def open(self, port):
        self.r, self.w = await asyncio.open_connection("127.0.0.1", port)
        key = base64.b64encode(os.urandom(16)).decode()
        self.w.write((f"GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        head = await self.r.readuntil(b"\r\n\r\n")
        assert b"101" in head and server.accept_key(key).encode() in head
        self.state = self.joined = self.error = None
        self.chat, self.closed = [], False
        self.task = asyncio.create_task(self.pump())
        return self

    async def pump(self):
        try:
            while True:
                b0, n = await self.r.readexactly(2)
                if n == 126:
                    n = struct.unpack(">H", await self.r.readexactly(2))[0]
                elif n == 127:
                    n = struct.unpack(">Q", await self.r.readexactly(8))[0]
                data = await self.r.readexactly(n)
                if b0 & 15 != 1:
                    continue
                m = json.loads(data)
                if m["t"] == "state":
                    self.state = m["s"]
                elif m["t"] == "joined":
                    self.joined = m
                elif m["t"] == "chat":
                    self.chat.append(m)
                elif m["t"] == "error":
                    self.error = m["text"]
        except (asyncio.IncompleteReadError, ConnectionError):
            self.closed = True

    def send(self, **m):
        self.raw(json.dumps(m).encode())

    def raw(self, data):
        mask = os.urandom(4)
        n = len(data)
        head = b"\x81" + (bytes([0x80 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n))
        self.w.write(head + mask + bytes(c ^ mask[i & 3] for i, c in enumerate(data)))

    def seat(self):
        for t in self.state["tables"]:
            if t["state"] == "live" and self.id in t["seats"]:
                return t["seats"].index(self.id)

    @property
    def id(self):
        return self.joined["id"]


async def until(fn, timeout=5):
    for _ in range(int(timeout / .02)):
        try:
            if fn():
                return
        except (TypeError, KeyError, IndexError):
            pass
        await asyncio.sleep(.02)
    raise AssertionError("timed out waiting")


class EndToEnd(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.saved = room_module.INTERMISSION, room_module.Game.__init__.__defaults__
        room_module.INTERMISSION = .3
        room_module.Game.__init__.__defaults__ = (.1, None)      # short countdown
        server.rooms.clear()
        self.srv = await asyncio.start_server(server.on_connection, "127.0.0.1", 0)
        self.port = self.srv.sockets[0].getsockname()[1]
        self.tick = asyncio.create_task(server.ticker())
        self.clients = []

    async def asyncTearDown(self):
        room_module.INTERMISSION, room_module.Game.__init__.__defaults__ = self.saved
        self.tick.cancel()
        for c in self.clients:
            c.task.cancel()
            c.w.close()
        self.srv.close()

    async def enter(self, n, **create):
        for i in range(n):
            c = await Client().open(self.port)
            self.clients.append(c)
            if i == 0:
                c.send(t="create", name="P0", public=True, tc="5+0", **create)
            else:
                c.send(t="join", room=self.clients[0].joined["room"], name=f"P{i}")
            await until(lambda: c.joined and c.state)
        return self.clients

    async def test_six_players_king_of_the_hill(self):
        cs = await self.enter(6)
        cs[1].send(t="start")                       # not the host
        await asyncio.sleep(.1)
        self.assertFalse(cs[0].state["running"])
        cs[0].send(t="start")
        await until(lambda: all(c.state["running"] for c in cs))
        waited = set()
        for number in range(1, 6):
            await until(lambda: all(c.state["tables"][0]["number"] == number and c.state["tables"][0]["state"] == "live" for c in cs))
            seated = [c for c in cs if c.seat() is not None]
            self.assertEqual(len(seated), 4)
            self.assertTrue(waited <= {c.id for c in seated})       # nobody waits twice
            waited = {c.id for c in cs} - {c.id for c in seated}
            quitter = seated[number % 4]
            team = {0, 3} if quitter.seat() in (0, 3) else {1, 2}
            winners = {c.id for c in seated if c.seat() not in team}
            quitter.send(t="resign")
            await until(lambda: cs[0].state["tables"][0]["state"] == "break")
            self.assertEqual(set(cs[0].state["tables"][0]["champs"]), winners)

    async def test_moves_privacy_and_reconnect(self):
        cs = await self.enter(5)
        cs[0].send(t="start")
        await until(lambda: all(c.state["running"] for c in cs))
        await asyncio.sleep(.15)
        by = {c.seat(): c for c in cs}
        self.assertEqual(by[1].state["tables"][0]["game"]["legal"], [])
        by[1].send(t="move", m="e7e5")              # out of turn
        by[0].send(t="move", m="e2e5")              # illegal
        by[0].raw(b"not json"); by[0].raw(b"[1,2]"); by[0].send(t="move", m={"x": 1}); by[0].send(t="seat", seat="a")
        by[0].send(t="move", m="e2e4")
        await until(lambda: by[None].state["tables"][0]["game"]["boards"][0]["moves"] == ["e4"])
        by[1].send(t="move", m="d7d5")
        await until(lambda: by[0].state["tables"][0]["game"]["boards"][0]["turn"] == 0)
        by[0].send(t="move", m="e4d5")
        await until(lambda: by[3].state["tables"][0]["game"]["boards"][1]["pockets"][1]["P"] == 1)

        by[0].send(t="chat", team=True, text="secret")
        by[0].send(t="chat", text="hello <b>all</b>")
        await until(lambda: all(any(m["text"].startswith("hello") for m in c.chat) for c in cs))
        heard = {s for s, c in by.items() if any(m["text"] == "secret" for m in c.chat)}
        self.assertEqual(heard, {0, 3})

        old = by[1]
        old.w.close()
        await until(lambda: not by[0].state["players"][old.id]["on"])
        back = await Client().open(self.port)
        self.clients.append(back)
        back.send(t="join", room=old.joined["room"], token=old.joined["token"])
        await until(lambda: back.state and by[0].state["players"][old.id]["on"])
        self.assertEqual((back.id, back.seat()), (old.id, 1))
        self.assertTrue(back.state["tables"][0]["game"]["legal"])

        by[0].send(t="leave")                       # walking out loses the game
        await until(lambda: by[3].state["tables"][0]["state"] == "break")
        self.assertEqual(by[3].state["tables"][0]["game"]["result"]["reason"], "abandonment")
        self.assertNotIn(by[0].id, by[3].state["players"])

    async def test_house_rules_are_host_only_and_start_next_game(self):
        cs = await self.enter(4)
        cs[1].send(t="rules", set={"backRank": False})
        cs[0].send(t="rules", set={"dropMate": False, "backRank": "bogus", "nope": True})
        await until(lambda: cs[1].state["rules"]["dropMate"] is False)
        self.assertEqual(cs[1].state["rules"], {"dropMate": False, "backRank": True, "steal": True, "fischer": False})
        cs[0].send(t="start")
        await until(lambda: cs[1].state["running"])
        cs[0].send(t="rules", set={"backRank": False})
        await until(lambda: cs[1].state["rules"]["backRank"] is False)
        self.assertTrue(cs[1].state["tables"][0]["game"]["rules"]["backRank"])
        cs[0].send(t="resign")
        await until(lambda: cs[1].state["tables"][0]["number"] == 2)
        self.assertEqual(cs[1].state["tables"][0]["game"]["rules"]["backRank"], False)
        self.assertTrue(any("no drop checkmate, no drops on the opponent's back rank" in m["text"] for m in cs[1].chat))

    async def test_six_players_on_three_boards(self):
        cs = await self.enter(6, boards=3)
        cs[0].send(t="rules", set={"loop": False})
        cs[0].send(t="start")
        await until(lambda: all(c.state["running"] for c in cs))
        await asyncio.sleep(.15)
        by = {c.seat(): c for c in cs}
        game = lambda: by[5].state["tables"][0]["game"]
        self.assertEqual((by[0].state["boards"], len(game()["boards"])), (3, 3))
        by[2].send(t="move", m="e2e4")
        await until(lambda: by[3].state["tables"][0]["game"]["legal"])
        by[3].send(t="move", m="d7d5")
        await until(lambda: game()["boards"][1]["moves"] == ["e4", "d5"])
        by[2].send(t="move", m="e4d5")
        await until(lambda: game()["held"] == [[], ["P"]])
        by[0].send(t="give", piece="P", board=2)    # not a middle player
        by[2].send(t="give", piece=["P"], board={"x": 1})
        by[2].send(t="give", piece="P", board=2)
        await until(lambda: game()["boards"][2]["pockets"][1]["P"] == 1 and game()["held"] == [[], []])
        by[2].send(t="chat", team=True, text="secret")
        by[2].send(t="chat", text="done")
        await until(lambda: all(any(m["text"] == "done" for m in c.chat) for c in cs))
        self.assertEqual({s for s, c in by.items() if any(m["text"] == "secret" for m in c.chat)}, {1, 2, 5})

    async def test_eight_players_get_two_tables(self):
        room_module.REFILL, saved = .2, room_module.REFILL
        try:
            cs = await self.enter(8)
            cs[0].send(t="start")
            await until(lambda: len(cs[0].state["tables"]) == 2 and all(c.seat() is not None for c in cs))
        finally:
            room_module.REFILL = saved

    async def test_bad_room_oversize_and_paths(self):
        c = await Client().open(self.port)
        self.clients.append(c)
        c.send(t="join", room="NOPE", name="x")
        await until(lambda: c.error)
        c.raw(b"x" * 20000)
        await until(lambda: c.closed)
        for path, ok in (("/", b"200"), ("/r/ABCD", b"200"), ("/app.js", b"200"),
                         ("/../server.py", b"404"), ("/server.py", b"404"), ("/%2e%2e/server.py", b"404")):
            r, w = await asyncio.open_connection("127.0.0.1", self.port)
            w.write(f"GET {path} HTTP/1.1\r\n\r\n".encode())
            self.assertIn(ok, (await r.read()).split(b"\r\n")[0], path)
            w.close()


if __name__ == "__main__":
    unittest.main()
