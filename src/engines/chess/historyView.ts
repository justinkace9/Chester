import type { MoveEntry } from '@/src/types/domain';
import { INITIAL_FEN } from './chessRules';

export interface ViewPositionResult {
  displayedFen: string;
  isViewingHistory: boolean;
  displayedMoveIndex: number | null; // 0-based index into moves[], or null when at initial position
  displayedMove: MoveEntry | null;
  lastMoveHighlight: { from: string; to: string } | null;
}

/**
 * Resolves the board snapshot to render given a separate `viewPly` cursor.
 * `viewPly === null` means live head; `0` means initial position before move 1;
 * `1..moves.length` shows the position after that half-move without mutating live state.
 */
export function resolveViewPosition(
  initialFen: string | undefined,
  moves: MoveEntry[],
  viewPly: number | null
): ViewPositionResult {
  const startFen = initialFen || INITIAL_FEN;

  if (moves.length === 0) {
    return {
      displayedFen: startFen,
      isViewingHistory: false,
      displayedMoveIndex: null,
      displayedMove: null,
      lastMoveHighlight: null,
    };
  }

  if (viewPly === null || viewPly >= moves.length) {
    const last = moves[moves.length - 1];
    return {
      displayedFen: last.afterFen,
      isViewingHistory: false,
      displayedMoveIndex: moves.length - 1,
      displayedMove: last,
      lastMoveHighlight: { from: last.from, to: last.to },
    };
  }

  const clampedPly = Math.max(0, Math.floor(viewPly));
  if (clampedPly === 0) {
    return {
      displayedFen: startFen,
      isViewingHistory: true,
      displayedMoveIndex: null,
      displayedMove: null,
      lastMoveHighlight: null,
    };
  }

  const move = moves[clampedPly - 1];
  return {
    displayedFen: move.afterFen,
    isViewingHistory: true,
    displayedMoveIndex: clampedPly - 1,
    displayedMove: move,
    lastMoveHighlight: { from: move.from, to: move.to },
  };
}
