import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { AiDifficulty } from '../types.ts';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

function centerBonus(sq: Square): number {
  const file = sq.charCodeAt(0) - 97; // 0..7
  const rank = parseInt(sq[1], 10) - 1; // 0..7
  const df = 3.5 - Math.abs(file - 3.5);
  const dr = 3.5 - Math.abs(rank - 3.5);
  return Math.round((df + dr) * 6);
}

function evaluateBoard(chess: Chess, perspective: Color): number {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -99999 : 99999;
  }
  if (chess.isDraw()) {
    return 0;
  }
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      const base = PIECE_VALUES[cell.type] + centerBonus(cell.square);
      score += cell.color === perspective ? base : -base;
    }
  }
  return score;
}

function filterFrozenMoves(moves: Move[], frozenSquare: Square | null): Move[] {
  if (!frozenSquare) return moves;
  const filtered = moves.filter((m) => m.from !== frozenSquare);
  // Only fall back to all moves if freezing left zero legal moves (e.g. forced block in check)
  return filtered.length > 0 ? filtered : moves;
}

/**
 * Easy AI (default requested in spec):
 * Random legal move weighted by capture value, promotion, check, and instant checkmate.
 */
function pickEasyWeightedMove(chess: Chess, legalMoves: Move[]): Move {
  const weights = legalMoves.map((m) => {
    let weight = 10;
    if (m.captured) {
      weight += (PIECE_VALUES[m.captured] / 100) * 18; // Pawn +18, Knight +57, Queen +162
    }
    if (m.promotion) {
      weight += 90;
    }
    // Check if move delivers check or checkmate
    const clone = new Chess(chess.fen());
    clone.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' });
    if (clone.isCheckmate()) {
      weight += 2500;
    } else if (clone.isCheck()) {
      weight += 24;
    }
    return weight;
  });

  const total = weights.reduce((acc, w) => acc + w, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < legalMoves.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return legalMoves[i];
  }
  return legalMoves[legalMoves.length - 1];
}

function minimax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: Color
): number {
  if (depth === 0 || chess.isGameOver()) {
    return evaluateBoard(chess, perspective);
  }

  const moves = chess.moves({ verbose: true });
  // Order captures first for better alpha-beta pruning
  moves.sort((a, b) => {
    const va = a.captured ? PIECE_VALUES[a.captured] : 0;
    const vb = b.captured ? PIECE_VALUES[b.captured] : 0;
    return vb - va;
  });

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = minimax(chess, depth - 1, alpha, beta, false, perspective);
      chess.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = minimax(chess, depth - 1, alpha, beta, true, perspective);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function computeBestMove(
  fen: string,
  depth = 3,
  frozenSquare: Square | null = null
): Move | null {
  const chess = new Chess(fen);
  const rawMoves = chess.moves({ verbose: true });
  const moves = filterFrozenMoves(rawMoves, frozenSquare);
  if (moves.length === 0) return null;

  const perspective = chess.turn();
  moves.sort((a, b) => {
    const va = a.captured ? PIECE_VALUES[a.captured] : 0;
    const vb = b.captured ? PIECE_VALUES[b.captured] : 0;
    return vb - va;
  });

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    // Only search Queen promotions to avoid branching 4x
    if (m.promotion && m.promotion !== 'q') continue;
    chess.move(m);
    const score =
      minimax(chess, depth - 1, -Infinity, Infinity, false, perspective) +
      (Math.random() * 4 - 2);
    chess.undo();
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

export function chooseAiMove(
  fen: string,
  difficulty: AiDifficulty = 'easy',
  frozenSquare: Square | null = null
): Move | null {
  const chess = new Chess(fen);
  const rawMoves = chess.moves({ verbose: true });
  const legalMoves = filterFrozenMoves(rawMoves, frozenSquare).filter(
    (m) => !m.promotion || m.promotion === 'q'
  );
  if (legalMoves.length === 0) return null;

  if (difficulty === 'easy') {
    return pickEasyWeightedMove(chess, legalMoves);
  }
  if (difficulty === 'medium') {
    return computeBestMove(fen, 2, frozenSquare);
  }
  return computeBestMove(fen, 3, frozenSquare);
}
