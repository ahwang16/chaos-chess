# Chess

A small, dependency-free chess game: you against a bot, in the browser.
Plain HTML/CSS/JavaScript with no build step, so it can be dropped into any static site (e.g. GitHub Pages).

## Play locally

Either:

- **Double-click `index.html`**: works, but browsers block Web Workers on `file://`, so the bot thinks on the main thread and the page briefly freezes on "Hard".
- **Or serve the folder** (recommended, matches how GitHub Pages serves it):

  ```sh
  python3 -m http.server 8000
  # then open http://localhost:8000
  ```

## Features

- Full rules: castling, en passant, promotion (with piece picker), check, checkmate, stalemate,
  draws by 50-move rule, threefold repetition and insufficient material
- Click-to-move or drag-and-drop, legal-move hints, last-move and check highlights
- Play as white, black or random; flip the board; undo (takes back your move and the bot's reply)
- Move list in standard algebraic notation, captured pieces and material balance
- Three bot levels: **Easy** (1-ply, very sloppy), **Medium** (3-ply), **Hard** (iterative deepening up to 6-ply, ~3s per move)

## Project layout

```
index.html       page markup
css/style.css    styles (board size and colors are CSS variables at the top)
js/engine.js     rules: move generation, make/unmake, SAN, game status
js/ai.js         bot: negamax + alpha-beta, quiescence search, piece-square tables
js/worker.js     runs the bot in a Web Worker so the UI stays responsive
js/ui.js         rendering and input
tests/           node tests/perft.js  (move generation)   node tests/ai.js  (bot sanity)
```

## Putting it on your GitHub Pages site

Copy this folder (minus `tests/` if you like) into your website repo, e.g. as `chess/`,
and link to `/chess/`. All paths are relative, so it works from any sub-path.
