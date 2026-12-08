// Scatter start variant: usual starting squares, random colors.
// Run: node tests/scatter.js
const { Chess, START_FEN, scatterFen, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
// Small seeded RNG so failures are reproducible.
function seeded(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}
const START = new Chess(START_FEN).board;

// Many random starts: same squares and types, one king each, 16 pieces each, no check.
{
  let shapeOk = true, countOk = true, checkOk = true, movesOk = true, castleOk = true;
  let kingHigh = 0, mixed = 0;
  const rng = seeded(7);
  for (let n = 0; n < 500; n++) {
    const g = new Chess(null, { variant: 'scatter', rng });
    const b = g.board;
    for (let i = 0; i < 64; i++) {
      if ((b[i] || '').toLowerCase() !== (START[i] || '').toLowerCase()) shapeOk = false;
    }
    const white = b.filter((p) => p && p === p.toUpperCase()).length;
    const kings = b.filter((p) => p === 'K').length + b.filter((p) => p === 'k').length * 10;
    if (white !== 16 || kings !== 11) countOk = false;
    if (g.isAttacked(g.kingSquare('w'), 'b') || g.isAttacked(g.kingSquare('b'), 'w')) checkOk = false;
    if (g.turn !== 'w' || !g.moves().length || g.status().over) movesOk = false;
    if (b[4] === 'K') kingHigh++;
    if (b.slice(0, 16).some((p) => p && p === p.toUpperCase()) && b.slice(48).some((p) => p && p === p.toLowerCase())) mixed++;
    // Castling rights only where the king and a rook of its color are home.
    const f = g.fen().split(' ')[2];
    const wk = g.kingHome.w, bk = g.kingHome.b;
    const want = (b[wk + 3] === 'R' ? 'K' : '') + (b[wk - 4] === 'R' ? 'Q' : '') +
      (b[bk + 3] === 'r' ? 'k' : '') + (b[bk - 4] === 'r' ? 'q' : '');
    if (f !== (want || '-') || b[wk] !== 'K' || b[bk] !== 'k') castleOk = false;
  }
  check('pieces on their usual squares', shapeOk);
  check('16 pieces and one king each', countOk);
  check('no king starts in check', checkOk);
  check('white to move, game on', movesOk);
  check('castling rights match the position', castleOk);
  check('white king sometimes on e8', kingHigh > 150 && kingHigh < 350, `${kingHigh}/500`);
  check('colors really mixed', mixed > 400, `${mixed}/500`);
}

// Different games get different starts.
{
  const fens = new Set();
  for (let n = 0; n < 20; n++) fens.add(new Chess(null, { variant: 'scatter' }).fen());
  check('starts vary', fens.size > 15, `${fens.size}/20`);
  check('scatterFen exported', typeof scatterFen(seeded(3)) === 'string');
}

// Pawns move by color: a white pawn on the 7th captures onto the 8th and promotes.
{
  const g = new Chess('rnbqkbnr/pPpppppp/8/8/8/8/P1PPPPPP/RNBQKBNR w KQkq - 0 1', { variant: 'scatter' });
  const promos = g.moves().filter((m) => m.from === sqIndex('b7') && m.promotion);
  check('white pawn on b7 can capture and promote', promos.length === 8, `${promos.length}`);
}

// White's king on e8 castles along the 8th rank.
{
  const g = new Chess('R3K2R/8/8/8/8/8/8/r3k2r w KQkq - 0 1', { variant: 'scatter' });
  const castles = g.moves().filter((m) => m.flag === 'K' || m.flag === 'Q').map((m) => m.to);
  check('white castles on the 8th rank', castles.includes(sqIndex('g8')) && castles.includes(sqIndex('c8')));
  g.move({ from: sqIndex('e8'), to: sqIndex('g8') });
  check('rook follows', g.board[sqIndex('f8')] === 'R' && g.board[sqIndex('h8')] === null);
  const black = g.moves().filter((m) => m.flag === 'K' || m.flag === 'Q').map((m) => m.to);
  // (Not short: the rook now on f8 covers f1.)
  check('black castles on the 1st rank', black.includes(sqIndex('c1')) && !black.includes(sqIndex('g1')));
  check('white rights gone', !/[KQ]/.test(g.fen().split(' ')[2]));
}

// Snapshots keep the random start; undo goes back to it.
{
  const g = new Chess(null, { variant: 'scatter', rng: seeded(42) });
  const start = g.fen();
  g.move(g.moves()[0]);
  const h = Chess.fromSnapshot(g.snapshot());
  check('snapshot keeps the start', h.startFen === start && h.fen() === g.fen());
  g.undo();
  check('undo returns to the start', g.fen() === start);
}

// The bot plays from scatter starts.
{
  const rng = seeded(11);
  let ok = true;
  for (let n = 0; n < 5; n++) {
    const g = new Chess(null, { variant: 'scatter', rng });
    const m = ChessAI.bestMove(g, 'medium');
    if (!m || !g.move(m)) ok = false;
  }
  check('bot finds legal moves', ok);
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
