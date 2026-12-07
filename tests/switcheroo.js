// Switcheroo variant: piece-type switches, undo, snapshots.
// Run: node tests/switcheroo.js
const { Chess, START_FEN, sqIndex, colorOf } = require('../js/engine.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const sw = (fen = START_FEN) => new Chess(fen, { variant: 'switcheroo' });
const play = (g, ...ucis) => ucis.every((u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] }));
const multiset = (b, color) => b.filter((p) => p && colorOf(p) === color).sort().join('');
// Seeded RNG so failures are reproducible.
const seeded = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// A switch keeps squares, colors, kings and the mover's set of pieces, leaves
// the other side alone, and puts no pawns on ranks 1/8.
{
  let bad = 0;
  const rng = seeded(1);
  for (let i = 0; i < 500; i++) {
    const g = sw();
    if (i % 2) g.turn = 'b';
    const them = g.turn === 'w' ? 'b' : 'w';
    const before = g.board.slice();
    g.switcheroo(rng);
    const b = g.board;
    for (let sq = 0; sq < 64; sq++) {
      if (!before[sq] !== !b[sq] || (b[sq] && colorOf(b[sq]) !== colorOf(before[sq]))) bad++;
      if ((sq < 8 || sq >= 56) && b[sq] && b[sq].toLowerCase() === 'p') bad++;
    }
    if (b[4] !== 'k' || b[60] !== 'K') bad++;
    for (let sq = 0; sq < 64; sq++) if (before[sq] && colorOf(before[sq]) === them && b[sq] !== before[sq]) bad++;
    if (multiset(b, 'w') !== multiset(before, 'w') || multiset(b, 'b') !== multiset(before, 'b')) bad++;
  }
  check('switch: only the mover\'s types change, same pieces, no back-rank pawns', bad === 0, `${bad} bad`);
}

// Switches actually change something (most of the time).
{
  const g = sw();
  const rng = seeded(7);
  let changed = 0;
  for (let i = 0; i < 20; i++) { const before = g.board.join(); g.switcheroo(rng); if (g.board.join() !== before) changed++; }
  check('switch: changes piece types', changed >= 18, `${changed}/20`);
}

// Undo takes back the move and the switch after it.
{
  const g = sw();
  play(g, 'e2e4');
  g.switcheroo(seeded(3));
  const before = g.fen();
  g.move(g.moves()[0]);
  g.switcheroo(seeded(4));
  g.undo();
  check('undo: move and switch taken back', g.fen() === before, g.fen());
  check('undo: repetition keys in sync', g.keys.length === g.history.length + 1);
}

// Snapshots (used by the worker) replay the switches.
{
  const g = sw();
  const rng = seeded(11);
  for (let i = 0; i < 10; i++) { const ms = g.moves(); g.move(ms[Math.floor(rng() * ms.length)]); g.switcheroo(rng); }
  const copy = Chess.fromSnapshot(JSON.parse(JSON.stringify(g.snapshot())));
  check('snapshot: same position after switches', copy.fen() === g.fen(), copy.fen());
}

// switchTo rejects boards that change the other side's pieces.
{
  const g = sw();
  const b = g.board.slice();
  b[sqIndex('b8')] = 'q';
  let threw = false;
  try { g.switchTo(b); } catch (_) { threw = true; }
  check('switchTo: other side untouched', threw);
}

// En passant still works: the pawn that double-stepped belongs to the side that doesn't switch.
{
  const g = sw('4k3/3p4/8/4P3/8/8/8/4KN2 b - - 0 1');
  play(g, 'd7d5');
  g.switcheroo(seeded(5));
  check('ep: still available after the mover\'s switch', g.board[sqIndex('d5')] === 'p' && g.ep === sqIndex('d6'));
}

// switchTo rejects boards that move pieces or kings around.
{
  const g = sw();
  const b = g.board.slice();
  b[sqIndex('e1')] = 'Q'; b[sqIndex('d1')] = 'K';
  let threw = false;
  try { g.switchTo(b); } catch (_) { threw = true; }
  check('switchTo: kings must stay', threw);
}

// Random games with switches stay consistent: undo restores every position.
{
  let bad = 0;
  const rng = seeded(42);
  for (let game = 0; game < 30; game++) {
    const g = sw();
    const fens = [g.fen()];
    for (let ply = 1; ply <= 60; ply++) {
      const ms = g.moves();
      if (!ms.length) break;
      g.move(ms[Math.floor(rng() * ms.length)]);
      if (ply >= 2 && !g.status().over) g.switcheroo(rng);
      if (g.kingSquare('w') < 0 || g.kingSquare('b') < 0) bad++;
      if (g.keys.length !== g.history.length + 1) bad++;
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

console.log(failed ? `\n${failed} failure(s)` : '\nAll switcheroo checks passed.');
process.exit(failed ? 1 : 0);
