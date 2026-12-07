// Frontier variant: the starting rows are flipped (pawns behind the pieces).
// Run: node tests/frontier.js
const { Chess, START_FEN, FRONTIER_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const fr = (fen) => new Chess(fen, { variant: 'frontier' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const targets = (g, s) => g.moves().filter((m) => m.from === sqIndex(s)).map((m) => m.to);

// Starting position.
{
  const g = fr();
  check('default start is the flipped position', g.fen() === FRONTIER_FEN, g.fen());
  check('pawns on the back rank', g.board[sqIndex('a1')] === 'P' && g.board[sqIndex('h8')] === 'p');
  check('pieces in front', g.board[sqIndex('e2')] === 'K' && g.board[sqIndex('d7')] === 'q');
  check('all castling rights', g.castling === 15);
  check('standard still starts normally', new Chess().fen() === START_FEN);
  check('explicit fen wins', fr(START_FEN).fen() === START_FEN);
  // Only knights and queen/rook/bishop/king can leave rank 2 at first; pawns are blocked.
  const ms = g.moves();
  check('pawns cannot move at the start', ms.every((m) => m.piece !== 'P'));
  check('same opening moves as plain chess from this position', ms.length === new Chess(FRONTIER_FEN).moves().length, `${ms.length}`);
}

// Pawns step one or two squares from the back rank, with en passant.
{
  const g = fr();
  mv(g, 'e2e3'); mv(g, 'd7d6');
  check('pawn e1 may step to e2', targets(g, 'e1').includes(sqIndex('e2')));
  check('pawn e1 cannot jump over the king on e3', !targets(g, 'e1').includes(sqIndex('e3')));
  const h = fr('4k3/8/8/8/8/8/8/3PK3 w - - 0 1');
  check('pawn d1 may double-step to d3', targets(h, 'd1').includes(sqIndex('d3')));
  const x = fr('4k3/8/8/8/8/8/3n4/3PK3 w - - 0 1');
  check('pawn d1 blocked by a piece on d2', targets(x, 'd1').length === 0);
  const y = fr('4k3/8/8/8/8/8/P7/3PK3 w - - 0 1');
  check('pawn on a2 steps only once', targets(y, 'a2').length === 1);
  const z = fr('4k3/8/8/8/8/2p5/8/3PK3 w - - 0 1');
  mv(z, 'd1d3');
  check('en passant after a double step', z.moves().some((m) => m.flag === 'ep' && m.to === sqIndex('d2')));
  const c = fr('4k3/8/8/8/8/8/2n5/3PK3 w - - 0 1');
  check('back-rank pawn captures diagonally', targets(c, 'd1').includes(sqIndex('c2')));
  const b = fr('3pk3/8/8/8/8/8/8/4K3 b - - 0 1');
  check('black pawn d8 double-steps to d6', targets(b, 'd8').includes(sqIndex('d6')));
}

// Castling along the 2nd/7th rank.
{
  const g = fr('4k3/8/8/8/8/8/R3K2R/8 w KQ - 0 1');
  const ks = g.moves().find((m) => m.flag === 'K'), qs = g.moves().find((m) => m.flag === 'Q');
  check('O-O: king e2 to g2', ks && ks.to === sqIndex('g2'));
  check('O-O-O: king e2 to c2', qs && qs.to === sqIndex('c2'));
  g.move(ks);
  check('rook lands on f2', g.board[sqIndex('f2')] === 'R' && g.board[sqIndex('h2')] === null && g.board[sqIndex('g2')] === 'K');
  check('SAN is O-O', g.sanHistory[0] === 'O-O');
  check('white loses castling rights', (g.castling & 3) === 0);
  g.undo();
  check('undo restores the rook', g.board[sqIndex('h2')] === 'R' && g.board[sqIndex('e2')] === 'K');
  const b = fr('8/r3k2r/8/8/8/8/8/4K3 b kq - 0 1');
  check('black O-O-O: king e7 to c7', b.moves().some((m) => m.flag === 'Q' && m.to === sqIndex('c7')));
  const r = fr();
  mv(r, 'h2h4'); mv(r, 'a7a5');
  check('moving the h2 rook clears white O-O', (r.castling & 1) === 0 && (r.castling & 2) === 2);
  check('moving the a7 rook clears black O-O-O', (r.castling & 8) === 0 && (r.castling & 4) === 4);
  const k = fr('4k3/8/8/8/8/8/R3K2R/8 w KQ - 0 1');
  mv(k, 'e2e3');
  check('moving the king clears both', (k.castling & 3) === 0);
  const a = fr('4k3/8/8/8/8/5r2/R3K2R/8 w KQ - 0 1');
  check('no castling through an attacked f2', !a.moves().some((m) => m.flag === 'K') && a.moves().some((m) => m.flag === 'Q'));
  check('(standard castling still on rank 1)', new Chess().moves().length === 20 &&
    new Chess('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1').moves().some((m) => m.flag === 'K' && m.to === sqIndex('g1')));
}

// A back-rank pawn protects the piece in front of it diagonally, and promotes as usual.
{
  const g = fr('4k3/8/8/8/8/8/3b4/2P1K3 b - - 0 1');
  check('bishop on d2 attacked by pawn c1', g.isAttacked(sqIndex('d2'), 'w'));
  const p = fr('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  check('promotion on the 8th rank', p.moves().filter((m) => m.from === sqIndex('a7')).length === 4);
}

// Snapshot round trip, perft make/unmake, bot plays.
{
  const g = fr();
  mv(g, 'b2c4'); mv(g, 'g7f5');
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshot keeps variant and start', h.frontier && h.fen() === g.fen());
  const before = g.fen();
  const n = g.perft(3);
  check('perft runs and restores', g.fen() === before, `${n} nodes`);
  const f = fr();
  const m = ChessAI.bestMove(f, 'medium');
  check('bot finds an opening move', !!m && f.move(m));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
