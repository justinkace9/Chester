import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardThemeId, PieceColor, PieceSymbol } from '@/src/types/domain';
import { getBoardTheme } from '@/src/data/boardThemes';
import {
  getBoardCells,
  getKingInCheckSquare,
  getLegalTargetsFrom,
  isPromotionMove,
} from '@/src/engines/chess/chessRules';
import { ChessPieceSvg } from './ChessPieces';
import { computeArrowGeometry, squareToSvgCenter } from '@/src/engines/chess/moveAnatomy';
import type { SquareControl } from '@/src/engines/chess/boardVision';
import type { Square } from 'chess.js';

export interface BoardMoveArrow {
  from: string;
  to: string;
  piece: PieceSymbol;
  color: PieceColor;
  tone?: 'standard' | 'capture' | 'check';
  isKnightJump?: boolean;
}

export interface BoardHighlightOptions {
  lastMove?: { from: string; to: string } | null;
  focusSquare?: string | null;
  highlightSquares?: string[];
  captureSquares?: string[];
  illegalSquare?: string | null;
}

interface ChessBoardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  allowedColor?: PieceColor | 'both';
  boardTheme?: BoardThemeId;
  viewingHistory?: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  selectionOnlyMode?: boolean;
  highlights?: BoardHighlightOptions;
  moveArrow?: BoardMoveArrow | null;
  showMoveArrow?: boolean;
  showGhostOrigin?: boolean;
  boardVisionMap?: Map<Square, SquareControl> | null;
  onMoveAttempt?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean | void;
  onSquareTap?: (square: string) => void;
  className?: string;
}

const PROMOTION_PIECES: Array<'q' | 'r' | 'b' | 'n'> = ['q', 'r', 'b', 'n'];

export function ChessBoard({
  fen,
  flipped = false,
  interactive = true,
  allowedColor = 'both',
  boardTheme,
  viewingHistory = false,
  showCoordinates = true,
  showLegalMoves = true,
  selectionOnlyMode = false,
  highlights,
  moveArrow = null,
  showMoveArrow = true,
  showGhostOrigin = true,
  boardVisionMap = null,
  onMoveAttempt,
  onSquareTap,
  className = '',
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    from: string;
    piece: { type: PieceSymbol; color: PieceColor };
    x: number;
    y: number;
  } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: PieceColor;
  } | null>(null);
  const [shakeSquare, setShakeSquare] = useState<string | null>(null);

  const activeTheme = useMemo(() => (boardTheme ? getBoardTheme(boardTheme) : null), [boardTheme]);

  // Clear stale selections or pending promotions whenever position or lock state changes
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
    setDragState(null);
  }, [fen, interactive, viewingHistory]);

  const cells = useMemo(() => getBoardCells(fen, flipped), [fen, flipped]);
  const checkSquare = useMemo(() => getKingInCheckSquare(fen), [fen]);

  const activeTurn = useMemo<PieceColor>(() => {
    const parts = fen.split(' ');
    return parts[1] === 'b' ? 'b' : 'w';
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || selectionOnlyMode || !interactive) return [];
    return getLegalTargetsFrom(fen, selectedSquare);
  }, [fen, interactive, selectedSquare, selectionOnlyMode]);

  const legalTargetMap = useMemo(
    () => new Map(legalTargets.map((t) => [t.to as string, t])),
    [legalTargets]
  );

  const staticHighlightSet = useMemo(
    () => new Set(highlights?.highlightSquares ?? []),
    [highlights?.highlightSquares]
  );
  const staticCaptureSet = useMemo(
    () => new Set(highlights?.captureSquares ?? []),
    [highlights?.captureSquares]
  );

  const arrowGeometry = useMemo(() => {
    if (!showMoveArrow || !moveArrow) return null;
    return computeArrowGeometry(
      moveArrow.from,
      moveArrow.to,
      flipped,
      Boolean(moveArrow.isKnightJump || moveArrow.piece === 'n')
    );
  }, [flipped, moveArrow, showMoveArrow]);

  const originSvgCenter = useMemo(() => {
    if (!showMoveArrow || !moveArrow) return null;
    return squareToSvgCenter(moveArrow.from, flipped);
  }, [flipped, moveArrow, showMoveArrow]);

  const arrowStrokeColor =
    moveArrow?.tone === 'check'
      ? '#DC4E4E'
      : moveArrow?.tone === 'capture'
        ? '#E07A3A'
        : '#D8B263';
  const markerId = `board-arrow-${moveArrow?.tone ?? 'standard'}`;

  const canInteractWithPiece = (color: PieceColor): boolean => {
    if (!interactive || selectionOnlyMode) return false;
    if (allowedColor === 'both') return color === activeTurn;
    return color === allowedColor && color === activeTurn;
  };

  const triggerIllegalFlash = (square: string) => {
    setShakeSquare(square);
    setTimeout(() => setShakeSquare((cur) => (cur === square ? null : cur)), 280);
  };

  const attemptMove = (from: string, to: string) => {
    if (from === to) return;
    if (isPromotionMove(fen, from, to)) {
      setPendingPromotion({ from, to, color: activeTurn });
      return;
    }
    const ok = onMoveAttempt?.(from, to);
    if (ok === false) {
      triggerIllegalFlash(to);
    }
    setSelectedSquare(null);
  };

  const getSquareFromPoint = (clientX: number, clientY: number): string | null => {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el) return null;
    const cell = el.closest('[data-square]') as HTMLElement | null;
    return cell?.dataset.square ?? null;
  };

  const handleSquareClick = (square: string, piece: { type: PieceSymbol; color: PieceColor } | null) => {
    if (selectionOnlyMode) {
      onSquareTap?.(square);
      return;
    }
    if (!interactive) return;

    if (selectedSquare && legalTargetMap.has(square)) {
      attemptMove(selectedSquare, square);
      return;
    }

    if (piece && canInteractWithPiece(piece.color)) {
      setSelectedSquare((cur) => (cur === square ? null : square));
      return;
    }

    if (selectedSquare && selectedSquare !== square) {
      // Allow parent handler to react to illegal click attempts in lessons
      const ok = onMoveAttempt?.(selectedSquare, square);
      if (ok === false) triggerIllegalFlash(square);
    }
    setSelectedSquare(null);
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    square: string,
    piece: { type: PieceSymbol; color: PieceColor } | null
  ) => {
    if (selectionOnlyMode || !interactive || !piece || !canInteractWithPiece(piece.color)) {
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const startX = e.clientX;
    const startY = e.clientY;
    let movedEnough = false;

    const handleMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!movedEnough && dist > 6) {
        movedEnough = true;
        setSelectedSquare(square);
      }
      if (movedEnough) {
        setDragState({ from: square, piece, x: ev.clientX, y: ev.clientY });
      }
    };

    const handleUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setDragState(null);

      if (movedEnough) {
        const dropSquare = getSquareFromPoint(ev.clientX, ev.clientY);
        if (dropSquare && dropSquare !== square) {
          attemptMove(square, dropSquare);
        }
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const themeStyle: React.CSSProperties = activeTheme
    ? ({
        backgroundColor: activeTheme.frame,
        '--board-light': activeTheme.lightSquare,
        '--board-dark': activeTheme.darkSquare,
        '--board-frame': activeTheme.frame,
        '--board-coord-light': activeTheme.coordOnLight,
        '--board-coord-dark': activeTheme.coordOnDark,
        '--board-highlight': activeTheme.lastMove,
        '--board-selected': activeTheme.selected,
      } as React.CSSProperties)
    : { backgroundColor: 'var(--board-frame)' };

  return (
    <div
      className={`relative select-none rounded-lg p-2.5 sm:p-3 border shadow-[0_18px_48px_rgba(0,0,0,0.42)] transition-colors duration-150 ${
        viewingHistory ? 'border-[var(--accent-gold)]/70' : 'border-[var(--border-hairline)]'
      } ${className}`}
      style={themeStyle}
    >
      <div
        ref={boardRef}
        className="relative grid grid-cols-8 grid-rows-8 w-full aspect-square overflow-hidden rounded-[4px] border border-black/30"
        role="grid"
        aria-label="Chessboard"
      >
        {cells.map((cell, index) => {
          const row = Math.floor(index / 8);
          const col = index % 8;
          const isSelected = selectedSquare === cell.square;
          const isLastMove =
            highlights?.lastMove?.from === cell.square || highlights?.lastMove?.to === cell.square;
          const isCheck = checkSquare === cell.square;
          const isFocus = highlights?.focusSquare === cell.square;
          const isStaticHighlight = staticHighlightSet.has(cell.square);
          const isStaticCapture = staticCaptureSet.has(cell.square);
          const isIllegal = highlights?.illegalSquare === cell.square || shakeSquare === cell.square;
          const targetInfo = legalTargetMap.get(cell.square);
          const isDraggingOrigin = dragState?.from === cell.square;

          const baseBg = cell.isLight ? 'var(--board-light)' : 'var(--board-dark)';
          const coordColor = cell.isLight ? 'var(--board-coord-light)' : 'var(--board-coord-dark)';

          return (
            <button
              key={cell.square}
              type="button"
              data-square={cell.square}
              onClick={() => handleSquareClick(cell.square, cell.piece)}
              onPointerDown={(e) => handlePointerDown(e, cell.square, cell.piece)}
              aria-label={`${cell.square}${cell.piece ? ` ${cell.piece.color === 'w' ? 'White' : 'Black'} ${cell.piece.type}` : ''}`}
              style={{ backgroundColor: baseBg }}
              className={`relative flex items-center justify-center w-full h-full touch-none focus-visible:z-20 transition-transform duration-100 ${
                interactive || selectionOnlyMode ? 'cursor-pointer' : 'cursor-default'
              } ${isIllegal ? 'animate-illegal' : ''}`}
            >
              {/* Overlays */}
              {isLastMove && (
                <span className="absolute inset-0 pointer-events-none" style={{ backgroundColor: 'var(--board-highlight)' }} />
              )}
              {(isSelected || isFocus) && (
                <span className="absolute inset-0 pointer-events-none" style={{ backgroundColor: 'var(--board-selected)' }} />
              )}
              {isCheck && (
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'radial-gradient(circle, rgba(216,100,100,0.92) 0%, rgba(168,59,59,0.52) 68%, transparent 100%)',
                  }}
                />
              )}
              {highlights?.illegalSquare === cell.square && (
                <span className="absolute inset-0 pointer-events-none border-2 border-[#D86464] bg-[#D86464]/35" />
              )}

              {/* Attacked / Defended Board Vision Overlay (non-hue-only counts + tints) */}
              {boardVisionMap && (() => {
                const info = boardVisionMap.get(cell.square);
                if (!info || info.status === 'none') return null;
                const overlayBg =
                  info.status === 'contested'
                    ? 'rgba(201, 162, 91, 0.24)'
                    : info.status === 'white'
                      ? 'rgba(70, 176, 126, 0.20)'
                      : 'rgba(130, 145, 224, 0.22)';
                const dotColor =
                  info.status === 'contested'
                    ? '#D8B263'
                    : info.status === 'white'
                      ? '#46B07E'
                      : '#8C9EE8';
                return (
                  <span
                    className="absolute inset-0 pointer-events-none z-[5]"
                    style={{ backgroundColor: overlayBg }}
                  >
                    <span
                      className="absolute top-[2px] right-[3px] text-[9px] font-mono-tabular font-semibold leading-none px-[2px] rounded-[2px] bg-black/55"
                      style={{ color: dotColor }}
                    >
                      {info.status === 'contested'
                        ? `${info.whiteAttackers}/${info.blackAttackers}`
                        : info.status === 'white'
                          ? `+${info.whiteAttackers}`
                          : `-${info.blackAttackers}`}
                    </span>
                  </span>
                );
              })()}

              {/* Ghost piece outline at the origin square so learners see where it moved from */}
              {showGhostOrigin &&
                !cell.piece &&
                moveArrow &&
                moveArrow.from === cell.square && (
                  <span
                    className="absolute inset-[7%] rounded-md border border-dashed border-[#D8B263]/80 flex items-center justify-center pointer-events-none z-[8] opacity-40"
                    aria-hidden="true"
                  >
                    <span className="w-[84%] h-[84%]">
                      <ChessPieceSvg type={moveArrow.piece} color={moveArrow.color} />
                    </span>
                  </span>
                )}

              {/* Lesson highlight dots / rings */}
              {isStaticHighlight && !targetInfo && (
                <span className="absolute w-[28%] h-[28%] rounded-full bg-[#C9A25B]/80 ring-2 ring-black/25 pointer-events-none" />
              )}
              {isStaticCapture && !targetInfo && (
                <span className="absolute inset-[7%] rounded-full border-[3.5px] border-[#D86464]/90 pointer-events-none" />
              )}

              {/* Legal move hints */}
              {showLegalMoves && targetInfo && !targetInfo.isCapture && (
                <span className="absolute w-[26%] h-[26%] rounded-full bg-[#121316]/35 pointer-events-none z-10" />
              )}
              {showLegalMoves && targetInfo && targetInfo.isCapture && (
                <span className="absolute inset-[5%] rounded-full border-[4px] border-[#121316]/40 pointer-events-none z-10" />
              )}

              {/* Piece */}
              {cell.piece && (
                <span
                  key={
                    highlights?.lastMove?.to === cell.square
                      ? `${cell.square}-${cell.piece.color}-${cell.piece.type}-${fen}`
                      : undefined
                  }
                  className={`relative z-10 w-[86%] h-[86%] flex items-center justify-center transition-opacity duration-100 ${
                    highlights?.lastMove?.to === cell.square ? 'animate-piece-arrive' : ''
                  } ${isDraggingOrigin ? 'opacity-20' : 'opacity-100'}`}
                >
                  <ChessPieceSvg type={cell.piece.type} color={cell.piece.color} />
                </span>
              )}

              {/* Coordinates */}
              {showCoordinates && col === 0 && (
                <span
                  className="absolute top-[3px] left-[4px] text-[10px] sm:text-[11px] font-mono-tabular font-semibold leading-none pointer-events-none opacity-85"
                  style={{ color: coordColor }}
                >
                  {cell.square[1]}
                </span>
              )}
              {showCoordinates && row === 7 && (
                <span
                  className="absolute bottom-[2px] right-[4px] text-[10px] sm:text-[11px] font-mono-tabular font-semibold leading-none pointer-events-none opacity-85"
                  style={{ color: coordColor }}
                >
                  {cell.square[0]}
                </span>
              )}
            </button>
          );
        })}

        {/* Animated From -> To SVG Move Arrow Overlay */}
        {arrowGeometry && moveArrow && (
          <svg
            key={`${moveArrow.from}-${moveArrow.to}-${fen}`}
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-20 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <marker
                id={markerId}
                markerWidth="5.2"
                markerHeight="5.2"
                refX="3.1"
                refY="2.6"
                orient="auto"
              >
                <path
                  d="M 0.4 0.4 L 4.6 2.6 L 0.4 4.8 L 1.25 2.6 Z"
                  fill={arrowStrokeColor}
                  stroke="#121316"
                  strokeWidth="0.35"
                />
              </marker>
            </defs>
            {/* Origin anchor ring */}
            {originSvgCenter && (
              <circle
                cx={originSvgCenter.x}
                cy={originSvgCenter.y}
                r="13"
                fill="none"
                stroke={arrowStrokeColor}
                strokeWidth="4.5"
                opacity="0.82"
              />
            )}
            {/* Subtle dark halo for crisp contrast on all 3 board themes */}
            <path
              d={arrowGeometry.pathD}
              fill="none"
              stroke="rgba(18, 19, 22, 0.55)"
              strokeWidth="22"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Animated directional path */}
            <path
              d={arrowGeometry.pathD}
              fill="none"
              stroke={arrowStrokeColor}
              strokeWidth="12.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={`url(#${markerId})`}
              className="animate-arrow-draw"
            />
          </svg>
        )}
      </div>

      {/* Floating dragged piece */}
      {dragState && (
        <div
          className="fixed z-50 pointer-events-none w-16 h-16 -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPieceSvg type={dragState.piece.type} color={dragState.piece.color} />
        </div>
      )}

      {/* Pawn promotion picker */}
      {pendingPromotion && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-[2px] rounded-lg">
          <div className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-lg p-5 shadow-2xl">
            <p className="text-sm font-semibold text-[var(--text-primary)] mb-3 text-center">
              Promote pawn to
            </p>
            <div className="grid grid-cols-4 gap-2">
              {PROMOTION_PIECES.map((promo) => (
                <button
                  key={promo}
                  type="button"
                  onClick={() => {
                    const { from, to } = pendingPromotion;
                    setPendingPromotion(null);
                    setSelectedSquare(null);
                    onMoveAttempt?.(from, to, promo);
                  }}
                  className="w-14 h-14 p-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] transition-colors cursor-pointer"
                  aria-label={`Promote to ${promo}`}
                >
                  <ChessPieceSvg type={promo} color={pendingPromotion.color} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="mt-3 w-full py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
