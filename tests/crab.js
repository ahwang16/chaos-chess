// Crab Opening detection (turns on the crab theme).
// Run: node tests/crab.js
const { Chess, crabOpening } = require('../js/engine.js');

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

check('no moves', !crabOpening([]));
check('White a4 only', !crabOpening(play('a4', 'e5')));
check('White a4, h4', crabOpening(play('a4', 'e5', 'h4')));
check('White h4, a4 (either order)', crabOpening(play('h4', 'e5', 'a4')));
check('stays on later in the game', crabOpening(play('a4', 'e5', 'h4', 'Nc6', 'Nf3')));
check('White a3, h3 is not it', !crabOpening(play('a3', 'e5', 'h3')));
check('a4 on move 1, h4 on move 3 is not it', !crabOpening(play('a4', 'e5', 'e3', 'Nc6', 'h4')));
check('Black a5, h5', crabOpening(play('e4', 'a5', 'd4', 'h5')));
check('Black a5 only', !crabOpening(play('e4', 'a5', 'd4')));
check('check marks are ignored', crabOpening(['a4', 'e5', 'h4+']));

// Undo takes it away again.
{
  const g = new Chess();
  for (const [from, to] of [['a2', 'a4'], ['e7', 'e5'], ['h2', 'h4']]) {
    const sq = (s) => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]);
    g.move({ from: sq(from), to: sq(to) });
  }
  check('after 2. h4', crabOpening(g.sanHistory), g.sanHistory.join(' '));
  g.undo();
  check('after undoing h4', !crabOpening(g.sanHistory), g.sanHistory.join(' '));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
