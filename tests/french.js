// French Defense detection (turns on the French theme).
// Run: node tests/french.js
const { Chess, frenchDefense, londonSystem, crabOpening } = require('../js/engine.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}

/** Play SAN moves from the start and return the game's SAN history. */
function play(...sans) {
  const g = new Chess();
  for (const san of sans) {
    const m = g.moves().find((x) => g._sanBase(x, g.moves()) === san);
    if (!m || !g.move(m)) throw new Error(`illegal: ${san}`);
  }
  return g.sanHistory;
}

check('no moves', !frenchDefense([]));
check('1.e4 only', !frenchDefense(play('e4')));
check('1.e4 e6', frenchDefense(play('e4', 'e6')));
check('1.e4 e6 2.d4 d5', frenchDefense(play('e4', 'e6', 'd4', 'd5')));
check('stays on later in the game', frenchDefense(play('e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4', 'e5')));
check('1.e4 e5 is not it', !frenchDefense(play('e4', 'e5')));
check('1.d4 e6 is not it', !frenchDefense(play('d4', 'e6')));
check('e6 on move 2 is not it', !frenchDefense(play('e4', 'c6', 'd4', 'e6')));
check('1.e3 e6 is not it', !frenchDefense(play('e3', 'e6')));
check('e4 on move 2 is not it', !frenchDefense(play('Nf3', 'e6', 'e4', 'd5')));
check('never with the London or the crab',
  ![play('e4', 'e6', 'd4', 'd5', 'Bf4'), play('e4', 'e6', 'a4', 'a5', 'h4')].some((h) => frenchDefense(h) && (londonSystem(h) || crabOpening(h))));

// Undo takes it away again.
{
  const g = new Chess();
  const sq = (s) => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]);
  for (const [from, to] of [['e2', 'e4'], ['e7', 'e6']]) g.move({ from: sq(from), to: sq(to) });
  check('after 1...e6', frenchDefense(g.sanHistory), g.sanHistory.join(' '));
  g.undo();
  check('after undoing e6', !frenchDefense(g.sanHistory), g.sanHistory.join(' '));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
