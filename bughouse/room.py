"""A room: its people, its tables, and the king-of-the-hill loop.

Nothing here touches the network or reads the clock; callers pass `now`.
"""
import random
import secrets
from itertools import permutations

from .game import Game, seats_of
from .rotation import order_losers, plan
from .rules import STANDARD, THREE_BOARDS, describe

INTERMISSION = 10.0     # seconds between games
READING = 180.0         # how much longer a game waits for someone reading a review
KEPT_GAMES = 10         # finished games a room keeps for review
REFILL = 5.0            # countdown once a short-handed table fills up
AWAY_GRACE = 30.0       # a dropped connection keeps its place this long
MAX_PEOPLE = 40
TIME_CONTROLS = {"1+0": (60, 0), "2+0": (120, 0), "3+0": (180, 0), "3+2": (180, 2),
                 "5+0": (300, 0), "5+3": (300, 3), "10+0": (600, 0)}
BOT_NAMES = ["Rookie", "Biscuit", "Pawnee", "Gambit", "Zugzwang", "Fianchetto", "Skewer", "Tempo"]


class Player:
    def __init__(self, name, bot=False):
        self.id = secrets.token_hex(4)
        self.token = secrets.token_urlsafe(16)
        self.name = name
        self.bot = bot
        self.connected = True
        self.away_since = None
        self.sit_out = False
        self.reading = False        # has a game review open
        self.ready = False          # wants the next game now
        self.wins = self.losses = self.streak = 0
        self.sits = 0               # games spent waiting, ever
        self.last_color = None
        self.queued_at = 0.0


class Table:
    def __init__(self, tid, size=4):
        self.id = tid
        self.seats = [None] * size
        self.state = "lobby"        # lobby | live | break | short
        self.game = None
        self.champs = []            # ids of the team that holds this table
        self.losers = set()
        self.streak = 0
        self.next_at = 0.0
        self.latest = 0.0           # nobody reading a review can hold the next game beyond this
        self.number = 0


class Room:
    def __init__(self, code, public=True, tc="3+0", boards=2):
        self.code = code
        self.public = public
        self.tc = tc
        self.boards = boards            # 2 or 3; also the number of players per team
        self.size = boards * 2          # players per table
        self.rules = dict(THREE_BOARDS if boards == 3 else STANDARD)    # for the next game to start
        self.announced = []             # house rules the chat last mentioned
        self.players = {}
        self.queue = []             # everyone without a seat, longest wait first
        self.tables = [Table(1, self.size)]
        self.next_tid = 2
        self.running = False
        self.host = None
        self.dirty = True
        self.log = []               # system lines for the chat; server drains it
        self.empty_since = None
        self.games = []             # finished games, newest last

    # -- helpers -----------------------------------------------------------
    def can_play(self, pid):
        p = self.players.get(pid)
        return bool(p and p.connected and not p.sit_out)

    def is_bot(self, pid):
        return pid in self.players and self.players[pid].bot

    def seat_of(self, pid):
        """(table, seat) if this player is seated in a lobby or live game."""
        for t in self.tables:
            if t.state in ("lobby", "live") and pid in t.seats:
                return t, t.seats.index(pid)
        return None, None

    def names(self, ids):
        found = [self.players[p].name for p in ids if p in self.players]
        return " & ".join([", ".join(found[:-1])] * (len(found) > 1) + found[-1:])

    def _enqueue(self, pid, now, front=False):
        if pid not in self.queue:
            self.queue.insert(0, pid) if front else self.queue.append(pid)
            self.players[pid].queued_at = now

    # -- people ------------------------------------------------------------
    def join(self, name, now, bot=False):
        taken = {p.name.lower() for p in self.players.values()}
        base, n = name, 2
        while name.lower() in taken:
            name, n = f"{base[:13]} {n}", n + 1
        p = Player(name, bot)
        self.players[p.id] = p
        if self.host is None and not bot:
            self.host = p.id
        self.dirty = True
        lobby = self.tables[0] if not self.running else None
        if lobby:
            if None in lobby.seats:
                lobby.seats[self._best_seat(lobby)] = p.id
                return p
            bots = [i for i, s in enumerate(lobby.seats) if self.is_bot(s)]
            if bots and not bot:    # people take priority over bots
                self._enqueue(lobby.seats[bots[0]], now)
                lobby.seats[bots[0]] = p.id
                return p
        self._enqueue(p.id, now)
        return p

    @staticmethod
    def _best_seat(table):
        """Fill board 1 first, then board 2."""
        return table.seats.index(None)

    def add_bot(self, now):
        if len(self.players) >= MAX_PEOPLE:
            return
        used = {p.name for p in self.players.values()}
        names = [n for n in BOT_NAMES if n not in used] or [f"Bot {len(used)}"]
        self.join(random.choice(names), now, bot=True)

    def set_connected(self, pid, on, now):
        p = self.players[pid]
        p.connected = on
        p.reading = p.ready = False
        p.away_since = None if on else now
        self.dirty = True

    def remove(self, pid, now, why="left"):
        p = self.players.get(pid)
        if not p:
            return
        t, seat = self.seat_of(pid)
        if t and t.state == "live":
            t.game.resign(seat, now, "abandonment")
            self._game_over(t, now)
        del self.players[pid]
        if pid in self.queue:
            self.queue.remove(pid)
        for t in self.tables:
            if t.state == "lobby" and pid in t.seats:
                t.seats[t.seats.index(pid)] = None
                if self.queue:
                    t.seats[t.seats.index(None)] = self.queue.pop(0)
            if pid in t.champs:
                t.champs.remove(pid)
        if not p.bot:
            self.log.append(f"{p.name} {why}")
        if self.host == pid:
            self.host = next((q.id for q in self.players.values() if not q.bot), None)
            if self.host:
                self.log.append(f"{self.players[self.host].name} is now the host")
        self.dirty = True

    def set_sit_out(self, pid, on, now):
        p = self.players[pid]
        if p.sit_out == on:
            return
        p.sit_out = on
        if pid in self.queue and not on:        # rejoining goes to the back
            self.queue.remove(pid)
            self._enqueue(pid, now)
        self.dirty = True

    def set_reading(self, pid, on, now):
        """A game waits a while for its players to finish reading a review."""
        p = self.players[pid]
        if p.reading == on:
            return
        p.reading = on
        p.ready = p.ready and not on
        for t in self.tables:
            if not on and t.state == "break" and now >= t.next_at:
                t.next_at = now + REFILL
        self.dirty = True

    def set_ready(self, pid, on, now):
        """Skip the break: the next game starts once everyone in it has asked to."""
        p = self.players[pid]
        p.ready = on
        if on:
            self.set_reading(pid, False, now)
        self.dirty = True
        self.manage(now)

    def all_ready(self, line):
        people = [p for p in sum(line, []) if not self.is_bot(p)]
        return bool(people) and all(self.players[p].ready for p in people)

    def start_now(self, now):
        """Host option: stop waiting for whoever is reading."""
        for p in self.players.values():
            p.reading = False
        for t in self.tables:
            if t.state == "break":
                t.next_at = now + 3
        self.dirty = True

    def readers(self, line):
        """Who among the next players has a review open."""
        return [p for p in sum(line, []) if self.players[p].reading] if line else []

    # -- lobby -------------------------------------------------------------
    def take_seat(self, pid, seat, now):
        """Before the first game anyone can pick a seat; a taken one swaps."""
        if self.running or seat not in range(self.size):
            return
        t = self.tables[0]
        other = t.seats[seat]
        if other == pid:
            return
        if pid in t.seats:
            t.seats[t.seats.index(pid)] = other
        else:
            self.queue.remove(pid)
            if other:
                self._enqueue(other, now, front=True)
        t.seats[seat] = pid
        self.dirty = True

    def set_rules(self, changes):
        """Takes effect from the next game; games in progress keep their rules."""
        for k, v in changes.items():
            if k in self.rules and isinstance(v, bool):
                self.rules[k] = v
        self.dirty = True

    def shuffle(self, rng=random):
        if not self.running:
            rng.shuffle(self.tables[0].seats)
            self.dirty = True

    def start(self, now):
        t = self.tables[0]
        if self.running or not all(self.can_play(p) for p in t.seats):
            return False
        self.running = True
        self._start_game(t, list(t.seats), now)
        self.manage(now)
        return True

    def to_lobby(self, now):
        """Host option between games: rearrange teams from scratch."""
        if not self.running or any(t.state == "live" for t in self.tables):
            return
        order = [p for t in self.tables for p in t.champs] + self.queue
        t = Table(self.next_tid, self.size)
        self.next_tid += 1
        for seat, pid in zip(seats_of(0, self.boards) + seats_of(1, self.boards), order):
            t.seats[seat] = pid
        self.queue = order[self.size:]
        self.tables = [t]
        self.running = False
        for p in self.players.values():
            p.streak = 0
        self.dirty = True

    # -- game flow ---------------------------------------------------------
    def _start_game(self, t, seats, now):
        t.seats = seats
        t.state = "live"
        t.number += 1
        t.losers = set()
        base, inc = TIME_CONTROLS[self.tc]
        t.game = Game(base, inc, now, rules=self.rules, boards=self.boards)
        house = describe(self.rules)
        if house != self.announced:
            self.log.append("House rules from this game: " + ", ".join(house) if house else "Back to standard rules")
            self.announced = house
        for i, pid in enumerate(seats):
            self.players[pid].last_color = i % 2
            self.players[pid].reading = self.players[pid].ready = False
            if pid in self.queue:
                self.queue.remove(pid)
        self.dirty = True

    def _arrange(self, team, challengers):
        """Seat both teams so that as few people as possible keep the colour they
        had last time. With three boards one team has two Whites, so the teams
        may also trade sides."""
        def fit(ids, side):
            """(people keeping their colour, their order over the boards)"""
            seats = seats_of(side, self.boards)
            return min(((sum(self.players[p].last_color == s % 2 for p, s in zip(order, seats)), order)
                        for order in permutations(ids)), key=lambda f: f[0])
        options = [(fit(team, side), fit(challengers, 1 - side), side) for side in (0, 1)]
        (_, first), (_, second), side = min(options, key=lambda o: o[0][0] + o[1][0])
        seats = [None] * self.size
        for ids, s in ((first, side), (second, 1 - side)):
            for seat, pid in zip(seats_of(s, self.boards), ids):
                seats[seat] = pid
        return seats

    def _game_over(self, t, now):
        res = t.game.result
        teams = [[t.seats[s] for s in seats_of(side, self.boards)] for side in (0, 1)]
        w = res["winner"]
        if w is None:
            # A draw dethrones nobody. With no champions yet, toss a coin.
            held = [i for i in (0, 1) if t.champs and set(t.champs) & set(teams[i])]
            stay = held[0] if held else random.randint(0, 1)
            self.log.append(f"Draw by {res['reason']}. {self.names(teams[stay])} "
                            + ("keep the hill" if held else "stay on by coin toss"))
        else:
            stay = w
            same = set(t.champs) == set(teams[w])
            t.streak = t.streak + 1 if same else 1
            for p in teams[w]:
                self.players[p].wins += 1
                self.players[p].streak += 1
            for p in teams[1 - w]:
                self.players[p].losses += 1
                self.players[p].streak = 0
            self.log.append(f"{self.names(teams[w])} beat {self.names(teams[1 - w])} by {res['reason']}")
        for pid in self.queue:
            p = self.players[pid]
            if not p.sit_out and p.queued_at <= t.game.started_at:
                p.sits += 1
        t.champs = teams[stay]
        t.losers = set(teams[1 - stay])
        for pid in order_losers(teams[1 - stay], {i: p.sits for i, p in self.players.items()}):
            self._enqueue(pid, now)
        t.state = "break"
        t.next_at = now + INTERMISSION
        t.latest = t.next_at + READING
        if t.game.record:
            self.games = self.games[1 - KEPT_GAMES:] + [{
                "id": f"{t.id}-{t.number}", "seats": list(t.seats), "names": [self.players[p].name for p in t.seats],
                "rules": t.game.rules, "result": res, "opening": t.game.opening, "record": t.game.record}]
        self.dirty = True

    def _open_tables(self):
        return sorted((t for t in self.tables if t.state in ("break", "short")),
                      key=lambda t: t.next_at)

    def lineups(self):
        """Who plays next at each table that is between games."""
        queue = [p for p in self.queue if self.can_play(p)]
        return plan([(t.id, [c for c in t.champs if self.can_play(c)], t.losers)
                     for t in self._open_tables()], queue, self.is_bot, self.boards)

    def manage(self, now):
        """Start due games, open tables when a tableful is waiting, fold spare ones."""
        if not self.running:
            return
        while True:
            nexts, rest = self.lineups()
            changed = False
            for t in self._open_tables():
                line = nexts[t.id]
                if line is None:
                    if t.state == "break" and now >= t.next_at:
                        t.state = "short"
                        self.dirty = True
                    total = sum(self.can_play(p) for p in self.players)
                    if t.state == "short" and len(self.tables) > 1 and total < self.size * len(self.tables):
                        # Too few people for this many tables. Its champions go
                        # to the front, to challenge the other table together.
                        for c in reversed(t.champs):
                            self._enqueue(c, now, front=True)
                        self.tables.remove(t)
                        self.log.append(f"Table {t.id} closed")
                        changed = self.dirty = True
                        break
                elif t.state == "short":
                    t.state, t.next_at = "break", now + REFILL
                    self.dirty = True
                elif self.all_ready(line) or now >= t.next_at and (now >= t.latest or not self.readers(line)):
                    team, challengers = line
                    for c in t.champs:
                        if c not in team:   # away, sitting out, or a bot giving way
                            self._enqueue(c, now)
                    if set(team) != set(t.champs):
                        t.streak = 0
                    # A brand-new table has no champions until someone wins there.
                    t.champs = list(team) if t.champs else []
                    self._start_game(t, self._arrange(team, challengers), now)
                    changed = True
                    break
            if changed:
                continue
            if len(rest) >= self.size and any(not self.is_bot(p) for p in rest[:self.size]):
                t = Table(self.next_tid, self.size)
                self.next_tid += 1
                t.state, t.next_at = "break", now + REFILL
                self.tables.append(t)
                self.log.append(f"Enough players for another table: table {t.id} is opening")
                self.dirty = True
                continue
            return

    def tick(self, now):
        for t in self.tables:
            if t.state == "live":
                t.game.check_flags(now)
                if t.game.result:
                    self._game_over(t, now)
        for p in list(self.players.values()):
            if p.away_since is not None and now - p.away_since > AWAY_GRACE:
                self.remove(p.id, now, "disconnected")
        self.manage(now)

    def move(self, pid, mv, now):
        t, seat = self.seat_of(pid)
        if not t or t.state != "live":
            return False
        ok = t.game.move(seat, mv, now)
        if t.game.result:
            self._game_over(t, now)
            self.manage(now)
        self.dirty = True       # also on failure, so the client snaps back
        return ok

    def give(self, pid, piece, board, now):
        """Three boards: a middle player hands a captured piece to a partner."""
        t, seat = self.seat_of(pid)
        if t and t.state == "live":
            t.game.check_flags(now)
            t.game.give(seat, piece, board, now)
            self.dirty = True       # also on failure, so the client snaps back

    def resign(self, pid, now):
        t, seat = self.seat_of(pid)
        if t and t.state == "live":
            t.game.resign(seat, now)
            self._game_over(t, now)
            self.manage(now)

    def vote_draw(self, pid, on, now):
        t, seat = self.seat_of(pid)
        if not t or t.state != "live":
            return
        g = t.game
        first = on and not g.draw_votes
        g.vote_draw(seat, on, now)
        if on:
            for i, p in enumerate(t.seats):
                if self.is_bot(p):
                    g.vote_draw(i, True, now)
        elif all(self.is_bot(t.seats[i]) for i in g.draw_votes):
            g.draw_votes.clear()
        if first and not g.result:
            self.log.append(f"{self.players[pid].name} offers a draw (all {'six' if self.boards == 3 else 'four'} must agree)")
        if g.result:
            self._game_over(t, now)
            self.manage(now)
        self.dirty = True

    # -- view --------------------------------------------------------------
    def snapshot(self, now, viewer=None):
        nexts, rest = self.lineups() if self.running else ({}, [])
        waiting = [p for p in self.queue if p in self.players]
        tables = []
        for t in self.tables:
            seat = t.seats.index(viewer) if t.state == "live" and viewer in t.seats else None
            tables.append({
                "id": t.id, "state": t.state, "seats": t.seats, "champs": t.champs,
                "streak": t.streak, "number": t.number,
                "nextIn": max(0, round((t.next_at - now) * 1000)) if t.state == "break" else None,
                "next": nexts.get(t.id),
                "reading": self.readers(nexts.get(t.id)) if t.state == "break" and now < t.latest else [],
                "ready": [p for p in sum(nexts.get(t.id) or [], []) if self.players[p].ready] if t.state == "break" else [],
                "holdIn": max(0, round((t.latest - now) * 1000)),
                "game": t.game.snapshot(now, seat) if t.game else None,
            })
        return {
            "code": self.code, "public": self.public, "tc": self.tc, "boards": self.boards,
            "rules": self.rules, "running": self.running,
            "games": [{"id": g["id"], "names": g["names"], "result": g["result"],
                       "moves": sum("m" in e for e in g["record"])} for g in reversed(self.games)],
            "host": self.host, "you": viewer, "queue": waiting, "tables": tables,
            "players": {p.id: {"name": p.name, "bot": p.bot, "on": p.connected, "sitOut": p.sit_out,
                               "wins": p.wins, "losses": p.losses, "streak": p.streak}
                        for p in self.players.values()},
        }
