import React, { useMemo } from 'react';
import { getCapturedMaterial } from '@/src/engines/chess/chessRules';
import { analyzeBoardVision, type BoardVisionReport } from '@/src/engines/chess/boardVision';
import { ChessPieceSvg } from './ChessPieces';

interface MaterialActivityBarProps {
  fen: string;
  boardVision?: BoardVisionReport;
  className?: string;
}

export function MaterialActivityBar({
  fen,
  boardVision,
  className = '',
}: MaterialActivityBarProps) {
  const material = useMemo(() => getCapturedMaterial(fen), [fen]);
  const vision = useMemo(() => boardVision ?? analyzeBoardVision(fen), [boardVision, fen]);

  const totalMobility = Math.max(1, vision.whiteMobility + vision.blackMobility);
  const whiteSharePct = Math.round((vision.whiteMobility / totalMobility) * 100);

  const advantageLabel =
    material.materialAdvantage === 0
      ? 'Equal material'
      : material.materialAdvantage > 0
        ? `White +${material.materialAdvantage}`
        : `Black +${Math.abs(material.materialAdvantage)}`;

  return (
    <div
      className={`px-3.5 py-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5 text-xs ${className}`}
    >
      {/* Material Balance Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-medium shrink-0">
            Material
          </span>
          <span className="font-mono-tabular font-semibold text-[var(--text-primary)] whitespace-nowrap">
            {advantageLabel}
          </span>
        </div>

        <div className="flex items-center gap-3 min-w-0">
          {material.whiteCaptured.length > 0 && (
            <div className="flex items-center gap-0.5" title="Black pieces captured by White">
              {material.whiteCaptured.slice(0, 7).map((p, idx) => (
                <span key={`wc-${p}-${idx}`} className="w-3.5 h-3.5">
                  <ChessPieceSvg type={p} color="b" />
                </span>
              ))}
              {material.whiteCaptured.length > 7 && (
                <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] ml-0.5">
                  +{material.whiteCaptured.length - 7}
                </span>
              )}
            </div>
          )}

          {material.blackCaptured.length > 0 && (
            <div className="flex items-center gap-0.5" title="White pieces captured by Black">
              {material.blackCaptured.slice(0, 7).map((p, idx) => (
                <span key={`bc-${p}-${idx}`} className="w-3.5 h-3.5">
                  <ChessPieceSvg type={p} color="w" />
                </span>
              ))}
              {material.blackCaptured.length > 7 && (
                <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] ml-0.5">
                  +{material.blackCaptured.length - 7}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Piece Activity / Mobility Bar */}
      <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-medium">
            Activity &amp; Control
          </span>
          <span className="font-mono-tabular text-[var(--text-secondary)]">
            <span className="text-[var(--text-primary)] font-medium">W {vision.whiteMobility}</span>
            <span className="text-[var(--text-muted)]"> vs </span>
            <span className="text-[var(--text-primary)] font-medium">B {vision.blackMobility}</span>
            <span className="hidden sm:inline text-[var(--text-muted)]"> legal moves</span>
          </span>
        </div>

        <div
          className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex"
          aria-label={`Piece mobility: White ${vision.whiteMobility}, Black ${vision.blackMobility}`}
        >
          <div
            className="h-full bg-[#ECE6DA] transition-all duration-300"
            style={{ width: `${whiteSharePct}%` }}
          />
          <div
            className="h-full bg-[#5D667A] transition-all duration-300"
            style={{ width: `${100 - whiteSharePct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-[var(--text-muted)]">
          <span>White controls {vision.whiteControlledCount} sq</span>
          <span>Contested {vision.contestedCount}</span>
          <span>Black controls {vision.blackControlledCount} sq</span>
        </div>
      </div>
    </div>
  );
}
