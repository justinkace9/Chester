import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceProvider, VoiceStylePresetId } from '@/src/types/domain';
import {
  checkGeminiSpeechReady,
  enqueueGeminiPrefetchBatch,
  isAnyVoiceSupported,
  isGeminiSpeechCached,
  speakText,
  stopSpeech,
} from '@/src/services/voice/speechService';

export type WalkthroughStatus = 'idle' | 'playing' | 'paused';

export interface WalkthroughStep {
  id: string;
  narration: string;
}

interface UseNarratedWalkthroughOptions {
  steps: WalkthroughStep[];
  currentIndex: number;
  onIndexChange: (index: number) => void;
  voiceEnabled: boolean;
  voiceProvider?: VoiceProvider;
  geminiVoiceName?: string;
  geminiVoiceStyle?: VoiceStylePresetId;
  prefetchEnabled?: boolean;
  rate: number;
  volume: number;
  voiceName?: string;
  onStepEnter?: (index: number) => void;
  introNarration?: string;
}

/**
 * Synchronizes animated chessboard stepping with Chester's Gemini AI voice.
 * Immediately pre-warms step 0 (plus introNarration) on mount and rolls +3 moves ahead
 * through a bounded concurrency queue so Start & Next play instantaneously.
 * Under strict Gemini mode, transient failures retry automatically and persistent errors
 * pause cleanly with an inline Retry action instead of silently switching to browser speech.
 */
export function useNarratedWalkthrough({
  steps,
  currentIndex,
  onIndexChange,
  voiceEnabled,
  voiceProvider = 'gemini',
  geminiVoiceName,
  geminiVoiceStyle,
  prefetchEnabled = true,
  rate,
  volume,
  voiceName,
  onStepEnter,
  introNarration,
}: UseNarratedWalkthroughOptions) {
  const [status, setStatus] = useState<WalkthroughStatus>('idle');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isCurrentReady, setIsCurrentReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<'gemini' | 'browser' | null>(null);

  const runIdRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepsRef = useRef(steps);
  const voiceRef = useRef({
    voiceEnabled,
    voiceProvider,
    geminiVoiceName,
    geminiVoiceStyle,
    prefetchEnabled,
    rate,
    volume,
    voiceName,
  });
  const callbacksRef = useRef({ onIndexChange, onStepEnter });

  stepsRef.current = steps;
  voiceRef.current = {
    voiceEnabled,
    voiceProvider,
    geminiVoiceName,
    geminiVoiceStyle,
    prefetchEnabled,
    rate,
    volume,
    voiceName,
  };
  callbacksRef.current = { onIndexChange, onStepEnter };

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const cancelPlayback = useCallback(() => {
    runIdRef.current += 1;
    clearTimer();
    stopSpeech();
    setIsSpeaking(false);
    setIsBuffering(false);
  }, []);

  useEffect(() => {
    return () => {
      cancelPlayback();
    };
  }, [cancelPlayback]);

  // Pre-warm current step (including step 0!) FIRST, plus rolling +3 steps ahead in a bounded queue
  const prefetchWindow = useCallback((fromIdx: number, includeIntro = false) => {
    const v = voiceRef.current;
    if (!v.voiceEnabled || v.voiceProvider !== 'gemini' || !v.prefetchEnabled) return;
    const list = stepsRef.current;
    const batch: string[] = [];

    if (includeIntro && introNarration?.trim()) {
      batch.push(introNarration);
    }

    const clampedStart = Math.max(0, fromIdx);
    for (let offset = 0; offset <= 3; offset++) {
      const candidate = list[clampedStart + offset];
      if (candidate?.narration?.trim() && !batch.includes(candidate.narration)) {
        batch.push(candidate.narration);
      }
    }

    if (batch.length === 0) return;

    const currentText = list[clampedStart]?.narration ?? '';
    enqueueGeminiPrefetchBatch(batch, {
      provider: v.voiceProvider,
      geminiVoice: v.geminiVoiceName,
      geminiStyle: v.geminiVoiceStyle,
      highPriorityFirst: true,
      onItemReady: (readyText) => {
        if (readyText === currentText || (includeIntro && readyText === introNarration)) {
          setIsCurrentReady(true);
        }
      },
    });
  }, [introNarration]);

  // Track readiness of the currently viewed step AND warm it + upcoming moves on mount/change
  const firstStepId = steps[0]?.id ?? '';
  useEffect(() => {
    setError(null);
    if (!voiceEnabled) {
      setIsCurrentReady(true);
      return;
    }
    if (voiceProvider === 'browser') {
      setIsCurrentReady(true);
      return;
    }

    const curText = steps[currentIndex]?.narration ?? '';
    if (!curText) {
      setIsCurrentReady(true);
      return;
    }

    if (isGeminiSpeechCached(curText, { geminiVoice: geminiVoiceName, geminiStyle: geminiVoiceStyle })) {
      setIsCurrentReady(true);
    } else {
      setIsCurrentReady(false);
      let cancelled = false;
      checkGeminiSpeechReady(curText, { geminiVoice: geminiVoiceName, geminiStyle: geminiVoiceStyle })
        .then((ready) => {
          if (!cancelled && ready) setIsCurrentReady(true);
        })
        .catch(() => undefined);
      prefetchWindow(currentIndex, currentIndex === 0);
      return () => {
        cancelled = true;
      };
    }

    prefetchWindow(currentIndex, currentIndex === 0);
  }, [
    currentIndex,
    firstStepId,
    geminiVoiceName,
    geminiVoiceStyle,
    prefetchEnabled,
    prefetchWindow,
    steps,
    voiceEnabled,
    voiceProvider,
  ]);

  const delay = (ms: number, runId: number): Promise<boolean> =>
    new Promise((resolve) => {
      clearTimer();
      timerRef.current = setTimeout(() => {
        resolve(runIdRef.current === runId);
      }, ms);
    });

  const speakOnce = useCallback(
    async (text: string) => {
      cancelPlayback();
      setError(null);
      const myRun = runIdRef.current;
      const v = voiceRef.current;
      if (!v.voiceEnabled || !text.trim()) return;

      const res = await speakText(text, {
        provider: v.voiceProvider,
        geminiVoice: v.geminiVoiceName,
        geminiStyle: v.geminiVoiceStyle,
        rate: v.rate,
        volume: v.volume,
        voiceName: v.voiceName,
        onBufferingChange: (buf) => {
          if (runIdRef.current === myRun) setIsBuffering(buf);
        },
        onEngineUsed: (engine) => {
          if (runIdRef.current === myRun) {
            setActiveEngine(engine);
            if (engine === 'gemini') setIsCurrentReady(true);
          }
        },
        onStart: () => {
          if (runIdRef.current === myRun) {
            setIsSpeaking(true);
            setError(null);
          }
        },
        onEnd: () => {
          if (runIdRef.current === myRun) setIsSpeaking(false);
        },
        onError: (msg) => {
          if (runIdRef.current === myRun) setError(msg);
        },
      });
      if (runIdRef.current === myRun) {
        setIsSpeaking(false);
        setIsBuffering(false);
        if (!res.ok && res.error) setError(res.error);
      }
    },
    [cancelPlayback]
  );

  const runFromIndex = useCallback(
    async (startIdx: number, speakIntroFirst = false) => {
      cancelPlayback();
      setError(null);
      const myRun = runIdRef.current;
      const list = stepsRef.current;
      if (list.length === 0) return;

      setStatus('playing');
      prefetchWindow(startIdx, speakIntroFirst);

      if (speakIntroFirst && introNarration && voiceRef.current.voiceEnabled) {
        const v = voiceRef.current;
        const introRes = await speakText(introNarration, {
          provider: v.voiceProvider,
          geminiVoice: v.geminiVoiceName,
          geminiStyle: v.geminiVoiceStyle,
          rate: v.rate,
          volume: v.volume,
          voiceName: v.voiceName,
          onBufferingChange: (buf) => {
            if (runIdRef.current === myRun) setIsBuffering(buf);
          },
          onEngineUsed: (engine) => {
            if (runIdRef.current === myRun) setActiveEngine(engine);
          },
          onStart: () => {
            if (runIdRef.current === myRun) {
              setIsSpeaking(true);
              setError(null);
            }
          },
          onEnd: () => {
            if (runIdRef.current === myRun) setIsSpeaking(false);
          },
          onError: (msg) => {
            if (runIdRef.current === myRun) setError(msg);
          },
        });
        if (runIdRef.current !== myRun) return;
        setIsSpeaking(false);
        setIsBuffering(false);
        if (!introRes.ok) {
          setStatus('paused');
          setError(introRes.error ?? 'Could not load Chester’s Gemini voice. Please tap Retry.');
          return;
        }
        const keepGoing = await delay(220, myRun);
        if (!keepGoing) return;
      }

      for (let i = startIdx; i < stepsRef.current.length; i++) {
        if (runIdRef.current !== myRun) return;

        callbacksRef.current.onIndexChange(i);
        callbacksRef.current.onStepEnter?.(i);
        prefetchWindow(i + 1, false);

        const step = stepsRef.current[i];
        const v = voiceRef.current;

        // Skip dead delay when clip is already warm so playback feels instantaneous
        const warm =
          Boolean(step?.narration) &&
          isGeminiSpeechCached(step.narration, {
            geminiVoice: v.geminiVoiceName,
            geminiStyle: v.geminiVoiceStyle,
          });
        if (!warm) {
          const settled = await delay(60, myRun);
          if (!settled) return;
        }

        if (v.voiceEnabled && step?.narration) {
          const res = await speakText(step.narration, {
            provider: v.voiceProvider,
            geminiVoice: v.geminiVoiceName,
            geminiStyle: v.geminiVoiceStyle,
            rate: v.rate,
            volume: v.volume,
            voiceName: v.voiceName,
            onBufferingChange: (buf) => {
              if (runIdRef.current === myRun) setIsBuffering(buf);
            },
            onEngineUsed: (engine) => {
              if (runIdRef.current === myRun) {
                setActiveEngine(engine);
                if (engine === 'gemini') setIsCurrentReady(true);
              }
            },
            onStart: () => {
              if (runIdRef.current === myRun) {
                setIsSpeaking(true);
                setError(null);
              }
            },
            onEnd: () => {
              if (runIdRef.current === myRun) setIsSpeaking(false);
            },
            onError: (msg) => {
              if (runIdRef.current === myRun) setError(msg);
            },
          });
          if (runIdRef.current !== myRun) return;
          setIsSpeaking(false);
          setIsBuffering(false);

          if (!res.ok) {
            setStatus('paused');
            setError(res.error ?? 'Could not load Chester’s Gemini voice. Please tap Retry.');
            return;
          }

          const pauseMs = Math.max(220, Math.round(380 / Math.max(0.7, v.rate)));
          const afterPause = await delay(pauseMs, myRun);
          if (!afterPause) return;
        } else {
          const silentMs = Math.max(950, Math.round(2100 / Math.max(0.7, v.rate)));
          const afterWait = await delay(silentMs, myRun);
          if (!afterWait) return;
        }
      }

      if (runIdRef.current === myRun) {
        setStatus('idle');
        setIsSpeaking(false);
        setIsBuffering(false);
      }
    },
    [cancelPlayback, introNarration, prefetchWindow]
  );

  const play = useCallback(() => {
    const startIdx =
      status === 'paused'
        ? currentIndex
        : currentIndex >= stepsRef.current.length - 1
          ? 0
          : currentIndex;
    const playIntro = status !== 'paused' && startIdx === 0 && Boolean(introNarration);
    runFromIndex(startIdx, playIntro).catch(() => undefined);
  }, [currentIndex, introNarration, runFromIndex, status]);

  const pause = useCallback(() => {
    cancelPlayback();
    setStatus('paused');
  }, [cancelPlayback]);

  const stop = useCallback(() => {
    cancelPlayback();
    setError(null);
    setStatus('idle');
  }, [cancelPlayback]);

  const retry = useCallback(() => {
    setError(null);
    const playIntro = currentIndex === 0 && Boolean(introNarration) && status === 'paused';
    runFromIndex(currentIndex, playIntro).catch(() => undefined);
  }, [currentIndex, introNarration, runFromIndex, status]);

  const clearError = useCallback(() => setError(null), []);

  const jumpTo = useCallback(
    (index: number, speakAfterJump = false) => {
      cancelPlayback();
      setError(null);
      setStatus('idle');
      const clamped = Math.max(0, Math.min(stepsRef.current.length - 1, index));
      callbacksRef.current.onIndexChange(clamped);
      callbacksRef.current.onStepEnter?.(clamped);
      prefetchWindow(clamped, false);
      if (speakAfterJump && stepsRef.current[clamped]) {
        speakOnce(stepsRef.current[clamped].narration).catch(() => undefined);
      }
    },
    [cancelPlayback, prefetchWindow, speakOnce]
  );

  const speakCurrent = useCallback(() => {
    const step = stepsRef.current[currentIndex];
    if (step) speakOnce(step.narration).catch(() => undefined);
  }, [currentIndex, speakOnce]);

  return {
    status,
    isSpeaking,
    isBuffering,
    isCurrentReady,
    error,
    activeEngine,
    speechSupported: isAnyVoiceSupported(),
    play,
    pause,
    stop,
    retry,
    clearError,
    jumpTo,
    speakCurrent,
    speakOnce,
  };
}
