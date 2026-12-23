import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Eye,
  Ghost,
  HelpCircle,
  Lightbulb,
  Swords,
  Target,
} from 'lucide-react';
import { OPENINGS_LIBRARY } from '@/src/data/openings/openingsData';
import { applyChessMove, INITIAL_FEN } from '@/src/engines/chess/chessRules';
import { analyzeMoveAnatomy } from '@/src/engines/chess/moveAnatomy';
import { analyzeBoardVision } from '@/src/engines/chess/boardVision';
import { analyzeOpponentThreats } from '@/src/engines/chess/opponentInsights';
import type { MoveEntry, OpeningMove } from '@/src/types/domain';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { useChester, usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { ChessBoard, type BoardMoveArrow } from '@/src/components/chessboard/ChessBoard';
import { MaterialActivityBar } from '@/src/components/chessboard/MaterialActivityBar';
import { VoiceNarratorBar } from '@/src/components/voice/VoiceNarratorBar';
import { MoveExplainerCard } from '@/src/components/voice/MoveExplainerCard';
import { useNarratedWalkthrough } from '@/src/hooks/useNarratedWalkthrough';
import { playChessSound } from '@/src/utils/sound';
import { speakText } from '@/src/services/voice/speechService';

interface ReplayedOpeningStep {
  fen: string;
  move: MoveEntry | null;
  narration: string;
  focusSquare?: string;
}

export function OpeningsExplorerPage() {
  const {
    openings: progressList,
    preferences,
    updatePreferences,
    saveOpeningProgress,
    launchOpeningInPlay,
  } = useAcademy();
  const { setOpen: setChesterOpen } = useChester();

  const progressMap = useMemo(
    () => new Map(progressList.map((o) => [o.openingId, o])),
    [progressList]
  );

  const [selectedOpeningId, setSelectedOpeningId] = useState(OPENINGS_LIBRARY[0].id);
  const [selectedLineId, setSelectedLineId] = useState<'main' | string>('main');
  const [stepIndex, setStepIndex] = useState(0);

  // Interactive Predict-the-Move state
  const [predictMode, setPredictMode] = useState(false);
  const [predictHintShown, setPredictHintShown] = useState(false);
  const [predictFeedback, setPredictFeedback] = useState<{
    tone: 'success' | 'retry';
    text: string;
  } | null>(null);
  const [predictScore, setPredictScore] = useState({ correct: 0, attempts: 0 });

  const activeOpening = useMemo(
    () => OPENINGS_LIBRARY.find((o) => o.id === selectedOpeningId) ?? OPENINGS_LIBRARY[0],
    [selectedOpeningId]
  );

  const activeMoves: OpeningMove[] = useMemo(() => {
    if (selectedLineId === 'main') return activeOpening.mainLine;
    const found = activeOpening.variations.find((v) => v.id === selectedLineId);
    return found ? found.moves : activeOpening.mainLine;
  }, [activeOpening, selectedLineId]);

  const activeLineLabel = useMemo(() => {
    if (selectedLineId === 'main') return 'Main Line';
    return activeOpening.variations.find((v) => v.id === selectedLineId)?.name ?? 'Main Line';
  }, [activeOpening.variations, selectedLineId]);

  const steps = useMemo<ReplayedOpeningStep[]>(() => {
    const list: ReplayedOpeningStep[] = [
      {
        fen: INITIAL_FEN,
        move: null,
        narration: activeOpening.introNarration,
      },
    ];
    let curFen = INITIAL_FEN;
    activeMoves.forEach((m, idx) => {
      const applied = applyChessMove({ fen: curFen, san: m.san, ply: idx });
      if (applied.success && applied.moveEntry) {
        curFen = applied.nextFen;
        list.push({
          fen: curFen,
          move: applied.moveEntry,
          narration: m.narration,
          focusSquare: m.focusSquare,
        });
      }
    });
    return list;
  }, [activeMoves, activeOpening.introNarration]);

  const walkthroughSteps = useMemo(
    () =>
      steps.map((s, idx) => ({
        id: `${activeOpening.id}_${selectedLineId}_${idx}`,
        narration: s.narration,
      })),
    [activeOpening.id, selectedLineId, steps]
  );

  const walkthrough = useNarratedWalkthrough({
    steps: walkthroughSteps,
    currentIndex: stepIndex,
    onIndexChange: setStepIndex,
    voiceEnabled: preferences.voiceEnabled,
    voiceProvider: preferences.voiceProvider,
    geminiVoiceName: preferences.geminiVoiceName,
    geminiVoiceStyle: preferences.geminiVoiceStyle,
    prefetchEnabled: preferences.prefetchEnabled,
    rate: preferences.speechRate,
    volume: preferences.speechVolume,
    voiceName: preferences.preferredVoiceName,
    onStepEnter: (idx) => {
      const step = steps[idx];
      if (!step?.move) return;
      if (step.move.isCheck) playChessSound('check', preferences.soundEnabled);
      else if (step.move.captured) playChessSound('capture', preferences.soundEnabled);
      else playChessSound('move', preferences.soundEnabled);
    },
  });

  useEffect(() => {
    walkthrough.stop();
    setStepIndex(0);
    setPredictHintShown(false);
    setPredictFeedback(null);
    setPredictScore({ correct: 0, attempts: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOpening.id, selectedLineId]);

  useEffect(() => {
    setPredictHintShown(false);
    setPredictFeedback(null);
  }, [stepIndex]);

  const currentStep = steps[Math.min(stepIndex, steps.length - 1)] ?? steps[0];
  const nextStep = stepIndex < steps.length - 1 ? steps[stepIndex + 1] : null;
  const expectedMove = nextStep?.move ?? null;
  const isAwaitingPrediction = predictMode && Boolean(expectedMove);

  const moveArrow = useMemo<BoardMoveArrow | null>(() => {
    if (!currentStep.move) return null;
    const anatomy = analyzeMoveAnatomy(currentStep.move);
    return {
      from: currentStep.move.from,
      to: currentStep.move.to,
      piece: currentStep.move.piece,
      color: currentStep.move.color,
      tone: anatomy.arrowTone,
      isKnightJump: anatomy.isKnightJump,
    };
  }, [currentStep.move]);

  const chesterOpponentSummary = useMemo(
    () => analyzeOpponentThreats(currentStep.fen).summary,
    [currentStep.fen]
  );

  const chesterContext = useMemo(
    () => ({
      route: 'openings' as const,
      title: `${activeOpening.name} (${activeOpening.eco})`,
      subtitle: activeLineLabel,
      entityId: activeOpening.id,
      fen: currentStep.fen,
      lastMove: currentStep.move
        ? {
            from: currentStep.move.from,
            to: currentStep.move.to,
            san: currentStep.move.san,
            by: currentStep.move.color,
          }
        : null,
      opponentThreats: chesterOpponentSummary,
      extraNotes: `${currentStep.narration} Common trap: ${activeOpening.commonTrap}`,
      quickPrompts: [
        `What is the main plan in the ${activeOpening.name}?`,
        'What traps should I watch out for here?',
        'How should I respond on the next move?',
      ],
    }),
    [activeLineLabel, activeOpening.commonTrap, activeOpening.eco, activeOpening.id, activeOpening.name, chesterOpponentSummary, currentStep.fen, currentStep.move, currentStep.narration]
  );
  usePublishChesterContext(chesterContext);

  const boardVision = useMemo(
    () => analyzeBoardVision(currentStep.fen),
    [currentStep.fen]
  );

  const progress = progressMap.get(activeOpening.id);
  const studiedCount = OPENINGS_LIBRARY.filter((o) => progressMap.get(o.id)?.studied).length;

  const togglePredictMode = () => {
    setPredictMode((prev) => {
      const next = !prev;
      if (next) walkthrough.pause();
      return next;
    });
    setPredictHintShown(false);
    setPredictFeedback(null);
  };

  const handlePredictMoveAttempt = (
    from: string,
    to: string,
    promotion?: 'q' | 'r' | 'b' | 'n'
  ): boolean => {
    if (!expectedMove || !nextStep) return false;
    const attempt = applyChessMove({
      fen: currentStep.fen,
      from,
      to,
      promotion,
      ply: stepIndex,
    });
    if (!attempt.success || !attempt.moveEntry) {
      playChessSound('illegal', preferences.soundEnabled);
      return false;
    }

    const isExactMatch =
      attempt.moveEntry.from === expectedMove.from &&
      attempt.moveEntry.to === expectedMove.to;

    if (isExactMatch) {
      setPredictScore((prev) => ({
        correct: prev.correct + 1,
        attempts: prev.attempts + 1,
      }));
      setPredictHintShown(false);
      setStepIndex(stepIndex + 1);
      setPredictFeedback({
        tone: 'success',
        text: `Exact book move! ${expectedMove.san}.`,
      });
      if (expectedMove.isCheck) playChessSound('check', preferences.soundEnabled);
      else if (expectedMove.captured) playChessSound('capture', preferences.soundEnabled);
      else playChessSound('move', preferences.soundEnabled);

      if (preferences.voiceEnabled) {
        speakText(`Exact book move! ${nextStep.narration}`, {
          provider: preferences.voiceProvider,
          geminiVoice: preferences.geminiVoiceName,
          geminiStyle: preferences.geminiVoiceStyle,
          rate: preferences.speechRate,
          volume: preferences.speechVolume,
          voiceName: preferences.preferredVoiceName,
        }).catch(() => undefined);
      }
      return true;
    }

    setPredictScore((prev) => ({ ...prev, attempts: prev.attempts + 1 }));
    setPredictFeedback({
      tone: 'retry',
      text: `${attempt.moveEntry.san} is legal, but this line continues differently. Try again or tap Hint.`,
    });
    playChessSound('illegal', preferences.soundEnabled);
    return false;
  };

  const handleRevealMove = () => {
    if (!nextStep) return;
    setPredictHintShown(false);
    setPredictFeedback(null);
    walkthrough.jumpTo(stepIndex + 1, true);
  };

  const handleMarkStudied = async () => {
    const now = new Date().toISOString();
    await saveOpeningProgress(
      {
        id: activeOpening.id,
        openingId: activeOpening.id,
        studied: true,
        practicedCount: progress?.practicedCount ?? 0,
        studiedAt: progress?.studiedAt ?? now,
        updatedAt: now,
      },
      activeOpening.xpReward,
      activeOpening.name
    );
  };

  const handlePracticeVsStockfish = async () => {
    const now = new Date().toISOString();
    await saveOpeningProgress(
      {
        id: activeOpening.id,
        openingId: activeOpening.id,
        studied: true,
        practicedCount: (progress?.practicedCount ?? 0) + 1,
        studiedAt: progress?.studiedAt ?? now,
        updatedAt: now,
      },
      activeOpening.xpReward,
      activeOpening.name
    );
    launchOpeningInPlay({
      title: `${activeOpening.name} (${activeLineLabel})`,
      fen: steps[steps.length - 1]?.fen ?? INITIAL_FEN,
      sanMoves: activeMoves.map((m) => m.san),
      playerColor: activeOpening.colorPerspective,
    });
  };

  const predictPrompt =
    isAwaitingPrediction && expectedMove
      ? `Predict the next book move for ${expectedMove.color === 'w' ? 'White' : 'Black'} (move ${expectedMove.moveNumber}) in the ${activeOpening.name}.`
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Openings Explorer
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Learn classic repertoires with move arrows, What/Why/How explainers, Predict-the-Move drills, and Stockfish sparring.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs">
          <span className="text-[var(--text-muted)]">Studied </span>
          <span className="font-mono-tabular font-semibold text-[var(--accent-gold)]">
            {studiedCount}/{OPENINGS_LIBRARY.length}
          </span>
        </div>
      </div>

      {/* Opening Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {OPENINGS_LIBRARY.map((op) => {
          const active = op.id === activeOpening.id;
          const studied = progressMap.get(op.id)?.studied;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => {
                setSelectedOpeningId(op.id);
                setSelectedLineId('main');
              }}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer space-y-1 ${
                active
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tabular text-[var(--text-muted)]">
                <span>ECO {op.eco}</span>
                {studied && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)]" />}
              </div>
              <p className="text-xs font-semibold text-[var(--text-primary)] leading-snug line-clamp-1">
                {op.name}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] capitalize">
                Play as {op.colorPerspective === 'w' ? 'White' : 'Black'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Interactive Repertoire Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 max-w-[600px] w-full mx-auto xl:mx-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
            <div className="flex items-center gap-2">
              <Compass className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
              <span className="font-semibold text-[var(--text-primary)]">{activeOpening.name}</span>
              <span className="font-mono-tabular text-[var(--text-muted)]">· {activeOpening.eco}</span>
            </div>
            <span className="text-[var(--text-muted)]">{activeLineLabel}</span>
          </div>

          <ChessBoard
            fen={currentStep.fen}
            flipped={activeOpening.colorPerspective === 'b'}
            interactive={isAwaitingPrediction}
            allowedColor={expectedMove ? expectedMove.color : 'both'}
            boardTheme={preferences.boardTheme}
            showCoordinates={preferences.showCoordinates}
            showLegalMoves={isAwaitingPrediction && preferences.showLegalMoves}
            moveArrow={moveArrow}
            showMoveArrow={preferences.showMoveArrows}
            showGhostOrigin={preferences.showGhostPiece}
            boardVisionMap={preferences.showBoardVision ? boardVision.squares : null}
            highlights={{
              lastMove: currentStep.move
                ? { from: currentStep.move.from, to: currentStep.move.to }
                : null,
              focusSquare:
                isAwaitingPrediction && predictHintShown && expectedMove
                  ? expectedMove.from
                  : currentStep.focusSquare ?? null,
            }}
            onMoveAttempt={isAwaitingPrediction ? handlePredictMoveAttempt : undefined}
          />

          {/* Compact Visual Aid & Learning Mode Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => updatePreferences({ showMoveArrows: !preferences.showMoveArrows })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  preferences.showMoveArrows
                    ? 'border-[var(--accent-gold)]/70 bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                Arrows
              </button>

              <button
                type="button"
                onClick={() => updatePreferences({ showGhostPiece: !preferences.showGhostPiece })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  preferences.showGhostPiece
                    ? 'border-[var(--accent-gold)]/70 bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Ghost className="w-3.5 h-3.5" />
                Ghost
              </button>

              <button
                type="button"
                onClick={() => updatePreferences({ showBoardVision: !preferences.showBoardVision })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  preferences.showBoardVision
                    ? 'border-[var(--accent-gold)]/70 bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Board Vision
              </button>
            </div>

            <button
              type="button"
              onClick={togglePredictMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                predictMode
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] font-semibold'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              Predict Move
              {predictScore.attempts > 0 && (
                <span className="font-mono-tabular opacity-90">
                  {predictScore.correct}/{predictScore.attempts}
                </span>
              )}
            </button>
          </div>

          <VoiceNarratorBar
            status={walkthrough.status}
            isSpeaking={walkthrough.isSpeaking}
            isBuffering={walkthrough.isBuffering}
            isCurrentReady={walkthrough.isCurrentReady}
            error={walkthrough.error}
            activeEngine={walkthrough.activeEngine}
            narratorName="Chester"
            speechSupported={walkthrough.speechSupported}
            voiceEnabled={preferences.voiceEnabled}
            voiceProvider={preferences.voiceProvider}
            geminiVoiceName={preferences.geminiVoiceName}
            geminiVoiceStyle={preferences.geminiVoiceStyle}
            speechRate={preferences.speechRate}
            speechVolume={preferences.speechVolume}
            preferredVoiceName={preferences.preferredVoiceName}
            currentStepLabel={
              stepIndex === 0 ? 'Intro' : `Move ${stepIndex} / ${steps.length - 1}`
            }
            canStepPrev={stepIndex > 0}
            canStepNext={stepIndex < steps.length - 1}
            onPlay={() => {
              if (predictMode) setPredictMode(false);
              walkthrough.play();
            }}
            onPause={walkthrough.pause}
            onStop={walkthrough.stop}
            onRetry={walkthrough.retry}
            onAskChester={() => setChesterOpen(true)}
            onPrev={() => walkthrough.jumpTo(stepIndex - 1)}
            onNext={() => walkthrough.jumpTo(stepIndex + 1)}
            onSpeakCurrent={walkthrough.speakCurrent}
            onToggleVoice={() => updatePreferences({ voiceEnabled: !preferences.voiceEnabled })}
            onRateChange={(rate) => updatePreferences({ speechRate: rate })}
            onGeminiVoiceChange={(geminiVoiceName) => updatePreferences({ geminiVoiceName })}
          />

          <MaterialActivityBar fen={currentStep.fen} boardVision={boardVision} />
        </div>

        <div className="xl:col-span-5 space-y-4">
          {/* Header Actions & Variations */}
          <div className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-[var(--accent-gold)] font-medium">
                {activeOpening.family} · +{activeOpening.xpReward} XP
              </p>
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {activeOpening.name}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">{activeOpening.tagline}</p>
            </div>

            {activeOpening.variations.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedLineId('main')}
                  className={`px-2.5 py-1 rounded text-xs border cursor-pointer ${
                    selectedLineId === 'main'
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  Main Line
                </button>
                {activeOpening.variations.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedLineId(v.id)}
                    className={`px-2.5 py-1 rounded text-xs border cursor-pointer ${
                      selectedLineId === v.id
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePracticeVsStockfish}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" /> Practice vs Stockfish
              </button>
              <button
                type="button"
                onClick={handleMarkStudied}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium border cursor-pointer ${
                  progress?.studied
                    ? 'border-[var(--status-success)] bg-[var(--status-success-soft)] text-[var(--status-success)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {progress?.studied ? 'Studied' : 'Mark Studied'}
              </button>
            </div>
          </div>

          <MoveExplainerCard
            move={currentStep.move}
            narration={currentStep.narration}
            introLabel="Opening Overview"
            predictPrompt={predictPrompt}
          />

          {(predictMode || predictFeedback) && (
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5 text-xs">
              {predictFeedback && (
                <p
                  className={
                    predictFeedback.tone === 'success'
                      ? 'text-[var(--status-success)] font-medium'
                      : 'text-[var(--accent-gold)]'
                  }
                >
                  {predictFeedback.text}
                </p>
              )}

              {isAwaitingPrediction && expectedMove ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">
                    Book Score:{' '}
                    <strong className="font-mono-tabular text-[var(--text-primary)]">
                      {predictScore.correct}/{predictScore.attempts}
                    </strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPredictHintShown(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-[var(--text-primary)] cursor-pointer"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
                      {predictHintShown ? `From ${expectedMove.from}` : 'Hint'}
                    </button>
                    <button
                      type="button"
                      onClick={handleRevealMove}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-[var(--text-primary)] cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      Show Move
                    </button>
                  </div>
                </div>
              ) : (
                predictMode && (
                  <p className="text-[var(--text-secondary)]">
                    Line completed! Score:{' '}
                    <strong className="font-mono-tabular text-[var(--accent-gold)]">
                      {predictScore.correct}/{predictScore.attempts}
                    </strong>
                  </p>
                )
              )}
            </div>
          )}

          {/* Key Ideas & Common Trap */}
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3 text-xs">
            <div className="space-y-1.5">
              <h3 className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Key Plans
              </h3>
              <ul className="space-y-1 text-[var(--text-secondary)] leading-relaxed">
                {activeOpening.keyIdeas.map((idea) => (
                  <li key={idea} className="flex items-start gap-2">
                    <span className="text-[var(--accent-gold)]">•</span>
                    <span>{idea}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2.5 border-t border-[var(--border-hairline)] flex items-start gap-2 text-[var(--text-secondary)]">
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong className="text-[var(--text-primary)]">Watch out:</strong> {activeOpening.commonTrap}
              </p>
            </div>
          </div>

          {/* Clickable Line Moves */}
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="flex flex-wrap gap-1.5 font-mono-tabular text-xs">
              <button
                type="button"
                onClick={() => walkthrough.jumpTo(0, true)}
                className={`px-2 py-1 rounded cursor-pointer ${
                  stepIndex === 0
                    ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                Start
              </button>
              {steps.slice(1).map((s, idx) => (
                <button
                  key={`${s.move?.san}_${idx}`}
                  type="button"
                  onClick={() => walkthrough.jumpTo(idx + 1, true)}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    stepIndex === idx + 1
                      ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {s.move?.color === 'w' ? `${s.move.moveNumber}.` : ''}
                  {s.move?.san}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
