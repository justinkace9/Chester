import { Chess, type Square } from 'chess.js';
import { FILES, PIECE_NAMES, PIECE_VALUES, RANKS } from './chessRules';
import type { PieceColor, PieceSymbol } from '@/src/types/domain';

export interface OpponentInsights {
  sideLabel: 'White' | 'Black';
  checksAvailable: string[];
  capturesAvailable: string[];
  hangingTargets: string[];
  topPossibilities: string[];
  summary: string;
}

/**
 * Computes real, legal opponent possibilities and immediate threats from a FEN
 * using chess.js so both Tactical Training cards and Chester stay strictly factual.
 */
export function analyzeOpponentThreats(fen: string, targetOpponentColor?: PieceColor): OpponentInsights {
  const parts = fen.split(' ');
  const activeColor: PieceColor = parts[1] === 'b' ? 'b' : 'w';
  const oppColor: PieceColor = targetOpponentColor ?? (activeColor === 'w' ? 'b' : 'w');
  const sideLabel: 'White' | 'Black' = oppColor === 'w' ? 'White' : 'Black';

  let chess: Chess;
  try {
    const oppFenParts = [...parts];
    oppFenParts[1] = oppColor;
    oppFenParts[3] = '-';
    chess = new Chess(oppFenParts.join(' '));
  } catch {
    return {
      sideLabel,
      checksAvailable: [],
      capturesAvailable: [],
      hangingTargets: [],
      topPossibilities: [],
      summary: `${sideLabel}'s threats cannot be enumerated in this exact check state.`,
    };
  }

  const legalMoves = chess.moves({ verbose: true });
  const checksAvailable: string[] = [];
  const captureCandidates: Array<{ san: string; valueGain: number; targetSq: string; targetName: string }> = [];

  for (const m of legalMoves) {
    if (m.san.includes('+') || m.san.includes('#')) {
      checksAvailable.push(m.san);
    }
    if (m.captured) {
      const capVal = PIECE_VALUES[m.captured as PieceSymbol] ?? 1;
      const attackerVal = PIECE_VALUES[m.piece as PieceSymbol] ?? 1;
      captureCandidates.push({
        san: m.san,
        valueGain: capVal - attackerVal * 0.1,
        targetSq: m.to,
        targetName: PIECE_NAMES[m.captured as PieceSymbol] ?? 'piece',
      });
    }
  }

  captureCandidates.sort((a, b) => b.valueGain - a.valueGain);
  const capturesAvailable = captureCandidates.slice(0, 4).map((c) => c.san);

  // Identify undefended or attacked enemy pieces belonging to the player
  const playerColor: PieceColor = oppColor === 'w' ? 'b' : 'w';
  const hangingTargets: string[] = [];
  for (const r of RANKS) {
    for (const f of FILES) {
      const sq = `${f}${r}` as Square;
      const piece = chess.get(sq);
      if (!piece || piece.color !== playerColor || piece.type === 'k') continue;
      const oppAttackers = chess.attackers(sq, oppColor).length;
      if (oppAttackers === 0) continue;
      const defenders = chess.attackers(sq, playerColor).length;
      if (defenders === 0) {
        hangingTargets.push(`${PIECE_NAMES[piece.type]} on ${sq} (undefended)`);
      } else if (oppAttackers > defenders) {
        hangingTargets.push(`${PIECE_NAMES[piece.type]} on ${sq} (attacked ${oppAttackers} vs ${defenders})`);
      }
    }
  }

  const topPossibilities = [
    ...checksAvailable.slice(0, 2),
    ...capturesAvailable.slice(0, 2),
  ].slice(0, 4);

  const summaryParts: string[] = [];
  if (hangingTargets.length > 0) {
    summaryParts.push(`${sideLabel} is eyeing your ${hangingTargets.slice(0, 2).join(' and ')}.`);
  }
  if (checksAvailable.length > 0) {
    summaryParts.push(`Checks to watch: ${checksAvailable.slice(0, 3).join(', ')}.`);
  } else if (capturesAvailable.length > 0) {
    summaryParts.push(`Captures available: ${capturesAvailable.slice(0, 3).join(', ')}.`);
  }

  if (summaryParts.length === 0) {
    summaryParts.push(`No immediate forcing checks or hanging-piece captures for ${sideLabel} right now.`);
  }

  return {
    sideLabel,
    checksAvailable: checksAvailable.slice(0, 5),
    capturesAvailable,
    hangingTargets: hangingTargets.slice(0, 4),
    topPossibilities,
    summary: summaryParts.join(' '),
  };
}
