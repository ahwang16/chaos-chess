// Move-generation correctness check against known perft counts.
// Run: node tests/perft.js
const { Chess, START_FEN } = require('../js/engine.js');

const cases = [
  ['start', START_FEN, [20, 400, 8902, 197281]],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['pos3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['pos4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['pos5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

let failed = 0;
for (const [name, fen, expected] of cases) {
  const g = new Chess(fen);
  expected.forEach((want, i) => {
    const got = g.perft(i + 1);
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} depth ${i + 1}: ${got}${ok ? '' : ` (expected ${want})`}`);
  });
  if (g.fen() !== fen) { failed++; console.log(`FAIL ${name}: board not restored after perft`); }
}
console.log(failed ? `\n${failed} failure(s)` : '\nAll perft checks passed.');
process.exit(failed ? 1 : 0);
