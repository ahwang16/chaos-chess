// London System detection (turns on the London theme).
// Run: node tests/london.js
const { Chess, londonSystem, crabOpening } = require('../js/engine.js');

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

check('no moves', !londonSystem([]));
check('White d4 only', !londonSystem(play('d4', 'd5')));
check('White d4, Bf4', londonSystem(play('d4', 'd5', 'Bf4')));
check('White d4, Nf3, Bf4', londonSystem(play('d4', 'Nf6', 'Nf3', 'd5', 'Bf4')));
check('stays on later in the game', londonSystem(play('d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3')));
check('Bf4 on move 4 is too late', !londonSystem(play('d4', 'd5', 'Nf3', 'Nf6', 'Nc3', 'e6', 'Bf4')));
check('Bf4 after d3 first is not it', !londonSystem(play('d3', 'd5', 'Bf4')));
check('d4 on move 2 is not it', !londonSystem(play('Nf3', 'd5', 'd4', 'Nf6', 'Bf4')));
check('Black d5, Bf5', londonSystem(play('e4', 'd5', 'Nc3', 'Bf5')));
check('Black d5, Nf6, Bf5', londonSystem(play('c4', 'd5', 'Nf3', 'Nf6', 'g3', 'Bf5')));
check('Black d5 only', !londonSystem(play('e4', 'd5', 'Nc3')));
check('check marks are ignored', londonSystem(['d4', 'e5', 'Bf4+']));
check('both can be on at once (the board shows the crab)', crabOpening(play('d4', 'a5', 'Bf4', 'h5')) && londonSystem(play('d4', 'a5', 'Bf4', 'h5')));

// Undo takes it away again.
{
  const g = new Chess();
  const sq = (s) => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]);
  for (const [from, to] of [['d2', 'd4'], ['d7', 'd5'], ['c1', 'f4']]) g.move({ from: sq(from), to: sq(to) });
  check('after 2. Bf4', londonSystem(g.sanHistory), g.sanHistory.join(' '));
  g.undo();
  check('after undoing Bf4', !londonSystem(g.sanHistory), g.sanHistory.join(' '));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
