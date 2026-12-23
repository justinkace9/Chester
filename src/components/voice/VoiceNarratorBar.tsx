import React from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RotateCw,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { WalkthroughStatus } from '@/src/hooks/useNarratedWalkthrough';
import { VoicePickerPopover } from './VoicePickerPopover';
import type { VoiceProvider, VoiceStylePresetId } from '@/src/types/domain';

interface VoiceNarratorBarProps {
  status: WalkthroughStatus;
  isSpeaking: boolean;
  isBuffering?: boolean;
  isCurrentReady?: boolean;
  error?: string | null;
  activeEngine?: 'gemini' | 'browser' | null;
  narratorName?: string;
  speechSupported: boolean;
  voiceEnabled: boolean;
  voiceProvider?: VoiceProvider;
  geminiVoiceName?: string;
  geminiVoiceStyle?: VoiceStylePresetId;
  speechRate: number;
  speechVolume?: number;
  preferredVoiceName?: string;
  currentStepLabel: string;
  canStepPrev: boolean;
  canStepNext: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop?: () => void;
  onRetry?: () => void;
  onAskChester?: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSpeakCurrent: () => void;
  onToggleVoice: () => void;
  onRateChange: (rate: number) => void;
  onGeminiVoiceChange?: (voice: string) => void;
  className?: string;
}

const SPEED_OPTIONS = [0.8, 1.0, 1.25, 1.5];

export function VoiceNarratorBar({
  status,
  isSpeaking,
  isBuffering = false,
  isCurrentReady = false,
  error = null,
  activeEngine = null,
  narratorName = 'Chester',
  speechSupported,
  voiceEnabled,
  voiceProvider = 'gemini',
  geminiVoiceName,
  geminiVoiceStyle,
  speechRate,
  speechVolume,
  preferredVoiceName,
  currentStepLabel,
  canStepPrev,
  canStepNext,
  onPlay,
  onPause,
  onStop,
  onRetry,
  onAskChester,
  onPrev,
  onNext,
  onSpeakCurrent,
  onToggleVoice,
  onRateChange,
  onGeminiVoiceChange,
  className = '',
}: VoiceNarratorBarProps) {
  const showWarmReadyDot = voiceEnabled && voiceProvider === 'gemini' && !error;

  return (
    <div
      className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs overflow-hidden ${className}`}
    >
      <div className="p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {status === 'playing' ? (
            <button
              type="button"
              onClick={onPause}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={onPlay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" /> {status === 'paused' ? 'Resume' : 'Narrated Play'}
            </button>
          )}

          {onStop && status !== 'idle' && (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop walkthrough"
              className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onPrev}
            disabled={!canStepPrev}
            aria-label="Previous step"
            className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!canStepNext}
            aria-label="Next step"
            className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onSpeakCurrent}
            disabled={!speechSupported || !voiceEnabled}
            title={`Ask ${narratorName} to read current step aloud`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {isBuffering ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-gold)]" />
            ) : (
              <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'text-[var(--accent-gold)]' : ''}`} />
            )}
            <span className="hidden sm:inline">{isBuffering ? 'Loading' : 'Speak'}</span>
          </button>

          {onAskChester && (
            <button
              type="button"
              onClick={onAskChester}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--accent-gold)]/70 bg-[var(--accent-gold-soft)]/50 text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] font-medium cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              <span className="hidden sm:inline">Ask {narratorName}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live Chester voice status & readiness */}
          <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[var(--text-muted)] whitespace-nowrap">
            {isSpeaking ? (
              <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                <span className="w-[2px] h-1.5 bg-[var(--accent-gold)] animate-pulse" />
                <span className="w-[2px] h-3 bg-[var(--accent-gold)] animate-pulse" />
                <span className="w-[2px] h-2 bg-[var(--accent-gold)] animate-pulse" />
              </span>
            ) : isBuffering ? (
              <Loader2 className="w-3 h-3 animate-spin text-[var(--accent-gold)]" />
            ) : showWarmReadyDot ? (
              <span
                className={`w-2 h-2 rounded-full ${
                  isCurrentReady ? 'bg-[var(--status-success)]' : 'bg-[var(--accent-gold)]/65 animate-pulse'
                }`}
                title={isCurrentReady ? `${narratorName} clip ready for instant playback` : `Warming ${narratorName} voice…`}
              />
            ) : activeEngine === 'gemini' ? (
              <Sparkles className="w-3 h-3 text-[var(--accent-gold)]" />
            ) : null}
            <span>{currentStepLabel}</span>
            {showWarmReadyDot && (
              <span className="hidden md:inline text-[10px] text-[var(--text-muted)]">
                · {narratorName} {isCurrentReady ? 'ready' : 'warming'}
              </span>
            )}
          </span>

          {voiceProvider === 'gemini' && onGeminiVoiceChange && geminiVoiceName && (
            <VoicePickerPopover
              value={geminiVoiceName}
              onChange={onGeminiVoiceChange}
              stylePreset={geminiVoiceStyle}
              speechRate={speechRate}
              speechVolume={speechVolume}
              preferredBrowserVoice={preferredVoiceName}
            />
          )}

          <select
            value={speechRate}
            onChange={(e) => onRateChange(Number(e.target.value))}
            aria-label="Voice narration speed"
            className="px-2 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-mono-tabular cursor-pointer"
          >
            {SPEED_OPTIONS.map((spd) => (
              <option key={spd} value={spd}>
                {spd.toFixed(spd === 1 || spd === 1.5 ? 1 : 2)}×
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? 'Mute voice narration' : 'Enable voice narration'}
            title={voiceEnabled ? 'Voice enabled' : 'Voice muted'}
            className={`p-1.5 rounded-md border cursor-pointer ${
              voiceEnabled && speechSupported
                ? 'border-[var(--accent-gold)]/60 text-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                : 'border-[var(--border-hairline)] text-[var(--text-muted)] bg-[var(--bg-elevated)]'
            }`}
          >
            {voiceEnabled && speechSupported ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Inline strict-Gemini retry prompt (never silent fallback to browser speech) */}
      {error && (
        <div className="px-3 py-2 border-t border-[var(--status-danger)]/40 bg-[var(--status-danger-soft)]/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-primary)]">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0" />
            <span className="truncate">{error}</span>
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--accent-gold)] bg-[var(--bg-elevated)] text-[var(--accent-gold)] font-semibold hover:bg-[var(--accent-gold-soft)] cursor-pointer shrink-0"
            >
              <RotateCw className="w-3 h-3" /> Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
