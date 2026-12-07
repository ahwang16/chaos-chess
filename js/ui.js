/*
 * Board UI: rendering, click/drag input, promotion picker, bot turns.
 */
(function () {
  'use strict';

  const { Chess, START_FEN, VARIANTS, ROTATIONS, rotateSq, colorOf, opposite } = window.ChessEngine;
  const AI = window.ChessAI;
  const Schedule = window.ChessSchedule;

  // Solid glyphs for both colors (styled via CSS); ︎ stops the pawn
  // rendering as an emoji on some platforms.
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
  const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const AXIS_NAMES = { cols: 'columns (h → a)', rows: 'rows (8 → 1)', both: 'rows and columns' };
  const SHIFT_PAUSE = 250; // ms to show the move before the board shifts
  const SHIFT_MS = 700;    // shift animation
  const SWITCH_MS = 600;   // switcheroo animation
  const BOT_PAUSE = 700;   // switcheroo: ms to show the bot's move, and the bot's switched pieces

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const statusEl = $('status');
  const movesEl = $('moves');
  const promoEl = $('promo');
  const promoBox = $('promoBox');
  const colorSelect = $('colorSelect');
  const levelSelect = $('levelSelect');
  const variantSelect = $('variantSelect');
  const variantInfo = $('variantInfo');
  const scheduleSettings = $('scheduleSettings');
  const scheduleModeText = $('scheduleModeText');
  const scheduleMode = $('scheduleMode');
  const scheduleEvery = $('scheduleEvery');
  const scheduleEveryLabel = $('scheduleEveryLabel');
  const scheduleInfo = $('scheduleInfo');
  const axisLabel = $('axisLabel');
  const axisSelect = $('axisSelect');

  for (const [key, v] of Object.entries(VARIANTS)) {
    variantSelect.add(new Option(v.name, key));
  }
  const undoBtn = $('undoBtn');

  let game = new Chess();
  let startColor = 'w';    // the color the player starts the game with
  let playerColor = 'w';   // the color the player controls right now
  let flipped = false;     // board turned around by the Flip button
  let orientation = 'w';
  let flipSchedule = null; // flip-flop variant: when the sides swap
  let rotSchedule = null;  // rotating variant: when the board shifts...
  let rotAxis = 'cols';    // ...and which way (ROTATIONS key)
  let animating = false;   // a board shift or piece switch is being shown
  let selected = null;     // selected square index
  let selectedMoves = [];  // legal moves from the selected square
  let thinking = false;
  let gameToken = 0;       // bumps on new game / undo so stale bot replies are ignored
  let drag = null;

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
        done(e.data.move);
      }
    };
    worker.onerror = (e) => {
      // e.g. opened via file:// where workers are blocked: fall back.
      e.preventDefault();
      worker = null;
      if (pending) {
        const { done, options: pendingOptions } = pending;
        pending = null;
        setTimeout(() => done(AI.bestMove(game, levelSelect.value, pendingOptions)), 0);
      }
    };
  } catch (_) {
    worker = null;
  }

  function requestBotMove(done) {
    // Flip-flop: on the last move before a swap the bot plays for the side it takes over next.
    // Rotating: on the last move before a shift the bot judges moves after the shift.
    const next = game.sanHistory.length + 1;
    const options = {
      handOver: !!flipSchedule && flipSchedule.isSwapPoint(next),
      rotate: rotSchedule && rotSchedule.isSwapPoint(next) ? rotAxis : null,
    };
    if (worker) {
      pending = { id: ++requestId, done, options };
      worker.postMessage({ id: pending.id, snapshot: game.snapshot(), level: levelSelect.value, options });
    } else {
      // Let the "thinking" status paint before the synchronous search.
      setTimeout(() => done(AI.bestMove(game, levelSelect.value, options)), 30);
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
   * swap). 0 if none.
   */
  function recentSwap() {
    const n = game.sanHistory.length;
    if (!flipSchedule || game.status().over) return 0;
    if (n > 0 && flipSchedule.isSwapPoint(n)) return n;
    if (n > 1 && flipSchedule.isSwapPoint(n - 1)) return n - 1;
    return 0;
  }
  let flashedSwap = 0; // swap point the status already flashed for

  function syncSides() {
    // A move that ends the game ends it before any swap.
    const n = game.sanHistory.length;
    playerColor = colorAt(game.status().over ? Math.max(0, n - 1) : n);
    orientation = flipped ? opposite(playerColor) : playerColor;
  }

  function maybeBotMove() {
    syncSides();
    if (game.turn === playerColor || game.status().over) return;
    thinking = true;
    render();
    const token = gameToken;
    requestBotMove((move) => {
      if (token !== gameToken) return;
      thinking = false;
      if (move) game.move(move);
      render();
      advance(); // flip-flop: after a swap the bot may move again
    });
  }

  // ---- Rotating board -----------------------------------------------------

  /** After any move: shift the board or switch the pieces if due, then let the bot move. */
  function advance() {
    // A move that ends the game ends it before any shift or switch.
    const n = game.sanHistory.length;
    if (game.status().over) maybeBotMove();
    else if (rotSchedule && rotSchedule.isSwapPoint(n)) shiftBoard(maybeBotMove);
    // Switcheroo: both sides make their first move as in standard chess.
    else if (game.variant === 'switcheroo' && n >= 2) switchPieces(maybeBotMove);
    else maybeBotMove();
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
          pieceEl.textContent = GLYPH[before[sq].toLowerCase()];
          pieceEl.animate([
            { transform: 'rotateY(0deg) scale(1)' },
            { transform: 'rotateY(90deg) scale(1.15)' },
          ], { duration: SWITCH_MS / 2, easing: 'ease-in' }).onfinish = () => {
            pieceEl.textContent = GLYPH[game.board[sq].toLowerCase()];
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
    }, mine ? BOT_PAUSE : still ? 0 : SHIFT_PAUSE); // let the player see the bot's move first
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
    const slide = (el, [x0, y0], [x1, y1]) => el.animate([
      { transform: `translate(${x0 * size}px, ${y0 * size}px)` },
      { transform: `translate(${x1 * size}px, ${y1 * size}px)` },
    ], { duration: SHIFT_MS, easing: 'ease-in-out' });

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
    if (n > 1 && rotSchedule.isSwapPoint(n - 1)) return n - 1;
    return 0;
  }

  /** King of the player who just moved, if a shift or switch left it in check. -1 if none. */
  function exposedKing() {
    if (!rotSchedule && game.variant !== 'switcheroo') return -1;
    const k = game.kingSquare(opposite(game.turn));
    return game.isAttacked(k, game.turn) ? k : -1;
  }

  // ---- Rendering ----------------------------------------------------------

  const pieceHTML = (p, extra = '') =>
    `<span class="piece ${colorOf(p) === 'w' ? 'white' : 'black'} ${extra}">${GLYPH[p.toLowerCase()]}</span>`;

  function render() {
    syncSides();
    const status = game.status();
    const last = game.lastMove();
    const checkSq = status.check ? game.kingSquare(game.turn) : -1;
    const exposedSq = status.over ? -1 : exposedKing();
    const targets = new Map(selectedMoves.map((m) => [m.to, m]));

    let html = '';
    for (let i = 0; i < 64; i++) {
      const sq = orientation === 'w' ? i : 63 - i;
      const r = sq >> 3, c = sq & 7;
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      if (last && (sq === last.from || sq === last.to)) cls.push('last');
      if (sq === selected) cls.push('selected');
      if (sq === checkSq) cls.push('check');
      if (sq === exposedSq) cls.push('exposed');
      if (targets.has(sq)) cls.push(targets.get(sq).captured ? 'capture' : 'target');

      const p = game.board[sq];
      let inner = p ? pieceHTML(p) : '';
      if (i % 8 === 0) inner += `<span class="coord rank">${8 - r}</span>`;
      if (i >= 56) inner += `<span class="coord file">${'abcdefgh'[c]}</span>`;
      html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
    }
    boardEl.innerHTML = html;

    renderStatus(status);
    renderMoveList(status);
    renderPlayers();
    renderVariantInfo();
    renderScheduleInfo(status);
    undoBtn.disabled = thinking || animating || game.sanHistory.length === 0;
  }

  function renderStatus(status) {
    let text;
    if (status.over) {
      if (status.reason === 'checkmate') {
        text = status.winner === playerColor ? 'Checkmate. You win!' : 'Checkmate. The bot wins.';
      } else {
        text = `Draw by ${status.reason}.`;
      }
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
    statusEl.textContent = text;
    statusEl.classList.toggle('over', status.over);
    // Flash once per swap or shift (restarting the animation if one is still running).
    const event = swap || shift;
    if (event && event !== flashedSwap) {
      statusEl.classList.remove('swapped');
      void statusEl.offsetWidth;
      statusEl.classList.add('swapped');
    }
    flashedSwap = event;
  }

  function renderScheduleInfo(status) {
    const sched = flipSchedule || rotSchedule;
    scheduleInfo.hidden = !sched || status.over;
    if (scheduleInfo.hidden) return;
    const what = flipSchedule ? '⇄ Sides switch' : '↻ The board shifts';
    const n = game.sanHistory.length;
    const left = sched.nextSwap(n) - n; // plies until the event
    scheduleInfo.textContent = left === 1
      ? `${what} after this move.`
      : `${what} in ${Math.ceil(left / 2)} move${left > 2 ? 's' : ''}.`;
  }

  /** Flip-flop / rotating timing as picked in the panel. */
  const scheduleChoice = () => ({ mode: scheduleMode.value, every: Schedule.clampEvery(scheduleEvery.value) });
  const scheduleLabel = ({ mode, every }) =>
    mode === 'random' ? 'randomly every 1–5 moves' : `every ${every} move${every > 1 ? 's' : ''}`;

  function renderVariantInfo() {
    const v = variantSelect.value;
    scheduleSettings.hidden = v !== 'flipflop' && v !== 'rotate';
    scheduleEveryLabel.hidden = scheduleMode.value === 'random';
    scheduleModeText.textContent = v === 'rotate' ? 'When' : 'Switch sides';
    axisLabel.hidden = v !== 'rotate';

    let text = VARIANTS[game.variant].description;
    if (flipSchedule) text += ` Switching ${scheduleLabel(flipSchedule)}.`;
    if (rotSchedule) text += ` Shifting ${AXIS_NAMES[rotAxis]} ${scheduleLabel(rotSchedule)}.`;
    const sched = flipSchedule || rotSchedule;
    const pick = scheduleChoice();
    if (v !== game.variant) {
      text = `Now playing: ${VARIANTS[game.variant].name}. ${VARIANTS[v].name} starts with the next new game.`;
    } else if (sched && (pick.mode !== sched.mode || (pick.mode === 'fixed' && pick.every !== sched.every) ||
        (rotSchedule && axisSelect.value !== rotAxis))) {
      text += ' The new settings start with the next new game.';
    }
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
      const swap = marks.has(i + 2) ? markAttr : '';
      html += `<li${swap}><span class="num">${i / 2 + 1}.</span><span${cur(i)}>${sans[i]}</span>` +
        `<span${cur(i + 1)}>${sans[i + 1] || ''}</span></li>`;
    }
    movesEl.innerHTML = html;
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  function renderPlayers() {
    // Pieces each side has captured, and the material balance.
    const taken = { w: [], b: [] };
    for (const h of game.history) {
      if (h.m && h.m.captured) taken[colorOf(h.m.piece)].push(h.m.captured);
    }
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
    const name = (color) => (color === playerColor ? 'You' : `Bot (${LEVEL_NAMES[levelSelect.value]})`);
    $('bottomName').textContent = name(bottom);
    $('topName').textContent = name(top);
    $('bottomCaptured').innerHTML = capturedHTML(bottom);
    $('topCaptured').innerHTML = capturedHTML(top);
  }

  // ---- Input --------------------------------------------------------------

  const canPlayerMove = () => !thinking && !animating && game.turn === playerColor && !game.status().over;

  function select(sq) {
    selected = sq;
    selectedMoves = game.moves().filter((m) => m.from === sq);
  }

  function clearSelection() {
    selected = null;
    selectedMoves = [];
  }

  function tryMove(candidates) {
    if (candidates[0].promotion) showPromotion(candidates);
    else playMove(candidates[0]);
  }

  function playMove(m) {
    game.move(m);
    clearSelection();
    render();
    advance();
  }

  function showPromotion(candidates) {
    promoBox.innerHTML = '';
    for (const t of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.innerHTML = pieceHTML(playerColor === 'w' ? t.toUpperCase() : t);
      btn.setAttribute('aria-label', { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        promoEl.hidden = true;
        playMove(candidates.find((m) => m.promotion === t));
      });
      promoBox.appendChild(btn);
    }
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
    if (e.button !== 0 || !canPlayerMove()) return;
    const sqEl = e.target.closest('.sq');
    if (!sqEl) return;
    const sq = Number(sqEl.dataset.sq);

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
    document.body.appendChild(ghost);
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
    const choice = colorSelect.value;
    startColor = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
    flipped = false;
    game = new Chess(START_FEN, { variant: variantSelect.value });
    const pick = scheduleChoice();
    flipSchedule = game.variant === 'flipflop' ? Schedule.createSchedule(pick.mode, pick.every) : null;
    rotSchedule = game.variant === 'rotate' ? Schedule.createSchedule(pick.mode, pick.every) : null;
    rotAxis = axisSelect.value;
    clearSelection();
    render();
    maybeBotMove();
  }

  function undo() {
    if (thinking || animating || !game.sanHistory.length) return;
    gameToken++;
    promoEl.hidden = true;
    game.undo();
    // Take back the bot's moves too, so it's the player's turn again (in
    // flip-flop the bot can have moved twice in a row around a swap).
    while (game.sanHistory.length && game.turn !== colorAt(game.sanHistory.length)) game.undo();
    clearSelection();
    render();
    maybeBotMove(); // e.g. player is black and undid back to the start
  }

  $('newBtn').addEventListener('click', newGame);
  undoBtn.addEventListener('click', undo);
  $('flipBtn').addEventListener('click', () => {
    flipped = !flipped;
    render();
  });
  levelSelect.addEventListener('change', render);
  const settingChanged = () => {
    // Switch right away if the game hasn't started; otherwise on the next new game.
    if (game.sanHistory.length === 0) newGame();
    else render();
  };
  variantSelect.addEventListener('change', settingChanged);
  scheduleMode.addEventListener('change', settingChanged);
  axisSelect.addEventListener('change', settingChanged);
  scheduleEvery.addEventListener('change', () => {
    scheduleEvery.value = Schedule.clampEvery(scheduleEvery.value);
    settingChanged();
  });

  newGame();
})();
