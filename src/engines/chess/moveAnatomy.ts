import type { MoveEntry, PieceSymbol } from '@/src/types/domain';
import { PIECE_NAMES } from './chessRules';

export interface MoveAnatomy {
  originSquare: string;
  destSquare: string;
  pieceName: string;
  sideLabel: 'White' | 'Black';
  whatMoved: string;
  howMoved: string;
  shortTag: string;
  isCapture: boolean;
  isCastle: boolean;
  isKnightJump: boolean;
  arrowTone: 'standard' | 'capture' | 'check';
}

export interface ArrowGeometry {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pathD: string;
  isKnightJump: boolean;
}

const FILE_INDEX: Record<string, number> = {
  a: 0,
  b: 1,
  c: 2,
  d: 3,
  e: 4,
  f: 5,
  g: 6,
  h: 7,
};

/**
 * Returns square center coordinates inside an 800x800 SVG coordinate grid,
 * matching ChessBoard's orientation when flipped is true or false.
 */
export function squareToSvgCenter(square: string, flipped = false): { x: number; y: number } {
  const fileChar = square[0]?.toLowerCase() ?? 'a';
  const rankNum = Number(square[1] ?? '1');
  const rawCol = FILE_INDEX[fileChar] ?? 0;
  const rawRow = Math.max(0, Math.min(7, 8 - rankNum));

  const col = flipped ? 7 - rawCol : rawCol;
  const row = flipped ? 7 - rawRow : rawRow;

  return {
    x: col * 100 + 50,
    y: row * 100 + 50,
  };
}

/**
 * Computes a crisp SVG arrow path between two squares inside an 800x800 board viewBox.
 * Knight jumps bend cleanly along an L-shaped corner so the trajectory matches real movement.
 */
export function computeArrowGeometry(
  from: string,
  to: string,
  flipped = false,
  isKnightJump = false
): ArrowGeometry {
  const start = squareToSvgCenter(from, flipped);
  const rawEnd = squareToSvgCenter(to, flipped);

  const dx = rawEnd.x - start.x;
  const dy = rawEnd.y - start.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1) {
    return {
      startX: start.x,
      startY: start.y,
      endX: rawEnd.x,
      endY: rawEnd.y,
      pathD: `M ${start.x} ${start.y} L ${rawEnd.x} ${rawEnd.y}`,
      isKnightJump,
    };
  }

  // Slightly shorten tip so the arrowhead lands cleanly near square center without covering edges
  const tipPullback = 18;
  const startPush = 14;

  if (isKnightJump) {
    // Route along the longer leg first, then turn 90 degrees into the destination square
    const goHorizontalFirst = Math.abs(dx) > Math.abs(dy);
    const kneeX = goHorizontalFirst ? rawEnd.x : start.x;
    const kneeY = goHorizontalFirst ? start.y : rawEnd.y;

    const leg1Len = Math.hypot(kneeX - start.x, kneeY - start.y) || 1;
    const sX = start.x + ((kneeX - start.x) / leg1Len) * startPush;
    const sY = start.y + ((kneeY - start.y) / leg1Len) * startPush;

    const leg2Len = Math.hypot(rawEnd.x - kneeX, rawEnd.y - kneeY) || 1;
    const eX = rawEnd.x - ((rawEnd.x - kneeX) / leg2Len) * tipPullback;
    const eY = rawEnd.y - ((rawEnd.y - kneeY) / leg2Len) * tipPullback;

    // Gentle corner fillet for an editorial, handcrafted look
    const r = 16;
    const dir1X = (kneeX - start.x) / leg1Len;
    const dir1Y = (kneeY - start.y) / leg1Len;
    const dir2X = (rawEnd.x - kneeX) / leg2Len;
    const dir2Y = (rawEnd.y - kneeY) / leg2Len;

    const cornerInX = kneeX - dir1X * r;
    const cornerInY = kneeY - dir1Y * r;
    const cornerOutX = kneeX + dir2X * r;
    const cornerOutY = kneeY + dir2Y * r;

    return {
      startX: sX,
      startY: sY,
      endX: eX,
      endY: eY,
      pathD: `M ${sX.toFixed(1)} ${sY.toFixed(1)} L ${cornerInX.toFixed(1)} ${cornerInY.toFixed(1)} Q ${kneeX.toFixed(1)} ${kneeY.toFixed(1)} ${cornerOutX.toFixed(1)} ${cornerOutY.toFixed(1)} L ${eX.toFixed(1)} ${eY.toFixed(1)}`,
      isKnightJump: true,
    };
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const sX = start.x + ux * startPush;
  const sY = start.y + uy * startPush;
  const eX = rawEnd.x - ux * tipPullback;
  const eY = rawEnd.y - uy * tipPullback;

  return {
    startX: sX,
    startY: sY,
    endX: eX,
    endY: eY,
    pathD: `M ${sX.toFixed(1)} ${sY.toFixed(1)} L ${eX.toFixed(1)} ${eY.toFixed(1)}`,
    isKnightJump: false,
  };
}

function describeMovementGeometry(move: MoveEntry): string {
  const fromFile = FILE_INDEX[move.from[0]] ?? 0;
  const toFile = FILE_INDEX[move.to[0]] ?? 0;
  const fromRank = Number(move.from[1]);
  const toRank = Number(move.to[1]);
  const df = Math.abs(toFile - fromFile);
  const dr = Math.abs(toRank - fromRank);
  const steps = Math.max(df, dr);

  if (move.flags.includes('k')) {
    return 'King slides two squares toward the h-file rook, and the rook jumps beside it on the same turn.';
  }
  if (move.flags.includes('q')) {
    return 'King slides two squares toward the a-file rook, and the rook jumps across to protect the center.';
  }
  if (move.flags.includes('e')) {
    return `Captures en passant diagonally from ${move.from} to ${move.to}, removing the pawn it passed.`;
  }
  if (move.piece === 'n') {
    return 'Leaps over blocking pieces in an L-shape (two squares along one axis, one square perpendicular).';
  }
  if (move.piece === 'p') {
    if (move.captured) {
      return `Advances diagonally one square from ${move.from} to capture on ${move.to}.`;
    }
    return steps === 2
      ? `Uses its initial two-square advance straight forward from ${move.from} to ${move.to}.`
      : `Steps one square straight forward from ${move.from} to ${move.to}.`;
  }
  if (move.piece === 'k') {
    return `Steps one square ${df === 1 && dr === 1 ? 'diagonally' : df === 1 ? 'horizontally' : 'vertically'} from ${move.from} to ${move.to}.`;
  }
  if (df === dr) {
    return `Slides diagonally ${steps} ${steps === 1 ? 'square' : 'squares'} along an open line from ${move.from} to ${move.to}.`;
  }
  if (df === 0) {
    return `Slides ${steps} ${steps === 1 ? 'square' : 'squares'} along the ${move.from[0]}-file from ${move.from} to ${move.to}.`;
  }
  return `Slides ${steps} ${steps === 1 ? 'square' : 'squares'} along rank ${move.from[1]} from ${move.from} to ${move.to}.`;
}

/**
 * Generates accurate What / How facts directly from an authoritative chess.js MoveEntry.
 */
export function analyzeMoveAnatomy(move: MoveEntry): MoveAnatomy {
  const sideLabel: 'White' | 'Black' = move.color === 'w' ? 'White' : 'Black';
  const pieceName = PIECE_NAMES[move.piece as PieceSymbol] ?? 'Piece';
  const isCapture = Boolean(move.captured);
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const isKnightJump = move.piece === 'n';

  let whatMoved = `${sideLabel} moves ${pieceName} from ${move.from} to ${move.to}.`;
  let shortTag = `${pieceName} move`;

  if (move.flags.includes('k')) {
    whatMoved = `${sideLabel} castles kingside (${move.san}).`;
    shortTag = 'Kingside castle';
  } else if (move.flags.includes('q')) {
    whatMoved = `${sideLabel} castles queenside (${move.san}).`;
    shortTag = 'Queenside castle';
  } else if (isCapture && move.captured) {
    const capName = PIECE_NAMES[move.captured] ?? 'piece';
    whatMoved = `${sideLabel}'s ${pieceName} captures Black's ${capName} on ${move.to} (from ${move.from}).`;
    if (move.color === 'b') {
      whatMoved = `Black's ${pieceName} captures White's ${capName} on ${move.to} (from ${move.from}).`;
    }
    shortTag = `Captures ${capName.toLowerCase()}`;
  }

  if (move.promotion) {
    const promoName = PIECE_NAMES[move.promotion] ?? 'Queen';
    whatMoved += ` Promotes to a ${promoName}.`;
    shortTag = `Promotes to ${promoName}`;
  }

  if (move.isCheckmate) {
    whatMoved += ' Checkmate!';
    shortTag = 'Checkmate';
  } else if (move.isCheck) {
    whatMoved += ' Delivers check.';
    shortTag = isCapture ? 'Capture + check' : 'Check';
  }

  let howMoved = describeMovementGeometry(move);
  if (move.promotion) {
    howMoved += ` Upon reaching the far rank it converts into a ${PIECE_NAMES[move.promotion]}.`;
  }

  const arrowTone: MoveAnatomy['arrowTone'] =
    move.isCheck || move.isCheckmate ? 'check' : isCapture ? 'capture' : 'standard';

  return {
    originSquare: move.from,
    destSquare: move.to,
    pieceName,
    sideLabel,
    whatMoved,
    howMoved,
    shortTag,
    isCapture,
    isCastle,
    isKnightJump,
    arrowTone,
  };
}
