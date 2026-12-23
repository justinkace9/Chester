import { describe, expect, it } from 'vitest';
import {
  buildClockConfig,
  createClockState,
  formatClockMs,
  formatDurationSeconds,
  isLowTime,
  stopClock,
  switchClockAfterMove,
  tickClock,
} from '@/src/engines/chess/chessClock';
import { exportPgn, importPgn } from '@/src/engines/chess/pgnService';
import { resolveViewPosition } from '@/src/engines/chess/historyView';
import { applyChessMove, INITIAL_FEN } from '@/src/engines/chess/chessRules';
import { AcademyRepository, createId, normalizeGameMode } from '@/src/repositories/AcademyRepository';
import { IndexedDBProvider } from '@/src/services/storage/IndexedDBProvider';
import { LocalStorageProvider } from '@/src/services/storage/LocalStorageProvider';
import { BOARD_THEMES, getBoardTheme } from '@/src/data/boardThemes';
import type { GameRecord, MoveEntry } from '@/src/types/domain';

function playMoves(pairs: Array<[string, string]>): MoveEntry[] {
  let fen = INITIAL_FEN;
  const moves: MoveEntry[] = [];
  pairs.forEach(([from, to], idx) => {
    const res = applyChessMove({ fen, from, to, ply: idx });
    if (!res.success || !res.moveEntry) throw new Error(`Failed move ${from}-${to}`);
    fen = res.nextFen;
    moves.push(res.moveEntry);
  });
  return moves;
}

describe('Chess Clock Engine', () => {
  it('supports untimed default and timed presets with increments', () => {
    expect(buildClockConfig('none', 5)).toBeNull();
    expect(createClockState(null)).toBeNull();

    const cfg = buildClockConfig('5m', 3);
    expect(cfg).toEqual({
      presetId: '5m',
      label: '5+3',
      initialMs: 300_000,
      incrementMs: 3_000,
    });

    const initial = createClockState(cfg)!;
    expect(initial.whiteRemainingMs).toBe(300_000);
    expect(initial.activeColor).toBeNull();
  });

  it('switches clocks after moves, applies increment, and handles tab-throttle jumps', () => {
    const cfg = buildClockConfig('1m', 2)!;
    let state = createClockState(cfg)!;

    // White plays move 1: starts Black's clock without incrementing White on idle clock
    state = switchClockAfterMove(state, cfg, 'w', 1000, false)!;
    expect(state.activeColor).toBe('b');
    expect(state.whiteRemainingMs).toBe(60_000);

    // 5 seconds pass for Black, Black moves => Black gets +2s increment
    state = switchClockAfterMove(state, cfg, 'b', 6000, false)!;
    expect(state.activeColor).toBe('w');
    expect(state.blackRemainingMs).toBe(57_000);

    // Simulate background tab throttle jumping 90s forward
    const timedOut = tickClock(state, 96_000)!;
    expect(timedOut.whiteRemainingMs).toBe(0);
    expect(timedOut.timedOutColor).toBe('w');
    expect(timedOut.activeColor).toBeNull();

    // Stopping an already stopped or active clock freezes remaining time cleanly
    const active = { ...state, lastTickAt: 6000 };
    const stopped = stopClock(active, 9000)!;
    expect(stopped.activeColor).toBeNull();
    expect(stopped.lastTickAt).toBeNull();
    expect(stopped.whiteRemainingMs).toBe(57_000);
  });

  it('formats clock displays and duration labels accurately', () => {
    expect(formatClockMs(125_000)).toBe('2:05');
    expect(formatClockMs(9_400)).toBe('0:09.4');
    expect(formatClockMs(-500)).toBe('0:00.0');
    expect(isLowTime(15_000)).toBe(true);
    expect(isLowTime(25_000)).toBe(false);
    expect(formatDurationSeconds(42)).toBe('42s');
    expect(formatDurationSeconds(125)).toBe('2m 05s');
  });
});

describe('PGN Export & Import Service', () => {
  it('exports standard headers and round-trips moves via importPgn', () => {
    const moves = playMoves([
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
      ['b8', 'c6'],
    ]);

    const pgn = exportPgn(moves, {
      event: 'Academy Test Match',
      white: 'Alice',
      black: 'Bob',
      date: '2026-12-22T00:00:00Z',
      result: '*',
    });

    expect(pgn).toContain('[Event "Academy Test Match"]');
    expect(pgn).toContain('[White "Alice"]');
    expect(pgn).toContain('[Black "Bob"]');
    expect(pgn).toContain('1. e4 e5 2. Nf3 Nc6');

    const imported = importPgn(pgn);
    expect(imported.success).toBe(true);
    expect(imported.moves).toHaveLength(4);
    expect(imported.moves[0].san).toBe('e4');
    expect(imported.moves[3].san).toBe('Nc6');
    expect(imported.headers.White).toBe('Alice');
    expect(imported.moves[2].beforeFen).toBe(imported.moves[1].afterFen);
  });

  it('imports PGN with custom starting FEN and rejects invalid or illegal PGNs', () => {
    const customPgn = `[Event "Endgame Drill"]\n[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"]\n[Result "1-0"]\n\n1. a8=Q+ Kh7 1-0`;
    const ok = importPgn(customPgn);
    expect(ok.success).toBe(true);
    expect(ok.initialFen).toBe('7k/P7/8/8/8/8/8/7K w - - 0 1');
    expect(ok.moves[0].promotion).toBe('q');

    expect(importPgn('   ').success).toBe(false);
    expect(importPgn('1. e4 e5 2. Ke9').success).toBe(false);
    expect(importPgn('totally invalid pgn text !!!').error).toMatch(/Invalid PGN/i);
  });
});

describe('Non-Destructive Move History Navigation', () => {
  it('resolves live, start, and historical positions without mutating live moves', () => {
    const moves = playMoves([
      ['e2', 'e4'],
      ['c7', 'c5'],
      ['g1', 'f3'],
    ]);
    const snapshot = moves.map((m) => m.san);

    const live = resolveViewPosition(INITIAL_FEN, moves, null);
    expect(live.isViewingHistory).toBe(false);
    expect(live.displayedFen).toBe(moves[2].afterFen);

    const start = resolveViewPosition(INITIAL_FEN, moves, 0);
    expect(start.isViewingHistory).toBe(true);
    expect(start.displayedFen).toBe(INITIAL_FEN);
    expect(start.displayedMove).toBeNull();

    const mid = resolveViewPosition(INITIAL_FEN, moves, 2);
    expect(mid.isViewingHistory).toBe(true);
    expect(mid.displayedMoveIndex).toBe(1);
    expect(mid.displayedFen).toBe(moves[1].afterFen);
    expect(mid.lastMoveHighlight).toEqual({ from: 'c7', to: 'c5' });

    const over = resolveViewPosition(INITIAL_FEN, moves, 99);
    expect(over.isViewingHistory).toBe(false);
    expect(over.displayedFen).toBe(moves[2].afterFen);

    // Live moves untouched
    expect(moves.map((m) => m.san)).toEqual(snapshot);
  });
});

describe('Phase 2 Persistence, Recovery & Board Themes', () => {
  it('persists clock state, duration, endReason, and preserves legacy local_free compatibility', async () => {
    const repo = new AcademyRepository(
      new IndexedDBProvider({ forceMemory: true }),
      new LocalStorageProvider('test_p2_')
    );
    await repo.init();

    // Defaults include Phase 2 preferences
    const prefs = repo.getPreferences();
    expect(prefs.boardTheme).toBe('slate_walnut');
    expect(prefs.defaultClockPresetId).toBe('none');
    expect(prefs.defaultIncrementSeconds).toBe(0);
    expect(prefs.autoFlipLocal).toBe(false);

    // Save a timed resigned game
    const cfg = buildClockConfig('10m', 5)!;
    const clock = createClockState(cfg)!;
    const timedGame: GameRecord = {
      id: createId('game'),
      schemaVersion: 1,
      title: 'Player 1 vs Player 2',
      mode: 'local_two_player',
      playerColor: 'w',
      whitePlayerName: 'Player 1',
      blackPlayerName: 'Player 2',
      engineDepth: 4,
      clockConfig: cfg,
      clockState: { ...clock, whiteRemainingMs: 540_000 },
      durationSeconds: 78,
      status: 'completed',
      result: '0-1',
      resultReason: 'Player 1 resigned',
      endReason: 'resignation',
      initialFen: INITIAL_FEN,
      currentFen: INITIAL_FEN,
      pgn: '',
      moves: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repo.saveGame(timedGame);

    const loaded = await repo.getGame(timedGame.id);
    expect(loaded?.clockConfig?.label).toBe('10+5');
    expect(loaded?.clockState?.whiteRemainingMs).toBe(540_000);
    expect(loaded?.durationSeconds).toBe(78);
    expect(loaded?.endReason).toBe('resignation');

    // Backward compatibility: legacy Phase 1 record with mode='local_free' and no clock fields
    const legacyGame: GameRecord = {
      id: 'legacy_game_1',
      schemaVersion: 1,
      title: 'Legacy Local Board',
      mode: 'local_free',
      playerColor: 'w',
      engineDepth: 4,
      status: 'active',
      result: '*',
      initialFen: INITIAL_FEN,
      currentFen: INITIAL_FEN,
      pgn: '',
      moves: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repo.saveGame(legacyGame);

    const loadedLegacy = await repo.getGame('legacy_game_1');
    expect(loadedLegacy?.mode).toBe('local_free');
    expect(normalizeGameMode(loadedLegacy!.mode)).toBe('practice');
    expect(loadedLegacy?.clockConfig).toBeUndefined();

    // Board theme lookup fallback
    expect(BOARD_THEMES).toHaveLength(3);
    expect(getBoardTheme('club_forest').id).toBe('club_forest');
    expect(getBoardTheme(undefined).id).toBe('slate_walnut');
  });
});
