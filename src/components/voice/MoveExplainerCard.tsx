import React, { useMemo } from 'react';
import { BookOpen, Compass, MoveRight, Sparkles } from 'lucide-react';
import type { MoveEntry } from '@/src/types/domain';
import { analyzeMoveAnatomy } from '@/src/engines/chess/moveAnatomy';

interface MoveExplainerCardProps {
  move: MoveEntry | null;
  narration: string;
  introLabel?: string;
  takeaway?: string;
  predictPrompt?: string | null;
  className?: string;
}

export function MoveExplainerCard({
  move,
  narration,
  introLabel = 'Position Overview',
  takeaway,
  predictPrompt = null,
  className = '',
}: MoveExplainerCardProps) {
  const anatomy = useMemo(() => (move ? analyzeMoveAnatomy(move) : null), [move]);

  return (
    <div
      className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden ${className}`}
    >
      {/* Editorial Move Header */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/55 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0" />
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
            {move
              ? `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`
              : introLabel}
          </span>
          {anatomy && (
            <span className="text-[11px] text-[var(--accent-gold)] truncate">
              · {anatomy.shortTag}
            </span>
          )}
        </div>
        {move && (
          <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0">
            {move.from} → {move.to}
          </span>
        )}
      </div>

      {/* Content */}
      <div className="p-4 space-y-3">
        {predictPrompt ? (
          <div className="space-y-1.5">
            <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-gold)]">
              Your Turn — Predict the Next Move
            </p>
            <p className="text-sm text-[var(--text-primary)] leading-relaxed">
              {predictPrompt}
            </p>
          </div>
        ) : anatomy ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-[var(--border-hairline)]">
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)] flex items-center gap-1">
                  <MoveRight className="w-3 h-3 text-[var(--accent-gold)]" />
                  What moved
                </p>
                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  {anatomy.whatMoved}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)] flex items-center gap-1">
                  <Compass className="w-3 h-3 text-[var(--accent-gold)]" />
                  How it moved
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {anatomy.howMoved}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-gold)]">
                Why it matters
              </p>
              <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                {narration}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--text-primary)] leading-relaxed">
            {narration}
          </p>
        )}

        {takeaway && (
          <p className="text-[11px] text-[var(--text-muted)] pt-2.5 border-t border-[var(--border-hairline)] leading-relaxed">
            <BookOpen className="w-3 h-3 inline mr-1.5 -mt-0.5 text-[var(--accent-gold)]" />
            <span className="text-[var(--text-secondary)] font-medium">Key takeaway:</span> {takeaway}
          </p>
        )}
      </div>
    </div>
  );
}
