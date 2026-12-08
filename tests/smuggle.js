// Smuggle variant: the first king to reach the far rank wins (Black gets one last move to tie).
// Run: node tests/smuggle.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const sm = (fen) => new Chess(fen, { variant: 'smuggle' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });

// Starts as regular chess.
{
  const g = sm();
  check('normal start', g.fen() === START_FEN);
  check('not over at the start', !g.status().over);
}

// White's king gets across; Black can't follow: White wins at once.
{
  const g = sm('8/4K3/8/8/8/k7/8/8 w - - 0 1');
  mv(g, 'e7e8');
  const s = g.status();
  check('white king across, black too far: white wins', s.over && s.winner === 'w' && s.reason === 'smuggled', JSON.stringify(s));
}

// White's king gets across; Black's king is one step away: Black gets a last move.
{
  const g = sm('8/4K3/8/8/8/8/k7/8 w - - 0 1');
  mv(g, 'e7e8');
  check('black gets a last chance', !g.status().over && g.lastChance());
  const d = sm('8/4K3/8/8/8/8/k7/8 w - - 0 1');
  mv(d, 'e7e8'); mv(d, 'a2a1');
  const s = d.status();
  check('black follows: draw', s.over && s.winner === null && s.reason === 'both kings getting across', JSON.stringify(s));
  const w = sm('8/4K3/8/8/8/8/k7/8 w - - 0 1');
  mv(w, 'e7e8'); mv(w, 'a2a3');
  check('black misses: white wins', w.status().winner === 'w');
}

// Last chance only counts if the step is legal (a1, b1 covered by a rook on the 1st rank).
{
  const g = sm('8/4K3/8/8/8/8/k7/7R w - - 0 1');
  mv(g, 'e7e8');
  check('blocked last step: white wins right away', g.status().winner === 'w' && !g.lastChance());
}

// Black's king gets across first: Black wins.
{
  const g = sm('8/8/8/8/K7/8/4k3/8 b - - 0 1');
  mv(g, 'e2e1');
  const s = g.status();
  check('black king across: black wins', s.over && s.winner === 'b' && s.reason === 'smuggled');
}

// Bare kings still race (no insufficient-material draw).
{
  const g = sm('8/8/8/3k4/3K4/8/8/8 w - - 0 1');
  check('bare kings: game goes on', !g.status().over);
}

// Checkmate still wins; other variants are unaffected.
{
  const g = sm();
  mv(g, 'f2f3'); mv(g, 'e7e5'); mv(g, 'g2g4'); mv(g, 'd8h4');
  check('checkmate still wins', g.status().reason === 'checkmate' && g.status().winner === 'b');
  const plain = new Chess('4K3/8/8/8/8/8/p7/k7 b - - 0 1');
  check('standard: king on the far rank means nothing', !plain.status().over);
}

// The bot walks across when it can, and takes the draw on its last move.
{
  const g = sm('8/4K3/8/8/8/8/8/k7 w - - 0 1');
  const m = ChessAI.bestMove(g, 'medium');
  check('bot steps across to win', m && m.to < 8, m && JSON.stringify(m));
  const h = sm('8/4K3/8/8/8/8/k7/8 w - - 0 1');
  mv(h, 'e7e8');
  const r = ChessAI.bestMove(h, 'medium');
  check('bot takes the draw on its last move', r && r.to >= 56, r && JSON.stringify(r));
  // Black's king is close; White should stop it rather than race (it's two steps behind).
  const k = sm('4k3/8/8/8/8/8/3K4/8 b - - 0 1');
  const b = ChessAI.bestMove(k, 'medium');
  check('bot finds a move from a race position', !!b && k.move(b));
}

// Snapshot keeps the variant; bot plays an opening move.
{
  const g = sm();
  mv(g, 'e2e4');
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshot keeps variant', h.smuggle && h.fen() === g.fen());
  const f = sm();
  const m = ChessAI.bestMove(f, 'medium');
  check('bot finds an opening move', !!m && f.move(m));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
