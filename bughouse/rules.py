"""The rules a host can switch. Everything else is fixed."""

STANDARD = {
    "dropMate": True,       # a dropped piece may give checkmate
    "backRank": True,       # pieces may be dropped on the opponent's back rank
    "steal": True,          # promote by taking a piece off the other board
    "fischer": False,       # Fischer random: every game starts from a shuffled back rank
}
# Three boards add one more: do captures go round in a loop (1 to 2 to 3 to 1), or
# from the side boards to the middle, whose players hand each of theirs to a side?
THREE_BOARDS = {**STANDARD, "loop": True}


def describe(rules):
    """Short phrases for whatever differs from the usual rules."""
    return ["Fischer random"] * rules.get("fischer", False) + [
            text for key, text in (("dropMate", "no drop checkmate"),
                                   ("backRank", "no drops on the opponent's back rank"),
                                   ("steal", "normal promotion"),
                                   ("loop", "the middle board picks who gets each capture"))
            if not rules.get(key, True)]
