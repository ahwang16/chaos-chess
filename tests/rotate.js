// Rotating variant: board shifts, undo, snapshots, and the bot's shift awareness.
// Run: node tests/rotate.js
const { Chess, START_FEN, sqName, sqIndex } = require('../js/engine.js');
const { bestMove } = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const rot = (fen = START_FEN) => new Chess(fen, { variant: 'rotate' });
const play = (g, ...ucis) => ucis.every((u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] }));
const at = (g, name) => g.board[sqIndex(name)];
const uci = (m) => sqName(m.from) + sqName(m.to) + (m.promotion || '');

// Columns: the h-file becomes the a-file, everything else moves one file right.
{
  const g = rot();
  g.rotate('cols');
  check('cols: h1 rook -> a1', at(g, 'a1') === 'R' && at(g, 'b1') === 'R' && at(g, 'f1') === 'K');
  check('cols: h8 rook -> a8', at(g, 'a8') === 'r' && at(g, 'f8') === 'k');
  check('cols: castling and ep cleared', g.fen().split(' ')[2] === '-' && g.ep === -1);
}

// Rows: the 8th rank becomes the 1st, everything else moves one rank up.
{
  const g = rot();
  g.rotate('rows');
  check('rows: black back rank -> rank 1', g.fen().split(' ')[0] === 'pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR/rnbqkbnr', g.fen());
}

// Both at once: h8 -> a1.
{
  const g = rot('7r/8/8/8/8/8/8/K6k w - - 0 1');
  g.rotate('both');
  check('both: h8 -> a1, a1 -> b2, h1 -> a2', at(g, 'a1') === 'r' && at(g, 'b2') === 'K' && at(g, 'a2') === 'k', g.fen());
}

// Pawns shifted onto their last rank become queens (white 7th -> 8th, black 8th -> 1st).
{
  const g = rot('p3k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  g.rotate('rows');
  check('rows: white pawn promotes on rank 8', at(g, 'a8') === 'Q', g.fen());
  check('rows: black pawn promotes on rank 1', at(g, 'a1') === 'q', g.fen());
}

// Undo takes back the move and the shift after it.
{
  const g = rot();
  play(g, 'e2e4', 'd7d5');
  const before = g.fen();
  play(g, 'e4d5');
  g.rotate('both');
  g.undo();
  check('undo: move and shift taken back', g.fen() === before, g.fen());
  check('undo: repetition keys in sync', g.keys.length === g.sanHistory.length + 1);
}

// Snapshots (used by the worker) replay the shifts.
{
  const g = rot();
  play(g, 'e2e4', 'e7e5', 'g1f3', 'b8c6');
  g.rotate('cols');
  play(g, 'f1e2');
  const copy = Chess.fromSnapshot(JSON.parse(JSON.stringify(g.snapshot())));
  check('snapshot: same position after a shift', copy.fen() === g.fen(), copy.fen());
}

// The last move highlight follows the pieces through the shift.
{
  const g = rot();
  play(g, 'e2e4', 'e7e5');
  g.rotate('cols');
  const m = g.lastMove();
  check('lastMove: shifted squares', sqName(m.from) === 'f7' && sqName(m.to) === 'f5', `${sqName(m.from)}${sqName(m.to)}`);
}

// A shift can leave the player who just moved in check: the king can't be
// taken, the other player moves as usual.
{
  const g = rot('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'); // black to move would be in check...
  g.turn = 'w';                                     // ...but it is white's move
  const kingCaptures = g.moves().filter((m) => m.captured === 'k');
  check('kings are never captured', kingCaptures.length === 0 && g.moves().length > 0);
}

// A shift can put the side to move in check.
{
  const g = rot('k5R1/2K5/8/8/8/8/8/8 b - - 0 1');
  g.rotate('cols'); // king -> b8, rook -> h8 (check along rank 8), white king -> d7
  const s = g.status();
  check('shift can give check', s.check, g.fen());
}

// Bot: with a shift coming, it judges moves by the position after the shift.
// Qxh4 wins a knight normally, but after the shift the queen lands on a4,
// next to the rook that came from a4 to b4.
{
  const fen = '4k3/1p6/8/8/r2p3n/8/8/4K2Q w - - 0 1';
  const g = rot(fen);
  const plain = bestMove(g, 'medium');
  check('bot: takes the knight without a shift', uci(plain) === 'h1h4', uci(plain));
  for (const level of ['medium', 'hard']) {
    const m = bestMove(g, level, { rotate: 'cols' });
    check(`bot: avoids Qxh4 before a shift [${level}]`, uci(m) !== 'h1h4', uci(m));
    check(`bot: board restored [${level}]`, g.fen() === fen && g.history.length === 0);
  }
}

// ...and still finds a win, whether the move mates on the spot or the shift
// after it does (here the shift drops the black king next to White's king).
for (const level of ['easy', 'medium', 'hard']) {
  const g = rot('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  const m = bestMove(g, level, { rotate: 'both' });
  g.move(m);
  if (!g.status().over) g.rotate('both');
  const s = g.status();
  check(`bot: wins with a shift coming [${level}]`, s.reason === 'checkmate' && s.winner === 'w', uci(m));
}

// Random games with shifts stay consistent: undo restores every position.
{
  let bad = 0;
  for (let game = 0; game < 30; game++) {
    const g = rot();
    const fens = [g.fen()];
    for (let ply = 1; ply <= 60; ply++) {
      const ms = g.moves();
      if (!ms.length) break;
      g.move(ms[Math.floor(Math.random() * ms.length)]);
      if (ply % 5 === 0 && g.moves().length) g.rotate(['cols', 'rows', 'both'][ply % 3]); // after either side's move
      if (g.kingSquare('w') < 0 || g.kingSquare('b') < 0) bad++;
      fens.push(g.fen());
    }
    while (g.sanHistory.length) {
      g.undo();
      fens.pop();
      if (g.fen() !== fens[fens.length - 1]) { bad++; break; }
    }
  }
  check('random games: kings survive, undo restores', bad === 0, `${bad} bad`);
}

console.log(failed ? `\n${failed} failure(s)` : '\nAll rotating checks passed.');
process.exit(failed ? 1 : 0);
