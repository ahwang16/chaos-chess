// Bot sanity checks: finds mates, grabs free material, leaves the board intact.
// Run: node tests/ai.js
const { Chess, sqName } = require('../js/engine.js');
const { bestMove } = require('../js/ai.js');

let failed = 0;
function check(name, fen, level, accept) {
  const g = new Chess(fen);
  const t0 = Date.now();
  const m = bestMove(g, level);
  const ms = Date.now() - t0;
  const uci = sqName(m.from) + sqName(m.to) + (m.promotion || '');
  const restored = g.fen() === fen;
  const ok = restored && accept(m, g);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} [${level}]: ${uci} in ${ms}ms${restored ? '' : ' (board not restored!)'}`);
}

const givesMate = (m, g) => {
  g.move(m);
  const mate = g.status().reason === 'checkmate';
  g.undo();
  return mate;
};
const is = (uci) => (m) => sqName(m.from) + sqName(m.to) + (m.promotion || '') === uci;

for (const level of ['medium', 'hard']) {
  check('back-rank mate in 1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', level, givesMate);
  check('black queen mate in 1', '8/8/8/8/8/6k1/4q3/7K b - - 0 1', level, givesMate);
  check('win the queen', 'rnb1kbnr/pppp1ppp/8/4p3/3qP3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1', level, is('f3d4'));
  check('promote', '8/4P1k1/8/8/8/8/8/K7 w - - 0 1', level, is('e7e8q'));
}

// Regression: randomness must only pick among near-equal moves (d4 / Rh7 here,
// everything else is 75+ centipawns worse). Fractional noise once broke this.
{
  const fen = 'r3k2r/1pp3pp/p2q1p2/2bPp1P1/4Q3/2NPB3/PP3P2/n2K1B1R w kq - 6 16';
  const seen = new Set();
  for (let i = 0; i < 25; i++) {
    const m = bestMove(new Chess(fen), 'medium');
    seen.add(sqName(m.from) + sqName(m.to));
  }
  const ok = [...seen].every((u) => u === 'd3d4' || u === 'h1h7');
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} noise stays within margin [medium]: ${[...seen].join(', ')}`);
}

for (const level of ['easy', 'medium', 'hard']) {
  const g = new Chess();
  const t0 = Date.now();
  bestMove(g, level);
  console.log(`info opening move [${level}] took ${Date.now() - t0}ms`);
}

console.log(failed ? `\n${failed} failure(s)` : '\nAll AI checks passed.');
process.exit(failed ? 1 : 0);
