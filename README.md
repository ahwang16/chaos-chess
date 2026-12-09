# Chaos Chess

A small, dependency-free chess game with variants: you against a bot, in the browser.
Plain HTML/CSS/JavaScript with no build step, so it can be dropped into any static site (e.g. GitHub Pages).

## Play locally

Either:

- **Double-click `index.html`**: works, but browsers block Web Workers on `file://`, so the bot thinks on the main thread and the page briefly freezes on "Hard".
- **Or serve the folder** (recommended, matches how GitHub Pages serves it):

  ```sh
  python3 -m http.server 8000
  # then open http://localhost:8000
  ```

## Variants

- **Training mode**: classical chess with a tutor, to help you learn to play well. On each of your turns a coach
  works out the best move (searching deeper than the Hard bot, with no randomness) and tells you only which
  *type* of piece to move: "the best move is a knight move". It doesn't say which knight or where it goes,
  so you still have to find it. The coach runs in its own Web Worker, so it never slows down the bot.
  Opened from `file://` (no workers), it thinks less, to avoid freezing the page.
- **Standard**: regular chess.
- **Wrap-around**: the board wraps around like a donut. Pieces can leave one edge and come back on the
  opposite one, left/right *and* top/bottom (a bishop on f1 can reach a4 through g2 and h3).
  A piece cannot move or attack backwards until it has moved once. Without that rule, both kings
  would start in check through their own back rank. Pawns wrap only sideways, when capturing
  (en passant too). Castling works as usual.
- **Flip-flop**: regular rules, but every few moves you and the bot swap sides: you take over its
  pieces and it takes over yours. Choose a fixed interval (every *N* full moves, default 3) or a
  random one (1 to 5 moves, re-rolled after each switch). Sides switch after Black's move, so whoever
  just played Black moves again right away as White. The panel counts down to the next switch, the
  board turns around so your pieces stay at the bottom, and the move list marks each switch with ⇄.
  The bot knows when a switch is coming: on its last move before one, it plays for the side it is
  about to take over (unless it can win on the spot). You can do the same.
- **Rotating**: regular rules, but every few moves the whole board shifts by one, carrying the pieces
  along: the h-file wraps around to become the new a-file (everything else moves one file right).
  Pick the timing: every *N* full moves (default 3) or randomly (1 to 5 moves,
  re-rolled after each shift). Shifts happen after Black's move and are animated. A shift cancels
  castling rights and en passant. A shift can leave
  the player who just moved in check: kings are never captured, so the other player moves as usual
  and the checked player must then get out of check (or is mated). A shift can also give check or
  mate by itself. The bot looks at the position after the shift when choosing its last move before one.
- **Switcheroo**: starts as standard chess, but once both sides have made their first move, the pieces
  of the side about to move switch types right before each move (first before White's second move). Every piece stays on its square, but your
  pieces other than the king are shuffled: a rook may become a knight, a pawn a queen. You keep the same
  set of pieces (so the material balance never changes), the other side's pieces stay as they are, and
  pawns never land on the 1st or 8th rank. Changed pieces spin as they switch. Castling needs a rook on
  the corner as usual. A switch can leave the side that just moved in check: kings are never captured,
  so the switched side moves as usual and the checked side must then get out of check. The bot
  sees its own switched pieces before choosing its move, but can't predict later switches.
- **Monopoly**: regular chess, plus trading. On your turn, instead of moving, you can offer some of your
  pieces (not the king) to get back one of your captured pieces: click **Offer a trade…**, pick the
  piece to bring back, click the pieces you offer on the board, and choose which of their squares it
  comes back on. If the bot accepts, the pieces you offered leave the board (they count as captured, so
  they can be traded back later) and the returning piece takes its square: that is your move. If it
  declines, you move as usual. One offer per turn. A pawn can't come back on the 1st or 8th rank, a
  trade can't leave your king in check (it can give check), and trading a piece for the same kind of
  piece isn't allowed. The bot accepts only trades that its search finds worse for you than your best
  regular move. It can offer you trades too: only ones that look fair on material (it gives at least as
  much as it gets back) but that it calculates are tactically good for it. Accept, or decline and it
  makes a regular move instead. A declined offer isn't repeated. Trades appear in the move list as the
  piece brought back, its square and the pieces given, e.g. `Q@b1(R+N)`. The bot doesn't foresee trades
  further ahead in its search.
- **Kirby**: regular chess, but a piece that captures turns into the type of piece it captured (keeping
  its color): a knight that takes a queen becomes a queen, and a queen that takes a pawn becomes a pawn.
  Kings stay kings, and capturing a piece of the same type changes nothing. A pawn that captures on
  the last rank becomes the piece it took instead of promoting (a quiet promotion works as usual).
  Pieces turned into pawns move like pawns from then on (they always land on ranks 2 to 7, and one on
  its 2nd rank can make a double step). The capturing piece spins into its new form. The move list uses
  normal notation (`Nxd5` even if the knight is now a queen). The bot knows the rule and searches with it.
- **Demotion**: regular chess, but any piece except the king that reaches its last rank (the 8th for
  White, the 1st for Black), by moving or capturing, is demoted to a pawn. Pawns that get there aren't
  promoted. Demoted pawns are marked ↕ and can also move one square backwards, or capture one square
  diagonally backwards (no double step or en passant backwards). One that walks back to its 2nd rank can
  double-step again. Backward steps don't reset the 50-move count. The demoted piece spins into a pawn,
  and the move list marks a demotion with `=P` (e.g. `Rxa8=P`). The bot knows the rule and searches with it.
- **Ca-chess** (Catan chess): regular chess, plus houses. On your turn, instead of moving, you can click **Build a house** and
  pick a square one of your pieces can see (any square it attacks, including squares your own pieces stand
  on, so you can build under a piece you defend), or **Destroy a house** and pick any house one of your pieces
  can see. A piece in a house can't be captured, pieces can't land in the other side's houses, and you can't
  build on the other side's pieces. Houses don't block anything: pieces jump over them (a piece standing in
  one still blocks as usual). Houses also don't protect a king from check, otherwise a king in a house could
  never be mated. With **House arrest** on (off by default), pieces may enter the other side's empty houses
  and you may build houses on the other side's pieces, but a piece in the other side's house is jailed (drawn
  behind bars): it can't move or attack until the house is destroyed, and it can't be captured either.
  Jailing a piece that gives check gets you out of check. The move list writes `⌂e4` for building on e4 and
  `x⌂e4` for destroying the house there. House moves don't reset the 50-move count. The bot builds,
  destroys and jails too.
- **Vatican**: regular chess, but bishops are now popes (marked ✝): they move diagonally as usual but jump
  over pieces of their own side. The other side's pieces still block them (a pope can take the first one in
  its way, as usual). A pope also attacks through its own side's pieces: it gives check through them (only
  one of the checked side's own pieces can block that check), and it can stop castling through a square it
  sees over them. Popes still stay on one square color. The move list keeps the usual `B` (e.g. `Bxf6`). The bot knows popes are
  stronger than bishops and searches with the rule.
- **Vatican't**: regular chess, but bishops (marked ☮) can't capture. They move diagonally as usual, but only
  onto empty squares, and they still block other pieces and can be captured. Since a bishop can't take
  anything, it doesn't attack either: it never gives check, and a king may stand next to it or castle across
  its diagonals. With only bishops left besides the kings, the game is a draw by insufficient material. The
  bot knows bishops are weak here and searches with the rule.
- **Frontier**: regular chess, but the starting rows are flipped: the pawns start on the back rank and the
  knights, bishops, rooks, queen and king stand in front of them (the king on e2/e7). A pawn still on its
  back rank may step one or two squares (en passant works as usual), and pawns promote on the far rank as
  usual. Castling works as usual, but along the 2nd (or 7th) rank where the king and rooks start: O-O takes
  the king to g2 and the rook to f2, O-O-O the king to c2 and the rook to d2.
- **Behind enemy lines**: regular chess, but the back ranks are swapped: each side's knights, bishops, rooks,
  queen and king start on the far side of the board, behind the other side's pawns (White's on the 8th rank,
  Black's on the 1st). Pawns start and move as usual, so they can't capture the pieces behind them, and
  promote on the far rank as usual. A pawn still on its starting row (the 2nd for White, the 7th for Black)
  can't be captured, so neither side can just eat the other's pawns at the start; once a pawn moves off
  that row it can be captured as usual (en passant too). Castling works as usual, along the rank where the king and rooks start:
  White's O-O takes the king to g8 and the rook to f8, Black's O-O-O the king to c1 and the rook to d1. The
  bot knows its king is safest back with its own pieces.
- **Smuggle** (name TBD): regular chess, plus a race: the first king to make it to the far side of the board
  wins (White's king to the 8th rank, Black's to the 1st). Checkmate still wins too. Since White moves first,
  when White's king gets across Black gets one last move: if Black's king also gets across with it, the game
  is a draw. There's no draw for insufficient material, since two bare kings can still race.
- **Scatter start**: every piece starts on its usual square, but its color is random. Each side gets one king
  (on e1 or e8, either way equally likely) and 15 of the other 30 pieces. Pawns still move toward the far side
  for their color, so a White pawn that starts on the 7th rank is one capture away from promoting. Starts with a
  king in check are rerolled. Castling works if a king and a rook of its color start on their usual squares,
  along whichever back rank that king is on. Every new game gets a new start.
- **Drill sergeant**: regular chess, but before every move a drill sergeant orders the side to move to move a
  particular type of piece (pawn, knight, bishop, rook, queen or king), picked at random among the types that
  have a legal move, each equally likely. You have to obey: only pieces of that type can move, and they glow on
  the board. In check, the order is always a type that can get you out of it, so checkmate and stalemate work as
  usual. Undo keeps the order you had, so you can't take back a move to get a different one. The bot obeys its
  orders too, but can't predict later ones in its search.
- **Pikachu mode**: regular chess, but pieces sometimes rebel (about one move in six, for you and the bot alike).
  Instead of doing what it was told, the piece refuses to move (that side loses its turn), goes to another
  square it could legally reach, or, very rarely, jumps to an empty square no rule allows. A rebel says "no."
  in a speech bubble and pops. A rebellion never leaves the rebel's own king in check, so a piece never refuses
  while its king is in check, and pawns never jump onto the last rank. The move list writes a refusal as `no.`
  and a rule-breaking jump as `e2~b5` (or `Ng1~h5`). Undo re-rolls. The bot plays as if its pieces will listen.

Pick the variant in the side panel. Changing the variant or any game setting starts a new game.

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
js/palettes.js   color palettes and dark mode: sets those CSS variables, remembers the choice
js/engine.js     rules (all variants): move generation, make/unmake, SAN, game status
js/ai.js         bot: negamax + alpha-beta, quiescence search, piece-square tables
js/schedule.js   flip-flop and rotating variants: when the sides swap / the board shifts
js/worker.js     runs the bot in a Web Worker so the UI stays responsive
js/ui.js         rendering and input
tests/           node tests/perft.js  (move generation)   node tests/ai.js  (bot sanity)
                 node tests/wrap.js   (wrap-around variant)
                 node tests/flipflop.js (flip-flop variant)
                 node tests/rotate.js (rotating variant)
                 node tests/switcheroo.js (switcheroo variant)
                 node tests/monopoly.js (monopoly variant)
                 node tests/kirby.js (kirby variant)
                 node tests/demotion.js (demotion variant)
                 node tests/catan.js (catan variant)
                 node tests/vatican.js (vatican variant)
                 node tests/vaticant.js (vatican't variant)
                 node tests/frontier.js (frontier variant)
                 node tests/behind.js (behind enemy lines variant)
                 node tests/smuggle.js (smuggle variant)
                 node tests/drill.js (drill sergeant variant)
                 node tests/scatter.js (scatter start variant)
                 node tests/pikachu.js (pikachu mode variant)
                 node tests/training.js (training variant coach)
```

## Putting it on your GitHub Pages site

Copy this folder (minus `tests/` if you like) into your website repo, e.g. as `chess/`,
and link to `/chess/`. All paths are relative, so it works from any sub-path.
