// Behind enemy lines variant: the back ranks are swapped (pieces behind the other side's pawns).
// Run: node tests/behind.js
const { Chess, START_FEN, BEHIND_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const be = (fen) => new Chess(fen, { variant: 'behind' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const targets = (g, s) => g.moves().filter((m) => m.from === sqIndex(s)).map((m) => m.to);

// Starting position.
{
  const g = be();
  check('default start is the swapped position', g.fen() === BEHIND_FEN, g.fen());
  check('white pieces on the 8th rank', g.board[sqIndex('e8')] === 'K' && g.board[sqIndex('d8')] === 'Q');
  check('black pieces on the 1st rank', g.board[sqIndex('e1')] === 'k' && g.board[sqIndex('a1')] === 'r');
  check('pawns where they usually are', g.board[sqIndex('e2')] === 'P' && g.board[sqIndex('e7')] === 'p');
  check('all castling rights', g.castling === 15);
  check('nobody starts in check', !g.inCheck());
  check('standard still starts normally', new Chess().fen() === START_FEN);
  check('explicit fen wins', be(START_FEN).fen() === START_FEN);
  const ms = g.moves();
  check('no captures at all at the start', ms.every((m) => !m.captured), ms.filter((m) => m.captured).map((m) => g.san(m)).join(' '));
  check('pawns double-step from the 2nd rank', targets(g, 'e2').includes(sqIndex('e4')));
  check('pawns cannot capture backwards onto the pieces behind them', !targets(g, 'e2').includes(sqIndex('d1')));
  const quiet = new Chess(BEHIND_FEN).moves().filter((m) => !m.captured).length;
  check('same quiet opening moves as plain chess from this position', ms.length === quiet, `${ms.length} vs ${quiet}`);
}

// Castling along the rank where the king and rooks start.
{
  const g = be('R3K2R/8/8/8/8/8/8/4k3 w KQ - 0 1');
  const ks = g.moves().find((m) => m.flag === 'K'), qs = g.moves().find((m) => m.flag === 'Q');
  check('O-O: king e8 to g8', ks && ks.to === sqIndex('g8'));
  check('O-O-O: king e8 to c8', qs && qs.to === sqIndex('c8'));
  g.move(ks);
  check('rook lands on f8', g.board[sqIndex('f8')] === 'R' && g.board[sqIndex('h8')] === null && g.board[sqIndex('g8')] === 'K');
  check('SAN is O-O', g.sanHistory[0] === 'O-O');
  check('white loses castling rights', (g.castling & 3) === 0);
  g.undo();
  check('undo restores the rook', g.board[sqIndex('h8')] === 'R' && g.board[sqIndex('e8')] === 'K');
  const b = be('4K3/8/8/8/8/8/8/r3k2r b kq - 0 1');
  check('black O-O-O: king e1 to c1', b.moves().some((m) => m.flag === 'Q' && m.to === sqIndex('c1')));
  check('black O-O: king e1 to g1', b.moves().some((m) => m.flag === 'K' && m.to === sqIndex('g1')));
  const r = be('R3K2R/8/8/8/8/8/8/r3k2r w KQkq - 0 1');
  mv(r, 'h8h5'); mv(r, 'a1a4');
  check('moving the h8 rook clears white O-O', (r.castling & 1) === 0 && (r.castling & 2) === 2);
  check('moving the a1 rook clears black O-O-O', (r.castling & 8) === 0 && (r.castling & 4) === 4);
  const c = be('R3K2R/8/8/8/8/8/8/r3k2r w KQkq - 0 1');
  mv(c, 'a8a1');
  check('capturing the a1 rook clears black O-O-O', (c.castling & 8) === 0);
  const a = be('R3K2R/8/5r2/8/8/8/8/4k3 w KQ - 0 1');
  check('no castling through an attacked f8', !a.moves().some((m) => m.flag === 'K') && a.moves().some((m) => m.flag === 'Q'));
  check('(standard castling still on rank 1)',
    new Chess('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1').moves().some((m) => m.flag === 'K' && m.to === sqIndex('g1')));
}

// Pawns on their starting row can't be captured; once they leave it they can.
{
  const g = be('4k3/3p4/8/8/8/8/8/3QK3 w - - 0 1');
  check('queen cannot take the d7 pawn', !targets(g, 'd1').includes(sqIndex('d7')));
  check('the pawn still blocks the queen', !targets(g, 'd1').includes(sqIndex('d8')));
  const h = be('4k3/8/3p4/8/8/8/8/3QK3 w - - 0 1');
  check('queen can take the pawn once it has moved to d6', targets(h, 'd1').includes(sqIndex('d6')));
  const w = be('4k3/8/8/8/8/8/3P4/3qK3 b - - 0 1');
  check('black cannot take a white pawn on d2', !targets(w, 'd1').includes(sqIndex('d2')));
  const k = be('8/8/8/8/8/8/3P4/2k1K3 b - - 0 1');
  check('a king cannot take a home-row pawn either', !targets(k, 'c1').includes(sqIndex('d2')));
  check('pieces other than pawns on row 7 can be captured', targets(be('4k3/3n4/8/8/8/8/8/3QK3 w - - 0 1'), 'd1').includes(sqIndex('d7')));
  const e = be('4k3/8/8/8/2p5/8/3P4/4K3 w - - 0 1');
  mv(e, 'd2d4');
  check('en passant still works after a double step', e.moves().some((m) => m.flag === 'ep' && m.to === sqIndex('d3')));
  check('captures-only generation obeys the rule too', be('4k3/3p4/8/8/8/8/8/3QK3 w - - 0 1').moves(true).length === 0);
  check('(standard pawns on row 7 can still be captured)', new Chess('4k3/3p4/8/8/8/8/8/3QK3 w - - 0 1').moves().some((m) => m.to === sqIndex('d7')));
}

// Promotion as usual.
{
  const p = be('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  check('white promotes on the 8th rank', p.moves().filter((m) => m.from === sqIndex('a7')).length === 4);
}

// Snapshot round trip, perft make/unmake, bot plays.
{
  const g = be();
  mv(g, 'e2e4'); mv(g, 'e7e5');
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshot keeps variant and start', h.behind && h.fen() === g.fen());
  const before = g.fen();
  const n = g.perft(3);
  check('perft runs and restores', g.fen() === before, `${n} nodes`);
  const f = be();
  const m = ChessAI.bestMove(f, 'medium');
  check('bot finds an opening move', !!m && f.move(m));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
