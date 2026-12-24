import random
import unittest
from bughouse.bot import choose
from bughouse.engine import Board, INDEX
from bughouse.game import Game
from bughouse.rules import STANDARD, describe

PROMO = "4k3/1P6/8/8/8/8/8/4K3 w - -"       # White can play b8


def drops(fen, **rules):
    return {m for m in Board.from_fen(fen, **rules).legal_moves() if m[1] == "@"}


def match(first, second, **rules):
    """A running game with the two boards set up from FENs."""
    g = Game(180, 0, 0, 0, rules)
    g.boards = [Board.from_fen(first, **rules), Board.from_fen(second, **rules)]
    g.link()
    return g


class DropRules(unittest.TestCase):
    def test_no_drop_mate(self):
        fen = "6k1/5p1p/5P2/8/8/8/8/4K3[QN] w - -"
        mates = {m for m in drops(fen) if (lambda b: (b.push(m), b.is_checkmate())[1])(Board.from_fen(fen))}
        self.assertIn("Q@g7", mates)
        self.assertEqual(drops(fen) - drops(fen, dropMate=False), mates)
        fen = "6k1/5p1p/5P1Q/8/8/8/8/4K3 w - -"             # mating by moving is always fine
        self.assertIn("h6g7", Board.from_fen(fen, dropMate=False).legal_moves())

    def test_back_rank_switch_keeps_your_own(self):
        for turn, pocket, far in (("w", "N", "8"), ("b", "n", "1")):
            fen = f"7k/7p/8/8/8/8/P7/K7[{pocket}] {turn} - -"
            self.assertEqual({m[3] for m in drops(fen)}, set("12345678"))
            self.assertEqual({m[3] for m in drops(fen, backRank=False)}, set("12345678") - {far})

    def test_pawns_drop_up_to_the_seventh(self):
        self.assertEqual({m[3] for m in drops("7k/8/8/8/8/8/8/K7[P] w - -")}, set("234567"))


class StealPromotion(unittest.TestCase):
    def test_take_a_piece_and_leave_the_pawn(self):
        g = match(PROMO, "4k3/8/8/8/8/2n5/3N4/R2QK3 b Q -")
        self.assertEqual({m for m in g.boards[0].legal_moves() if m.startswith("b7b8")},
                         {"b7b8qd1", "b7b8ra1", "b7b8nd2"})     # White's pieces only, no king
        self.assertFalse(g.move(0, "b7b8q", 1))                  # must name a piece
        self.assertFalse(g.move(0, "b7b8qa1", 1))                # a1 is not a queen
        self.assertTrue(g.move(0, "b7b8ra1", 1))
        self.assertEqual(g.boards[0].b[INDEX["b8"]], "R")
        self.assertEqual(g.boards[1].b[INDEX["a1"]], ".")
        self.assertEqual(g.boards[1].pockets[0], {"P": 1, "N": 0, "B": 0, "R": 0, "Q": 0})
        self.assertNotIn("Q", g.boards[1].castling)
        self.assertEqual(g.boards[1].stolen, INDEX["a1"])
        self.assertEqual(g.moves[0], ["b8=R+"])

    def test_black_promotes_with_black_pieces(self):
        g = match("4k3/8/8/8/8/8/1p6/4K3 b - -", "r3k3/8/8/8/8/8/8/R3K3 w - -")
        self.assertEqual({m for m in g.boards[0].legal_moves() if m.startswith("b2b1")}, {"b2b1ra8"})

    def test_waits_when_there_is_nothing_to_take(self):
        g = match(PROMO, "4k3/8/8/8/8/8/PPP5/4K3 b - -")
        self.assertFalse([m for m in g.boards[0].legal_moves() if m.startswith("b7")])
        g.boards[1].b[INDEX["h1"]] = "N"
        self.assertIn("b7b8nh1", g.boards[0].legal_moves())

    def test_cannot_expose_a_king(self):
        # The knight shields White's king from b4; the rook on e4 shields Black's king from e2's queen.
        g = match(PROMO, "4k3/8/8/8/1b2R3/8/3NQ3/4K3 b - -")
        self.assertEqual({m[4:] for m in g.boards[0].legal_moves() if m.startswith("b7b8")}, {"qe2"})
        g = match(PROMO, "4k3/8/8/8/4N3/8/4Q3/K7 w - -")
        self.assertEqual({m[4:] for m in g.boards[0].legal_moves() if m.startswith("b7b8")}, {"qe2"})

    def test_captured_promotion_keeps_its_type(self):
        g = match("1r2k3/P7/8/8/8/8/8/4K3 w - -", "4k3/8/8/8/8/8/8/3QK3 b - -")
        self.assertTrue(g.move(0, "a7a8qd1", 1))
        self.assertTrue(g.move(1, "b8a8", 1))
        self.assertEqual((g.boards[1].pockets[0]["Q"], g.boards[1].pockets[0]["P"]), (1, 1))

    def test_taking_the_only_defender_can_mate_next_door(self):
        # On board 1 White is in check from h1 and only the knight can take the rook.
        second = "4k3/8/8/8/8/6N1/PPP5/1K5r w - -"
        self.assertFalse(Board.from_fen(second).is_checkmate())
        g = match(PROMO, second)
        self.assertTrue(g.move(0, "b7b8ng3", 1))
        self.assertEqual(g.result, {"winner": 0, "reason": "checkmate", "board": 1})


class NormalPromotion(unittest.TestCase):
    def test_pick_any_piece_and_leave_the_other_board_alone(self):
        g = match(PROMO, "4k3/8/8/8/8/8/8/3QK3 b - -", steal=False)
        self.assertEqual({m for m in g.boards[0].legal_moves() if m.startswith("b7b8")},
                         {"b7b8q", "b7b8r", "b7b8b", "b7b8n"})
        self.assertTrue(g.move(0, "b7b8q", 1))
        self.assertEqual(g.boards[1].b[INDEX["d1"]], "Q")
        self.assertEqual(sum(g.boards[1].pockets[0].values()), 0)
        self.assertEqual(g.snapshot(1)["boards"][0]["promoted"], [INDEX["b8"]])

    def test_turns_back_into_a_pawn_even_after_moving(self):
        g = match("1r2k3/P7/8/8/8/8/8/4K3 w - -", "4k3/8/8/8/8/8/8/3QK3 b - -", steal=False)
        for seat, m in ((0, "a7a8q"), (1, "e8e7"), (0, "a8b8"), (1, "e7e6"), (0, "b8b6"), (1, "e6e5"), (0, "b6e6"), (1, "e5e6")):
            self.assertTrue(g.move(seat, m, 1), m)
        self.assertEqual(g.boards[1].pockets, [{"P": 1, "N": 0, "B": 0, "R": 0, "Q": 0}, {"P": 0, "N": 0, "B": 0, "R": 1, "Q": 0}])
        self.assertEqual(g.boards[0].promoted, set())

    def test_capturing_a_promoted_piece_with_a_promotion(self):
        # Black takes a promoted queen while promoting; the new piece is marked, the old one is a pawn.
        g = match("4k3/8/8/8/8/8/1p6/Q3K3 b - -", "4k3/8/8/8/8/8/8/4K3 b - -", steal=False)
        g.boards[0].promoted.add(INDEX["a1"])
        self.assertTrue(g.move(1, "b2a1n", 1))
        self.assertEqual((g.boards[1].pockets[0]["P"], g.boards[1].pockets[0]["Q"]), (1, 0))
        self.assertEqual(g.boards[0].promoted, {INDEX["a1"]})


class Fixed(unittest.TestCase):
    def test_repetition_counts_reserves(self):
        shuffle = [(0, "g1f3"), (1, "g8f6"), (0, "f3g1"), (1, "f6g8")]
        for gain, want in ((False, "repetition"), (True, None)):
            g = Game(180, 0, 0, 0)
            for i in range(2):
                for seat, m in shuffle:
                    g.move(seat, m, 1)
                g.boards[0].pockets[0]["N"] += gain
            self.assertEqual(g.result and g.result["reason"], want)

    def test_describe(self):
        self.assertEqual(describe(STANDARD), [])
        self.assertEqual(len(describe(dict.fromkeys(STANDARD, False))), 3)


class BotGames(unittest.TestCase):
    # Every combination of settings, in four parts that can run side by side.
    def play(self, mate, steal):
        promotions = 0
        for n, back in enumerate((True, False)):
            for seed in range(2):
                random.seed(n * 10 + seed)
                g, now = Game(90, 0, 0, 0, {"dropMate": mate, "backRank": back, "steal": steal}), 0.0
                while not g.result:
                    now += 1
                    g.check_flags(now)
                    for b in (0, 1):
                        board = g.boards[b]
                        m = None if g.result else choose(board)
                        if not m:
                            continue
                        if m[1] == "@":
                            after = board.copy(); after.push(m)
                            self.assertFalse(not mate and after.is_checkmate(), m)
                            self.assertFalse(not back and m[0] != "P" and m[3] == "81"[board.turn], m)
                        if m[1] != "@" and len(m) > 4:
                            promotions += 1
                            self.assertEqual(len(m), 7 if steal else 5)
                        self.assertTrue(g.move(b * 2 + board.turn, m, now), m)
                        pieces = sum(c != "." for x in g.boards for c in x.b)
                        self.assertEqual(pieces + sum(sum(p.values()) for x in g.boards for p in x.pockets), 64)
        self.assertGreater(promotions, 0)

    def test_all_on(self):
        self.play(mate=True, steal=True)

    def test_no_drop_mate(self):
        self.play(mate=False, steal=True)

    def test_normal_promotion(self):
        self.play(mate=True, steal=False)

    def test_no_drop_mate_and_normal_promotion(self):
        self.play(mate=False, steal=False)


if __name__ == "__main__":
    unittest.main()
