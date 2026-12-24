import random
import unittest
from bughouse.bot import choose
from bughouse.engine import Board
from bughouse.game import Game, TEAM
from bughouse.room import Room, INTERMISSION
from bughouse.rotation import plan


def live(room):
    return [t for t in room.tables if t.state == "live"]


def simulate(n_people, n_bots=0, games=60, seed=1, fixed_len=None):
    """Run a room to `games` finished games. Returns the longest run of games any
    person sat through between two of their own, and the longest idle time."""
    rng = random.Random(seed)
    random.seed(seed)
    room, now = Room("TEST", tc="10+0"), 0.0  # nobody moves, so keep clocks long
    people = [room.join(f"P{i}", now).id for i in range(n_people)]
    for _ in range(n_bots):
        room.add_bot(now)
    assert room.start(now)
    ends, idle_since = {}, {p: 0.0 for p in people}
    sat, max_sat, max_idle, done = dict.fromkeys(people, 0), 0, 0.0, 0
    prev_live = {}
    while done < games:
        now += 1.0
        room.tick(now)
        for t in live(room):
            if (t.id, t.number) not in ends:
                ends[t.id, t.number] = now + (fixed_len or rng.uniform(60, 300))
                for p in t.seats:
                    if p in idle_since:
                        max_idle = max(max_idle, now - idle_since[p])
                        sat[p] = 0
                # the last winners are always seated
                if t.id in prev_live:
                    winners = prev_live[t.id]
                    assert {p for p in winners if not room.is_bot(p)} <= set(t.seats)
            elif now >= ends[t.id, t.number]:
                seat = rng.randrange(4)
                seats = list(t.seats)
                room.resign(seats[seat], now)
                prev_live[t.id] = [p for i, p in enumerate(seats) if TEAM[i] != TEAM[seat]]
                done += 1
                for p in people:
                    if p in seats:
                        idle_since[p], sat[p] = now, 0
                    elif not any(p in o.seats for o in live(room)):
                        sat[p] += 1
                        max_sat = max(max_sat, sat[p])
    return max_sat, max_idle, room


class Rotation(unittest.TestCase):
    def test_four_players_just_rematch(self):
        self.assertEqual(simulate(4)[0], 0)

    def test_five_and_six_never_wait_twice(self):
        for n in (5, 6):
            for seed in range(20):
                self.assertEqual(simulate(n, seed=seed)[0], 1, (n, seed))

    def test_seven_wait_at_most_two(self):
        for seed in range(20):
            self.assertEqual(simulate(7, seed=seed)[0], 2)

    def test_seven_plus_bot_nobody_waits(self):
        for seed in range(20):
            sat, idle, room = simulate(7, 1, seed=seed)
            self.assertEqual(len(room.tables), 2)
            self.assertLessEqual(idle, 2 * INTERMISSION)   # two breaks can overlap

    def test_big_rooms_wait_under_one_game(self):
        for n in range(8, 21):
            for seed in range(5):
                _, idle, room = simulate(n, games=80, seed=seed, fixed_len=180)
                self.assertEqual(len(room.tables), n // 4)
                self.assertLessEqual(idle, 180 + 2 * INTERMISSION, (n, seed))

    def test_simultaneous_tables_swap_challengers(self):
        got, _ = plan([("A", ["a", "b"], {"c", "d"}), ("B", ["e", "f"], {"g", "h"})],
                      list("cdgh"), lambda p: False)
        self.assertEqual(got, {"A": (["a", "b"], ["g", "h"]), "B": (["e", "f"], ["c", "d"])})

    def test_winning_bot_yields_to_waiting_person(self):
        bots = {"z"}
        got, rest = plan([("A", ["a", "z"], set())], list("bcd"), bots.__contains__)
        self.assertEqual(got["A"], (["a", "d"], ["b", "c"]))
        self.assertEqual(rest, ["z"])

    def test_colours_alternate(self):
        room = Room("T")
        for i in range(4):
            room.join(f"P{i}", 0)
        room.start(0)
        before = {p: i % 2 for i, p in enumerate(room.tables[0].seats)}
        room.resign(room.tables[0].seats[0], 5)
        room.tick(5 + INTERMISSION + 1)
        after = {p: i % 2 for i, p in enumerate(room.tables[0].seats)}
        self.assertTrue(all(before[p] != after[p] for p in before))

    def test_new_table_has_no_champions_until_a_win(self):
        room = Room("T")
        for i in range(8):
            room.join(f"P{i}", 0)
        room.start(0)
        room.tick(10)
        t = room.tables[1]
        self.assertEqual((t.state, t.champs), ("live", []))
        room.resign(t.seats[0], 20)
        self.assertEqual((len(t.champs), t.streak), (2, 1))

    def test_draw_keeps_champions(self):
        room = Room("T")
        for i in range(6):
            room.join(f"P{i}", 0)
        room.start(0)
        t = room.tables[0]
        room.resign(t.seats[0], 5)
        kings = set(t.champs)
        room.tick(20)
        t.game.finish(None, "repetition", 0, 25)
        room.tick(25)
        self.assertEqual(set(t.champs), kings)
        self.assertEqual(t.streak, 1)


class Fuzz(unittest.TestCase):
    def test_chaos_keeps_everyone_accounted_for(self):
        for seed in range(40):
            rng = random.Random(seed)
            random.seed(seed)
            room, now = Room("F"), 0.0
            for step in range(1500):
                now += rng.uniform(0, 4)
                r = rng.random()
                ids = list(room.players)
                pick = rng.choice(ids) if ids else None
                if r < 0.03 and len(ids) < 18:
                    room.join(f"N{step}", now)
                elif r < 0.035:
                    room.add_bot(now)
                elif pick and r < 0.055:
                    room.remove(pick, now)
                elif pick and r < 0.09:
                    room.set_connected(pick, rng.random() < 0.6 or room.is_bot(pick), now)
                elif pick and r < 0.12:
                    room.set_sit_out(pick, rng.random() < 0.3, now)
                elif pick and r < 0.2:
                    room.resign(pick, now)
                elif pick and r < 0.25 and not room.running:
                    room.take_seat(pick, rng.randrange(4), now)
                elif r < 0.3:
                    room.start(now)
                elif r < 0.301:
                    room.to_lobby(now)
                elif pick and r < 0.5:
                    t, s = room.seat_of(pick)
                    if t and t.state == "live":
                        ms = t.game.boards[s // 2].legal_moves()
                        if ms:
                            room.move(pick, rng.choice(ms), now)
                room.tick(now)
                places = list(room.queue)
                for t in room.tables:
                    places += [p for p in (t.seats if t.state in ("lobby", "live") else t.champs) if p]
                self.assertEqual(sorted(places), sorted(room.players), (seed, step))
                room.snapshot(now, pick if pick in room.players else None)


class Bots(unittest.TestCase):
    def test_finds_mate_in_one(self):
        b = Board.from_fen("6k1/5p1p/5P2/8/8/8/8/4K3[QN] w - -")
        self.assertEqual(choose(b), "Q@g7")

    def test_bots_finish_legal_games(self):
        random.seed(3)
        ends = []
        for _ in range(3):
            g, now = Game(180, 0, 0, 0), 0.0
            while not g.result:
                now += 1
                for b in (0, 1):
                    if g.result:
                        break
                    seat = b * 2 + g.boards[b].turn
                    m = choose(g.boards[b])
                    if m:
                        self.assertTrue(g.move(seat, m, now))
                g.check_flags(now)
                pieces = sum(c != "." for b in g.boards for c in b.b)
                held = sum(sum(p.values()) for b in g.boards for p in b.pockets)
                self.assertEqual(pieces + held, 64)     # nothing lost or duplicated
            ends.append((g.result["reason"], len(g.moves[0]), len(g.moves[1])))
        print(ends)


if __name__ == "__main__":
    unittest.main()
