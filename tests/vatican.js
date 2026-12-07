// Vatican variant: bishops are popes and jump over their own side's pieces.
// Run: node tests/vatican.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const vat = (fen = START_FEN) => new Chess(fen, { variant: 'vatican' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const targets = (g, s) => g.moves().filter((m) => m.from === sqIndex(s)).map((m) => m.to);

// From the start, each pope can jump over its own pawns.
{
  const g = vat();
  const c1 = targets(g, 'c1');
  check('pope c1 jumps over pawns', c1.includes(sqIndex('a3')) && c1.includes(sqIndex('h6')), `${c1.length} moves`);
  check('pope c1 has a3, e3, f4, g5, h6', c1.length === 5, `${c1.length}`);
  const std = new Chess();
  check('standard bishop still blocked', std.moves().filter((m) => m.from === sqIndex('c1')).length === 0);
  const f1 = targets(g, 'f1');
  check('pope f1 reaches a6 and h3', f1.includes(sqIndex('a6')) && f1.includes(sqIndex('h3')));
}

// Captures over own pieces; can't land on own pieces; enemy pieces block.
{
  const g = vat('4k3/8/5p2/4P3/3B4/8/8/4K3 w - - 0 1');
  const d4 = targets(g, 'd4');
  check('pope captures f6 over own e5 pawn', d4.includes(sqIndex('f6')));
  check('pope cannot land on own e5 pawn', !d4.includes(sqIndex('e5')));
  check('enemy f6 pawn blocks g7, h8', !d4.includes(sqIndex('g7')) && !d4.includes(sqIndex('h8')));
  const e = vat('4k3/8/8/8/3B4/2p5/8/4K3 w - - 0 1');
  const e4 = targets(e, 'd4');
  check('pope takes c3 but cannot jump it to b2, a1', e4.includes(sqIndex('c3')) &&
    !e4.includes(sqIndex('b2')) && !e4.includes(sqIndex('a1')));
  const m = mv(g, 'd4f6');
  check('capture SAN', m && m.san === 'Bxf6', m && m.san);
  g.undo();
  check('undo restores', g.board[sqIndex('d4')] === 'B' && g.board[sqIndex('f6')] === 'p');
}

// A pope gives check through its own pieces; only the checked side can block it.
{
  const g = vat('4k3/8/2N5/8/B7/8/8/4K3 b - - 0 1');
  check('check through own knight', g.inCheck());
  const blocks = g.moves().filter((m) => m.from !== sqIndex('e8'));
  check('only king moves out of pope check', blocks.length === 0, `${blocks.length}`);
  const r = vat('4k3/r7/8/1B6/8/8/8/4K3 b - - 0 1');
  check('checked side can block a pope check (Rd7)', r.inCheck() &&
    r.moves().some((m) => m.from === sqIndex('a7') && m.to === sqIndex('d7')));
  // A queen on the same diagonal is still blocked.
  const q = vat('4k3/8/2N5/8/Q7/8/8/4K3 b - - 0 1');
  check('queen does not jump', !q.inCheck());
}

// The checked side's own piece in between shields its king (and is pinned).
{
  const g = vat('4k3/3r4/8/1B6/8/8/8/4K3 b - - 0 1');
  check('black rook d7 shields its king', !g.inCheck());
  check('rook d7 is pinned', g.moves().every((m) => m.from !== sqIndex('d7')));
  const h = vat('4k3/3r4/2N5/1B6/8/8/8/4K3 b - - 0 1');
  check('white knight in between does not shield', !h.inCheck() && h.moves().every((m) => m.from !== sqIndex('d7')));
}

// Castling through a square a pope sees over pieces is illegal.
{
  const g = vat('4k3/8/8/8/8/8/5P2/4K2R w K - 0 1');
  check('castling allowed with no pope', g.moves().some((m) => m.flag === 'K'));
  const h = vat('4k3/8/8/b7/8/2p5/8/4K2R w K - 0 1');
  check('pope a5 checks e1 through own c3 pawn', h.inCheck());
  const j = vat('4k3/8/8/b7/8/8/3P4/4K2R w K - 0 1');
  check('white d2 pawn blocks pope a5', !j.inCheck());
  const k = vat('4k3/8/8/8/2b5/3p4/8/4K2R w K - 0 1');
  check('pope c4 covers f1 through own d3 pawn, no castling', !k.moves().some((m) => m.flag === 'K'));
  check('(no castling block in standard)', new Chess('4k3/8/8/8/2b5/3p4/8/4K2R w K - 0 1').moves().some((m) => m.flag === 'K'));
  const l = vat('4k3/8/8/8/2b5/8/4P3/4K2R w K - 0 1');
  check('white e2 pawn blocks pope, castling ok', l.moves().some((m) => m.flag === 'K'));
}

// Snapshot round trip keeps the variant.
{
  const g = vat();
  mv(g, 'e2e4'); mv(g, 'e7e5'); mv(g, 'f1a6');
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshot keeps variant', h.vatican && h.board[sqIndex('a6')] === 'B');
}

// Perft sanity: make/unmake leaves the position unchanged.
{
  const g = vat('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5');
  const before = g.fen();
  const n = g.perft(3);
  check('perft runs and restores', g.fen() === before, `${n} nodes`);
}

// Bot uses popes: takes a hanging queen over a pawn.
{
  const g = vat('4k3/6q1/8/8/3P4/8/1B6/4K3 w - - 0 1');
  const m = ChessAI.bestMove(g, 'medium');
  check('bot jumps over own d4 pawn to take the queen', m.from === sqIndex('b2') && m.to === sqIndex('g7'));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
