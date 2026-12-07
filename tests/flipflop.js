// Flip-flop variant: swap schedule and the bot's "hand-over" move choice.
// Run: node tests/flipflop.js
const { Chess, sqName } = require('../js/engine.js');
const { bestMove } = require('../js/ai.js');
const { createSchedule, clampEvery } = require('../js/flipflop.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const uci = (m) => sqName(m.from) + sqName(m.to) + (m.promotion || '');

// Fixed schedule: every 3 full moves = after plies 6, 12, 18...
{
  const s = createSchedule('fixed', 3);
  check('fixed: swap points', s.pointsUpTo(20).join(',') === '6,12,18', s.pointsUpTo(20).join(','));
  check('fixed: swapsBy', s.swapsBy(5) === 0 && s.swapsBy(6) === 1 && s.swapsBy(13) === 2);
  check('fixed: nextSwap', s.nextSwap(0) === 6 && s.nextSwap(6) === 12);
  check('fixed: isSwapPoint', s.isSwapPoint(12) && !s.isSwapPoint(11) && !s.isSwapPoint(13));
  check('fixed: every 1 move', createSchedule('fixed', 1).pointsUpTo(6).join(',') === '2,4,6');
}

// Input clamping.
check('clamp', clampEvery('') === 3 && clampEvery(0) === 3 && clampEvery('4') === 4 && clampEvery(2.7) === 2 && clampEvery(500) === 99);

// Random schedule: gaps are 1-5 full moves, after black's move, and stable once drawn.
{
  let bad = 0;
  const gapsSeen = new Set();
  for (let i = 0; i < 200; i++) {
    const s = createSchedule('random');
    const pts = s.pointsUpTo(200);
    let prev = 0;
    for (const p of pts) {
      const gap = (p - prev) / 2;
      if (p % 2 || gap < 1 || gap > 5) bad++;
      gapsSeen.add(gap);
      prev = p;
    }
    if (s.pointsUpTo(200).join() !== pts.join()) bad++;
  }
  check('random: gaps in 1..5, even plies, stable', bad === 0, `${bad} bad`);
  check('random: all gaps 1..5 occur', [1, 2, 3, 4, 5].every((g) => gapsSeen.has(g)), [...gapsSeen].sort().join(','));
  const seq = [0.0, 0.99, 0.5];
  let k = 0;
  const s = createSchedule('random', 3, () => seq[k++ % seq.length]);
  check('random: uses rng', s.pointsUpTo(18).join(',') === '2,12,18', s.pointsUpTo(18).join(','));
}

// Hand-over: the bot is about to take over the other side, so it should not
// win material for the side it is leaving...
for (const level of ['medium', 'hard']) {
  const fen = 'rnb1kbnr/pppp1ppp/8/4p3/3qP3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1';
  const g = new Chess(fen);
  const m = bestMove(g, level, { handOver: true });
  check(`hand-over: does not take the queen [${level}]`, uci(m) !== 'f3d4', uci(m));
  check(`hand-over: board restored [${level}]`, g.fen() === fen);
}

// ...but a move that ends the game wins before the sides swap.
for (const level of ['easy', 'medium', 'hard']) {
  const g = new Chess('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  const m = bestMove(g, level, { handOver: true });
  check(`hand-over: still plays mate in 1 [${level}]`, uci(m) === 'a1a8', uci(m));
}

// Hand-over leaves the opponent the best position: with a hanging white queen,
// a black bot handing over should leave it hanging rather than threaten more.
{
  const g = new Chess('4k3/8/8/3q4/8/8/8/3QK3 b - - 0 1');
  const m = bestMove(g, 'medium', { handOver: true });
  g.move(m);
  // After the hand-over move, white (the bot's new side) should be able to win the queen.
  const winsQueen = g.moves().some((x) => x.captured === 'q');
  check('hand-over: leaves the queen en prise for its next side', winsQueen, uci(m));
}

console.log(failed ? `\n${failed} failure(s)` : '\nAll flip-flop checks passed.');
process.exit(failed ? 1 : 0);
