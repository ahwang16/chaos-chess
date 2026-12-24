/*
 * Chess rules engine: board state, legal move generation, SAN, game status.
 *
 * Board: array of 64 squares, index 0 = a8, 7 = h8, 56 = a1, 63 = h1.
 * Pieces: 'PNBRQK' for white, 'pnbrqk' for black, null for empty.
 *
 * Variants (pass { variant } to the constructor):
 *   standard  regular chess
 *   wrap      the board is a torus: pieces leave one edge and re-enter on the
 *             opposite one (left/right and top/bottom). A piece that has not
 *             moved yet may not move (or attack) backwards, otherwise both kings
 *             would start in check through the back rank. Pawns only wrap
 *             sideways, when capturing.
 *   flipflop  regular chess rules; the players swap sides every few moves
 *             (the schedule lives in schedule.js and the UI).
 *   rotate    regular chess rules, but every few moves the board shifts (see
 *             rotate()): the h-file wraps around to become the a-file and/or
 *             the 8th rank wraps around to become the 1st. When is up to the
 *             UI (schedule.js).
 *   switcheroo regular chess rules, but before every move the pieces of the
 *             side to move switch types (see switcheroo()): its pieces other
 *             than the king stay where they are, but their types are shuffled
 *             among them. The UI calls it before each move from White's
 *             second move on (both first moves are standard).
 *   monopoly  regular chess, plus barters (see barter()): instead of moving,
 *             the side to move may give up some of its own pieces (not the
 *             king) to bring back one of its captured pieces, which goes on
 *             the square of one of the pieces given. The other side has to
 *             agree; that is up to the UI and the bot (ai.js).
 *   kirby     regular chess, but a piece that captures turns into the type of
 *             piece it captured (keeping its color): a knight taking a queen
 *             becomes a queen, a queen taking a pawn becomes a pawn. Kings
 *             stay kings. A pawn capturing onto its last rank becomes the
 *             piece it took instead of promoting. Moves that transform carry
 *             `becomes`, the piece that lands on the target square.
 *   demotion  regular chess, but a piece (not the king) that reaches its last
 *             rank is demoted to a pawn instead, and a pawn that gets there is
 *             not promoted. Demoted pawns (tracked in `demoted`) can also move
 *             and capture one square backwards (no double step or en passant
 *             backwards). Moves that demote a piece carry `becomes`.
 *   catan     regular chess, plus houses (tracked in `houses`: the owner's
 *             color, or null). Instead of moving, the side to move may build a
 *             house on a square one of its pieces sees (attacks, counting
 *             squares its own pieces stand on) or destroy a house one of its
 *             pieces sees (but not one built on the move just played). These
 *             are moves with `house: 'build' | 'destroy'` and from = -1. A piece in a house can't be captured, and pieces
 *             can't land in the other side's houses or build on its pieces.
 *             Houses never block: pieces jump over them (the pieces in them
 *             still block as usual), and they don't shield a king from check.
 *             With { houseArrest: true }, pieces may land in the other side's
 *             empty houses and houses may be built on the other side's pieces:
 *             a piece in the other side's house is jailed, so it can't move or
 *             attack until the house is destroyed.
 *   vatican   regular chess, but bishops are popes: they move along diagonals
 *             as usual but jump over their own side's pieces. The other side's
 *             pieces block them as usual (they can capture the first one). They
 *             also attack (and give check) through their own side's pieces, so
 *             only the other side's pieces can block a pope's check.
 *   vaticant  regular chess, but bishops can't capture: they move along
 *             diagonals as usual, onto empty squares only. Since they can't
 *             capture, they don't attack anything either: they never give
 *             check, and kings may stand next to (or walk past) them.
 *   frontier  regular chess from a flipped start (FRONTIER_FEN): the pawns
 *             start on the back rank and the other pieces in front of them.
 *             Pawns on their starting (back) rank may step one or two squares
 *             (en passant as usual). Castling works as usual, but along
 *             the 2nd/7th rank, where the king and rooks start.
 *   behind    regular chess from a start with the back ranks swapped
 *             (BEHIND_FEN): each side's pieces start on the far rank, behind
 *             the other side's pawns. Castling works as usual, along the rank
 *             where the king and rooks start (White on the 8th, Black on the 1st).
 *             A pawn on its starting rank (2nd/7th) can't be captured.
 *   smuggle   regular chess, plus a race: the first king to reach the far rank
 *             (White's the 8th, Black's the 1st) wins (see smuggleResult()).
 *             Since White moves first, when White's king gets there Black has
 *             one last move: if Black's king reaches the 1st rank with it, the
 *             game is a draw. Checkmate still wins too.
 *   drill     regular chess, but before each move a drill sergeant picks, at
 *             random, the type of piece the side to move has to move (see
 *             order). Only types with a legal move are picked, so checkmate and
 *             stalemate are as usual. The orders are kept in the game (and its
 *             snapshot); the bot's search can't predict later ones.
 *   scatter   regular chess from the usual starting squares, but every
 *             piece's color is random (see scatterFen()): each side gets one
 *             king (on e1 or e8) and 15 of the other 30 pieces. Pawns move by
 *             color as usual, so a pawn can start one step from promoting.
 *             Positions with a king in check are rerolled. Castling works if a
 *             king and a rook of its color start on their usual squares (the
 *             rank depends on where the king is). The position is the game's
 *             starting FEN, so snapshots and undo keep it.
 *   pikachu   regular chess, but pieces sometimes rebel (see rebellion()):
 *             instead of the move asked for, the piece refuses to move (the
 *             side loses its turn: a `pass` move), goes to another of its legal
 *             squares, or, very rarely, jumps to an empty square it couldn't
 *             legally reach (a `wild` move). Rebellions never leave the
 *             rebel's own king in check, so a piece in check never refuses.
 *             The UI decides when to ask; the bot's search ignores rebellions.
 *   training  regular chess with a tutor: on the player's turn the UI asks
 *             the bot's coach (ChessAI.hint) which type of piece the best move
 *             uses. The rules are exactly standard chess.
 *
 * In every variant a king can never be captured. Normally that changes
 * nothing, but a shift or switch can leave the player who just moved in check: the
 * other player then moves as usual, and the checked player must get out of
 * check on their next move.
 *
 * Works as a classic <script> (exposes window.ChessEngine), inside a Web
 * Worker (self.ChessEngine), and in Node (module.exports).
 */
(function (root) {
  'use strict';

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  // Frontier: the first two ranks swapped, so the pieces stand in front of the pawns.
  const FRONTIER_FEN = 'pppppppp/rnbqkbnr/8/8/8/8/RNBQKBNR/PPPPPPPP w KQkq - 0 1';
  // Behind enemy lines: the back ranks swapped, so each side's pieces stand behind the other side's pawns.
  const BEHIND_FEN = 'RNBQKBNR/pppppppp/8/8/8/8/PPPPPPPP/rnbqkbnr w KQkq - 0 1';

  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const ALL_DIRS = DIAG.concat(ORTHO);
  const PROMOTIONS = ['q', 'r', 'b', 'n'];

  const VARIANTS = {
    training: {
      name: 'Training mode',
      description: 'Classical chess with a tutor. On each of your turns the coach works out the best move and tells ' +
        'you which type of piece to move, but not which one or where: finding it is up to you.',
    },
    standard: { name: 'Standard', description: 'Regular chess.' },
    wrap: {
      name: 'Wrap-around',
      description: 'The board wraps around: pieces can leave one edge and come back on the opposite side ' +
        '(left/right and top/bottom), so a bishop on f1 can reach a4 through g2 and h3. ' +
        'A piece cannot move backwards until it has moved once. Pawns only wrap sideways when capturing.',
    },
    flipflop: {
      name: 'Flip-flop',
      description: 'Every few moves the players swap sides: you take over the bot\'s pieces and it takes over yours. ' +
        'Moves by both sides count. Whoever moved just before a switch moves again right away with the other color.',
    },
    rotate: {
      name: 'Rotating',
      description: 'Every few moves the board shifts, carrying the pieces along: the h-file wraps around to become ' +
        'the a-file. Moves by both sides count. Shifts cancel castling rights. If a shift leaves ' +
        'the player who just moved in check, their king cannot be taken: the other player moves as usual, ' +
        'then the checked player must get out of check.',
    },
    switcheroo: {
      name: 'Switcheroo',
      description: 'The game starts as standard chess, but from White\'s second move on, the pieces of the side ' +
        'about to move switch types right before each move: they stay on their ' +
        'squares, but their types (not the king) are shuffled, so a rook may become a knight and a pawn a ' +
        'queen. You keep the same set of pieces, and pawns never land on the 1st or 8th rank. If a switch leaves ' +
        'the player who just moved in check, their king cannot be taken: the other player moves as usual, ' +
        'then the checked player must get out of check.',
    },
    monopoly: {
      name: 'Monopoly',
      description: 'Regular chess, plus trading. On your turn, instead of moving, you can offer some of your ' +
        'pieces (not the king) to get back one of your captured pieces. If the other side accepts, the pieces ' +
        'you offered leave the board (as if captured) and the returning piece goes on the square of one of them: ' +
        'that is your move. If it declines, you move as usual. One offer per turn. The bot can offer you trades too.',
    },
    kirby: {
      name: 'Kirby',
      description: 'Regular chess, but a piece that captures becomes the type of piece it captured: a knight that ' +
        'takes a queen turns into a queen, and a queen that takes a pawn turns into a pawn. Kings stay kings. ' +
        'A pawn that captures on the last rank becomes the piece it took instead of promoting.',
    },
    demotion: {
      name: 'Demotion',
      description: 'Regular chess, but any piece (except the king) that reaches the last rank is demoted to a pawn, ' +
        'and pawns that get there are not promoted. Demoted pawns (marked ↕) can also move and capture backwards, ' +
        'one square at a time.',
    },
    catan: {
      name: 'Ca-chess',
      description: 'Catan chess: regular chess, plus houses. Instead of moving, you can build a house on a square one of your ' +
        'pieces can see (even under one of your own pieces), or destroy a house one of your pieces can see ' +
        '(but not one that was just built). ' +
        'A piece in a house can\'t be captured, and pieces can\'t land in the other side\'s houses. ' +
        'Pieces jump over houses, and houses don\'t protect a king from check.',
      arrest: 'House arrest is on: pieces may enter the other side\'s houses but are stuck there (and can\'t ' +
        'attack) until the house is destroyed, and houses can be built on the other side\'s pieces to lock them in.',
    },
    vatican: {
      name: 'Vatican',
      description: 'Regular chess, but bishops are now popes: they move diagonally as usual but can jump over ' +
        'pieces of their own side. The other side\'s pieces still block them (they can take the first one in ' +
        'the way). A pope gives check through its own side\'s pieces too.',
    },
    vaticant: {
      name: 'Vatican\'t',
      description: 'Regular chess, but bishops (marked ☮) can\'t capture: they move diagonally as usual, but ' +
        'only onto empty squares. Since they can\'t take anything, they don\'t give check either.',
    },
    frontier: {
      name: 'Frontier',
      fen: FRONTIER_FEN,
      description: 'The starting rows are flipped: the pawns start on the back rank, behind the knights, ' +
        'bishops, rooks, queen and king. A pawn on its back rank may step one or two squares. Castling works as ' +
        'usual, along the 2nd (or 7th) rank where the king and rooks start.',
    },
    behind: {
      name: 'Behind enemy lines',
      fen: BEHIND_FEN,
      description: 'The back rows are swapped: your knights, bishops, rooks, queen and king start on the far side ' +
        'of the board, behind the other side\'s pawns (White\'s on the 8th rank, Black\'s on the 1st). Pawns start ' +
        'and move as usual, but a pawn still on its starting row can\'t be captured. Castling works as usual, ' +
        'along the rank where the king and rooks start.',
    },
    smuggle: {
      name: 'Smuggle',
      description: 'Regular chess, but the first king to make it to the far side of the board wins (White\'s king ' +
        'to the 8th rank, Black\'s to the 1st). Checkmate still wins too. White moves first, so when White\'s king ' +
        'gets across, Black gets one last move: if Black\'s king also gets across with it, the game is a draw.',
    },
    scatter: {
      name: 'Scatter start',
      description: 'Every piece starts on its usual square, but its color is random: each side gets one king and ' +
        '15 other pieces, wherever they happen to be. Pawns still move toward the far side for their color, so some ' +
        'start one step (or one capture) from promoting. Castling works if your king and rook start on their usual ' +
        'squares.',
    },
    drill: {
      name: 'Drill sergeant',
      description: 'Regular chess, but before every move a drill sergeant tells the player whose turn it is which type ' +
        'of piece to move, picked at random from the types that have a legal move. Orders are orders: you have to ' +
        'move that type. If you are in check, the order is always one that can get you out of it.',
    },
    pikachu: {
      name: 'Pikachu mode',
      description: 'Regular chess, but your pieces have opinions. Now and then one refuses: it stays put (you lose ' +
        'the turn), goes somewhere else it could legally go, or, very rarely, goes somewhere it can\'t. The bot\'s ' +
        'pieces are no better behaved. A piece won\'t rebel its own king into check.',
    },
  };

  // Pikachu: how often a piece rebels, and how (the rest of the time it goes
  // somewhere else legal).
  const REBEL_CHANCE = 1 / 6;
  const REFUSE_SHARE = 0.4;
  const WILD_SHARE = 0.1;

  // Board shifts for the rotate variant, as [dr, dc] in board rows/columns
  // (row 0 = rank 8). Every piece moves by this much, wrapping at the edges.
  const ROTATIONS = {
    cols: [0, 1],   // h-file -> a-file, everything else one file right
    rows: [-1, 0],  // 8th rank -> 1st rank, everything else one rank up
    both: [-1, 1],
  };

  // Starting squares, used to tell which pieces have not moved yet.
  const START_BOARD = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR';

  // Castling rights bitmask: 1 = white O-O, 2 = white O-O-O, 4 = black O-O, 8 = black O-O-O.
  // Moving from or to one of these squares clears the matching rights.
  const RIGHTS_MASK = new Array(64).fill(15);
  RIGHTS_MASK[63] = ~1 & 15; // h1 rook
  RIGHTS_MASK[56] = ~2 & 15; // a1 rook
  RIGHTS_MASK[60] = ~3 & 15; // e1 king
  RIGHTS_MASK[7] = ~4 & 15;  // h8 rook
  RIGHTS_MASK[0] = ~8 & 15;  // a8 rook
  RIGHTS_MASK[4] = ~12 & 15; // e8 king
  // Frontier: the king and rooks start one rank further in (e2, a2, h2 / e7, a7, h7).
  const FRONTIER_RIGHTS_MASK = new Array(64).fill(15);
  for (const [sq, m] of [[55, 1], [48, 2], [52, 3], [15, 4], [8, 8], [12, 12]]) FRONTIER_RIGHTS_MASK[sq] = ~m & 15;
  // Behind enemy lines: White's king and rooks start on e8/a8/h8, Black's on e1/a1/h1.
  const BEHIND_RIGHTS_MASK = new Array(64).fill(15);
  for (const [sq, m] of [[7, 1], [0, 2], [4, 3], [63, 4], [56, 8], [60, 12]]) BEHIND_RIGHTS_MASK[sq] = ~m & 15;

  /**
   * Scatter: a random starting position. Pieces stand on their usual squares;
   * one king (e1 or e8) is White's and the other Black's, and the other 30
   * pieces are split 15/15 at random, rerolled until neither king is in check.
   */
  function scatterFen(rng = Math.random) {
    const squares = [];
    for (let i = 0; i < 64; i++) if (START_BOARD[i] !== '.') squares.push(i);
    // Pick the kings once: rerolling them too would favor the swapped kings,
    // which pawns can never check from the start.
    const whiteKingLow = rng() < 0.5; // White's king on e1?
    for (;;) {
      const board = new Array(64).fill(null);
      board[60] = whiteKingLow ? 'K' : 'k';
      board[4] = whiteKingLow ? 'k' : 'K';
      // Shuffle the other pieces' squares; the first 15 go to White.
      const rest = squares.filter((sq) => sq !== 4 && sq !== 60);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      rest.forEach((sq, i) => {
        const t = START_BOARD[sq].toLowerCase();
        board[sq] = i < 15 ? t.toUpperCase() : t;
      });
      // Castling: a king and a rook of its color on their usual squares.
      const wk = whiteKingLow ? 60 : 4, bk = whiteKingLow ? 4 : 60;
      let rights = '';
      if (board[wk + 3] === 'R') rights += 'K';
      if (board[wk - 4] === 'R') rights += 'Q';
      if (board[bk + 3] === 'r') rights += 'k';
      if (board[bk - 4] === 'r') rights += 'q';
      let placement = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = board[r * 8 + c];
          if (!p) { empty++; continue; }
          if (empty) { placement += empty; empty = 0; }
          placement += p;
        }
        if (empty) placement += empty;
        if (r < 7) placement += '/';
      }
      const fen = `${placement} w ${rights || '-'} - 0 1`;
      const g = new Chess(fen);
      if (!g.isAttacked(g.kingSquare('w'), 'b') && !g.isAttacked(g.kingSquare('b'), 'w')) return fen;
    }
  }

  const isWhite = (p) => p >= 'A' && p <= 'Z';
  const colorOf = (p) => (isWhite(p) ? 'w' : 'b');
  const opposite = (c) => (c === 'w' ? 'b' : 'w');
  const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const sqName = (sq) => 'abcdefgh'[sq & 7] + (8 - (sq >> 3));
  const sqIndex = (name) => (8 - parseInt(name[1], 10)) * 8 + (name.charCodeAt(0) - 97);
  // Row index grows toward rank 1, so white moves "backwards" when dr > 0.
  const isBackward = (dr, color) => (color === 'w' ? dr > 0 : dr < 0);
  // Square reached from (r, c) by (dr, dc) on the torus (& 7 also wraps negatives).
  const wrapSq = (r, c) => (r & 7) * 8 + (c & 7);
  // Where a board shift (ROTATIONS) takes square sq.
  const rotateSq = (sq, axis) => wrapSq((sq >> 3) + ROTATIONS[axis][0], (sq & 7) + ROTATIONS[axis][1]);

  class Chess {
    constructor(fen, options = {}) {
      this.variant = VARIANTS[options.variant] ? options.variant : 'standard';
      // A variant with its own starting position (frontier, behind) uses it by default.
      this.wrap = this.variant === 'wrap';
      this.kirby = this.variant === 'kirby';
      this.demotion = this.variant === 'demotion';
      this.catan = this.variant === 'catan';
      this.houseArrest = this.catan && !!options.houseArrest;
      this.vatican = this.variant === 'vatican';
      this.vaticant = this.variant === 'vaticant';
      this.frontier = this.variant === 'frontier';
      this.behind = this.variant === 'behind';
      this.smuggle = this.variant === 'smuggle';
      this.drill = this.variant === 'drill';
      this.scatter = this.variant === 'scatter';
      this.pikachu = this.variant === 'pikachu';
      // Drill: where the sergeant's random orders come from (scatter: its colors).
      this.rng = options.rng || Math.random;
      if (fen == null) fen = this.scatter ? scatterFen(this.rng) : VARIANTS[this.variant].fen || START_FEN;
      this.rightsMask = this.frontier ? FRONTIER_RIGHTS_MASK : this.behind ? BEHIND_RIGHTS_MASK : RIGHTS_MASK;
      // Where each king starts, and so castles from.
      this.kingHome = this.frontier ? { w: 52, b: 12 } : this.behind ? { w: 4, b: 60 } : { w: 60, b: 4 };
      this.load(fen);
    }

    /** Rebuild a game from snapshot() output (used to hand a game to the worker). */
    static fromSnapshot(snap) {
      const g = new Chess(snap.fen, { variant: snap.variant, houseArrest: snap.houseArrest });
      // Drill: the orders already given (replaying the moves keeps them).
      if (snap.orders) g.orders = snap.orders.slice();
      for (const m of snap.moves) {
        if (m.rotate) { g.rotate(m.rotate); continue; }
        if (m.switch) { g.switchTo(m.switch.split('').map((p) => (p === '.' ? null : p))); continue; }
        if (m.barter) { if (!g.barter(m.barter)) throw new Error('illegal barter in snapshot'); continue; }
        if (m.pass || m.wild) { if (!g.disobey(m)) throw new Error('illegal rebellion in snapshot'); continue; }
        if (!g.move(m)) throw new Error(`illegal move in snapshot: ${sqName(m.from)}${sqName(m.to)}`);
      }
      return g;
    }

    snapshot() {
      return {
        variant: this.variant,
        houseArrest: this.houseArrest,
        orders: this.drill ? this.orders.slice() : undefined,
        fen: this.startFen,
        moves: this.history.map(({ m, rotate, switched, barter }) => {
          if (rotate) return { rotate };
          if (barter) return { barter };
          if (switched) return { switch: switched.map((p) => p || '.').join('') };
          if (m.pass || m.wild) return { from: m.from, to: m.to, pass: !!m.pass, wild: !!m.wild };
          return { from: m.from, to: m.to, promotion: m.promotion || null, house: m.house || null };
        }),
      };
    }

    load(fen) {
      this.startFen = fen;
      const [placement, turn, castling, ep, half, full] = fen.trim().split(/\s+/);
      this.board = new Array(64).fill(null);
      let sq = 0;
      for (const ch of placement) {
        if (ch === '/') continue;
        if (ch >= '1' && ch <= '8') sq += Number(ch);
        else this.board[sq++] = ch;
      }
      this.turn = turn === 'b' ? 'b' : 'w';
      this.castling = 0;
      if (castling && castling !== '-') {
        for (const ch of castling) this.castling |= { K: 1, Q: 2, k: 4, q: 8 }[ch] || 0;
      }
      this.ep = ep && ep !== '-' ? sqIndex(ep) : -1;
      this.half = parseInt(half, 10) || 0;
      this.full = parseInt(full, 10) || 1;
      if (this.scatter) {
        // Scatter: White's king may start on e8, and then castles along the 8th rank (as in behind).
        const high = this.board[4] === 'K';
        this.kingHome = high ? { w: 4, b: 60 } : { w: 60, b: 4 };
        this.rightsMask = high ? BEHIND_RIGHTS_MASK : RIGHTS_MASK;
      }
      // unmoved[sq]: the piece on sq has not moved yet. FEN cannot record this,
      // so assume a piece on its starting square never left it. Empty squares
      // are always false.
      this.unmoved = this.board.map((p, i) => p !== null && p === START_BOARD[i]);
      // demoted[sq]: the pawn on sq was demoted (demotion variant) and may move
      // backwards. FEN cannot record this either: a pawn on the 1st or 8th
      // rank can only be a demoted one.
      this.demoted = this.board.map((p, i) => this.demotion && (p === 'P' || p === 'p') && (i < 8 || i >= 56));
      // houses[sq]: color of the house on sq (catan variant), or null.
      this.houses = new Array(64).fill(null);

      this.history = [];    // undo records (public moves, plus temporary search moves)
      this.sanHistory = []; // SAN of public moves only
      this.keys = [this.positionKey()]; // for threefold repetition
      // Drill: orders[ply] is the piece type ('p', 'n', ... 'k') the side to
      // move must move at that ply (the ply being sanHistory.length).
      this.orders = [];
      if (this.drill) this._giveOrder();
    }

    /** Drill: the piece type the side to move must move now (null if it has no move). */
    get order() {
      return this.drill ? this.orders[this.sanHistory.length] || null : null;
    }

    /**
     * Drill: pick the order for the current ply, at random among the piece
     * types with a legal move, unless one that can still be obeyed was given
     * before (after an undo, or when replaying a snapshot).
     */
    _giveOrder() {
      const ply = this.sanHistory.length;
      const types = [...new Set(this._legalMoves(false).map((m) => m.piece.toLowerCase()))];
      if (!types.includes(this.orders[ply])) {
        this.orders[ply] = types.length ? types[Math.floor(this.rng() * types.length)] : null;
      }
    }

    fen() {
      let out = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r * 8 + c];
          if (!p) { empty++; continue; }
          if (empty) { out += empty; empty = 0; }
          out += p;
        }
        if (empty) out += empty;
        if (r < 7) out += '/';
      }
      let rights = '';
      if (this.castling & 1) rights += 'K';
      if (this.castling & 2) rights += 'Q';
      if (this.castling & 4) rights += 'k';
      if (this.castling & 8) rights += 'q';
      const ep = this.ep >= 0 ? sqName(this.ep) : '-';
      return `${out} ${this.turn} ${rights || '-'} ${ep} ${this.half} ${this.full}`;
    }

    positionKey() {
      let k = '';
      for (const p of this.board) k += p || '.';
      k += this.turn + this.castling + this.ep;
      if (this.wrap) for (const u of this.unmoved) k += u ? '1' : '0';
      if (this.demotion) for (const d of this.demoted) k += d ? '1' : '0';
      if (this.catan) {
        for (const h of this.houses) k += h || '.';
        k += this._freshHouse(); // it can't be destroyed yet, so it's a different position
      }
      return k;
    }

    /** Catan: the square of a house built on the move just played (it can't be destroyed yet), or -1. */
    _freshHouse() {
      const h = this.history[this.history.length - 1];
      return h && h.m && h.m.house === 'build' ? h.m.to : -1;
    }

    /** Catan, house arrest: the piece on sq sits in the other side's house, so it can't move or attack. */
    isJailed(sq) {
      const h = this.catan && this.houses[sq], p = this.board[sq];
      return !!(h && p && colorOf(p) !== h);
    }

    kingSquare(color) {
      return this.board.indexOf(color === 'w' ? 'K' : 'k');
    }

    /** Is `sq` attacked by any piece of color `by`? */
    isAttacked(sq, by) {
      if (this.wrap) return this._isAttackedWrap(sq, by);
      const b = this.board;
      const r = sq >> 3, c = sq & 7;
      const w = by === 'w';
      // Catan: a jailed piece (in the other side's house) doesn't attack.
      const H = this.catan ? this.houses : null;
      const free = (s) => !H || !H[s] || H[s] === by;

      // Pawns: a white pawn attacks diagonally upward (toward row 0).
      const pr = w ? r + 1 : r - 1;
      const pawn = w ? 'P' : 'p';
      if (pr >= 0 && pr < 8) {
        if (c > 0 && b[pr * 8 + c - 1] === pawn && free(pr * 8 + c - 1)) return true;
        if (c < 7 && b[pr * 8 + c + 1] === pawn && free(pr * 8 + c + 1)) return true;
      }
      if (this.demotion) {
        // Demoted pawns also attack diagonally backwards.
        const br = w ? r - 1 : r + 1, d = this.demoted;
        if (br >= 0 && br < 8) {
          if (c > 0 && b[br * 8 + c - 1] === pawn && d[br * 8 + c - 1]) return true;
          if (c < 7 && b[br * 8 + c + 1] === pawn && d[br * 8 + c + 1]) return true;
        }
      }

      const N = w ? 'N' : 'n', K = w ? 'K' : 'k';
      const B = w ? 'B' : 'b', R = w ? 'R' : 'r', Q = w ? 'Q' : 'q';

      for (const [dr, dc] of KNIGHT) {
        const rr = r + dr, cc = c + dc;
        if (onBoard(rr, cc) && b[rr * 8 + cc] === N && free(rr * 8 + cc)) return true;
      }
      for (const [dr, dc] of KING) {
        const rr = r + dr, cc = c + dc;
        if (onBoard(rr, cc) && b[rr * 8 + cc] === K && free(rr * 8 + cc)) return true;
      }
      const popes = this.vatican;
      // Vatican't: bishops can't capture, so they don't attack.
      const bishop = this.vaticant ? null : B;
      for (const [dr, dc] of DIAG) {
        let rr = r + dr, cc = c + dc, blocked = false;
        while (onBoard(rr, cc)) {
          const p = b[rr * 8 + cc];
          if (p) {
            // Vatican: popes (bishops) attack through their own side's pieces.
            if ((p === bishop || (p === Q && !blocked)) && free(rr * 8 + cc)) return true;
            if (!popes || colorOf(p) !== by) break;
            blocked = true;
          }
          rr += dr; cc += dc;
        }
      }
      for (const [dr, dc] of ORTHO) {
        let rr = r + dr, cc = c + dc;
        while (onBoard(rr, cc)) {
          const p = b[rr * 8 + cc];
          if (p) { if ((p === R || p === Q) && free(rr * 8 + cc)) return true; break; }
          rr += dr; cc += dc;
        }
      }
      return false;
    }

    _isAttackedWrap(sq, by) {
      const b = this.board, un = this.unmoved;
      const r = sq >> 3, c = sq & 7;
      const w = by === 'w';
      // An attacker at sq + (dr, dc) reaches sq by moving (-dr, -dc); an
      // unmoved piece may not do that if it is a backwards move.
      const blocked = (from, dr) => un[from] && isBackward(-dr, by);

      // Pawns wrap sideways only.
      const pr = w ? r + 1 : r - 1;
      const pawn = w ? 'P' : 'p';
      if (pr >= 0 && pr < 8) {
        if (b[pr * 8 + ((c - 1) & 7)] === pawn || b[pr * 8 + ((c + 1) & 7)] === pawn) return true;
      }

      const N = w ? 'N' : 'n', K = w ? 'K' : 'k';
      const B = w ? 'B' : 'b', R = w ? 'R' : 'r', Q = w ? 'Q' : 'q';

      for (const [dr, dc] of KNIGHT) {
        const s = wrapSq(r + dr, c + dc);
        if (b[s] === N && !blocked(s, dr)) return true;
      }
      for (const [dr, dc] of KING) {
        const s = wrapSq(r + dr, c + dc);
        if (b[s] === K && !blocked(s, dr)) return true;
      }
      for (const [dr, dc] of ALL_DIRS) {
        const diag = dr !== 0 && dc !== 0;
        for (let k = 1; k < 8; k++) {
          const s = wrapSq(r + dr * k, c + dc * k);
          const p = b[s];
          if (!p) continue;
          if ((p === Q || p === (diag ? B : R)) && !blocked(s, dr)) return true;
          break;
        }
      }
      return false;
    }

    inCheck() {
      return this.isAttacked(this.kingSquare(this.turn), opposite(this.turn));
    }

    // ---- Move generation ------------------------------------------------

    _pseudoMoves(capturesOnly) {
      const moves = [];
      const b = this.board, us = this.turn;
      for (let sq = 0; sq < 64; sq++) {
        const p = b[sq];
        if (!p || colorOf(p) !== us) continue;
        if (this.catan && this.isJailed(sq)) continue;
        const r = sq >> 3, c = sq & 7;
        const step = this.wrap ? this._wrapStepMoves : this._stepMoves;
        const slide = this.wrap ? this._wrapSlideMoves : this._slideMoves;
        switch (p.toLowerCase()) {
          case 'p': this._pawnMoves(sq, r, c, p, us, capturesOnly, moves); break;
          case 'n': step.call(this, sq, r, c, p, us, KNIGHT, capturesOnly, moves); break;
          case 'b':
            if (this.vaticant) { if (!capturesOnly) this._quietSlideMoves(sq, r, c, p, DIAG, moves); }
            else if (this.vatican) this._popeMoves(sq, r, c, p, us, capturesOnly, moves);
            else slide.call(this, sq, r, c, p, us, DIAG, capturesOnly, moves);
            break;
          case 'r': slide.call(this, sq, r, c, p, us, ORTHO, capturesOnly, moves); break;
          case 'q': slide.call(this, sq, r, c, p, us, ALL_DIRS, capturesOnly, moves); break;
          case 'k':
            step.call(this, sq, r, c, p, us, KING, capturesOnly, moves);
            if (!capturesOnly) this._castleMoves(sq, p, us, moves);
            break;
        }
      }
      if (this.kirby) {
        // The capturer takes on the captured piece's type (kings excepted).
        for (const m of moves) {
          if (!m.captured || m.piece === 'k' || m.piece === 'K') continue;
          const t = m.captured.toLowerCase();
          if (t === m.piece.toLowerCase()) continue;
          m.becomes = us === 'w' ? t.toUpperCase() : t;
        }
      }
      if (this.demotion) {
        // Reaching the last rank turns a piece (not the king) into a pawn.
        const lastRow = us === 'w' ? 0 : 7, pawn = us === 'w' ? 'P' : 'p';
        for (const m of moves) {
          if ((m.to >> 3) !== lastRow || m.piece === pawn || m.piece === 'k' || m.piece === 'K') continue;
          m.becomes = pawn;
        }
      }
      if (this.behind) {
        // A pawn on its starting rank can't be captured (en passant takes a
        // pawn that has already left it).
        const home = us === 'w' ? 1 : 6, pawn = us === 'w' ? 'p' : 'P';
        let k = 0;
        for (const m of moves) {
          if (m.captured === pawn && m.flag !== 'ep' && (m.to >> 3) === home) continue;
          moves[k++] = m;
        }
        moves.length = k;
      }
      if (this.catan) {
        this._houseFilter(us, moves);
        if (!capturesOnly) this._houseMoves(us, moves);
      }
      return moves;
    }

    /**
     * Catan: drop the moves houses rule out. Pieces in houses can't be
     * captured, and pieces (the castling rook too) can't land in the other
     * side's houses unless house arrest is on. A jailed rook can't castle.
     */
    _houseFilter(us, moves) {
      const H = this.houses, them = opposite(us), arrest = this.houseArrest;
      const shut = (sq) => H[sq] === them && !arrest;
      let k = 0;
      for (const m of moves) {
        if (m.captured && H[m.flag === 'ep' ? m.to + (us === 'w' ? 8 : -8) : m.to]) continue;
        if (shut(m.to)) continue;
        if (m.flag === 'K' && (shut(m.to - 1) || H[m.to + 1] === them)) continue;
        if (m.flag === 'Q' && (shut(m.to + 1) || H[m.to - 2] === them)) continue;
        moves[k++] = m;
      }
      moves.length = k;
    }

    /**
     * Catan: house moves. A house can be built on a square one of our (free)
     * pieces sees, if it is empty or holds one of our pieces (or, with house
     * arrest, one of theirs); any house one of our pieces sees can be destroyed,
     * except one built on the move just played.
     */
    _houseMoves(us, moves) {
      const H = this.houses, b = this.board, fresh = this._freshHouse();
      for (let sq = 0; sq < 64; sq++) {
        if (!H[sq] && b[sq] && colorOf(b[sq]) !== us && !this.houseArrest) continue;
        if (sq === fresh) continue;
        if (!this.isAttacked(sq, us)) continue;
        moves.push({ from: -1, to: sq, piece: null, captured: null, house: H[sq] ? 'destroy' : 'build' });
      }
    }

    _pawnMoves(from, r, c, piece, us, capturesOnly, moves) {
      const b = this.board;
      const dir = us === 'w' ? -1 : 1;
      // Frontier: pawns start on the back rank (and double-step from there).
      const startRow = this.frontier ? (us === 'w' ? 7 : 0) : (us === 'w' ? 6 : 1);
      const lastRow = us === 'w' ? 0 : 7;
      const r1 = r + dir;
      if (this.demotion && this.demoted[from]) this._pawnBackMoves(from, r - dir, c, piece, us, capturesOnly, moves);
      if (r1 < 0 || r1 > 7) return;

      const add = (to, captured) => {
        // Kirby: a capture onto the last rank turns the pawn into the piece it
        // took, so there is nothing to promote to. Demotion: no promotions.
        if ((to >> 3) === lastRow && !(captured && this.kirby) && !this.demotion) {
          for (const promotion of PROMOTIONS) moves.push({ from, to, piece, captured, promotion });
        } else {
          moves.push({ from, to, piece, captured });
        }
      };

      const one = r1 * 8 + c;
      if (!b[one]) {
        // Quiet pushes are skipped in captures-only mode, except promotions.
        if (!capturesOnly || (r1 === lastRow && !this.demotion)) add(one, null);
        const two = one + dir * 8;
        if (!capturesOnly && r === startRow && !b[two]) {
          moves.push({ from, to: two, piece, captured: null, flag: 'double' });
        }
      }
      for (const dc of [-1, 1]) {
        let cc = c + dc;
        if (cc < 0 || cc > 7) {
          if (!this.wrap) continue;
          cc &= 7; // wrap-around: captures can cross the side edge
        }
        const to = r1 * 8 + cc;
        const target = b[to];
        if (target && colorOf(target) !== us) add(to, target);
        else if (!target && to === this.ep) {
          moves.push({ from, to, piece, captured: us === 'w' ? 'p' : 'P', flag: 'ep' });
        }
      }
    }

    /** Demotion: a demoted pawn's moves one row back (to row rb). */
    _pawnBackMoves(from, rb, c, piece, us, capturesOnly, moves) {
      if (rb < 0 || rb > 7) return;
      const b = this.board;
      const one = rb * 8 + c;
      if (!capturesOnly && !b[one]) moves.push({ from, to: one, piece, captured: null, back: true });
      for (const dc of [-1, 1]) {
        const cc = c + dc;
        if (cc < 0 || cc > 7) continue;
        const target = b[rb * 8 + cc];
        if (target && colorOf(target) !== us) moves.push({ from, to: rb * 8 + cc, piece, captured: target, back: true });
      }
    }

    _stepMoves(from, r, c, piece, us, offsets, capturesOnly, moves) {
      const b = this.board;
      for (const [dr, dc] of offsets) {
        const rr = r + dr, cc = c + dc;
        if (!onBoard(rr, cc)) continue;
        const to = rr * 8 + cc;
        const target = b[to];
        if (!target) { if (!capturesOnly) moves.push({ from, to, piece, captured: null }); }
        else if (colorOf(target) !== us) moves.push({ from, to, piece, captured: target });
      }
    }

    _slideMoves(from, r, c, piece, us, dirs, capturesOnly, moves) {
      const b = this.board;
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (onBoard(rr, cc)) {
          const to = rr * 8 + cc;
          const target = b[to];
          if (!target) {
            if (!capturesOnly) moves.push({ from, to, piece, captured: null });
          } else {
            if (colorOf(target) !== us) moves.push({ from, to, piece, captured: target });
            break;
          }
          rr += dr; cc += dc;
        }
      }
    }

    /** Vatican't: a bishop slides onto empty squares only (it can't capture). */
    _quietSlideMoves(from, r, c, piece, dirs, moves) {
      const b = this.board;
      for (const [dr, dc] of dirs) {
        for (let rr = r + dr, cc = c + dc; onBoard(rr, cc) && !b[rr * 8 + cc]; rr += dr, cc += dc) {
          moves.push({ from, to: rr * 8 + cc, piece, captured: null });
        }
      }
    }

    /** Vatican: a pope slides diagonally, jumping over its own side's pieces. */
    _popeMoves(from, r, c, piece, us, capturesOnly, moves) {
      const b = this.board;
      for (const [dr, dc] of DIAG) {
        for (let rr = r + dr, cc = c + dc; onBoard(rr, cc); rr += dr, cc += dc) {
          const to = rr * 8 + cc;
          const target = b[to];
          if (!target) { if (!capturesOnly) moves.push({ from, to, piece, captured: null }); }
          else if (colorOf(target) !== us) { moves.push({ from, to, piece, captured: target }); break; }
        }
      }
    }

    _wrapStepMoves(from, r, c, piece, us, offsets, capturesOnly, moves) {
      const b = this.board, fresh = this.unmoved[from];
      for (const [dr, dc] of offsets) {
        if (fresh && isBackward(dr, us)) continue;
        const to = wrapSq(r + dr, c + dc);
        const target = b[to];
        if (!target) { if (!capturesOnly) moves.push({ from, to, piece, captured: null }); }
        else if (colorOf(target) !== us) moves.push({ from, to, piece, captured: target });
      }
    }

    _wrapSlideMoves(from, r, c, piece, us, dirs, capturesOnly, moves) {
      const b = this.board, fresh = this.unmoved[from];
      const start = moves.length;
      // On a torus two directions can reach the same square (e.g. a rook on an
      // empty rank); keep one move per target.
      const seen = (to) => {
        for (let i = start; i < moves.length; i++) if (moves[i].to === to) return true;
        return false;
      };
      for (const [dr, dc] of dirs) {
        if (fresh && isBackward(dr, us)) continue;
        // 7 steps at most: the 8th lands back on the starting square.
        for (let k = 1; k < 8; k++) {
          const to = wrapSq(r + dr * k, c + dc * k);
          const target = b[to];
          if (!target) {
            if (!capturesOnly && !seen(to)) moves.push({ from, to, piece, captured: null });
          } else {
            if (colorOf(target) !== us && !seen(to)) moves.push({ from, to, piece, captured: target });
            break;
          }
        }
      }
    }

    _castleMoves(from, piece, us, moves) {
      const b = this.board, them = opposite(us), rights = this.castling;
      const safe = (...sqs) => sqs.every((s) => !this.isAttacked(s, them));
      // The king's home square (e1/e8, e2/e7 in frontier, e8/e1 in behind) and its rook.
      const k = this.kingHome[us];
      const R = us === 'w' ? 'R' : 'r', short = us === 'w' ? 1 : 4, long = us === 'w' ? 2 : 8;
      if (from !== k) return;
      if ((rights & short) && !b[k + 1] && !b[k + 2] && b[k + 3] === R && safe(k, k + 1, k + 2)) {
        moves.push({ from, to: k + 2, piece, captured: null, flag: 'K' });
      }
      if ((rights & long) && !b[k - 1] && !b[k - 2] && !b[k - 3] && b[k - 4] === R && safe(k, k - 1, k - 2)) {
        moves.push({ from, to: k - 2, piece, captured: null, flag: 'Q' });
      }
    }

    /** Legal moves for the side to move. `capturesOnly` also includes promotions. */
    moves(capturesOnly = false) {
      const legal = this._legalMoves(capturesOnly);
      // Drill: in the game itself (not deeper in a search, where later orders
      // are unknown) only the ordered piece type may move.
      if (this.drill && this.history.length === this.sanHistory.length) {
        const order = this.order;
        if (order) return legal.filter((m) => m.piece.toLowerCase() === order);
      }
      return legal;
    }

    _legalMoves(capturesOnly) {
      const us = this.turn, them = opposite(us);
      const legal = [];
      for (const m of this._pseudoMoves(capturesOnly)) {
        // Kings are never captured (only reachable after a board shift).
        if (m.captured === 'k' || m.captured === 'K') continue;
        this._make(m);
        if (!this.isAttacked(this.kingSquare(us), them)) legal.push(m);
        this._unmake();
      }
      return legal;
    }

    // ---- Make / unmake (fast, used by search) -----------------------------

    _make(m) {
      const b = this.board, un = this.unmoved, us = this.turn;
      const rec = { m, castling: this.castling, ep: this.ep, half: this.half, full: this.full,
        unFrom: un[m.from], unTo: un[m.to], unExtra: false };
      this.history.push(rec);
      if (m.house || m.pass) {
        // Catan: build or destroy a house. Pikachu: a piece refuses (nothing moves).
        if (m.house) {
          rec.house = this.houses[m.to];
          this.houses[m.to] = m.house === 'build' ? us : null;
        }
        this.ep = -1;
        this.half++;
        if (us === 'b') this.full++;
        this.turn = opposite(us);
        return;
      }
      un[m.from] = false;
      un[m.to] = false;
      if (this.demotion) {
        // The piece landing on m.to is a demoted pawn if it was one already or
        // it just reached the last rank.
        const d = this.demoted, pawn = us === 'w' ? 'P' : 'p';
        rec.dFrom = d[m.from]; rec.dTo = d[m.to];
        d[m.to] = (m.becomes || m.piece) === pawn && (d[m.from] || (m.to >> 3) === (us === 'w' ? 0 : 7));
        d[m.from] = false;
        if (m.flag === 'ep') { const cap = m.to + (us === 'w' ? 8 : -8); rec.dExtra = d[cap]; d[cap] = false; }
      }

      b[m.from] = null;
      b[m.to] = m.becomes || (m.promotion ? (us === 'w' ? m.promotion.toUpperCase() : m.promotion) : m.piece);
      if (m.flag === 'ep') {
        const cap = m.to + (us === 'w' ? 8 : -8);
        b[cap] = null;
        rec.unExtra = un[cap]; un[cap] = false;
      } else if (m.flag === 'K') {
        b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null;
        rec.unExtra = un[m.to + 1]; un[m.to + 1] = false;
      } else if (m.flag === 'Q') {
        b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null;
        rec.unExtra = un[m.to - 2]; un[m.to - 2] = false;
      }

      this.castling &= this.rightsMask[m.from] & this.rightsMask[m.to];
      this.ep = m.flag === 'double' ? (m.from + m.to) >> 1 : -1;
      // A demoted pawn stepping back is reversible, so it doesn't reset the 50-move count.
      this.half = ((m.piece === 'p' || m.piece === 'P') && !m.back) || m.captured ? 0 : this.half + 1;
      if (us === 'b') this.full++;
      this.turn = opposite(us);
    }

    /**
     * Shift the whole board (rotate variant), axis 'cols' | 'rows' | 'both':
     * see ROTATIONS. Pawns pushed onto their last rank become queens, castling
     * rights and the en passant square are cleared. Undone by _unmake().
     */
    _rotate(axis) {
      const [dr, dc] = ROTATIONS[axis];
      const old = this.board, oldUn = this.unmoved;
      this.history.push({ rotate: axis, board: old, unmoved: oldUn, castling: this.castling, ep: this.ep });
      const b = new Array(64), un = new Array(64);
      for (let sq = 0; sq < 64; sq++) {
        const to = rotateSq(sq, axis);
        b[to] = old[sq];
        un[to] = oldUn[sq];
      }
      for (let c = 0; c < 8; c++) {
        if (b[c] === 'P') b[c] = 'Q';
        if (b[56 + c] === 'p') b[56 + c] = 'q';
      }
      this.board = b;
      this.unmoved = un;
      this.castling = 0;
      this.ep = -1;
    }

    /**
     * Put new piece types on the board (switcheroo variant): see switchTo().
     * Castling rights stay; castling needs a rook on the corner, as always.
     * Undone by _unmake().
     */
    _switch(board) {
      this.history.push({ switched: board, board: this.board, unmoved: this.unmoved, castling: this.castling, ep: this.ep });
      this.board = board.slice();
    }

    /**
     * Play a barter (monopoly variant) without checks: see barter(). Undone by
     * _unmake(). The pieces given are kept in the record (`given`).
     */
    _barter(t) {
      const us = this.turn;
      const b = this.board.slice(), un = this.unmoved.slice();
      this.history.push({ barter: t, given: t.give.map((sq) => this.board[sq]), board: this.board, unmoved: this.unmoved,
        castling: this.castling, ep: this.ep, half: this.half, full: this.full });
      for (const sq of t.give) {
        b[sq] = null;
        un[sq] = false;
        this.castling &= this.rightsMask[sq];
      }
      b[t.to] = us === 'w' ? t.piece.toUpperCase() : t.piece.toLowerCase();
      this.board = b;
      this.unmoved = un;
      this.ep = -1;
      this.half = 0;
      if (us === 'b') this.full++;
      this.turn = opposite(us);
    }

    _unmake() {
      const u = this.history.pop();
      if (!u) return null;
      if (u.barter) {
        this.board = u.board;
        this.unmoved = u.unmoved;
        this.castling = u.castling;
        this.ep = u.ep;
        this.half = u.half;
        this.full = u.full;
        this.turn = opposite(this.turn);
        return null;
      }
      if (u.rotate || u.switched) {
        this.board = u.board;
        this.unmoved = u.unmoved;
        this.castling = u.castling;
        this.ep = u.ep;
        return null;
      }
      const m = u.m, b = this.board, un = this.unmoved;
      this.turn = opposite(this.turn);
      if (m.house || m.pass) {
        if (m.house) this.houses[m.to] = u.house;
        this.ep = u.ep;
        this.half = u.half;
        this.full = u.full;
        return m;
      }
      const us = this.turn;
      un[m.from] = u.unFrom;
      un[m.to] = u.unTo;
      if (m.flag === 'ep') un[m.to + (us === 'w' ? 8 : -8)] = u.unExtra;
      else if (m.flag === 'K') un[m.to + 1] = u.unExtra;
      else if (m.flag === 'Q') un[m.to - 2] = u.unExtra;
      if (this.demotion) {
        const d = this.demoted;
        d[m.from] = u.dFrom; d[m.to] = u.dTo;
        if (m.flag === 'ep') d[m.to + (us === 'w' ? 8 : -8)] = u.dExtra;
      }

      b[m.from] = m.piece;
      if (m.flag === 'ep') {
        b[m.to] = null;
        b[m.to + (us === 'w' ? 8 : -8)] = m.captured;
      } else {
        b[m.to] = m.captured;
      }
      if (m.flag === 'K') {
        b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = null;
      } else if (m.flag === 'Q') {
        b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = null;
      }

      this.castling = u.castling;
      this.ep = u.ep;
      this.half = u.half;
      this.full = u.full;
      return m;
    }

    // ---- Public game API --------------------------------------------------

    /**
     * Play a move given as { from, to, promotion? }, or a house move (catan)
     * as { to, house: 'build' | 'destroy' }. Returns the full move (with
     * .san) or null if illegal.
     */
    move(input) {
      const legal = this.moves();
      const promo = input.promotion || null, house = input.house || null;
      const m = legal.find((x) => (x.house || null) === house && x.to === input.to &&
        (house || (x.from === input.from && (x.promotion || null) === promo)));
      if (!m) return null;
      let san = this._sanBase(m, legal);
      this._make(m);
      if (this.inCheck()) san += this.moves().length ? '+' : '#';
      this.sanHistory.push(san);
      this.keys.push(this.positionKey());
      if (this.drill) this._giveOrder();
      return Object.assign({}, m, { san });
    }

    /**
     * Pikachu: what the piece asked to make `input` ({ from, to, promotion? },
     * a legal move) does instead, or null if it does as it's told. Returns a
     * legal move (same piece, another square), { pass } (it refuses), or
     * { wild } (it jumps to an empty square it can't legally reach). Never
     * leaves the side to move in check. Play the result with move() or
     * disobey().
     */
    rebellion(input, rng = Math.random) {
      if (!this.pikachu || rng() >= REBEL_CHANCE) return null;
      const piece = this.board[input.from];
      if (!piece) return null;
      const legal = this.moves();
      const others = legal.filter((m) => m.from === input.from && m.to !== input.to && !m.house);
      const roll = rng();
      if (roll < WILD_SHARE) {
        const wild = this._wildMoves(input.from);
        if (wild.length) return wild[Math.floor(rng() * wild.length)];
      }
      if (roll < WILD_SHARE + REFUSE_SHARE || !others.length) {
        return this.inCheck() ? null : { from: input.from, to: input.from, piece, pass: true };
      }
      // Another legal square: keep the promotion asked for, if it can.
      const squares = [...new Set(others.map((m) => m.to))];
      const to = squares[Math.floor(rng() * squares.length)];
      const at = others.filter((m) => m.to === to);
      return at.find((m) => m.promotion === (input.promotion || 'q')) || at[0];
    }

    /**
     * Pikachu: empty squares the piece on `from` can't legally move to but
     * could jump to without leaving its king in check. Pawns never land on
     * the 1st or 8th rank (no surprise promotions).
     */
    _wildMoves(from) {
      const piece = this.board[from], us = this.turn;
      if (!piece || colorOf(piece) !== us) return [];
      const legal = new Set(this._legalMoves(false).filter((m) => m.from === from).map((m) => m.to));
      const pawn = piece === 'p' || piece === 'P';
      const out = [];
      for (let to = 0; to < 64; to++) {
        if (to === from || this.board[to] || legal.has(to)) continue;
        if (pawn && (to < 8 || to >= 56)) continue;
        const m = { from, to, piece, captured: null, wild: true };
        this._make(m);
        if (!this.isAttacked(this.kingSquare(us), opposite(us))) out.push(m);
        this._unmake();
      }
      return out;
    }

    /**
     * Pikachu: play a rebellion from rebellion(): { from, pass: true } or
     * { from, to, wild: true }. Returns the move played (with .san), or null
     * if it isn't one the piece could make.
     */
    disobey(input) {
      const piece = this.board[input.from];
      if (!this.pikachu || !piece || colorOf(piece) !== this.turn) return null;
      let m;
      if (input.pass) {
        if (this.inCheck()) return null;
        m = { from: input.from, to: input.from, piece, captured: null, pass: true };
      } else if (input.wild) {
        m = this._wildMoves(input.from).find((x) => x.to === input.to);
        if (!m) return null;
      } else {
        return null;
      }
      // "no." for a refusal; e2~e5 (or Ng1~e5) for a jump nothing allows.
      const type = piece.toLowerCase();
      let san = m.pass ? 'no.' : (type === 'p' ? '' : type.toUpperCase()) + sqName(m.from) + '~' + sqName(m.to);
      this._make(m);
      if (this.inCheck()) san += this.moves().length ? '+' : '#';
      this.sanHistory.push(san);
      this.keys.push(this.positionKey());
      return Object.assign({}, m, { san });
    }

    /** Shift the board (rotate variant), recorded in the history like a move. */
    rotate(axis) {
      if (!ROTATIONS[axis]) throw new Error(`unknown rotation: ${axis}`);
      this._rotate(axis);
      this.keys.push(this.positionKey());
    }

    /**
     * A random switch of piece types (switcheroo variant), as a new board: the
     * pieces of the side to move other than the king are dealt back out to the
     * squares they occupy in a random order. Pawns never go to the 1st or 8th
     * rank (the pieces there are never pawns, so there are always enough others).
     */
    randomSwitch(rng = Math.random) {
      const b = this.board.slice();
      for (const color of [this.turn]) {
        const squares = [];
        for (let sq = 0; sq < 64; sq++) {
          const p = b[sq];
          if (p && colorOf(p) === color && p.toLowerCase() !== 'k') squares.push(sq);
        }
        const types = squares.map((sq) => b[sq]);
        for (let i = types.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [types[i], types[j]] = [types[j], types[i]];
        }
        // Back-rank squares first, each taking the first non-pawn left.
        const edge = (sq) => sq < 8 || sq >= 56;
        for (const sq of squares.filter(edge).concat(squares.filter((s) => !edge(s)))) {
          let i = edge(sq) ? types.findIndex((p) => p.toLowerCase() !== 'p') : 0;
          if (i < 0) i = 0;
          b[sq] = types.splice(i, 1)[0];
        }
      }
      return b;
    }

    /**
     * Switch piece types (switcheroo variant), recorded in the history like a
     * move. `board` may only change the types of the side to move's pieces,
     * and not its king: same squares, same colors, the other side untouched.
     * (So en passant needs no care: the pawn that could be taken never changes.)
     */
    switchTo(board) {
      for (let sq = 0; sq < 64; sq++) {
        const a = this.board[sq], p = board[sq];
        if (a === p) continue;
        if (!a || !p || colorOf(a) !== this.turn || colorOf(p) !== this.turn ||
            a.toLowerCase() === 'k' || p.toLowerCase() === 'k') {
          throw new Error(`bad switch at ${sqName(sq)}`);
        }
      }
      this._switch(board);
      this.keys.push(this.positionKey());
    }

    /** Random switch of piece types (switcheroo variant). Returns the old board. */
    switcheroo(rng = Math.random) {
      const before = this.board.slice();
      this.switchTo(this.randomSwitch(rng));
      return before;
    }

    /**
     * Pieces of `color` that are off the board (captured, or given away in a
     * barter) and not brought back, e.g. ['q', 'p', 'p'] for black. A captured
     * promoted pawn counts as the piece it became.
     */
    offBoard(color) {
      const out = [];
      for (const h of this.history) {
        if (h.m && h.m.captured) {
          if (colorOf(h.m.captured) === color) out.push(h.m.captured);
        } else if (h.barter && colorOf(h.given[0]) === color) {
          out.push(...h.given);
          out.splice(out.indexOf(color === 'w' ? h.barter.piece.toUpperCase() : h.barter.piece.toLowerCase()), 1);
        }
      }
      return out;
    }

    /**
     * Why barter `t` is not allowed for the side to move, or null if it is.
     * t = { piece: 'q' | 'r' | 'b' | 'n' | 'p' (the piece to bring back),
     *       give: [squares of the side to move's pieces to give up],
     *       to: one of those squares, where the piece comes back }.
     */
    barterError(t) {
      const us = this.turn;
      if (this.variant !== 'monopoly') return 'Barters are only allowed in Monopoly.';
      if (!t || !Array.isArray(t.give) || !t.give.length) return 'Offer at least one of your pieces.';
      const piece = String(t.piece || '').toLowerCase();
      if (!'qrbnp'.includes(piece) || !piece) return 'Pick a captured piece to bring back.';
      if (!this.offBoard(us).some((p) => p.toLowerCase() === piece)) return 'That piece has not been captured.';
      if (new Set(t.give).size !== t.give.length) return 'Each piece can only be offered once.';
      for (const sq of t.give) {
        const p = this.board[sq];
        if (!p || colorOf(p) !== us) return 'You can only offer your own pieces.';
        if (p.toLowerCase() === 'k') return 'The king can\'t be offered.';
      }
      if (t.give.length === 1 && this.board[t.give[0]].toLowerCase() === piece) {
        return 'Trading a piece for the same kind of piece changes nothing.';
      }
      if (!t.give.includes(t.to)) return 'The piece must come back on the square of a piece you offer.';
      if (piece === 'p' && (t.to < 8 || t.to >= 56)) return 'A pawn can\'t go on the 1st or 8th rank.';
      this._barter(Object.assign({}, t, { piece }));
      const exposed = this.isAttacked(this.kingSquare(us), opposite(us));
      this._unmake();
      return exposed ? 'That would leave your king in check.' : null;
    }

    /**
     * Play an agreed barter (monopoly variant) as the side to move's move.
     * Returns { barter, san } or null if not allowed (see barterError()).
     * SAN: the piece brought back and its square, then the pieces given,
     * e.g. Q@b1(R+N)+.
     */
    barter(t) {
      if (this.barterError(t)) return null;
      t = { piece: t.piece.toLowerCase(), give: t.give.slice(), to: t.to };
      let san = `${t.piece.toUpperCase()}@${sqName(t.to)}(` +
        t.give.map((sq) => this.board[sq].toUpperCase()).join('+') + ')';
      this._barter(t);
      if (this.inCheck()) san += this.moves().length ? '+' : '#';
      this.sanHistory.push(san);
      this.keys.push(this.positionKey());
      return { barter: t, san };
    }

    /** Takes back the last move, and any board shift or switch that followed it. */
    undo() {
      if (!this.sanHistory.length) return null;
      while (this.history[this.history.length - 1].rotate || this.history[this.history.length - 1].switched) {
        this._unmake();
        this.keys.pop();
      }
      this.sanHistory.pop();
      this.keys.pop();
      // Drill: forget orders past this ply, but keep this one (no re-rolling by undoing).
      this.orders.length = Math.min(this.orders.length, this.sanHistory.length + 1);
      return this._unmake();
    }

    /** The last move, with its squares followed through any later board shifts. */
    lastMove() {
      const shifts = [];
      for (let i = this.history.length - 1; i >= 0; i--) {
        const h = this.history[i];
        if (h.rotate) { shifts.unshift(h.rotate); continue; }
        if (h.switched) continue;
        // A barter has no from-square: the piece came back on `to`.
        if (h.barter) return { from: -1, to: h.barter.to, barter: h.barter };
        let { from, to } = h.m;
        for (const axis of shifts) { from = rotateSq(from, axis); to = rotateSq(to, axis); }
        return Object.assign({}, h.m, { from, to });
      }
      return null;
    }

    _sanBase(m, legal) {
      if (m.flag === 'K') return 'O-O';
      if (m.flag === 'Q') return 'O-O-O';
      // Catan: ⌂e4 builds a house on e4, x⌂e4 destroys the one there.
      if (m.house) return (m.house === 'destroy' ? 'x' : '') + '⌂' + sqName(m.to);
      const type = m.piece.toLowerCase();
      const file = 'abcdefgh'[m.from & 7];
      let s = '';
      if (type === 'p') {
        // Demotion: a demoted pawn moving back can share a target with
        // another pawn (e6 from e5 or e7): name the from-square's rank too.
        const rivals = legal.filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from &&
          (o.from & 7) === (m.from & 7));
        if (m.captured || rivals.length) s += file;
        if (rivals.length) s += 8 - (m.from >> 3);
        if (m.captured) s += 'x';
        s += sqName(m.to);
        if (m.promotion) s += '=' + m.promotion.toUpperCase();
        return s;
      }
      s = type.toUpperCase();
      const rivals = legal.filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      if (rivals.length) {
        const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) s += file;
        else if (!sameRank) s += 8 - (m.from >> 3);
        else s += sqName(m.from);
      }
      if (m.captured) s += 'x';
      s += sqName(m.to);
      // Demotion: show the piece turning into a pawn.
      if (this.demotion && m.becomes) s += '=P';
      return s;
    }

    insufficientMaterial() {
      const pieces = [];
      for (let sq = 0; sq < 64; sq++) {
        const p = this.board[sq];
        if (p && p !== 'k' && p !== 'K') pieces.push({ t: p.toLowerCase(), sq });
      }
      if (!pieces.length) return true;
      // Vatican't: bishops can't capture or give check, so with only bishops
      // left nobody can ever be mated.
      if (this.vaticant && pieces.every((x) => x.t === 'b')) return true;
      if (pieces.length === 1 && (pieces[0].t === 'n' || pieces[0].t === 'b')) return true;
      if (pieces.every((x) => x.t === 'b')) {
        const shade = (sq) => ((sq >> 3) + (sq & 7)) % 2;
        return pieces.every((x) => shade(x.sq) === shade(pieces[0].sq));
      }
      return false;
    }

    /**
     * Smuggle: 'w' or 'b' if that side's king got across and won, 'draw' if
     * both did, otherwise null (also during Black's last move, while Black's
     * king can still get across: see lastChance()).
     */
    smuggleResult() {
      const w = this.kingSquare('w') < 8, b = this.kingSquare('b') >= 56;
      if (b) return w ? 'draw' : 'b';
      if (!w) return null;
      if (this.turn === 'w' || !this.lastChance()) return 'w';
      return null;
    }

    /**
     * Smuggle: White's king is across, it is Black's last move, and Black's
     * king can still get across with it (for a draw).
     */
    lastChance() {
      if (this.turn !== 'b' || this.kingSquare('w') >= 8 || this.kingSquare('b') >= 56) return false;
      return this.kingSquare('b') >= 48 && this.moves().some((m) => m.piece === 'k' && m.to >= 56);
    }

    /** { over, winner ('w' | 'b' | null), reason, check } */
    status() {
      const check = this.inCheck();
      if (this.smuggle) {
        // A king that got across wins, even if the last move also mated.
        const r = this.smuggleResult();
        if (r === 'draw') return { over: true, winner: null, reason: 'both kings getting across', check };
        if (r) return { over: true, winner: r, reason: 'smuggled', check };
      }
      if (!this.moves().length) {
        return check
          ? { over: true, winner: opposite(this.turn), reason: 'checkmate', check }
          : { over: true, winner: null, reason: 'stalemate', check };
      }
      if (this.half >= 100) return { over: true, winner: null, reason: 'the 50-move rule', check };
      // Smuggle: bare kings can still race, so there is no such thing as too little material.
      if (!this.smuggle && this.insufficientMaterial()) return { over: true, winner: null, reason: 'insufficient material', check };
      const key = this.keys[this.keys.length - 1];
      if (this.keys.filter((k) => k === key).length >= 3) {
        return { over: true, winner: null, reason: 'threefold repetition', check };
      }
      return { over: false, winner: null, reason: null, check };
    }

    perft(depth) {
      if (depth === 0) return 1;
      const ms = this.moves();
      if (depth === 1) return ms.length;
      let n = 0;
      for (const m of ms) { this._make(m); n += this.perft(depth - 1); this._unmake(); }
      return n;
    }
  }

  /** Identifies a barter regardless of the order the pieces were offered in. */
  const barterKey = (t) => `${t.piece.toLowerCase()}@${t.to}:${t.give.slice().sort((a, b) => a - b).join(',')}`;

  /**
   * The Crab Opening: one side's first two moves both push a rook pawn two
   * squares (a4 and h4 for White, in either order; a5 and h5 for Black).
   * Takes the game's SAN history.
   */
  function crabOpening(sans) {
    const pair = (a, b) => [a, b].map((s) => (s || '').replace(/[+#]$/, '')).sort().join();
    return pair(sans[0], sans[2]) === 'a4,h4' || pair(sans[1], sans[3]) === 'a5,h5';
  }

  /**
   * The London System: one side's first move pushes the d-pawn two squares
   * and its queen's bishop goes to f4 (f5 for Black) by its third move.
   * Takes the game's SAN history; check marks are ignored.
   */
  function londonSystem(sans) {
    const clean = (s) => (s || '').replace(/[+#]$/, '');
    const side = (first, pawn, bishop) =>
      clean(sans[first]) === pawn && [sans[first + 2], sans[first + 4]].map(clean).includes(bishop);
    return side(0, 'd4', 'Bf4') || side(1, 'd5', 'Bf5');
  }

  /**
   * The French Defense: 1.e4 e6. Takes the game's SAN history; check marks
   * are ignored (not that either move can give check).
   */
  function frenchDefense(sans) {
    const clean = (s) => (s || '').replace(/[+#]$/, '');
    return clean(sans[0]) === 'e4' && clean(sans[1]) === 'e6';
  }

  const api = { Chess, crabOpening, londonSystem, frenchDefense, scatterFen, START_FEN, FRONTIER_FEN, BEHIND_FEN, VARIANTS, ROTATIONS, rotateSq, colorOf, opposite, sqName, sqIndex, barterKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
