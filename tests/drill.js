// Drill sergeant variant: before each move a random piece type is ordered, and only that type may move.
// Run: node tests/drill.js
const { Chess, START_FEN, sqIndex } = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}
// A seeded rng, so failures can be reproduced.
function seeded(seed) {
  return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
}
const dr = (fen, rng = seeded(1)) => new Chess(fen, { variant: 'drill', rng });
const mv = (g, u) => g.move({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] });

// Starts as regular chess, with an order for White's first move: a pawn or a knight.
{
  const g = dr();
  check('normal start', g.fen() === START_FEN);
  check('first order is pawn or knight', g.order === 'p' || g.order === 'n', g.order);
  check('only ordered pieces move', g.moves().length > 0 && g.moves().every((m) => m.piece.toLowerCase() === g.order));
}

// Both orders turn up at the start, and each comes about half the time.
{
  const seen = { p: 0, n: 0 };
  const rng = seeded(7);
  for (let i = 0; i < 400; i++) seen[dr(null, rng).order]++;
  check('start orders are random', seen.p > 150 && seen.n > 150, JSON.stringify(seen));
}

// Disobeying is illegal; obeying works and gives a new order.
{
  const g = dr(null, () => 0.99); // the last movable type: knight
  check('order is knight', g.order === 'n', g.order);
  check('pawn move refused', mv(g, 'e2e4') === null);
  check('knight move allowed', !!mv(g, 'g1f3'));
  check('black gets an order', g.order === 'p' || g.order === 'n');
}

// Only types with a legal move are ordered: here only the king can move.
{
  const g = dr('7k/8/8/8/8/8/P7/K6r w - - 0 1'); // only Kb2 gets out of the rook's check
  check('in check: order can get out', g.order === 'k' && g.moves().length > 0, g.order);
}
{
  // Pawn blocked, bishop can move: never ordered a pawn.
  for (let i = 0; i < 20; i++) {
    const g = dr('7k/8/8/8/8/p7/P7/KB6 w - - 0 1', seeded(i + 3));
    if (g.order === 'p') { check('blocked pawn never ordered', false); break; }
    if (i === 19) check('blocked pawn never ordered', true);
  }
}

// Checkmate and stalemate as usual.
{
  const h = dr();
  for (const [order, u] of [['p', 'f2f3'], ['p', 'e7e5'], ['p', 'g2g4'], ['q', 'd8h4']]) {
    h.orders[h.sanHistory.length] = order; // as if the sergeant had said so
    if (!mv(h, u)) check(`play ${u}`, false);
  }
  check('checkmate still wins', h.status().reason === 'checkmate' && h.status().winner === 'b');
  check('no order once mated', h.order === null);
  const s = dr('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  check('stalemate as usual', s.status().reason === 'stalemate' && s.order === null);
}

// Undo keeps the order (no re-rolling), snapshot keeps the orders.
{
  const g = dr(null, seeded(42));
  const first = g.order;
  const m = g.moves()[0];
  g.move(m);
  const second = g.order;
  g.undo();
  check('undo keeps the order', g.order === first);
  g.move(m);
  const snap = g.snapshot();
  const h = Chess.fromSnapshot(snap);
  check('snapshot keeps orders', h.drill && h.order === g.order && h.fen() === g.fen(), `${h.order} ${g.order} ${second}`);
}

// Search isn't restricted below the root (moves() deep in a search is unfiltered).
{
  const g = dr(null, () => 0.99);
  const m = g.moves()[0];
  g._make(m);
  const all = g.moves();
  g._unmake();
  check('search sees all replies', all.length === 20, String(all.length));
}

// The bot obeys its orders.
{
  const rng = seeded(5);
  const g = dr(null, rng);
  let ok = true;
  for (let i = 0; i < 12 && !g.status().over; i++) {
    const order = g.order;
    const m = ChessAI.bestMove(g, 'medium');
    if (!m || m.piece.toLowerCase() !== order || !g.move(m)) { ok = false; break; }
  }
  check('bot obeys orders for 12 plies', ok);
  const k = dr('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  k.orders[0] = 'r';
  const b = ChessAI.bestMove(k, 'medium');
  check('bot finds mate with the ordered rook', b && b.to === sqIndex('a8'), b && JSON.stringify(b));
}

// Other variants are unaffected.
{
  const g = new Chess();
  check('standard: no order', g.order === null && g.moves().length === 20);
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
