// Monopoly variant: barters, the captured pool, undo, snapshots, the bot's choices.
// Run: node tests/monopoly.js
const { Chess, sqIndex, barterKey } = require('../js/engine.js');
const AI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const mono = (fen) => new Chess(fen, { variant: 'monopoly' });
const play = (g, ...ucis) => ucis.every((u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] }));
const sq = sqIndex;
const pool = (g, c) => g.offBoard(c).slice().sort().join('');

// A game where both sides lost something: 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5
// (White lost nothing yet), then 4. Bb5+ c6 5. Bxc6+ bxc6: White lost a bishop, Black two pawns.
function opened() {
  const g = mono();
  play(g, 'e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5', 'f1b5', 'c7c6', 'b5c6', 'b7c6');
  return g;
}

// The captured pool follows captures.
{
  const g = opened();
  check('pool: captured pieces', pool(g, 'w') === 'BP' && pool(g, 'b') === 'pp', `${pool(g, 'w')} / ${pool(g, 'b')}`);
}

// A barter: the pieces given leave, the piece comes back on one of their squares, the turn passes.
{
  const g = opened();
  const r = g.barter({ piece: 'b', give: [sq('a2'), sq('b2')], to: sq('b2') });
  check('barter: accepted as a move', !!r && r.san === 'B@b2(P+P)', r && r.san);
  check('barter: board', g.board[sq('b2')] === 'B' && !g.board[sq('a2')] && g.turn === 'b' && g.half === 0);
  check('barter: pool updated', pool(g, 'w') === 'PPP', pool(g, 'w'));
  check('barter: last move', g.lastMove().to === sq('b2') && g.lastMove().from === -1);
  g.undo();
  check('barter: undo', g.fen() === opened().fen() && pool(g, 'w') === 'BP' && g.keys.length === g.history.length + 1);
}

// Pieces given away can be bartered back later.
{
  const g = opened();
  g.barter({ piece: 'b', give: [sq('a2'), sq('b2')], to: sq('b2') });
  play(g, 'g8f6');
  const r = g.barter({ piece: 'p', give: [sq('b2')], to: sq('b2') });
  check('barter: given pieces can come back', !!r && g.board[sq('b2')] === 'P' && pool(g, 'w') === 'BPP', pool(g, 'w'));
}

// Rules a barter must follow.
{
  const g = opened();
  const err = (t) => g.barterError(t);
  check('rule: piece must be captured', !!err({ piece: 'q', give: [sq('d1')], to: sq('d1') }) &&
    !!err({ piece: 'n', give: [sq('a1')], to: sq('a1') }));
  check('rule: not the king', !!err({ piece: 'b', give: [sq('e1')], to: sq('e1') }));
  check('rule: only own pieces', !!err({ piece: 'b', give: [sq('a7')], to: sq('a7') }) &&
    !!err({ piece: 'b', give: [sq('e4')], to: sq('e4') }));
  check('rule: lands on a given square', !!err({ piece: 'b', give: [sq('a2')], to: sq('b2') }));
  check('rule: no pawns on the back rank', !!err({ piece: 'p', give: [sq('a1')], to: sq('a1') }) &&
    !err({ piece: 'p', give: [sq('a1'), sq('a2')], to: sq('a2') }));
  check('rule: not the same piece back', !!err({ piece: 'p', give: [sq('a2')], to: sq('a2') }) &&
    !!err({ piece: 'b', give: [sq('c1')], to: sq('c1') }) && !err({ piece: 'b', give: [sq('c1'), sq('a2')], to: sq('c1') }));
  check('rule: not in other variants', !!new Chess(opened().fen()).barterError({ piece: 'b', give: [sq('a2')], to: sq('a2') }));
  check('rule: nothing to give', !!err({ piece: 'b', give: [], to: null }));
}

// A barter can't expose your own king, but it can give check.
{
  // A black rook on e8; the white knight on e2 shields the king.
  const g = mono('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1');
  g.history.push({ m: { from: 0, to: 0, piece: 'r', captured: 'Q' } }); // pretend a white queen was captured
  g.keys.push(g.positionKey());
  check('rule: a piece coming back on the shielding square still shields',
    g.barterError({ piece: 'q', give: [sq('e2')], to: sq('e2') }) === null);
  const h = mono('4r1k1/8/8/8/8/8/3PN3/4K3 w - - 0 1');
  h.history.push({ m: { from: 0, to: 0, piece: 'r', captured: 'Q' } });
  check('rule: exposing the king is refused', /check/.test(h.barterError({ piece: 'q', give: [sq('e2'), sq('d2')], to: sq('d2') }) || ''));
  const k = mono('k7/8/8/8/8/8/8/R3K3 w - - 0 1');
  k.history.push({ m: { from: 0, to: 0, piece: 'r', captured: 'Q' } });
  const r = k.barter({ piece: 'q', give: [sq('a1')], to: sq('a1') });
  check('barter: can give check', !!r && r.san === 'Q@a1(R)+', r && r.san);
}

// Snapshots replay barters.
{
  const g = opened();
  g.barter({ piece: 'b', give: [sq('a2'), sq('b2')], to: sq('a2') });
  play(g, 'g8f6');
  const copy = Chess.fromSnapshot(JSON.parse(JSON.stringify(g.snapshot())));
  check('snapshot: same position and pool', copy.fen() === g.fen() && pool(copy, 'w') === pool(g, 'w'));
}

// The bot refuses a barter that is great for the offerer, and accepts a gift.
{
  // White is a queen down; trading a pawn to get the queen back on d2... would be great for White.
  const g = opened();
  g.history.push({ m: { from: 0, to: 0, piece: 'q', captured: 'Q' } }); g.keys.push(g.positionKey());
  g.board[sq('d1')] = null;
  const good = { piece: 'q', give: [sq('d2')], to: sq('d2') };
  check('bot: declines a great deal for you', AI.judgeBarter(g, good, 'hard') === false);
  const gift = { piece: 'p', give: [sq('a1'), sq('h1'), sq('c3')], to: sq('c3') };
  check('bot: accepts a gift', AI.judgeBarter(g, gift, 'hard') === true);
}

// runTask (what the worker runs) answers every request type.
{
  const g = opened();
  const t = AI.runTask(g, { task: 'turn', level: 'easy', options: {}, declined: [] });
  check('runTask: turn gives a move', !!t.move && 'barter' in t);
  const j = AI.runTask(g, { task: 'judge', level: 'easy', barter: { piece: 'b', give: [sq('c1')], to: sq('c1') } });
  check('runTask: judge', typeof j.accept === 'boolean');
}

// The bot offers a barter when it wins on the spot, and its offers are always legal.
{
  // White's king is boxed in on h1. Black (to move, a rook down) gives its bishop a1 and knight c6
  // to bring the rook back on a1: back-rank mate. No regular move mates.
  const g = mono('6k1/5ppp/2n5/8/8/8/6PP/b6K b - - 0 1');
  g.history.push({ m: { from: 0, to: 0, piece: 'Q', captured: 'r' } }); g.keys.push(g.positionKey());
  const b = AI.findBarter(g, 'medium', []);
  check('bot: offers a mating barter', !!b && b.piece === 'r' && b.to === sq('a1'), JSON.stringify(b));
  check('bot: offer is legal', !!b && g.barterError(b) === null);
  const again = b && AI.findBarter(g, 'medium', [barterKey(b)]);
  check('bot: does not repeat a declined offer', !!b && (!again || barterKey(again) !== barterKey(b)));
}

// Random games with barters stay consistent: undo restores every position.
{
  const seeded = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const rng = seeded(9);
  let bad = 0, barters = 0;
  for (let n = 0; n < 30; n++) {
    const g = mono();
    const fens = [g.fen()];
    for (let ply = 0; ply < 80 && !g.status().over; ply++) {
      let done = false;
      const types = [...new Set(g.offBoard(g.turn).map((p) => p.toLowerCase()))];
      if (types.length && rng() < 0.3) {
        const own = [];
        for (let s = 0; s < 64; s++) if (g.board[s] && (g.board[s] < 'a') === (g.turn === 'w') && g.board[s].toLowerCase() !== 'k') own.push(s);
        const give = own.filter(() => rng() < 0.2).slice(0, 3);
        const t = { piece: types[Math.floor(rng() * types.length)], give, to: give[0] };
        if (!g.barterError(t)) { g.barter(t); done = true; barters++; }
      }
      if (!done) { const ms = g.moves(); g.move(ms[Math.floor(rng() * ms.length)]); }
      if (g.kingSquare('w') < 0 || g.kingSquare('b') < 0 || g.keys.length !== g.history.length + 1) bad++;
      fens.push(g.fen());
    }
    while (g.sanHistory.length) { g.undo(); fens.pop(); if (g.fen() !== fens[fens.length - 1]) { bad++; break; } }
  }
  check('random games: undo restores', bad === 0 && barters > 20, `${bad} bad, ${barters} barters`);
}

console.log(failed ? `\n${failed} failure(s)` : '\nAll monopoly checks passed.');
process.exit(failed ? 1 : 0);
