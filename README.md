# Chaos Chess

Chess, but something is always a little bit wrong.

You play against a bot or a friend in your browser, in regular chess or in one of 17 variants where the board wraps around,
pieces rebel, bishops become popes or you build houses. It's plain HTML, CSS and JavaScript, with no
dependencies and no build step.

Made by [Alyssa Hwang](https://alyssahwang.com). Vibe coded with Claude.

## Play

Clone the repo and serve the folder:

```sh
git clone https://github.com/ahwang16/chaos-chess.git
cd chaos-chess
python3 -m http.server 8000
# open http://localhost:8000
```

You can also just open `index.html`. It works, but browsers don't run Web Workers from `file://`, so the bot
thinks on the main thread and the page can freeze for a moment on Hard.

## Variants

Pick one in the side panel. Changing the variant or any setting starts a new game.

| Variant | What's different |
| --- | --- |
| **Training mode** | Regular chess with a coach who tells you which *type* of piece the best move uses, but not which one or where. |
| **Standard** | Regular chess. |
| **Wrap-around** | The board is a donut: pieces leave one edge and come back on the opposite one. |
| **Flip-flop** | Every few moves you and the bot swap sides. |
| **Rotating** | Every few moves the whole board shifts one file over, and the h-file wraps around to become the a-file. |
| **Switcheroo** | Before each move, the moving side's pieces swap types at random. |
| **Monopoly** | Instead of moving, trade some of your pieces to get a captured one back. |
| **Kirby** | A piece that captures becomes the piece it captured. |
| **Demotion** | Any piece that reaches the far rank turns into a pawn, and that pawn can step backwards. |
| **Ca-chess** | Build houses that protect the piece inside, or destroy the other side's. Optional *house arrest*. |
| **Vatican** | Bishops are popes and can jump over their own pieces. |
| **Vatican't** | Bishops can't capture. |
| **Frontier** | Pawns start behind the other pieces. |
| **Behind enemy lines** | Each side's back rank starts behind the other side's pawns. |
| **Smuggle** | First king to reach the far side wins. |
| **Scatter start** | Every piece starts on its usual square, but its color is random. |
| **Drill sergeant** | Before each move you're told which type of piece to move. |
| **Pikachu mode** | Pieces sometimes refuse to move, or go somewhere else. |

The full rules, including the edge cases (castling, check, notation, what the bot knows), are in
[docs/variants.md](docs/variants.md). There may also be something hidden in there, if you open the right way.

## Features

- Full chess rules: castling, en passant, promotion, check, checkmate, stalemate, and draws by the 50-move rule,
  threefold repetition and insufficient material
- Three bot levels: **Easy** (looks one move ahead, very sloppy), **Medium** (3-ply) and **Hard** (iterative
  deepening up to 6-ply, about 3 seconds a move)
- Click or drag to move, with legal-move hints and last-move and check highlights
- Play as White, Black or random, flip the board, and undo
- Play a friend on the same device: set **opponent** to Friend. On a computer the board turns to face whoever moves next;
  on a phone or tablet it stays put and you sit at either end, with the far player's pieces and status turned to face them
- Move list in algebraic notation, plus captured pieces and the material balance
- 16 color palettes and a dark mode
- The bot runs in a Web Worker, so the page stays responsive while it thinks

## Host it yourself

All paths are relative, so you can copy the folder (without `tests/` and `docs/` if you like) into any static
site, such as a GitHub Pages repo, under any sub-path like `/chess/`.

## Development

There's nothing to install. Edit the files and reload the page.

```
index.html       page markup
css/style.css    styles; board size and colors are CSS variables at the top
js/engine.js     rules for every variant: move generation, make/unmake, notation, game status
js/ai.js         bot: negamax with alpha-beta, quiescence search, piece-square tables
js/worker.js     runs the bot (and the training coach) in a Web Worker
js/schedule.js   timing for flip-flop and rotating: when sides swap or the board shifts
js/palettes.js   color palettes and dark mode
js/ui.js         rendering and input
tests/           one script per variant, plus perft and bot checks
docs/            full variant rules
```

Tests are plain Node scripts with no framework. Run one with `node tests/perft.js`, or all of them:

```sh
for t in tests/*.js; do node "$t" || echo "FAILED: $t"; done
```

`tests/perft.js` checks move generation against known perft counts, so run it after any change to
`js/engine.js`.

### Adding a variant

1. Add an entry to `VARIANTS` in `js/engine.js` with a `name` and a short `description` (the side panel
   shows it), then put the rules in the `Chess` class.
2. If the bot needs to know about the variant, teach it in `js/ai.js`.
3. Add `tests/<variant>.js` and a section in `docs/variants.md`.

## Contributing

Issues and pull requests are welcome, whether it's a bug, a rules question or an idea for a new variant.
Please run the tests before opening a PR.

## License

[MIT](LICENSE) © [Alyssa Hwang](https://alyssahwang.com)
