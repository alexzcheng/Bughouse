"""Rules for a single bughouse board.

Squares are 0..63 with a1 = 0, b1 = 1, ... h8 = 63.  Pieces are single
characters, upper case for White and lower case for Black, '.' for empty.

Moves are strings: "e2e4", "N@f3" (drop) or "e7e8qd1": promote by taking the
queen on d1 of the other board. With three boards the board's number follows
("e7e8qd12"). With the "steal" rule off, or no other board attached, promotion is the ordinary "e7e8q" and the piece reverts to a pawn
when captured.

Castling is the king's own move, "e1g1". In Fischer random the king may already
stand on or beside its destination, so there it is king takes own rook, "e1h1".

Captured pieces are *returned* from push(); the Game object is what hands them
to the partner's reserve on the other board.
"""

import random

from .rules import STANDARD

WHITE, BLACK = 0, 1
DROP_TYPES = "PNBRQ"
FILES = "abcdefgh"
NAMES = [FILES[s % 8] + str(s // 8 + 1) for s in range(64)]
INDEX = {n: i for i, n in enumerate(NAMES)}
START = "RNBQKBNR" + "P" * 8 + "." * 32 + "p" * 8 + "rnbqkbnr"
CORNERS = {"K": 7, "Q": 0, "k": 63, "q": 56}


def shuffled(rng=random):
    """One of the 960 Fischer random starts: bishops on opposite colours, the king
    between the rooks, Black mirroring White."""
    row = [None] * 8
    row[rng.randrange(0, 8, 2)] = "B"
    row[rng.randrange(1, 8, 2)] = "B"
    for t in "QNN":
        row[rng.choice([f for f in range(8) if not row[f]])] = t
    for t in "RKR":
        row[row.index(None)] = t
    row = "".join(row)
    return row + "P" * 8 + "." * 32 + "p" * 8 + row.lower()

_ORTHO = [(1, 0), (-1, 0), (0, 1), (0, -1)]
_DIAG = [(1, 1), (1, -1), (-1, 1), (-1, -1)]
_KNIGHT = [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)]


def _step(offsets):
    table = []
    for s in range(64):
        f, r = s % 8, s // 8
        table.append([(r + dr) * 8 + f + df for df, dr in offsets
                      if 0 <= f + df < 8 and 0 <= r + dr < 8])
    return table


def _rays(dirs):
    table = []
    for s in range(64):
        rays = []
        for df, dr in dirs:
            f, r, ray = s % 8 + df, s // 8 + dr, []
            while 0 <= f < 8 and 0 <= r < 8:
                ray.append(r * 8 + f)
                f, r = f + df, r + dr
            if ray:
                rays.append(ray)
        table.append(rays)
    return table


KNIGHT = _step(_KNIGHT)
KING = _step(_ORTHO + _DIAG)
ORTHO = _rays(_ORTHO)
DIAG = _rays(_DIAG)
# PAWN_ATT[color][s]: squares a pawn of `color` standing on s attacks.
PAWN_ATT = [_step([(-1, 1), (1, 1)]), _step([(-1, -1), (1, -1)])]


def color_of(piece):
    return WHITE if piece.isupper() else BLACK


def _castled(k, r):
    """Where king and rook end up: the g and f files, or the c and d files."""
    row = k // 8 * 8
    return (row + 6, row + 5) if r > k else (row + 2, row + 3)


def attackers(b, sq, by):
    """Squares of all `by`-coloured pieces attacking sq."""
    out = []
    p, n, bi, r, q, k = "PNBRQK" if by == WHITE else "pnbrqk"
    for s in PAWN_ATT[1 - by][sq]:
        if b[s] == p:
            out.append(s)
    for s in KNIGHT[sq]:
        if b[s] == n:
            out.append(s)
    for s in KING[sq]:
        if b[s] == k:
            out.append(s)
    for rays, slider in ((ORTHO, r), (DIAG, bi)):
        for ray in rays[sq]:
            for s in ray:
                c = b[s]
                if c != ".":
                    if c == slider or c == q:
                        out.append(s)
                    break
    return out


class Board:
    def __init__(self, rules=STANDARD, start=None):
        self.rules = rules
        self.b = list(start or START)
        self._find_homes()
        self.turn = WHITE
        self.castling = set("KQkq")
        self.ep = None
        self.others = []            # [(move suffix, board)] pieces are taken from on promotion
        self.stolen = None          # square a piece was just taken from
        self.promoted = set()       # squares of pieces that revert to pawns when captured
        self.pockets = [dict.fromkeys(DROP_TYPES, 0), dict.fromkeys(DROP_TYPES, 0)]
        self.last = None            # (from | None, to)
        self.ply = 0

    # -- setup / copy ------------------------------------------------------
    def _find_homes(self):
        """Where castling starts from: king squares, and a rook square per right."""
        self.king_home, self.rook_home = (4, 60), CORNERS
        if self.rules["fischer"]:
            self.king_home, self.rook_home = (self.king(WHITE), self.king(BLACK)), {}
            for k, rook, flags in zip(self.king_home, "Rr", ("KQ", "kq")):
                row = k // 8 * 8
                rooks = [s for s in range(row, row + 8) if self.b[s] == rook]
                # Only the outermost rook on each side can castle.
                self.rook_home.update({flags[0]: s for s in rooks if s > k})
                self.rook_home.update({flags[1]: s for s in reversed(rooks) if s < k})

    @classmethod
    def from_fen(cls, fen, **rules):
        """FEN with an optional [pocket] suffix on the placement field."""
        self = cls({**STANDARD, **rules})
        parts = fen.split()
        place = parts[0]
        if "[" in place:
            place, pocket = place.rstrip("]").split("[")
            for c in pocket:
                if c != "-":
                    self.pockets[color_of(c)][c.upper()] += 1
        self.b = ["."] * 64
        for i, row in enumerate(place.split("/")):
            f = 0
            for c in row:
                if c.isdigit():
                    f += int(c)
                else:
                    self.b[(7 - i) * 8 + f] = c
                    f += 1
        self.turn = WHITE if parts[1] == "w" else BLACK
        self.castling = set(parts[2]) - {"-"} if len(parts) > 2 else set()
        self.ep = INDEX.get(parts[3]) if len(parts) > 3 else None
        self._find_homes()
        return self

    def copy(self):
        o = Board.__new__(Board)
        o.rules = self.rules
        o.b = self.b[:]
        o.king_home, o.rook_home = self.king_home, self.rook_home
        o.turn = self.turn
        o.castling = set(self.castling)
        o.ep = self.ep
        o.others = self.others
        o.stolen = self.stolen
        o.promoted = set(self.promoted)
        o.pockets = [dict(self.pockets[0]), dict(self.pockets[1])]
        o.last = self.last
        o.ply = self.ply
        return o

    def key(self):
        """Position identity for repetition. Reserves are part of it."""
        ep = self.ep if self.ep is not None and self._ep_possible() else None
        return ("".join(self.b), self.turn, "".join(sorted(self.castling)), ep,
                tuple(self.pockets[0].values()), tuple(self.pockets[1].values()))

    def _ep_possible(self):
        pawn = "P" if self.turn == WHITE else "p"
        return any(self.b[s] == pawn for s in PAWN_ATT[1 - self.turn][self.ep])

    # -- check -------------------------------------------------------------
    def king(self, color):
        return self.b.index("K" if color == WHITE else "k")

    def checkers(self):
        return attackers(self.b, self.king(self.turn), 1 - self.turn)

    def block_squares(self, checkers):
        """Empty squares where a dropped piece would stop the current check."""
        if len(checkers) != 1:
            return []
        k, c = self.king(self.turn), checkers[0]
        if self.b[c].upper() not in "BRQ":
            return []
        for ray in ORTHO[k] + DIAG[k]:
            if c in ray:
                return ray[:ray.index(c)]
        return []

    # -- promotion by taking a piece ---------------------------------------
    def takeable(self, color):
        """Squares here whose piece a promoting player of `color` may take: any of
        that colour except kings and pawns, unless it would expose a king."""
        kings = [(self.king(c), 1 - c) for c in (WHITE, BLACK)]
        before = [set(attackers(self.b, k, by)) for k, by in kings]
        out = []
        for s, c in enumerate(self.b):
            if c == "." or c in "KkPp" or color_of(c) != color:
                continue
            b = self.b[:]
            b[s] = "."
            if all(set(attackers(b, k, by)) <= was for (k, by), was in zip(kings, before)):
                out.append(s)
        return out

    def give_up(self, s):
        """Lose the piece on s to a promotion; its owner gets the pawn."""
        self.pockets[color_of(self.b[s])]["P"] += 1
        self.b[s] = "."
        self.stolen = s
        self._touch(s)

    def _touch(self, *squares):
        """Castling rights end when a king or rook square changes."""
        for flag in list(self.castling):
            if self.king_home[flag.islower()] in squares or self.rook_home.get(flag) in squares:
                self.castling.remove(flag)

    def _promotions(self):
        if not self.others or not self.rules["steal"]:
            return "qrbn"
        return [o.b[s].lower() + NAMES[s] + suffix
                for suffix, o in self.others for s in o.takeable(self.turn)]

    # -- move generation ---------------------------------------------------
    def _pseudo(self):
        """(from, to, promo) for every pseudo-legal board move."""
        b, us = self.b, self.turn
        promotions = None
        for s in range(64):
            c = b[s]
            if c == "." or color_of(c) != us:
                continue
            t = c.upper()
            if t == "P":
                up = 8 if us == WHITE else -8
                last = 7 if us == WHITE else 0
                home = 1 if us == WHITE else 6
                targets = []
                if b[s + up] == ".":
                    targets.append(s + up)
                    if s // 8 == home and b[s + 2 * up] == ".":
                        targets.append(s + 2 * up)
                for d in PAWN_ATT[us][s]:
                    if (b[d] != "." and color_of(b[d]) != us) or d == self.ep:
                        targets.append(d)
                for d in targets:
                    if d // 8 == last:
                        if promotions is None:
                            promotions = self._promotions()
                        for promo in promotions:
                            yield s, d, promo
                    else:
                        yield s, d, ""
            elif t in "NK":
                for d in (KNIGHT if t == "N" else KING)[s]:
                    if b[d] == "." or color_of(b[d]) != us:
                        yield s, d, ""
            else:
                rays = []
                if t in "RQ":
                    rays += ORTHO[s]
                if t in "BQ":
                    rays += DIAG[s]
                for ray in rays:
                    for d in ray:
                        if b[d] == ".":
                            yield s, d, ""
                        else:
                            if color_of(b[d]) != us:
                                yield s, d, ""
                            break

    def _castles(self):
        """(from, to) for castling, when not in check."""
        b, us = self.b, self.turn
        k = self.king_home[us]
        rook, king = ("R", "K") if us == WHITE else ("r", "k")
        if b[k] != king:
            return
        for flag in ("KQ", "kq")[us]:
            r = self.rook_home.get(flag)
            if flag not in self.castling or r is None or b[r] != rook:
                continue
            kd, rd = _castled(k, r)
            walk = range(min(k, kd), max(k, kd) + 1)
            if any(b[s] != "." and s not in (k, r) for s in (*walk, *range(min(r, rd), max(r, rd) + 1))):
                continue
            if any(attackers(b, s, 1 - us) for s in walk if s != k):
                continue
            # The rook may have been shielding the king from the side.
            after = b[:]
            after[k] = after[r] = "."
            after[kd], after[rd] = king, rook
            if not attackers(after, kd, 1 - us):
                yield k, r if self.rules["fischer"] else kd

    def castle(self, move):
        """(king from, king to, rook from, rook to) if a legal move castles, else None."""
        if move[1] == "@":
            return None
        s, d = INDEX[move[:2]], INDEX[move[2:4]]
        if self.b[s] not in "Kk":
            return None
        if self.b[d] != "." and color_of(self.b[d]) == color_of(self.b[s]):
            r = d
        elif abs(d - s) == 2:
            r = s + 3 if d > s else s - 4
        else:
            return None
        kd, rd = _castled(s, r)
        return s, kd, r, rd

    def _safe(self, s, d):
        """Would moving s->d leave our own king out of check?"""
        b, us = self.b, self.turn
        c = b[:]
        if c[s].upper() == "P" and d == self.ep and c[d] == ".":
            c[d + (-8 if us == WHITE else 8)] = "."
        c[d], c[s] = c[s], "."
        return not attackers(c, c.index("K" if us == WHITE else "k"), 1 - us)

    def board_moves(self, checkers=None):
        if checkers is None:
            checkers = self.checkers()
        out = [NAMES[s] + NAMES[d] + p for s, d, p in self._pseudo() if self._safe(s, d)]
        if not checkers:
            out += [NAMES[s] + NAMES[d] for s, d in self._castles()]
        return out

    def can_drop_on(self, t, s):
        """Rank limits on drops, for the side to move (emptiness not checked)."""
        rank = s // 8 if self.turn == WHITE else 7 - s // 8
        if t == "P":
            return 1 <= rank <= 6
        return rank != 7 or self.rules["backRank"]

    def _checking_squares(self):
        """{type: squares from which a drop by the side to move gives check}.
        A drop never uncovers another piece, so these are the only drop checks."""
        us, k = self.turn, self.king(1 - self.turn)

        def seen(rays):
            out = set()
            for ray in rays[k]:
                for s in ray:
                    if self.b[s] != ".":
                        break
                    out.add(s)
            return out
        r, b = seen(ORTHO), seen(DIAG)
        return {"P": set(PAWN_ATT[1 - us][k]), "N": set(KNIGHT[k]), "B": b, "R": r, "Q": r | b}

    def _drop_mates(self, move, checking):
        if INDEX[move[2:]] not in checking[move[0]]:
            return False
        after = self.copy()
        after.push(move)
        return after.is_checkmate()

    def drop_moves(self, checkers=None):
        if checkers is None:
            checkers = self.checkers()
        squares = (self.block_squares(checkers) if checkers
                   else [s for s in range(64) if self.b[s] == "."])
        out = []
        for t, n in self.pockets[self.turn].items():
            if n > 0:
                out += [t + "@" + NAMES[s] for s in squares if self.can_drop_on(t, s)]
        if out and not self.rules["dropMate"]:
            checking = self._checking_squares()
            out = [m for m in out if not self._drop_mates(m, checking)]
        return out

    def legal_moves(self):
        ch = self.checkers()
        return self.board_moves(ch) + self.drop_moves(ch)

    def is_checkmate(self):
        """In check with no way out: no move, and no piece in hand that could
        block. Pieces the partner might still send do not count. (A block that is
        itself a forbidden drop-mate counts as a way out, which keeps this and
        drop_moves from calling each other forever.)"""
        ch = self.checkers()
        if not ch or self.board_moves(ch):
            return False
        held = [t for t, n in self.pockets[self.turn].items() if n > 0]
        return not any(self.can_drop_on(t, s) for s in self.block_squares(ch) for t in held)

    def banned(self):
        """Moves ordinary bughouse allows here but this board's rules do not: drop
        mates, and promotions with no such piece to take. For the analysis engine."""
        out = []
        if self.rules["steal"] and self.others:
            pawn, last, up = ("P", 7, 8) if self.turn == WHITE else ("p", 0, -8)
            free = None
            for s in range(64):
                if self.b[s] != pawn or (s + up) // 8 != last:
                    continue
                if free is None:
                    free = {m[0] for m in self._promotions()}
                to = [s + up] * (self.b[s + up] == ".") + [
                    d for d in PAWN_ATT[self.turn][s] if self.b[d] != "." and color_of(self.b[d]) != self.turn]
                out += [NAMES[s] + NAMES[d] + t for d in to if self._safe(s, d) for t in "qrbn" if t not in free]
        if not self.rules["dropMate"]:
            checking = self._checking_squares()
            free = [t for t, n in self.pockets[self.turn].items() if n > 0]
            ch = self.checkers()
            block = self.block_squares(ch) if ch else None
            out += [m for t in free for s in sorted(checking[t]) if self.b[s] == "." and self.can_drop_on(t, s) and (block is None or s in block)
                    for m in [t + "@" + NAMES[s]] if self._drop_mates(m, checking)]
        return out

    # -- making moves ------------------------------------------------------
    def push(self, move):
        """Play a legal move here. Returns the captured piece type ('P'..'Q') or None.
        Taking the promotion piece off the other board is the Game's job."""
        b, us = self.b, self.turn
        self.stolen = None
        self.ply += 1
        if move[1] == "@":
            t, d = move[0], INDEX[move[2:]]
            self.pockets[us][t] -= 1
            b[d] = t if us == WHITE else t.lower()
            self.last, self.ep, self.turn = (None, d), None, 1 - us
            return None

        castle = self.castle(move)
        if castle:
            s, d, rs, rd = castle
            king, rook = b[s], b[rs]
            b[s] = b[rs] = "."
            b[d], b[rd] = king, rook
            self._touch(s)
            self.last, self.ep, self.turn = (s, d), None, 1 - us
            return None

        s, d, promo = INDEX[move[:2]], INDEX[move[2:4]], move[4:5]
        piece, captured = b[s], b[d]
        capsq = d
        if piece.upper() == "P" and d == self.ep and captured == ".":
            capsq = d + (-8 if us == WHITE else 8)
            captured = b[capsq]
            b[capsq] = "."
        result = None
        if captured != ".":
            result = "P" if capsq in self.promoted else captured.upper()
            self.promoted.discard(capsq)
        b[d], b[s] = piece, "."
        if s in self.promoted:
            self.promoted.remove(s)
            self.promoted.add(d)
        if promo:
            if len(move) == 5:
                self.promoted.add(d)
            b[d] = promo.upper() if us == WHITE else promo.lower()
        self._touch(s, d)
        self.ep = (s + d) // 2 if piece.upper() == "P" and abs(d - s) == 16 else None
        self.last, self.turn = (s, d), 1 - us
        return result

    def san(self, move):
        """Notation for a legal move, without the check/mate suffix."""
        if move[1] == "@":
            return move
        s, d = INDEX[move[:2]], INDEX[move[2:4]]
        t = self.b[s].upper()
        capture = self.b[d] != "." or (t == "P" and s % 8 != d % 8)
        if self.castle(move):
            return "O-O" if d > s else "O-O-O"
        if t == "P":
            out = (NAMES[s][0] + "x" if capture else "") + NAMES[d]
            return out + ("=" + move[4].upper() if len(move) > 4 else "")
        rivals = [INDEX[m[:2]] for m in self.board_moves()
                  if m[2:4] == move[2:4] and m[:2] != move[:2] and self.b[INDEX[m[:2]]] == self.b[s]]
        dis = ""
        if rivals:
            if all(r % 8 != s % 8 for r in rivals):
                dis = NAMES[s][0]
            elif all(r // 8 != s // 8 for r in rivals):
                dis = NAMES[s][1]
            else:
                dis = NAMES[s]
        return t + dis + ("x" if capture else "") + NAMES[d]
