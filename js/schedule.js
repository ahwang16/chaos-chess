/*
 * Schedules for the flip-flop and rotating variants: after which moves the
 * sides swap (flip-flop) or the board shifts (rotating).
 *
 * A "move" here is one move by either side (a ply), so events can land after
 * white's or black's move. The event ("swap") points are plies n1, n1 + n2, ...
 * where each n is the fixed interval or a fresh random 1-5. The schedule is drawn once per game and extended lazily, so undo never
 * re-rolls it.
 *
 * ChessSchedule.createSchedule(mode, every, rng) -> schedule
 *   mode: 'fixed' | 'random', every: interval for 'fixed', rng: () => [0, 1)
 */
(function (root) {
  'use strict';

  const DEFAULT_EVERY = 3;
  const FLIP_EVERY = 4; // flip-flop's default: an odd interval gives one player the extra move every round
  const RANDOM_MIN = 1, RANDOM_MAX = 5;

  const clampEvery = (n, fallback = DEFAULT_EVERY) => {
    n = Math.floor(Number(n));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, 99) : fallback;
  };

  function createSchedule(mode = 'fixed', every = DEFAULT_EVERY, rng = Math.random) {
    const random = mode === 'random';
    every = clampEvery(every);
    const gap = () => (random ? RANDOM_MIN + Math.floor(rng() * (RANDOM_MAX - RANDOM_MIN + 1)) : every);
    const points = [gap()];
    const extend = (ply) => {
      while (points[points.length - 1] <= ply) points.push(points[points.length - 1] + gap());
    };

    return {
      mode: random ? 'random' : 'fixed',
      every,
      /** Swap points (ply counts) up to and including `ply`. */
      pointsUpTo(ply) {
        extend(ply);
        return points.filter((p) => p <= ply);
      },
      /** Do the sides swap right after ply number `ply` (1-based)? */
      isSwapPoint(ply) {
        extend(ply);
        return points.includes(ply);
      },
      /** Number of swaps that have happened once `ply` plies are played. */
      swapsBy(ply) {
        return this.pointsUpTo(ply).length;
      },
      /** The first swap point after `ply` plies. */
      nextSwap(ply) {
        extend(ply);
        return points.find((p) => p > ply);
      },
    };
  }

  const api = { createSchedule, clampEvery, DEFAULT_EVERY, FLIP_EVERY, RANDOM_MIN, RANDOM_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessSchedule = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
