import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Loader2,
  Play,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { GEMINI_STUDIO_VOICES } from '@/src/data/voices/geminiVoices';
import { speakText, stopSpeech } from '@/src/services/voice/speechService';
import type { GeminiVoiceTone, VoiceStylePresetId } from '@/src/types/domain';

interface VoicePickerPopoverProps {
  value: string;
  onChange: (voiceId: string) => void;
  stylePreset?: VoiceStylePresetId;
  speechRate?: number;
  speechVolume?: number;
  preferredBrowserVoice?: string;
  disabled?: boolean;
}

const TONE_TABS: Array<{ id: 'all' | GeminiVoiceTone; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'warm', label: 'Warm' },
  { id: 'clear', label: 'Clear' },
  { id: 'bright', label: 'Bright' },
  { id: 'firm', label: 'Firm' },
  { id: 'casual', label: 'Casual' },
];

const VIEWPORT_MARGIN = 12;
const POPOVER_GAP = 8;
const PREFERRED_WIDTH = 324;
const PREFERRED_MAX_HEIGHT = 380;

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

export function VoicePickerPopover({
  value,
  onChange,
  stylePreset = 'warm_mentor',
  speechRate = 1,
  speechVolume = 0.9,
  preferredBrowserVoice = '',
  disabled = false,
}: VoicePickerPopoverProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [tone, setTone] = useState<'all' | GeminiVoiceTone>('all');
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewStatus, setPreviewStatus] = useState<'loading' | 'playing' | null>(null);

  const activeVoice = useMemo(
    () => GEMINI_STUDIO_VOICES.find((v) => v.id === value) ?? GEMINI_STUDIO_VOICES[0],
    [value]
  );

  const filteredVoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GEMINI_STUDIO_VOICES.filter((v) => {
      if (tone !== 'all' && v.group !== tone) return false;
      if (!q) return true;
      return (
        v.id.toLowerCase().includes(q) ||
        v.descriptor.toLowerCase().includes(q) ||
        v.note.toLowerCase().includes(q) ||
        v.group.toLowerCase().includes(q)
      );
    });
  }, [query, tone]);

  const computePlacement = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const width = Math.min(PREFERRED_WIDTH, vw - VIEWPORT_MARGIN * 2);
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN - POPOVER_GAP;
    const spaceAbove = rect.top - VIEWPORT_MARGIN - POPOVER_GAP;

    // Flip upward whenever bottom space is tighter than preferred height and above offers more room
    const openUp = spaceBelow < 320 && spaceAbove > spaceBelow;
    const available = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(180, Math.min(PREFERRED_MAX_HEIGHT, available));

    // Align right edge to trigger when possible, clamped neatly inside window bounds
    let left = rect.right - width;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - width - VIEWPORT_MARGIN));

    if (openUp) {
      setCoords({
        bottom: vh - rect.top + POPOVER_GAP,
        left,
        width,
        maxHeight,
        openUp: true,
      });
    } else {
      setCoords({
        top: rect.bottom + POPOVER_GAP,
        left,
        width,
        maxHeight,
        openUp: false,
      });
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    computePlacement();
    const frame = requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));

    const handleReposition = () => computePlacement();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setPreviewingId(null);
      setPreviewStatus(null);
    }
  }, [open]);

  const handlePreview = async (e: React.MouseEvent, voiceId: string) => {
    e.stopPropagation();
    if (previewingId === voiceId && previewStatus) {
      stopSpeech();
      setPreviewingId(null);
      setPreviewStatus(null);
      return;
    }

    setPreviewingId(voiceId);
    setPreviewStatus('loading');
    try {
      await speakText(`Hello, I am ${voiceId}, ready to guide your chess study.`, {
        provider: 'gemini',
        geminiVoice: voiceId,
        geminiStyle: stylePreset,
        rate: speechRate,
        volume: speechVolume,
        voiceName: preferredBrowserVoice,
        onStart: () => setPreviewStatus('playing'),
        onEnd: () => {
          setPreviewingId((cur) => (cur === voiceId ? null : cur));
          setPreviewStatus((cur) => (cur ? null : cur));
        },
      });
    } catch {
      setPreviewingId(null);
      setPreviewStatus(null);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select Gemini AI voice"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 ${
          open
            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--text-primary)]'
            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
        }`}
      >
        <Sparkles className="w-3 h-3 text-[var(--accent-gold)] shrink-0" />
        <span className="font-medium max-w-[92px] truncate">{activeVoice.id}</span>
        <span className="hidden sm:inline text-[10px] text-[var(--text-muted)]">
          {activeVoice.descriptor}
        </span>
        <ChevronDown
          className={`w-3 h-3 text-[var(--text-muted)] transition-transform duration-150 shrink-0 ${
            open ? 'rotate-180 text-[var(--accent-gold)]' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="AI Studio Voice Picker"
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              zIndex: 80,
              transformOrigin: coords.openUp ? 'bottom right' : 'top right',
            }}
            className="animate-popover-in flex flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-[0_24px_64px_rgba(0,0,0,0.58)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-3.5 pt-3 pb-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 shrink-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    AI Studio Voices
                  </span>
                  <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                    · {filteredVoices.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close voice picker"
                  className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Search */}
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search voice or tone…"
                  aria-label="Search voices"
                  className="w-full pl-8 pr-7 py-1.5 rounded-md text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-gold)]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Tone Filter Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto academy-scroll-x pb-0.5">
                {TONE_TABS.map((t) => {
                  const active = tone === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTone(t.id)}
                      className={`px-2 py-1 text-[11px] rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Voice List */}
            <div
              role="listbox"
              aria-label="Available Gemini voices"
              className="flex-1 min-h-0 overflow-y-auto academy-scroll p-1.5 space-y-0.5"
            >
              {filteredVoices.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No voices match &ldquo;{query}&rdquo;
                </p>
              ) : (
                filteredVoices.map((voice) => {
                  const selected = voice.id === value;
                  const isPreviewing = previewingId === voice.id;
                  return (
                    <div
                      key={voice.id}
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange(voice.id);
                        setOpen(false);
                      }}
                      className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors cursor-pointer border ${
                        selected
                          ? 'bg-[var(--accent-gold-soft)] border-[var(--accent-gold)]/45'
                          : 'border-transparent hover:bg-[var(--bg-surface)] hover:border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-semibold truncate ${
                              selected ? 'text-[var(--accent-gold)]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {voice.id}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                            · {voice.descriptor}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {voice.note}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handlePreview(e, voice.id)}
                          aria-label={`Preview ${voice.id}`}
                          title={`Preview ${voice.id}`}
                          className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                            isPreviewing
                              ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {isPreviewing && previewStatus === 'loading' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : isPreviewing && previewStatus === 'playing' ? (
                            <Volume2 className="w-3 h-3" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                        </button>
                        <span className="w-4 flex items-center justify-center">
                          {selected && <Check className="w-3.5 h-3.5 text-[var(--accent-gold)]" />}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
