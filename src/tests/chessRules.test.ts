import { describe, expect, it } from 'vitest';
import {
  applyChessMove,
  buildPgnFromMoves,
  createChess,
  getCapturedMaterial,
  getGameOutcome,
  getLegalTargetsFrom,
  INITIAL_FEN,
  isPromotionMove,
  isValidFen,
  parseUciMove,
} from '@/src/engines/chess/chessRules';
import { ACADEMY_LESSONS } from '@/src/data/curriculum/lessons';

describe('Chess Rules Engine (chess.js)', () => {
  it('validates legal pawn, knight, bishop, rook, queen, and king movements', () => {
    // Starting position: pawns & knights only
    expect(getLegalTargetsFrom(INITIAL_FEN, 'e2').map((t) => t.to).sort()).toEqual(['e3', 'e4']);
    expect(getLegalTargetsFrom(INITIAL_FEN, 'g1').map((t) => t.to).sort()).toEqual(['f3', 'h3']);
    // Blocked pieces have zero legal moves
    expect(getLegalTargetsFrom(INITIAL_FEN, 'c1')).toEqual([]);
    expect(getLegalTargetsFrom(INITIAL_FEN, 'd1')).toEqual([]);
    expect(getLegalTargetsFrom(INITIAL_FEN, 'a1')).toEqual([]);

    // Open board piece movement checks
    expect(getLegalTargetsFrom('7k/8/8/8/3R4/8/8/7K w - - 0 1', 'd4')).toHaveLength(14);
    expect(getLegalTargetsFrom('7k/8/8/8/3B4/8/8/7K w - - 0 1', 'd4')).toHaveLength(13);
    expect(getLegalTargetsFrom('7k/8/8/8/3Q4/8/8/7K w - - 0 1', 'd4')).toHaveLength(27);
    expect(getLegalTargetsFrom('7k/8/8/8/4K3/8/8/8 w - - 0 1', 'e4')).toHaveLength(8);
  });

  it('rejects illegal moves cleanly', () => {
    const res = applyChessMove({ fen: INITIAL_FEN, from: 'e2', to: 'e5', ply: 0 });
    expect(res.success).toBe(false);
    expect(res.nextFen).toBe(INITIAL_FEN);
  });

  it('supports kingside and queenside castling and blocks illegal castling through check', () => {
    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const kingMoves = getLegalTargetsFrom(castleFen, 'e1').map((t) => t.to);
    expect(kingMoves).toContain('g1');
    expect(kingMoves).toContain('c1');

    const kingside = applyChessMove({ fen: castleFen, from: 'e1', to: 'g1', ply: 0 });
    expect(kingside.success).toBe(true);
    expect(kingside.moveEntry?.san).toBe('O-O');

    const queenside = applyChessMove({ fen: castleFen, from: 'e1', to: 'c1', ply: 0 });
    expect(queenside.success).toBe(true);
    expect(queenside.moveEntry?.san).toBe('O-O-O');

    // Attacking f1 prevents kingside castling
    const attackedCastleFen = 'k4r2/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    const restricted = getLegalTargetsFrom(attackedCastleFen, 'e1').map((t) => t.to);
    expect(restricted).not.toContain('g1');
    expect(restricted).toContain('c1');
  });

  it('supports en passant capture', () => {
    let fen = INITIAL_FEN;
    fen = applyChessMove({ fen, from: 'e2', to: 'e4', ply: 0 }).nextFen;
    fen = applyChessMove({ fen, from: 'a7', to: 'a6', ply: 1 }).nextFen;
    fen = applyChessMove({ fen, from: 'e4', to: 'e5', ply: 2 }).nextFen;
    fen = applyChessMove({ fen, from: 'd7', to: 'd5', ply: 3 }).nextFen;

    const epTargets = getLegalTargetsFrom(fen, 'e5');
    expect(epTargets.some((t) => t.to === 'd6' && t.isEnPassant)).toBe(true);

    const epMove = applyChessMove({ fen, from: 'e5', to: 'd6', ply: 4 });
    expect(epMove.success).toBe(true);
    expect(epMove.moveEntry?.captured).toBe('p');
    expect(epMove.moveEntry?.san).toBe('exd6');
  });

  it('supports pawn promotion', () => {
    const promoFen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
    expect(isPromotionMove(promoFen, 'a7', 'a8')).toBe(true);
    const res = applyChessMove({ fen: promoFen, from: 'a7', to: 'a8', promotion: 'q', ply: 0 });
    expect(res.success).toBe(true);
    expect(res.moveEntry?.promotion).toBe('q');
    expect(res.moveEntry?.san).toContain('=Q');
  });

  it('detects check, checkmate (Fool’s Mate), stalemate, and insufficient material draws', () => {
    // Fool's Mate
    let fen = INITIAL_FEN;
    const moves = [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
      ['d8', 'h4'],
    ] as const;
    const entries = [];
    for (let i = 0; i < moves.length; i++) {
      const out = applyChessMove({ fen, from: moves[i][0], to: moves[i][1], ply: i });
      expect(out.success).toBe(true);
      fen = out.nextFen;
      entries.push(out.moveEntry!);
    }
    const mateOutcome = getGameOutcome(createChess(fen));
    expect(mateOutcome.isOver).toBe(true);
    expect(mateOutcome.status).toBe('checkmate');
    expect(mateOutcome.result).toBe('0-1');

    // PGN generation
    const pgn = buildPgnFromMoves(INITIAL_FEN, entries);
    expect(pgn).toContain('1. f3 e5 2. g4 Qh4#');

    // Stalemate
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const staleOutcome = getGameOutcome(createChess(stalemateFen));
    expect(staleOutcome.isOver).toBe(true);
    expect(staleOutcome.status).toBe('stalemate');
    expect(staleOutcome.result).toBe('1/2-1/2');

    // Insufficient material (K vs K)
    const drawOutcome = getGameOutcome(createChess('4k3/8/8/8/8/8/8/4K3 w - - 0 1'));
    expect(drawOutcome.isOver).toBe(true);
    expect(drawOutcome.status).toBe('draw');
    expect(drawOutcome.result).toBe('1/2-1/2');
  });

  it('detects threefold repetition draws', () => {
    const chess = createChess(INITIAL_FEN);
    const sequence = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];
    for (const san of sequence) {
      chess.move(san);
    }
    const outcome = getGameOutcome(chess);
    expect(outcome.isOver).toBe(true);
    expect(outcome.status).toBe('draw');
    expect(outcome.reason).toContain('repetition');
  });

  it('parses UCI moves and computes material advantage accurately', () => {
    expect(parseUciMove('e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
    expect(parseUciMove('a7a8q')).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
    expect(parseUciMove('bad')).toBeNull();

    const mat = getCapturedMaterial('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(mat.whiteCaptured).toContain('q');
    expect(mat.materialAdvantage).toBe(9);
  });

  it('supports underpromotion to rook, bishop, and knight', () => {
    const promoFen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
    for (const [piece, symbol] of [
      ['r', '=R'],
      ['b', '=B'],
      ['n', '=N'],
    ] as const) {
      const res = applyChessMove({ fen: promoFen, from: 'a7', to: 'a8', promotion: piece, ply: 0 });
      expect(res.success).toBe(true);
      expect(res.moveEntry?.promotion).toBe(piece);
      expect(res.moveEntry?.san).toContain(symbol);
    }
  });

  it('detects fifty-move rule draw and enforces turn order', () => {
    // 100 half-moves without pawn move or capture => fifty-move rule draw
    const fiftyFen = '4k3/8/8/8/8/8/8/R3K2R w - - 100 60';
    const outcome = getGameOutcome(createChess(fiftyFen));
    expect(outcome.isOver).toBe(true);
    expect(outcome.status).toBe('draw');
    expect(outcome.reason.toLowerCase()).toContain('50-move');

    // Black cannot move on White's turn
    const wrongTurn = applyChessMove({ fen: INITIAL_FEN, from: 'e7', to: 'e5', ply: 0 });
    expect(wrongTurn.success).toBe(false);
    expect(wrongTurn.nextFen).toBe(INITIAL_FEN);
  });

  it('ensures every curriculum lesson demo and exercise FEN is valid in chess.js', () => {
    for (const lesson of ACADEMY_LESSONS) {
      for (const demo of lesson.demos) {
        expect(isValidFen(demo.fen), `Invalid demo FEN in ${lesson.id}: ${demo.label}`).toBe(true);
      }
      if (lesson.exercise) {
        expect(isValidFen(lesson.exercise.fen), `Invalid exercise FEN in ${lesson.id}`).toBe(true);
      }
    }
  });
});
