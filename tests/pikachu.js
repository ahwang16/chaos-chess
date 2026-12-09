// Pikachu mode: pieces that refuse, wander, or (rarely) break the rules.
// Run: node tests/pikachu.js
const { Chess, sqIndex: sq } = require('../js/engine.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}

/** An rng that returns these values in turn (then 0.99 forever). */
const seq = (...xs) => () => (xs.length ? xs.shift() : 0.99);
const e2e4 = { from: sq('e2'), to: sq('e4') };

{
  const g = new Chess(null, { variant: 'pikachu' });
  check('obeys when the roll is high', g.rebellion(e2e4, seq(0.5)) === null);
  check('never rebels outside the variant', new Chess().rebellion(e2e4, seq(0)) === null);

  // Refusal: the side loses its turn.
  const no = g.rebellion(e2e4, seq(0, 0.3));
  check('refuses', no && no.pass && no.from === sq('e2'));
  const fen = g.fen().split(' ')[0];
  const played = g.disobey(no);
  check('refusal is recorded as "no."', played && played.san === 'no.' && g.sanHistory[0] === 'no.');
  check('refusal leaves the board alone', g.fen().split(' ')[0] === fen);
  check('refusal passes the turn', g.turn === 'b');
  g.undo();
  check('refusal can be undone', g.turn === 'w' && g.sanHistory.length === 0);
}

{
  // Another legal square: the e-pawn goes to e3 instead of e4.
  const g = new Chess(null, { variant: 'pikachu' });
  const m = g.rebellion(e2e4, seq(0, 0.9, 0));
  check('wanders to another legal square', m && !m.pass && !m.wild && m.from === sq('e2') && m.to === sq('e3'));
  check('the wander is a normal move', g.move(m) && g.sanHistory[0] === 'e3');
}

{
  // Wild: the knight jumps somewhere no rule allows.
  const g = new Chess(null, { variant: 'pikachu' });
  const ask = { from: sq('g1'), to: sq('f3') };
  const m = g.rebellion(ask, seq(0, 0.05, 0.5));
  check('jumps somewhere illegal', m && m.wild && !g.moves().some((x) => x.from === m.from && x.to === m.to));
  const played = g.disobey(m);
  check('the jump lands on an empty square', played && g.board[m.to] === 'N' && !g.board[sq('g1')], played && played.san);
  check('the jump is written with ~', /^Ng1~[a-h][1-8]$/.test(played.san), played.san);
  const snap = Chess.fromSnapshot(g.snapshot());
  check('snapshots replay the jump', snap.fen() === g.fen());
  g.undo();
  check('the jump can be undone', g.board[sq('g1')] === 'N' && g.turn === 'w');
}

{
  // Pawns never jump onto the last rank, and no jump leaves the king in check.
  const g = new Chess('4k3/8/8/8/8/7r/3P4/4K3 w - - 0 1', { variant: 'pikachu' });
  const pawn = g._wildMoves(sq('d2'));
  check('pawns don\'t jump to the 1st or 8th rank', pawn.length && pawn.every((m) => m.to >= 8 && m.to < 56));
  const king = g._wildMoves(sq('e1'));
  check('the king doesn\'t jump into check', king.length > 0 && king.every((m) => m.to >> 3 !== 5 && (m.to & 7) !== 7));
}

{
  // In check: never refuse (the side would stay in check).
  const g = new Chess('4k3/8/8/8/8/8/4q3/R3K3 w - - 0 1', { variant: 'pikachu' });
  const ask = { from: sq('e1'), to: sq('e2') };
  check('in check, the king takes the queen', g.moves().some((m) => m.from === ask.from && m.to === ask.to));
  const r = g.rebellion(ask, seq(0, 0.3));
  check('no refusal in check', !r || !r.pass);
  check('disobey won\'t pass in check', g.disobey({ from: sq('e1'), pass: true }) === null);
}

{
  // A snapshot with a refusal replays (the worker needs this).
  const g = new Chess(null, { variant: 'pikachu' });
  g.disobey({ from: sq('e2'), pass: true });
  g.move({ from: sq('e7'), to: sq('e5') });
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshots replay a refusal', h.fen() === g.fen() && h.sanHistory.join() === 'no.,e5');
}

// Fuzz: random games full of rebellions stay consistent.
{
  let bad = 0;
  for (let n = 0; n < 40; n++) {
    const g = new Chess(null, { variant: 'pikachu' });
    for (let ply = 0; ply < 80 && !g.status().over; ply++) {
      const legal = g.moves();
      const ask = legal[Math.floor(Math.random() * legal.length)];
      const r = g.rebellion(ask, () => Math.random() * 0.4);
      const played = !r ? g.move(ask) : r.pass || r.wild ? g.disobey(r) : g.move(r);
      if (!played) { bad++; break; }
      // Nobody is ever left in check by their own move.
      const mover = g.turn === 'w' ? 'b' : 'w';
      if (g.isAttacked(g.kingSquare(mover), g.turn)) { bad++; break; }
    }
    const fen = g.fen();
    if (Chess.fromSnapshot(g.snapshot()).fen() !== fen) bad++;
    while (g.sanHistory.length) g.undo();
    if (g.fen() !== new Chess().fen()) bad++;
  }
  check('40 rebellious games replay and undo cleanly', bad === 0, `${bad} bad`);
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
