import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { askChester, type ChesterLiveContext } from '@/src/services/ai/chesterService';
import {
  isSpeechPaused,
  pauseSpeech,
  resumeSpeech,
  speakText,
  stopSpeech,
} from '@/src/services/voice/speechService';

export interface ChesterMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  knowledgeUsed?: string[];
  contextLabel?: string;
}

const DEFAULT_CHESTER_CONTEXT: ChesterLiveContext = {
  route: 'dashboard',
  title: 'Chess Academy',
  subtitle: 'General chess coaching & rules',
};

interface ChesterContextValue {
  open: boolean;
  setOpen: (next: boolean) => void;
  toggleOpen: () => void;
  openWithPrompt: (prompt?: string) => void;
  autoSpeak: boolean;
  setAutoSpeak: (next: boolean) => void;
  liveContext: ChesterLiveContext;
  setLiveContext: (ctx: ChesterLiveContext) => void;
  messages: ChesterMessage[];
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
  clearMessages: () => void;
  sendMessage: (question: string, options?: { allowSolutionReveal?: boolean }) => Promise<void>;
  speakingMessageId: string | null;
  isVoicePaused: boolean;
  isVoiceBuffering: boolean;
  speakMessage: (message: ChesterMessage) => void;
  togglePauseVoice: () => void;
  stopVoice: () => void;
}

const ChesterContext = createContext<ChesterContextValue | null>(null);

const AUTO_SPEAK_STORAGE_KEY = 'chester_auto_speak_v1';

function makeMessageId(): string {
  return `ch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ChesterProvider({ children }: { children: React.ReactNode }) {
  const { preferences, route } = useAcademy();
  const [open, setOpen] = useState(false);
  const [autoSpeak, setAutoSpeakState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_SPEAK_STORAGE_KEY);
      if (saved === 'false') return false;
      return true;
    } catch {
      return true;
    }
  });
  const [liveContext, setLiveContextState] = useState<ChesterLiveContext>(DEFAULT_CHESTER_CONTEXT);
  const [messages, setMessages] = useState<ChesterMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isVoicePaused, setIsVoicePaused] = useState(false);
  const [isVoiceBuffering, setIsVoiceBuffering] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<ChesterMessage[]>([]);
  messagesRef.current = messages;
  const liveContextRef = useRef<ChesterLiveContext>(liveContext);
  liveContextRef.current = liveContext;
  const autoSpeakRef = useRef<boolean>(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const voicePrefsRef = useRef({
    provider: preferences.voiceProvider,
    geminiVoice: preferences.geminiVoiceName,
    geminiStyle: preferences.geminiVoiceStyle,
    rate: preferences.speechRate,
    volume: preferences.speechVolume,
    voiceName: preferences.preferredVoiceName,
    commentaryMode: preferences.commentaryMode,
  });
  voicePrefsRef.current = {
    provider: preferences.voiceProvider,
    geminiVoice: preferences.geminiVoiceName,
    geminiStyle: preferences.geminiVoiceStyle,
    rate: preferences.speechRate,
    volume: preferences.speechVolume,
    voiceName: preferences.preferredVoiceName,
    commentaryMode: preferences.commentaryMode,
  };

  // Sync fallback context label if user navigates to a page that doesn't publish custom context yet
  useEffect(() => {
    setLiveContextState((prev) => {
      if (prev.route === route) return prev;
      return {
        route,
        title:
          route === 'dashboard'
            ? 'Academy Dashboard'
            : route === 'progress'
              ? 'Progress & Statistics'
              : route === 'achievements'
                ? 'Achievements'
                : route === 'history'
                  ? 'Game History'
                  : route === 'settings'
                    ? 'Settings'
                    : route === 'lab'
                      ? 'AI Laboratory'
                      : 'Chess Academy',
        subtitle: 'Ask Chester about chess rules, openings, tactics, or your progress',
      };
    });
  }, [route]);

  const setAutoSpeak = useCallback((next: boolean) => {
    setAutoSpeakState(next);
    try {
      localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setLiveContext = useCallback((ctx: ChesterLiveContext) => {
    setLiveContextState(ctx);
  }, []);

  const stopVoice = useCallback(() => {
    stopSpeech();
    setSpeakingMessageId(null);
    setIsVoicePaused(false);
    setIsVoiceBuffering(false);
  }, []);

  const speakMessage = useCallback((message: ChesterMessage) => {
    const prefs = voicePrefsRef.current;
    setSpeakingMessageId(message.id);
    setIsVoicePaused(false);
    speakText(message.text, {
      provider: prefs.provider,
      geminiVoice: prefs.geminiVoice,
      geminiStyle: prefs.geminiStyle,
      rate: prefs.rate,
      volume: prefs.volume,
      voiceName: prefs.voiceName,
      onBufferingChange: (buffering) => setIsVoiceBuffering(buffering),
      onStart: () => {
        setIsVoicePaused(false);
        setSpeakingMessageId(message.id);
      },
      onEnd: () => {
        setSpeakingMessageId((curr) => (curr === message.id ? null : curr));
        setIsVoicePaused(false);
        setIsVoiceBuffering(false);
      },
      onError: (msg) => {
        setError(msg);
        setSpeakingMessageId(null);
        setIsVoicePaused(false);
        setIsVoiceBuffering(false);
      },
    }).catch(() => {
      setSpeakingMessageId(null);
      setIsVoicePaused(false);
      setIsVoiceBuffering(false);
    });
  }, []);

  const togglePauseVoice = useCallback(() => {
    if (!speakingMessageId) return;
    if (isSpeechPaused()) {
      resumeSpeech();
      setIsVoicePaused(false);
    } else {
      pauseSpeech();
      setIsVoicePaused(true);
    }
  }, [speakingMessageId]);

  const sendMessage = useCallback(
    async (rawQuestion: string, options?: { allowSolutionReveal?: boolean }) => {
      const question = rawQuestion.trim();
      if (!question) return;

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setError(null);
      const ctx = liveContextRef.current;
      const userMsg: ChesterMessage = {
        id: makeMessageId(),
        role: 'user',
        text: question,
        timestamp: Date.now(),
        contextLabel: ctx.title,
      };

      const priorHistory = messagesRef.current.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      const lower = question.toLowerCase();
      const inferredReveal =
        Boolean(options?.allowSolutionReveal) ||
        /\b(reveal|show me the (answer|solution)|tell me the (answer|solution)|what is the exact move|just give me the move)\b/.test(
          lower
        );

      try {
        const res = await askChester({
          question,
          mode: voicePrefsRef.current.commentaryMode,
          context: ctx,
          history: priorHistory,
          allowSolutionReveal: inferredReveal,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (res.error || !res.reply) {
          if (res.error?.code !== 'ABORTED') {
            setError(res.error?.message ?? 'Chester could not reply right now.');
          }
          return;
        }

        const replyMsg: ChesterMessage = {
          id: makeMessageId(),
          role: 'assistant',
          text: res.reply,
          timestamp: Date.now(),
          knowledgeUsed: res.knowledgeUsed,
          contextLabel: ctx.title,
        };
        setMessages((prev) => [...prev, replyMsg]);

        if (autoSpeakRef.current) {
          speakMessage(replyMsg);
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsLoading(false);
      }
    },
    [speakMessage]
  );

  const toggleOpen = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);

  const openWithPrompt = useCallback(
    (prompt?: string) => {
      setOpen(true);
      if (prompt && prompt.trim()) {
        void sendMessage(prompt.trim());
      }
    },
    [sendMessage]
  );

  const clearMessages = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopVoice();
    setMessages([]);
    setError(null);
  }, [stopVoice]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const value = useMemo<ChesterContextValue>(
    () => ({
      open,
      setOpen,
      toggleOpen,
      openWithPrompt,
      autoSpeak,
      setAutoSpeak,
      liveContext,
      setLiveContext,
      messages,
      isLoading,
      error,
      clearError,
      clearMessages,
      sendMessage,
      speakingMessageId,
      isVoicePaused,
      isVoiceBuffering,
      speakMessage,
      togglePauseVoice,
      stopVoice,
    }),
    [
      open,
      toggleOpen,
      openWithPrompt,
      autoSpeak,
      setAutoSpeak,
      liveContext,
      setLiveContext,
      messages,
      isLoading,
      error,
      clearError,
      clearMessages,
      sendMessage,
      speakingMessageId,
      isVoicePaused,
      isVoiceBuffering,
      speakMessage,
      togglePauseVoice,
      stopVoice,
    ]
  );

  return <ChesterContext.Provider value={value}>{children}</ChesterContext.Provider>;
}

export function useChester(): ChesterContextValue {
  const ctx = useContext(ChesterContext);
  if (!ctx) throw new Error('useChester must be used inside ChesterProvider');
  return ctx;
}

/**
 * Publishes the current page's live chess position and study context to Chester.
 * Pass a stable memoized object or primitives via JSON key so updates are lightweight.
 */
export function usePublishChesterContext(context: ChesterLiveContext | null): void {
  const { setLiveContext } = useChester();
  const serialized = context ? JSON.stringify(context) : '';

  useEffect(() => {
    if (!context || !serialized) return;
    setLiveContext(JSON.parse(serialized) as ChesterLiveContext);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized, setLiveContext]);
}
