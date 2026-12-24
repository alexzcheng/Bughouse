# Bughouse

Four-player bughouse chess in the browser, with king-of-the-hill rotation when more people join.
Needs Python 3.9+ and nothing else.

```bash
python3 server.py
```

Open http://localhost:8000, create a room, and share the invite link. People on the same network
can use the second address the server prints. `--port` changes the port; `--host 127.0.0.1` keeps
the server private to this computer.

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
- On your turn, move a piece or drop one from your reserve on an empty square. Drops may give check
  or mate. Pawns can't be dropped on the first or last rank.
- A captured promoted piece goes back to being a pawn (promoted pieces carry a gold dot).
- It is checkmate only if no dropped piece could ever block. If you could be saved by a piece you
  don't have yet, you wait for it with your clock running.
- The first board to finish decides the match: checkmate, time, or resignation.
- Draws: threefold repetition on one board with the same reserves, or all four players agreeing.

## Who plays next

Winners stay on. Everyone else is in one line, longest wait first.

| People | What happens |
| --- | --- |
| 4 | Rematches, with colours swapped |
| 5–6 | Nobody waits more than one game |
| 7 | Three wait for two seats, so someone waits two games. The host can add a bot to open a second table |
| 8+ | One table per four people. At most three people wait at a time |

A draw leaves the current champions on. If there are none yet, a coin toss decides.
Someone who disconnects keeps their place for 30 seconds; leaving mid-game loses it for the team.

## Code

- `bughouse/engine.py`, `game.py`: rules, clocks, reserves
- `bughouse/rotation.py`, `room.py`: seating, queue, tables
- `bughouse/bot.py`: practice bot
- `server.py`, `bughouse/ws.py`: HTTP and WebSockets
- `public/`: the browser client

```bash
python3 -m unittest
```
