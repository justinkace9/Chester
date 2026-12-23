import { Chess } from 'chess.js';
import type { GameResult, MoveEntry } from '@/src/types/domain';
import { createChess, getGameOutcome, INITIAL_FEN, type GameOutcome } from './chessRules';
import { createId } from '@/src/repositories/AcademyRepository';

export interface PgnExportMeta {
  event?: string;
  white?: string;
  black?: string;
  date?: string;
  result?: GameResult;
  initialFen?: string;
}

export function exportPgn(moves: MoveEntry[], meta: PgnExportMeta = {}): string {
  const initialFen = meta.initialFen || INITIAL_FEN;
  const chess = createChess(initialFen);

  const dateIso = meta.date ? new Date(meta.date) : new Date();
  const y = dateIso.getUTCFullYear();
  const m = String(dateIso.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateIso.getUTCDate()).padStart(2, '0');

  chess.header(
    'Event', meta.event || 'Chess Academy Game',
    'Site', 'Chess Academy (Local)',
    'Date', `${y}.${m}.${d}`,
    'White', meta.white || 'White',
    'Black', meta.black || 'Black',
    'Result', meta.result || '*'
  );

  if (initialFen !== INITIAL_FEN) {
    chess.header('SetUp', '1', 'FEN', initialFen);
  }

  for (const move of moves) {
    try {
      chess.move(move.san);
    } catch {
      break;
    }
  }

  return chess.pgn();
}

export interface PgnImportResult {
  success: boolean;
  error?: string;
  initialFen: string;
  currentFen: string;
  moves: MoveEntry[];
  headers: Record<string, string>;
  outcome: GameOutcome;
  pgn: string;
}

/**
 * Validates and imports a PGN string using chess.js as the authoritative parser,
 * reconstructing full beforeFen/afterFen/SAN/UCI records for move navigation and analysis.
 */
export function importPgn(rawPgn: string): PgnImportResult {
  const trimmed = rawPgn.trim();
  const emptyOutcome: GameOutcome = { isOver: false, status: 'active', result: '*', reason: '' };

  if (!trimmed) {
    return {
      success: false,
      error: 'Please paste PGN text or upload a .pgn file before importing.',
      initialFen: INITIAL_FEN,
      currentFen: INITIAL_FEN,
      moves: [],
      headers: {},
      outcome: emptyOutcome,
      pgn: '',
    };
  }

  const parsed = new Chess();
  try {
    parsed.loadPgn(trimmed, { strict: false });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Syntax error in PGN.';
    return {
      success: false,
      error: `Invalid PGN: ${detail}`,
      initialFen: INITIAL_FEN,
      currentFen: INITIAL_FEN,
      moves: [],
      headers: {},
      outcome: emptyOutcome,
      pgn: '',
    };
  }

  const rawHeaders = parsed.header();
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (typeof value === 'string') headers[key] = value;
  }

  const initialFen = headers.SetUp === '1' && headers.FEN ? headers.FEN : INITIAL_FEN;
  const verboseHistory = parsed.history({ verbose: true });

  const replay = createChess(initialFen);
  const moves: MoveEntry[] = [];
  const baseTime = new Date().toISOString();

  for (let i = 0; i < verboseHistory.length; i++) {
    const h = verboseHistory[i];
    const beforeFen = replay.fen();
    const applied = replay.move(h.san);
    if (!applied) {
      return {
        success: false,
        error: `Illegal move encountered during PGN replay at move ${Math.floor(i / 2) + 1}: "${h.san}".`,
        initialFen,
        currentFen: beforeFen,
        moves: [],
        headers,
        outcome: getGameOutcome(replay),
        pgn: '',
      };
    }

    moves.push({
      id: createId('mv'),
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: applied.color,
      piece: applied.piece,
      from: applied.from,
      to: applied.to,
      san: applied.san,
      lan: applied.lan,
      beforeFen,
      afterFen: replay.fen(),
      captured: applied.captured,
      promotion: applied.promotion,
      flags: applied.flags,
      isCheck: replay.inCheck(),
      isCheckmate: replay.isCheckmate(),
      timestamp: baseTime,
    });
  }

  const outcome = getGameOutcome(replay);
  return {
    success: true,
    initialFen,
    currentFen: replay.fen(),
    moves,
    headers,
    outcome,
    pgn: exportPgn(moves, {
      event: headers.Event,
      white: headers.White,
      black: headers.Black,
      result: outcome.isOver ? outcome.result : ((headers.Result as GameResult) || '*'),
      initialFen,
    }),
  };
}
