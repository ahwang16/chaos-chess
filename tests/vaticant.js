// Vatican't variant: bishops can't capture (so they don't attack or give check).
// Run: node tests/vaticant.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const vat = (fen = START_FEN) => new Chess(fen, { variant: 'vaticant' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const targets = (g, s) => g.moves().filter((m) => m.from === sqIndex(s)).map((m) => m.to);

// Bishops move to empty squares but never capture; enemy pieces still block them.
{
  const g = vat('4k3/8/5p2/8/3B4/8/8/4K3 w - - 0 1');
  const d4 = targets(g, 'd4');
  check('bishop moves to e5', d4.includes(sqIndex('e5')));
  check('bishop cannot capture f6', !d4.includes(sqIndex('f6')));
  check('f6 pawn still blocks g7, h8', !d4.includes(sqIndex('g7')) && !d4.includes(sqIndex('h8')));
  check('bishop has 10 moves', d4.length === 10, `${d4.length}`);
  check('no bishop captures in captures-only generation',
    g._pseudoMoves(true).every((m) => m.piece !== 'B'));
  check('capture move rejected', !mv(g, 'd4f6'));
  const std = new Chess('4k3/8/5p2/8/3B4/8/8/4K3 w - - 0 1');
  check('(standard bishop captures f6)', std.moves().some((m) => m.from === sqIndex('d4') && m.to === sqIndex('f6')));
}

// Bishops don't give check, so kings can stand on their diagonals.
{
  const g = vat('4k3/8/8/1B6/8/8/8/4K3 b - - 0 1');
  check('bishop on b5 does not check e8', !g.inCheck());
  check('king may step onto bishop diagonal d7', targets(g, 'e8').includes(sqIndex('d7')));
  const x = vat('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1');
  mv(x, 'c1a3');
  check('king may step onto the bishop diagonal f8', targets(x, 'e8').includes(sqIndex('f8')));
  const y = vat('5k2/6B1/8/8/8/8/8/4K3 b - - 0 1');
  check('king next to a bishop is not in check', !y.inCheck());
  check('(standard bishop checks)', new Chess('4k3/8/8/1B6/8/8/8/4K3 b - - 0 1').inCheck());
}

// The king can capture a bishop next to it, and castle across a bishop's diagonal.
{
  const g = vat('4k3/3b4/8/8/8/8/8/4K3 b - - 0 1');
  check('black king cannot take own bishop', !targets(g, 'e8').includes(sqIndex('d7')));
  const h = vat('4k3/8/8/8/8/8/3b4/4K3 w - - 0 1');
  check('white king takes black bishop on d2', targets(h, 'e1').includes(sqIndex('d2')));
  const c = vat('4k3/8/8/8/2b5/8/8/4K2R w K - 0 1');
  check('castling allowed across bishop diagonal', c.moves().some((m) => m.flag === 'K'));
  check('(standard: bishop c4 stops castling)',
    !new Chess('4k3/8/8/8/2b5/8/8/4K2R w K - 0 1').moves().some((m) => m.flag === 'K'));
}

// Bishops still block lines (and can block a check).
{
  const g = vat('4k3/8/8/8/8/8/4r3/B3K3 w - - 0 1');
  check('white in check from rook', g.inCheck());
  const r = vat('4k3/4r3/8/8/8/8/8/1B2K3 w - - 0 1');
  check('bishop can block a rook check on e4', r.inCheck() &&
    r.moves().some((m) => m.from === sqIndex('b1') && m.to === sqIndex('e4')));
}

// Insufficient material: only bishops left can't mate.
{
  check('K+B+B (opposite shades) vs K is a draw', vat('4k3/8/8/8/8/8/8/2BBK3 w - - 0 1').insufficientMaterial());
  check('bishops on both sides is a draw', vat('3bk3/8/8/8/8/8/8/2BBK3 w - - 0 1').insufficientMaterial());
  check('(standard K+B+B is not)', !new Chess('4k3/8/8/8/8/8/8/2BBK3 w - - 0 1').insufficientMaterial());
  check('a rook is enough', !vat('4k3/8/8/8/8/8/8/2BRK3 w - - 0 1').insufficientMaterial());
}

// Snapshot round trip and perft make/unmake.
{
  const g = vat();
  mv(g, 'e2e4'); mv(g, 'd7d5'); mv(g, 'f1b5');
  check('Bb5 is not check', !g.inCheck());
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshot keeps variant', h.vaticant && h.board[sqIndex('b5')] === 'B');
  const p = vat('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5');
  const before = p.fen();
  const n = p.perft(3);
  check('perft runs and restores', p.fen() === before, `${n} nodes`);
}

// Bot: doesn't try to capture with a bishop, and takes free bishops when it can.
{
  const g = vat('4k3/6q1/8/8/8/8/1B6/4K1R1 w - - 0 1');
  const m = ChessAI.bestMove(g, 'medium');
  check('bot takes the queen with the rook, not the bishop', m.from === sqIndex('g1') && m.to === sqIndex('g7'));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
