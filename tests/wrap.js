// Wrap-around variant: rules checks plus a randomized consistency check
// between move generation and attack detection.
// Run: node tests/wrap.js
const { Chess, START_FEN, sqName, sqIndex, opposite } = require('../js/engine.js');
const { bestMove } = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const wrap = (fen = START_FEN) => new Chess(fen, { variant: 'wrap' });
const play = (g, ...ucis) => ucis.every((u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] }));
const targets = (g, from) => g.moves().filter((m) => m.from === sqIndex(from)).map((m) => sqName(m.to)).sort();

// Start position: nobody is in check (unmoved pieces can't attack backwards).
{
  const g = wrap();
  check('start: white not in check', !g.inCheck());
  play(g, 'a2a3');
  check('start: black not in check', !g.inCheck());
  check('start: 20 moves', wrap().moves().length === 20, String(wrap().moves().length));
}

// The example from the rules: Bf1 reaches a4 through g2 and h3.
{
  const g = wrap();
  play(g, 'g2g3', 'a7a6');
  check('Bf1 wraps to a4', targets(g, 'f1').includes('a4'), targets(g, 'f1').join(' '));
}

// Once the bishop has moved, its backward diagonal is live: Bg2 checks e8 via f1.
{
  const g = wrap();
  play(g, 'g2g3', 'a7a6', 'f1g2');
  check('moved Bg2 checks the king through the back edge', g.inCheck());
}

// Unmoved pieces may not move backwards; moved ones may.
{
  const fresh = targets(wrap('4k3/8/8/8/8/8/8/4K1N1 w - - 0 1'), 'g1'); // Ng1 on its start square
  check('unmoved Ng1 has only forward moves', fresh.join(' ') === 'a2 e2 f3 h3', fresh.join(' '));
  const moved = targets(wrap('4k3/8/8/8/8/8/8/4K2N w - - 0 1'), 'h1'); // Nh1 is not a start square
  check('moved Nh1 can go backwards over the edge', ['f8', 'b8', 'g7', 'a7'].every((s) => moved.includes(s)), moved.join(' '));
}

// Pawns capture across the side edge (and en passant too).
{
  const g = wrap('4k3/8/8/8/8/7p/P7/4K3 w - - 0 1');
  check('a2 pawn captures h3', targets(g, 'a2').includes('h3'), targets(g, 'a2').join(' '));
  const e = wrap('4k3/7p/8/P7/8/8/8/4K3 b - - 0 1');
  play(e, 'h7h5');
  check('a5 pawn captures h6 en passant', targets(e, 'a5').includes('h6'), targets(e, 'a5').join(' '));
  play(e, 'a5h6');
  check('en passant removed h5 pawn', e.board[sqIndex('h5')] === null);
}

// Knight attacks wrap: Na1 (moved) attacks h3 and g2 sideways.
{
  const g = wrap('4k3/8/8/8/8/8/8/N3K3 w - - 0 1');
  const t = targets(g, 'a1');
  check('knight wraps', t.includes('h3') && t.includes('g2'), t.join(' '));
}

// No duplicate moves (two directions reaching the same square).
{
  const g = wrap('4k3/8/8/8/8/8/8/1R2K3 w - - 0 1');
  const t = targets(g, 'b1');
  check('no duplicate targets', new Set(t).size === t.length, t.join(' '));
}

// Randomized: isAttacked must agree with the opponent's pseudo-legal captures
// of the king, and make/unmake must restore everything.
{
  let mismatches = 0, positions = 0, restoreFail = 0;
  for (let game = 0; game < 150; game++) {
    const g = wrap();
    for (let ply = 0; ply < 80; ply++) {
      if (g.status().over) break;
      for (const color of ['w', 'b']) {
        const ksq = g.kingSquare(opposite(color));
        const saved = g.turn;
        g.turn = color;
        const viaMoves = g._pseudoMoves(false).some((m) => m.to === ksq);
        g.turn = saved;
        if (viaMoves !== g.isAttacked(ksq, color)) mismatches++;
      }
      const before = g.positionKey() + g.fen();
      g.perft(2);
      if (g.positionKey() + g.fen() !== before) restoreFail++;
      positions++;
      const ms = g.moves();
      g.move(ms[Math.floor(Math.random() * ms.length)]);
    }
    // Snapshot round-trip.
    const copy = Chess.fromSnapshot(g.snapshot());
    if (copy.positionKey() !== g.positionKey()) restoreFail++;
  }
  check(`attack detection matches move generation (${positions} positions)`, mismatches === 0, `${mismatches} mismatches`);
  check('make/unmake and snapshots restore state', restoreFail === 0, `${restoreFail} failures`);
}

// The bot plays legal moves in this variant and leaves the board intact.
{
  const g = wrap();
  play(g, 'e2e4', 'e7e5');
  const fen = g.fen(), key = g.positionKey();
  const m = bestMove(g, 'medium');
  check('bot returns a legal move', !!g.moves().find((x) => x.from === m.from && x.to === m.to));
  check('bot leaves board intact', g.fen() === fen && g.positionKey() === key);
}

console.log(failed ? `\n${failed} failure(s)` : '\nAll wrap-around checks passed.');
process.exit(failed ? 1 : 0);
