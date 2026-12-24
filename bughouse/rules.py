"""The three rules a host can switch off. Everything else is fixed."""

STANDARD = {
    "dropMate": True,       # a dropped piece may give checkmate
    "backRank": True,       # pieces may be dropped on the opponent's back rank
    "steal": True,          # promote by taking a piece off the other board
}


def describe(rules):
    """Short phrases for whatever is switched off."""
    return [text for key, text in (("dropMate", "no drop checkmate"),
                                   ("backRank", "no drops on the opponent's back rank"),
                                   ("steal", "normal promotion")) if not rules[key]]
