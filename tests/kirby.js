// Kirby variant: capturers turn into what they capture.
// Run: node tests/kirby.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const kb = (fen = START_FEN) => new Chess(fen, { variant: 'kirby' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const at = (g, s) => g.board[sqIndex(s)];
const seeded = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// A knight taking a queen becomes a queen; undo brings both back.
{
  const g = kb('4k3/8/8/3q4/8/4N3/8/4K3 w - - 0 1');
  const m = mv(g, 'e3d5');
  check('knight takes queen -> queen', m && at(g, 'd5') === 'Q' && m.becomes === 'Q', at(g, 'd5'));
  check('SAN unchanged', m.san === 'Nxd5', m.san);
  g.undo();
  check('undo restores knight and queen', at(g, 'e3') === 'N' && at(g, 'd5') === 'q');
}

// A queen taking a pawn becomes a pawn (black too).
{
  const g = kb('4k3/8/3q4/8/8/8/3P4/4K3 b - - 0 1');
  mv(g, 'd6d2');
  check('black queen takes pawn -> black pawn', at(g, 'd2') === 'p');
  mv(g, 'e1e2');
  const fromD2 = g.moves().filter((x) => x.from === sqIndex('d2'));
  check('which then moves like a pawn (promotes on d1)', fromD2.length === 4 && fromD2.every((x) => x.to === sqIndex('d1') && x.promotion));
}

// Same type: nothing to change. Standard variant: never changes.
{
  const g = kb('4k3/8/8/3r4/8/8/3R4/4K3 w - - 0 1');
  const m = mv(g, 'd2d5');
  check('rook takes rook stays rook', at(g, 'd5') === 'R' && !m.becomes);
  const s = new Chess('4k3/8/8/3q4/8/4N3/8/4K3 w - - 0 1');
  mv(s, 'e3d5');
  check('standard variant unaffected', at(s, 'd5') === 'N');
}

// Kings stay kings.
{
  const g = kb('4k3/8/8/8/8/8/3q4/4K3 w - - 0 1');
  const m = mv(g, 'e1d2');
  check('king takes queen stays king', at(g, 'd2') === 'K' && !m.becomes);
}

// A pawn capturing onto the last rank becomes what it took, no promotion picker.
{
  const g = kb('3rk3/4P3/8/8/8/8/8/4K3 w - - 0 1');
  const caps = g.moves().filter((x) => x.from === sqIndex('e7') && x.to === sqIndex('d8'));
  check('one capture-promotion move, no choices', caps.length === 1 && !caps[0].promotion && caps[0].becomes === 'R');
  const m = mv(g, 'e7d8');
  check('pawn takes rook on d8 -> rook, with check', at(g, 'd8') === 'R' && m.san === 'exd8+', m && m.san);
  const g2 = kb('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  check('quiet promotion still has 4 choices', g2.moves().filter((x) => x.from === sqIndex('a7')).length === 4);
}

// The transformed piece gives check by its new type.
{
  const g = kb('8/4k3/8/8/1q6/2P5/8/4K3 w - - 0 1');
  const m = mv(g, 'c3b4');
  check('pawn becomes queen and checks', at(g, 'b4') === 'Q' && m.san.endsWith('+'), m.san);
}

// Random games: make/unmake keeps the position, snapshots replay, pawns stay off ranks 1/8.
{
  let bad = 0, morphs = 0;
  const rng = seeded(7);
  for (let i = 0; i < 40; i++) {
    const g = kb();
    for (let ply = 0; ply < 120 && !g.status().over; ply++) {
      const ms = g.moves();
      const before = g.fen();
      for (const m of ms) { g._make(m); g._unmake(); }
      if (g.fen() !== before) bad++;
      const caps = ms.filter((m) => m.captured);
      const m = caps.length && rng() < 0.7 ? caps[Math.floor(rng() * caps.length)] : ms[Math.floor(rng() * ms.length)];
      const r = g.move(m);
      if (r.becomes) morphs++;
      for (let c = 0; c < 8; c++) {
        if (g.board[c] === 'P' || g.board[c] === 'p' || g.board[56 + c] === 'P' || g.board[56 + c] === 'p') bad++;
      }
    }
    const copy = Chess.fromSnapshot(g.snapshot());
    if (copy.fen() !== g.fen()) bad++;
    while (g.undo());
    if (g.fen() !== START_FEN) bad++;
  }
  check('random games: unmake, snapshot, undo, no back-rank pawns', bad === 0 && morphs > 50, `${bad} bad, ${morphs} morphs`);
}

// The bot grabs a queen with a pawn (it becomes a queen) rather than with the queen.
{
  const g = kb('4k3/8/8/3q4/2P1Q3/8/8/4K3 w - - 0 1');
  const m = ChessAI.bestMove(g, 'medium');
  check('bot takes with the pawn', m && m.from === sqIndex('c4') && m.to === sqIndex('d5'), m && `${m.from}->${m.to}`);
}

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
