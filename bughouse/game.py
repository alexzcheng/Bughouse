"""A bughouse match: two or three boards, a clock per player, two teams.

Seats:  0 = board 0 White   1 = board 0 Black
        2 = board 1 White   3 = board 1 Black
        4 = board 2 White   5 = board 2 Black   (three boards only)
A team's colours alternate from board to board, so team 0 has seats 0, 3 (and 4)
and team 1 has seats 1, 2 (and 5). With three boards, board 1 is the middle.
"""
from .engine import INDEX, Board, shuffled
from .rules import STANDARD, THREE_BOARDS

TEAM = (0, 1, 1, 0, 0, 1)


def color_on(team, board):
    """The colour a team plays on a board."""
    return (team + board) % 2


def seats_of(team, boards):
    return [b * 2 + color_on(team, b) for b in range(boards)]


class Game:
    def __init__(self, base, inc, now, countdown=3.0, rules=None, *, boards=2):
        # fixed for this game
        self.rules = {**(THREE_BOARDS if boards == 3 else STANDARD), **(rules or {})}
        start = shuffled() if self.rules["fischer"] else None       # the same on every board
        self.boards = [Board(self.rules, start) for _ in range(boards)]
        self.link()
        self.inc = inc
        self.clocks = [[float(base)] * 2 for _ in self.boards]
        self.started_at = now + countdown   # every White clock starts together
        self.turn_since = [self.started_at] * boards
        self.moves = [[] for _ in self.boards]
        self.held = [[], []]                # per team: captures its middle player has yet to hand over
        self.seen = [{b.key(): 1} for b in self.boards]
        self.draw_votes = set()
        self.result = None                  # {winner: 0 | 1 | None, reason, board}
        self.opening = [self.state(b) for b in range(boards)]
        self.noted = list(self.opening)     # each board as the record last had it
        self.record = []                    # for the review: every move and hand-over, see note()

    def link(self):
        """Promotions take from opponents, who play our colour one board over: the
        middle from either side, the sides from the middle."""
        if len(self.boards) == 2:
            a, b = self.boards
            a.others, b.others = [("", b)], [("", a)]
        else:
            a, b, c = self.boards
            a.others = c.others = [("1", b)]
            b.others = [("0", a), ("2", c)]

    def chooses(self, seat):
        """Does this seat pick which partner gets its captures?"""
        return len(self.boards) == 3 and not self.rules["loop"] and seat // 2 == 1

    def target(self, seat):
        """The board that gets this seat's captures, or None if the player picks."""
        b = seat // 2
        if len(self.boards) == 2:
            return 1 - b
        if self.rules["loop"]:
            return (b + 1) % 3
        return None if b == 1 else 1

    def give(self, seat, piece, board, now=0.0):
        """A middle player hands a captured piece to a side board, at any time."""
        held = self.held[TEAM[seat]]
        if (self.result or not self.chooses(seat) or piece not in held
                or type(board) is not int or board not in (0, 2)):
            return False
        held.remove(piece)
        self.boards[board].pockets[color_on(TEAM[seat], board)][piece] += 1
        self.note({"give": piece, "seat": seat, "to": board}, now)
        return True

    def remaining(self, board, color, now):
        t = self.clocks[board][color]
        if self.boards[board].turn == color and self.result is None:
            t -= max(0.0, now - self.turn_since[board])
        return max(0.0, t)

    def finish(self, winner, reason, board=None, now=0.0):
        if self.result:
            return
        for b in range(len(self.boards)):
            c = self.boards[b].turn
            self.clocks[b][c] = self.remaining(b, c, now)
        self.result = {"winner": winner, "reason": reason, "board": board}

    def check_flags(self, now):
        """End the game if someone is out of time; the earliest flag loses."""
        if self.result:
            return
        fallen = []
        for b in range(len(self.boards)):
            c = self.boards[b].turn
            at = self.turn_since[b] + self.clocks[b][c]
            if now >= at:
                fallen.append((at, b, c))
        if fallen:
            _, b, c = min(fallen)
            self.finish(1 - TEAM[b * 2 + c], "timeout", b, now)

    def move(self, seat, mv, now):
        """Try to play a move for a seat. Returns True if it was legal."""
        self.check_flags(now)
        b, color = divmod(seat, 2)
        board = self.boards[b]
        if self.result or now < self.started_at or board.turn != color:
            return False
        legal = board.legal_moves()
        if mv not in legal:
            return False
        self.play(seat, mv, now)
        self.note({"b": b, "m": mv, "san": self.moves[b][-1], "legal": len(legal)}, now)
        return True

    def play(self, seat, mv, now):
        """Play a move already known to be legal."""
        b, color = divmod(seat, 2)
        board = self.boards[b]
        san = board.san(mv)
        self.clocks[b][color] = self.remaining(b, color, now) + self.inc
        self.turn_since[b] = now
        captured = board.push(mv)
        if len(mv) > 5:         # steal promotion: take the chosen piece, leave the pawn
            source = int(mv[7]) if len(mv) > 7 else 1 - b
            robbed = self.boards[source]
            robbed.give_up(INDEX[mv[5:7]])
        if captured:
            # It arrives in the colour our partner plays there. That is the colour it
            # already has, except between boards 3 and 1 in a loop.
            to = self.target(seat)
            if to is None:
                self.held[TEAM[seat]].append(captured)
            else:
                self.boards[to].pockets[color_on(TEAM[seat], to)][captured] += 1
        if board.is_checkmate():
            self.moves[b].append(san + "#")
            self.finish(TEAM[seat], "checkmate", b, now)
            return
        # Taking a defender can leave the opponent next door mated.
        if len(mv) > 5 and robbed.turn == color and robbed.is_checkmate():
            self.moves[b].append(san)
            self.finish(TEAM[seat], "checkmate", source, now)
            return
        self.moves[b].append(san + ("+" if board.checkers() else ""))
        key = board.key()
        self.seen[b][key] = self.seen[b].get(key, 0) + 1
        if self.seen[b][key] >= 3:
            self.finish(None, "repetition", b, now)

    def resign(self, seat, now, reason="resignation"):
        self.check_flags(now)
        self.finish(1 - TEAM[seat], reason, seat // 2, now)

    def vote_draw(self, seat, on, now):
        (self.draw_votes.add if on else self.draw_votes.discard)(seat)
        if len(self.draw_votes) == 2 * len(self.boards):
            self.finish(None, "agreement", None, now)

    def state(self, b):
        """Everything there is to know about one board's position."""
        board = self.boards[b]
        ep = board.ep if board.ep is not None and board._ep_possible() else None
        return {"pos": "".join(board.b),
                "turn": board.turn,
                "last": list(board.last) if board.last else None,
                "check": board.king(board.turn) if board.checkers() else None,
                "pockets": [dict(p) for p in board.pockets],
                "stolen": board.stolen,
                "promoted": sorted(board.promoted),
                "castling": {flag: board.rook_home[flag] for flag in sorted(board.castling)},
                "ep": ep,
                "banned": board.banned()}

    def note(self, event, now):
        """Add to the record, with the boards it changed as they are now."""
        before, self.noted = self.noted, [self.state(b) for b in range(len(self.boards))]
        self.record.append({**event, "at": round(now - self.started_at, 1),
                            "clocks": [[round(self.remaining(b, c, now), 1) for c in (0, 1)]
                                       for b in range(len(self.boards))],
                            "set": {b: s for b, s in enumerate(self.noted) if s != before[b]}})

    def snapshot(self, now, seat=None):
        boards = []
        for b, board in enumerate(self.boards):
            boards.append({
                **self.state(b),
                # nothing to play (not mate): waiting on the partner for a piece
                "stuck": self.result is None and not board.legal_moves(),
                "clocks": [round(self.remaining(b, c, now) * 1000) for c in (0, 1)],
                "moves": self.moves[b],
            })
        legal = []
        if seat is not None and self.result is None and self.boards[seat // 2].turn == seat % 2:
            legal = self.boards[seat // 2].legal_moves()
        return {"rules": self.rules, "boards": boards, "legal": legal, "result": self.result,
                "startsIn": max(0, round((self.started_at - now) * 1000)),
                "held": self.held, "drawVotes": sorted(self.draw_votes)}
