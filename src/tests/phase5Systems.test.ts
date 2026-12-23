import { describe, expect, it } from 'vitest';
import { applyChessMove, INITIAL_FEN } from '@/src/engines/chess/chessRules';
import {
  analyzeMoveAnatomy,
  computeArrowGeometry,
  squareToSvgCenter,
} from '@/src/engines/chess/moveAnatomy';
import { analyzeBoardVision } from '@/src/engines/chess/boardVision';

describe('Move Anatomy & Arrow Geometry', () => {
  it('computes accurate normal and flipped SVG square centers on an 800x800 grid', () => {
    expect(squareToSvgCenter('a8', false)).toEqual({ x: 50, y: 50 });
    expect(squareToSvgCenter('h1', false)).toEqual({ x: 750, y: 750 });
    expect(squareToSvgCenter('e2', false)).toEqual({ x: 450, y: 650 });

    // Flipped orientation mirrors both axes around (400, 400)
    expect(squareToSvgCenter('a8', true)).toEqual({ x: 750, y: 750 });
    expect(squareToSvgCenter('h1', true)).toEqual({ x: 50, y: 50 });
    expect(squareToSvgCenter('e2', true)).toEqual({ x: 350, y: 150 });
  });

  it('builds straight arrow paths for sliding/pawn moves and rounded L-paths for knights', () => {
    const pawnArrow = computeArrowGeometry('e2', 'e4', false, false);
    expect(pawnArrow.isKnightJump).toBe(false);
    expect(pawnArrow.pathD.startsWith('M ')).toBe(true);
    expect(pawnArrow.pathD.includes(' Q ')).toBe(false);

    const knightArrow = computeArrowGeometry('g1', 'f3', false, true);
    expect(knightArrow.isKnightJump).toBe(true);
    expect(knightArrow.pathD.includes(' Q ')).toBe(true);
  });

  it('analyzes pawn two-square push, knight leap, and diagonal capture accurately', () => {
    const e4 = applyChessMove({ fen: INITIAL_FEN, san: 'e4', ply: 0 });
    expect(e4.moveEntry).toBeDefined();
    const e4Anatomy = analyzeMoveAnatomy(e4.moveEntry!);
    expect(e4Anatomy.pieceName).toBe('Pawn');
    expect(e4Anatomy.whatMoved).toContain('e2 to e4');
    expect(e4Anatomy.howMoved).toContain('two-square advance');
    expect(e4Anatomy.arrowTone).toBe('standard');

    const nf3 = applyChessMove({ fen: e4.nextFen, san: 'e5', ply: 1 });
    const knight = applyChessMove({ fen: nf3.nextFen, san: 'Nf3', ply: 2 });
    const knightAnatomy = analyzeMoveAnatomy(knight.moveEntry!);
    expect(knightAnatomy.isKnightJump).toBe(true);
    expect(knightAnatomy.howMoved).toContain('L-shape');

    const cap = applyChessMove({ fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', san: 'exd5', ply: 0 });
    const capAnatomy = analyzeMoveAnatomy(cap.moveEntry!);
    expect(capAnatomy.isCapture).toBe(true);
    expect(capAnatomy.arrowTone).toBe('capture');
    expect(capAnatomy.whatMoved).toContain('captures Black\'s Pawn on d5');
  });

  it('analyzes castling, promotion, check, and checkmate', () => {
    const castleK = applyChessMove({
      fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      san: 'O-O',
      ply: 6,
    });
    const castleAnatomy = analyzeMoveAnatomy(castleK.moveEntry!);
    expect(castleAnatomy.isCastle).toBe(true);
    expect(castleAnatomy.shortTag).toBe('Kingside castle');

    const promo = applyChessMove({
      fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
      from: 'a7',
      to: 'a8',
      promotion: 'q',
      ply: 0,
    });
    const promoAnatomy = analyzeMoveAnatomy(promo.moveEntry!);
    expect(promoAnatomy.whatMoved).toContain('Promotes to a Queen');
    expect(promoAnatomy.arrowTone).toBe('check');

    const mate = applyChessMove({
      fen: '5rk1/5Npp/8/8/8/1Q6/8/6K1 w - - 0 1',
      san: 'Nh6+',
      ply: 0,
    });
    const mateAnatomy = analyzeMoveAnatomy(mate.moveEntry!);
    expect(mateAnatomy.arrowTone).toBe('check');
    expect(mateAnatomy.shortTag).toBe('Check');

    const finalMate = applyChessMove({
      fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
      san: 'Qh4#',
      ply: 3,
    });
    // Position already has queen on h4; test Scholar's mate directly
    expect(finalMate.success).toBe(false);
    const foolMate = applyChessMove({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
      san: 'Qh4#',
      ply: 3,
    });
    expect(foolMate.success).toBe(true);
    const foolAnatomy = analyzeMoveAnatomy(foolMate.moveEntry!);
    expect(foolAnatomy.shortTag).toBe('Checkmate');
    expect(foolAnatomy.arrowTone).toBe('check');
  });

  it('analyzes en passant capture cleanly', () => {
    const ep = applyChessMove({
      fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
      san: 'exd6',
      ply: 0,
    });
    expect(ep.success).toBe(true);
    const epAnatomy = analyzeMoveAnatomy(ep.moveEntry!);
    expect(epAnatomy.isCapture).toBe(true);
    expect(epAnatomy.howMoved).toContain('en passant');
  });
});

describe('Board Vision Analyzer', () => {
  it('returns exact starting mobility (20 each) and real square attack counts on INITIAL_FEN', () => {
    const report = analyzeBoardVision(INITIAL_FEN);
    expect(report.whiteMobility).toBe(20);
    expect(report.blackMobility).toBe(20);
    expect(report.squares.size).toBe(64);
    expect(report.whiteControlledCount).toBeGreaterThan(0);
    expect(report.blackControlledCount).toBeGreaterThan(0);

    // f3 is attacked by White's g1 knight, e2 pawn, and g2 pawn (3 White attackers, 0 Black attackers)
    const f3 = report.squares.get('f3');
    expect(f3?.whiteAttackers).toBe(3);
    expect(f3?.blackAttackers).toBe(0);
    expect(f3?.status).toBe('white');
  });

  it('detects contested squares accurately after 1. e4 d5', () => {
    const s1 = applyChessMove({ fen: INITIAL_FEN, san: 'e4', ply: 0 });
    const s2 = applyChessMove({ fen: s1.nextFen, san: 'd5', ply: 1 });
    const report = analyzeBoardVision(s2.nextFen);
    const d5 = report.squares.get('d5');
    expect(d5?.whiteAttackers).toBeGreaterThan(0);
    expect(d5?.blackAttackers).toBeGreaterThan(0);
    expect(d5?.status).toBe('contested');
    expect(report.contestedCount).toBeGreaterThan(0);
  });

  it('handles malformed FEN gracefully without throwing', () => {
    const report = analyzeBoardVision('not-a-fen');
    expect(report.squares.size).toBe(0);
    expect(report.whiteMobility).toBe(0);
    expect(report.blackMobility).toBe(0);
  });
});
