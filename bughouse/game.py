"""A bughouse match: two boards, four clocks, two teams.

Seats:  0 = board 0 White   1 = board 0 Black
        2 = board 1 White   3 = board 1 Black
Partners sit across colours, so seat s partners seat 3 - s.
Team 0 = seats 0 and 3, team 1 = seats 1 and 2.
"""
from .engine import INDEX, Board
from .rules import STANDARD

TEAM = (0, 1, 1, 0)


def partner(seat):
    return 3 - seat


class Game:
    def __init__(self, base, inc, now, countdown=3.0, rules=None):
        self.rules = {**STANDARD, **(rules or {})}      # fixed for this game
        self.boards = [Board(self.rules), Board(self.rules)]
        self.link()
        self.inc = inc
        self.clocks = [[float(base)] * 2, [float(base)] * 2]
        self.started_at = now + countdown   # both White clocks start together
        self.turn_since = [self.started_at] * 2
        self.moves = [[], []]
        self.seen = [{b.key(): 1} for b in self.boards]
        self.draw_votes = set()
        self.result = None                  # {winner: 0 | 1 | None, reason, board}

    def link(self):
        self.boards[0].other, self.boards[1].other = self.boards[1], self.boards[0]

    def remaining(self, board, color, now):
        t = self.clocks[board][color]
        if self.boards[board].turn == color and self.result is None:
            t -= max(0.0, now - self.turn_since[board])
        return max(0.0, t)

    def finish(self, winner, reason, board=None, now=0.0):
        if self.result:
            return
        for b in (0, 1):
            c = self.boards[b].turn
            self.clocks[b][c] = self.remaining(b, c, now)
        self.result = {"winner": winner, "reason": reason, "board": board}

    def check_flags(self, now):
        """End the game if someone is out of time; the earliest flag loses."""
        if self.result:
            return
        fallen = []
        for b in (0, 1):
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
        if mv not in board.legal_moves():
            return False
        san = board.san(mv)
        self.clocks[b][color] = self.remaining(b, color, now) + self.inc
        self.turn_since[b] = now
        captured = board.push(mv)
        other = self.boards[1 - b]
        if len(mv) > 5:         # steal promotion: take the chosen piece, leave the pawn
            other.give_up(INDEX[mv[5:]])
        if captured:
            # The captured piece has the opponent's colour, which is exactly the
            # colour our partner plays on the other board.
            other.pockets[1 - color][captured] += 1
        if board.is_checkmate():
            self.moves[b].append(san + "#")
            self.finish(TEAM[seat], "checkmate", b, now)
            return True
        # Taking a defender can leave the opponent next door mated.
        if len(mv) > 5 and other.turn == color and other.is_checkmate():
            self.moves[b].append(san)
            self.finish(TEAM[seat], "checkmate", 1 - b, now)
            return True
        self.moves[b].append(san + ("+" if board.checkers() else ""))
        key = board.key()
        self.seen[b][key] = self.seen[b].get(key, 0) + 1
        if self.seen[b][key] >= 3:
            self.finish(None, "repetition", b, now)
        return True

    def resign(self, seat, now, reason="resignation"):
        self.check_flags(now)
        self.finish(1 - TEAM[seat], reason, seat // 2, now)

    def vote_draw(self, seat, on, now):
        (self.draw_votes.add if on else self.draw_votes.discard)(seat)
        if len(self.draw_votes) == 4:
            self.finish(None, "agreement", None, now)

    def snapshot(self, now, seat=None):
        boards = []
        for b, board in enumerate(self.boards):
            ch = board.checkers()
            boards.append({
                "pos": "".join(board.b),
                "turn": board.turn,
                "last": list(board.last) if board.last else None,
                "check": board.king(board.turn) if ch else None,
                # nothing to play (not mate): waiting on the partner for a piece
                "stuck": self.result is None and not board.legal_moves(),
                "pockets": board.pockets,
                "stolen": board.stolen,
                "promoted": sorted(board.promoted),
                "clocks": [round(self.remaining(b, c, now) * 1000) for c in (0, 1)],
                "moves": self.moves[b],
            })
        legal = []
        if seat is not None and self.result is None and self.boards[seat // 2].turn == seat % 2:
            legal = self.boards[seat // 2].legal_moves()
        return {"rules": self.rules, "boards": boards, "legal": legal, "result": self.result,
                "startsIn": max(0, round((self.started_at - now) * 1000)),
                "drawVotes": sorted(self.draw_votes)}
