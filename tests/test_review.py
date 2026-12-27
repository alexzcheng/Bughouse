"""What the server keeps for the game review, and the engine files it serves."""
import asyncio
import gzip
import json
import random
import unittest

import server
from bughouse.engine import Board
from bughouse.game import Game
from bughouse.room import READING, Room


def play_out(game, rng, plies=120):
    now = 1.0
    for _ in range(plies):
        seats = [b * 2 + bd.turn for b, bd in enumerate(game.boards) if bd.legal_moves()]
        if game.result or not seats:
            break
        now += .5
        seat = rng.choice(seats)
        game.move(seat, rng.choice(game.boards[seat // 2].legal_moves()), now)
        if game.chooses(seat):
            for piece in list(game.held[[0, 1, 1, 0, 0, 1][seat]]):
                game.give(seat, piece, rng.choice((0, 2)), now)


class Record(unittest.TestCase):
    def test_replaying_the_record_gives_the_game(self):
        rng = random.Random(5)
        for n in range(8):
            rules = {k: rng.random() < .5 for k in ("dropMate", "backRank", "steal", "fischer")}
            boards = 3 if n % 2 else 2
            game = Game(9999, 0, 0.0, 0, {**rules, **({"loop": False} if boards == 3 else {})}, boards=boards)
            play_out(game, rng)
            shown, moves = list(game.opening), [[] for _ in game.boards]
            for e in json.loads(json.dumps(game.record)):       # keys turn into text on the way
                if "m" in e:
                    before = shown[e["b"]]
                    moves[e["b"]].append(e["san"])
                for b, state in e["set"].items():
                    shown[int(b)] = state
                if "m" in e:
                    self.assertEqual(shown[e["b"]]["turn"], 1 - before["turn"])
            self.assertEqual(moves, game.moves)
            self.assertEqual(shown, [game.state(b) for b in range(boards)])

    def test_banned_moves_are_exactly_what_the_house_rules_take_away(self):
        rng = random.Random(3)
        seen = 0
        for _ in range(14):
            game = Game(9999, 0, 0.0, 0, {"dropMate": False, "steal": True})
            play_out(game, rng, 90)
            for board in game.boards:
                free = board.copy()
                free.rules, free.others = {**board.rules, "dropMate": True}, []
                mine = {m[:4] + m[4:5] for m in board.legal_moves()}
                self.assertEqual(set(board.banned()), set(free.legal_moves()) - mine)
                seen += len(board.banned())
        board = Board.from_fen("6k1/5ppp/8/8/8/8/5PPP/6K1[R] w - - 0 1", dropMate=False)
        self.assertIn("R@d8", board.banned())
        other = Board.from_fen("4k3/8/8/8/8/8/8/N3K3 w - - 0 1")
        board = Board.from_fen("8/P6k/8/8/8/8/8/K7 w - - 0 1")
        board.others = [("", other)]
        self.assertEqual(board.banned(), ["a7a8q", "a7a8r", "a7a8b"])


class Reading(unittest.TestCase):
    def finished(self):
        room = Room("ABCD")
        people = [room.join(n, 0) for n in "abcd"]
        room.start(0)
        seats = room.tables[0].seats
        room.move(seats[0], "e2e4", 5)
        room.resign(seats[0], 6)
        return room, people

    def test_finished_games_are_kept(self):
        room, _ = self.finished()
        self.assertEqual(room.snapshot(6)["games"][0]["moves"], 1)
        self.assertEqual(room.games[0]["names"], ["a", "b", "c", "d"])
        json.dumps(room.games)

    def test_the_next_game_waits_for_a_reader(self):
        room, people = self.finished()
        room.set_reading(people[0].id, True, 7)
        room.tick(30)
        self.assertEqual(room.tables[0].state, "break")
        self.assertEqual(room.snapshot(30)["tables"][0]["reading"], [people[0].id])
        room.set_reading(people[0].id, False, 30)
        room.tick(31)
        self.assertEqual(room.tables[0].state, "break")     # a moment to get ready
        room.tick(36)
        self.assertEqual(room.tables[0].state, "live")

    def test_but_not_for_ever(self):
        room, people = self.finished()
        room.set_reading(people[0].id, True, 7)
        room.tick(6 + 10 + READING + 1)
        self.assertEqual(room.tables[0].state, "live")
        self.assertFalse(people[0].reading)

    def test_next_game_starts_once_everyone_is_ready(self):
        room, people = self.finished()
        for p in people[:3]:
            room.set_ready(p.id, True, 7)
        self.assertEqual(room.tables[0].state, "break")
        self.assertEqual(len(room.snapshot(7)["tables"][0]["ready"]), 3)
        room.set_reading(people[3].id, True, 7)
        room.set_ready(people[3].id, True, 8)
        self.assertEqual(room.tables[0].state, "live")
        self.assertFalse(any(p.ready or p.reading for p in people))

    def test_bots_are_always_ready(self):
        room = Room("ABCD")
        me = room.join("a", 0)
        for _ in range(3):
            room.add_bot(0)
        room.start(0)
        room.move(room.tables[0].seats[0], "e2e4", 5)
        room.resign(me.id, 6)
        room.set_ready(me.id, True, 7)
        self.assertEqual(room.tables[0].state, "live")

    def test_host_can_stop_waiting(self):
        room, people = self.finished()
        room.set_reading(people[1].id, True, 7)
        room.start_now(30)
        room.tick(34)
        self.assertEqual(room.tables[0].state, "live")


class Files(unittest.IsolatedAsyncioTestCase):
    async def get(self, path, *headers):
        r, w = await asyncio.open_connection("127.0.0.1", self.port)
        w.write("\r\n".join([f"GET {path} HTTP/1.1", *headers, "", ""]).encode())
        head, body = (await r.read()).split(b"\r\n\r\n", 1)
        w.close()
        return head.decode(), body

    async def test_engine_and_isolation(self):
        srv = await asyncio.start_server(server.on_connection, "127.0.0.1", 0)
        self.port = srv.sockets[0].getsockname()[1]
        folder = "/fairy-stockfish-1.1.12/"
        raw = (server.PUBLIC / folder[1:] / "stockfish.wasm").read_bytes()
        head, body = await self.get(folder + "stockfish.wasm", "Accept-Encoding: gzip, br")
        self.assertIn("Content-Type: application/wasm", head)
        self.assertIn("immutable", head)
        self.assertEqual(gzip.decompress(body), raw)
        head, body = await self.get(folder + "stockfish.wasm")
        self.assertEqual(body, raw)
        for path in ("/", "/app.js", folder + "stockfish.worker.js"):
            head, _ = await self.get(path)
            self.assertIn("200 OK", head)
            self.assertIn("Cross-Origin-Opener-Policy: same-origin", head)
            self.assertIn("Cross-Origin-Embedder-Policy: require-corp", head)
        for path in (folder + "../../server.py", folder, "/fairy-stockfish-../../server.py"):
            head, _ = await self.get(path)
            self.assertIn("404", head)
        srv.close()


if __name__ == "__main__":
    unittest.main()
