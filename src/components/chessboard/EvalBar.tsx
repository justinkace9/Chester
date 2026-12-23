import React from 'react';
import type { UciInfo } from '@/src/engines/stockfish/uciParser';
import { evalToBarPercent, formatScore } from '@/src/engines/stockfish/uciParser';

interface EvalBarProps {
  info: UciInfo | null;
  flipped?: boolean;
  className?: string;
}

export function EvalBar({ info, flipped = false, className = '' }: EvalBarProps) {
  const whitePct = evalToBarPercent(info);
  const label = formatScore(info);
  const whiteAdvantage = info ? (info.scoreMate !== null ? info.scoreMate >= 0 : (info.scoreCp ?? 0) >= 0) : true;

  return (
    <div
      className={`flex flex-col items-center gap-2 shrink-0 ${className}`}
      aria-label={`Stockfish evaluation ${label}`}
    >
      <div className="relative w-5 sm:w-6 flex-1 min-h-[220px] rounded-[4px] overflow-hidden border border-[var(--border-strong)] bg-[#1A1C22]">
        <div
          className="absolute inset-x-0 bg-[#ECE6DA] transition-all duration-300 ease-out"
          style={{
            height: `${flipped ? 100 - whitePct : whitePct}%`,
            ...(flipped ? { top: 0 } : { bottom: 0 }),
          }}
        />
        <span
          className="sr-only"
        >
          {whiteAdvantage ? `White favored ${label}` : `Black favored ${label}`}
        </span>
      </div>
      <span className="font-mono-tabular text-[11px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
        {label}
      </span>
    </div>
  );
}
