import unittest
from bughouse.engine import Board, INDEX
from bughouse.game import Game


def perft(board, depth):
    moves = board.legal_moves()
    if depth == 1:
        return len(moves)
    total = 0
    for m in moves:
        c = board.copy()
        c.push(m)
        total += perft(c, depth - 1)
    return total


class Perft(unittest.TestCase):
    """Move counts against published reference values."""
    def check(self, fen, counts):
        for d, n in enumerate(counts, 1):
            self.assertEqual(perft(Board.from_fen(fen), d), n, (fen, d))

    def test_start(self):
        self.check("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -", [20, 400, 8902])

    def test_kiwipete(self):
        self.check("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -", [48, 2039, 97862])

    def test_en_passant_pins(self):
        self.check("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -", [14, 191, 2812, 43238])

    def test_promotions(self):
        self.check("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -", [6, 264, 9467])

    def test_drops(self):
        self.check("2k5/8/8/8/8/8/8/4K3[QRBNPqrbnp] w - -", [301, 75353])


class Rules(unittest.TestCase):
    def test_pawns_not_on_back_ranks(self):
        b = Board.from_fen("4k3/8/8/8/8/8/8/4K3[PN] w - -")
        ranks = {m[3] for m in b.legal_moves() if m[:2] == "P@"}
        self.assertEqual(ranks, set("234567"))
        self.assertIn("N@a8", b.legal_moves())

    def test_mate_depends_on_what_is_in_hand(self):
        # A drop on e8 or f8 would block, so it is mate only without a piece to drop.
        fen = "3R2k1/5ppp/8/8/8/8/8/4K3{} b - -"
        self.assertTrue(Board.from_fen(fen.format("")).is_checkmate())
        self.assertTrue(Board.from_fen(fen.format("[p]")).is_checkmate())   # pawns can't go there
        self.assertTrue(Board.from_fen(fen.format("[N]")).is_checkmate())   # that one is White's
        held = Board.from_fen(fen.format("[n]"))
        self.assertFalse(held.is_checkmate())
        self.assertEqual(sorted(held.legal_moves()), ["N@e8", "N@f8"])

    def test_contact_and_smothered_mate(self):
        self.assertTrue(Board.from_fen("6k1/5pQp/5P2/8/8/8/8/4K3 b - -").is_checkmate())
        self.assertTrue(Board.from_fen("6rk/5Npp/8/8/8/8/8/4K3 b - -").is_checkmate())

    def test_drop_can_mate(self):
        g = Game(180, 0, 0, 0)
        g.boards[0] = Board.from_fen("6k1/5p1p/5P2/8/8/8/8/4K3[Q] w - -")
        self.assertTrue(g.move(0, "Q@g7", 1))
        self.assertEqual(g.result["winner"], 0)
        self.assertEqual(g.moves[0], ["Q@g7#"])

    def test_dropped_rook_gives_no_castling(self):
        b = Board.from_fen("4k3/8/8/8/8/8/8/4K2R[R] w K -")
        for m in ("h1h2", "e8e7", "R@h1", "e7e8"):
            b.push(m)
        self.assertNotIn("e1g1", b.legal_moves())

    def test_dropped_pawn_on_second_rank_double_steps(self):
        b = Board.from_fen("4k3/8/8/8/8/8/8/4K3[P] w - -")
        b.push("P@a2"); b.push("e8e7")
        self.assertIn("a2a4", b.legal_moves())


class GameTest(unittest.TestCase):
    def play(self, g, moves, t=1.0):
        for seat, m in moves:
            self.assertTrue(g.move(seat, m, t), m)

    def test_capture_goes_to_partner(self):
        g = Game(180, 0, 0, 0)
        self.play(g, [(0, "e2e4"), (1, "d7d5"), (0, "e4d5"), (1, "d8d5")])
        # Seat 0 took a black pawn: partner (seat 3) is Black on board 1.
        self.assertEqual(g.boards[1].pockets[1]["P"], 1)
        self.assertEqual(g.boards[1].pockets[0]["P"], 1)
        self.assertEqual(sum(g.boards[0].pockets[0].values()), 0)
        self.play(g, [(2, "P@e5"), (3, "P@e6")])
        self.assertEqual(g.boards[1].pockets[1]["P"], 0)

    def test_boards_are_independent_and_turns_enforced(self):
        g = Game(180, 0, 0, 0)
        self.play(g, [(0, "e2e4")])
        self.assertFalse(g.move(0, "d2d4", 1))
        self.play(g, [(2, "d2d4"), (3, "d7d5"), (2, "c2c4")])

    def test_flag(self):
        g = Game(60, 0, 0, 0)
        g.move(0, "e2e4", 10)
        g.check_flags(61)     # board 1 White (team 1) ran out at t=60
        self.assertEqual(g.result, {"winner": 0, "reason": "timeout", "board": 1})
        self.assertAlmostEqual(g.remaining(0, 1, 99), 9)

    def test_clock_increment(self):
        g = Game(60, 2, 0, 0)
        g.move(0, "e2e4", 10)
        self.assertAlmostEqual(g.clocks[0][0], 52)

    def test_repetition_needs_same_reserves(self):
        shuffle = [(0, "g1f3"), (1, "g8f6"), (0, "f3g1"), (1, "f6g8")]
        g = Game(180, 0, 0, 0)
        self.play(g, shuffle)
        g.boards[0].pockets[0]["N"] += 1      # partner sends a knight
        self.play(g, shuffle)
        self.assertIsNone(g.result)
        self.play(g, shuffle[:3])
        self.assertIsNone(g.result)
        g2 = Game(180, 0, 0, 0)
        self.play(g2, shuffle * 2)
        self.assertEqual(g2.result["reason"], "repetition")

    def test_no_moves_before_countdown(self):
        g = Game(60, 0, 0, 3)
        self.assertFalse(g.move(0, "e2e4", 1))
        self.assertTrue(g.move(0, "e2e4", 3.5))
        self.assertAlmostEqual(g.clocks[0][0], 59.5)

    def test_san(self):
        b = Board.from_fen("4k3/8/8/8/8/8/4K3/R6R w - -")
        self.assertEqual(b.san("a1d1"), "Rad1")
        b = Board.from_fen("3rk3/4P3/8/8/8/8/4K3/8 w - -")
        self.assertEqual(b.san("e7d8q"), "exd8=Q")


if __name__ == "__main__":
    unittest.main()
