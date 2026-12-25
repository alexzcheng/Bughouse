"""Fischer random: shuffled starts, and castling from any of them."""
import random
import unittest

from bughouse import bot
from bughouse.engine import INDEX, START, Board, shuffled
from bughouse.game import Game
from bughouse.room import Room
from bughouse.rules import STANDARD, describe
from tests.test_engine import perft


def board(fen, **rules):
    return Board.from_fen(fen, fischer=True, **rules)


def castles(b):
    return {m for m in b.legal_moves() if b.castle(m)}


class Starts(unittest.TestCase):
    def test_all_960_and_nothing_else(self):
        rng, seen = random.Random(1), set()
        for _ in range(15000):
            pos = shuffled(rng)
            row = pos[:8]
            self.assertEqual(sorted(row), sorted("RNBQKBNR"))
            bishops = [f for f, c in enumerate(row) if c == "B"]
            self.assertEqual(sum(bishops) % 2, 1)
            self.assertLess(row.index("R"), row.index("K"))
            self.assertLess(row.index("K"), row.rindex("R"))
            self.assertEqual(pos[8:], START[8:56] + row.lower())
            seen.add(row)
        self.assertEqual(len(seen), 960)

    def test_same_on_every_board_and_new_each_game(self):
        for boards in (2, 3):
            starts = set()
            for _ in range(12):
                g = Game(60, 0, 0, 0, {"fischer": True}, boards=boards)
                self.assertEqual(len({"".join(b.b) for b in g.boards}), 1)
                starts.add("".join(g.boards[0].b))
            self.assertGreater(len(starts), 6)

    def test_off_by_default(self):
        self.assertFalse(STANDARD["fischer"])
        self.assertEqual("".join(Game(60, 0, 0).boards[0].b), START)

    def test_described(self):
        self.assertEqual(describe({**STANDARD, "fischer": True}), ["Fischer random"])
        self.assertEqual(describe(STANDARD), [])


class Perft960(unittest.TestCase):
    """Move counts against published Fischer random reference values."""
    def check(self, fen, counts):
        for d, n in enumerate(counts, 1):
            self.assertEqual(perft(board(fen), d), n, (fen, d))

    def test_reference(self):
        self.check("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KQkq -", [21, 528, 12189])
        self.check("2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w KQkq -", [21, 807, 18002])
        self.check("b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w KQ -", [20, 479, 10471])
        self.check("qbbnnrkr/2pp2pp/p7/1p2pp2/8/P3PP2/1PPP1KPP/QBBNNR1R w kq -", [22, 593, 13440])

    def test_normal_positions_count_the_same(self):
        self.check("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -", [48, 2039])
        self.check("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -", [6, 264, 9467])


class Castling(unittest.TestCase):
    def after(self, fen, move):
        b = board(fen)
        self.assertIn(move, b.legal_moves())
        san = b.san(move)
        self.assertIsNone(b.push(move))         # nothing is captured
        self.assertFalse(b.castling & set("KQ"))
        rank = "".join(b.b[:8]) if b.turn else "".join(b.b[56:])
        return san, rank, b.last

    def test_ends_on_the_usual_squares(self):
        for fen, move, want in (
                ("4k3/8/8/8/8/8/8/R3K2R w KQ -", "e1h1", ("O-O", "R....RK.", (4, 6))),
                ("4k3/8/8/8/8/8/8/R3K2R w KQ -", "e1a1", ("O-O-O", "..KR...R", (4, 2))),
                ("4k3/8/8/8/8/8/8/1R3KR1 w KQ -", "f1g1", ("O-O", ".R...RK.", (5, 6))),      # they swap
                ("4k3/8/8/8/8/8/8/1R3KR1 w KQ -", "f1b1", ("O-O-O", "..KR..R.", (5, 2))),
                ("4k3/8/8/8/8/8/8/R5KR w KQ -", "g1h1", ("O-O", "R....RK.", (6, 6))),         # king stays put
                ("4k3/8/8/8/8/8/8/RK5R w KQ -", "b1a1", ("O-O-O", "..KR...R", (1, 2))),
                ("4k3/8/8/8/8/8/8/3RK1R1 w KQ -", "e1d1", ("O-O-O", "..KR..R.", (4, 2)))):    # rook stays put
            with self.subTest(fen=fen, move=move):
                self.assertEqual(self.after(fen, move), want)

    def test_black(self):
        b = board("1r3kr1/8/8/8/8/8/8/4K3 b kq -")
        self.assertEqual(castles(b), {"f8g8", "f8b8"})
        b.push("f8g8")
        self.assertEqual(("".join(b.b[56:]), b.castling), (".r...rk.", set()))

    def test_blocked(self):
        for fen, want in (("4k3/8/8/8/8/8/8/RN2K2R w KQ -", {"e1h1"}),       # b1 is in the rook's way
                          ("4k3/8/8/8/8/8/8/1R2K1NR w KQ -", {"e1b1"}),
                          ("4k3/8/8/8/8/8/8/N1R2K1R w KQ -", {"f1h1", "f1c1"}),  # a1 is in nobody's way
                          ("4k3/8/8/8/8/8/8/1RKN3R w KQ -", set())):
            with self.subTest(fen=fen):
                self.assertEqual(castles(board(fen)), want)

    def test_not_out_of_through_or_into_check(self):
        for fen, want in (("4k3/8/8/8/8/8/8/1R3KR1 w KQ -", {"f1g1", "f1b1"}),
                          ("4k3/8/5r2/8/8/8/8/1R3KR1 w KQ -", set()),        # in check
                          ("4k3/8/3r4/8/8/8/8/1R3KR1 w KQ -", {"f1g1"}),     # through d1
                          ("4k3/8/6r1/8/8/8/8/1R3K1R w KQ -", {"f1b1"}),     # into g1
                          ("4k3/8/1r6/8/8/8/8/1R3KR1 w KQ -", {"f1g1", "f1b1"})):     # only the rook is hit
            with self.subTest(fen=fen):
                self.assertEqual(castles(board(fen)), want)

    def test_rook_leaving_uncovers_the_king(self):
        self.assertEqual(castles(board("4k3/8/8/8/8/8/8/qRK5 w Q -")), set())
        self.assertEqual(castles(board("4k3/8/8/8/8/8/8/1RK5 w Q -")), {"c1b1"})

    def test_rights_end_when_king_or_rook_moves(self):
        for moves, left in ((("f1f2", "e8e7"), ""), (("b1b2", "e8e7"), "K"), (("g1g2", "e8e7"), "Q")):
            b = board("4k3/8/8/8/8/8/8/1R3KR1 w KQ -")
            for m in moves:
                b.push(m)
            self.assertEqual(b.castling, set(left))

    def test_a_rook_put_back_by_a_drop_cannot_castle(self):
        b = board("4k3/8/8/8/8/8/8/1R3KR1[R] w KQ -")
        for m in ("g1g4", "e8e7", "R@g1", "e7e8"):
            self.assertIn(m, b.legal_moves())
            b.push(m)
        self.assertEqual(castles(b), {"f1b1"})

    def test_stealing_the_rook_ends_the_right(self):
        g = Game(60, 0, 0, 0, {"fischer": True})
        g.boards = [board("4k3/1P6/8/8/8/8/8/4K3 w - -"), board("4k3/8/8/8/8/8/8/1R3KR1 b KQ -")]
        g.link()
        self.assertTrue(g.move(0, "b7b8rb1", 1))
        self.assertEqual(g.boards[1].castling, {"K"})

    def test_normal_games_still_castle_the_normal_way(self):
        b = Board.from_fen("4k3/8/8/8/8/8/8/R3K2R w KQ -")
        self.assertEqual(castles(b), {"e1g1", "e1c1"})
        self.assertNotIn("e1h1", b.legal_moves())


class Play(unittest.TestCase):
    def test_random_games_keep_every_piece(self):
        rng, castled = random.Random(5), 0
        for n in range(12):
            boards = 2 + n % 2
            g, now = Game(600, 0, 0, 0, {"fischer": True, "steal": n % 3 > 0}, boards=boards), 0.0
            for _ in range(160):
                if g.result:
                    break
                b = rng.randrange(boards)
                bd = g.boards[b]
                moves = bd.legal_moves()
                if not moves:
                    continue
                mv = rng.choice([m for m in moves if bd.castle(m)] or moves)
                castled += bd.castle(mv) is not None
                now += .01
                self.assertTrue(g.move(b * 2 + bd.turn, mv, now))
                self.assertEqual(sum(c != "." for x in g.boards for c in x.b)
                                 + sum(v for x in g.boards for p in x.pockets for v in p.values()), 32 * boards)
                for x in g.boards:
                    self.assertEqual(("".join(x.b).count("K"), "".join(x.b).count("k")), (1, 1))
        self.assertGreater(castled, 5)

    def test_bot_plays_from_a_shuffled_start(self):
        rng = random.Random(3)
        b = Board({**STANDARD, "fischer": True, "steal": False}, shuffled(rng))
        for _ in range(16):
            mv = bot.choose(b, rng)
            self.assertIn(mv, b.legal_moves())
            b.push(mv)

    def test_room_switch_starts_with_the_next_game(self):
        for boards in (2, 3):
            room = Room("ABCD", boards=boards)
            for i in range(boards * 2):
                room.join(f"P{i}", 0)
            room.set_rules({"fischer": True})
            self.assertTrue(room.start(0))
            self.assertTrue(room.tables[0].game.rules["fischer"])
            self.assertTrue(any("Fischer random" in str(m) for m in room.log))
