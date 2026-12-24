/*
 * Board UI: rendering, click/drag input, promotion picker, bot turns.
 */
(function () {
  'use strict';

  const { Chess, crabOpening, londonSystem, frenchDefense, VARIANTS, ROTATIONS, rotateSq, colorOf, opposite, sqName, barterKey } = window.ChessEngine;
  const AI = window.ChessAI;
  const Schedule = window.ChessSchedule;

  // Solid glyphs for both colors (styled via CSS); ︎ stops the pawn
  // rendering as an emoji on some platforms.
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
  const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const SHIFT_PAUSE = 250; // ms to show the move before the board shifts
  const SHIFT_MS = 700;    // shift animation
  const SWITCH_MS = 600;   // switcheroo animation
  const BOT_PAUSE = 700;   // switcheroo: ms to show the bot's move, and the bot's switched pieces
  const BARTER_MS = 500;   // monopoly: pieces fading out / in
  const REBEL_PAUSE = 900; // pikachu: ms to let a piece's "no." sink in before the game goes on
  const REBEL_MS = 1800;   // pikachu: how long the speech bubble stays up
  const TURN_PAUSE = 400;  // friend mode: ms to show a move before the board turns to the next player
  const TURN_MS = 650;     // friend mode: board turning animation
  const PIECE_NAMES = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' };
  const COLOR_NAMES = { w: 'White', b: 'Black' };

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const statusEl = $('status');
  const movesEl = $('moves');
  const promoEl = $('promo');
  const promoBox = $('promoBox');
  const opponentSelect = $('opponentSelect');
  const colorSelect = $('colorSelect');
  const colorLabel = $('colorLabel');
  const levelLabel = $('levelLabel');
  const levelSelect = $('levelSelect');
  const variantSelect = $('variantSelect');
  const variantInfo = $('variantInfo');
  const scheduleSettings = $('scheduleSettings');
  const scheduleModeText = $('scheduleModeText');
  const scheduleMode = $('scheduleMode');
  const scheduleEvery = $('scheduleEvery');
  const scheduleEveryLabel = $('scheduleEveryLabel');
  const scheduleInfo = $('scheduleInfo');
  const barterEl = $('barter');
  const barterBtn = $('barterBtn');
  const barterTitle = $('barterTitle');
  const barterPool = $('barterPool');
  const barterPlaceLabel = $('barterPlaceLabel');
  const barterPlace = $('barterPlace');
  const barterMsg = $('barterMsg');
  const barterOk = $('barterOk');
  const barterCancel = $('barterCancel');
  const arrestLabel = $('arrestLabel');
  const arrestToggle = $('arrestToggle');
  const housesEl = $('houses');
  const buildBtn = $('buildBtn');
  const destroyBtn = $('destroyBtn');
  const housesMsg = $('housesMsg');
  const coachInfo = $('coachInfo');
  const farStatus = $('farStatus');
  const topBar = $('topBar');

  // ---- Side panel: drawer, collapsed rail, background on/off ---------------

  const appEl = $('app');
  const bgBtn = $('bgBtn');
  const statusBlock = $('statusBlock');
  const boardStatus = $('boardStatus');
  const statusHome = statusBlock.parentNode;
  const statusNext = statusBlock.nextElementSibling;
  const narrow = window.matchMedia('(max-width: 720px)');
  const PANEL_KEY = 'chaosChess.panel';
  let panel = { collapsed: false, bg: true };
  try {
    panel = { ...panel, ...JSON.parse(localStorage.getItem(PANEL_KEY) || '{}') };
  } catch (_) { /* storage blocked or bad data: use the defaults */ }

  /** Show the panel as saved: the rail only on wide screens. */
  function applyPanel() {
    const rail = panel.collapsed && !narrow.matches;
    appEl.classList.toggle('collapsed', rail);
    appEl.classList.toggle('no-bg', !panel.bg);
    bgBtn.setAttribute('aria-pressed', String(panel.bg));
    // With the drawer shut, the status moves above the board.
    if (rail && statusBlock.parentNode !== boardStatus) boardStatus.appendChild(statusBlock);
    if (!rail && statusBlock.parentNode !== statusHome) statusHome.insertBefore(statusBlock, statusNext);
    boardStatus.hidden = !rail;
  }

  function setPanel(change) {
    panel = { ...panel, ...change };
    try { localStorage.setItem(PANEL_KEY, JSON.stringify(panel)); } catch (_) { /* not saved, still applied */ }
    applyPanel();
  }

  $('collapseBtn').addEventListener('click', () => setPanel({ collapsed: true }));
  $('expandBtn').addEventListener('click', () => setPanel({ collapsed: false }));
  bgBtn.addEventListener('click', () => setPanel({ bg: !panel.bg }));
  narrow.addEventListener('change', applyPanel);
  applyPanel();

  // ---- Palette and dark mode (applied by js/palettes.js) -------------------

  const paletteSelect = $('paletteSelect');
  const modeBtn = $('modeBtn');
  for (const p of Palettes.list) paletteSelect.add(new Option(p.name, p.id));
  function syncLook() {
    const look = Palettes.get();
    paletteSelect.value = look.palette;
    modeBtn.setAttribute('aria-pressed', String(look.dark));
  }
  paletteSelect.addEventListener('change', () => {
    const pieces = document.documentElement.dataset.pieces;
    Palettes.set({ palette: paletteSelect.value });
    syncLook();
    // A palette with its own piece art (TUNA) needs the pieces redrawn.
    if (document.documentElement.dataset.pieces !== pieces) render();
  });
  modeBtn.addEventListener('click', () => { Palettes.set({ dark: !Palettes.get().dark }); syncLook(); });
  syncLook();

  for (const [key, v] of Object.entries(VARIANTS)) {
    variantSelect.add(new Option(v.name, key));
  }
  // Keep the last picked variant across refreshes. Training mode is listed
  // first, but isn't the default.
  const VARIANT_KEY = 'chaosChess.variant';
  let savedVariant = null;
  try { savedVariant = localStorage.getItem(VARIANT_KEY); } catch (_) { /* storage blocked */ }
  variantSelect.value = Object.hasOwn(VARIANTS, savedVariant) ? savedVariant : 'standard';
  // Each timed variant starts from its own default interval.
  const defaultEvery = () => (variantSelect.value === 'flipflop' ? Schedule.FLIP_EVERY : Schedule.DEFAULT_EVERY);
  scheduleEvery.value = defaultEvery();
  variantSelect.addEventListener('change', () => {
    scheduleEvery.value = defaultEvery();
    try { localStorage.setItem(VARIANT_KEY, variantSelect.value); } catch (_) { /* not saved */ }
  });
  // ...and whether the last game was against the bot or a friend.
  const OPPONENT_KEY = 'chaosChess.opponent';
  try { if (localStorage.getItem(OPPONENT_KEY) === 'friend') opponentSelect.value = 'friend'; } catch (_) { /* storage blocked */ }
  opponentSelect.addEventListener('change', () => {
    try { localStorage.setItem(OPPONENT_KEY, opponentSelect.value); } catch (_) { /* not saved */ }
  });
  const undoBtn = $('undoBtn');

  let game = new Chess();
  let startColor = 'w';    // the color the player starts the game with
  let playerColor = 'w';   // the color the player controls right now
  let flipped = false;     // board turned around by the Flip button
  let orientation = 'w';
  // Friend mode: two people take turns on this device, and the board turns
  // to face whoever moves next.
  let friend = false;
  let facing = 'w';        // the side the board faces (before the Flip button)
  let turning = false;     // waiting to turn the board to the next player
  let turnAnim = null;     // the board's turning animation, while it runs
  // On a phone or tablet, friends sit at either end instead: the board stays
  // put, and the far player's pieces, name and status face them.
  const tabletopMedia = window.matchMedia('(max-width: 720px), (pointer: coarse)');
  const tabletop = () => friend && tabletopMedia.matches;
  let upside = null;       // tabletop: the color whose pieces are drawn upside down (the far end's)
  let flipSchedule = null; // flip-flop variant: when the sides swap
  let rotSchedule = null;  // rotating variant: when the board shifts
  const rotAxis = 'cols';  // ...and which way (ROTATIONS key): always columns
  let animating = false;   // a board shift or piece switch is being shown
  let selected = null;     // selected square index
  let selectedMoves = [];  // legal moves from the selected square
  let thinking = false;
  let gameToken = 0;       // bumps on new game / undo so stale bot replies are ignored
  let drag = null;
  // Monopoly barters
  let barterDraft = null;  // the player's offer being put together: { piece, give: [sq], to }
  let incoming = null;     // the bot's offer waiting for the player: { barter, move }
  let offeredAt = -1;      // ply at which the player last made an offer (one per turn)
  let declined = [];       // barterKeys of bot offers the player turned down
  let barterNote = null;   // { text, ply }: shown in the status until the next move
  let considering = null;  // the player's offer the bot is thinking about
  // Catan houses
  let houseMode = null;    // 'build' | 'destroy' while the player picks a square
  // Training variant
  let coach = null;        // { key, hint }: the coach's hint for the position `key` (hint null while thinking)

  // ---- Bot (Web Worker when available, otherwise on the main thread) ------

  let worker = null;
  let pending = null;
  let requestId = 0;
  try {
    worker = new Worker('js/worker.js');
    worker.onmessage = (e) => {
      if (pending && e.data.id === pending.id) {
        const done = pending.done;
        pending = null;
        done(e.data);
      }
    };
    worker.onerror = (e) => {
      // e.g. opened via file:// where workers are blocked: fall back.
      e.preventDefault();
      worker = null;
      if (pending) {
        const { done, request } = pending;
        pending = null;
        setTimeout(() => done(AI.runTask(game, request)), 0);
      }
    };
  } catch (_) {
    worker = null;
  }

  /** Send a request to the bot (see ChessAI.runTask); `done` gets the result. */
  function requestBot(request, done) {
    request.level = levelSelect.value;
    if (worker) {
      pending = { id: ++requestId, done, request };
      worker.postMessage({ id: pending.id, snapshot: game.snapshot(), request });
    } else {
      // Let the "thinking" status paint before the synchronous search.
      setTimeout(() => done(AI.runTask(game, request)), 30);
    }
  }

  /**
   * Search options for the side to move. Flip-flop: on the last move before a
   * swap, play for the side taken over next. Rotating: on the last move before
   * a shift, judge moves after the shift.
   */
  function moveOptions() {
    const next = game.sanHistory.length + 1;
    return {
      handOver: !!flipSchedule && flipSchedule.isSwapPoint(next),
      rotate: rotSchedule && rotSchedule.isSwapPoint(next) ? rotAxis : null,
    };
  }

  function requestBotMove(done) {
    // Monopoly: the bot may want to offer a barter before moving.
    const task = game.variant === 'monopoly' ? 'turn' : 'move';
    requestBot({ task, options: moveOptions(), declined }, done);
  }

  // ---- Training variant coach (its own worker, so it never holds up the bot) --

  let coachWorker = null;
  let coachPending = null; // { id, done, request }
  try {
    coachWorker = new Worker('js/worker.js');
    coachWorker.onmessage = (e) => {
      if (coachPending && e.data.id === coachPending.id) {
        const done = coachPending.done;
        coachPending = null;
        done(e.data);
      }
    };
    coachWorker.onerror = (e) => {
      e.preventDefault();
      coachWorker = null;
      if (coachPending) {
        const { done, request, snapshot } = coachPending;
        coachPending = null;
        request.level = 'coachLite';
        setTimeout(() => done(AI.runTask(Chess.fromSnapshot(snapshot), request)), 0);
      }
    };
  } catch (_) {
    coachWorker = null;
  }

  /** The position the coach is asked about: changes with every move, switch, undo or new game. */
  const coachKey = () => `${gameToken}:${game.sanHistory.length}:${game.fen()}`;

  /** Training: ask the coach about the player's move, unless it already was. */
  function maybeCoach() {
    if (game.variant !== 'training' || !canPlayerMove()) return;
    const key = coachKey();
    if (coach && coach.key === key) return;
    coach = { key, hint: null };
    const request = { task: 'hint', level: 'coach', options: moveOptions() };
    const snapshot = game.snapshot();
    const done = ({ hint }) => {
      if (!coach || coach.key !== key) return; // the game moved on
      coach.hint = hint || { none: true };
      render();
    };
    if (coachWorker) {
      coachPending = { id: ++requestId, done, request, snapshot };
      coachWorker.postMessage({ id: coachPending.id, snapshot, request });
    } else {
      // Let "thinking" paint first; a lighter search, since it blocks the page.
      request.level = 'coachLite';
      setTimeout(() => done(AI.runTask(Chess.fromSnapshot(snapshot), request)), 30);
    }
  }

  // ---- Flip-flop sides ----------------------------------------------------

  /** The player's color once `plies` moves have been played. */
  function colorAt(plies) {
    if (!flipSchedule) return startColor;
    return flipSchedule.swapsBy(plies) % 2 ? opposite(startColor) : startColor;
  }

  /**
   * The swap point the player hasn't seen yet: the sides swapped after the
   * last move, or after the one before it (when the bot moved right after the
   * swap; with a friend, both saw it happen). 0 if none.
   */
  function recentSwap() {
    const n = game.sanHistory.length;
    if (!flipSchedule || game.status().over) return 0;
    if (n > 0 && flipSchedule.isSwapPoint(n)) return n;
    if (!friend && n > 1 && flipSchedule.isSwapPoint(n - 1)) return n - 1;
    return 0;
  }
  let flashedSwap = 0; // swap point the status already flashed for

  function syncSides() {
    upside = null;
    if (friend) {
      playerColor = game.turn; // whoever is to move is at the board
      if (tabletop()) facing = 'w';
      orientation = flipped ? opposite(facing) : facing;
      if (tabletop()) upside = opposite(orientation);
      return;
    }
    // A move that ends the game ends it before any swap.
    const n = game.sanHistory.length;
    playerColor = colorAt(game.status().over ? Math.max(0, n - 1) : n);
    orientation = flipped ? opposite(playerColor) : playerColor;
  }

  function maybeBotMove() {
    syncSides();
    if (friend) { faceMover(); return; }
    if (game.turn === playerColor || game.status().over) return;
    thinking = true;
    render();
    const token = gameToken;
    requestBotMove(({ move, barter }) => {
      if (token !== gameToken) return;
      thinking = false;
      if (barter) {
        // Monopoly: ask the player first; the move is played if they decline.
        incoming = { barter, move };
        render();
        return;
      }
      const played = move && command(move);
      render();
      afterRebel(played, () => morph(played, advance)); // flip-flop: after a swap the bot may move again
    });
  }

  // ---- Friend mode: turn the board to the next player ---------------------

  /** Turn the board to face the side to move (after a moment to see the last move), then call done. */
  function faceMover(done = () => {}) {
    if (game.status().over || facing === game.turn || tabletop()) { done(); return; }
    const token = gameToken;
    const still = reducedMotion();
    turning = true;
    render();
    const finish = () => {
      turning = false;
      render();
      done();
    };
    setTimeout(() => {
      if (token !== gameToken) return;
      facing = game.turn;
      if (still) { finish(); return; }
      boardEl.classList.add('turning');
      const anim = turnAnim = boardEl.animate(TURN_FRAMES, TURN_OPTS);
      render();
      anim.onfinish = () => {
        if (anim !== turnAnim) return;
        turnAnim = null;
        boardEl.classList.remove('turning');
        if (token === gameToken) finish();
      };
    }, still ? 0 : TURN_PAUSE);
  }
  const TURN_OPTS = { duration: TURN_MS, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' };
  // Half a turn, with the shadow's offset turned back the other way so it keeps falling below the board.
  const TURN_FRAMES = Array.from({ length: 13 }, (_, k) => {
    const deg = -180 + 15 * k, rad = (deg * Math.PI) / 180;
    const x = (20 * Math.sin(rad)).toFixed(2), y = (20 * Math.cos(rad)).toFixed(2);
    return { transform: `rotate(${deg}deg)`, boxShadow: `${x}px ${y}px 50px var(--shadow)` };
  });

  /** While the board turns, turn what's on each square the other way so it stays upright (again after each render). */
  function counterTurn() {
    if (!turnAnim) return;
    for (const el of boardEl.querySelectorAll('.sq > :not(.coord)')) {
      el.animate([{ transform: 'rotate(180deg)' }, { transform: 'rotate(0deg)' }], TURN_OPTS).currentTime = turnAnim.currentTime;
    }
  }

  function stopTurning() {
    turning = false;
    if (turnAnim) turnAnim.cancel();
    turnAnim = null;
    boardEl.classList.remove('turning');
  }

  // ---- Rotating board -----------------------------------------------------

  /** After any move: shift the board or switch the pieces if due, then let the bot move. */
  function advance() {
    // A move that ends the game ends it before any shift or switch.
    const n = game.sanHistory.length;
    if (game.status().over) maybeBotMove();
    else if (rotSchedule && rotSchedule.isSwapPoint(n)) shiftBoard(maybeBotMove);
    // Switcheroo: both sides make their first move as in standard chess.
    // Friend mode: the next player sees their pieces switch, so turn the board first.
    else if (game.variant === 'switcheroo' && n >= 2 && friend) faceMover(() => switchPieces(() => {}));
    else if (game.variant === 'switcheroo' && n >= 2) switchPieces(maybeBotMove);
    else maybeBotMove();
  }

  /**
   * Kirby: spin the piece that just captured from its old type into the type
   * it took on (render() has already drawn the new type), then call done.
   */
  function morph(m, done) {
    const pieceEl = m && m.becomes && !reducedMotion() && boardEl.querySelector(`[data-sq="${m.to}"] .piece`);
    if (!pieceEl) { done(); return; }
    const token = gameToken;
    setTimeout(() => { if (token === gameToken) done(); }, SWITCH_MS);
    pieceEl.innerHTML = pieceArt(m.piece);
    pieceEl.animate([
      { transform: 'rotateY(0deg) scale(1)' },
      { transform: 'rotateY(90deg) scale(1.2)' },
    ], { duration: SWITCH_MS / 2, easing: 'ease-in' }).onfinish = () => {
      if (!pieceEl.isConnected) return;
      pieceEl.innerHTML = pieceArt(m.becomes);
      pieceEl.animate([
        { transform: 'rotateY(-90deg) scale(1.2)' },
        { transform: 'rotateY(0deg) scale(1)' },
      ], { duration: SWITCH_MS / 2, easing: 'ease-out' });
    };
  }

  const reducedMotion = () => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function shiftBoard(done) {
    const token = gameToken;
    const still = reducedMotion();
    animating = true;
    render();
    setTimeout(() => {
      if (token !== gameToken) return;
      const before = game.board.slice();
      game.rotate(rotAxis);
      render();
      if (!still) animateShift(before, rotAxis);
      setTimeout(() => {
        if (token !== gameToken) return;
        animating = false;
        render();
        done();
      }, still ? 0 : SHIFT_MS);
    }, still ? 0 : SHIFT_PAUSE);
  }

  // ---- Switcheroo ---------------------------------------------------------

  function switchPieces(done) {
    const token = gameToken;
    const still = reducedMotion();
    const mine = game.turn === playerColor; // the player's pieces switch (so the bot just moved)
    animating = true;
    render();
    setTimeout(() => {
      if (token !== gameToken) return;
      const before = game.switcheroo();
      render();
      if (!still) {
        // Spin each piece that changed type, showing the old type until halfway.
        for (let sq = 0; sq < 64; sq++) {
          if (before[sq] === game.board[sq]) continue;
          const pieceEl = boardEl.querySelector(`[data-sq="${sq}"] .piece`);
          pieceEl.innerHTML = pieceArt(before[sq]);
          pieceEl.animate([
            { transform: 'rotateY(0deg) scale(1)' },
            { transform: 'rotateY(90deg) scale(1.15)' },
          ], { duration: SWITCH_MS / 2, easing: 'ease-in' }).onfinish = () => {
            pieceEl.innerHTML = pieceArt(game.board[sq]);
            pieceEl.animate([
              { transform: 'rotateY(-90deg) scale(1.15)' },
              { transform: 'rotateY(0deg) scale(1)' },
            ], { duration: SWITCH_MS / 2, easing: 'ease-out' });
          };
        }
      }
      setTimeout(() => {
        if (token !== gameToken) return;
        animating = false;
        render();
        // Let the player see the bot's new pieces before it moves.
        if (mine) done();
        else setTimeout(() => { if (token === gameToken) done(); }, BOT_PAUSE);
      }, still ? 0 : SWITCH_MS);
    }, mine && !friend ? BOT_PAUSE : still ? 0 : SHIFT_PAUSE); // let the player see the bot's move first
  }

  /**
   * Slide the pieces from where they were (`before`) to the squares they were
   * shifted to, which render() has already drawn. Pieces that wrap around
   * slide in from outside the board while a copy slides off the far edge.
   */
  function animateShift(before, axis) {
    const [dr, dc] = ROTATIONS[axis];
    const dir = orientation === 'w' ? 1 : -1;
    const sx = dc * dir, sy = dr * dir; // shift on screen, in squares
    const size = boardEl.clientWidth / 8;
    // Screen column and row of a square.
    const pos = (sq) => (dir === 1 ? [sq & 7, sq >> 3] : [7 - (sq & 7), 7 - (sq >> 3)]);
    const slide = (el, [x0, y0], [x1, y1]) => {
      // An upside-down piece is turned after its transform, so it slides the other way round.
      const k = el.classList.contains('upside') ? -size : size;
      return el.animate([
        { transform: `translate(${x0 * k}px, ${y0 * k}px)` },
        { transform: `translate(${x1 * k}px, ${y1 * k}px)` },
      ], { duration: SHIFT_MS, easing: 'ease-in-out' });
    };

    for (let from = 0; from < 64; from++) {
      const p = before[from];
      if (!p) continue;
      const to = rotateSq(from, axis);
      const cell = boardEl.querySelector(`[data-sq="${to}"]`);
      // Show the piece as it was until the end (a pawn becomes a queen afterwards).
      cell.querySelector('.piece').outerHTML = pieceHTML(p);
      slide(cell.querySelector('.piece'), [-sx, -sy], [0, 0]);

      const [fx, fy] = pos(from), [tx, ty] = pos(to);
      if (fx + sx !== tx || fy + sy !== ty) {
        const leaving = document.createElement('div');
        leaving.className = 'leaving';
        leaving.innerHTML = pieceHTML(p);
        cell.appendChild(leaving);
        slide(leaving, [fx - tx, fy - ty], [fx - tx + sx, fy - ty + sy]);
      }
    }
  }

  /** Ply after which the board last shifted, if the player hasn't seen it yet (cf. recentSwap). */
  function recentShift() {
    const n = game.sanHistory.length;
    if (!rotSchedule || animating || game.status().over) return 0;
    if (n > 0 && rotSchedule.isSwapPoint(n)) return n;
    if (!friend && n > 1 && rotSchedule.isSwapPoint(n - 1)) return n - 1;
    return 0;
  }

  /** King of the player who just moved, if a shift or switch left it in check. -1 if none. */
  function exposedKing() {
    if (!rotSchedule && game.variant !== 'switcheroo') return -1;
    const k = game.kingSquare(opposite(game.turn));
    return game.isAttacked(k, game.turn) ? k : -1;
  }

  // ---- Monopoly barters ---------------------------------------------------

  /** Captured piece types of `color` with counts, best first: [['q', 1], ['p', 3]]. */
  function poolOf(color) {
    const counts = new Map();
    for (const p of game.offBoard(color)) {
      const t = p.toLowerCase();
      counts.set(t, (counts.get(t) || 0) + 1);
    }
    return [...'qrbnp'].filter((t) => counts.has(t)).map((t) => [t, counts.get(t)]);
  }

  const canBarter = () => game.variant === 'monopoly' && canPlayerMove() &&
    offeredAt !== game.sanHistory.length && poolOf(playerColor).length > 0;

  function startBarter() {
    if (!canBarter()) return;
    clearSelection();
    const pool = poolOf(playerColor);
    barterDraft = { piece: pool.length === 1 ? pool[0][0] : null, give: [], to: null };
    render();
  }

  function cancelBarter() {
    barterDraft = null;
    render();
  }

  function toggleOffer(sq) {
    const d = barterDraft;
    const i = d.give.indexOf(sq);
    if (i >= 0) d.give.splice(i, 1);
    else d.give.push(sq);
    fixPlace();
    render();
  }

  /** Keep the draft's landing square among the pieces offered, preferring one that works. */
  function fixPlace() {
    const d = barterDraft;
    const works = (to) => d.piece && !game.barterError(Object.assign({}, d, { to }));
    if (d.give.includes(d.to) && works(d.to)) return;
    const ok = d.give.find(works);
    if (ok !== undefined) d.to = ok;
    else if (!d.give.includes(d.to)) d.to = d.give.length ? d.give[0] : null;
  }

  function proposeBarter() {
    const d = barterDraft;
    if (!d || game.barterError(d)) return;
    const barter = { piece: d.piece, give: d.give.slice(), to: d.to };
    const token = gameToken;
    offeredAt = game.sanHistory.length;
    barterDraft = null;
    if (friend) {
      // The other player decides, at the same board.
      incoming = { barter, move: null };
      render();
      return;
    }
    considering = barter;
    thinking = true;
    render();
    requestBot({ task: 'judge', barter }, ({ accept }) => {
      if (token !== gameToken) return;
      thinking = false;
      considering = null;
      if (accept) {
        playBarter(barter, 'The bot accepted your trade!');
      } else {
        barterNote = { text: 'The bot declined your trade.', ply: game.sanHistory.length };
        render();
      }
    });
  }

  /** The bot's offer: accept it, or decline and let the bot play its move. */
  function answerOffer(accept) {
    if (!incoming) return;
    const { barter, move } = incoming;
    incoming = null;
    if (accept) {
      playBarter(barter, friend ? 'Trade accepted!' : 'Trade done.');
      return;
    }
    if (friend) {
      // Declined: the player who offered makes a move instead.
      barterNote = { text: 'Trade declined.', ply: game.sanHistory.length };
      render();
      return;
    }
    declined.push(barterKey(barter));
    if (move) game.move(move);
    render();
    advance();
  }

  /** Play an agreed barter (by the side to move), animate it, then carry on. */
  function playBarter(barter, note) {
    const token = gameToken;
    const still = reducedMotion();
    const before = game.board.slice();
    game.barter(barter);
    barterNote = { text: note, ply: game.sanHistory.length };
    clearSelection();
    animating = true;
    render();
    if (!still) animateBarter(before, barter);
    setTimeout(() => {
      if (token !== gameToken) return;
      animating = false;
      render();
      advance();
    }, still ? 0 : BARTER_MS);
  }

  /** The pieces given fade away; the returning piece grows in on its square. */
  function animateBarter(before, barter) {
    const opts = { duration: BARTER_MS, easing: 'ease-in-out' };
    for (const sq of barter.give) {
      const cell = boardEl.querySelector(`[data-sq="${sq}"]`);
      const leaving = document.createElement('div');
      leaving.className = 'leaving';
      leaving.innerHTML = pieceHTML(before[sq]);
      cell.appendChild(leaving);
      leaving.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.4)' }], opts)
        .onfinish = () => leaving.remove();
    }
    const arriving = boardEl.querySelector(`[data-sq="${barter.to}"] .piece`);
    if (arriving) {
      arriving.animate([{ opacity: 0, transform: 'scale(0.3)' }, { opacity: 1, transform: 'scale(1)' }],
        Object.assign({}, opts, { easing: 'cubic-bezier(.3,1.5,.6,1)' }));
    }
  }

  /** "rook b1 + knight c3 to bring back the queen on b1" */
  function describeBarter(b) {
    const given = b.give.map((sq) => `${PIECE_NAMES[game.board[sq].toLowerCase()]} ${sqName(sq)}`).join(' + ');
    return `${given} to bring back the ${PIECE_NAMES[b.piece]} on ${sqName(b.to)}`;
  }

  function renderBarter() {
    const on = game.variant === 'monopoly';
    barterEl.hidden = !on;
    if (!on) return;
    const d = barterDraft;
    const n = game.sanHistory.length;
    barterBtn.hidden = !!(d || incoming);
    barterBtn.disabled = !canBarter();
    barterPool.hidden = !d;
    barterPlaceLabel.hidden = !d || d.give.length < 2;
    barterOk.parentElement.hidden = !(d || incoming);

    if (incoming && friend) {
      const by = COLOR_NAMES[game.turn];
      barterTitle.textContent = `${by} offers a trade`;
      barterMsg.textContent = `${by} gives up its ${describeBarter(incoming.barter)}. ` +
        `${COLOR_NAMES[opposite(game.turn)]} decides.`;
      barterOk.textContent = 'Accept';
      barterCancel.textContent = 'Decline';
      barterOk.disabled = false;
      return;
    }
    if (incoming) {
      barterTitle.textContent = 'The bot offers a trade';
      barterMsg.textContent = `The bot gives up its ${describeBarter(incoming.barter)}. ` +
        'If you decline, it makes a regular move.';
      barterOk.textContent = 'Accept';
      barterCancel.textContent = 'Decline';
      barterOk.disabled = false;
      return;
    }
    if (!d) {
      barterTitle.textContent = 'Trade';
      if (considering) barterMsg.textContent = `You offered your ${describeBarter(considering)}.`;
      else if (!poolOf(playerColor).length) barterMsg.textContent = 'None of your pieces has been captured yet.';
      else if (offeredAt === n && game.turn === playerColor) barterMsg.textContent = 'One offer per turn: make a move.';
      else barterMsg.textContent = 'Give up some of your pieces to get a captured one back.';
      return;
    }

    barterTitle.textContent = 'Propose a trade';
    barterPool.innerHTML = '';
    for (const [t, count] of poolOf(playerColor)) {
      const btn = document.createElement('button');
      btn.className = d.piece === t ? 'selected' : '';
      btn.setAttribute('aria-pressed', String(d.piece === t));
      btn.setAttribute('aria-label', `Bring back a ${PIECE_NAMES[t]}`);
      btn.innerHTML = pieceHTML(playerColor === 'w' ? t.toUpperCase() : t) +
        (count > 1 ? `<span class="count">×${count}</span>` : '');
      btn.addEventListener('click', () => {
        d.piece = t;
        fixPlace();
        render();
      });
      barterPool.appendChild(btn);
    }
    barterPlace.innerHTML = '';
    for (const sq of d.give) {
      barterPlace.add(new Option(`${sqName(sq)} (now a ${PIECE_NAMES[game.board[sq].toLowerCase()]})`, String(sq), false, sq === d.to));
    }
    let err = null;
    if (!d.piece) err = 'Pick the captured piece to bring back.';
    else if (!d.give.length) err = 'Now click the pieces on the board you offer for it (not the king).';
    else err = game.barterError(d);
    barterMsg.textContent = err || `You give up your ${describeBarter(d)}.`;
    barterOk.textContent = 'Offer';
    barterCancel.textContent = 'Cancel';
    barterOk.disabled = !!err;
  }

  barterBtn.addEventListener('click', startBarter);
  barterOk.addEventListener('click', () => (incoming ? answerOffer(true) : proposeBarter()));
  barterCancel.addEventListener('click', () => (incoming ? answerOffer(false) : cancelBarter()));
  barterPlace.addEventListener('change', () => {
    if (!barterDraft) return;
    barterDraft.to = Number(barterPlace.value);
    render();
  });

  // ---- Catan houses -------------------------------------------------------

  /** The player's house moves of one kind ('build' | 'destroy'). */
  const houseMoves = (kind) => (game.catan && canPlayerMove() ? game.moves().filter((m) => m.house === kind) : []);

  function toggleHouseMode(kind) {
    if (!canPlayerMove()) return;
    houseMode = houseMode === kind ? null : kind;
    selected = null;
    selectedMoves = [];
    render();
  }

  function renderHouses() {
    housesEl.hidden = !game.catan;
    if (!game.catan) return;
    const counts = { build: houseMoves('build').length, destroy: houseMoves('destroy').length };
    if (houseMode && !counts[houseMode]) houseMode = null;
    for (const [btn, kind] of [[buildBtn, 'build'], [destroyBtn, 'destroy']]) {
      btn.disabled = !counts[kind];
      btn.setAttribute('aria-pressed', String(houseMode === kind));
    }
    const own = game.houses.filter((h) => h === playerColor).length;
    const theirs = game.houses.filter((h) => h && h !== playerColor).length;
    if (houseMode === 'build') {
      housesMsg.textContent = 'Click a highlighted square to build a house there (squares your pieces can see). ' +
        'Click the button again to cancel.';
    } else if (houseMode === 'destroy') {
      housesMsg.textContent = 'Click a highlighted house to destroy it. Click the button again to cancel.';
    } else if (friend) {
      const count = (c) => game.houses.filter((h) => h === c).length;
      housesMsg.textContent = `Instead of moving, build or destroy a house. White has ${count('w')}, Black has ${count('b')}.`;
    } else {
      housesMsg.textContent = `Instead of moving, build or destroy a house. You have ${own} house${own === 1 ? '' : 's'}, ` +
        `the bot has ${theirs}.`;
    }
  }

  buildBtn.addEventListener('click', () => toggleHouseMode('build'));
  destroyBtn.addEventListener('click', () => toggleHouseMode('destroy'));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && houseMode) { houseMode = null; render(); }
  });

  const HOUSE_PATH = 'M50 6 L94 44 H82 V94 H18 V44 H6 Z';
  const BURST_MS = 650;
  let burstPly = -1; // plies already seen (-1: none yet), so a destroyed house bursts only once

  /** Catan: the house just destroyed on sq swells and flies apart into shards. */
  function burstHouse(sq) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sqEl = boardEl.querySelector(`[data-sq="${sq}"]`);
    // Who owned it: the history entry that destroyed it remembers.
    const rec = [...game.history].reverse().find((h) => h.m && h.m.house);
    if (!sqEl || !rec || !rec.house) return;
    const burst = document.createElement('div');
    burst.className = `house-burst ${rec.house === 'w' ? 'white' : 'black'}`;
    Object.assign(burst.style, {
      left: `${sqEl.offsetLeft}px`, top: `${sqEl.offsetTop}px`,
      width: `${sqEl.offsetWidth}px`, height: `${sqEl.offsetHeight}px`,
    });
    burst.innerHTML = `<svg class="house" viewBox="0 0 100 100" aria-hidden="true"><path d="${HOUSE_PATH}"/></svg>`;
    const ease = 'cubic-bezier(0.2, 0.8, 0.3, 1)';
    burst.firstChild.animate([
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(1.25)', opacity: 0.9, offset: 0.3 },
      { transform: 'scale(1.5)', opacity: 0 },
    ], { duration: BURST_MS * 0.7, easing: ease, fill: 'forwards' });
    const n = 10;
    for (let i = 0; i < n; i++) {
      const shard = document.createElement('span');
      shard.className = 'shard';
      const a = (i / n) * 2 * Math.PI + Math.random() * 0.5;
      const d = sqEl.offsetWidth * (0.55 + Math.random() * 0.45);
      const spin = (Math.random() - 0.5) * 540;
      shard.animate([
        { transform: 'translate(-50%, -50%) rotate(0deg) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) ` +
          `rotate(${spin}deg) scale(0.4)`, opacity: 0 },
      ], { duration: BURST_MS, easing: ease, fill: 'forwards' });
      burst.appendChild(shard);
    }
    boardEl.parentElement.appendChild(burst);
    setTimeout(() => burst.remove(), BURST_MS + 50);
  }
  // ---- Soleanna: move and capture effects ---------------------------------
  // Only with a palette that asks for them (data-fx="soleanna" on <html>).
  // White zips over with a speed streak; black blinks out and warps in. A
  // capture spills gold rings and brings out the next of seven gems, and every
  // seventh capture lights the capturing side up gold for a moment.

  let fxPly = -1;   // plies already seen, so a move's effect plays once (not on undo or re-render)
  let fxRuns = [];  // animations on board pieces, put back after each render: { sel, frames, opts, t0 }
  const GEMS = [
    { base: '#2ecc71', light: '#a6f7c6', dark: '#11803f', glow: 'rgba(46,204,113,.7)' },
    { base: '#ef3340', light: '#ffa3aa', dark: '#9c1019', glow: 'rgba(239,51,64,.65)' },
    { base: '#2f6bff', light: '#a8c3ff', dark: '#163ea8', glow: 'rgba(47,107,255,.65)' },
    { base: '#35d3ec', light: '#bdf6ff', dark: '#0b879c', glow: 'rgba(53,211,236,.7)' },
    { base: '#ffd21f', light: '#fff3a8', dark: '#b88a00', glow: 'rgba(255,210,31,.75)' },
    { base: '#a84cf0', light: '#dcb4ff', dark: '#641aa8', glow: 'rgba(168,76,240,.65)' },
    { base: '#e4eaf3', light: '#ffffff', dark: '#8a97ab', glow: 'rgba(255,255,255,.85)' },
  ];
  const RING_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true">' +
    '<circle cx="20" cy="20" r="15" fill="none" stroke="url(#fx-gold)" stroke-width="6"/>' +
    '<path d="M9 13 A14 14 0 0 1 17 6.5" fill="none" stroke="#fffbe0" stroke-width="2" stroke-linecap="round"/></svg>';
  const STAR_SVG = '<svg viewBox="0 0 90 90" aria-hidden="true">' +
    '<path d="M45 0 L52 38 L90 45 L52 52 L45 90 L38 52 L0 45 L38 38 Z" fill="#fff6c2"/></svg>';
  const gemSVG = (g) => '<svg viewBox="0 0 40 40" aria-hidden="true">' +
    `<path d="M12 6 L28 6 L36 15 L20 35 L4 15 Z" fill="${g.base}"/>` +
    `<path d="M15 6 L25 6 L28 15 L12 15 Z" fill="${g.light}"/>` +
    `<path d="M25 6 L28 6 L36 15 L28 15 Z" fill="${g.dark}"/>` +
    `<path d="M4 15 L12 15 L20 35 Z" fill="${g.light}" opacity=".55"/>` +
    `<path d="M28 15 L36 15 L20 35 Z" fill="${g.dark}"/>` +
    `<path d="M12 6 L28 6 L36 15 L20 35 L4 15 Z" fill="none" stroke="${g.dark}" stroke-linejoin="round"/>` +
    '<path d="M17 3 L18 7 L22 8 L18 9 L17 13 L16 9 L12 8 L16 7 Z" fill="#fff"/></svg>';
  const COIN = [{ transform: 'perspective(120px) rotateY(0deg)' }, { transform: 'perspective(120px) rotateY(360deg)' }];

  /** The rings' gold gradient, defined once for the whole page. */
  function fxDefs() {
    if (document.getElementById('fx-gold')) return;
    document.body.insertAdjacentHTML('beforeend',
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
      '<linearGradient id="fx-gold" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fff7c2"/><stop offset=".32" stop-color="#ffd21f"/>' +
      '<stop offset=".62" stop-color="#e09a00"/><stop offset=".82" stop-color="#fff0a0"/>' +
      '<stop offset="1" stop-color="#b87800"/></linearGradient></defs></svg>');
  }

  /** Animate pieces on the board matching `sel`, and again after each render until it ends. */
  function fxPieces(sel, frames, opts) {
    const run = { sel, frames, opts, t0: performance.now() };
    fxRuns.push(run);
    for (const el of boardEl.querySelectorAll(sel)) el.animate(frames, opts);
    setTimeout(() => { fxRuns = fxRuns.filter((r) => r !== run); }, (opts.delay || 0) + opts.duration);
  }
  /** After a render: pick up running piece effects where they were. */
  function replayFx() {
    const now = performance.now();
    for (const r of fxRuns) {
      for (const el of boardEl.querySelectorAll(r.sel)) el.animate(r.frames, r.opts).currentTime = now - r.t0;
    }
  }

  function moveFx(m) {
    if (document.documentElement.dataset.fx !== 'soleanna' || reducedMotion()) return;
    if (!m || m.from < 0 || m.house || !m.piece) return;
    const fromEl = boardEl.querySelector(`[data-sq="${m.from}"]`);
    const toEl = boardEl.querySelector(`[data-sq="${m.to}"]`);
    if (!fromEl || !toEl) return;
    fxDefs();
    const s = toEl.offsetWidth;
    const at = (el) => ({ x: el.offsetLeft + s / 2, y: el.offsetTop + s / 2 });
    const a = at(fromEl), z = at(toEl);
    const layer = document.createElement('div');
    layer.className = 'fx';
    Object.assign(layer.style, { left: 0, top: 0, width: `${boardEl.offsetWidth}px`, height: `${boardEl.offsetHeight}px` });
    boardEl.parentElement.appendChild(layer);
    setTimeout(() => layer.remove(), 2200);
    /** A box of size w centered on (x, y) in the layer. */
    const add = (cls, x, y, w, html = '') => {
      const el = document.createElement('span');
      el.className = cls;
      Object.assign(el.style, { left: `${x - w / 2}px`, top: `${y - w / 2}px`, width: `${w}px`, height: `${w}px` });
      el.innerHTML = html;
      layer.appendChild(el);
      return el;
    };
    const moved = `[data-sq="${m.to}"] .piece`;

    if (colorOf(m.piece) === 'w') {
      // Zip: the piece shoots over from its old square, a streak behind it.
      fxPieces(moved, [{ transform: `translate(${a.x - z.x}px, ${a.y - z.y}px)` }, { transform: 'none' }],
        { duration: 220, easing: 'cubic-bezier(0.15, 0.8, 0.3, 1)' });
      const len = Math.hypot(z.x - a.x, z.y - a.y), ang = Math.atan2(z.y - a.y, z.x - a.x);
      const streak = document.createElement('span');
      streak.className = 'fx-streak';
      streak.innerHTML = '<i></i><i></i>';
      Object.assign(streak.style, { left: `${a.x}px`, top: `${a.y - s * 0.18}px`, width: `${len}px`, height: `${s * 0.36}px` });
      layer.appendChild(streak);
      streak.animate([
        { transform: `rotate(${ang}rad) scaleX(0)`, opacity: 1 },
        { transform: `rotate(${ang}rad) scaleX(1)`, opacity: 1, offset: 0.35 },
        { transform: `rotate(${ang}rad) scaleX(1)`, opacity: 0 },
      ], { duration: 600, easing: 'ease-out', fill: 'forwards' });
    } else {
      // Warp: the piece blinks out in a red flash and pops up on its new square.
      add('fx-piece', a.x, a.y, s, pieceHTML(m.piece)).animate([
        { transform: 'none', opacity: 1 },
        { transform: 'scale(0.1) rotate(-90deg)', opacity: 0, filter: 'brightness(2) drop-shadow(0 0 8px #e3262e)' },
      ], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      for (const [p, delay] of [[a, 0], [z, 80]]) {
        add('fx-flash', p.x, p.y, s * 0.95).animate([
          { transform: 'scale(0.2)', opacity: 1 },
          { transform: 'scale(1.5)', opacity: 0 },
        ], { duration: 450, delay, easing: 'ease-out', fill: 'both' });
      }
      // Done within friend mode's pause before the board turns (TURN_PAUSE).
      fxPieces(moved, [
        { transform: 'scale(0)', filter: 'brightness(3) drop-shadow(0 0 12px #e3262e)' },
        { transform: 'scale(1.15)', offset: 0.7 },
        { transform: 'none', filter: 'none' },
      ], { duration: 300, delay: 80, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)', fill: 'backwards' });
    }

    if (!m.captured) return;
    // The captured piece pops, a star flashes, and rings spill out.
    add('fx-piece', z.x, z.y, s, pieceHTML(m.captured)).animate([
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(1.9)', opacity: 0 },
    ], { duration: 600, easing: 'ease-out', fill: 'forwards' });
    add('fx-star', z.x, z.y, s * 1.25, STAR_SVG).animate([
      { transform: 'scale(0) rotate(0deg)', opacity: 1 },
      { transform: 'scale(1.3) rotate(45deg)', opacity: 0 },
    ], { duration: 550, easing: 'ease-out', fill: 'forwards' });
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * 2 * Math.PI + Math.random() * 0.4, d = s * (1 + Math.random() * 0.55);
      const dx = Math.cos(ang) * d, dy = Math.sin(ang) * d - s * 0.6;
      const ring = add('fx-ring', z.x, z.y, s * 0.36, RING_SVG);
      ring.animate([
        { transform: 'translate(0, 0) scale(0.3)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx * 1.25}px, ${dy + s * 1.25}px) scale(0.7)`, opacity: 0 },
      ], { duration: 1150, delay: (k % 3) * 40, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'both' });
      ring.firstChild.animate(COIN, { duration: 400, iterations: 3 });
    }
    // The next gem in the cycle of seven rises out of the square.
    const n = game.history.filter((h) => h.m && h.m.captured).length;
    const g = GEMS[(n - 1 + GEMS.length) % GEMS.length];
    const gem = add('fx-gem', z.x, z.y, s * 0.7,
      `<span class="fx-glow" style="inset:-60%;background:radial-gradient(closest-side, ${g.glow}, transparent)"></span>${gemSVG(g)}`);
    gem.animate([
      { transform: 'translateY(0) scale(0.2)', opacity: 1 },
      { transform: `translateY(${-s}px) scale(1.15)`, opacity: 1, offset: 0.35 },
      { transform: `translateY(${-s * 1.15}px) scale(1)`, opacity: 1, offset: 0.75 },
      { transform: `translateY(${-s * 1.6}px) scale(0.8)`, opacity: 0 },
    ], { duration: 1600, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'forwards' });
    gem.lastChild.animate(COIN, { duration: 1000, iterations: 2 });

    // Every seventh capture: all seven have shown up, so the capturer glows gold.
    if (n > 0 && n % 7 === 0) {
      fxPieces(colorOf(m.piece) === 'w' ? '.piece.white' : '.piece.black', [
        { filter: 'none' },
        { filter: 'drop-shadow(0 0 10px #ffd21f) drop-shadow(0 0 3px #fff6c2) brightness(1.2)', offset: 0.3 },
        { filter: 'none' },
      ], { duration: 1900, easing: 'ease-out' });
      const aura = document.createElement('span');
      aura.className = 'fx';
      Object.assign(aura.style, { inset: 0, borderRadius: '14px' });
      layer.appendChild(aura);
      aura.animate([
        { boxShadow: '0 0 0 0 rgba(255,210,31,0)' },
        { boxShadow: '0 0 0 3px #ffd21f, 0 0 60px 14px rgba(255,210,31,.75)', offset: 0.3 },
        { boxShadow: '0 0 0 0 rgba(255,210,31,0)' },
      ], { duration: 1900, easing: 'ease-out', fill: 'forwards' });
    }
  }

  /** A house of `owner` on a square; `jailed`: it holds the other side's piece (drawn over it as bars). */
  function houseHTML(owner, jailed) {
    const cls = (owner === 'w' ? 'white' : 'black') + (owner === upside ? ' upside' : '');
    return {
      under: `<svg class="house ${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="${HOUSE_PATH}"/></svg>`,
      over: jailed ? `<svg class="bars ${cls}" viewBox="0 0 100 100" aria-hidden="true">` +
        '<path d="M32 46V92M45 46V92M58 46V92M71 46V92M18 46H82"/></svg>' : '',
    };
  }

  // ---- Rendering ----------------------------------------------------------

  // An opening can bring its own look (a game theme in palettes.js): 'crab',
  // 'london', 'french' or null. It lasts while the moves that make the opening do.
  let gameTheme = null;

  // Crab Opening: the board turns crab-colored and every piece becomes a crab
  // in a hat (pawns go bare). Drawn in a 100×100 box; the crab shrinks toward
  // its feet to leave room for the hat, which sits on its eyes.
  const CRAB_INK = { w: ['#fff4e6', '#6e2416'], b: ['#5e1a17', '#2e0b09'] };
  const GOLD = '#f4c64e', JEWEL = '#e8663f';
  const pearl = (x, y) => `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0-6 0`;
  const CRAB_HATS = {
    k: [['M36 37L35 24Q50 17 65 24L64 37Z', GOLD], ['M48 5h4v5h5v4h-5v6h-4v-6h-5v-4h5Z', GOLD], [pearl(50, 30), JEWEL]],
    q: [['M37 37L36 20L43 28L50 15L57 28L64 20L63 37Z', GOLD], [pearl(36, 18) + pearl(50, 13) + pearl(64, 18), '#ffffff'], [pearl(50, 31), JEWEL]],
    r: [['M36 37L36 16L42 16L42 21L47 21L47 16L53 16L53 21L58 21L58 16L64 16L64 37Z', '#d8cbbd'], ['M47 37L47 31Q50 27 53 31L53 37Z', '#7a5a48']],
    b: [['M38 37L38 26Q39 13 50 6Q61 13 62 26L62 37Z', '#ffffff'], ['M38 31H62V35H38ZM48 11H52V31H48Z', GOLD]],
    n: [['M37 37Q37 18 50 18Q63 18 63 37Z', '#cfd3db'], ['M50 18Q52 4 68 6Q60 10 56 18Z', '#f28aa0'], ['M42 28H58V31H42Z', '#2e0b09']],
    p: [],
  };
  const crabCache = {};
  function crabSVG(p) {
    if (crabCache[p]) return crabCache[p];
    const [shell, edge] = CRAB_INK[colorOf(p)];
    const hat = CRAB_HATS[p.toLowerCase()].map(([d, fill]) => `<path d="${d}" fill="${fill}"/>`).join('');
    return (crabCache[p] =
      `<svg viewBox="0 0 100 100" aria-hidden="true" stroke="${edge}" stroke-linecap="round" stroke-linejoin="round">` +
      '<g transform="translate(50 92) scale(0.88) translate(-50 -92)">' +
      '<path fill="none" stroke-width="4" d="M30 60L14 54L7 62M29 67L12 68L8 78M32 74L18 80L16 90' +
      'M70 60L86 54L93 62M71 67L88 68L92 78M68 74L82 80L84 90M36 50L24 36M64 50L76 36M44 46L41 33M56 46L59 33"/>' +
      `<g fill="${shell}" stroke-width="3.5">` +
      '<path d="M22 37Q6 32 10 16Q14 8 24 10L20 20L29 18Q32 34 22 37Z"/>' +
      '<path d="M78 37Q94 32 90 16Q86 8 76 10L80 20L71 18Q68 34 78 37Z"/>' +
      '<ellipse cx="50" cy="63" rx="26" ry="19"/></g>' +
      '<path fill="#fff" stroke-width="2.5" d="M35.5 31a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M53.5 31a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0"/>' +
      '<path fill="#2e0b09" stroke="none" d="M39.6 32a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0-4.8 0M55.6 32a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0-4.8 0"/>' +
      '</g>' +
      (hat ? `<g transform="translate(50 31) scale(0.97) translate(-50 -37)" stroke-width="3">${hat}</g>` : '') +
      '</svg>');
  }

  // TUNA: every piece, either side, is the same piece of tuna nigiri. Good luck.
  const NIGIRI_SVG =
    '<svg viewBox="0 0 100 100" aria-hidden="true" stroke="#6e1019" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">' +
    '<ellipse cx="50" cy="86" rx="38" ry="5" fill="rgba(0,0,0,.16)" stroke="none"/>' +
    '<path d="M17 58Q12 82 30 84L70 84Q88 82 83 58Z" fill="#fffdf7"/>' +
    '<path fill="none" stroke="#e6dccb" stroke-width="2" d="M28 70q4-2 8 0M48 76q4-2 8 0M62 68q4-2 8 0M36 79q3-1.5 6 0M68 78q3-1.5 6 0"/>' +
    '<path d="M7 57Q8 38 33 34Q60 29 86 38Q97 44 93 56Q86 64 70 62Q50 60 30 66Q9 70 7 57Z" fill="#e2384a"/>' +
    '<path fill="none" stroke="#ff9aa5" stroke-width="2.5" opacity=".85" d="M24 38Q30 50 24 63M42 34Q49 46 44 62M60 33Q67 45 63 60M77 36Q84 46 81 58"/>' +
    '<path fill="none" stroke="#fff" stroke-width="3" opacity=".55" d="M20 44Q40 35 62 36"/>' +
    '</svg>';
  const nigiri = () => !gameTheme && document.documentElement.dataset.pieces === 'nigiri';

  // London System: the board goes Union Jack and the pieces go sightseeing.
  // White is red, Black is black. Drawn in a 100×100 box.
  const LONDON_INK = {
    w: { body: '#c8202f', ink: '#2a0d10', trim: '#f4ecdf', glass: '#d6e3ea' },
    b: { body: '#24272f', ink: '#0b0c10', trim: '#d9dce3', glass: '#7d8fa0' },
  };
  const LONDON_ART = {
    // London Eye
    k: (c) =>
      '<path d="M50 42L28 93M50 42L72 93" fill="none" stroke-width="7"/>' +
      `<path d="M50 42L28 93M50 42L72 93" fill="none" stroke="${c.body}" stroke-width="3.5"/>` +
      '<path d="M50 42L82 42M50 42L77.7 58M50 42L66 69.7M50 42L50 74M50 42L34 69.7M50 42L22.3 58M50 42L18 42M50 42L22.3 26M50 42L34 14.3M50 42L50 10M50 42L66 14.3M50 42L77.7 26" fill="none" stroke-width="1.3"/>' +
      '<circle cx="50" cy="42" r="32" fill="none" stroke-width="7.5"/>' +
      `<circle cx="50" cy="42" r="32" fill="none" stroke="${c.body}" stroke-width="4.5"/>` +
      `<g fill="${c.trim}" stroke-width="1.8">` +
      '<circle cx="82" cy="42" r="4.2"/><circle cx="77.7" cy="58" r="4.2"/><circle cx="66" cy="69.7" r="4.2"/><circle cx="50" cy="74" r="4.2"/><circle cx="34" cy="69.7" r="4.2"/><circle cx="22.3" cy="58" r="4.2"/><circle cx="18" cy="42" r="4.2"/><circle cx="22.3" cy="26" r="4.2"/><circle cx="34" cy="14.3" r="4.2"/><circle cx="50" cy="10" r="4.2"/><circle cx="66" cy="14.3" r="4.2"/><circle cx="77.7" cy="26" r="4.2"/>' +
      '</g>' +
      `<circle cx="50" cy="42" r="5.5" fill="${c.body}"/>` +
      `<rect x="20" y="91" width="60" height="6" rx="1.5" fill="${c.body}"/>`,
    // Elizabeth Tower
    q: (c) =>
      '<path d="M50 0V5" fill="none" stroke-width="2"/>' +
      '<circle cx="50" cy="5.5" r="2" fill="#f2c14e" stroke-width="1.2"/>' +
      `<path d="M43.5 24L50 7L56.5 24Z" fill="${c.body}"/>` +
      '<g fill="#f2c14e" stroke="none"><circle cx="47.2" cy="14" r="1.4"/><circle cx="52.8" cy="14" r="1.4"/><circle cx="45.8" cy="19" r="1.4"/><circle cx="54.2" cy="19" r="1.4"/></g>' +
      '<rect x="40" y="23" width="20" height="3.5" fill="#f2c14e" stroke-width="1.5"/>' +
      `<rect x="37" y="26.5" width="26" height="10" fill="${c.body}"/>` +
      `<path d="M41 36V31Q42.5 28.5 44 31V36ZM48.5 36V31Q50 28.5 51.5 31V36ZM56 36V31Q57.5 28.5 59 31V36Z" fill="${c.trim}" stroke-width="1.2"/>` +
      `<path d="M33 37L35 27L37 37ZM63 37L65 27L67 37Z" fill="${c.body}" stroke-width="1.8"/>` +
      '<rect x="28" y="36.5" width="44" height="3.5" fill="#f2c14e" stroke-width="1.5"/>' +
      `<path d="M26 41L28.5 30L31 41ZM69 41L71.5 30L74 41Z" fill="${c.body}" stroke-width="1.8"/>` +
      '<g fill="#f2c14e" stroke="none"><circle cx="35" cy="27" r="1.5"/><circle cx="65" cy="27" r="1.5"/><circle cx="28.5" cy="30" r="1.6"/><circle cx="71.5" cy="30" r="1.6"/></g>' +
      `<rect x="29" y="40" width="42" height="30" fill="${c.body}"/>` +
      '<circle cx="50" cy="55" r="14.5" fill="#f2c14e" stroke-width="1.5"/>' +
      '<circle cx="50" cy="55" r="11.5" fill="#fbf3dc" stroke-width="1.5"/>' +
      '<path d="M50 55V46.5M50 55L56 58" fill="none" stroke="#16181e" stroke-width="2.2"/>' +
      '<rect x="29" y="70" width="42" height="3" fill="#f2c14e" stroke-width="1.5"/>' +
      `<path d="M33 73L31 95H69L67 73Z" fill="${c.body}"/>` +
      `<path d="M40 91V81Q42.5 76.5 45 81V91ZM55 91V81Q57.5 76.5 60 81V91Z" fill="${c.trim}" stroke-width="1.5"/>` +
      `<rect x="26" y="94" width="48" height="4" rx="1" fill="${c.body}"/>`,
    // double-decker bus
    r: (c) =>
      `<rect x="19" y="9" width="62" height="79" rx="8" fill="${c.body}"/>` +
      '<rect x="30" y="14" width="40" height="9" rx="1.5" fill="#16181e" stroke="none"/>' +
      '<path d="M35 18.5H65" fill="none" stroke="#f2c14e" stroke-width="2" stroke-dasharray="4 2"/>' +
      `<rect x="25" y="28" width="50" height="17" rx="2" fill="${c.glass}"/>` +
      '<path d="M50 28V45" fill="none" stroke-width="2"/>' +
      `<rect x="19" y="49" width="62" height="5" fill="${c.trim}"/>` +
      `<rect x="25" y="58" width="50" height="14" rx="2" fill="${c.glass}"/>` +
      `<circle cx="30" cy="80" r="4" fill="${c.trim}" stroke-width="2"/><circle cx="70" cy="80" r="4" fill="${c.trim}" stroke-width="2"/>` +
      '<rect x="22" y="88" width="13" height="7" rx="2" fill="#16181e"/><rect x="65" y="88" width="13" height="7" rx="2" fill="#16181e"/>',
    // St Paul's
    b: (c) =>
      '<path d="M50 1V11M46.5 4.5H53.5" fill="none" stroke="#f2c14e" stroke-width="2.2"/>' +
      '<circle cx="50" cy="13" r="2.6" fill="#f2c14e" stroke-width="1.2"/>' +
      `<rect x="45" y="15.5" width="10" height="10" fill="${c.body}"/>` +
      `<path d="M30 44Q30 24 50 24Q70 24 70 44Z" fill="${c.body}"/>` +
      `<path d="M40 44Q39 30 50 25M60 44Q61 30 50 25" fill="none" stroke="${c.trim}" stroke-width="1.5"/>` +
      `<rect x="27" y="44" width="46" height="12" fill="${c.body}"/>` +
      `<path d="M33 46.5V53.5M39 46.5V53.5M45 46.5V53.5M50 46.5V53.5M55 46.5V53.5M61 46.5V53.5M67 46.5V53.5" fill="none" stroke="${c.trim}" stroke-width="1.6"/>` +
      `<rect x="17" y="56" width="66" height="34" fill="${c.body}"/>` +
      `<path d="M29 69L50 59L71 69Z" fill="${c.body}"/>` +
      `<path d="M34 72V87M41 72V87M48 72V87M52 72V87M59 72V87M66 72V87" fill="none" stroke="${c.trim}" stroke-width="2"/>` +
      `<path d="M21 62V86M79 62V86" fill="none" stroke="${c.trim}" stroke-width="1.5" opacity=".7"/>` +
      `<rect x="13" y="90" width="74" height="6" rx="1" fill="${c.body}"/>`,
    // black cab
    n: (c) =>
      '<rect x="56" y="24" width="15" height="7" rx="1.5" fill="#f2c14e"/>' +
      `<path d="M5 78V62Q5 55 13 54L30 51L38 35Q40 31 46 31H78Q87 31 89 41L92 55Q95 59 95 66V78Z" fill="${c.body}"/>` +
      `<path d="M41 37H58V50H34Z" fill="${c.glass}" stroke-width="2"/>` +
      `<path d="M62 37H80Q84 37 85 42L87 50H62Z" fill="${c.glass}" stroke-width="2"/>` +
      '<path d="M60 52V74M5 66H95" fill="none" stroke-width="1.8"/>' +
      `<circle cx="10" cy="59" r="2.8" fill="${c.trim}" stroke-width="1.5"/>` +
      '<circle cx="26" cy="78" r="9" fill="#16181e"/><circle cx="26" cy="78" r="3.5" fill="#c9ccd4" stroke-width="1.5"/>' +
      '<circle cx="76" cy="78" r="9" fill="#16181e"/><circle cx="76" cy="78" r="3.5" fill="#c9ccd4" stroke-width="1.5"/>',
    // phone box
    p: (c) =>
      '<g transform="translate(50 97) scale(0.84) translate(-50 -97)">' +
      `<path d="M28 20Q50 3 72 20Z" fill="${c.body}"/>` +
      '<path d="M45 14L44 8L47.5 10.5L50 6L52.5 10.5L56 8L55 14Z" fill="#f2c14e" stroke-width="1.2"/>' +
      `<rect x="26" y="20" width="48" height="5" fill="${c.body}"/>` +
      `<rect x="29" y="25" width="42" height="69" fill="${c.body}"/>` +
      '<rect x="33" y="28" width="34" height="6" fill="#16181e" stroke="none"/>' +
      '<path d="M37 31H63" fill="none" stroke="#fffdf8" stroke-width="1.6" stroke-dasharray="2.5 1.5"/>' +
      `<rect x="36" y="39" width="28" height="38" fill="${c.glass}" stroke-width="2"/>` +
      `<path d="M45.3 39V77M54.7 39V77M36 48.5H64M36 58H64M36 67.5H64" fill="none" stroke="${c.body}" stroke-width="2"/>` +
      '<rect x="62" y="81" width="3" height="8" rx="1" fill="#f2c14e" stroke-width="1.2"/>' +
      `<rect x="25" y="93" width="50" height="4" fill="${c.body}"/>` +
      '</g>',
  };
  const londonCache = {};
  function londonSVG(p) {
    if (londonCache[p]) return londonCache[p];
    const c = LONDON_INK[colorOf(p)];
    return (londonCache[p] =
      `<svg viewBox="0 0 100 100" aria-hidden="true" stroke="${c.ink}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">` +
      LONDON_ART[p.toLowerCase()](c) + '</svg>');
  }
  // French Defense: a tricolore board and a dessert trolley. White is vanilla
  // and strawberry, Black is chocolate. Drawn in a 100×100 box.
  const FRENCH_INK = {
    w: { ink: '#5a2d22', pastry: '#f2c47e', pastryDark: '#dc9a4e', filling: '#fff0c2', sponge: '#f8dc9c', spongeDark: '#e8c47c', frosting: '#fff6f8', cream: '#fffaf0', shell: '#f7c1cf', glaze: '#fbf0dc', ganache: '#c9e2a8' },
    b: { ink: '#1f0e08', pastry: '#8a5232', pastryDark: '#5e3320', filling: '#3d1f14', sponge: '#6e3d26', spongeDark: '#7a4a2a', frosting: '#3d1f14', cream: '#c99a6a', shell: '#6e3d26', glaze: '#2e170e', ganache: '#2a140c' },
  };
  const FRENCH_ART = {
    // gâteau des rois (crown included)
    k: (c) =>
      `<ellipse cx="50" cy="74" rx="40" ry="18" fill="${c.pastryDark}"/>` +
      `<ellipse cx="50" cy="66" rx="40" ry="18" fill="${c.pastry}"/>` +
      `<ellipse cx="50" cy="64" rx="15" ry="6" fill="${c.pastryDark}"/>` +
      '<path d="M32 66V30L40 42L45 22L50 38L55 22L60 42L68 30V66Z" fill="#f2c14e"/>' +
      '<g fill="#d8344a" stroke-width="1.5"><circle cx="45" cy="22" r="2.8"/><circle cx="55" cy="22" r="2.8"/></g>' +
      '<circle cx="50" cy="52" r="3.5" fill="#3d5bb0" stroke-width="1.5"/>' +
      `<path d="M10 66A40 18 0 0 0 90 66L65 64A15 6 0 0 1 35 64Z" fill="${c.pastry}" stroke="none"/>` +
      '<path d="M35 64A15 6 0 0 0 65 64" fill="none"/>' +
      '<g stroke-width="1.6"><rect x="17" y="67" width="9" height="6" rx="2" fill="#d8344a" transform="rotate(-20 21 70)"/><rect x="33" y="73" width="9" height="6" rx="2" fill="#6fb35a" transform="rotate(-8 37 76)"/><rect x="46" y="75" width="9" height="6" rx="2" fill="#f09a3a"/><rect x="59" y="73" width="9" height="6" rx="2" fill="#d8344a" transform="rotate(8 63 76)"/><rect x="74" y="67" width="9" height="6" rx="2" fill="#6fb35a" transform="rotate(20 78 70)"/></g>' +
      '<g fill="#fffcf6" stroke="none"><circle cx="29" cy="74" r="1.6"/><circle cx="44" cy="80" r="1.6"/><circle cx="57" cy="81" r="1.6"/><circle cx="71" cy="75" r="1.6"/><circle cx="24" cy="62" r="1.5"/><circle cx="76" cy="62" r="1.5"/><circle cx="30" cy="56" r="1.5"/><circle cx="70" cy="56" r="1.5"/></g>',
    // fruit tart
    q: (c) =>
      `<path d="M10 62L18 87H82L90 62Z" fill="${c.pastry}"/>` +
      '<path d="M22 68L26 86M32 70L34 87M42 71L43 87M50 71V87M58 71L57 87M68 70L66 87M78 68L74 86" fill="none" stroke-width="1.6"/>' +
      `<ellipse cx="50" cy="62" rx="40" ry="11" fill="${c.pastry}"/>` +
      `<ellipse cx="50" cy="61" rx="34" ry="8" fill="${c.filling}"/>` +
      '<g fill="#e0394e">' +
      '<path d="M15 64Q14 50 22 40Q30 50 29 64Q22 67 15 64Z"/>' +
      '<path d="M71 64Q70 50 78 40Q86 50 85 64Q78 67 71 64Z"/>' +
      '<path d="M29 61Q28 44 36 33Q44 44 43 61Q36 64 29 61Z"/>' +
      '<path d="M57 61Q56 44 64 33Q72 44 71 61Q64 64 57 61Z"/>' +
      '<path d="M43 60Q42 40 50 27Q58 40 57 60Q50 63 43 60Z"/>' +
      '</g>' +
      '<g fill="#fbd3da" stroke="none"><circle cx="22" cy="52" r="1.2"/><circle cx="36" cy="45" r="1.2"/><circle cx="50" cy="40" r="1.3"/><circle cx="64" cy="45" r="1.2"/><circle cx="78" cy="52" r="1.2"/><circle cx="48" cy="50" r="1.1"/><circle cx="52" cy="46" r="1.1"/></g>' +
      '<g fill="#3d4f9a" stroke-width="1.8"><circle cx="30" cy="67" r="4.5"/><circle cx="43" cy="68.5" r="4.5"/><circle cx="57" cy="68.5" r="4.5"/><circle cx="70" cy="67" r="4.5"/></g>' +
      '<g fill="#9fb4ea" stroke="none"><circle cx="28.8" cy="65.6" r="1.2"/><circle cx="41.8" cy="67.1" r="1.2"/><circle cx="55.8" cy="67.1" r="1.2"/><circle cx="68.8" cy="65.6" r="1.2"/></g>',
    // opéra cake
    r: (c) =>
      `<path d="M70 38L82 28V80L70 90Z" fill="${c.spongeDark}"/>` +
      `<path d="M70 38L82 28V33L70 43Z" fill="${c.glaze}" stroke-width="1.6"/>` +
      `<rect x="18" y="38" width="52" height="52" fill="${c.sponge}"/>` +
      '<g stroke-width="1.2">' +
      `<rect x="18" y="38" width="52" height="6" fill="${c.glaze}"/>` +
      `<rect x="18" y="51" width="52" height="4" fill="${c.cream}"/>` +
      `<rect x="18" y="62" width="52" height="4" fill="${c.ganache}"/>` +
      `<rect x="18" y="73" width="52" height="4" fill="${c.cream}"/>` +
      '<path d="M70 47L82 37M70 58L82 48M70 69L82 59M70 80L82 70" fill="none"/>' +
      '</g>' +
      `<path d="M18 38L30 28H82L70 38Z" fill="${c.glaze}"/>` +
      '<path d="M36 34L44 30M50 33L60 29" fill="none" stroke="#fffcf6" stroke-width="2" opacity=".55"/>' +
      '<path d="M56 31L62 29L66 31L61 34Z" fill="#f2c14e" stroke-width="1.2"/>' +
      '<rect x="18" y="38" width="52" height="52" fill="none"/>',
    // croquembouche
    b: (c) =>
      '<rect x="16" y="89" width="68" height="7" rx="2" fill="#c98a3c"/>' +
      `<g fill="${c.pastry}">` +
      '<circle cx="24" cy="81" r="8"/><circle cx="37" cy="82" r="8"/><circle cx="50" cy="82" r="8"/><circle cx="63" cy="82" r="8"/><circle cx="76" cy="81" r="8"/>' +
      '<circle cx="30" cy="67" r="8"/><circle cx="43" cy="68" r="8"/><circle cx="57" cy="68" r="8"/><circle cx="70" cy="67" r="8"/>' +
      '<circle cx="36" cy="53" r="8"/><circle cx="50" cy="54" r="8"/><circle cx="64" cy="53" r="8"/>' +
      '<circle cx="43" cy="40" r="7.5"/><circle cx="57" cy="40" r="7.5"/>' +
      '<circle cx="50" cy="28" r="7"/>' +
      '</g>' +
      '<path d="M46 22Q48 12 50 5Q52 12 54 22Z" fill="#f2c14e" stroke-width="2"/>' +
      '<path d="M22 86Q40 62 74 74M28 72Q48 50 68 58M34 58Q50 40 62 44M40 44Q50 30 56 32" fill="none" stroke="#e8a94a" stroke-width="1.6" opacity=".9"/>' +
      '<g fill="#fffcf6" stroke="none" opacity=".75"><circle cx="21" cy="78" r="1.8"/><circle cx="34" cy="79" r="1.8"/><circle cx="47" cy="79" r="1.8"/><circle cx="60" cy="79" r="1.8"/><circle cx="73" cy="78" r="1.8"/><circle cx="27" cy="64" r="1.8"/><circle cx="40" cy="65" r="1.8"/><circle cx="54" cy="65" r="1.8"/><circle cx="67" cy="64" r="1.8"/><circle cx="33" cy="50" r="1.8"/><circle cx="47" cy="51" r="1.8"/><circle cx="61" cy="50" r="1.8"/><circle cx="40" cy="37" r="1.7"/><circle cx="54" cy="37" r="1.7"/><circle cx="47" cy="25" r="1.6"/></g>',
    // slice of cake
    n: (c) =>
      `<path d="M64 36L88 46V82L64 72Z" fill="${c.frosting}"/>` +
      `<path d="M12 54L88 46V82L12 90Z" fill="${c.sponge}"/>` +
      `<g fill="${c.cream}" stroke-width="1.6"><path d="M12 65L88 57V61L12 69Z"/><path d="M12 77L88 69V73L12 81Z"/></g>` +
      `<path d="M12 54L64 36L88 46Z" fill="${c.frosting}"/>` +
      `<path d="M12 54L88 46Q86 52 80 50Q76 55 70 51Q64 56 58 52Q52 57 46 53Q40 58 34 54Q28 59 22 55Q16 59 12 54Z" fill="${c.frosting}" stroke-width="1.8"/>` +
      '<path d="M62 22Q72 14 80 22Q82 34 71 42Q60 34 62 22Z" fill="#e0394e"/>' +
      '<path d="M64 20Q71 24 78 20M71 22V15" fill="none" stroke="#3e7a3a" stroke-width="2.5"/>' +
      '<g fill="#fbd3da" stroke="none"><circle cx="67" cy="28" r="1.2"/><circle cx="74" cy="28" r="1.2"/><circle cx="70.5" cy="34" r="1.2"/></g>',
    // macaron
    p: (c) =>
      '<g transform="translate(5 32) scale(0.9)">' +
      `<path d="M20 28H80Q80 40 50 40Q20 40 20 28Z" fill="${c.shell}"/><rect x="22" y="20" width="56" height="8" rx="4" fill="${c.cream}"/><path d="M20 20Q20 1 50 1Q80 1 80 20Z" fill="${c.shell}"/>` +
      '<path d="M32 10Q40 5 50 5" fill="none" stroke="#fffcf6" stroke-width="3" opacity=".6"/>' +
      '</g>',
  };
  const frenchCache = {};
  function frenchSVG(p) {
    if (frenchCache[p]) return frenchCache[p];
    const c = FRENCH_INK[colorOf(p)];
    return (frenchCache[p] =
      `<svg viewBox="0 0 100 100" aria-hidden="true" stroke="${c.ink}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">` +
      FRENCH_ART[p.toLowerCase()](c) + '</svg>');
  }
  const THEME_ART = { crab: crabSVG, london: londonSVG, french: frenchSVG };

  /** What goes inside a piece's span: its glyph, its themed drawing, or its nigiri. */
  const pieceArt = (p) => (gameTheme ? THEME_ART[gameTheme](p) : nigiri() ? NIGIRI_SVG : GLYPH[p.toLowerCase()]);
  const pieceHTML = (p, extra = '') =>
    `<span class="piece ${colorOf(p) === 'w' ? 'white' : 'black'}${gameTheme ? ` ${gameTheme}` : nigiri() ? ' nigiri' : ''}` +
    `${colorOf(p) === upside ? ' upside' : ''} ${extra}">${pieceArt(p)}</span>`;

  /**
   * Switch the game theme to match the moves played so far. Returns the theme
   * that just arrived, or null if nothing arrived. The crab wins a tie.
   */
  function syncTheme() {
    const sans = game.sanHistory;
    const now = crabOpening(sans) ? 'crab' : londonSystem(sans) ? 'london' : frenchDefense(sans) ? 'french' : null;
    if (now === gameTheme) return null;
    gameTheme = now;
    Palettes.setTheme(now);
    return now;
  }

  function render() {
    syncSides();
    // The crabs scuttle once when they arrive; London's pieces pull up;
    // the desserts are served.
    const arrived = syncTheme();
    if (arrived) {
      const move = { crab: 'scuttle', london: 'pull-up', french: 'served' }[arrived];
      boardEl.classList.add(move);
      setTimeout(() => boardEl.classList.remove(move), 900);
    }
    const status = game.status();
    const last = game.lastMove();
    const checkSq = status.check ? game.kingSquare(game.turn) : -1;
    const exposedSq = status.over ? -1 : exposedKing();
    const targets = new Map(selectedMoves.map((m) => [m.to, m]));
    // Catan: squares the player can build on / destroy a house on.
    const houseTargets = new Set(houseMode ? houseMoves(houseMode).map((m) => m.to) : []);
    // Monopoly: the barter being put together, considered or offered.
    const shown = barterDraft || considering || (incoming && incoming.barter);
    const offered = new Set(shown ? shown.give : []);
    // Drill: the player's pieces that obey the order (and so can move).
    const ordered = new Set(game.drill && canPlayerMove() && !status.over ? game.moves().map((m) => m.from) : []);

    let html = '';
    for (let i = 0; i < 64; i++) {
      const sq = orientation === 'w' ? i : 63 - i;
      const r = sq >> 3, c = sq & 7;
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      // Every other diagonal of dark squares, for boards that alternate two
      // dark colors (the French theme's blue and red).
      if ((r + c) % 4 === 3) cls.push('alt');
      if (last && (sq === last.from || sq === last.to || (last.barter && last.barter.give.includes(sq)))) cls.push('last');
      if (offered.has(sq)) cls.push('offered');
      if (sq === selected) cls.push('selected');
      if (sq === checkSq) cls.push('check');
      if (sq === exposedSq) cls.push('exposed');
      if (targets.has(sq)) cls.push(targets.get(sq).captured ? 'capture' : 'target');
      if (houseTargets.has(sq)) cls.push('house-target');

      const p = game.board[sq];
      // Demotion: demoted pawns (which can move backwards) get a marker.
      // Vatican: popes (bishops, which jump over their own pieces) get a cross.
      // Vatican't: bishops, which can't capture, get a peace sign.
      const bishop = p === 'b' || p === 'B';
      const mark = game.demoted[sq] ? 'demoted' : bishop && game.vatican ? 'pope' : bishop && game.vaticant ? 'pacifist' : '';
      let inner = p ? pieceHTML(p, ordered.has(sq) ? `${mark} ordered` : mark) : '';
      // Catan: the house goes under the piece, jail bars over it.
      if (game.catan && game.houses[sq]) {
        const h = houseHTML(game.houses[sq], game.isJailed(sq));
        inner = h.under + inner + h.over;
      }
      // The returning piece, previewed on its square (the side to move offers).
      if (shown && shown.piece && sq === shown.to) {
        inner += pieceHTML(game.turn === 'w' ? shown.piece.toUpperCase() : shown.piece, 'preview');
      }
      if (i % 8 === 0) inner += `<span class="coord rank">${8 - r}</span>`;
      if (i >= 56) inner += `<span class="coord file">${'abcdefgh'[c]}</span>`;
      html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
    }
    boardEl.innerHTML = html;
    counterTurn();
    drawRebel();
    // Catan: a house that was just destroyed bursts (once, not on undo or re-render).
    const ply = game.sanHistory.length;
    if (last && last.house === 'destroy' && burstPly >= 0 && ply > burstPly) burstHouse(last.to);
    burstPly = ply;
    replayFx();
    if (last && fxPly >= 0 && ply > fxPly) moveFx(last);
    fxPly = ply;

    renderStatus(status);
    renderMoveList(status);
    renderPlayers();
    renderVariantInfo();
    renderScheduleInfo(status);
    renderBarter();
    renderHouses();
    renderCoach(status);
    undoBtn.disabled = thinking || animating || turning || game.sanHistory.length === 0;
  }

  /** The status line against the bot. */
  function botStatus(status) {
    let text;
    if (status.over) {
      if (status.reason === 'checkmate') {
        text = status.winner === playerColor ? 'Checkmate. You win!' : 'Checkmate. The bot wins.';
      } else if (status.reason === 'smuggled') {
        text = status.winner === playerColor ? 'Your king made it across. You win!' : 'The bot\'s king made it across. The bot wins.';
      } else {
        text = `Draw by ${status.reason}.`;
      }
    } else if (animating && game.variant === 'monopoly') {
      text = 'Trading pieces…';
    } else if (considering) {
      text = 'The bot is considering your trade…';
    } else if (incoming) {
      text = 'The bot offers you a trade: accept or decline?';
    } else if (barterDraft) {
      text = 'Put together your trade offer.';
    } else if (houseMode && !thinking) {
      text = houseMode === 'build' ? 'Pick a square for your house.' : 'Pick a house to destroy.';
    } else if (animating) {
      text = rotSchedule ? 'The board is shifting…'
        : game.turn === playerColor ? 'Your pieces are switching…' : 'The bot\'s pieces are switching…';
    } else if (thinking) {
      text = 'Bot is thinking…';
    } else if (game.turn === playerColor) {
      text = status.check ? 'Check! Your move.' : 'Your move.';
    } else {
      text = 'Bot to move.';
    }
    if (game.smuggle && !status.over && game.lastChance()) {
      text = (playerColor === 'b' ? 'White\'s king made it across! Last move: get your king to the 1st rank to draw. '
        : 'Your king made it across! The bot gets one last move to tie. ') + text;
    }
    if (barterNote && barterNote.ply === game.sanHistory.length && !status.over) text = `${barterNote.text} ${text}`;
    const swap = recentSwap();
    if (swap) text = `Sides switched! You are ${playerColor === 'w' ? 'White' : 'Black'} now. ${text}`;
    const shift = recentShift();
    if (shift) text = `The board shifted! ${text}`;
    if (!status.over && exposedKing() >= 0) {
      const event = rotSchedule ? 'shift' : 'switch';
      text += opposite(game.turn) === playerColor
        ? ` Your king is in check after the ${event}: get it out after the bot's move.`
        : ` The bot's king is in check after the ${event}: it must get out after your move.`;
    }
    return text;
  }

  function renderStatus(status) {
    const text = friend ? friendStatus(status) : botStatus(status);
    const swap = recentSwap(), shift = recentShift();
    statusEl.textContent = text;
    statusEl.classList.toggle('over', status.over);
    // Tabletop: the same line at the far end, facing that player.
    farStatus.hidden = !tabletop();
    farStatus.textContent = text;
    farStatus.classList.toggle('over', status.over);
    topBar.classList.toggle('upside', !!upside);
    // Flash once per swap or shift (restarting the animation if one is still running).
    const event = swap || shift;
    if (event && event !== flashedSwap) {
      statusEl.classList.remove('swapped');
      void statusEl.offsetWidth;
      statusEl.classList.add('swapped');
    }
    flashedSwap = event;
  }

  /** The status line in friend mode: both players are "you", so sides go by color. */
  function friendStatus(status) {
    const mover = COLOR_NAMES[game.turn], other = COLOR_NAMES[opposite(game.turn)];
    let text;
    if (status.over) {
      const winner = COLOR_NAMES[status.winner];
      if (status.reason === 'checkmate') text = `Checkmate. ${winner} wins!`;
      else if (status.reason === 'smuggled') text = `${winner}'s king made it across. ${winner} wins!`;
      else text = `Draw by ${status.reason}.`;
      return text;
    }
    if (animating && game.variant === 'monopoly') text = 'Trading pieces…';
    else if (incoming) text = `${mover} offers a trade. ${other}: accept or decline?`;
    else if (barterDraft) text = `${mover}, put together your trade offer.`;
    else if (houseMode) text = houseMode === 'build' ? 'Pick a square for your house.' : 'Pick a house to destroy.';
    else if (animating) text = rotSchedule ? 'The board is shifting…' : `${mover}'s pieces are switching…`;
    else text = status.check ? `Check! ${mover} to move.` : `${mover} to move.`;
    if (game.smuggle && game.lastChance()) {
      text = 'White\'s king made it across! Last move for Black: reach the 1st rank to draw. ' + text;
    }
    if (barterNote && barterNote.ply === game.sanHistory.length) text = `${barterNote.text} ${text}`;
    // Whoever just moved takes over the side to move, so they go again.
    if (recentSwap()) text = `Sides switched! You're ${mover} now: go again.${status.check ? ' Check!' : ''}`;
    if (recentShift()) text = `The board shifted! ${text}`;
    if (exposedKing() >= 0) {
      text += ` ${other}'s king is in check after the ${rotSchedule ? 'shift' : 'switch'}: it must get out after this move.`;
    }
    return text;
  }

  function renderScheduleInfo(status) {
    // Drill: the sergeant's order for this move.
    if (game.drill) {
      const order = game.order;
      scheduleInfo.hidden = status.over || !order;
      if (scheduleInfo.hidden) return;
      const a = /^[aeiou]/.test(PIECE_NAMES[order]) ? 'an' : 'a';
      scheduleInfo.textContent = game.turn === playerColor
        ? `🎖 Sergeant: "Move ${a} ${PIECE_NAMES[order].toUpperCase()}, private!"`
        : `🎖 Sergeant to the bot: "Move ${a} ${PIECE_NAMES[order]}!"`;
      return;
    }
    const sched = flipSchedule || rotSchedule;
    scheduleInfo.hidden = !sched || status.over;
    if (scheduleInfo.hidden) return;
    const what = flipSchedule ? '⇄ Sides switch' : '↻ The board shifts';
    const n = game.sanHistory.length;
    const left = sched.nextSwap(n) - n; // plies until the event
    scheduleInfo.textContent = left === 1
      ? `${what} after this move.`
      : `${what} in ${left} moves.`;
  }

  function renderCoach(status) {
    maybeCoach();
    const show = game.variant === 'training' && !status.over && game.turn === playerColor && !thinking && !animating &&
      coach && coach.key === coachKey();
    coachInfo.hidden = !show;
    if (!show) return;
    const h = coach.hint;
    coachInfo.classList.toggle('thinking', !h);
    if (!h) coachInfo.textContent = '🎓 Coach is thinking…';
    else if (h.house) coachInfo.textContent = `🎓 Coach: the best move is to ${h.house} a house.`;
    else if (h.piece) {
      const name = PIECE_NAMES[h.piece];
      coachInfo.textContent = `🎓 Coach: the best move is ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} move.`;
    } else coachInfo.textContent = '🎓 Coach: no idea, sorry.';
  }

  /** Flip-flop / rotating timing as picked in the panel. */
  const scheduleChoice = () => ({ mode: scheduleMode.value, every: Schedule.clampEvery(scheduleEvery.value, defaultEvery()) });
  const scheduleLabel = ({ mode, every }) =>
    mode === 'random' ? 'randomly every 1–5 moves' : `every ${every} move${every > 1 ? 's' : ''}`;

  function renderVariantInfo() {
    const v = variantSelect.value;
    scheduleSettings.hidden = v !== 'flipflop' && v !== 'rotate';
    scheduleEveryLabel.hidden = scheduleMode.value === 'random';
    scheduleModeText.textContent = v === 'rotate' ? 'When' : 'Switch sides';

    arrestLabel.hidden = v !== 'catan';
    colorLabel.hidden = levelLabel.hidden = opponentSelect.value === 'friend';

    let text = VARIANTS[game.variant].description;
    if (game.houseArrest) text += ` ${VARIANTS.catan.arrest}`;
    if (flipSchedule) text += ` Switching ${scheduleLabel(flipSchedule)}.`;
    if (rotSchedule) text += ` Shifting columns (h → a) ${scheduleLabel(rotSchedule)}.`;
    variantInfo.textContent = text;
  }

  function renderMoveList(status) {
    const sans = game.sanHistory;
    let html = '';
    const sched = flipSchedule || rotSchedule;
    // A move that ends the game ends it before the swap / shift.
    const marks = new Set(sched ? sched.pointsUpTo(sans.length).filter((p) => !(status.over && p === sans.length)) : []);
    const markAttr = flipSchedule ? ' data-mark="⇄" title="Sides switched"' : ' data-mark="↻" title="Board shifted"';
    for (let i = 0; i < sans.length; i += 2) {
      const cur = (j) => (j === sans.length - 1 ? ' class="current"' : '');
      const mark = (j) => (marks.has(j + 1) ? markAttr : '');
      html += `<li><span class="num">${i / 2 + 1}.</span><span${cur(i)}${mark(i)}>${sans[i]}</span>` +
        `<span${cur(i + 1)}${mark(i + 1)}>${sans[i + 1] || ''}</span></li>`;
    }
    movesEl.innerHTML = html;
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  function renderPlayers() {
    // Pieces each side has captured, and the material balance.
    const taken = { w: game.offBoard('b'), b: game.offBoard('w') };
    let material = 0;
    for (const p of game.board) {
      if (p) material += (colorOf(p) === 'w' ? 1 : -1) * AI.VALUE[p.toLowerCase()];
    }
    const order = 'qrbnp';
    const capturedHTML = (color) => {
      const list = taken[color].slice().sort((a, b) => order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase()));
      const adv = Math.round((color === 'w' ? material : -material) / 100);
      return list.map((p) => pieceHTML(p)).join('') + (adv > 0 ? `<span class="adv">+${adv}</span>` : '');
    };

    const bottom = orientation, top = opposite(orientation);
    const name = (color) => (friend ? COLOR_NAMES[color]
      : color === playerColor ? 'You' : `Bot (${LEVEL_NAMES[levelSelect.value]})`);
    $('bottomName').textContent = name(bottom);
    $('topName').textContent = name(top);
    $('bottomCaptured').innerHTML = capturedHTML(bottom);
    $('topCaptured').innerHTML = capturedHTML(top);
  }

  // ---- Input --------------------------------------------------------------

  const canPlayerMove = () => !thinking && !animating && !turning && !barterDraft && !incoming &&
    game.turn === playerColor && !game.status().over;

  function select(sq) {
    selected = sq;
    selectedMoves = game.moves().filter((m) => m.from === sq && !m.house);
  }

  function clearSelection() {
    selected = null;
    selectedMoves = [];
    houseMode = null;
  }

  function tryMove(candidates) {
    if (candidates[0].promotion) showPromotion(candidates);
    else playMove(candidates[0]);
  }

  function playMove(m) {
    const played = m.house ? game.move(m) : command(m);
    clearSelection();
    render();
    afterRebel(played, () => morph(played, advance));
  }

  // ---- Pikachu: pieces that say no ----------------------------------------

  let rebel = null; // { sq, ply, fresh }: the piece that just rebelled
  let rebelTimer = 0;

  /** Play a move as asked, unless (Pikachu) the piece has other ideas. */
  function command(m) {
    const twist = game.rebellion(m);
    if (!twist) return game.move(m);
    const played = twist.pass || twist.wild ? game.disobey(twist) : game.move(twist);
    if (!played) return game.move(m);
    played.rebel = true;
    rebel = { sq: played.to, ply: game.sanHistory.length, fresh: true };
    clearTimeout(rebelTimer);
    rebelTimer = setTimeout(() => { rebel = null; drawRebel(); }, REBEL_MS);
    return played;
  }

  /** After a rebellion, pause so it can be seen; otherwise go straight on. */
  function afterRebel(played, next) {
    if (!played || !played.rebel) { next(); return; }
    const token = gameToken;
    setTimeout(() => { if (token === gameToken) next(); }, REBEL_PAUSE);
  }

  /** The rebel's speech bubble, over the board (so the board's edge doesn't clip it). */
  function drawRebel() {
    const frame = boardEl.parentElement;
    for (const el of frame.querySelectorAll('.no-bubble')) el.remove();
    if (!rebel || rebel.ply !== game.sanHistory.length) return;
    const sqEl = boardEl.querySelector(`[data-sq="${rebel.sq}"]`);
    if (!sqEl) return;
    const bubble = document.createElement('div');
    bubble.className = 'no-bubble';
    bubble.textContent = 'no.';
    bubble.setAttribute('role', 'status');
    const p = game.board[rebel.sq];
    if (p && colorOf(p) === upside) {
      // Facing the far player: the same spot, seen from their end.
      bubble.classList.add('upside');
      bubble.style.right = `${frame.clientWidth - sqEl.offsetLeft - sqEl.offsetWidth * 0.4}px`;
      bubble.style.top = `${sqEl.offsetTop + sqEl.offsetHeight * 0.9}px`;
    } else {
      bubble.style.left = `${sqEl.offsetLeft + sqEl.offsetWidth * 0.6}px`;
      bubble.style.top = `${sqEl.offsetTop + sqEl.offsetHeight * 0.1}px`;
    }
    if (rebel.fresh) {
      // Pop in once; later re-renders just keep it up.
      bubble.classList.add('fresh');
      const pieceEl = sqEl.querySelector('.piece');
      if (pieceEl) pieceEl.classList.add('rebel-pop');
      rebel.fresh = false;
    }
    frame.appendChild(bubble);
  }

  function showPromotion(candidates) {
    promoBox.innerHTML = '';
    for (const t of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.innerHTML = pieceHTML(playerColor === 'w' ? t.toUpperCase() : t);
      btn.setAttribute('aria-label', { q: 'Queen', r: 'Rook', b: game.vatican ? 'Pope' : 'Bishop', n: 'Knight' }[t]);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        promoEl.hidden = true;
        playMove(candidates.find((m) => m.promotion === t));
      });
      promoBox.appendChild(btn);
    }
    promoBox.classList.toggle('upside', playerColor === upside);
    promoEl.hidden = false;
  }

  promoEl.addEventListener('click', () => {
    // Clicking outside the picker cancels the promotion.
    promoEl.hidden = true;
    render();
  });

  const squareAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const sqEl = el && el.closest('.sq');
    return sqEl && boardEl.contains(sqEl) ? Number(sqEl.dataset.sq) : null;
  };

  boardEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const sqEl = e.target.closest('.sq');
    if (!sqEl) return;
    const sq = Number(sqEl.dataset.sq);
    // Monopoly: while putting together a trade, clicks pick the pieces to offer.
    if (barterDraft) {
      const p = game.board[sq];
      if (p && colorOf(p) === playerColor && p.toLowerCase() !== 'k') toggleOffer(sq);
      e.preventDefault();
      return;
    }
    if (!canPlayerMove()) return;

    // Catan: picking the square for a house move (anywhere else cancels).
    if (houseMode) {
      const m = houseMoves(houseMode).find((x) => x.to === sq);
      if (m) playMove(m);
      else { houseMode = null; render(); }
      e.preventDefault();
      return;
    }

    // Clicking a highlighted target square completes the move.
    if (selected !== null) {
      const candidates = selectedMoves.filter((m) => m.to === sq);
      if (candidates.length) { tryMove(candidates); return; }
    }

    const p = game.board[sq];
    if (!p || colorOf(p) !== playerColor) {
      clearSelection();
      render();
      return;
    }

    const wasSelected = selected === sq;
    select(sq);
    render();

    // Start dragging a floating copy of the piece.
    const pieceEl = boardEl.querySelector(`[data-sq="${sq}"] .piece`);
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.innerHTML = pieceHTML(p);
    appEl.appendChild(ghost); // inside .app, so it gets the board's square size
    drag = { sq, ghost, pieceEl, wasSelected, x0: e.clientX, y0: e.clientY, moved: false };
    moveGhost(e);
    e.preventDefault();
  });

  function moveGhost(e) {
    const half = drag.ghost.offsetWidth / 2;
    drag.ghost.style.left = `${e.clientX - half}px`;
    drag.ghost.style.top = `${e.clientY - half}px`;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) {
      drag.moved = true;
      drag.pieceEl.classList.add('dragging');
    }
  }

  window.addEventListener('pointermove', (e) => {
    if (drag) moveGhost(e);
  });

  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const { sq, ghost, moved, wasSelected } = drag;
    ghost.remove();
    drag = null;

    if (moved) {
      const target = squareAt(e.clientX, e.clientY);
      const candidates = selectedMoves.filter((m) => m.to === target);
      if (target !== sq && candidates.length) { tryMove(candidates); return; }
    } else if (wasSelected) {
      clearSelection(); // clicking the selected piece again deselects it
    }
    render();
  });

  window.addEventListener('pointercancel', () => {
    if (!drag) return;
    drag.ghost.remove();
    drag = null;
    render();
  });

  // ---- Controls -----------------------------------------------------------

  function newGame() {
    gameToken++;
    thinking = false;
    animating = false;
    pending = null;
    promoEl.hidden = true;
    resetBarters();
    declined = [];
    rebel = null;
    stopTurning();
    friend = opponentSelect.value === 'friend';
    const choice = friend ? 'w' : colorSelect.value;
    startColor = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
    flipped = false;
    facing = 'w';
    game = new Chess(null, { variant: variantSelect.value, houseArrest: arrestToggle.checked });
    const pick = scheduleChoice();
    // Flip-flop: swapping after every single move would leave one player making all of them.
    const least = game.variant === 'flipflop' ? 2 : 1;
    pick.every = Math.max(least, pick.every);
    scheduleEvery.min = least;
    scheduleEvery.value = pick.every;
    flipSchedule = game.variant === 'flipflop' ? Schedule.createSchedule(pick.mode, pick.every) : null;
    rotSchedule = game.variant === 'rotate' ? Schedule.createSchedule(pick.mode, pick.every) : null;
    clearSelection();
    render();
    maybeBotMove();
  }

  function resetBarters() {
    barterDraft = null;
    incoming = null;
    considering = null;
    offeredAt = -1;
    barterNote = null;
  }

  function undo() {
    if (thinking || animating || turning || !game.sanHistory.length) return;
    gameToken++;
    promoEl.hidden = true;
    resetBarters();
    rebel = null;
    game.undo();
    // Take back the bot's moves too, so it's the player's turn again (in
    // flip-flop the bot can have moved twice in a row around a swap).
    // With a friend, one move at a time.
    while (!friend && game.sanHistory.length && game.turn !== colorAt(game.sanHistory.length)) game.undo();
    clearSelection();
    render();
    maybeBotMove(); // e.g. player is black and undid back to the start; with a friend, turns the board back
  }

  $('newBtn').addEventListener('click', newGame);
  undoBtn.addEventListener('click', undo);
  $('flipBtn').addEventListener('click', () => {
    flipped = !flipped;
    render();
  });
  levelSelect.addEventListener('change', render);
  // Picking a new game setting starts a new game with it. (Bot level applies
  // from its next move; the palette is only a look.)
  variantSelect.addEventListener('change', newGame);
  scheduleMode.addEventListener('change', newGame);
  arrestToggle.addEventListener('change', newGame);
  colorSelect.addEventListener('change', newGame);
  opponentSelect.addEventListener('change', newGame);
  // Going between a phone-sized and a desktop-sized window mid-game:
  // put the board straight, or turn it to whoever moves.
  tabletopMedia.addEventListener('change', () => {
    if (!friend) return;
    stopTurning();
    facing = tabletop() ? 'w' : game.turn;
    render();
  });
  scheduleEvery.addEventListener('change', () => {
    newGame(); // also tidies up the number typed
  });

  newGame();
})();
