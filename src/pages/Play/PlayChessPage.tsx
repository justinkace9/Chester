import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Copy,
  Download,
  Flag,
  FlaskConical,
  FlipVertical2,
  Handshake,
  Loader2,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Square,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  BoardThemeId,
  ClockConfig,
  ClockState,
  GameEndReason,
  GameMode,
  GameRecord,
  GameResult,
  MoveCommentary,
  MoveEntry,
  PieceColor,
} from '@/src/types/domain';
import {
  applyChessMove,
  createChess,
  getCapturedMaterial,
  getGameOutcome,
  INITIAL_FEN,
  parseUciMove,
} from '@/src/engines/chess/chessRules';
import {
  buildClockConfig,
  CLOCK_PRESETS,
  createClockState,
  formatClockMs,
  INCREMENT_OPTIONS,
  isLowTime,
  resumeClockTimestamp,
  stopClock,
  switchClockAfterMove,
  tickClock,
} from '@/src/engines/chess/chessClock';
import { exportPgn, type PgnImportResult } from '@/src/engines/chess/pgnService';
import { resolveViewPosition } from '@/src/engines/chess/historyView';
import { analyzeMoveAnatomy } from '@/src/engines/chess/moveAnatomy';
import { analyzeBoardVision } from '@/src/engines/chess/boardVision';
import { analyzeOpponentThreats } from '@/src/engines/chess/opponentInsights';
import { stockfishService, type EngineStatus } from '@/src/engines/stockfish/stockfishService';
import { formatScore, type UciInfo } from '@/src/engines/stockfish/uciParser';
import { explainMoveWithGemini } from '@/src/services/ai/coachService';
import { academyRepository, createId, normalizeGameMode } from '@/src/repositories/AcademyRepository';
import { BOARD_THEMES } from '@/src/data/boardThemes';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { ChessBoard, type BoardMoveArrow } from '@/src/components/chessboard/ChessBoard';
import { ChessPieceSvg } from '@/src/components/chessboard/ChessPieces';
import { EvalBar } from '@/src/components/chessboard/EvalBar';
import { CoachDrawer } from '@/src/components/analysis/CoachDrawer';
import { PgnImportModal } from '@/src/components/gameplay/PgnImportModal';
import { GameResultPanel } from '@/src/components/gameplay/GameResultPanel';
import { playChessSound } from '@/src/utils/sound';
import { formatMoveForSpeech, speakText, stopSpeech } from '@/src/services/voice/speechService';
import { useNarratedWalkthrough } from '@/src/hooks/useNarratedWalkthrough';

interface ManualEndState {
  result: GameResult;
  reason: string;
  endReason: GameEndReason;
}

function mapRuleReasonToEndReason(reason: string): GameEndReason | undefined {
  const lower = reason.toLowerCase();
  if (lower.includes('checkmate')) return 'checkmate';
  if (lower.includes('stalemate')) return 'stalemate';
  if (lower.includes('threefold')) return 'threefold_repetition';
  if (lower.includes('fifty') || lower.includes('50-move')) return 'fifty_move_rule';
  if (lower.includes('insufficient')) return 'insufficient_material';
  return undefined;
}

function getModeLabel(mode: GameMode, depth: number): string {
  const normalized = normalizeGameMode(mode);
  if (normalized === 'vs_stockfish') return `Play vs AI (Depth ${depth})`;
  if (normalized === 'local_two_player') return 'Local Two-Player';
  return 'Practice Board';
}

export function PlayChessPage() {
  const {
    profile,
    games,
    preferences,
    updatePreferences,
    saveGame,
    resumeGameId,
    clearResumeGameId,
    pendingOpeningLaunch,
    clearPendingOpeningLaunch,
    setRoute,
    notify,
    unlockAchievement,
  } = useAcademy();

  const defaultWhiteName = profile?.displayName || 'White';

  const [gameId, setGameId] = useState<string>(() => createId('game'));
  const [gameTitle, setGameTitle] = useState<string | null>(null);
  const [mode, setMode] = useState<Exclude<GameMode, 'local_free' | 'ai_vs_ai'>>('vs_stockfish');
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [whitePlayerName, setWhitePlayerName] = useState<string>(defaultWhiteName);
  const [blackPlayerName, setBlackPlayerName] = useState<string>(`Stockfish (d${preferences.defaultEngineDepth})`);
  const [engineDepth, setEngineDepth] = useState<number>(preferences.defaultEngineDepth);

  const [initialFen, setInitialFen] = useState<string>(INITIAL_FEN);
  const [fen, setFen] = useState<string>(INITIAL_FEN);
  const [moves, setMoves] = useState<MoveEntry[]>([]);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);

  const [clockPresetId, setClockPresetId] = useState<string>(preferences.defaultClockPresetId || 'none');
  const [incrementSeconds, setIncrementSeconds] = useState<number>(preferences.defaultIncrementSeconds || 0);
  const [clockConfig, setClockConfig] = useState<ClockConfig | null>(() =>
    buildClockConfig(preferences.defaultClockPresetId || 'none', preferences.defaultIncrementSeconds || 0)
  );
  const [clockState, setClockState] = useState<ClockState | null>(() =>
    createClockState(buildClockConfig(preferences.defaultClockPresetId || 'none', preferences.defaultIncrementSeconds || 0))
  );

  const [durationSeconds, setDurationSeconds] = useState<number>(0);
  const [manualEnd, setManualEnd] = useState<ManualEndState | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [drawOfferedBy, setDrawOfferedBy] = useState<PieceColor | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [resumeBannerGame, setResumeBannerGame] = useState<GameRecord | null>(null);
  const checkedResumeBannerRef = useRef(false);

  const [engineInfo, setEngineInfo] = useState<UciInfo | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(stockfishService.getStatus());
  const [engineError, setEngineError] = useState<string | null>(null);

  const [commentaryLoading, setCommentaryLoading] = useState(false);
  const [commentaryError, setCommentaryError] = useState<string | null>(null);

  const explainAbortRef = useRef<AbortController | null>(null);
  const thinkingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveListScrollRef = useRef<HTMLDivElement | null>(null);

  // Refs for async safety inside engine/timer callbacks
  const fenRef = useRef(fen);
  const initialFenRef = useRef(initialFen);
  const movesRef = useRef(moves);
  const gameIdRef = useRef(gameId);
  const gameTitleRef = useRef(gameTitle);
  const modeRef = useRef(mode);
  const playerColorRef = useRef(playerColor);
  const whiteNameRef = useRef(whitePlayerName);
  const blackNameRef = useRef(blackPlayerName);
  const engineDepthRef = useRef(engineDepth);
  const clockConfigRef = useRef(clockConfig);
  const clockStateRef = useRef(clockState);
  const durationRef = useRef(durationSeconds);
  const manualEndRef = useRef(manualEnd);
  const createdAtRef = useRef<string>(new Date().toISOString());

  fenRef.current = fen;
  initialFenRef.current = initialFen;
  movesRef.current = moves;
  gameIdRef.current = gameId;
  gameTitleRef.current = gameTitle;
  modeRef.current = mode;
  playerColorRef.current = playerColor;
  whiteNameRef.current = whitePlayerName;
  blackNameRef.current = blackPlayerName;
  engineDepthRef.current = engineDepth;
  clockConfigRef.current = clockConfig;
  clockStateRef.current = clockState;
  durationRef.current = durationSeconds;
  manualEndRef.current = manualEnd;

  // Keep player name aligned with profile when untouched at game start
  useEffect(() => {
    if (moves.length === 0 && mode === 'vs_stockfish') {
      if (playerColor === 'w') {
        setWhitePlayerName(profile?.displayName || 'White');
        setBlackPlayerName(`Stockfish (d${engineDepth})`);
      } else {
        setWhitePlayerName(`Stockfish (d${engineDepth})`);
        setBlackPlayerName(profile?.displayName || 'Black');
      }
    }
  }, [engineDepth, mode, moves.length, playerColor, profile?.displayName]);

  // Publish live play session context to global Chester assistant
  const chesterLastMove = moves.length > 0 ? moves[moves.length - 1] : null;
  const chesterOpponentSummary = useMemo(
    () => analyzeOpponentThreats(fen, mode === 'vs_stockfish' ? (playerColor === 'w' ? 'b' : 'w') : undefined).summary,
    [fen, mode, playerColor]
  );
  const chesterContext = useMemo(
    () => ({
      route: 'play' as const,
      title: gameTitle || getModeLabel(mode, engineDepth),
      subtitle: `${whitePlayerName} vs ${blackPlayerName}`,
      entityId: gameId,
      fen,
      pgnSnippet: moves
        .slice(-12)
        .map((m) => `${m.color === 'w' ? `${m.moveNumber}. ` : ''}${m.san}`)
        .join(' '),
      lastMove: chesterLastMove
        ? {
            from: chesterLastMove.from,
            to: chesterLastMove.to,
            san: chesterLastMove.san,
            by: chesterLastMove.color === playerColor ? ('player' as const) : ('opponent' as const),
          }
        : null,
      opponentThreats: chesterOpponentSummary,
      quickPrompts: [
        'What is my opponent threatening right now?',
        'What strategic plan fits this position?',
        'Are any of my pieces undefended?',
      ],
    }),
    [blackPlayerName, chesterLastMove, chesterOpponentSummary, engineDepth, fen, gameId, gameTitle, mode, moves, playerColor, whitePlayerName]
  );
  usePublishChesterContext(chesterContext);

  const speakLiveMove = useCallback(
    (entry: MoveEntry) => {
      if (!preferences.voiceEnabled || !preferences.autoSpeakMoves) return;
      speakText(formatMoveForSpeech(entry), {
        provider: preferences.voiceProvider,
        geminiVoice: preferences.geminiVoiceName,
        geminiStyle: preferences.geminiVoiceStyle,
        rate: preferences.speechRate,
        volume: preferences.speechVolume,
        voiceName: preferences.preferredVoiceName,
      }).catch(() => undefined);
    },
    [
      preferences.autoSpeakMoves,
      preferences.geminiVoiceName,
      preferences.geminiVoiceStyle,
      preferences.preferredVoiceName,
      preferences.speechRate,
      preferences.speechVolume,
      preferences.voiceEnabled,
      preferences.voiceProvider,
    ]
  );

  const replaySteps = useMemo(
    () =>
      moves.map((m) => {
        const moveText = formatMoveForSpeech(m);
        const note = m.commentary?.beginnerTakeaway?.trim();
        return {
          id: m.id,
          narration: note ? `${moveText} ${note}` : moveText,
        };
      }),
    [moves]
  );

  const replayIndex = useMemo(() => {
    if (moves.length === 0) return 0;
    if (viewPly === null) return moves.length - 1;
    return Math.max(0, Math.min(moves.length - 1, viewPly - 1));
  }, [moves.length, viewPly]);

  const replayWalkthrough = useNarratedWalkthrough({
    steps: replaySteps,
    currentIndex: replayIndex,
    onIndexChange: (idx) => {
      const targetPly = idx + 1;
      setViewPly(targetPly >= movesRef.current.length ? null : targetPly);
    },
    voiceEnabled: preferences.voiceEnabled,
    voiceProvider: preferences.voiceProvider,
    geminiVoiceName: preferences.geminiVoiceName,
    geminiVoiceStyle: preferences.geminiVoiceStyle,
    prefetchEnabled: preferences.prefetchEnabled,
    rate: preferences.speechRate,
    volume: preferences.speechVolume,
    voiceName: preferences.preferredVoiceName,
    onStepEnter: (idx) => {
      const m = movesRef.current[idx];
      if (!m) return;
      if (m.isCheckmate) playChessSound('win', preferences.soundEnabled);
      else if (m.isCheck) playChessSound('check', preferences.soundEnabled);
      else if (m.captured) playChessSound('capture', preferences.soundEnabled);
      else playChessSound('move', preferences.soundEnabled);
    },
  });

  useEffect(() => {
    const unsub = stockfishService.subscribe((status, err) => {
      setEngineStatus(status);
      if (status === 'error' && err) setEngineError(err);
      if (status === 'ready' || status === 'searching') setEngineError(null);
    });
    return () => {
      unsub();
      if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
      explainAbortRef.current?.abort();
      stockfishService.stop();
      stopSpeech();
    };
  }, []);

  const loadSavedGameRecord = useCallback((saved: GameRecord, announce = true) => {
    stockfishService.stop();
    explainAbortRef.current?.abort();
    replayWalkthrough.stop();
    stopSpeech();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

    const normalizedMode = normalizeGameMode(saved.mode);
    const playMode = normalizedMode === 'ai_vs_ai' ? 'practice' : normalizedMode;
    const restoredConfig = saved.clockConfig ?? null;
    const restoredClock =
      restoredConfig && saved.clockState
        ? saved.status === 'active'
          ? resumeClockTimestamp(saved.clockState, Date.now())
          : saved.clockState
        : null;

    const restoredWhite =
      saved.whitePlayerName ||
      (playMode === 'vs_stockfish'
        ? saved.playerColor === 'w'
          ? profile?.displayName || 'White'
          : `Stockfish (d${saved.engineDepth})`
        : 'White');
    const restoredBlack =
      saved.blackPlayerName ||
      (playMode === 'vs_stockfish'
        ? saved.playerColor === 'b'
          ? profile?.displayName || 'Black'
          : `Stockfish (d${saved.engineDepth})`
        : 'Black');

    setGameId(saved.id);
    setGameTitle(saved.title);
    setMode(playMode);
    setPlayerColor(saved.playerColor);
    setWhitePlayerName(restoredWhite);
    setBlackPlayerName(restoredBlack);
    setEngineDepth(saved.engineDepth);
    setInitialFen(saved.initialFen || INITIAL_FEN);
    setFen(saved.currentFen);
    setMoves(saved.moves);
    setViewPly(null);
    setFlipped(playMode === 'vs_stockfish' ? saved.playerColor === 'b' : false);
    setClockPresetId(restoredConfig?.presetId || 'none');
    setIncrementSeconds(restoredConfig ? Math.round(restoredConfig.incrementMs / 1000) : 0);
    setClockConfig(restoredConfig);
    setClockState(restoredClock);
    setDurationSeconds(saved.durationSeconds ?? 0);
    createdAtRef.current = saved.createdAt || new Date().toISOString();

    if (saved.status === 'completed' && saved.endReason && ['resignation', 'draw_agreement', 'timeout'].includes(saved.endReason)) {
      setManualEnd({
        result: saved.result,
        reason: saved.resultReason || saved.endReason,
        endReason: saved.endReason,
      });
    } else {
      setManualEnd(null);
    }

    setConfirmResign(false);
    setDrawOfferedBy(null);
    setEngineInfo(null);
    setCommentaryError(null);
    setResumeBannerGame(null);

    if (announce) {
      notify(`Loaded "${saved.title}".`, 'info');
    }
  }, [notify, profile?.displayName]);

  // Resume game requested explicitly from History or Dashboard
  useEffect(() => {
    if (!resumeGameId) return;
    checkedResumeBannerRef.current = true;
    let active = true;
    (async () => {
      const saved = await academyRepository.getGame(resumeGameId);
      if (!active) return;
      if (saved) {
        loadSavedGameRecord(saved, true);
      }
      clearResumeGameId();
    })();
    return () => {
      active = false;
    };
  }, [clearResumeGameId, loadSavedGameRecord, resumeGameId]);

  // Launch an opening position directly from Openings Explorer into Play vs Stockfish
  useEffect(() => {
    if (!pendingOpeningLaunch) return;
    checkedResumeBannerRef.current = true;
    stockfishService.stop();
    explainAbortRef.current?.abort();
    replayWalkthrough.stop();
    stopSpeech();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

    let curFen = INITIAL_FEN;
    const replayed: MoveEntry[] = [];
    for (let i = 0; i < pendingOpeningLaunch.sanMoves.length; i++) {
      const applied = applyChessMove({
        fen: curFen,
        san: pendingOpeningLaunch.sanMoves[i],
        ply: i,
      });
      if (!applied.success || !applied.moveEntry) break;
      curFen = applied.nextFen;
      replayed.push(applied.moveEntry);
    }

    const nextId = createId('game');
    const color = pendingOpeningLaunch.playerColor;
    const white = color === 'w' ? profile?.displayName || 'White' : `Stockfish (d${engineDepth})`;
    const black = color === 'b' ? profile?.displayName || 'Black' : `Stockfish (d${engineDepth})`;

    setGameId(nextId);
    setGameTitle(`Opening: ${pendingOpeningLaunch.title}`);
    setMode('vs_stockfish');
    setPlayerColor(color);
    setWhitePlayerName(white);
    setBlackPlayerName(black);
    setInitialFen(INITIAL_FEN);
    setFen(curFen);
    setMoves(replayed);
    setViewPly(null);
    setFlipped(color === 'b');
    setClockConfig(null);
    setClockState(null);
    setClockPresetId('none');
    setDurationSeconds(0);
    setManualEnd(null);
    setConfirmResign(false);
    setDrawOfferedBy(null);
    setEngineInfo(null);
    setEngineError(null);
    setCommentaryError(null);
    setResumeBannerGame(null);
    createdAtRef.current = new Date().toISOString();

    notify(`Practicing ${pendingOpeningLaunch.title} vs Stockfish.`, 'info');
    clearPendingOpeningLaunch();

    const nextTurn: PieceColor = curFen.split(' ')[1] === 'b' ? 'b' : 'w';
    if (nextTurn !== color && replayed.length > 0) {
      if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
      thinkingTimerRef.current = setTimeout(() => {
        triggerStockfishReply(curFen, replayed, nextId);
      }, 480);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpeningLaunch]);

  // Show non-intrusive Resume Banner once on Play Chess mount if an unfinished game exists
  useEffect(() => {
    if (checkedResumeBannerRef.current || resumeGameId || pendingOpeningLaunch || moves.length > 0) return;
    if (games.length === 0) return;
    checkedResumeBannerRef.current = true;

    const latestActive = games.find(
      (g) => g.status === 'active' && g.moves.length > 0 && g.id !== gameId && g.mode !== 'ai_vs_ai'
    );
    if (latestActive) {
      setResumeBannerGame(latestActive);
    }
  }, [gameId, games, moves.length, pendingOpeningLaunch, resumeGameId]);

  const ruleOutcome = useMemo(() => {
    try {
      return getGameOutcome(createChess(fen));
    } catch {
      return { isOver: false, status: 'active' as const, result: '*' as const, reason: '' };
    }
  }, [fen]);

  const effectiveOutcome = useMemo(() => {
    if (manualEnd) {
      return {
        isOver: true,
        status: manualEnd.result === '1/2-1/2' ? ('draw' as const) : ('checkmate' as const),
        result: manualEnd.result,
        reason: manualEnd.reason,
        endReason: manualEnd.endReason,
      };
    }
    return {
      ...ruleOutcome,
      endReason: ruleOutcome.isOver ? mapRuleReasonToEndReason(ruleOutcome.reason) : undefined,
    };
  }, [manualEnd, ruleOutcome]);

  const turnColor = useMemo<PieceColor>(() => (fen.split(' ')[1] === 'b' ? 'b' : 'w'), [fen]);
  const viewPos = useMemo(
    () => resolveViewPosition(initialFen, moves, viewPly),
    [initialFen, moves, viewPly]
  );
  const captured = useMemo(() => getCapturedMaterial(viewPos.displayedFen), [viewPos.displayedFen]);
  const pgn = useMemo(
    () =>
      exportPgn(moves, {
        event:
          gameTitle ||
          (mode === 'vs_stockfish'
            ? `Sparring vs Stockfish (d${engineDepth})`
            : mode === 'local_two_player'
              ? 'Local Two-Player Match'
              : 'Practice Session'),
        white: whitePlayerName,
        black: blackPlayerName,
        date: createdAtRef.current,
        result: effectiveOutcome.isOver ? effectiveOutcome.result : '*',
        initialFen,
      }),
    [blackPlayerName, effectiveOutcome.isOver, effectiveOutcome.result, engineDepth, gameTitle, initialFen, mode, moves, whitePlayerName]
  );

  const activeMove = viewPos.displayedMove;
  const activeMoveIndex = viewPos.displayedMoveIndex;
  const activeCommentary: MoveCommentary | null = activeMove?.commentary ?? null;

  const activeMoveArrow = useMemo<BoardMoveArrow | null>(() => {
    if (!activeMove) return null;
    const anatomy = analyzeMoveAnatomy(activeMove);
    return {
      from: activeMove.from,
      to: activeMove.to,
      piece: activeMove.piece,
      color: activeMove.color,
      tone: anatomy.arrowTone,
      isKnightJump: anatomy.isKnightJump,
    };
  }, [activeMove]);

  const boardVision = useMemo(
    () => (preferences.showBoardVision ? analyzeBoardVision(viewPos.displayedFen) : null),
    [preferences.showBoardVision, viewPos.displayedFen]
  );

  const persistSnapshot = useCallback(
    async (
      nextFen: string,
      nextMoves: MoveEntry[],
      overrides?: {
        targetId?: string;
        end?: ManualEndState | null;
        nextClock?: ClockState | null;
        nextClockCfg?: ClockConfig | null;
        nextDuration?: number;
        nextInitialFen?: string;
        nextTitle?: string | null;
      }
    ) => {
      const chess = createChess(nextFen);
      const nextRuleOutcome = getGameOutcome(chess);
      const activeEnd = overrides?.end !== undefined ? overrides.end : manualEndRef.current;
      const isOver = Boolean(activeEnd) || nextRuleOutcome.isOver;
      const finalResult: GameResult = activeEnd ? activeEnd.result : nextRuleOutcome.result;
      const finalReason = activeEnd ? activeEnd.reason : nextRuleOutcome.reason || undefined;
      const finalEndReason = activeEnd
        ? activeEnd.endReason
        : nextRuleOutcome.isOver
          ? mapRuleReasonToEndReason(nextRuleOutcome.reason)
          : undefined;

      const currentMode = modeRef.current;
      const currentDepth = engineDepthRef.current;
      const startFen = overrides?.nextInitialFen ?? initialFenRef.current;
      const white = whiteNameRef.current;
      const black = blackNameRef.current;
      const title =
        overrides?.nextTitle !== undefined && overrides.nextTitle !== null
          ? overrides.nextTitle
          : gameTitleRef.current ||
            (currentMode === 'vs_stockfish'
              ? `Sparring vs Stockfish (d${currentDepth})`
              : currentMode === 'local_two_player'
                ? `${white} vs ${black}`
                : 'Practice Board');

      const record: GameRecord = {
        id: overrides?.targetId ?? gameIdRef.current,
        schemaVersion: 1,
        title,
        mode: currentMode,
        playerColor: playerColorRef.current,
        whitePlayerName: white,
        blackPlayerName: black,
        engineDepth: currentDepth,
        clockConfig: overrides?.nextClockCfg !== undefined ? overrides.nextClockCfg : clockConfigRef.current,
        clockState: overrides?.nextClock !== undefined ? overrides.nextClock : clockStateRef.current,
        durationSeconds: overrides?.nextDuration ?? durationRef.current,
        status: isOver ? 'completed' : 'active',
        result: finalResult,
        resultReason: finalReason,
        endReason: finalEndReason,
        initialFen: startFen,
        currentFen: nextFen,
        pgn: exportPgn(nextMoves, {
          event: title,
          white,
          black,
          date: createdAtRef.current,
          result: finalResult,
          initialFen: startFen,
        }),
        moves: nextMoves,
        createdAt: nextMoves[0]?.timestamp ?? createdAtRef.current,
        updatedAt: new Date().toISOString(),
      };
      await saveGame(record);
    },
    [saveGame]
  );

  // Elapsed game duration ticker (pauses when game over or no moves started)
  useEffect(() => {
    if (moves.length === 0 || effectiveOutcome.isOver) return;
    const timer = window.setInterval(() => {
      setDurationSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [effectiveOutcome.isOver, moves.length]);

  // Timestamp-based clock loop + visibilitychange recovery for throttled tabs
  const triggerTimeout = useCallback(
    (timedOutColor: PieceColor, stoppedClock: ClockState) => {
      stockfishService.stop();
      if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

      const winnerColor = timedOutColor === 'w' ? 'Black' : 'White';
      const loserName = timedOutColor === 'w' ? whiteNameRef.current : blackNameRef.current;
      const endState: ManualEndState = {
        result: timedOutColor === 'w' ? '0-1' : '1-0',
        reason: `Timeout — ${loserName} ran out of time (${winnerColor} wins)`,
        endReason: 'timeout',
      };
      setClockState(stoppedClock);
      setManualEnd(endState);
      setDrawOfferedBy(null);
      setConfirmResign(false);
      playChessSound('win', preferences.soundEnabled);
      persistSnapshot(fenRef.current, movesRef.current, { end: endState, nextClock: stoppedClock }).catch(() => undefined);
    },
    [persistSnapshot, preferences.soundEnabled]
  );

  useEffect(() => {
    if (!clockConfig || !clockState?.activeColor || effectiveOutcome.isOver) return;

    const activeRemaining =
      clockState.activeColor === 'w' ? clockState.whiteRemainingMs : clockState.blackRemainingMs;
    const intervalMs = isLowTime(activeRemaining) ? 100 : 250;

    const runTick = () => {
      setClockState((prev) => {
        if (!prev || !prev.activeColor) return prev;
        const ticked = tickClock(prev, Date.now());
        if (ticked?.timedOutColor) {
          queueMicrotask(() => triggerTimeout(ticked.timedOutColor!, ticked));
        }
        return ticked;
      });
    };

    const id = window.setInterval(runTick, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runTick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clockConfig, clockState?.activeColor, clockState?.whiteRemainingMs, clockState?.blackRemainingMs, effectiveOutcome.isOver, triggerTimeout]);

  // Auto-scroll move history to latest move when live
  useEffect(() => {
    if (viewPly !== null) return;
    const el = moveListScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [moves.length, viewPly]);

  // Keyboard arrow navigation for non-destructive move history inspection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (importModalOpen || moves.length === 0) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((cur) => {
          const current = cur === null ? moves.length : cur;
          return Math.max(0, current - 1);
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((cur) => {
          if (cur === null) return null;
          const next = cur + 1;
          return next >= moves.length ? null : next;
        });
      } else if (e.key === 'Home') {
        e.preventDefault();
        setViewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setViewPly(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importModalOpen, moves.length]);

  const requestExplanation = useCallback(
    async (move: MoveEntry, currentPgn: string, latestInfo: UciInfo | null) => {
      explainAbortRef.current?.abort();
      const controller = new AbortController();
      explainAbortRef.current = controller;

      setCommentaryLoading(true);
      setCommentaryError(null);

      const evalStr = latestInfo ? formatScore(latestInfo) : move.engineEval ?? '';
      const result = await explainMoveWithGemini({
        move,
        mode: preferences.commentaryMode,
        pgnSnippet: currentPgn.slice(-450),
        engineEval: evalStr === '—' ? '' : evalStr,
        engineBestMove: latestInfo?.pv[0] ?? '',
        enginePv: latestInfo?.pv.slice(0, 5).join(' ') ?? '',
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;
      setCommentaryLoading(false);

      if (result.error) {
        if (result.error.code !== 'ABORTED') {
          setCommentaryError(result.error.message);
        }
        return;
      }

      if (result.commentary) {
        setMoves((prev) => {
          const updated = prev.map((m) => (m.id === move.id ? { ...m, commentary: result.commentary } : m));
          persistSnapshot(fenRef.current, updated).catch(() => undefined);
          return updated;
        });
        if (
          preferences.voiceEnabled &&
          preferences.autoSpeakCommentary &&
          replayWalkthrough.status !== 'playing'
        ) {
          const spoken =
            result.commentary.beginnerTakeaway || result.commentary.purpose || '';
          if (spoken) {
            speakText(spoken, {
              provider: preferences.voiceProvider,
              geminiVoice: preferences.geminiVoiceName,
              geminiStyle: preferences.geminiVoiceStyle,
              rate: preferences.speechRate,
              volume: preferences.speechVolume,
              voiceName: preferences.preferredVoiceName,
            }).catch(() => undefined);
          }
        }
      }
    },
    [
      persistSnapshot,
      preferences.autoSpeakCommentary,
      preferences.commentaryMode,
      preferences.geminiVoiceName,
      preferences.geminiVoiceStyle,
      preferences.preferredVoiceName,
      preferences.speechRate,
      preferences.speechVolume,
      preferences.voiceEnabled,
      preferences.voiceProvider,
      replayWalkthrough.status,
    ]
  );

  const triggerStockfishReply = useCallback(
    async (positionFen: string, currentMoves: MoveEntry[], targetGameId: string) => {
      const side: PieceColor = positionFen.split(' ')[1] === 'b' ? 'b' : 'w';
      const currentOutcome = getGameOutcome(createChess(positionFen));
      if (currentOutcome.isOver || manualEndRef.current || gameIdRef.current !== targetGameId) return;

      try {
        const res = await stockfishService.analyze({
          fen: positionFen,
          depth: engineDepthRef.current,
          sideToMove: side,
          onInfo: (info) => {
            if (gameIdRef.current === targetGameId && !manualEndRef.current) {
              setEngineInfo(info);
            }
          },
        });

        // Strict staleness guard: verify game, position, and end state haven't changed
        if (
          gameIdRef.current !== targetGameId ||
          fenRef.current !== positionFen ||
          manualEndRef.current ||
          !res.bestMove
        ) {
          return;
        }

        const parsed = parseUciMove(res.bestMove);
        if (!parsed) return;

        const applied = applyChessMove({
          fen: positionFen,
          from: parsed.from,
          to: parsed.to,
          promotion: parsed.promotion,
          ply: currentMoves.length,
        });

        if (!applied.success || !applied.moveEntry) return;

        const nextClock = switchClockAfterMove(
          clockStateRef.current,
          clockConfigRef.current,
          side,
          Date.now(),
          applied.outcome.isOver
        );
        if (nextClock?.timedOutColor) {
          triggerTimeout(nextClock.timedOutColor, nextClock);
          return;
        }

        const enrichedEntry: MoveEntry = {
          ...applied.moveEntry,
          engineEval: res.info ? formatScore(res.info) : undefined,
        };
        const nextMoves = [...currentMoves, enrichedEntry];

        setFen(applied.nextFen);
        setMoves(nextMoves);
        setViewPly(null);
        setClockState(nextClock);
        setEngineInfo(res.info);

        if (applied.outcome.isOver) {
          playChessSound('win', preferences.soundEnabled);
        } else if (applied.moveEntry.isCheck) {
          playChessSound('check', preferences.soundEnabled);
        } else if (applied.moveEntry.captured) {
          playChessSound('capture', preferences.soundEnabled);
        } else {
          playChessSound('move', preferences.soundEnabled);
        }

        await persistSnapshot(applied.nextFen, nextMoves, { nextClock });
        speakLiveMove(enrichedEntry);

        if (preferences.autoExplainMoves) {
          requestExplanation(
            enrichedEntry,
            exportPgn(nextMoves, {
              white: whiteNameRef.current,
              black: blackNameRef.current,
              initialFen: initialFenRef.current,
            }),
            res.info
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stockfish could not compute a reply.';
        if (!/superseded|cancelled/i.test(msg)) {
          setEngineError(msg);
        }
      }
    },
    [persistSnapshot, preferences.autoExplainMoves, preferences.soundEnabled, requestExplanation, speakLiveMove, triggerTimeout]
  );

  // Trigger Stockfish immediately if player chose Black
  useEffect(() => {
    if (
      mode === 'vs_stockfish' &&
      !effectiveOutcome.isOver &&
      turnColor !== playerColor &&
      moves.length === 0
    ) {
      const targetId = gameId;
      if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
      thinkingTimerRef.current = setTimeout(() => {
        triggerStockfishReply(fen, moves, targetId);
      }, 420);
    }
  }, [effectiveOutcome.isOver, fen, gameId, mode, moves, playerColor, triggerStockfishReply, turnColor]);

  const handleMoveAttempt = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (viewPos.isViewingHistory || effectiveOutcome.isOver) return false;
    if (mode === 'vs_stockfish' && turnColor !== playerColor) return false;

    const applied = applyChessMove({
      fen,
      from,
      to,
      promotion,
      ply: moves.length,
    });

    if (!applied.success || !applied.moveEntry) {
      playChessSound('illegal', preferences.soundEnabled);
      return false;
    }

    const nextClock = switchClockAfterMove(
      clockStateRef.current,
      clockConfigRef.current,
      applied.moveEntry.color,
      Date.now(),
      applied.outcome.isOver
    );
    if (nextClock?.timedOutColor) {
      triggerTimeout(nextClock.timedOutColor, nextClock);
      return false;
    }

    stockfishService.stop();
    setDrawOfferedBy(null);
    setConfirmResign(false);
    setResumeBannerGame(null);

    const nextMoves = [...moves, applied.moveEntry];
    setFen(applied.nextFen);
    setMoves(nextMoves);
    setViewPly(null);
    setClockState(nextClock);

    if (mode === 'local_two_player' && preferences.autoFlipLocal && !applied.outcome.isOver) {
      setFlipped(applied.moveEntry.color === 'w');
    }

    if (applied.outcome.isOver) {
      playChessSound('win', preferences.soundEnabled);
    } else if (applied.moveEntry.isCheck) {
      playChessSound('check', preferences.soundEnabled);
    } else if (applied.moveEntry.captured) {
      playChessSound('capture', preferences.soundEnabled);
    } else {
      playChessSound('move', preferences.soundEnabled);
    }

    persistSnapshot(applied.nextFen, nextMoves, { nextClock }).catch(() => undefined);
    speakLiveMove(applied.moveEntry);

    const updatedPgn = exportPgn(nextMoves, {
      white: whitePlayerName,
      black: blackPlayerName,
      initialFen,
    });

    if (mode === 'vs_stockfish' && !applied.outcome.isOver) {
      const targetId = gameId;
      if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
      thinkingTimerRef.current = setTimeout(() => {
        triggerStockfishReply(applied.nextFen, nextMoves, targetId);
      }, 420);
      if (preferences.autoExplainMoves) {
        requestExplanation(applied.moveEntry, updatedPgn, engineInfo);
      }
    } else {
      if (preferences.autoExplainMoves) {
        requestExplanation(applied.moveEntry, updatedPgn, engineInfo);
      }
      if (!applied.outcome.isOver) {
        // Non-blocking eval bar refresh for Practice and Local Two-Player
        stockfishService
          .analyze({
            fen: applied.nextFen,
            depth: Math.min(8, Math.max(4, engineDepth)),
            sideToMove: applied.nextFen.split(' ')[1] === 'b' ? 'b' : 'w',
            onInfo: (info) => setEngineInfo(info),
          })
          .catch(() => undefined);
      }
    }

    return true;
  };

  const handleNewGame = (
    nextMode: Exclude<GameMode, 'local_free' | 'ai_vs_ai'> = mode,
    nextColor: PieceColor = playerColor,
    nextPresetId: string = clockPresetId,
    nextIncrement: number = incrementSeconds
  ) => {
    stockfishService.stop();
    explainAbortRef.current?.abort();
    replayWalkthrough.stop();
    stopSpeech();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

    const nextCfg = buildClockConfig(nextPresetId, nextIncrement);
    const nextClock = createClockState(nextCfg);
    const nextId = createId('game');

    setGameId(nextId);
    setGameTitle(null);
    setMode(nextMode);
    setPlayerColor(nextColor);
    if (nextMode === 'vs_stockfish') {
      setWhitePlayerName(nextColor === 'w' ? profile?.displayName || 'White' : `Stockfish (d${engineDepth})`);
      setBlackPlayerName(nextColor === 'b' ? profile?.displayName || 'Black' : `Stockfish (d${engineDepth})`);
      setFlipped(nextColor === 'b');
    } else if (nextMode === 'local_two_player') {
      setWhitePlayerName(profile?.displayName && profile.displayName !== 'Academy Guest' ? profile.displayName : 'Player 1');
      setBlackPlayerName('Player 2');
      setFlipped(false);
    } else {
      setWhitePlayerName('White');
      setBlackPlayerName('Black');
      setFlipped(false);
    }

    setInitialFen(INITIAL_FEN);
    setFen(INITIAL_FEN);
    setMoves([]);
    setViewPly(null);
    setClockPresetId(nextPresetId);
    setIncrementSeconds(nextIncrement);
    setClockConfig(nextCfg);
    setClockState(nextClock);
    setDurationSeconds(0);
    setManualEnd(null);
    setConfirmResign(false);
    setDrawOfferedBy(null);
    setEngineInfo(null);
    setEngineError(null);
    setCommentaryError(null);
    setCommentaryLoading(false);
    setResumeBannerGame(null);
    createdAtRef.current = new Date().toISOString();
  };

  const handleRestartGame = () => {
    handleNewGame(mode, playerColor, clockPresetId, incrementSeconds);
    notify('Game restarted.', 'info');
  };

  const handleUndo = () => {
    if (moves.length === 0 || effectiveOutcome.isOver || mode === 'local_two_player') return;
    stockfishService.stop();
    replayWalkthrough.stop();
    stopSpeech();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

    const stepsBack = mode === 'vs_stockfish' && moves.length >= 2 && turnColor === playerColor ? 2 : 1;
    const trimmed = moves.slice(0, Math.max(0, moves.length - stepsBack));
    const targetFen = trimmed.length > 0 ? trimmed[trimmed.length - 1].afterFen : initialFen;
    const nextTurn: PieceColor = targetFen.split(' ')[1] === 'b' ? 'b' : 'w';
    const nextClock: ClockState | null =
      clockConfig && clockState
        ? {
            ...clockState,
            activeColor: trimmed.length === 0 ? null : nextTurn,
            lastTickAt: trimmed.length === 0 ? null : Date.now(),
            timedOutColor: null,
          }
        : null;

    setMoves(trimmed);
    setFen(targetFen);
    setViewPly(null);
    setClockState(nextClock);
    setEngineInfo(null);
    setDrawOfferedBy(null);
    persistSnapshot(targetFen, trimmed, { nextClock }).catch(() => undefined);
  };

  const handleResign = () => {
    if (effectiveOutcome.isOver || moves.length === 0) return;
    stockfishService.stop();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

    const resigningColor: PieceColor = mode === 'vs_stockfish' ? playerColor : turnColor;
    const resigningName = resigningColor === 'w' ? whitePlayerName : blackPlayerName;
    const winnerName = resigningColor === 'w' ? blackPlayerName : whitePlayerName;
    const endState: ManualEndState = {
      result: resigningColor === 'w' ? '0-1' : '1-0',
      reason: `${resigningName} resigned — ${winnerName} wins`,
      endReason: 'resignation',
    };
    const stopped = stopClock(clockStateRef.current, Date.now());
    setClockState(stopped);
    setManualEnd(endState);
    setConfirmResign(false);
    setDrawOfferedBy(null);
    playChessSound('win', preferences.soundEnabled);
    persistSnapshot(fenRef.current, movesRef.current, { end: endState, nextClock: stopped }).catch(() => undefined);
  };

  const handleAcceptDraw = () => {
    stockfishService.stop();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
    const endState: ManualEndState = {
      result: '1/2-1/2',
      reason: 'Draw by mutual agreement',
      endReason: 'draw_agreement',
    };
    const stopped = stopClock(clockStateRef.current, Date.now());
    setClockState(stopped);
    setManualEnd(endState);
    setDrawOfferedBy(null);
    setConfirmResign(false);
    persistSnapshot(fenRef.current, movesRef.current, { end: endState, nextClock: stopped }).catch(() => undefined);
  };

  const handleApplyClockSelection = (presetId: string, incSec: number) => {
    setClockPresetId(presetId);
    setIncrementSeconds(incSec);
    if (moves.length === 0) {
      const cfg = buildClockConfig(presetId, incSec);
      setClockConfig(cfg);
      setClockState(createClockState(cfg));
    }
    updatePreferences({
      defaultClockPresetId: presetId,
      defaultIncrementSeconds: incSec,
    });
  };

  const handleImportPgn = (parsed: PgnImportResult) => {
    stockfishService.stop();
    explainAbortRef.current?.abort();
    replayWalkthrough.stop();
    stopSpeech();
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);

    const newId = createId('game');
    const title = parsed.headers.Event && parsed.headers.Event !== '?' ? parsed.headers.Event : 'Imported PGN Game';
    const white = parsed.headers.White && parsed.headers.White !== '?' ? parsed.headers.White : 'White';
    const black = parsed.headers.Black && parsed.headers.Black !== '?' ? parsed.headers.Black : 'Black';

    setGameId(newId);
    setGameTitle(title);
    setMode('practice');
    setWhitePlayerName(white);
    setBlackPlayerName(black);
    setInitialFen(parsed.initialFen);
    setFen(parsed.currentFen);
    setMoves(parsed.moves);
    setViewPly(null);
    setFlipped(false);
    setClockConfig(null);
    setClockState(null);
    setDurationSeconds(0);
    setManualEnd(null);
    setConfirmResign(false);
    setDrawOfferedBy(null);
    setEngineInfo(null);
    setResumeBannerGame(null);
    createdAtRef.current = new Date().toISOString();

    persistSnapshot(parsed.currentFen, parsed.moves, {
      targetId: newId,
      end: null,
      nextClock: null,
      nextClockCfg: null,
      nextDuration: 0,
      nextInitialFen: parsed.initialFen,
      nextTitle: title,
    }).catch(() => undefined);

    notify(`Imported ${parsed.moves.length} ply from PGN.`, 'success');
  };

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(`${label} copied to clipboard.`, 'success');
    } catch {
      notify(`Could not copy ${label}.`, 'danger');
    }
  };

  const downloadPgnFile = () => {
    const content = pgn || exportPgn(moves, { white: whitePlayerName, black: blackPlayerName, initialFen });
    const blob = new Blob([content], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chess-academy-${new Date().toISOString().slice(0, 10)}.pgn`;
    link.click();
    URL.revokeObjectURL(url);
    notify('PGN file downloaded.', 'success');
  };

  const pairedMoves = useMemo(() => {
    const pairs: Array<{ moveNumber: number; white: MoveEntry; black?: MoveEntry; wi: number; bi?: number }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
        wi: i,
        bi: moves[i + 1] ? i + 1 : undefined,
      });
    }
    return pairs;
  }, [moves]);

  const topColor: PieceColor = flipped ? 'w' : 'b';
  const bottomColor: PieceColor = flipped ? 'b' : 'w';
  const topName = topColor === 'w' ? whitePlayerName : blackPlayerName;
  const bottomName = bottomColor === 'w' ? whitePlayerName : blackPlayerName;
  const topClockMs = clockState ? (topColor === 'w' ? clockState.whiteRemainingMs : clockState.blackRemainingMs) : null;
  const bottomClockMs = clockState
    ? bottomColor === 'w'
      ? clockState.whiteRemainingMs
      : clockState.blackRemainingMs
    : null;

  const currentViewNumber = viewPos.isViewingHistory
    ? viewPos.displayedMoveIndex === null
      ? 0
      : viewPos.displayedMoveIndex + 1
    : moves.length;

  const statusLine = effectiveOutcome.isOver
    ? effectiveOutcome.reason
    : viewPos.isViewingHistory
      ? `Viewing move ${currentViewNumber} of ${moves.length}`
      : ruleOutcome.status === 'check'
        ? ruleOutcome.reason
        : `${turnColor === 'w' ? 'White' : 'Black'} to move`;

  return (
    <div className="space-y-4">
      {/* Compact Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Play Chess
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {getModeLabel(mode, engineDepth)}
            {clockConfig ? ` · ${clockConfig.label}` : ' · Untimed'}
            {mode === 'vs_stockfish' ? ` · Playing ${playerColor === 'w' ? 'White' : 'Black'}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            {(
              [
                { id: 'vs_stockfish', label: 'vs. AI' },
                { id: 'local_two_player', label: 'Local 2P' },
                { id: 'practice', label: 'Practice' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleNewGame(opt.id, opt.id === 'vs_stockfish' ? playerColor : 'w')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                  mode === opt.id
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRoute('lab')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
            title="Watch Stockfish play Stockfish in AI Lab"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
            AI vs AI
          </button>

          <button
            type="button"
            onClick={() => updatePreferences({ voiceEnabled: !preferences.voiceEnabled })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
              preferences.voiceEnabled
                ? 'bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]'
            }`}
            title={preferences.voiceEnabled ? 'Mute voice narration' : 'Enable voice narration'}
          >
            {preferences.voiceEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            Voice
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
              settingsOpen
                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Game Settings
          </button>

          {!preferences.coachDrawerOpen && (
            <button
              type="button"
              onClick={() => updatePreferences({ coachDrawerOpen: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--accent-gold)] text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] cursor-pointer whitespace-nowrap"
            >
              <PanelRightOpen className="w-3.5 h-3.5" />
              Coach
            </button>
          )}
        </div>
      </div>

      {/* Refresh Recovery Banner */}
      {resumeBannerGame && (
        <div className="p-3.5 rounded-lg border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] flex flex-wrap items-center justify-between gap-3 animate-academy-in">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Unfinished game found: {resumeBannerGame.title}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] font-mono-tabular mt-0.5">
              {getModeLabel(resumeBannerGame.mode, resumeBannerGame.engineDepth)} · {resumeBannerGame.moves.length} ply
              {resumeBannerGame.clockConfig && resumeBannerGame.clockState
                ? ` · W ${formatClockMs(resumeBannerGame.clockState.whiteRemainingMs)} / B ${formatClockMs(resumeBannerGame.clockState.blackRemainingMs)}`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadSavedGameRecord(resumeBannerGame, true)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
            >
              Resume Game
            </button>
            <button
              type="button"
              onClick={() => setResumeBannerGame(null)}
              className="px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-gold)] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Game Settings Panel */}
      {settingsOpen && (
        <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] grid grid-cols-1 md:grid-cols-3 gap-5 text-xs animate-academy-in">
          <div className="space-y-2.5">
            <p className="font-semibold text-[var(--text-primary)]">Players &amp; Time Control</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)]">White</span>
                <input
                  type="text"
                  maxLength={24}
                  value={whitePlayerName}
                  onChange={(e) => setWhitePlayerName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)]">Black</span>
                <input
                  type="text"
                  maxLength={24}
                  value={blackPlayerName}
                  onChange={(e) => setBlackPlayerName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)]">Clock Preset</span>
                <select
                  value={clockPresetId}
                  onChange={(e) => handleApplyClockSelection(e.target.value, incrementSeconds)}
                  className="w-full px-2 py-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                >
                  {CLOCK_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)]">Increment (s)</span>
                <select
                  value={incrementSeconds}
                  disabled={clockPresetId === 'none'}
                  onChange={(e) => handleApplyClockSelection(clockPresetId, Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-40"
                >
                  {INCREMENT_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      +{sec}s
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {moves.length > 0 && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Clock changes apply on the next New Game.
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-[var(--text-primary)]">Board Theme</p>
            <div className="space-y-1.5">
              {BOARD_THEMES.map((theme) => {
                const active = preferences.boardTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => updatePreferences({ boardTheme: theme.id as BoardThemeId })}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded border text-left cursor-pointer ${
                      active
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                        : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span className="grid grid-cols-2 w-6 h-6 rounded overflow-hidden shrink-0 border border-black/30">
                      <span style={{ backgroundColor: theme.lightSquare }} />
                      <span style={{ backgroundColor: theme.darkSquare }} />
                      <span style={{ backgroundColor: theme.darkSquare }} />
                      <span style={{ backgroundColor: theme.lightSquare }} />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium text-[var(--text-primary)] truncate">{theme.name}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-[var(--text-primary)]">Board Aids</p>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Show coordinates</span>
              <input
                type="checkbox"
                checked={preferences.showCoordinates}
                onChange={(e) => updatePreferences({ showCoordinates: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Highlight legal moves</span>
              <input
                type="checkbox"
                checked={preferences.showLegalMoves}
                onChange={(e) => updatePreferences({ showLegalMoves: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Sound effects</span>
              <input
                type="checkbox"
                checked={preferences.soundEnabled}
                onChange={(e) => updatePreferences({ soundEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Auto-flip in Local 2P</span>
              <input
                type="checkbox"
                checked={preferences.autoFlipLocal}
                onChange={(e) => updatePreferences({ autoFlipLocal: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Auto-speak live moves</span>
              <input
                type="checkbox"
                checked={preferences.autoSpeakMoves}
                onChange={(e) => updatePreferences({ autoSpeakMoves: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Auto-speak coach takeaways</span>
              <input
                type="checkbox"
                checked={preferences.autoSpeakCommentary}
                onChange={(e) => updatePreferences({ autoSpeakCommentary: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Show move arrows</span>
              <input
                type="checkbox"
                checked={preferences.showMoveArrows}
                onChange={(e) => updatePreferences({ showMoveArrows: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Ghost piece origin</span>
              <input
                type="checkbox"
                checked={preferences.showGhostPiece}
                onChange={(e) => updatePreferences({ showGhostPiece: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
              <span className="text-[var(--text-secondary)]">Board Vision overlay</span>
              <input
                type="checkbox"
                checked={preferences.showBoardVision}
                onChange={(e) => updatePreferences({ showBoardVision: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Main Two-Zone Chess Stage + Collapsible Gemini Drawer */}
      <div className="flex flex-col xl:flex-row gap-5 items-stretch">
        <div className="flex-1 min-w-0 flex flex-col lg:flex-row gap-5 items-start">
          {/* Board Column */}
          <div className="w-full lg:flex-1 max-w-[660px] mx-auto lg:mx-0 space-y-2.5">
            {/* Top player strip */}
            <div className="flex items-center justify-between gap-3 text-xs px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 border border-black/30 ${
                    topColor === 'w' ? 'bg-[#ECE6DA]' : 'bg-[#2C303A]'
                  } ${!effectiveOutcome.isOver && turnColor === topColor ? 'ring-2 ring-[var(--accent-gold)]' : ''}`}
                />
                <span className="font-medium text-[var(--text-primary)] truncate">{topName}</span>
                {engineStatus === 'searching' && mode === 'vs_stockfish' && turnColor === topColor && !effectiveOutcome.isOver && (
                  <span className="inline-flex items-center gap-1 text-[var(--accent-gold)] shrink-0">
                    <Loader2 className="w-3 h-3 animate-spin" /> thinking
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-0.5 min-h-[20px]">
                  {(topColor === 'w' ? captured.whiteCaptured : captured.blackCaptured).slice(0, 8).map((p, idx) => (
                    <span key={`${p}-${idx}`} className="w-4 h-4">
                      <ChessPieceSvg type={p} color={topColor === 'w' ? 'b' : 'w'} />
                    </span>
                  ))}
                  {topColor === 'w' && captured.materialAdvantage > 0 && (
                    <span className="ml-1 font-mono-tabular text-[var(--text-muted)]">+{captured.materialAdvantage}</span>
                  )}
                  {topColor === 'b' && captured.materialAdvantage < 0 && (
                    <span className="ml-1 font-mono-tabular text-[var(--text-muted)]">+{Math.abs(captured.materialAdvantage)}</span>
                  )}
                </div>

                {topClockMs !== null && (
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-mono-tabular text-sm font-semibold border ${
                      clockState?.timedOutColor === topColor
                        ? 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
                        : clockState?.activeColor === topColor
                          ? isLowTime(topClockMs)
                            ? 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
                            : 'border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                    aria-label={`${topName} clock`}
                  >
                    <Clock className="w-3.5 h-3.5 opacity-70" />
                    {formatClockMs(topClockMs)}
                  </div>
                )}
              </div>
            </div>

            {/* Viewing History Indicator */}
            {viewPos.isViewingHistory && (
              <div className="px-3 py-2 rounded-md border border-[var(--accent-gold)]/70 bg-[var(--accent-gold-soft)] flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-primary)] font-medium">
                  Viewing move {currentViewNumber} of {moves.length} (board locked)
                </span>
                <button
                  type="button"
                  onClick={() => setViewPly(null)}
                  className="font-semibold text-[var(--accent-gold)] hover:underline cursor-pointer"
                >
                  Return to live
                </button>
              </div>
            )}

            <div className="flex items-stretch gap-2.5">
              <EvalBar info={engineInfo} flipped={flipped} className="hidden sm:flex" />
              <div className="flex-1 min-w-0">
                <ChessBoard
                  fen={viewPos.displayedFen}
                  flipped={flipped}
                  interactive={!effectiveOutcome.isOver && !viewPos.isViewingHistory}
                  allowedColor={mode === 'vs_stockfish' ? playerColor : 'both'}
                  boardTheme={preferences.boardTheme}
                  viewingHistory={viewPos.isViewingHistory}
                  showCoordinates={preferences.showCoordinates}
                  showLegalMoves={preferences.showLegalMoves}
                  moveArrow={activeMoveArrow}
                  showMoveArrow={preferences.showMoveArrows}
                  showGhostOrigin={preferences.showGhostPiece}
                  boardVisionMap={boardVision ? boardVision.squares : null}
                  highlights={{ lastMove: viewPos.lastMoveHighlight }}
                  onMoveAttempt={handleMoveAttempt}
                />
              </div>
            </div>

            {/* Bottom player strip */}
            <div className="flex items-center justify-between gap-3 text-xs px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 border border-black/30 ${
                    bottomColor === 'w' ? 'bg-[#ECE6DA]' : 'bg-[#2C303A]'
                  } ${!effectiveOutcome.isOver && turnColor === bottomColor ? 'ring-2 ring-[var(--accent-gold)]' : ''}`}
                />
                <span className="font-medium text-[var(--text-primary)] truncate">{bottomName}</span>
                <span className="text-[var(--text-muted)] truncate">{statusLine}</span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-0.5 min-h-[20px]">
                  {(bottomColor === 'w' ? captured.whiteCaptured : captured.blackCaptured).slice(0, 8).map((p, idx) => (
                    <span key={`${p}-${idx}`} className="w-4 h-4">
                      <ChessPieceSvg type={p} color={bottomColor === 'w' ? 'b' : 'w'} />
                    </span>
                  ))}
                  {bottomColor === 'w' && captured.materialAdvantage > 0 && (
                    <span className="ml-1 font-mono-tabular text-[var(--text-muted)]">+{captured.materialAdvantage}</span>
                  )}
                  {bottomColor === 'b' && captured.materialAdvantage < 0 && (
                    <span className="ml-1 font-mono-tabular text-[var(--text-muted)]">+{Math.abs(captured.materialAdvantage)}</span>
                  )}
                </div>

                {bottomClockMs !== null && (
                  <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-mono-tabular text-sm font-semibold border ${
                      clockState?.timedOutColor === bottomColor
                        ? 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
                        : clockState?.activeColor === bottomColor
                          ? isLowTime(bottomClockMs)
                            ? 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
                            : 'border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                    aria-label={`${bottomName} clock`}
                  >
                    <Clock className="w-3.5 h-3.5 opacity-70" />
                    {formatClockMs(bottomClockMs)}
                  </div>
                )}
              </div>
            </div>

            {/* Draw Offer Banner (Local Two-Player) */}
            {drawOfferedBy && !effectiveOutcome.isOver && (
              <div className="p-3 rounded-md border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  {drawOfferedBy === 'w' ? whitePlayerName : blackPlayerName} offers a draw.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAcceptDraw}
                    className="px-3 py-1 rounded bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] font-semibold cursor-pointer"
                  >
                    Accept Draw
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawOfferedBy(null)}
                    className="px-3 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

            {/* Resign Inline Confirmation */}
            {confirmResign && !effectiveOutcome.isOver && (
              <div className="p-3 rounded-md border border-[var(--status-danger)]/60 bg-[var(--status-danger-soft)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Resign this game for {mode === 'vs_stockfish' ? (playerColor === 'w' ? whitePlayerName : blackPlayerName) : turnColor === 'w' ? whitePlayerName : blackPlayerName}?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResign}
                    className="px-3 py-1 rounded bg-[var(--status-danger)] text-white font-semibold cursor-pointer"
                  >
                    Confirm Resign
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResign(false)}
                    className="px-3 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Game Result Panel */}
            {effectiveOutcome.isOver && (
              <GameResultPanel
                result={effectiveOutcome.result}
                reason={effectiveOutcome.reason}
                whiteName={whitePlayerName}
                blackName={blackPlayerName}
                plyCount={moves.length}
                durationSeconds={durationSeconds}
                onReviewGame={() => setViewPly(moves.length > 0 ? 1 : null)}
                onNewGame={() => handleNewGame(mode, playerColor)}
              />
            )}

            {/* Honest Stockfish Error Banner */}
            {engineError && (
              <div className="p-3 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
                  <p>{engineError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => stockfishService.restart().catch(() => undefined)}
                  className="text-[var(--accent-gold)] font-medium hover:underline cursor-pointer shrink-0"
                >
                  Restart Engine
                </button>
              </div>
            )}

            {/* Board Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleNewGame(mode, playerColor)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> New
              </button>
              <button
                type="button"
                onClick={handleRestartGame}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restart
              </button>
              {mode !== 'local_two_player' && (
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={moves.length === 0 || effectiveOutcome.isOver}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Undo
                </button>
              )}
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
              >
                <FlipVertical2 className="w-3.5 h-3.5" /> Flip
              </button>
              {mode === 'local_two_player' && !effectiveOutcome.isOver && moves.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDrawOfferedBy(turnColor)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
                >
                  <Handshake className="w-3.5 h-3.5" /> Draw
                </button>
              )}
              {!effectiveOutcome.isOver && moves.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmResign(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)] cursor-pointer whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5" /> Resign
                </button>
              )}
              <button
                type="button"
                onClick={() => persistSnapshot(fen, moves).then(() => notify('Game saved to IndexedDB.', 'success'))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </div>

          {/* Move History & Match Controls Column */}
          <div className="w-full lg:w-[290px] shrink-0 flex flex-col gap-4">
            {mode === 'vs_stockfish' && (
              <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-primary)]">Stockfish Depth</span>
                  <span className="font-mono-tabular text-[var(--accent-gold)]">Depth {engineDepth}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={engineDepth}
                  onChange={(e) => setEngineDepth(Number(e.target.value))}
                  aria-label="Stockfish search depth"
                  className="w-full accent-[#C9A25B]"
                />
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Gentle (1–3)</span>
                  <span>Balanced (4–7)</span>
                  <span>Strong (8–12)</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleNewGame('vs_stockfish', 'w')}
                    className={`py-1.5 text-xs rounded border cursor-pointer ${
                      playerColor === 'w'
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Play White
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNewGame('vs_stockfish', 'b')}
                    className={`py-1.5 text-xs rounded border cursor-pointer ${
                      playerColor === 'b'
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Play Black
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 flex flex-col rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden min-h-[290px] max-h-[460px]">
              <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[var(--text-primary)]">Move History</h2>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                  {moves.length} ply
                </span>
              </div>

              <div ref={moveListScrollRef} className="flex-1 overflow-y-auto p-2">
                {pairedMoves.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                    Moves appear here in SAN notation.
                  </p>
                ) : (
                  <table className="w-full text-xs font-mono-tabular">
                    <tbody>
                      {pairedMoves.map((row) => (
                        <tr key={row.moveNumber} className="hover:bg-[var(--bg-elevated)]/60">
                          <td className="w-8 py-1 pl-2 text-[var(--text-muted)]">{row.moveNumber}.</td>
                          <td className="py-1 pr-1">
                            <button
                              type="button"
                              onClick={() => {
                                const targetPly = row.wi + 1;
                                setViewPly(targetPly === moves.length ? null : targetPly);
                              }}
                              className={`w-full text-left px-1.5 py-0.5 rounded cursor-pointer ${
                                activeMoveIndex === row.wi
                                  ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {row.white.san}
                            </button>
                          </td>
                          <td className="py-1 pr-2">
                            {row.black && row.bi !== undefined && (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetPly = row.bi! + 1;
                                  setViewPly(targetPly === moves.length ? null : targetPly);
                                }}
                                className={`w-full text-left px-1.5 py-0.5 rounded cursor-pointer ${
                                  activeMoveIndex === row.bi
                                    ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {row.black.san}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Narrated Auto-Play Replay Controls */}
              {moves.length > 0 && (
                <div className="px-2.5 py-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 bg-[var(--bg-surface)]">
                  <button
                    type="button"
                    onClick={() => {
                      if (replayWalkthrough.status === 'playing') {
                        replayWalkthrough.pause();
                      } else {
                        replayWalkthrough.play();
                      }
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded text-[11px] font-semibold bg-[var(--accent-gold-soft)] border border-[var(--accent-gold)]/70 text-[var(--accent-gold)] hover:bg-[var(--accent-gold)] hover:text-[var(--accent-gold-contrast)] transition-colors cursor-pointer"
                  >
                    {replayWalkthrough.status === 'playing' ? (
                      <>
                        <Pause className="w-3 h-3" /> Pause Replay
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" /> Narrated Replay
                      </>
                    )}
                  </button>
                  {replayWalkthrough.status !== 'idle' && (
                    <button
                      type="button"
                      onClick={() => replayWalkthrough.stop()}
                      aria-label="Stop replay"
                      title="Stop replay"
                      className="p-1.5 rounded border border-[var(--border-hairline)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)] cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {/* History Stepping Bar */}
              <div className="px-2.5 py-2 border-t border-[var(--border-hairline)] grid grid-cols-4 gap-1 bg-[var(--bg-elevated)]/40">
                <button
                  type="button"
                  onClick={() => {
                    replayWalkthrough.stop();
                    setViewPly(0);
                  }}
                  disabled={moves.length === 0 || viewPly === 0}
                  aria-label="Go to start position"
                  title="Start (Home)"
                  className="flex items-center justify-center py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    replayWalkthrough.stop();
                    setViewPly((cur) => Math.max(0, (cur === null ? moves.length : cur) - 1));
                  }}
                  disabled={moves.length === 0 || viewPly === 0}
                  aria-label="Previous move"
                  title="Previous (←)"
                  className="flex items-center justify-center py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    replayWalkthrough.stop();
                    setViewPly((cur) => {
                      if (cur === null) return null;
                      return cur + 1 >= moves.length ? null : cur + 1;
                    });
                  }}
                  disabled={moves.length === 0 || viewPly === null}
                  aria-label="Next move"
                  title="Next (→)"
                  className="flex items-center justify-center py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    replayWalkthrough.stop();
                    setViewPly(null);
                  }}
                  disabled={moves.length === 0 || viewPly === null}
                  aria-label="Go to live position"
                  title="Latest (End)"
                  className="flex items-center justify-center py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* PGN & FEN Utilities */}
              <div className="p-2.5 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => copyText('PGN', pgn)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Copy PGN
                </button>
                <button
                  type="button"
                  onClick={downloadPgnFile}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <Download className="w-3 h-3" /> Export .pgn
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <Upload className="w-3 h-3" /> Import PGN
                </button>
                <button
                  type="button"
                  onClick={() => copyText('FEN', viewPos.displayedFen)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Copy FEN
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Collapsible Right Drawer: Gemini Every-Move Commentary & Position Chat */}
        <CoachDrawer
          open={preferences.coachDrawerOpen}
          onClose={() => updatePreferences({ coachDrawerOpen: false })}
          fen={viewPos.displayedFen}
          pgnSnippet={pgn}
          mode={preferences.commentaryMode}
          onModeChange={(nextMode) => updatePreferences({ commentaryMode: nextMode })}
          autoExplain={preferences.autoExplainMoves}
          onAutoExplainChange={(next) => updatePreferences({ autoExplainMoves: next })}
          activeMove={activeMove}
          commentary={activeCommentary}
          commentaryLoading={commentaryLoading}
          commentaryError={commentaryError}
          onRetryExplain={() => {
            if (activeMove) requestExplanation(activeMove, pgn, engineInfo);
          }}
          engineEvalText={formatScore(engineInfo)}
          enginePvText={engineInfo?.pv.slice(0, 5).join(' ') ?? ''}
          onQuestionAsked={() => {
            unlockAchievement('coach_curious').catch(() => undefined);
          }}
        />
      </div>

      <PgnImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportPgn}
      />
    </div>
  );
}
