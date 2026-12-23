import { Chess, type Square, type Move } from 'chess.js';
import type { GameResult, MoveEntry, PieceColor, PieceSymbol } from '@/src/types/domain';
import { createId } from '@/src/repositories/AcademyRepository';

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export interface BoardCell {
  square: Square;
  piece: { type: PieceSymbol; color: PieceColor } | null;
  isLight: boolean;
}

export interface LegalTarget {
  to: Square;
  isCapture: boolean;
  isPromotion: boolean;
  isEnPassant: boolean;
  isCastling: boolean;
  san: string;
}

export interface GameOutcome {
  isOver: boolean;
  status: 'active' | 'check' | 'checkmate' | 'stalemate' | 'draw';
  result: GameResult;
  reason: string;
}

export function createChess(fen?: string): Chess {
  if (!fen || fen === 'start') {
    return new Chess();
  }
  return new Chess(fen);
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function getBoardCells(fen: string, flipped = false): BoardCell[] {
  const chess = createChess(fen);
  const board = chess.board();
  const cells: BoardCell[] = [];

  for (let displayRow = 0; displayRow < 8; displayRow++) {
    const row = flipped ? 7 - displayRow : displayRow;
    for (let displayCol = 0; displayCol < 8; displayCol++) {
      const col = flipped ? 7 - displayCol : displayCol;
      const square = `${FILES[col]}${RANKS[row]}` as Square;
      const occupant = board[row][col];
      const isLight = (row + col) % 2 === 0;
      cells.push({
        square,
        piece: occupant ? { type: occupant.type, color: occupant.color } : null,
        isLight,
      });
    }
  }
  return cells;
}

export function getLegalTargetsFrom(fen: string, square: string): LegalTarget[] {
  const chess = createChess(fen);
  const moves = chess.moves({ square: square as Square, verbose: true });
  const seen = new Map<string, LegalTarget>();

  for (const m of moves) {
    // Collapse multiple promotion choices onto a single square target
    if (seen.has(m.to)) continue;
    seen.set(m.to, {
      to: m.to,
      isCapture: Boolean(m.captured),
      isPromotion: Boolean(m.promotion),
      isEnPassant: m.flags.includes('e'),
      isCastling: m.flags.includes('k') || m.flags.includes('q'),
      san: m.san,
    });
  }
  return Array.from(seen.values());
}

export function isPromotionMove(fen: string, from: string, to: string): boolean {
  const chess = createChess(fen);
  const moves = chess.moves({ square: from as Square, verbose: true });
  return moves.some((m) => m.to === to && Boolean(m.promotion));
}

export function getGameOutcome(chess: Chess): GameOutcome {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'Black' : 'White';
    return {
      isOver: true,
      status: 'checkmate',
      result: chess.turn() === 'w' ? '0-1' : '1-0',
      reason: `Checkmate — ${winner} wins`,
    };
  }
  if (chess.isStalemate()) {
    return {
      isOver: true,
      status: 'stalemate',
      result: '1/2-1/2',
      reason: 'Draw by stalemate',
    };
  }
  if (chess.isInsufficientMaterial()) {
    return {
      isOver: true,
      status: 'draw',
      result: '1/2-1/2',
      reason: 'Draw by insufficient material',
    };
  }
  if (chess.isThreefoldRepetition()) {
    return {
      isOver: true,
      status: 'draw',
      result: '1/2-1/2',
      reason: 'Draw by threefold repetition',
    };
  }
  if (chess.isDraw()) {
    return {
      isOver: true,
      status: 'draw',
      result: '1/2-1/2',
      reason: 'Draw by 50-move rule',
    };
  }
  if (chess.inCheck()) {
    return {
      isOver: false,
      status: 'check',
      result: '*',
      reason: `${chess.turn() === 'w' ? 'White' : 'Black'} is in check`,
    };
  }
  return {
    isOver: false,
    status: 'active',
    result: '*',
    reason: '',
  };
}

export function getKingInCheckSquare(fen: string): Square | null {
  try {
    const chess = createChess(fen);
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = board[r][c];
        if (sq && sq.type === 'k' && sq.color === turn) {
          return sq.square;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export interface AppliedMoveResult {
  success: boolean;
  error?: string;
  move?: Move;
  moveEntry?: MoveEntry;
  nextFen: string;
  outcome: GameOutcome;
}

export function applyChessMove(params: {
  fen: string;
  from?: string;
  to?: string;
  san?: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  ply: number;
}): AppliedMoveResult {
  const chess = createChess(params.fen);
  let move: Move | null = null;

  try {
    if (params.san) {
      move = chess.move(params.san);
    } else if (params.from && params.to) {
      move = chess.move({
        from: params.from as Square,
        to: params.to as Square,
        promotion: params.promotion,
      });
    } else {
      move = null;
    }
  } catch {
    move = null;
  }

  if (!move) {
    return {
      success: false,
      error: params.san
        ? `Illegal SAN move: ${params.san}.`
        : `Illegal move: ${params.from ?? '?'} to ${params.to ?? '?'}.`,
      nextFen: params.fen,
      outcome: getGameOutcome(chess),
    };
  }

  const outcome = getGameOutcome(chess);
  const fullMoveNumber = Math.floor(params.ply / 2) + 1;

  const entry: MoveEntry = {
    id: createId('mv'),
    ply: params.ply + 1,
    moveNumber: fullMoveNumber,
    color: move.color,
    piece: move.piece,
    from: move.from,
    to: move.to,
    san: move.san,
    lan: move.lan,
    beforeFen: params.fen,
    afterFen: chess.fen(),
    captured: move.captured,
    promotion: move.promotion,
    flags: move.flags,
    isCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    timestamp: new Date().toISOString(),
  };

  return {
    success: true,
    move,
    moveEntry: entry,
    nextFen: chess.fen(),
    outcome,
  };
}

export function parseUciMove(uci: string): {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
} | null {
  const trimmed = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(trimmed)) {
    return null;
  }
  const promotion = trimmed.length === 5 ? (trimmed[4] as 'q' | 'r' | 'b' | 'n') : undefined;
  return {
    from: trimmed.slice(0, 2),
    to: trimmed.slice(2, 4),
    promotion,
  };
}

export function buildPgnFromMoves(initialFen: string, moves: MoveEntry[]): string {
  const chess = createChess(initialFen);
  for (const m of moves) {
    try {
      chess.move(m.san);
    } catch {
      break;
    }
  }
  return chess.pgn();
}

export function getCapturedMaterial(fen: string): {
  whiteCaptured: PieceSymbol[];
  blackCaptured: PieceSymbol[];
  materialAdvantage: number; // positive = White ahead
} {
  const startingCounts: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  const current: Record<PieceColor, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  const chess = createChess(fen);
  const board = chess.board();
  for (const row of board) {
    for (const cell of row) {
      if (cell) {
        current[cell.color][cell.type] += 1;
      }
    }
  }

  const whiteCaptured: PieceSymbol[] = [];
  const blackCaptured: PieceSymbol[] = [];
  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

  for (const piece of order) {
    const missingBlack = Math.max(0, startingCounts[piece] - current.b[piece]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(piece);
    const missingWhite = Math.max(0, startingCounts[piece] - current.w[piece]);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(piece);
  }

  const whiteScore = order.reduce((sum, p) => sum + current.w[p] * PIECE_VALUES[p], 0);
  const blackScore = order.reduce((sum, p) => sum + current.b[p] * PIECE_VALUES[p], 0);

  return {
    whiteCaptured,
    blackCaptured,
    materialAdvantage: whiteScore - blackScore,
  };
}
