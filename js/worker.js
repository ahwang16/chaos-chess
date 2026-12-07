// Runs the bot off the main thread so the page stays responsive while it thinks.
importScripts('engine.js', 'ai.js');

self.onmessage = (e) => {
  const { id, fen, level } = e.data;
  const game = new self.ChessEngine.Chess(fen);
  const m = self.ChessAI.bestMove(game, level);
  self.postMessage({ id, move: m && { from: m.from, to: m.to, promotion: m.promotion || null } });
};
