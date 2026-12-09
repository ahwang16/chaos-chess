// Catan variant: building and destroying houses, protection, house arrest.
// Run: node tests/catan.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const ca = (fen = START_FEN, houseArrest = false) => new Chess(fen, { variant: 'catan', houseArrest });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const build = (g, s) => g.move({ to: sqIndex(s), house: 'build' });
const destroy = (g, s) => g.move({ to: sqIndex(s), house: 'destroy' });
const houseSqs = (g, kind) => g.moves().filter((m) => m.house === kind).map((m) => m.to).sort((a, b) => a - b);
const targets = (g, s) => g.moves().filter((m) => m.from === sqIndex(s)).map((m) => m.to).sort((a, b) => a - b);
const sqs = (...names) => names.map(sqIndex).sort((a, b) => a - b);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Building: only on squares one of our pieces sees, including our own pieces' squares.
{
  const g = ca('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  // Rook a1 sees the a-file and b1-d1, then e1 (own king); king e1 sees d1, d2, e2, f2, f1.
  const want = sqs('a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'b1', 'c1', 'd1', 'e1', 'd2', 'e2', 'f2', 'f1');
  check('build squares = what our pieces see', same(houseSqs(g, 'build'), want), houseSqs(g, 'build').join(','));
  check('nothing to destroy yet', houseSqs(g, 'destroy').length === 0);
  const m = build(g, 'a5');
  check('build is a move', m && g.houses[sqIndex('a5')] === 'w' && g.turn === 'b' && m.san === '⌂a5', m && m.san);
  g.undo();
  check('undo removes the house', g.houses[sqIndex('a5')] === null && g.turn === 'w');
}

// Building on our own piece protects it; the other side can't capture it or land there.
{
  const g = ca('4k3/8/8/8/3r4/8/3N4/3RK3 w - - 0 1');
  build(g, 'd2'); // rook d1 sees the knight on d2
  check('house on own knight', g.houses[sqIndex('d2')] === 'w' && g.board[sqIndex('d2')] === 'N');
  check('rook d4 cannot take the knight in its house', !targets(g, 'd4').includes(sqIndex('d2')),
    targets(g, 'd4').join(','));
  // Black can't build on white's pieces (no house arrest).
  check('black cannot build on the knight square (already a house)', !houseSqs(g, 'build').includes(sqIndex('d2')));
  check('black cannot build on white pieces', !houseSqs(g, 'build').includes(sqIndex('d1')));
  // A house built on the move just played can't be destroyed yet.
  check('black cannot destroy a house just built', !houseSqs(g, 'destroy').includes(sqIndex('d2')));
  check('destroying it is refused', !destroy(g, 'd2') && g.houses[sqIndex('d2')] === 'w');
  mv(g, 'e8f8');
  mv(g, 'e1f1');
  // A move later the rook on d4 (d3 empty, d2 occupied -> seen) can destroy it.
  check('black can destroy a house it sees', houseSqs(g, 'destroy').includes(sqIndex('d2')));
  const m = destroy(g, 'd2');
  check('destroy SAN', m && m.san === 'x⌂d2' && g.houses[sqIndex('d2')] === null, m && m.san);
  mv(g, 'f1g1');
  check('after destroying, the knight can be taken', targets(g, 'd4').includes(sqIndex('d2')));
}

// Empty houses: pieces can't land in the other side's house, but can pass over it.
{
  const g = ca('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  build(g, 'a5');
  check('black king sees nothing to build on a5', !houseSqs(g, 'build').includes(sqIndex('a5')));
  mv(g, 'e8d8');
  check('own pieces can land in own house', targets(g, 'a1').includes(sqIndex('a5')));
  check('and jump over it', targets(g, 'a1').includes(sqIndex('a8')));
}
{
  const g = ca('r3k3/8/8/8/8/8/8/R3K3 b - - 0 1');
  build(g, 'a5'); // black house in the rook's path
  check('white rook cannot land in black house', !targets(g, 'a1').includes(sqIndex('a5')));
  check('white rook jumps over it', targets(g, 'a1').includes(sqIndex('a6')) && targets(g, 'a1').includes(sqIndex('a8')));
}

// Houses don't shield the king from check.
{
  const g = ca('4k3/8/8/8/8/8/3B4/4K2r w - - 0 1');
  check('in check', g.inCheck());
  check('building on the king does not get out of check',
    !g.moves().some((m) => m.house), g.moves().filter((m) => m.house).map((m) => m.to).join(','));
}

// Pawns see diagonally forward; an en passant capture of a pawn in a house is not allowed.
{
  const g = ca('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  check('pawn sees its diagonals', houseSqs(g, 'build').includes(sqIndex('d3')) && houseSqs(g, 'build').includes(sqIndex('f3')));
  // e3 is only seen by the king; e4 by nothing (a pawn doesn't see straight ahead).
  check('pawn does not see straight ahead', !houseSqs(g, 'build').includes(sqIndex('e4')));
}
{
  const g = ca('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  g.houses[sqIndex('d5')] = 'b';
  check('no en passant on a pawn in a house', !targets(g, 'e5').includes(sqIndex('d6')));
}

// Castling: the rook can't land in the other side's house.
{
  const g = ca('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  g.houses[sqIndex('f1')] = 'b';
  check('no castling into a black house', !targets(g, 'e1').includes(sqIndex('g1')));
  g.houses[sqIndex('f1')] = 'w';
  check('castling through own house is fine', targets(g, 'e1').includes(sqIndex('g1')));
}

// Repetition counts houses.
{
  const g = ca('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  const k0 = g.positionKey();
  build(g, 'a5'); mv(g, 'e8d8');
  destroy(g, 'a5'); mv(g, 'd8e8');
  check('same position again after build + destroy', g.positionKey() === k0);
  build(g, 'a5');
  check('house is part of the key', g.positionKey() !== g.keys[g.keys.length - 3]);
}

// ---- House arrest -----------------------------------------------------------

// Pieces may land in the other side's empty house and are then stuck.
{
  const g = ca('r3k3/8/8/8/8/8/8/R3K3 b - - 0 1', true);
  build(g, 'a5');
  check('arrest: white rook may enter the black house', targets(g, 'a1').includes(sqIndex('a5')));
  mv(g, 'a1a5');
  check('rook is jailed', g.isJailed(sqIndex('a5')));
  mv(g, 'e8d8');
  check('jailed rook has no moves', targets(g, 'a5').length === 0);
  check('jailed rook does not attack', !g.isAttacked(sqIndex('a8'), 'w'));
  check('black cannot capture the jailed rook', (() => { g.move({ from: sqIndex('e1'), to: sqIndex('e2') }); return !targets(g, 'a8').includes(sqIndex('a5')); })());
}

// Building on the other side's pieces jails them; a jail on a checking piece ends the check.
{
  const g = ca('4k3/8/8/8/8/8/3B4/4K2r w - - 0 1', true);
  // Bishop d2 doesn't see h1; nothing else sees it, so no jail is possible.
  check('arrest: no jail without sight', !g.moves().some((m) => m.house));
}
{
  const g = ca('4k3/8/8/8/8/8/6B1/4K2r w - - 0 1', true);
  const jail = g.moves().find((m) => m.house === 'build' && m.to === sqIndex('h1'));
  check('arrest: jailing the checking rook is a legal evasion', !!jail);
  build(g, 'h1');
  check('rook jailed, king no longer in check', g.isJailed(sqIndex('h1')) && !g.isAttacked(sqIndex('e1'), 'b'));
  check('black rook cannot move', targets(g, 'h1').length === 0);
  check('regular mode: cannot build on the rook', !ca('4k3/8/8/8/8/8/6B1/4K2r w - - 0 1').moves().some((m) => m.house));
}

// Destroying the jail frees the piece; destroying is illegal if it exposes our king.
{
  const g = ca('4k3/8/8/8/8/8/6B1/4K2r w - - 0 1', true);
  build(g, 'h1');
  check('black frees its rook only if it sees the house', houseSqs(g, 'destroy').length === 0);
}

// Snapshot round trip keeps houses and the house-arrest setting.
{
  const g = ca(START_FEN, true);
  const ok = mv(g, 'e2e4') && build(g, 'e6') && build(g, 'd3') && mv(g, 'd7d5');
  check('setup moves are legal', !!ok, g.sanHistory.join(' '));
  const r = Chess.fromSnapshot(JSON.parse(JSON.stringify(g.snapshot())));
  check('snapshot round trip', r.houseArrest && r.positionKey() === g.positionKey() && r.sanHistory.join(' ') === g.sanHistory.join(' '),
    r.sanHistory.join(' '));
}

// The bot plays house moves through runTask, and its moves replay.
{
  const g = ca('4k3/8/8/8/3r4/8/3N4/3RK3 w - - 0 1');
  const { move } = ChessAI.runTask(g, { task: 'move', level: 'medium' });
  check('bot returns a playable move', move && !!g.move(move), JSON.stringify(move));
}
{
  // The rook on d8 attacks white's queen; the bishop on e3 sees d4, so white
  // can save the queen with a house instead of moving it.
  const g = ca('3rk3/8/8/8/3Q4/4B3/8/4K3 w - - 0 1');
  check('white can build under its queen', houseSqs(g, 'build').includes(sqIndex('d4')));
  build(g, 'd4');
  check('the rook cannot take it', !targets(g, 'd8').includes(sqIndex('d4')));
  const m = ChessAI.bestMove(g, 'medium');
  check('bot (black) plays a legal non-capture of the queen', m && !(m.to === sqIndex('d4') && m.captured), JSON.stringify(m));
}

// Random games: everything stays consistent through make/unmake.
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let ok = true;
  for (const arrest of [false, true]) {
    for (let game = 0; game < 20 && ok; game++) {
      const g = ca(START_FEN, arrest);
      const keys = [g.positionKey()];
      for (let ply = 0; ply < 80; ply++) {
        const ms = g.moves();
        if (!ms.length) break;
        const m = ms[Math.floor(rnd() * ms.length)];
        if (!g.move(m)) { ok = false; break; }
        keys.push(g.positionKey());
      }
      while (g.sanHistory.length) {
        g.undo(); keys.pop();
        if (g.positionKey() !== keys[keys.length - 1]) { ok = false; break; }
      }
    }
  }
  check('random games undo cleanly', ok);
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
