// Demotion variant: pieces reaching the last rank become pawns that can move backwards.
// Run: node tests/demotion.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const dm = (fen = START_FEN) => new Chess(fen, { variant: 'demotion' });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });
const at = (g, s) => g.board[sqIndex(s)];
const isDemoted = (g, s) => g.demoted[sqIndex(s)];
const targets = (g, s) => g.moves().filter((m) => m.from === sqIndex(s)).map((m) => m.to).sort((a, b) => a - b);
const sqs = (...names) => names.map(sqIndex).sort((a, b) => a - b);
const seeded = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// A rook reaching the last rank becomes a demoted pawn; undo brings it back.
{
  const g = dm('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  const m = mv(g, 'a1a8');
  check('rook on a8 -> pawn', m && at(g, 'a8') === 'P' && m.becomes === 'P', at(g, 'a8'));
  check('marked demoted', isDemoted(g, 'a8'));
  check('SAN shows demotion', m.san === 'Ra8=P', m.san);
  g.undo();
  check('undo restores rook, clears flag', at(g, 'a1') === 'R' && !at(g, 'a8') && !isDemoted(g, 'a8') && !isDemoted(g, 'a1'));
}

// Captures onto the last rank demote too (black, onto rank 1).
{
  const g = dm('4k3/8/8/8/8/8/4K3/R6q b - - 0 1');
  const m = mv(g, 'h1a1');
  check('black queen takes on a1 -> black pawn', at(g, 'a1') === 'p' && isDemoted(g, 'a1') && m.san === 'Qxa1=P', m && m.san);
}

// Pawns reaching the last rank are not promoted, but become demoted pawns.
{
  const g = dm('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  const ms = g.moves().filter((x) => x.from === sqIndex('a7'));
  check('no promotion choices', ms.length === 1 && !ms[0].promotion);
  mv(g, 'a7a8');
  check('pawn on a8 is demoted', at(g, 'a8') === 'P' && isDemoted(g, 'a8'));
  mv(g, 'e8d8');
  check('it can only move back', JSON.stringify(targets(g, 'a8')) === JSON.stringify(sqs('a7')));
}

// Kings are not demoted.
{
  const g = dm('8/4K3/8/8/8/8/8/k7 w - - 0 1');
  const m = mv(g, 'e7e8');
  check('king on e8 stays king', at(g, 'e8') === 'K' && !m.becomes);
}

// Demoted pawns move and capture backwards, one square; ordinary pawns don't.
{
  const g = dm('4k3/8/8/2r1b3/3P4/8/3P4/4K3 w - - 0 1');
  g.demoted[sqIndex('d4')] = true;
  check('demoted pawn: forward, back, and diagonal captures both ways',
    JSON.stringify(targets(g, 'd4')) === JSON.stringify(sqs('d5', 'c5', 'e5', 'd3')), targets(g, 'd4').join(','));
  const plain = targets(g, 'd2');
  check('ordinary pawn moves as usual', JSON.stringify(plain) === JSON.stringify(sqs('d3')), plain.join(','));
  const g2 = dm('4k3/8/8/8/3P4/2n5/8/4K3 w - - 0 1');
  g2.demoted[sqIndex('d4')] = true;
  const m = mv(g2, 'd4c3');
  check('backward capture, flag moves along', m && at(g2, 'c3') === 'P' && isDemoted(g2, 'c3') && !isDemoted(g2, 'd4'));
}

// Backward attacks give check.
{
  const g = dm('8/8/8/8/3P4/4k3/8/K7 b - - 0 1');
  check('ordinary pawn does not attack backwards', !g.inCheck());
  g.demoted[sqIndex('d4')] = true;
  check('demoted pawn attacks backwards', g.inCheck());
}

// A demoted pawn walking back to its 2nd rank can double-step again; back steps don't reset the 50-move count.
{
  const g = dm('4k3/8/8/8/8/3P4/8/4K3 w - - 7 1');
  g.demoted[sqIndex('d3')] = true;
  mv(g, 'd3d2');
  check('back step keeps the 50-move count', g.half === 8, String(g.half));
  mv(g, 'e8e7');
  check('double step from d2', targets(g, 'd2').includes(sqIndex('d4')));
  mv(g, 'd2d1');
  check('can walk onto its own first rank', at(g, 'd1') === 'P' && isDemoted(g, 'd1'));
}

// SAN disambiguates pawns heading to the same square from both sides.
{
  const g = dm('4k3/4P3/8/4P3/8/8/8/4K3 w - - 0 1');
  g.demoted[sqIndex('e7')] = true;
  const m = mv(g, 'e7e6');
  check('back step SAN names the rank', m && m.san === 'e7e6', m && m.san);
}

// Standard variant unaffected.
{
  const s = new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  mv(s, 'a1a8');
  check('standard: rook stays rook', at(s, 'a8') === 'R');
}

// Random games: make/unmake keeps everything, snapshots replay, undo goes back, back-rank pawns are demoted.
{
  let bad = 0, demotions = 0, backs = 0;
  const rng = seeded(11);
  for (let i = 0; i < 40; i++) {
    const g = dm();
    for (let ply = 0; ply < 150 && !g.status().over; ply++) {
      const ms = g.moves();
      const before = g.fen() + g.demoted.join();
      for (const m of ms) { g._make(m); g._unmake(); }
      if (g.fen() + g.demoted.join() !== before) bad++;
      const pref = ms.filter((m) => m.becomes || m.back);
      const m = pref.length && rng() < 0.5 ? pref[Math.floor(rng() * pref.length)] : ms[Math.floor(rng() * ms.length)];
      const r = g.move(m);
      if (r.becomes) demotions++;
      if (r.back) backs++;
      for (let sq = 0; sq < 64; sq++) {
        const p = g.board[sq];
        if ((sq < 8 || sq >= 56) && (p === 'P' || p === 'p') && !g.demoted[sq]) bad++;
        if (g.demoted[sq] && p !== 'P' && p !== 'p') bad++;
      }
    }
    const copy = Chess.fromSnapshot(g.snapshot());
    if (copy.fen() !== g.fen() || copy.demoted.join() !== g.demoted.join()) bad++;
    while (g.undo());
    if (g.fen() !== START_FEN || g.demoted.some(Boolean)) bad++;
  }
  check('random games: unmake, snapshot, undo, flags', bad === 0 && demotions > 30 && backs > 30,
    `${bad} bad, ${demotions} demotions, ${backs} back moves`);
}

// The bot won't throw its queen onto the last rank for nothing.
{
  const g = dm('k7/8/1K6/8/8/8/8/7Q w - - 0 1');
  const m = ChessAI.bestMove(g, 'medium');
  check('bot does not demote its queen', m && (m.to >> 3) !== 0, m && `${m.from}->${m.to}`);
}

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
