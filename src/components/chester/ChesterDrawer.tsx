import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { useChester } from '@/src/contexts/ChesterContext';
import { VoicePickerPopover } from '@/src/components/voice/VoicePickerPopover';

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function ChesterDrawer() {
  const { preferences, updatePreferences } = useAcademy();
  const {
    open,
    setOpen,
    toggleOpen,
    autoSpeak,
    setAutoSpeak,
    liveContext,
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
  } = useChester();

  const [draft, setDraft] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const endOfChatRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const micSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const quickPrompts = useMemo(() => {
    if (liveContext.quickPrompts && liveContext.quickPrompts.length > 0) {
      return liveContext.quickPrompts.slice(0, 4);
    }
    if (liveContext.puzzleState && !liveContext.puzzleState.solved) {
      return [
        'Give me a gentle hint without spoiling the move',
        'What is my opponent threatening right now?',
        `Explain the ${liveContext.puzzleState.theme} pattern`,
      ];
    }
    if (liveContext.fen) {
      return [
        'What is my opponent threatening here?',
        'Explain the key idea in this position',
        'What should I look for on my next move?',
      ];
    }
    return [
      'How do I spot forks and pins faster?',
      'Explain en passant and castling rules',
      'What opening principles should beginners follow?',
    ];
  }, [liveContext]);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 120);
      return () => clearTimeout(t);
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      setIsListening(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    endOfChatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors
        }
      }
    };
  }, []);

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setIsListening(false);
  };

  const handleToggleMic = () => {
    if (isListening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicNote('Voice input is unavailable in this browser. You can type your question below.');
      return;
    }

    setMicNote(null);
    stopVoice(); // Prevent Chester's voice from feeding back into the microphone

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognitionRef.current = recognition;

      let finalTranscript = '';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) {
            finalTranscript += `${chunk} `;
          } else {
            interim += chunk;
          }
        }
        const combined = `${finalTranscript}${interim}`.trim();
        if (combined) setDraft(combined);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicNote('Microphone permission was denied. Enable it in browser settings or type below.');
        } else if (event.error === 'no-speech') {
          setMicNote('Did not hear a question. Tap the mic and try again.');
        } else {
          setMicNote('Voice capture paused. You can type your question below.');
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        const cleaned = finalTranscript.trim();
        if (cleaned) {
          setDraft('');
          void sendMessage(cleaned);
        }
      };

      setIsListening(true);
      recognition.start();
    } catch {
      setMicNote('Could not start microphone capture. Please type your question.');
      setIsListening(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isListening) stopListening();
    const text = draft.trim();
    if (!text || isLoading) return;
    setDraft('');
    setMicNote(null);
    void sendMessage(text);
  };

  const handleQuickPrompt = (prompt: string) => {
    if (isLoading) return;
    setMicNote(null);
    void sendMessage(prompt);
  };

  return (
    <>
      {/* Floating toggle button */}
      {!open && (
        <button
          type="button"
          onClick={toggleOpen}
          aria-label="Open Chester AI chess assistant"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--accent-gold)]/75 text-[var(--text-primary)] shadow-[0_14px_38px_rgba(0,0,0,0.48)] hover:border-[var(--accent-gold)] hover:bg-[var(--bg-surface)] transition-all cursor-pointer group"
        >
          <span className="w-6 h-6 rounded-full bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap">Ask Chester</span>
        </button>
      )}

      {/* Subtle mobile backdrop */}
      {open && (
        <button
          type="button"
          aria-label="Close Chester drawer backdrop"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/45 lg:bg-black/20 transition-opacity"
        />
      )}

      {/* Docked right-hand drawer */}
      {open && (
        <aside
          role="dialog"
          aria-label="Chester AI Chess Assistant"
          className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-[410px] flex flex-col bg-[var(--bg-surface)] border-l border-[var(--border-strong)] shadow-[0_0_64px_rgba(0,0,0,0.55)] animate-academy-in"
        >
          {/* Drawer Header */}
          <div className="px-4 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 space-y-2.5 shrink-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[var(--accent-gold-soft)] border border-[var(--accent-gold)]/45 text-[var(--accent-gold)] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-[var(--text-primary)] leading-tight">
                    Chester
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    Watching: {liveContext.title}
                    {liveContext.subtitle ? ` · ${liveContext.subtitle}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={clearMessages}
                    title="Clear conversation"
                    aria-label="Clear Chester conversation"
                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Chester assistant"
                  className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Compact Voice Toolbar */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) stopVoice();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  autoSpeak
                    ? 'border-[var(--accent-gold)]/70 bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {autoSpeak ? 'Voice On' : 'Voice Off'}
              </button>

              <VoicePickerPopover
                value={preferences.geminiVoiceName}
                onChange={(voiceId) => updatePreferences({ geminiVoiceName: voiceId })}
                stylePreset={preferences.geminiVoiceStyle}
                speechRate={preferences.speechRate}
                speechVolume={preferences.speechVolume}
                preferredBrowserVoice={preferences.preferredVoiceName}
              />
            </div>
          </div>

          {/* Live Position Context Strip */}
          {(liveContext.lastMove || liveContext.opponentThreats) && (
            <div className="px-4 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 text-[11px] text-[var(--text-secondary)] space-y-0.5 shrink-0">
              {liveContext.lastMove && (
                <p className="truncate">
                  <span className="text-[var(--text-muted)]">Last move:</span>{' '}
                  <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {liveContext.lastMove.san}
                  </span>{' '}
                  ({liveContext.lastMove.from} → {liveContext.lastMove.to})
                </p>
              )}
              {liveContext.opponentThreats && (
                <p className="line-clamp-2 text-[var(--text-muted)]">{liveContext.opponentThreats}</p>
              )}
            </div>
          )}

          {/* Scrollable Message History */}
          <div className="flex-1 min-h-0 overflow-y-auto academy-scroll px-4 py-4 space-y-3.5">
            {messages.length === 0 ? (
              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Ready to walk through this with you.
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    Ask about the current board, what your opponent is threatening, a tactical hint, or any chess rule from the Academy library. Type below or tap the mic to talk.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                    Quick prompts
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleQuickPrompt(prompt)}
                        className="text-left px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] hover:border-[var(--accent-gold)]/70 hover:bg-[var(--accent-gold-soft)]/40 transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isAssistant = msg.role === 'assistant';
                const isActiveSpeech = speakingMessageId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border ${
                        isAssistant
                          ? 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                          : 'bg-[var(--accent-gold-soft)] border-[var(--accent-gold)]/40 text-[var(--text-primary)]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>

                      {isAssistant && (
                        <div className="mt-2 pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            {isActiveSpeech ? (
                              <>
                                <button
                                  type="button"
                                  onClick={togglePauseVoice}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--accent-gold)]/60 bg-[var(--accent-gold-soft)] text-[11px] font-medium text-[var(--accent-gold)] cursor-pointer"
                                >
                                  {isVoiceBuffering ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : isVoicePaused ? (
                                    <Play className="w-3 h-3" />
                                  ) : (
                                    <Pause className="w-3 h-3" />
                                  )}
                                  {isVoiceBuffering ? 'Loading' : isVoicePaused ? 'Resume' : 'Pause'}
                                </button>
                                <button
                                  type="button"
                                  onClick={stopVoice}
                                  aria-label="Stop Chester voice"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                  <Square className="w-3 h-3" /> Stop
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => speakMessage(msg)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)] cursor-pointer"
                              >
                                <Play className="w-3 h-3" /> Speak
                              </button>
                            )}
                          </div>

                          {msg.knowledgeUsed && msg.knowledgeUsed.length > 0 && (
                            <span
                              title={msg.knowledgeUsed.join(', ')}
                              className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)] max-w-[180px] truncate"
                            >
                              <BookOpen className="w-2.5 h-2.5 shrink-0" />
                              {msg.knowledgeUsed[0]}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-gold)]" />
                <span>Chester is analyzing the position…</span>
              </div>
            )}

            {error && (
              <div className="px-3 py-2 rounded-lg border border-[var(--status-danger)]/60 bg-[var(--bg-elevated)] text-xs text-[var(--status-danger)] flex items-start justify-between gap-2">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={clearError}
                  aria-label="Dismiss error"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div ref={endOfChatRef} />
          </div>

          {/* Inline quick prompt strip once chat has started */}
          {messages.length > 0 && (
            <div className="px-4 py-2 border-t border-[var(--border-hairline)] flex items-center gap-1.5 overflow-x-auto academy-scroll-x shrink-0">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleQuickPrompt(prompt)}
                  className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-gold)]/70 hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="px-4 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)]/85 space-y-2 shrink-0"
          >
            {(isListening || micNote) && (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                {isListening ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--accent-gold)] font-medium">
                    <span className="w-2 h-2 rounded-full bg-[var(--accent-gold)] animate-pulse" />
                    Listening… speak your question
                  </span>
                ) : (
                  <span className="text-[var(--text-muted)]">{micNote}</span>
                )}
                {micNote && (
                  <button
                    type="button"
                    onClick={() => setMicNote(null)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMic}
                aria-label={isListening ? 'Stop voice input' : 'Ask Chester by voice'}
                title={
                  micSupported
                    ? isListening
                      ? 'Stop listening'
                      : 'Speak your question'
                    : 'Voice input unavailable in this browser'
                }
                className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  isListening
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] animate-pulse'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)]'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={isListening ? 'Listening…' : 'Ask Chester anything about chess…'}
                aria-label="Message Chester"
                className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-gold)]"
              />

              <button
                type="submit"
                disabled={isLoading || !draft.trim()}
                aria-label="Send message to Chester"
                className="w-10 h-10 rounded-lg bg-[var(--accent-gold)] text-[#1a1408] flex items-center justify-center shrink-0 hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
}
