/*
 * Chess bot: iterative-deepening negamax with alpha-beta pruning, quiescence
 * search on captures, MVV-LVA move ordering, and piece-square-table evaluation.
 *
 * ChessAI.bestMove(game, level, options) -> move   (level: 'easy' | 'medium' | 'hard')
 *   options.handOver: the mover is about to take over the other side (flip-flop
 *   variant), so pick the move that is best for the opponent, unless it wins
 *   on the spot.
 *   options.rotate: 'cols' | 'rows' | 'both': the board shifts right after this
 *   move (rotate variant), so judge each move by the position after the shift.
 */
(function (root) {
  'use strict';

  const LEVELS = {
    easy: { depth: 1, timeMs: 400, noise: 180 },  // greedy and sloppy
    medium: { depth: 3, timeMs: 1500, noise: 25 },
    hard: { depth: 6, timeMs: 3000, noise: 4 },
  };

  const MATE = 100000;
  const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

  // Piece-square tables from white's point of view, index 0 = a8.
  // Black pieces read the table mirrored vertically (sq ^ 56).
  const PST = {
    p: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0,
    ],
    n: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50,
    ],
    b: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20,
    ],
    r: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0,
    ],
    q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20,
    ],
  };
  const KING_MID = [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ];
  const KING_END = [
    -50, -40, -30, -20, -20, -30, -40, -50,
    -30, -20, -10, 0, 0, -10, -20, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -30, 0, 0, 0, 0, -30, -30,
    -50, -30, -30, -30, -30, -30, -30, -50,
  ];

  /** Static evaluation in centipawns from the side-to-move's perspective. */
  function evaluate(game) {
    const b = game.board;
    let nonPawn = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (p) {
        const t = p.toLowerCase();
        if (t !== 'p' && t !== 'k') nonPawn += VALUE[t];
      }
    }
    const kingTable = nonPawn <= 2600 ? KING_END : KING_MID;

    let score = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p) continue;
      const white = p < 'a';
      const t = white ? p.toLowerCase() : p;
      const idx = white ? sq : sq ^ 56;
      const v = VALUE[t] + (t === 'k' ? kingTable[idx] : PST[t][idx]);
      score += white ? v : -v;
    }
    return game.turn === 'w' ? score : -score;
  }

  function orderScore(m) {
    let s = 0;
    if (m.captured) s += 10 * VALUE[m.captured.toLowerCase()] - VALUE[m.piece.toLowerCase()] + 1000;
    if (m.promotion) s += VALUE[m.promotion] + 900;
    return s;
  }
  function orderMoves(moves) {
    for (const m of moves) m._o = orderScore(m);
    moves.sort((a, b) => b._o - a._o);
    return moves;
  }

  const TIMEOUT = {};

  function makeSearcher(game, deadline) {
    let nodes = 0;

    function checkTime() {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;
    }

    function quiesce(alpha, beta, qdepth) {
      checkTime();
      const stand = evaluate(game);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (qdepth >= 8) return alpha;
      const caps = orderMoves(game.moves(true));
      for (const m of caps) {
        game._make(m);
        const s = -quiesce(-beta, -alpha, qdepth + 1);
        game._unmake();
        if (s >= beta) return s;
        if (s > alpha) alpha = s;
      }
      return alpha;
    }

    function search(depth, alpha, beta, ply) {
      checkTime();
      if (game.half >= 100) return 0;
      if (depth <= 0) {
        // Don't drop into quiescence while in check: look at all evasions.
        if (!game.inCheck()) return quiesce(alpha, beta, 0);
        depth = 1;
      }
      const moves = game.moves();
      if (!moves.length) return game.inCheck() ? -MATE + ply : 0;
      orderMoves(moves);
      let best = -Infinity;
      for (const m of moves) {
        game._make(m);
        const s = -search(depth - 1, -beta, -alpha, ply + 1);
        game._unmake();
        if (s > best) {
          best = s;
          if (s > alpha) { alpha = s; if (alpha >= beta) break; }
        }
      }
      return best;
    }

    return search;
  }

  /** Exact score of every root move at `depth` (debugging / tuning aid). */
  function analyze(game, depth) {
    const search = makeSearcher(game, Infinity);
    return game.moves().map((m) => {
      game._make(m);
      const score = -search(depth - 1, -Infinity, Infinity, 1);
      game._unmake();
      return { move: m, score };
    }).sort((a, b) => b.score - a.score);
  }

  function bestMove(game, level = 'medium', options = {}) {
    const handOver = !!options.handOver;
    const rotate = options.rotate || null;
    const cfg = LEVELS[level] || LEVELS.medium;
    const rootMoves = orderMoves(game.moves());
    if (!rootMoves.length) return null;
    if (rootMoves.length === 1) return rootMoves[0];

    const rootLen = game.history.length;
    const search = makeSearcher(game, Date.now() + cfg.timeMs);
    // Integer noise keeps the shifted-window arithmetic below exact; with
    // fractional values, (alpha - n) + n can round above alpha and a
    // fail-low move would wrongly look best.
    const noise = new Map(rootMoves.map((m) => [m, Math.floor(Math.random() * (cfg.noise + 1))]));

    let best = rootMoves[0];
    try {
      for (let depth = 1; depth <= cfg.depth; depth++) {
        let alpha = -Infinity, iterBest = null, iterScore = -Infinity;
        for (const m of rootMoves) {
          const n = noise.get(m);
          game._make(m);
          // Window shifted by this move's noise so pruning stays correct.
          let s;
          if (rotate) {
            // The shift only happens if this move doesn't end the game.
            const shift = game.half < 100 && game.moves().length > 0;
            if (shift) game._rotate(rotate);
            s = -search(depth - 1, -Infinity, -(alpha - n), 1) + n;
            if (shift) game._unmake();
          } else if (!handOver) {
            s = -search(depth - 1, -Infinity, -(alpha - n), 1) + n;
          } else if (game.moves().length === 0) {
            // The game ends before the sides swap: mate wins, stalemate draws.
            s = (game.inCheck() ? MATE : 0) + n;
          } else {
            // Score from the opponent's side, which this player is about to take over.
            s = search(depth - 1, alpha - n, Infinity, 1) + n;
          }
          game._unmake();
          if (s > iterScore) { iterScore = s; iterBest = m; }
          if (s > alpha) alpha = s;
        }
        best = iterBest;
        // Search the best move first on the next iteration.
        rootMoves.splice(rootMoves.indexOf(best), 1);
        rootMoves.unshift(best);
        if (iterScore > MATE - 1000) break; // found a forced mate
      }
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      while (game.history.length > rootLen) game._unmake();
    }
    return best;
  }

  const api = { bestMove, analyze, evaluate, LEVELS, VALUE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
