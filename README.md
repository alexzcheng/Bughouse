# Bughouse

Bughouse chess in the browser for four players on two boards or six on three, with king-of-the-hill
rotation when more people join.
Needs Python 3.9+ and nothing else.

```bash
python3 server.py
```

Open http://localhost:8000, create a room, and share the invite link. People on the same network
can use the second address the server prints. `--port` changes the port; `--host 127.0.0.1` keeps
the server private to this computer.

## Live evals and game review

People watching a game see an eval beside each board and the two teams' overall chances. Players
don't see them during their own game. When a game ends, "Review the game" on the result card (or
the Games tab) steps through every board together and grades each move from Brilliant to Blunder,
with an accuracy score for each player. The next game waits up to three minutes for a player who is
reading; the host can choose not to wait. "Next game" skips the break once everyone playing next has pressed it. A room keeps its last 10 games, in memory.

The analysis is [Fairy-Stockfish](https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/1.1.12)
1.1.12, unmodified, in `public/fairy-stockfish-1.1.12`. It is free software under the GPL-3.0; its
licence and authors are in the same folder. It runs in each viewer's browser, not on the server, and
needs https (or localhost) and a recent browser. Elsewhere the evals are hidden.

It judges one board at a time. The site adds the boards together and estimates what each capture is
worth to the teammate who gets it. It doesn't know about clocks or stealing a piece to promote, so
the grades are a good guess, not a verdict.

## Playing over the internet

`render.yaml` sets this up on [Render](https://render.com): push the project to a GitHub repository,
then in Render choose New > Blueprint and pick the repository. Render supplies the HTTPS address.

The free plan sleeps after 15 minutes without visitors, and the next visit takes about a minute to
wake it. Rooms live in memory, so a sleep, restart or new deploy ends any games in progress.
Always run a single instance.

Any other host that runs a long-lived Python process and allows WebSockets works too. The start
command is `python3 server.py`, and the port comes from `PORT`.

## Rules

- Partners play opposite colours. Captured pieces go to your partner's reserve.
- On your turn, move a piece or drop one from your reserve on an empty square. Pawns can't be
  dropped on the first or last rank.
- To promote, take a piece of your own colour from the other board (not a king or pawn). Your pawn
  goes to the opponent who lost it. The piece keeps its type when captured. You can't take a piece
  if that would open an attack on either king. With nothing to take, the pawn has to wait.
- It is checkmate if nothing on the board or in your reserve gets you out of check, even if a piece
  you don't have yet could block.
- The first board to finish decides the match: checkmate, time, or resignation.
- Draws: the same position three times on one board with the same reserves, or all four players agreeing.

The host can switch three rules off, starting with the next game:

| Switch | When it's off |
| --- | --- |
| Drop checkmate | A dropped piece can't give checkmate. It can still give check |
| Drop on opponent's back rank | You can still drop on your own back rank |
| Steal promotion | Promote to any piece, as in chess. It carries a gold dot and turns back into a pawn when captured |

### Fischer random

Off by default. Switched on, every game starts from a new shuffled back row (one of the 960 Fischer
random positions), the same on every board, with Black mirroring White. Pieces, drops and
promotions work as usual.

To castle, move your king onto your rook. King and rook land on their normal castling squares (g and
f files, or c and d), wherever they started. Neither may have moved, every square they cross must be
empty apart from the two of them, and the king can't start in, cross or land in check.

### Six players, three boards

Pick "6 player" on the home page. Two teams of three have one player on every board, and a team's
colours alternate from board to board. The first board to finish still decides the match.

The host has one more switch, "Pass pieces in a loop":

- On: captures go from board 1 to 2 to 3, then back to 1. Boards 3 and 1 share a colour, so a piece
  changes colour on that step.
- Off: side boards send captures to the middle. Each middle player hands over every piece they take:
  click it under a teammate's board, or click the board itself. There is no rush, but nobody can
  use the piece until it is handed over.

Steal promotion takes from opponents only: the middle board can take from either side, and the side
boards from the middle. A draw needs all six players to agree.

## Who plays next

Winners stay on. Everyone else is in one line, longest wait first.

| People | What happens |
| --- | --- |
| 4 | Rematches, with colours swapped |
| 5–6 | Nobody waits more than one game |
| 7 | Three wait for two seats, so someone waits two games. The host can add a bot to open a second table |
| 8+ | One table per four people. At most three people wait at a time |

Six-player games work the same way: up to 9 people nobody waits more than one game, with 10 or 11
someone may wait two, and 12 fill a second table. Teams trade sides when that
lets more people change colour.

A draw leaves the current champions on. If there are none yet, a coin toss decides.
Someone who disconnects keeps their place for 30 seconds; leaving mid-game loses it for the team.

## Code

- `bughouse/engine.py`, `game.py`: rules, clocks, reserves
- `bughouse/rules.py`, `public/rules.js`: the rule switches
- `bughouse/rotation.py`, `room.py`: seating, queue, tables
- `bughouse/bot.py`: practice bot
- `server.py`, `bughouse/ws.py`: HTTP and WebSockets
- `public/`: the browser client

```bash
python3 -m unittest
```
