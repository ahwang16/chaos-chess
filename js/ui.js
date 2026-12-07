/*
 * Board UI: rendering, click/drag input, promotion picker, bot turns.
 */
(function () {
  'use strict';

  const { Chess, START_FEN, VARIANTS, colorOf, opposite } = window.ChessEngine;
  const AI = window.ChessAI;

  // Solid glyphs for both colors (styled via CSS); ︎ stops the pawn
  // rendering as an emoji on some platforms.
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
  const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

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

  for (const [key, v] of Object.entries(VARIANTS)) {
    variantSelect.add(new Option(v.name, key));
  }
  const undoBtn = $('undoBtn');

  let game = new Chess();
  let playerColor = 'w';
  let orientation = 'w';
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
        const done = pending.done;
        pending = null;
        setTimeout(() => done(AI.bestMove(game, levelSelect.value)), 0);
      }
    };
  } catch (_) {
    worker = null;
  }

  function requestBotMove(done) {
    if (worker) {
      pending = { id: ++requestId, done };
      worker.postMessage({ id: pending.id, snapshot: game.snapshot(), level: levelSelect.value });
    } else {
      // Let the "thinking" status paint before the synchronous search.
      setTimeout(() => done(AI.bestMove(game, levelSelect.value)), 30);
    }
  }

  function maybeBotMove() {
    if (game.turn === playerColor || game.status().over) return;
    thinking = true;
    render();
    const token = gameToken;
    requestBotMove((move) => {
      if (token !== gameToken) return;
      thinking = false;
      if (move) game.move(move);
      render();
    });
  }

  // ---- Rendering ----------------------------------------------------------

  const pieceHTML = (p, extra = '') =>
    `<span class="piece ${colorOf(p) === 'w' ? 'white' : 'black'} ${extra}">${GLYPH[p.toLowerCase()]}</span>`;

  function render() {
    const status = game.status();
    const last = game.lastMove();
    const checkSq = status.check ? game.kingSquare(game.turn) : -1;
    const targets = new Map(selectedMoves.map((m) => [m.to, m]));

    let html = '';
    for (let i = 0; i < 64; i++) {
      const sq = orientation === 'w' ? i : 63 - i;
      const r = sq >> 3, c = sq & 7;
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      if (last && (sq === last.from || sq === last.to)) cls.push('last');
      if (sq === selected) cls.push('selected');
      if (sq === checkSq) cls.push('check');
      if (targets.has(sq)) cls.push(targets.get(sq).captured ? 'capture' : 'target');

      const p = game.board[sq];
      let inner = p ? pieceHTML(p) : '';
      if (i % 8 === 0) inner += `<span class="coord rank">${8 - r}</span>`;
      if (i >= 56) inner += `<span class="coord file">${'abcdefgh'[c]}</span>`;
      html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
    }
    boardEl.innerHTML = html;

    renderStatus(status);
    renderMoveList();
    renderPlayers();
    renderVariantInfo();
    undoBtn.disabled = thinking || game.sanHistory.length === 0;
  }

  function renderStatus(status) {
    let text;
    if (status.over) {
      if (status.reason === 'checkmate') {
        text = status.winner === playerColor ? 'Checkmate. You win!' : 'Checkmate. The bot wins.';
      } else {
        text = `Draw by ${status.reason}.`;
      }
    } else if (thinking) {
      text = 'Bot is thinking…';
    } else if (game.turn === playerColor) {
      text = status.check ? 'Check! Your move.' : 'Your move.';
    } else {
      text = 'Bot to move.';
    }
    statusEl.textContent = text;
    statusEl.classList.toggle('over', status.over);
  }

  function renderVariantInfo() {
    let text = VARIANTS[game.variant].description;
    if (variantSelect.value !== game.variant) {
      text = `Now playing: ${VARIANTS[game.variant].name}. ${VARIANTS[variantSelect.value].name} starts with the next new game.`;
    }
    variantInfo.textContent = text;
  }

  function renderMoveList() {
    const sans = game.sanHistory;
    let html = '';
    for (let i = 0; i < sans.length; i += 2) {
      const cur = (j) => (j === sans.length - 1 ? ' class="current"' : '');
      html += `<li><span class="num">${i / 2 + 1}.</span><span${cur(i)}>${sans[i]}</span>` +
        `<span${cur(i + 1)}>${sans[i + 1] || ''}</span></li>`;
    }
    movesEl.innerHTML = html;
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  function renderPlayers() {
    // Pieces each side has captured, and the material balance.
    const taken = { w: [], b: [] };
    for (const h of game.history) {
      if (h.m.captured) taken[colorOf(h.m.piece)].push(h.m.captured);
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

  const canPlayerMove = () => !thinking && game.turn === playerColor && !game.status().over;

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
    maybeBotMove();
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
    pending = null;
    promoEl.hidden = true;
    const choice = colorSelect.value;
    playerColor = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
    orientation = playerColor;
    game = new Chess(START_FEN, { variant: variantSelect.value });
    clearSelection();
    render();
    maybeBotMove();
  }

  function undo() {
    if (thinking || !game.sanHistory.length) return;
    gameToken++;
    promoEl.hidden = true;
    game.undo();
    // Take back the bot's reply too, so it's the player's turn again.
    if (game.turn !== playerColor && game.sanHistory.length) game.undo();
    clearSelection();
    render();
    maybeBotMove(); // e.g. player is black and undid back to the start
  }

  $('newBtn').addEventListener('click', newGame);
  undoBtn.addEventListener('click', undo);
  $('flipBtn').addEventListener('click', () => {
    orientation = opposite(orientation);
    render();
  });
  levelSelect.addEventListener('change', render);
  variantSelect.addEventListener('change', () => {
    // Switch right away if the game hasn't started; otherwise on the next new game.
    if (game.sanHistory.length === 0) newGame();
    else render();
  });

  newGame();
})();
