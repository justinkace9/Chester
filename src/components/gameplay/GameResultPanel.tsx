import React from 'react';
import { Eye, RotateCcw, Trophy } from 'lucide-react';
import type { GameResult } from '@/src/types/domain';
import { formatDurationSeconds } from '@/src/engines/chess/chessClock';

interface GameResultPanelProps {
  result: GameResult;
  reason: string;
  whiteName: string;
  blackName: string;
  plyCount: number;
  durationSeconds: number;
  onReviewGame: () => void;
  onNewGame: () => void;
}

export function GameResultPanel({
  result,
  reason,
  whiteName,
  blackName,
  plyCount,
  durationSeconds,
  onReviewGame,
  onNewGame,
}: GameResultPanelProps) {
  const headline =
    result === '1-0'
      ? `${whiteName} Wins`
      : result === '0-1'
        ? `${blackName} Wins`
        : 'Game Drawn';

  const totalMoves = Math.ceil(plyCount / 2);

  return (
    <div className="p-4 rounded-lg border border-[var(--accent-gold)] bg-[var(--bg-surface)] space-y-3 animate-academy-in">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-md bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4" />
          </div>
          <div>
            <p className="font-display text-lg font-semibold text-[var(--text-primary)] leading-tight">
              {headline}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">{reason}</p>
          </div>
        </div>
        <span className="font-mono-tabular text-sm font-semibold text-[var(--accent-gold)] shrink-0">
          {result}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)] text-xs">
        <div>
          <p className="text-[var(--text-muted)]">Moves</p>
          <p className="font-mono-tabular font-medium text-[var(--text-primary)]">
            {totalMoves} <span className="text-[var(--text-muted)]">({plyCount} ply)</span>
          </p>
        </div>
        <div>
          <p className="text-[var(--text-muted)]">Duration</p>
          <p className="font-mono-tabular font-medium text-[var(--text-primary)]">
            {formatDurationSeconds(durationSeconds)}
          </p>
        </div>
        <div>
          <p className="text-[var(--text-muted)]">Saved</p>
          <p className="font-medium text-[var(--status-success)]">IndexedDB</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onReviewGame}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-gold)] cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" /> Review Game
        </button>
        <button
          type="button"
          onClick={onNewGame}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> New Game
        </button>
      </div>
    </div>
  );
}
