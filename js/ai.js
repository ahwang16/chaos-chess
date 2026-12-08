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
 * ChessAI.judgeBarter(game, barter, level) -> bool: does the bot, as the side
 *   NOT to move, accept the barter the side to move offers (monopoly variant)?
 * ChessAI.findBarter(game, level, declined) -> barter | null: a barter the side
 *   to move would like to offer (monopoly variant), if any.
 * ChessAI.hint(game, options, level) -> { piece } | { house } | null: training
 *   variant: the type of piece ('p', 'n', ... 'k') the best move for the side to
 *   move uses, or the house move ('build' | 'destroy') in catan; never which
 *   piece or where it goes. Takes the same options as bestMove.
 * ChessAI.runTask(game, request): what the worker runs (see worker.js).
 */
(function (root) {
  'use strict';

  const LEVELS = {
    easy: { depth: 1, timeMs: 400, noise: 180 },  // greedy and sloppy
    medium: { depth: 3, timeMs: 1500, noise: 25 },
    hard: { depth: 6, timeMs: 3000, noise: 4 },
    // The training variant's coach: at least as deep as Hard, and never sloppy.
    coach: { depth: 6, timeMs: 2500, noise: 0 },
    // The coach on the main thread (no Web Worker), so the page doesn't freeze long.
    coachLite: { depth: 4, timeMs: 800, noise: 0 },
  };

  const MATE = 100000;
  const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const POPE_BONUS = 100; // vatican: bishops jump over their own pieces
  const PACIFIST_PENALTY = 200; // vatican't: bishops can't capture or attack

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

  // Smuggle: bonus for a king by how far it has got towards the far rank
  // (index: ranks advanced from its own back rank; getting across ends the game).
  const SMUGGLE_PROGRESS = [0, 15, 40, 80, 140, 230, 360, 0];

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
      // Behind enemy lines: the king's shelter is on the far rank with its own pieces,
      // so in the middlegame it reads the king table upside down.
      const kIdx = game.behind && kingTable === KING_MID ? idx ^ 56 : idx;
      let v = VALUE[t] + (t === 'k' ? kingTable[kIdx] : PST[t][idx]);
      // Smuggle: the king wants to go forward, not hide behind its pawns.
      if (t === 'k' && game.smuggle) v = VALUE.k + (KING_END[idx] >> 1) + SMUGGLE_PROGRESS[7 - (idx >> 3)];
      // Vatican: a pope (bishop) that jumps over its own pieces is worth more.
      if (t === 'b' && game.vatican) v += POPE_BONUS;
      // Vatican't: a bishop that can't capture only gets in the way.
      if (t === 'b' && game.vaticant) v -= PACIFIST_PENALTY;
      if (game.catan && game.houses[sq] && t !== 'k') {
        // Catan: a piece in its own house is safe; a jailed one is nearly
        // useless (stuck, can't attack) but can't be captured either.
        v = game.houses[sq] === (white ? 'w' : 'b') ? v + (VALUE[t] >> 5) : VALUE[t] >> 2;
      }
      score += white ? v : -v;
    }
    return game.turn === 'w' ? score : -score;
  }

  function orderScore(m) {
    if (m.house) return -1; // catan: house moves after the regular ones
    let s = 0;
    if (m.captured) s += 10 * VALUE[m.captured.toLowerCase()] - VALUE[m.piece.toLowerCase()] + 1000;
    if (m.promotion) s += VALUE[m.promotion] + 900;
    // Kirby: the capturer also turns into what it took.
    if (m.becomes) s += 10 * (VALUE[m.becomes.toLowerCase()] - VALUE[m.piece.toLowerCase()]);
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

    // Smuggle: the score if a king has got across (or Black's last move can
    // only hope for a draw, which it gets if its king can cross), else null.
    function smuggleScore(ply) {
      if (game.lastChance()) return 0;
      const r = game.smuggleResult();
      if (!r) return null;
      return r === 'draw' ? 0 : r === game.turn ? MATE - ply : -MATE + ply;
    }

    function quiesce(alpha, beta, qdepth, ply) {
      checkTime();
      if (game.smuggle) {
        const s = smuggleScore(ply);
        if (s !== null) return s;
      }
      const stand = evaluate(game);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (qdepth >= 8) return alpha;
      const caps = orderMoves(game.moves(true));
      for (const m of caps) {
        game._make(m);
        const s = -quiesce(-beta, -alpha, qdepth + 1, ply + 1);
        game._unmake();
        if (s >= beta) return s;
        if (s > alpha) alpha = s;
      }
      return alpha;
    }

    function search(depth, alpha, beta, ply) {
      checkTime();
      if (game.smuggle) {
        const s = smuggleScore(ply);
        if (s !== null) return s;
      }
      if (game.half >= 100) return 0;
      if (depth <= 0) {
        // Don't drop into quiescence while in check: look at all evasions.
        if (!game.inCheck()) return quiesce(alpha, beta, 0, ply);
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

  /**
   * Iterative-deepening search of the root moves: { move, score } with the
   * score from the mover's point of view (including noise, if any).
   */
  function rootSearch(game, depthMax, timeMs, noiseMax, options = {}) {
    const handOver = !!options.handOver;
    const rotate = options.rotate || null;
    const rootMoves = orderMoves(game.moves());
    if (!rootMoves.length) return { move: null, score: game.inCheck() ? -MATE : 0 };

    const rootLen = game.history.length;
    const search = makeSearcher(game, Date.now() + timeMs);
    // Integer noise keeps the shifted-window arithmetic below exact; with
    // fractional values, (alpha - n) + n can round above alpha and a
    // fail-low move would wrongly look best.
    const noise = new Map(rootMoves.map((m) => [m, Math.floor(Math.random() * (noiseMax + 1))]));

    let best = rootMoves[0], bestScore = evaluate(game);
    try {
      for (let depth = 1; depth <= depthMax; depth++) {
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
        bestScore = iterScore;
        // Search the best move first on the next iteration.
        rootMoves.splice(rootMoves.indexOf(best), 1);
        rootMoves.unshift(best);
        if (iterScore > MATE - 1000) break; // found a forced mate
      }
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      while (game.history.length > rootLen) game._unmake();
    }
    return { move: best, score: bestScore };
  }

  function bestMove(game, level = 'medium', options = {}) {
    const cfg = LEVELS[level] || LEVELS.medium;
    const moves = game.moves();
    if (moves.length <= 1) return moves[0] || null;
    return rootSearch(game, cfg.depth, cfg.timeMs, cfg.noise, options).move;
  }

  /** Training mode: what kind of move the best one is (see the top of this file). */
  function hint(game, options = {}, level = 'coach') {
    const m = bestMove(game, level, options);
    if (!m) return null;
    return m.house ? { house: m.house } : { piece: m.piece.toLowerCase() };
  }

  // ---- Monopoly barters -----------------------------------------------------

  /**
   * Should the bot accept? It compares the offer with the best regular move
   * the offerer (the side to move) has: it accepts only if the barter is
   * worse for the offerer than that move, by its own search (sloppier on
   * easier levels).
   */
  function judgeBarter(game, barter, level = 'medium') {
    if (game.barterError(barter)) return false;
    const cfg = LEVELS[level] || LEVELS.medium;
    const t = cfg.timeMs / 2;
    const normal = rootSearch(game, cfg.depth, t, 0).score;
    game._barter(barter);
    // One ply less: the barter itself was the offerer's ply.
    const traded = -rootSearch(game, Math.max(1, cfg.depth - 1), t, 0).score;
    game._unmake();
    const gain = traded - normal; // for the offerer
    const jitter = Math.round((Math.random() * 2 - 1) * cfg.noise);
    return gain + jitter <= -10;
  }

  /**
   * A barter worth offering for the side to move, or null. The bot only offers
   * deals that look fair on material (it gives at least as much as it gets
   * back) but that its search finds clearly better than its best regular move:
   * a returning piece that forks, mates, defends... Offers in `declined`
   * (barterKey strings) are not made again.
   */
  function findBarter(game, level = 'medium', declined = []) {
    const us = game.turn;
    const pool = [...new Set(game.offBoard(us).map((p) => p.toLowerCase()))];
    if (!pool.length || game.inCheck()) return null;
    const cfg = LEVELS[level] || LEVELS.medium;
    const depth = Math.max(1, Math.min(3, cfg.depth - 1));
    const deadline = Date.now() + cfg.timeMs / 2;
    const skip = new Set(declined);
    // Same as ChessEngine.barterKey.
    const key = (t) => `${t.piece}@${t.to}:${t.give.slice().sort((x, y) => x - y).join(',')}`;

    const own = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = game.board[sq];
      if (p && (p < 'a') === (us === 'w') && p.toLowerCase() !== 'k') own.push(sq);
    }

    // Quick look at every offer of one or two pieces (quiescence only).
    const quick = makeSearcher(game, Infinity);
    const cands = [];
    scan:
    for (let i = 0; i < own.length; i++) {
      for (let j = i; j < own.length; j++) {
        if (Date.now() > deadline) break scan;
        const give = i === j ? [own[i]] : [own[i], own[j]];
        const value = give.reduce((v, sq) => v + VALUE[game.board[sq].toLowerCase()], 0);
        for (const piece of pool) {
          if (value < VALUE[piece]) continue;
          for (const to of give) {
            const b = { piece, give, to };
            if (skip.has(key(b)) || game.barterError(b)) continue;
            game._barter(b);
            const s = -quick(0, -Infinity, Infinity, 1);
            game._unmake();
            cands.push({ b, s });
          }
        }
      }
    }
    if (!cands.length) return null;

    // Check the most promising ones properly against the best regular move.
    const t = cfg.timeMs / 8;
    const normal = rootSearch(game, depth, t, 0).score;
    cands.sort((a, b) => b.s - a.s);
    let best = null, bestScore = normal + 50;
    for (const { b, s } of cands.slice(0, 3)) {
      if (s <= normal) break;
      game._barter(b);
      const score = -rootSearch(game, depth, t, 0).score;
      game._unmake();
      if (score > bestScore) { best = b; bestScore = score; }
    }
    return best;
  }

  /**
   * One bot request, as sent to the worker:
   *   { task: 'move', level, options }             -> { move }
   *   { task: 'turn', level, options, declined }   -> { move, barter }: the move,
   *     plus a barter to offer first (monopoly), or null
   *   { task: 'judge', level, barter }             -> { accept }
   *   { task: 'hint', level, options }             -> { hint } (training variant)
   */
  function runTask(game, req) {
    if (req.task === 'hint') return { hint: hint(game, req.options || {}, req.level) };
    if (req.task === 'judge') return { accept: judgeBarter(game, req.barter, req.level) };
    const m = bestMove(game, req.level, req.options || {});
    const move = m && { from: m.from, to: m.to, promotion: m.promotion || null, house: m.house || null };
    const barter = req.task === 'turn' ? findBarter(game, req.level, req.declined || []) : null;
    return { move, barter };
  }

  const api = { bestMove, hint, judgeBarter, findBarter, runTask, analyze, evaluate, LEVELS, VALUE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
