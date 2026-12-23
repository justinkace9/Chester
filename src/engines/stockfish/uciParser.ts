import type { PieceColor } from '@/src/types/domain';

export interface UciInfo {
  depth: number;
  seldepth?: number;
  scoreCp: number | null; // Normalized to White perspective
  scoreMate: number | null; // Positive = White mates, Negative = Black mates
  nodes?: number;
  nps?: number;
  timeMs?: number;
  pv: string[];
  raw: string;
}

export interface ParsedBestMove {
  bestMove: string | null;
  ponder?: string;
}

/**
 * Parses a single UCI `info` line emitted by Stockfish.
 * Side-to-move scores are converted to White's perspective so evaluation bars
 * never flip erratically between White and Black turns.
 */
export function parseUciInfoLine(line: string, sideToMove: PieceColor): UciInfo | null {
  if (!line.startsWith('info ')) return null;
  const tokens = line.trim().split(/\s+/);

  let depth = 0;
  let seldepth: number | undefined;
  let scoreCp: number | null = null;
  let scoreMate: number | null = null;
  let nodes: number | undefined;
  let nps: number | undefined;
  let timeMs: number | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === 'depth' && tokens[i + 1]) {
      depth = Number.parseInt(tokens[++i], 10) || 0;
    } else if (token === 'seldepth' && tokens[i + 1]) {
      seldepth = Number.parseInt(tokens[++i], 10) || undefined;
    } else if (token === 'score' && tokens[i + 1] && tokens[i + 2]) {
      const kind = tokens[++i];
      const rawValue = Number.parseInt(tokens[++i], 10);
      if (Number.isFinite(rawValue)) {
        const multiplier = sideToMove === 'w' ? 1 : -1;
        if (kind === 'cp') {
          scoreCp = rawValue * multiplier;
        } else if (kind === 'mate') {
          scoreMate = rawValue * multiplier;
        }
      }
    } else if (token === 'nodes' && tokens[i + 1]) {
      nodes = Number.parseInt(tokens[++i], 10) || undefined;
    } else if (token === 'nps' && tokens[i + 1]) {
      nps = Number.parseInt(tokens[++i], 10) || undefined;
    } else if (token === 'time' && tokens[i + 1]) {
      timeMs = Number.parseInt(tokens[++i], 10) || undefined;
    } else if (token === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (depth === 0 && scoreCp === null && scoreMate === null && pv.length === 0) {
    return null;
  }

  return {
    depth,
    seldepth,
    scoreCp,
    scoreMate,
    nodes,
    nps,
    timeMs,
    pv,
    raw: line,
  };
}

export function parseBestMoveLine(line: string): ParsedBestMove | null {
  if (!line.startsWith('bestmove ')) return null;
  const parts = line.trim().split(/\s+/);
  const move = parts[1];
  if (!move || move === '(none)') {
    return { bestMove: null };
  }
  const ponderIdx = parts.indexOf('ponder');
  return {
    bestMove: move,
    ponder: ponderIdx !== -1 ? parts[ponderIdx + 1] : undefined,
  };
}

export function formatScore(info: Pick<UciInfo, 'scoreCp' | 'scoreMate'> | null): string {
  if (!info) return '—';
  if (info.scoreMate !== null) {
    if (info.scoreMate === 0) return 'Mate';
    return info.scoreMate > 0 ? `+M${info.scoreMate}` : `-M${Math.abs(info.scoreMate)}`;
  }
  if (info.scoreCp !== null) {
    const pawns = info.scoreCp / 100;
    const sign = pawns > 0 ? '+' : '';
    return `${sign}${pawns.toFixed(2)}`;
  }
  return '—';
}

/**
 * Converts centipawn or mate evaluation into a 0..100 percentage for the vertical eval bar
 * (50 = equal, 100 = White winning decisively, 0 = Black winning decisively).
 */
export function evalToBarPercent(info: Pick<UciInfo, 'scoreCp' | 'scoreMate'> | null): number {
  if (!info) return 50;
  if (info.scoreMate !== null) {
    return info.scoreMate > 0 ? 98 : 2;
  }
  if (info.scoreCp === null) return 50;
  const clamped = Math.max(-1000, Math.min(1000, info.scoreCp));
  // Smooth logistic mapping so small advantages remain readable
  const percent = 50 + 50 * Math.tanh(clamped / 400);
  return Math.max(4, Math.min(96, Math.round(percent)));
}
