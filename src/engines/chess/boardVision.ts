import { Chess, type Square } from 'chess.js';
import { FILES, RANKS } from './chessRules';

export interface SquareControl {
  square: Square;
  whiteAttackers: number;
  blackAttackers: number;
  status: 'white' | 'black' | 'contested' | 'none';
}

export interface BoardVisionReport {
  squares: Map<Square, SquareControl>;
  whiteControlledCount: number;
  blackControlledCount: number;
  contestedCount: number;
  whiteMobility: number;
  blackMobility: number;
}

/**
 * Computes real per-square control (attacked/defended counts) and legal move
 * mobility for both sides directly through chess.js.
 */
export function analyzeBoardVision(fen: string): BoardVisionReport {
  const squares = new Map<Square, SquareControl>();
  let whiteControlledCount = 0;
  let blackControlledCount = 0;
  let contestedCount = 0;
  let whiteMobility = 0;
  let blackMobility = 0;

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return {
      squares,
      whiteControlledCount: 0,
      blackControlledCount: 0,
      contestedCount: 0,
      whiteMobility: 0,
      blackMobility: 0,
    };
  }

  for (const r of RANKS) {
    for (const f of FILES) {
      const sq = `${f}${r}` as Square;
      const whiteAttackers = chess.attackers(sq, 'w').length;
      const blackAttackers = chess.attackers(sq, 'b').length;

      let status: SquareControl['status'] = 'none';
      if (whiteAttackers > 0 && blackAttackers > 0) {
        status = 'contested';
        contestedCount += 1;
      } else if (whiteAttackers > 0) {
        status = 'white';
        whiteControlledCount += 1;
      } else if (blackAttackers > 0) {
        status = 'black';
        blackControlledCount += 1;
      }

      squares.set(sq, { square: sq, whiteAttackers, blackAttackers, status });
    }
  }

  // Compute legal mobility safely for each side by toggling the active color when king is legal
  const parts = fen.split(' ');
  const activeColor = parts[1] === 'b' ? 'b' : 'w';
  try {
    if (activeColor === 'w') {
      whiteMobility = chess.moves().length;
      const blackFen = [...parts];
      blackFen[1] = 'b';
      blackFen[3] = '-';
      const blackChess = new Chess(blackFen.join(' '));
      blackMobility = blackChess.moves().length;
    } else {
      blackMobility = chess.moves().length;
      const whiteFen = [...parts];
      whiteFen[1] = 'w';
      whiteFen[3] = '-';
      const whiteChess = new Chess(whiteFen.join(' '));
      whiteMobility = whiteChess.moves().length;
    }
  } catch {
    // If side-swapped FEN puts opponent king illegally in check, keep current side's legal moves safely
    if (activeColor === 'w') whiteMobility = chess.moves().length;
    else blackMobility = chess.moves().length;
  }

  return {
    squares,
    whiteControlledCount,
    blackControlledCount,
    contestedCount,
    whiteMobility,
    blackMobility,
  };
}
