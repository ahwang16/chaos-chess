// Training variant: classical chess, and the coach names the type of piece the best move uses, and nothing more.
// Run: node tests/training.js
const { Chess, START_FEN } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
const hintOf = (fen, options = {}) => {
  const g = new Chess(fen, { variant: 'training' });
  const before = g.fen();
  const h = ChessAI.hint(g, options);
  if (g.fen() !== before) check(`board restored (${fen})`, false);
  return h;
};

// Classical rules.
{
  const g = new Chess(null, { variant: 'training' });
  check('training variant exists', g.variant === 'training');
  check('standard start', g.fen() === START_FEN && g.moves().length === 20);
}

// Only the piece type is given away: no squares.
{
  const h = hintOf('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'); // Ra8#
  check('back-rank mate: a rook move', h && h.piece === 'r', JSON.stringify(h));
  check('hint holds no squares', h && Object.keys(h).join() === 'piece', JSON.stringify(h));
}
check('black queen mate: a queen move', hintOf('8/8/8/8/8/6k1/4q3/7K b - - 0 1').piece === 'q');
check('win the queen: a knight move',
  hintOf('rnb1kbnr/pppp1ppp/8/4p3/3qP3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1').piece === 'n');
check('promote to mate: a pawn move', hintOf('k7/2P5/1K6/8/8/8/8/8 w - - 0 1').piece === 'p');
check('only the king can move: a king move', hintOf('7k/8/8/8/8/8/P7/K6r w - - 0 1').piece === 'k');

// No randomness: the same position always gets the same hint (unlike the bot, the coach has no noise).
{
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const seen = new Set();
  for (let i = 0; i < 3; i++) seen.add(ChessAI.hint(new Chess(fen, { variant: 'training' }), {}, 'coachLite').piece);
  check('same position, same hint', seen.size === 1, [...seen].join());
}

// No moves, no hint.
check('mated: no hint', hintOf('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1') === null);

// The coach also follows other variants' rules (drill), and the worker task returns the hint.
{
  const g = new Chess(null, { variant: 'drill', rng: () => 0.99 });
  check('drill: the hint is the ordered type', ChessAI.hint(g, {}, 'coachLite').piece === g.order, g.order);
  const r = ChessAI.runTask(new Chess('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'), { task: 'hint', level: 'coachLite' });
  check('worker task', r.hint && r.hint.piece === 'r', JSON.stringify(r));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
