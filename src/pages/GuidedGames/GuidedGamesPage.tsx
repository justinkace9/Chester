import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Eye,
  Ghost,
  HelpCircle,
  Lightbulb,
  Target,
} from 'lucide-react';
import { GUIDED_CLASSIC_GAMES } from '@/src/data/guidedGames/classicGames';
import { applyChessMove, INITIAL_FEN } from '@/src/engines/chess/chessRules';
import { analyzeMoveAnatomy } from '@/src/engines/chess/moveAnatomy';
import { analyzeBoardVision } from '@/src/engines/chess/boardVision';
import { analyzeOpponentThreats } from '@/src/engines/chess/opponentInsights';
import type { MoveEntry } from '@/src/types/domain';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { useChester, usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { ChessBoard, type BoardMoveArrow } from '@/src/components/chessboard/ChessBoard';
import { MaterialActivityBar } from '@/src/components/chessboard/MaterialActivityBar';
import { VoiceNarratorBar } from '@/src/components/voice/VoiceNarratorBar';
import { MoveExplainerCard } from '@/src/components/voice/MoveExplainerCard';
import { useNarratedWalkthrough } from '@/src/hooks/useNarratedWalkthrough';
import { playChessSound } from '@/src/utils/sound';
import { speakText } from '@/src/services/voice/speechService';

interface ReplayedStep {
  fen: string;
  move: MoveEntry | null;
  narration: string;
  focusSquare?: string;
}

export function GuidedGamesPage() {
  const { preferences, updatePreferences } = useAcademy();
  const { setOpen: setChesterOpen } = useChester();
  const [selectedGameId, setSelectedGameId] = useState(GUIDED_CLASSIC_GAMES[0].id);
  const [stepIndex, setStepIndex] = useState(0);

  // Interactive Predict-the-Move state
  const [predictMode, setPredictMode] = useState(false);
  const [predictHintShown, setPredictHintShown] = useState(false);
  const [predictFeedback, setPredictFeedback] = useState<{
    tone: 'success' | 'retry';
    text: string;
  } | null>(null);
  const [predictScore, setPredictScore] = useState({ correct: 0, attempts: 0 });

  const activeGame = useMemo(
    () => GUIDED_CLASSIC_GAMES.find((g) => g.id === selectedGameId) ?? GUIDED_CLASSIC_GAMES[0],
    [selectedGameId]
  );

  // Build authoritative chess.js snapshots for every move in the selected classic game
  const steps = useMemo<ReplayedStep[]>(() => {
    const startFen = activeGame.initialFen || INITIAL_FEN;
    const list: ReplayedStep[] = [
      {
        fen: startFen,
        move: null,
        narration: activeGame.introNarration,
      },
    ];

    let curFen = startFen;
    activeGame.moves.forEach((gm, idx) => {
      const applied = applyChessMove({ fen: curFen, san: gm.san, ply: idx });
      if (applied.success && applied.moveEntry) {
        curFen = applied.nextFen;
        list.push({
          fen: curFen,
          move: applied.moveEntry,
          narration: gm.narration,
          focusSquare: gm.focusSquare,
        });
      }
    });

    return list;
  }, [activeGame]);

  const walkthroughSteps = useMemo(
    () => steps.map((s, idx) => ({ id: `${activeGame.id}_${idx}`, narration: s.narration })),
    [activeGame.id, steps]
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
      if (step.move.isCheckmate) playChessSound('win', preferences.soundEnabled);
      else if (step.move.isCheck) playChessSound('check', preferences.soundEnabled);
      else if (step.move.captured) playChessSound('capture', preferences.soundEnabled);
      else playChessSound('move', preferences.soundEnabled);
    },
  });

  // Reset cursor and stop audio whenever switching games
  useEffect(() => {
    walkthrough.stop();
    setStepIndex(0);
    setPredictHintShown(false);
    setPredictFeedback(null);
    setPredictScore({ correct: 0, attempts: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGame.id]);

  // Clear hint/feedback when stepping manually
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

  const boardVision = useMemo(
    () => analyzeBoardVision(currentStep.fen),
    [currentStep.fen]
  );

  const chesterOpponentSummary = useMemo(
    () => analyzeOpponentThreats(currentStep.fen).summary,
    [currentStep.fen]
  );

  const chesterContext = useMemo(
    () => ({
      route: 'guided' as const,
      title: activeGame.title,
      subtitle: `${activeGame.players} (${activeGame.year})`,
      entityId: activeGame.id,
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
      extraNotes: currentStep.narration,
      quickPrompts: [
        'Explain why this move was so strong',
        'What was the opponent threatening here?',
        'What beginner lesson should I take from this game?',
      ],
    }),
    [activeGame.id, activeGame.players, activeGame.title, activeGame.year, chesterOpponentSummary, currentStep.fen, currentStep.move, currentStep.narration]
  );
  usePublishChesterContext(chesterContext);

  const pairedMoves = useMemo(() => {
    const pairs: Array<{ moveNumber: number; whiteIdx: number; blackIdx?: number }> = [];
    for (let i = 1; i < steps.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor((i - 1) / 2) + 1,
        whiteIdx: i,
        blackIdx: i + 1 < steps.length ? i + 1 : undefined,
      });
    }
    return pairs;
  }, [steps]);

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
      attempt.moveEntry.to === expectedMove.to &&
      (expectedMove.promotion ? attempt.moveEntry.promotion === expectedMove.promotion : true);

    if (isExactMatch) {
      setPredictScore((prev) => ({
        correct: prev.correct + 1,
        attempts: prev.attempts + 1,
      }));
      setPredictHintShown(false);
      setStepIndex(stepIndex + 1);
      setPredictFeedback({
        tone: 'success',
        text: `Spot on! ${expectedMove.san} was played.`,
      });
      if (expectedMove.isCheckmate) playChessSound('win', preferences.soundEnabled);
      else if (expectedMove.isCheck) playChessSound('check', preferences.soundEnabled);
      else if (expectedMove.captured) playChessSound('capture', preferences.soundEnabled);
      else playChessSound('move', preferences.soundEnabled);

      if (preferences.voiceEnabled) {
        speakText(`Correct! ${nextStep.narration}`, {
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
      text: `${attempt.moveEntry.san} is legal, but the classic game found something stronger. Try again or tap Hint.`,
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

  const predictPrompt =
    isAwaitingPrediction && expectedMove
      ? `It is ${expectedMove.color === 'w' ? 'White' : 'Black'}'s turn (move ${expectedMove.moveNumber}). Drag or click the move you think was played next in this classic game.`
      : null;

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          Guided Classic Games
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Watch move trajectories unfold with animated arrows, ghost origin pieces, structured What/Why/How explainers, board vision overlays, and streamed Gemini AI voices.
        </p>
      </div>

      {/* Game Selector Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {GUIDED_CLASSIC_GAMES.map((game) => {
          const active = game.id === activeGame.id;
          return (
            <button
              key={game.id}
              type="button"
              onClick={() => setSelectedGameId(game.id)}
              className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer space-y-1 ${
                active
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                <span>{game.difficulty}</span>
                <span className="font-mono-tabular">{game.year}</span>
              </div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">{game.title}</p>
              <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">{game.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Interactive Narrated Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 max-w-[640px] w-full mx-auto xl:mx-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
            <div>
              <span className="font-semibold text-[var(--text-primary)]">{activeGame.title}</span>
              <span className="text-[var(--text-muted)]"> · {activeGame.players}</span>
            </div>
            <span className="font-mono-tabular text-[var(--accent-gold)]">{activeGame.result}</span>
          </div>

          <ChessBoard
            fen={currentStep.fen}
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

        {/* Structured Explainer + Predict Controls + Clickable Transcript */}
        <div className="xl:col-span-5 space-y-4">
          <MoveExplainerCard
            move={currentStep.move}
            narration={currentStep.narration}
            introLabel="Game Introduction"
            takeaway={activeGame.summaryTakeaway}
            predictPrompt={predictPrompt}
          />

          {/* Predict-the-Move Helper Bar */}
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
                    Score:{' '}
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
                    End of game reached! Final prediction score:{' '}
                    <strong className="font-mono-tabular text-[var(--accent-gold)]">
                      {predictScore.correct}/{predictScore.attempts}
                    </strong>
                  </p>
                )
              )}
            </div>
          )}

          {preferences.showBoardVision && (
            <div className="px-3.5 py-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#46B07E]/45 border border-[#46B07E]" />
                <span>+N White controls</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#8C9EE8]/45 border border-[#8C9EE8]" />
                <span>-N Black controls</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#D8B263]/45 border border-[#D8B263]" />
                <span>W/B Contested</span>
              </span>
            </div>
          )}

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[var(--text-primary)]">Move Transcript</h2>
              <button
                type="button"
                onClick={() => walkthrough.jumpTo(0, true)}
                className="text-[11px] text-[var(--accent-gold)] hover:underline cursor-pointer"
              >
                Intro
              </button>
            </div>
            <div className="max-h-[300px] overflow-y-auto academy-scroll p-2">
              <table className="w-full text-xs font-mono-tabular">
                <tbody>
                  {pairedMoves.map((row) => {
                    const whiteMove = steps[row.whiteIdx]?.move;
                    const blackMove = row.blackIdx ? steps[row.blackIdx]?.move : undefined;
                    return (
                      <tr key={row.moveNumber}>
                        <td className="w-8 py-1 pl-2 text-[var(--text-muted)]">{row.moveNumber}.</td>
                        <td className="py-1 pr-1">
                          {whiteMove && (
                            <button
                              type="button"
                              onClick={() => walkthrough.jumpTo(row.whiteIdx, true)}
                              className={`w-full text-left px-2 py-1 rounded cursor-pointer ${
                                stepIndex === row.whiteIdx
                                  ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {whiteMove.san}
                            </button>
                          )}
                        </td>
                        <td className="py-1 pr-2">
                          {blackMove && row.blackIdx !== undefined && (
                            <button
                              type="button"
                              onClick={() => walkthrough.jumpTo(row.blackIdx!, true)}
                              className={`w-full text-left px-2 py-1 rounded cursor-pointer ${
                                stepIndex === row.blackIdx
                                  ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {blackMove.san}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
