"""A light practice bot: one move deep, with a feel for hanging pieces,
king attacks, and mate in one for either side. Enough to fill a seat."""
import random

from .engine import attackers, KING, WHITE
from .game import TEAM, color_on

VALUE = {"P": 1.0, "N": 2.6, "B": 2.4, "R": 3.2, "Q": 6.0, "K": 50.0}
DROP_COST = {"P": 0.7, "N": 1.5, "B": 1.4, "R": 1.7, "Q": 3.0}


def _hanging(b, color):
    """Value `color` stands to lose to the best single capture."""
    worst = 0.0
    for s, c in enumerate(b):
        if c == "." or (c.isupper()) != (color == WHITE) or c in "Kk":
            continue
        att = attackers(b, s, 1 - color)
        if not att:
            continue
        v = VALUE[c.upper()]
        cheapest = min(VALUE[b[a].upper()] for a in att)
        if not attackers(b, s, color):
            loss = v
        else:
            loss = v - cheapest if cheapest < v else 0.0
        worst = max(worst, loss)
    return worst


def _king_heat(b, king, by):
    return sum(1 for s in KING[king] + [king] if attackers(b, s, by))


def _mates_in_one(board):
    for m in board.legal_moves():
        c = board.copy()
        c.push(m)
        if c.is_checkmate():
            return True
    return False


def choose(board, rng=random):
    moves = board.legal_moves()
    if not moves:
        return None
    us = board.turn
    scored = []
    for m in moves:
        c = board.copy()
        captured = c.push(m)
        checkers = c.checkers()
        if checkers and c.is_checkmate():
            return m
        s = rng.random() * 0.35
        if captured:
            s += VALUE[captured]
        if m[1] == "@":
            s -= DROP_COST[m[0]] * 0.45
        elif len(m) > 4:
            # Taking a piece also costs an opponent that piece.
            s += VALUE[m[4].upper()] * (2 if len(m) > 5 else 1) - 1
        s -= 0.95 * _hanging(c.b, us)
        s += 0.12 * _hanging(c.b, 1 - us)
        s += 0.3 * _king_heat(c.b, c.king(1 - us), us)
        s -= 0.35 * _king_heat(c.b, c.king(us), 1 - us)
        if checkers:
            s += 0.4
        if m[1] != "@":
            piece, home = c.b[c.last[1]].upper(), 0 if us == WHITE else 7
            frm, to = c.last
            if piece in "NB" and frm // 8 == home:
                s += 0.5
            if piece == "K":
                s += 1.0 if board.castle(m) else -0.5
            if piece == "Q" and board.ply < 12 and not captured:
                s -= 0.4
        if c.last[1] in (27, 28, 35, 36):
            s += 0.35
        scored.append((s, m))
    scored.sort(reverse=True)
    # Among the best few, skip anything that walks into mate in one.
    for _, m in scored[:5]:
        c = board.copy()
        c.push(m)
        if not _mates_in_one(c):
            return m
    return scored[0][1]


def give_all(game, seat, now=0.0):
    """A middle-board bot hands its captures to the partner with less in hand."""
    team = TEAM[seat]
    for piece in list(game.held[team]):
        game.give(seat, piece, _needier(game, team), now)


def _needier(game, team):
    return min((0, 2), key=lambda b: sum(VALUE[t] * n for t, n in game.boards[b].pockets[color_on(team, b)].items()))
