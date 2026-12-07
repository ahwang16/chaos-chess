// Runs the bot off the main thread so the page stays responsive while it thinks.
importScripts('engine.js', 'ai.js');

self.onmessage = (e) => {
  const { id, snapshot, level, options } = e.data;
  // Replaying the moves restores variant state FEN can't hold (e.g. which pieces have moved).
  const game = self.ChessEngine.Chess.fromSnapshot(snapshot);
  const m = self.ChessAI.bestMove(game, level, options);
  self.postMessage({ id, move: m && { from: m.from, to: m.to, promotion: m.promotion || null } });
};
