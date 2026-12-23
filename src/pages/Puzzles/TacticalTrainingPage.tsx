import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Ghost,
  HelpCircle,
  Loader2,
  MoveRight,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipForward,
  Sparkles,
  Square,
  Target,
  Volume2,
  XCircle,
} from 'lucide-react';
import { PUZZLE_THEME_LABELS, TACTICAL_PUZZLES } from '@/src/data/puzzles/tacticalPuzzles';
import { applyChessMove, PIECE_NAMES } from '@/src/engines/chess/chessRules';
import { analyzeBoardVision } from '@/src/engines/chess/boardVision';
import { analyzeOpponentThreats } from '@/src/engines/chess/opponentInsights';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { useChester, usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { ChessBoard, type BoardMoveArrow } from '@/src/components/chessboard/ChessBoard';
import { VoicePickerPopover } from '@/src/components/voice/VoicePickerPopover';
import {
  enqueueGeminiPrefetchBatch,
  isSpeechPaused,
  pauseSpeech,
  resumeSpeech,
  speakText,
  stopSpeech,
} from '@/src/services/voice/speechService';
import { playChessSound } from '@/src/utils/sound';
import type { MoveEntry, PuzzleDefinition, PuzzleTheme } from '@/src/types/domain';

type PuzzleStatus = 'solving' | 'opponent_reply' | 'solved' | 'wrong';

const THEME_FILTERS: Array<{ id: 'all' | PuzzleTheme; label: string }> = [
  { id: 'all', label: 'All Motifs' },
  { id: 'mate_in_1', label: PUZZLE_THEME_LABELS.mate_in_1 },
  { id: 'mate_in_2', label: PUZZLE_THEME_LABELS.mate_in_2 },
  { id: 'fork', label: PUZZLE_THEME_LABELS.fork },
  { id: 'pin', label: PUZZLE_THEME_LABELS.pin },
  { id: 'skewer', label: PUZZLE_THEME_LABELS.skewer },
  { id: 'back_rank', label: PUZZLE_THEME_LABELS.back_rank },
  { id: 'discovered_attack', label: PUZZLE_THEME_LABELS.discovered_attack },
  { id: 'hanging_piece', label: PUZZLE_THEME_LABELS.hanging_piece },
];

export function TacticalTrainingPage() {
  const { puzzles: progressList, preferences, updatePreferences, savePuzzleProgress } = useAcademy();
  const { setOpen: setChesterOpen, openWithPrompt } = useChester();

  const progressMap = useMemo(
    () => new Map(progressList.map((p) => [p.puzzleId, p])),
    [progressList]
  );

  const [themeFilter, setThemeFilter] = useState<'all' | PuzzleTheme>('all');
  const [selectedId, setSelectedId] = useState<string>(TACTICAL_PUZZLES[0].id);

  const filteredPuzzles = useMemo(() => {
    if (themeFilter === 'all') return TACTICAL_PUZZLES;
    return TACTICAL_PUZZLES.filter((p) => p.theme === themeFilter);
  }, [themeFilter]);

  const activePuzzle: PuzzleDefinition = useMemo(
    () =>
      filteredPuzzles.find((p) => p.id === selectedId) ??
      filteredPuzzles[0] ??
      TACTICAL_PUZZLES[0],
    [filteredPuzzles, selectedId]
  );

  const nextPuzzle: PuzzleDefinition | null = useMemo(() => {
    if (filteredPuzzles.length < 2) return null;
    const idx = filteredPuzzles.findIndex((p) => p.id === activePuzzle.id);
    return filteredPuzzles[(idx + 1) % filteredPuzzles.length] ?? null;
  }, [filteredPuzzles, activePuzzle.id]);

  const [currentFen, setCurrentFen] = useState<string>(activePuzzle.fen);
  const [solutionStep, setSolutionStep] = useState<number>(0);
  const [status, setStatus] = useState<PuzzleStatus>('solving');
  const [feedback, setFeedback] = useState<string>('');
  const [lastMoveEntry, setLastMoveEntry] = useState<MoveEntry | null>(null);
  const [lastMoveBy, setLastMoveBy] = useState<'player' | 'opponent' | null>(null);
  const [opponentReplyNote, setOpponentReplyNote] = useState<string>('');
  const [showHint, setShowHint] = useState<boolean>(false);
  const [attemptsThisRun, setAttemptsThisRun] = useState<number>(0);
  const [hintsThisRun, setHintsThisRun] = useState<number>(0);

  // Instant voice playback state
  const [activeVoiceLabel, setActiveVoiceLabel] = useState<string | null>(null);
  const [isVoiceBuffering, setIsVoiceBuffering] = useState<boolean>(false);
  const [isVoicePaused, setIsVoicePaused] = useState<boolean>(false);
  const [hintPrewarmed, setHintPrewarmed] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const lastSpokenRef = useRef<{ text: string; label: string } | null>(null);

  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const playerColor = activePuzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const opponentColor = playerColor === 'w' ? 'b' : 'w';

  const boardVision = useMemo(
    () => (preferences.showBoardVision ? analyzeBoardVision(currentFen) : null),
    [currentFen, preferences.showBoardVision]
  );

  const opponentInsights = useMemo(
    () => analyzeOpponentThreats(currentFen, opponentColor),
    [currentFen, opponentColor]
  );

  const moveArrow: BoardMoveArrow | null = useMemo(() => {
    if (!lastMoveEntry) return null;
    const tone: BoardMoveArrow['tone'] = lastMoveEntry.isCheck
      ? 'check'
      : lastMoveEntry.captured
        ? 'capture'
        : 'standard';
    return {
      from: lastMoveEntry.from,
      to: lastMoveEntry.to,
      piece: lastMoveEntry.piece,
      color: lastMoveEntry.color,
      tone,
      isKnightJump: lastMoveEntry.piece === 'n',
    };
  }, [lastMoveEntry]);

  const stopExplainer = useCallback(() => {
    stopSpeech();
    setActiveVoiceLabel(null);
    setIsVoiceBuffering(false);
    setIsVoicePaused(false);
    setVoiceError(null);
  }, []);

  const speakExplainer = useCallback(
    (text: string, label: string, force = false) => {
      if (!force && !preferences.voiceEnabled) return;
      lastSpokenRef.current = { text, label };
      setVoiceError(null);
      setActiveVoiceLabel(label);
      setIsVoicePaused(false);
      speakText(text, {
        provider: preferences.voiceProvider,
        geminiVoice: preferences.geminiVoiceName,
        geminiStyle: preferences.geminiVoiceStyle,
        rate: preferences.speechRate,
        volume: preferences.speechVolume,
        voiceName: preferences.preferredVoiceName,
        onBufferingChange: (buffering) => setIsVoiceBuffering(buffering),
        onStart: () => {
          setActiveVoiceLabel(label);
          setIsVoicePaused(false);
          setVoiceError(null);
        },
        onEnd: () => {
          setActiveVoiceLabel((curr) => (curr === label ? null : curr));
          setIsVoicePaused(false);
          setIsVoiceBuffering(false);
        },
        onError: (msg) => {
          setVoiceError(msg);
          setActiveVoiceLabel(null);
          setIsVoiceBuffering(false);
          setIsVoicePaused(false);
        },
      }).catch(() => {
        setActiveVoiceLabel(null);
        setIsVoicePaused(false);
        setIsVoiceBuffering(false);
      });
    },
    [
      preferences.geminiVoiceName,
      preferences.geminiVoiceStyle,
      preferences.preferredVoiceName,
      preferences.speechRate,
      preferences.speechVolume,
      preferences.voiceEnabled,
      preferences.voiceProvider,
    ]
  );

  const togglePauseExplainer = useCallback(() => {
    if (!activeVoiceLabel) return;
    if (isSpeechPaused()) {
      resumeSpeech();
      setIsVoicePaused(false);
    } else {
      pauseSpeech();
      setIsVoicePaused(true);
    }
  }, [activeVoiceLabel]);

  const resetToPuzzle = useCallback(
    (puzzle: PuzzleDefinition) => {
      if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
      stopExplainer();
      setCurrentFen(puzzle.fen);
      setSolutionStep(0);
      setStatus('solving');
      setFeedback('');
      setLastMoveEntry(null);
      setLastMoveBy(null);
      setOpponentReplyNote('');
      setShowHint(false);
      setAttemptsThisRun(0);
      setHintsThisRun(0);
    },
    [stopExplainer]
  );

  useEffect(() => {
    resetToPuzzle(activePuzzle);
    return () => {
      if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    };
  }, [activePuzzle, resetToPuzzle]);

  // Pre-warm Gemini AI voice clips locally into IndexedDB + RAM so Play Hint / Explanation starts instantly
  useEffect(() => {
    if (preferences.voiceProvider !== 'gemini') {
      setHintPrewarmed(true);
      return;
    }
    let cancelled = false;
    setHintPrewarmed(false);

    const threatSummary = analyzeOpponentThreats(
      activePuzzle.fen,
      activePuzzle.fen.split(' ')[1] === 'b' ? 'w' : 'b'
    ).summary;

    const batch = [
      activePuzzle.hint,
      `Brilliant! ${activePuzzle.explanation}`,
      activePuzzle.explanation,
      threatSummary,
    ];
    if (nextPuzzle) batch.push(nextPuzzle.hint);

    enqueueGeminiPrefetchBatch(batch, {
      provider: preferences.voiceProvider,
      geminiVoice: preferences.geminiVoiceName,
      geminiStyle: preferences.geminiVoiceStyle,
      highPriorityFirst: true,
      onItemReady: (text) => {
        if (!cancelled && text === activePuzzle.hint) {
          setHintPrewarmed(true);
        }
      },
    });

    return () => {
      cancelled = true;
    };
  }, [
    activePuzzle.id,
    activePuzzle.fen,
    activePuzzle.hint,
    activePuzzle.explanation,
    nextPuzzle,
    preferences.voiceProvider,
    preferences.geminiVoiceName,
    preferences.geminiVoiceStyle,
  ]);

  // Publish live puzzle state & opponent threats to global Chester assistant
  const chesterContext = useMemo(
    () => ({
      route: 'puzzles' as const,
      title: activePuzzle.title,
      subtitle: `${PUZZLE_THEME_LABELS[activePuzzle.theme]} · ${activePuzzle.rating}`,
      entityId: activePuzzle.id,
      fen: currentFen,
      lastMove: lastMoveEntry
        ? {
            from: lastMoveEntry.from,
            to: lastMoveEntry.to,
            san: lastMoveEntry.san,
            by: lastMoveBy ?? lastMoveEntry.color,
          }
        : null,
      opponentThreats: opponentInsights.summary,
      puzzleState: {
        theme: PUZZLE_THEME_LABELS[activePuzzle.theme],
        prompt: activePuzzle.prompt,
        hint: activePuzzle.hint,
        solved: status === 'solved',
        solutionSan: activePuzzle.solutionSan,
      },
      extraNotes: opponentReplyNote || undefined,
      quickPrompts:
        status === 'solved'
          ? [
              'Why did this winning sequence work?',
              'How could my opponent have avoided this tactic?',
              `Give me another tip for spotting ${PUZZLE_THEME_LABELS[activePuzzle.theme]}`,
            ]
          : [
              'Give me a gentle hint without spoiling the move',
              'What is my opponent threatening right now?',
              `What should I look for in a ${PUZZLE_THEME_LABELS[activePuzzle.theme]} tactic?`,
            ],
    }),
    [
      activePuzzle,
      currentFen,
      lastMoveEntry,
      lastMoveBy,
      opponentInsights.summary,
      opponentReplyNote,
      status,
    ]
  );
  usePublishChesterContext(chesterContext);

  const solvedCount = useMemo(
    () => TACTICAL_PUZZLES.filter((p) => progressMap.get(p.id)?.solved).length,
    [progressMap]
  );

  const estimatedRating = useMemo(() => {
    const solved = TACTICAL_PUZZLES.filter((p) => progressMap.get(p.id)?.solved);
    if (solved.length === 0) return 800;
    const avg = solved.reduce((sum, p) => sum + p.rating, 0) / solved.length;
    return Math.round(avg + solved.length * 18);
  }, [progressMap]);

  const handleMoveAttempt = (
    from: string,
    to: string,
    promotion?: 'q' | 'r' | 'b' | 'n'
  ): boolean => {
    if (status !== 'solving') return false;

    const applied = applyChessMove({
      fen: currentFen,
      from,
      to,
      promotion,
      ply: solutionStep,
    });

    if (!applied.success || !applied.moveEntry) {
      playChessSound('illegal', preferences.soundEnabled);
      return false;
    }

    const expectedSan = activePuzzle.solutionSan[solutionStep];
    const normalize = (san: string) => san.replace(/[+#!?]+$/g, '');
    const isMatch =
      applied.moveEntry.san === expectedSan ||
      normalize(applied.moveEntry.san) === normalize(expectedSan);

    const nextAttempts = attemptsThisRun + 1;
    setAttemptsThisRun(nextAttempts);

    if (!isMatch) {
      playChessSound('illegal', preferences.soundEnabled);
      setStatus('wrong');
      setFeedback(`Not quite (${applied.moveEntry.san}). Look for a more forcing move or play the hint.`);
      speakExplainer('Not quite. Try looking for a stronger forcing move.', 'Feedback');

      const existing = progressMap.get(activePuzzle.id);
      savePuzzleProgress(
        {
          id: activePuzzle.id,
          puzzleId: activePuzzle.id,
          solved: Boolean(existing?.solved),
          attempts: (existing?.attempts ?? 0) + 1,
          hintsUsed: (existing?.hintsUsed ?? 0) + hintsThisRun,
          bestAttemptCorrect: Boolean(existing?.bestAttemptCorrect),
          solvedAt: existing?.solvedAt,
          updatedAt: new Date().toISOString(),
        },
        activePuzzle.xpReward,
        activePuzzle.title
      ).catch(() => undefined);

      replyTimerRef.current = setTimeout(() => {
        setStatus('solving');
      }, 950);
      return false;
    }

    // Correct player move!
    setCurrentFen(applied.nextFen);
    setLastMoveEntry(applied.moveEntry);
    setLastMoveBy('player');

    if (applied.moveEntry.isCheckmate) playChessSound('win', preferences.soundEnabled);
    else if (applied.moveEntry.isCheck) playChessSound('check', preferences.soundEnabled);
    else if (applied.moveEntry.captured) playChessSound('capture', preferences.soundEnabled);
    else playChessSound('move', preferences.soundEnabled);

    const nextIndex = solutionStep + 1;

    // Complete puzzle immediately if no more moves in the line
    if (nextIndex >= activePuzzle.solutionSan.length) {
      setSolutionStep(nextIndex);
      setStatus('solved');
      setFeedback(activePuzzle.explanation);
      playChessSound('success', preferences.soundEnabled);
      speakExplainer(`Brilliant! ${activePuzzle.explanation}`, 'Explanation');

      const existing = progressMap.get(activePuzzle.id);
      const now = new Date().toISOString();
      savePuzzleProgress(
        {
          id: activePuzzle.id,
          puzzleId: activePuzzle.id,
          solved: true,
          attempts: (existing?.attempts ?? 0) + 1,
          hintsUsed: (existing?.hintsUsed ?? 0) + hintsThisRun,
          bestAttemptCorrect: Boolean(existing?.bestAttemptCorrect || nextAttempts === 1),
          solvedAt: existing?.solvedAt ?? now,
          updatedAt: now,
        },
        activePuzzle.xpReward,
        activePuzzle.title
      ).catch(() => undefined);
      return true;
    }

    // Otherwise auto-play opponent's scripted reply with full visual arrow & ghost piece
    const oppLabel = opponentColor === 'w' ? 'White' : 'Black';
    setStatus('opponent_reply');
    setFeedback(`Good move (${applied.moveEntry.san})! Watching ${oppLabel}’s reply…`);
    setSolutionStep(nextIndex);

    const oppSan = activePuzzle.solutionSan[nextIndex];
    replyTimerRef.current = setTimeout(() => {
      const oppMove = applyChessMove({
        fen: applied.nextFen,
        san: oppSan,
        ply: nextIndex,
      });
      if (oppMove.success && oppMove.moveEntry) {
        const moved = oppMove.moveEntry;
        const pieceName = PIECE_NAMES[moved.piece] ?? 'piece';
        const capDetail = moved.captured
          ? ` capturing your ${PIECE_NAMES[moved.captured] ?? 'piece'}`
          : '';
        const replyLine = `${oppLabel} moved ${pieceName} from ${moved.from} to ${moved.to}${capDetail} (${moved.san}).`;
        const followUpInsights = analyzeOpponentThreats(oppMove.nextFen, opponentColor);

        setCurrentFen(oppMove.nextFen);
        setLastMoveEntry(moved);
        setLastMoveBy('opponent');
        setOpponentReplyNote(`${replyLine} ${followUpInsights.summary}`);
        if (moved.isCheck) playChessSound('check', preferences.soundEnabled);
        else if (moved.captured) playChessSound('capture', preferences.soundEnabled);
        else playChessSound('move', preferences.soundEnabled);
        setSolutionStep(nextIndex + 1);
        setStatus('solving');
        setFeedback(`${replyLine} Find the winning follow-up!`);
        speakExplainer(`${replyLine} Find the winning follow-up!`, 'Opponent Move');
      } else {
        setStatus('solved');
        setFeedback(activePuzzle.explanation);
      }
    }, 760);

    return true;
  };

  const handleNextPuzzle = () => {
    if (nextPuzzle) setSelectedId(nextPuzzle.id);
  };

  const handleRandomMix = () => {
    const unsolved = TACTICAL_PUZZLES.filter((p) => !progressMap.get(p.id)?.solved && p.id !== activePuzzle.id);
    const pool = unsolved.length > 0 ? unsolved : TACTICAL_PUZZLES.filter((p) => p.id !== activePuzzle.id);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? TACTICAL_PUZZLES[0];
    setThemeFilter('all');
    setSelectedId(pick.id);
  };

  const handlePlayHint = () => {
    setShowHint(true);
    setHintsThisRun((h) => h + 1);
    speakExplainer(activePuzzle.hint, 'Hint', true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Tactical Training
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Track opponent moves with live arrows, analyze real threats, and play pre-warmed Gemini AI hints instantly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <span className="text-[var(--text-muted)]">Solved </span>
            <span className="font-mono-tabular font-semibold text-[var(--status-success)]">
              {solvedCount}/{TACTICAL_PUZZLES.length}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <span className="text-[var(--text-muted)]">Tactics Rating </span>
            <span className="font-mono-tabular font-semibold text-[var(--accent-gold)]">
              {estimatedRating}
            </span>
          </div>
          <button
            type="button"
            onClick={handleRandomMix}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" /> Daily Mix
          </button>
        </div>
      </div>

      {/* Motif Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {THEME_FILTERS.map((tf) => (
          <button
            key={tf.id}
            type="button"
            onClick={() => setThemeFilter(tf.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
              themeFilter === tf.id
                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {/* Main Solving Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 max-w-[580px] w-full mx-auto xl:mx-0 space-y-3">
          <ChessBoard
            fen={currentFen}
            flipped={playerColor === 'b'}
            interactive={status === 'solving'}
            allowedColor={playerColor}
            boardTheme={preferences.boardTheme}
            showCoordinates={preferences.showCoordinates}
            showLegalMoves={preferences.showLegalMoves}
            highlights={{ lastMove: lastMoveEntry ? { from: lastMoveEntry.from, to: lastMoveEntry.to } : null }}
            moveArrow={moveArrow}
            showMoveArrow={preferences.showMoveArrows}
            showGhostOrigin={preferences.showGhostPiece}
            boardVisionMap={boardVision ? boardVision.squares : null}
            onMoveAttempt={handleMoveAttempt}
          />

          {/* Compact Visual Aid & Voice Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => updatePreferences({ showMoveArrows: !preferences.showMoveArrows })}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                  preferences.showMoveArrows
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <MoveRight className="w-3 h-3" /> Arrows
              </button>
              <button
                type="button"
                onClick={() => updatePreferences({ showGhostPiece: !preferences.showGhostPiece })}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                  preferences.showGhostPiece
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Ghost className="w-3 h-3" /> Ghost
              </button>
              <button
                type="button"
                onClick={() => updatePreferences({ showBoardVision: !preferences.showBoardVision })}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                  preferences.showBoardVision
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eye className="w-3 h-3" /> Vision
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <VoicePickerPopover
                value={preferences.geminiVoiceName}
                onChange={(voiceId) => updatePreferences({ geminiVoiceName: voiceId })}
                stylePreset={preferences.geminiVoiceStyle}
                speechRate={preferences.speechRate}
                speechVolume={preferences.speechVolume}
                preferredBrowserVoice={preferences.preferredVoiceName}
              />
              <button
                type="button"
                onClick={() => setChesterOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[var(--accent-gold)]/70 text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3" /> Ask Chester
              </button>
            </div>
          </div>

          {/* Opponent Move & Real Possibilities Card */}
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0" />
                <span>Opponent View ({opponentInsights.sideLabel})</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  speakExplainer(
                    opponentReplyNote || opponentInsights.summary,
                    'Opponent Threats',
                    true
                  )
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)] cursor-pointer"
              >
                <Volume2 className="w-3 h-3" /> Hear Threats
              </button>
            </div>

            {lastMoveEntry && lastMoveBy === 'opponent' && (
              <p className="text-[var(--text-primary)] leading-relaxed">
                <strong>Last opponent move:</strong>{' '}
                {PIECE_NAMES[lastMoveEntry.piece]} from{' '}
                <span className="font-mono-tabular font-semibold">{lastMoveEntry.from}</span> to{' '}
                <span className="font-mono-tabular font-semibold">{lastMoveEntry.to}</span>{' '}
                (<span className="font-mono-tabular">{lastMoveEntry.san}</span>).
              </p>
            )}

            <p className="text-[var(--text-secondary)] leading-relaxed">{opponentInsights.summary}</p>

            {(opponentInsights.checksAvailable.length > 0 ||
              opponentInsights.capturesAvailable.length > 0) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
                {opponentInsights.checksAvailable.length > 0 && (
                  <span>
                    Checks:{' '}
                    <strong className="font-mono-tabular text-[var(--text-primary)]">
                      {opponentInsights.checksAvailable.slice(0, 3).join(', ')}
                    </strong>
                  </span>
                )}
                {opponentInsights.capturesAvailable.length > 0 && (
                  <span>
                    Captures:{' '}
                    <strong className="font-mono-tabular text-[var(--text-primary)]">
                      {opponentInsights.capturesAvailable.slice(0, 3).join(', ')}
                    </strong>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 space-y-4">
          {/* Active Puzzle Card */}
          <div className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[var(--accent-gold)] font-medium">
                  {PUZZLE_THEME_LABELS[activePuzzle.theme]} · {activePuzzle.difficulty} · +{activePuzzle.xpReward} XP
                </p>
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] mt-0.5">
                  {activePuzzle.title}
                </h2>
              </div>
              <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                {activePuzzle.rating}
              </span>
            </div>

            <p className="text-sm text-[var(--text-primary)] leading-relaxed">
              {activePuzzle.prompt}
            </p>

            {/* Primary Puzzle Action Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handlePlayHint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
                {hintPrewarmed ? 'Play Hint' : 'Show Hint'}
              </button>
              <button
                type="button"
                onClick={() =>
                  openWithPrompt(
                    `I am working on "${activePuzzle.title}" (${PUZZLE_THEME_LABELS[activePuzzle.theme]}). Give me a gentle hint without spoiling the exact move.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--accent-gold)]/60 bg-[var(--accent-gold-soft)]/50 text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Chester Hint
              </button>
              <button
                type="button"
                onClick={() => resetToPuzzle(activePuzzle)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry
              </button>
              <button
                type="button"
                onClick={handleNextPuzzle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" /> Next Puzzle
              </button>
            </div>

            {/* Instant Pause / Resume / Stop Explainer Bar */}
            {activeVoiceLabel && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[var(--accent-gold)]/55 bg-[var(--bg-elevated)] text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {isVoiceBuffering ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-gold)] shrink-0" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0" />
                  )}
                  <span className="truncate text-[var(--text-primary)] font-medium">
                    {isVoiceBuffering
                      ? `Preparing ${activeVoiceLabel}…`
                      : isVoicePaused
                        ? `${activeVoiceLabel} paused`
                        : `Speaking ${activeVoiceLabel} (${preferences.geminiVoiceName})`}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={togglePauseExplainer}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] font-medium hover:border-[var(--accent-gold)] cursor-pointer"
                  >
                    {isVoicePaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    {isVoicePaused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={stopExplainer}
                    aria-label="Stop explainer voice"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Square className="w-3 h-3" /> Stop
                  </button>
                </div>
              </div>
            )}

            {/* Inline strict-Gemini voice retry prompt */}
            {voiceError && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)]/50 text-[11px] text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0" />
                  <span className="truncate">{voiceError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const last = lastSpokenRef.current;
                    if (last) speakExplainer(last.text, last.label, true);
                    else handlePlayHint();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--accent-gold)] font-semibold hover:bg-[var(--accent-gold-soft)] cursor-pointer shrink-0"
                >
                  <RotateCw className="w-3 h-3" /> Retry
                </button>
              </div>
            )}

            {showHint && (
              <div className="p-3 rounded-md border border-[var(--accent-gold)]/40 bg-[var(--accent-gold-soft)] text-xs text-[var(--text-primary)] leading-relaxed flex items-start justify-between gap-2">
                <p>
                  <strong>Hint:</strong> {activePuzzle.hint}
                </p>
                <button
                  type="button"
                  onClick={() => speakExplainer(activePuzzle.hint, 'Hint', true)}
                  aria-label="Replay hint voice"
                  className="p-1 rounded border border-[var(--accent-gold)]/50 hover:bg-[var(--bg-elevated)] shrink-0 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
                </button>
              </div>
            )}

            {feedback && (
              <div
                className={`p-3.5 rounded-md border text-xs leading-relaxed flex items-start gap-2.5 ${
                  status === 'solved'
                    ? 'border-[var(--status-success)] bg-[var(--status-success-soft)] text-[var(--text-primary)]'
                    : status === 'wrong'
                      ? 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {status === 'solved' ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--status-success)] shrink-0 mt-0.5" />
                ) : status === 'wrong' ? (
                  <XCircle className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
                ) : (
                  <Target className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" />
                )}
                <div className="flex-1 space-y-2">
                  <p>{feedback}</p>
                  {status === 'solved' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => speakExplainer(activePuzzle.explanation, 'Explanation', true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] font-medium cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-[var(--accent-gold)]" /> Play Explanation
                      </button>
                      <button
                        type="button"
                        onClick={handleNextPuzzle}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] text-[11px] font-semibold cursor-pointer"
                      >
                        Next Puzzle <SkipForward className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Puzzle Library List */}
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
              <h3 className="font-semibold text-[var(--text-primary)]">Puzzle Queue</h3>
              <span className="font-mono-tabular text-[var(--text-muted)]">{filteredPuzzles.length}</span>
            </div>
            <div className="max-h-[300px] overflow-y-auto academy-scroll divide-y divide-[var(--border-hairline)]">
              {filteredPuzzles.map((pz) => {
                const done = progressMap.get(pz.id)?.solved;
                const active = pz.id === activePuzzle.id;
                return (
                  <button
                    key={pz.id}
                    type="button"
                    onClick={() => setSelectedId(pz.id)}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                      active ? 'bg-[var(--accent-gold-soft)]' : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`truncate ${active ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>
                        {pz.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {PUZZLE_THEME_LABELS[pz.theme]} · {pz.rating}
                      </p>
                    </div>
                    {done && <CheckCircle2 className="w-4 h-4 text-[var(--status-success)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
