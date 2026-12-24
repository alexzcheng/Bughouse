// The rules a host can switch off (see bughouse/rules.py): key, label, explanation.
// Rooms only have the last one when there are three boards.
export const RULES = [
  ["dropMate", "Drop checkmate", "Dropping a piece can be checkmate."],
  ["backRank", "Drop on opponent's back rank", "Drop pieces on their back rank."],
  ["steal", "Steal promotion", "Promote by taking a piece from another board."],
  ["loop", "Pass pieces in a loop", (on) => on ? "Captures go from board 1 to 2 to 3, then back to 1."
    : "Side boards send captures to the middle. The middle picks who gets each piece."],
];
const OFF = { dropMate: "no drop checkmate", backRank: "no drops on the opponent's back rank", steal: "normal promotion", loop: "the middle board picks who gets each capture" };
export const houseRules = (rules) => Object.keys(OFF).filter((k) => rules[k] === false).map((k) => OFF[k]);
