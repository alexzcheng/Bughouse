"""Six players on three boards: where captures go, promotion, seating, rotation."""
import random
import unittest
from bughouse.bot import choose, give_all
from bughouse.engine import Board, INDEX
from bughouse.game import Game, TEAM, color_on, seats_of
from bughouse.room import Room, INTERMISSION
from bughouse.rules import STANDARD, THREE_BOARDS, describe

BARE = "4k3/8/8/8/8/8/8/4K3 w - -"
TAKE = "4k3/8/8/3p4/4P3/8/8/4K3 w - -"      # White can play e4d5, Black d5e4


def game(*fens, **rules):
    g = Game(600, 0, 0, 0, rules, boards=3)
    if fens:
        g.boards = [Board.from_fen(f, **g.rules) for f in fens]
        g.link()
    return g


def held(g):
    """{(board, colour): pieces in hand} for everyone holding something."""
    return {(b, c): {t: n for t, n in p.items() if n} for b, board in enumerate(g.boards)
            for c, p in enumerate(board.pockets) if any(p.values())}


class Teams(unittest.TestCase):
    def test_teams_alternate_colours_across_the_boards(self):
        self.assertEqual((seats_of(0, 3), seats_of(1, 3)), ([0, 3, 4], [1, 2, 5]))
        self.assertEqual((seats_of(0, 2), seats_of(1, 2)), ([0, 3], [1, 2]))
        self.assertTrue(all(TEAM[s] == team for team in (0, 1) for s in seats_of(team, 3)))


class Captures(unittest.TestCase):
    def take(self, seat, **rules):
        """The game after `seat` captures a pawn."""
        g = game(*(TAKE.replace(" w ", " b ") if seat % 2 else TAKE for _ in range(3)), **rules)
        self.assertTrue(g.move(seat, "d5e4" if seat % 2 else "e4d5", 1))
        return g

    def receiver(self, g, seat):
        """The board whose player holds the one captured pawn, checked to be a teammate."""
        (where, pieces), = held(g).items()
        self.assertEqual((pieces, where[1]), ({"P": 1}, color_on(TEAM[seat], where[0])))
        return where[0]

    def test_loop_goes_one_two_three_one_for_both_teams(self):
        self.assertEqual([self.receiver(self.take(s), s) for s in range(6)], [1, 1, 2, 2, 0, 0])

    def test_sides_feed_the_middle(self):
        self.assertEqual([self.receiver(self.take(s, loop=False), s) for s in (0, 1, 4, 5)], [1] * 4)

    def test_each_middle_player_hands_captures_over(self):
        for seat in (2, 3):
            for b in (0, 2):
                g = self.take(seat, loop=False)
                self.assertEqual(held(g), {})                       # nobody has it yet
                self.assertEqual(g.snapshot(1)["held"][TEAM[seat]], ["P"])
                self.assertFalse(g.give(5 - seat, "P", b))          # the other middle player
                self.assertTrue(g.give(seat, "P", b))
                self.assertEqual(self.receiver(g, seat), b)
                self.assertFalse(g.give(seat, "P", b))              # only once

    def test_play_goes_on_while_pieces_are_held(self):
        g = game(BARE, "4k3/8/8/2np4/4P3/8/8/4K3 w - -", BARE, loop=False)
        for seat, m in ((2, "e4d5"), (3, "e8e7"), (2, "d5d6"), (3, "e7e8")):
            self.assertTrue(g.move(seat, m, 1), m)
        g.boards[1].b[INDEX["c7"]] = "n"
        self.assertTrue(g.move(2, "d6c7", 1))
        self.assertEqual(g.held, [[], ["P", "N"]])
        self.assertTrue(g.give(2, "N", 2))                          # in any order
        self.assertTrue(g.give(2, "P", 0))
        self.assertEqual(held(g), {(0, 1): {"P": 1}, (2, 1): {"N": 1}})

    def test_bad_gives_are_refused(self):
        g = self.take(2, loop=False)
        for seat, piece, b in ((0, "P", 2), (4, "P", 0), (2, "P", 1), (2, "P", 3), (2, "N", 0), (2, None, 0),
                               (2, ["P"], 0), (2, "P", "2"), (2, "P", None), (2, "P", [2]), (2, "P", 2.0), (2, "P", False)):
            self.assertFalse(g.give(seat, piece, b), (seat, piece, b))
        g.resign(0, 2)
        self.assertFalse(g.give(2, "P", 0))
        self.assertFalse(self.take(2).give(2, "P", 0))              # nothing to hand over in a loop

    def test_bot_shares_out_what_it_takes(self):
        g = game(loop=False)
        g.boards[0].pockets[color_on(1, 0)]["N"] = 1
        g.held[1] += ["Q", "P"]
        give_all(g, 2)
        self.assertEqual((g.held, held(g)), ([[], []], {(2, 1): {"Q": 1}, (0, 1): {"N": 1, "P": 1}}))


class Promotion(unittest.TestCase):
    PAWN = "4k3/1P6/8/8/8/8/8/4K3 w - -"
    ROOK = "4k3/8/8/8/8/8/8/R3K3 b - -"
    KNIGHT = "4k3/8/8/8/8/8/3N4/4K3 b - -"

    def promotions(self, g, b):
        return {m for m in g.boards[b].legal_moves() if m.startswith("b7b8")}

    def test_middle_takes_from_either_side(self):
        g = game(self.ROOK, self.PAWN, self.KNIGHT)
        self.assertEqual(self.promotions(g, 1), {"b7b8ra10", "b7b8nd22"})
        self.assertFalse(g.move(2, "b7b8ra12", 1))
        self.assertTrue(g.move(2, "b7b8nd22", 1))
        self.assertEqual(g.boards[2].b[INDEX["d2"]], ".")
        self.assertEqual(g.boards[0].b[INDEX["a1"]], "R")
        self.assertEqual(held(g), {(2, 0): {"P": 1}})       # the robbed opponent gets the pawn

    def test_sides_take_from_the_middle_never_from_a_teammate(self):
        for b in (0, 2):
            fens = [self.ROOK, self.KNIGHT, self.ROOK]
            fens[b] = self.PAWN
            self.assertEqual(self.promotions(game(*fens), b), {"b7b8nd21"})

    def test_mate_on_the_robbed_board_wins(self):
        g = game(self.ROOK, self.PAWN, "4k3/8/8/8/8/6N1/PPP5/1K5r w - -")
        self.assertTrue(g.move(2, "b7b8ng32", 1))
        self.assertEqual(g.result, {"winner": 1, "reason": "checkmate", "board": 2})

    def test_normal_promotion(self):
        self.assertEqual(self.promotions(game(self.ROOK, self.PAWN, self.KNIGHT, steal=False), 1),
                         {"b7b8q", "b7b8r", "b7b8b", "b7b8n"})


class Ending(unittest.TestCase):
    def test_time_on_any_board_and_draw_by_six(self):
        g = game()
        g.move(0, "e2e4", 1); g.move(2, "e2e4", 1)
        g.check_flags(601)
        self.assertEqual(g.result, {"winner": 1, "reason": "timeout", "board": 2})
        g = game()
        for s in range(5):
            g.vote_draw(s, True, 1)
        self.assertIsNone(g.result)
        g.vote_draw(5, True, 1)
        self.assertEqual(g.result["reason"], "agreement")

    def test_rules(self):
        self.assertEqual((describe(THREE_BOARDS), describe(STANDARD)), ([], []))
        self.assertEqual(len(describe({**THREE_BOARDS, "loop": False})), 1)
        self.assertNotIn("loop", Room("A").rules)
        self.assertTrue(Room("A", boards=3).rules["loop"])


class BotGames(unittest.TestCase):
    def play(self, **rules):
        for seed in range(2):
            random.seed(seed)
            g, now = Game(60, 0, 0, 0, rules, boards=3), 0.0
            while not g.result:
                now += 1
                g.check_flags(now)
                for b, board in enumerate(g.boards):
                    m = None if g.result else choose(board)
                    if m:
                        seat = b * 2 + board.turn
                        self.assertTrue(g.move(seat, m, now), m)
                        if g.chooses(seat) and now % 3 == 0:        # not always straight away
                            give_all(g, seat)
                        self.assertEqual(sum(c != "." for x in g.boards for c in x.b)
                                         + sum(sum(p.values()) for x in g.boards for p in x.pockets)
                                         + sum(map(len, g.held)), 96)
                g.snapshot(now, 2)

    def test_loop(self):
        self.play()

    def test_middle_decides(self):
        self.play(loop=False)

    def test_middle_decides_normal_promotion(self):
        self.play(loop=False, steal=False)


def simulate(n, bots=0, games=50, seed=1, length=None):
    """(most games in a row anyone sat out, longest idle time, room)"""
    rng = random.Random(seed)
    random.seed(seed)
    room, now = Room("T", tc="10+0", boards=3), 0.0
    people = [room.join(f"P{i}", now).id for i in range(n)]
    for _ in range(bots):
        room.add_bot(now)
    assert room.start(now)
    ends, idle, sat, worst, longest, done, kings = {}, dict.fromkeys(people, 0.0), dict.fromkeys(people, 0), 0, 0.0, 0, {}
    while done < games:
        now += 1.0
        room.tick(now)
        for t in [t for t in room.tables if t.state == "live"]:
            if (t.id, t.number) not in ends:
                ends[t.id, t.number] = now + (length or rng.uniform(60, 300))
                assert len(set(t.seats)) == 6
                assert {p for p in kings.get(t.id, []) if not room.is_bot(p)} <= set(t.seats)
                for p in set(t.seats) & set(people):
                    longest, sat[p] = max(longest, now - idle[p]), 0
            elif now >= ends[t.id, t.number]:
                seats, s = list(t.seats), rng.randrange(6)
                room.resign(seats[s], now)
                kings[t.id] = [p for i, p in enumerate(seats) if TEAM[i] != TEAM[s]]
                assert set(t.champs) == set(kings[t.id])
                done += 1
                for p in people:
                    if p in seats:
                        idle[p], sat[p] = now, 0
                    elif not any(p in o.seats for o in room.tables if o.state == "live"):
                        sat[p] += 1
                        worst = max(worst, sat[p])
    return worst, longest, room


class Rotation(unittest.TestCase):
    def test_up_to_nine_never_wait_twice(self):
        for n, want in ((6, 0), (7, 1), (8, 1), (9, 1)):
            for seed in range(8):
                self.assertEqual(simulate(n, seed=seed)[0], want, (n, seed))

    def test_ten_and_eleven_wait_at_most_two(self):
        for n in (10, 11):
            for seed in range(8):
                self.assertLessEqual(simulate(n, seed=seed)[0], 2, (n, seed))

    def test_twelve_fill_two_tables(self):
        for n, bots in ((12, 0), (11, 1), (10, 2), (15, 0)):
            _, idle, room = simulate(n, bots, seed=n, length=180)
            self.assertEqual(len(room.tables), 2)
            self.assertLessEqual(idle, 180 + 2 * INTERMISSION, n)

    def test_rematch_swaps_every_colour(self):
        room = Room("T", boards=3)
        for i in range(6):
            room.join(f"P{i}", 0)
        room.start(0)
        t = room.tables[0]
        for game_no in range(4):
            before = {p: i % 2 for i, p in enumerate(t.seats)}
            room.resign(t.seats[game_no], 5 + game_no * 20)
            room.tick(5 + game_no * 20 + INTERMISSION + 1)
            self.assertEqual(t.state, "live")
            self.assertTrue(all(before[p] != i % 2 for i, p in enumerate(t.seats)))

    def test_back_to_lobby_keeps_the_winning_team_together(self):
        room = Room("T", boards=3)
        for i in range(8):
            room.join(f"P{i}", 0)
        room.start(0)
        room.resign(room.tables[0].seats[0], 5)
        kings = set(room.tables[0].champs)
        room.to_lobby(6)
        t = room.tables[0]
        self.assertEqual({t.seats[s] for s in seats_of(0, 3)}, kings)
        self.assertEqual((None in t.seats, len(room.queue)), (False, 2))


class Fuzz(unittest.TestCase):
    def chaos(self, seeds):
        for seed in seeds:
            rng = random.Random(seed)
            random.seed(seed)
            room, now = Room("F", boards=3), 0.0
            for step in range(1000):
                now += rng.uniform(0, 4)
                r, ids = rng.random(), list(room.players)
                pick = rng.choice(ids) if ids else None
                if r < .04 and len(ids) < 20:
                    room.join(f"N{step}", now)
                elif r < .05:
                    room.add_bot(now)
                elif pick and r < .065:
                    room.remove(pick, now)
                elif pick and r < .09:
                    room.set_connected(pick, rng.random() < .7 or room.is_bot(pick), now)
                elif pick and r < .11:
                    room.set_sit_out(pick, rng.random() < .3, now)
                elif pick and r < .15:
                    room.resign(pick, now)
                elif pick and r < .2:
                    room.take_seat(pick, rng.randrange(7), now)
                elif r < .25:
                    room.start(now)
                elif r < .252:
                    room.to_lobby(now)
                elif r < .27:
                    room.set_rules({"loop": rng.random() < .5})
                elif pick and r < .32:
                    room.give(pick, rng.choice("PNBRQ"), rng.choice((0, 1, 2)), now)
                elif pick and r < .55:
                    t, s = room.seat_of(pick)
                    ms = t.game.boards[s // 2].legal_moves() if t and t.state == "live" else []
                    if ms:
                        room.move(pick, rng.choice(ms), now)
                room.tick(now)
                places = list(room.queue)
                for t in room.tables:
                    places += [p for p in (t.seats if t.state in ("lobby", "live") else t.champs) if p]
                self.assertEqual(sorted(places), sorted(room.players), (seed, step))
                room.snapshot(now, pick if pick in room.players else None)

    def test_chaos_a(self):
        self.chaos(range(12))

    def test_chaos_b(self):
        self.chaos(range(12, 24))


if __name__ == "__main__":
    unittest.main()
