import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, HelpCircle, RotateCcw, Square, Volume2 } from 'lucide-react';
import { ACADEMY_LESSONS } from '@/src/data/curriculum/lessons';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { useChester, usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { applyChessMove } from '@/src/engines/chess/chessRules';
import { ChessBoard } from '@/src/components/chessboard/ChessBoard';
import { VoiceNarratorBar } from '@/src/components/voice/VoiceNarratorBar';
import { useNarratedWalkthrough } from '@/src/hooks/useNarratedWalkthrough';
import { playChessSound } from '@/src/utils/sound';

export function AcademyPage() {
  const {
    selectedLessonId,
    openLesson,
    lessons: progressList,
    preferences,
    updatePreferences,
    completeLesson,
    recordQuizResult,
  } = useAcademy();
  const { setOpen: setChesterOpen } = useChester();

  const completedMap = useMemo(
    () => new Map(progressList.map((p) => [p.lessonId, p])),
    [progressList]
  );

  const activeIndex = useMemo(() => {
    const idx = ACADEMY_LESSONS.findIndex((l) => l.id === selectedLessonId);
    return idx >= 0 ? idx : 0;
  }, [selectedLessonId]);

  const lesson = ACADEMY_LESSONS[activeIndex];
  const progress = completedMap.get(lesson.id);

  const [viewMode, setViewMode] = useState<'demo' | 'exercise' | 'quiz'>('demo');
  const [demoIndex, setDemoIndex] = useState(0);

  // Exercise state
  const [exerciseFen, setExerciseFen] = useState(lesson.exercise?.fen ?? lesson.demos[0].fen);
  const [exerciseFeedback, setExerciseFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showHint, setShowHint] = useState(false);

  // Quiz state
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [quizResult, setQuizResult] = useState<{ score: number; total: number; passed: boolean; xpAwarded: number } | null>(null);

  const activeDemo = lesson.demos[Math.min(demoIndex, lesson.demos.length - 1)];

  const demoSteps = useMemo(
    () =>
      lesson.demos.map((d, i) => ({
        id: `${lesson.id}_demo_${i}`,
        narration: d.illegalReason
          ? `${d.label}. ${d.description} Watch out: ${d.illegalReason}`
          : `${d.label}. ${d.description}`,
      })),
    [lesson.demos, lesson.id]
  );

  const lessonSummaryNarration = useMemo(
    () =>
      `${lesson.title}. ${lesson.summary} Key points: ${lesson.keyPoints.join(' ')}`,
    [lesson.keyPoints, lesson.summary, lesson.title]
  );

  const walkthrough = useNarratedWalkthrough({
    steps: demoSteps,
    currentIndex: demoIndex,
    onIndexChange: setDemoIndex,
    voiceEnabled: preferences.voiceEnabled,
    voiceProvider: preferences.voiceProvider,
    geminiVoiceName: preferences.geminiVoiceName,
    geminiVoiceStyle: preferences.geminiVoiceStyle,
    prefetchEnabled: preferences.prefetchEnabled,
    rate: preferences.speechRate,
    volume: preferences.speechVolume,
    voiceName: preferences.preferredVoiceName,
    introNarration: `${lesson.title}. ${lesson.summary}`,
  });

  useEffect(() => {
    walkthrough.stop();
    setViewMode('demo');
    setDemoIndex(0);
    setExerciseFen(lesson.exercise?.fen ?? lesson.demos[0].fen);
    setExerciseFeedback(null);
    setShowHint(false);
    setAnswers({});
    setQuizResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id]);

  useEffect(() => {
    if (viewMode !== 'demo') {
      walkthrough.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  const chesterContext = useMemo(
    () => ({
      route: 'academy' as const,
      title: lesson.title,
      subtitle: `${viewMode === 'demo' ? activeDemo.label : viewMode === 'exercise' ? 'Interactive Exercise' : 'Lesson Quiz'}`,
      entityId: lesson.id,
      fen: viewMode === 'exercise' ? exerciseFen : activeDemo.fen,
      extraNotes: `${lesson.summary} Key points: ${lesson.keyPoints.join('; ')}`,
      quickPrompts: [
        `Explain ${lesson.shortTitle} in simple terms`,
        'Why is this rule or concept important in a real game?',
        viewMode === 'exercise'
          ? 'Give me a gentle hint for this exercise'
          : 'Quiz me with a quick example from this lesson',
      ],
    }),
    [activeDemo.fen, activeDemo.label, exerciseFen, lesson.id, lesson.keyPoints, lesson.shortTitle, lesson.summary, lesson.title, viewMode]
  );
  usePublishChesterContext(chesterContext);

  const introLessons = ACADEMY_LESSONS.filter((l) => l.moduleId === 'intro');
  const pieceLessons = ACADEMY_LESSONS.filter((l) => l.moduleId === 'pieces');

  const handleExerciseSquareTap = (square: string) => {
    if (!lesson.exercise || lesson.exercise.type !== 'select_square') return;
    if (lesson.exercise.targetSquares.includes(square)) {
      playChessSound('success', preferences.soundEnabled);
      setExerciseFeedback({ ok: true, text: lesson.exercise.successFeedback });
      completeLesson({
        lessonId: lesson.id,
        xpReward: lesson.xpReward,
        lessonTitle: lesson.title,
        exerciseCompleted: true,
      }).catch(() => undefined);
    } else {
      playChessSound('illegal', preferences.soundEnabled);
      setExerciseFeedback({
        ok: false,
        text: `${square} is not the target square. Try again or tap Show Hint.`,
      });
    }
  };

  const handleExerciseMove = (from: string, to: string): boolean => {
    if (!lesson.exercise || lesson.exercise.type !== 'make_move') return false;
    const isRightTarget =
      lesson.exercise.targetSquares.includes(to) &&
      (!lesson.exercise.sourceSquare || lesson.exercise.sourceSquare === from);

    const applied = applyChessMove({ fen: exerciseFen, from, to, ply: 0 });
    if (!applied.success) {
      playChessSound('illegal', preferences.soundEnabled);
      setExerciseFeedback({
        ok: false,
        text: `Illegal move (${from} to ${to}). Follow that piece's legal movement rules.`,
      });
      return false;
    }

    if (isRightTarget && (!lesson.exercise.requireCapture || Boolean(applied.move?.captured))) {
      setExerciseFen(applied.nextFen);
      playChessSound('success', preferences.soundEnabled);
      setExerciseFeedback({ ok: true, text: lesson.exercise.successFeedback });
      completeLesson({
        lessonId: lesson.id,
        xpReward: lesson.xpReward,
        lessonTitle: lesson.title,
        exerciseCompleted: true,
      }).catch(() => undefined);
      return true;
    }

    playChessSound('illegal', preferences.soundEnabled);
    setExerciseFeedback({
      ok: false,
      text: `Legal move, but not the lesson goal yet. ${lesson.exercise.hint}`,
    });
    return false;
  };

  const submitQuiz = async () => {
    let correct = 0;
    for (const q of lesson.quiz) {
      if (answers[q.id] === q.correctIndex) correct += 1;
    }
    const res = await recordQuizResult({
      lessonId: lesson.id,
      score: correct,
      totalQuestions: lesson.quiz.length,
    });
    setQuizResult({
      score: correct,
      total: lesson.quiz.length,
      passed: res.passed,
      xpAwarded: res.xpAwarded,
    });
    if (res.passed) {
      playChessSound('win', preferences.soundEnabled);
      await completeLesson({
        lessonId: lesson.id,
        xpReward: lesson.xpReward,
        lessonTitle: lesson.title,
      });
    }
  };

  const nextLesson = activeIndex < ACADEMY_LESSONS.length - 1 ? ACADEMY_LESSONS[activeIndex + 1] : null;

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          Chess Academy
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Beginner curriculum · Module 1: Introduction to Chess · Module 2: Meet the Pieces
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Curriculum Sidebar */}
        <aside className="xl:col-span-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-5 max-h-[76vh] overflow-y-auto">
          <div>
            <h2 className="text-xs font-semibold text-[var(--accent-gold)] mb-2">
              Module 1 · Introduction to Chess
            </h2>
            <div className="space-y-0.5">
              {introLessons.map((item) => {
                const done = completedMap.get(item.id)?.completed;
                const active = item.id === lesson.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openLesson(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-gold-soft)] text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">
                      {item.order}. {item.shortTitle}
                    </span>
                    {done && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-hairline)]">
            <h2 className="text-xs font-semibold text-[var(--accent-gold)] mb-2">
              Module 2 · Meet the Pieces
            </h2>
            <div className="space-y-0.5">
              {pieceLessons.map((item) => {
                const done = completedMap.get(item.id)?.completed;
                const active = item.id === lesson.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openLesson(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-gold-soft)] text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">
                      {item.title}
                    </span>
                    {done && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Active Lesson Stage */}
        <section className="xl:col-span-9 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[var(--accent-gold)] font-medium">
                {lesson.moduleId === 'intro' ? 'Introduction to Chess' : 'Piece Introduction'} · Lesson {lesson.order} · {lesson.durationMinutes} min · +{lesson.xpReward} XP
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {lesson.title}
              </h2>
            </div>
            <div className="flex items-center gap-2.5">
              {walkthrough.speechSupported && (
                <button
                  type="button"
                  onClick={() => {
                    if (walkthrough.isSpeaking) {
                      walkthrough.stop();
                    } else {
                      walkthrough.speakOnce(lessonSummaryNarration).catch(() => undefined);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)] cursor-pointer whitespace-nowrap"
                >
                  {walkthrough.isSpeaking ? (
                    <>
                      <Square className="w-3 h-3" /> Stop Audio
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> Listen to Lesson
                    </>
                  )}
                </button>
              )}
              {progress?.completed && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-success)]">
                  <CheckCircle2 className="w-4 h-4" /> Completed
                </span>
              )}
            </div>
          </div>

          {/* Stage Mode Switcher */}
          <div className="inline-flex items-center gap-1 p-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setViewMode('demo')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                viewMode === 'demo' ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Concept &amp; Demos
            </button>
            {lesson.exercise && (
              <button
                type="button"
                onClick={() => setViewMode('exercise')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                  viewMode === 'exercise' ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Interactive Practice
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('quiz')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                viewMode === 'quiz' ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Knowledge Check ({lesson.quiz.length})
            </button>
          </div>

          {/* Two-Zone Educational Layout */}
          {viewMode === 'demo' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 max-w-[480px] space-y-3">
                <ChessBoard
                  fen={activeDemo.fen}
                  interactive={false}
                  boardTheme={preferences.boardTheme}
                  showCoordinates={true}
                  highlights={{
                    focusSquare: activeDemo.focusSquare,
                    highlightSquares: activeDemo.highlightSquares,
                    captureSquares: activeDemo.captureSquares,
                    illegalSquare: activeDemo.illegalTargetSquare,
                  }}
                />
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
                  currentStepLabel={`Demo ${demoIndex + 1} / ${lesson.demos.length}`}
                  canStepPrev={demoIndex > 0}
                  canStepNext={demoIndex < lesson.demos.length - 1}
                  onPlay={walkthrough.play}
                  onPause={walkthrough.pause}
                  onStop={walkthrough.stop}
                  onRetry={walkthrough.retry}
                  onAskChester={() => setChesterOpen(true)}
                  onPrev={() => walkthrough.jumpTo(demoIndex - 1)}
                  onNext={() => walkthrough.jumpTo(demoIndex + 1)}
                  onSpeakCurrent={walkthrough.speakCurrent}
                  onToggleVoice={() => updatePreferences({ voiceEnabled: !preferences.voiceEnabled })}
                  onRateChange={(rate) => updatePreferences({ speechRate: rate })}
                  onGeminiVoiceChange={(geminiVoiceName) => updatePreferences({ geminiVoiceName })}
                />
              </div>

              <div className="lg:col-span-6 space-y-5">
                {lesson.demos.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {lesson.demos.map((d, i) => (
                      <button
                        key={d.label}
                        type="button"
                        onClick={() => walkthrough.jumpTo(i)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                          demoIndex === i
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{activeDemo.label}</h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{activeDemo.description}</p>
                  {activeDemo.illegalReason && (
                    <p className="text-xs text-[var(--status-danger)] pt-1">{activeDemo.illegalReason}</p>
                  )}
                </div>

                <div className="space-y-3">
                  <p className="text-sm text-[var(--text-primary)] leading-relaxed">{lesson.summary}</p>
                  <ul className="space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {lesson.keyPoints.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <span className="text-[var(--accent-gold)] mt-0.5">•</span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {lesson.exercise ? (
                    <button
                      type="button"
                      onClick={() => setViewMode('exercise')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
                    >
                      Try Practice Exercise <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setViewMode('quiz')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
                    >
                      Take Knowledge Check <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {viewMode === 'exercise' && lesson.exercise && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 max-w-[480px]">
                <ChessBoard
                  fen={exerciseFen}
                  interactive={lesson.exercise.type === 'make_move' && !exerciseFeedback?.ok}
                  selectionOnlyMode={lesson.exercise.type === 'select_square'}
                  allowedColor="w"
                  showCoordinates={true}
                  showLegalMoves={true}
                  onSquareTap={handleExerciseSquareTap}
                  onMoveAttempt={handleExerciseMove}
                />
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
                  <p className="text-xs font-semibold text-[var(--accent-gold)]">Interactive Exercise</p>
                  <h3 className="text-base font-semibold text-[var(--text-primary)] leading-snug">
                    {lesson.exercise.prompt}
                  </h3>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowHint((h) => !h)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" /> {showHint ? 'Hide Hint' : 'Show Hint'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExerciseFen(lesson.exercise!.fen);
                        setExerciseFeedback(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset
                    </button>
                  </div>
                  {showHint && (
                    <p className="text-xs text-[var(--text-secondary)] pt-1 leading-relaxed">
                      Hint: {lesson.exercise.hint}
                    </p>
                  )}
                </div>

                {exerciseFeedback && (
                  <div
                    className={`p-4 rounded-lg border text-sm ${
                      exerciseFeedback.ok
                        ? 'border-[var(--status-success)] bg-[var(--status-success-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--text-primary)]'
                    }`}
                  >
                    <p className="font-medium">{exerciseFeedback.ok ? 'Well done' : 'Try again'}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{exerciseFeedback.text}</p>
                    {exerciseFeedback.ok && (
                      <button
                        type="button"
                        onClick={() => setViewMode('quiz')}
                        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] cursor-pointer"
                      >
                        Proceed to Knowledge Check <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {viewMode === 'quiz' && (
            <div className="max-w-2xl space-y-5">
              {lesson.quiz.map((q, qIdx) => {
                const chosen = answers[q.id];
                const isSubmitted = quizResult !== null;
                return (
                  <div
                    key={q.id}
                    className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3"
                  >
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {qIdx + 1}. {q.prompt}
                    </p>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        const isRight = q.correctIndex === optIdx;
                        let borderClass = 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]';
                        if (isSubmitted && isRight) {
                          borderClass = 'border-[var(--status-success)] bg-[var(--status-success-soft)]';
                        } else if (isSubmitted && selected && !isRight) {
                          borderClass = 'border-[var(--status-danger)] bg-[var(--status-danger-soft)]';
                        } else if (selected) {
                          borderClass = 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]';
                        }

                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={isSubmitted}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                            className={`w-full text-left px-3.5 py-2.5 rounded-md border text-xs transition-colors cursor-pointer ${borderClass}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {isSubmitted && (
                      <p className="text-xs text-[var(--text-secondary)] pt-1 leading-relaxed">
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}

              {!quizResult ? (
                <button
                  type="button"
                  disabled={Object.keys(answers).length < lesson.quiz.length}
                  onClick={submitQuiz}
                  className="px-5 py-2.5 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-45 cursor-pointer"
                >
                  Check Answers
                </button>
              ) : (
                <div className="p-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Score: {quizResult.score} / {quizResult.total} ({Math.round((quizResult.score / quizResult.total) * 100)}%)
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {quizResult.passed
                        ? quizResult.xpAwarded > 0
                          ? `Passed! Awarded +${quizResult.xpAwarded} quiz XP.`
                          : 'Passed! XP was already awarded previously.'
                        : 'Review the explanations above and retry to pass.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!quizResult.passed && (
                      <button
                        type="button"
                        onClick={() => {
                          setAnswers({});
                          setQuizResult(null);
                        }}
                        className="px-3.5 py-2 rounded-md text-xs border border-[var(--border-strong)] cursor-pointer"
                      >
                        Retry Quiz
                      </button>
                    )}
                    {nextLesson && (
                      <button
                        type="button"
                        onClick={() => openLesson(nextLesson.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] cursor-pointer"
                      >
                        Next: {nextLesson.shortTitle} <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
