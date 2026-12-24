// The three rules a host can switch off (see bughouse/rules.py): key, label, explanation.
export const RULES = [
  ["dropMate", "Drop checkmate", "Dropping a piece can be checkmate. Off: a drop can only give check."],
  ["backRank", "Drop on opponent's back rank", "Drop pieces on their back rank. Off: you can still use your own."],
  ["steal", "Steal promotion", "Promote by taking a piece from the other board. Off: pick any piece, but it turns back into a pawn when captured."],
];
const OFF = { dropMate: "no drop checkmate", backRank: "no drops on the opponent's back rank", steal: "normal promotion" };
export const houseRules = (rules) => Object.keys(OFF).filter((k) => !rules[k]).map((k) => OFF[k]);
