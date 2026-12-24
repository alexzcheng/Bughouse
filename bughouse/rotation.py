"""King-of-the-hill seating.

The rule: the winning team always keeps its seats, and everyone else goes
through one first-in, first-out queue. With one table that means:

  5 players  1 waits   -> plays next game          (nobody waits twice in a row)
  6 players  2 wait    -> both play next game      (nobody waits twice in a row)
  7 players  3 wait for 2 free seats -> one of them must wait a second game.
             No order can avoid that while the winners stay on; adding one bot
             does, because 8 players fill two tables.
  8+         a second (third, ...) table opens, so at most 3 people ever wait
             and at least 4 seats free up per round.

Six-player games work the same way with teams of three: 7-9 people never wait
twice, 10 or 11 can, and 12 fill two tables.

Everything here is pure list work so it can be tested without a server.
"""


def plan(tables, queue, is_bot, side=2):
    """Decide who sits down at each table that is between games.

    tables: [(key, champions, last_losers)] with the table that starts next first.
            champions has 0 to `side` ids.
    queue:  ids that can play, longest-waiting first.
    side:   players per team.
    is_bot: id -> bool. Bots only fill seats no waiting person wants, and even a
            winning bot gives its seat up to a person who would otherwise wait.

    Returns ({key: (champion_team, challenger_team) or None}, leftover_queue).
    """
    pool = [p for p in queue if not is_bot(p)] + [p for p in queue if is_bot(p)]

    # Reserve people for as many tables as can really be filled.
    filled, need_total = [], 0
    for key, champs, losers in tables:
        need = 2 * side - len(champs)
        if need_total + need <= len(pool):
            filled.append((key, list(champs), losers, need))
            need_total += need
    chosen, rest = pool[:need_total], pool[need_total:]

    result = {key: None for key, _, _ in tables}
    lineups = []
    for key, champs, losers, need in filled:
        # With several tables free at once, avoid an instant rematch where we can.
        # (sorted() is stable, so the queue order holds otherwise.)
        picks = sorted(chosen, key=lambda p: p in losers)[:need]
        picks = [p for p in chosen if p in picks]
        chosen = [p for p in chosen if p not in picks]
        lineups.append((key, champs, picks))

    for key, champs, picks in lineups:
        for i, c in enumerate(champs):
            if is_bot(c) and rest and not is_bot(rest[0]):
                champs[i] = rest.pop(0)
                rest.append(c)
        team = champs + picks[:side - len(champs)]
        challengers = picks[side - len(champs):]
        if all(is_bot(p) for p in team + challengers):
            rest += picks       # no point in bots playing each other alone
            continue
        result[key] = (team, challengers)
    return result, rest


def order_losers(losers, sits):
    """Losers join the back of the queue. When only one of them can come straight
    back in (5 players), it is the one who has sat out more so far."""
    return sorted(losers, key=lambda p: -sits.get(p, 0))
