import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { BOARD_THEMES } from '@/src/data/boardThemes';
import { CLOCK_PRESETS, INCREMENT_OPTIONS } from '@/src/engines/chess/chessClock';
import { GEMINI_STUDIO_VOICES, VOICE_STYLE_PRESETS } from '@/src/data/voices/geminiVoices';
import {
  clearVoiceCache,
  isSpeechSupported,
  listAvailableVoices,
  speakText,
  stopSpeech,
} from '@/src/services/voice/speechService';
import type {
  BoardThemeId,
  CommentaryMode,
  GeminiVoiceTone,
  ThemeMode,
  VoiceProvider,
  VoiceStylePresetId,
} from '@/src/types/domain';

export function SettingsPage() {
  const {
    authReady,
    authUser,
    syncStatus,
    signInWithGoogle,
    signOutAccount,
    syncNow,
    profile,
    preferences,
    storageProviderName,
    aiConfigured,
    updatePreferences,
    updateProfile,
    exportBackupJson,
    importBackupJson,
    resetAllData,
    notify,
  } = useAcademy();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? 'Academy Guest');
  const [confirmReset, setConfirmReset] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [toneFilter, setToneFilter] = useState<'all' | GeminiVoiceTone>('all');
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewEngine, setPreviewEngine] = useState<'gemini' | 'browser' | null>(null);
  const speechSupported = isSpeechSupported();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? 'Academy Guest');
  }, [profile?.displayName]);

  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => setVoices(listAvailableVoices());
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      stopSpeech();
    };
  }, [speechSupported]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({ displayName });
  };

  const handleExport = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chess-academy-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    notify('Backup exported as versioned JSON.', 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to import backup.', 'danger');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="pb-3 border-b border-[var(--border-hairline)]">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Manage your local guest profile, board preferences, AI commentary defaults, and IndexedDB backups.
        </p>
      </div>

      {/* Google Account & Cloud Sync */}
      <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Google Account &amp; Cloud Sync</h2>
          {authUser && (
            <span
              className={`inline-flex items-center gap-1.5 text-xs ${
                syncStatus === 'synced'
                  ? 'text-[var(--status-success)]'
                  : syncStatus === 'error'
                    ? 'text-[var(--status-danger)]'
                    : syncStatus === 'syncing'
                      ? 'text-[var(--accent-gold)]'
                      : 'text-[var(--text-muted)]'
              }`}
            >
              {syncStatus === 'syncing' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {syncStatus === 'synced' && <Cloud className="w-3.5 h-3.5" />}
              {syncStatus === 'error' && <CloudOff className="w-3.5 h-3.5" />}
              {syncStatus === 'syncing'
                ? 'Syncing…'
                : syncStatus === 'synced'
                  ? 'Cloud synced'
                  : syncStatus === 'error'
                    ? 'Sync issue'
                    : 'Connected'}
            </span>
          )}
        </div>

        {!authReady ? (
          <p className="text-xs text-[var(--text-muted)]">Checking account status…</p>
        ) : authUser ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
            <div className="flex items-center gap-3 min-w-0">
              {authUser.photoURL && (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName ?? 'Google profile'}
                  className="w-10 h-10 rounded-full border border-[var(--border-strong)] object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {authUser.displayName || profile?.displayName || 'Google Member'}
                </p>
                <p className="text-xs text-[var(--text-muted)] truncate">{authUser.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => syncNow().catch(() => undefined)}
                disabled={syncStatus === 'syncing'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent-gold)] disabled:opacity-45 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
              <button
                type="button"
                onClick={() => signOutAccount().catch(() => undefined)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-secondary)] max-w-md leading-relaxed">
              Sign in with Google to merge and sync your local progress, saved games, XP ledger, achievements, and custom videos across devices.
            </p>
            <button
              type="button"
              onClick={() => signInWithGoogle().catch(() => undefined)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" /> Sign in with Google
            </button>
          </div>
        )}

        <form onSubmit={handleSaveName} className="flex flex-wrap gap-2.5 pt-2 border-t border-[var(--border-hairline)]">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={32}
            aria-label="Player display name"
            className="flex-1 min-w-[200px] px-3 py-2 rounded-md text-sm bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] cursor-pointer"
          >
            Save Name
          </button>
        </form>
        <p className="text-xs text-[var(--text-muted)]">
          Local-first cache: <span className="font-mono-tabular text-[var(--text-secondary)]">{storageProviderName}</span>
          {authUser ? ' · Automatically mirrored to Firebase Firestore' : ' · Playing in instant guest mode'}
        </p>
      </section>

      {/* Appearance & Gameplay */}
      <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Appearance &amp; Board Preferences</h2>

        <div className="flex items-center justify-between gap-4 py-1">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Theme</p>
            <p className="text-xs text-[var(--text-muted)]">Dark Academy is the default; Light Theme tokens are included.</p>
          </div>
          <div className="flex p-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
            {(['dark', 'light'] as ThemeMode[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updatePreferences({ theme: t })}
                className={`px-3 py-1 text-xs rounded cursor-pointer capitalize ${
                  preferences.theme === t ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-muted)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 py-1">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Board Theme</p>
            <p className="text-xs text-[var(--text-muted)]">Choose between three academy chessboard materials.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {BOARD_THEMES.map((theme) => {
              const active = preferences.boardTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => updatePreferences({ boardTheme: theme.id as BoardThemeId })}
                  className={`flex items-center gap-2.5 p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="grid grid-cols-2 w-8 h-8 rounded overflow-hidden shrink-0 border border-black/30">
                    <span style={{ backgroundColor: theme.lightSquare }} />
                    <span style={{ backgroundColor: theme.darkSquare }} />
                    <span style={{ backgroundColor: theme.darkSquare }} />
                    <span style={{ backgroundColor: theme.lightSquare }} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-[var(--text-primary)] truncate">
                      {theme.name}
                    </span>
                    <span className="block text-[10px] text-[var(--text-muted)] line-clamp-1">
                      {theme.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-1">
          <label className="space-y-1">
            <span className="text-sm text-[var(--text-primary)] block">Default Clock Preset</span>
            <select
              value={preferences.defaultClockPresetId}
              onChange={(e) => updatePreferences({ defaultClockPresetId: e.target.value })}
              className="w-full px-3 py-1.5 rounded-md text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              {CLOCK_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-sm text-[var(--text-primary)] block">Default Increment</span>
            <select
              value={preferences.defaultIncrementSeconds}
              disabled={preferences.defaultClockPresetId === 'none'}
              onChange={(e) => updatePreferences({ defaultIncrementSeconds: Number(e.target.value) })}
              className="w-full px-3 py-1.5 rounded-md text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-40"
            >
              {INCREMENT_OPTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  +{sec} seconds
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Auto-Flip in Local Two-Player</p>
            <p className="text-xs text-[var(--text-muted)]">Rotate the board automatically to face the active side.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoFlipLocal}
            onChange={(e) => updatePreferences({ autoFlipLocal: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Show Coordinates</p>
            <p className="text-xs text-[var(--text-muted)]">Display file letters (a–h) and rank numbers (1–8) on the board.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.showCoordinates}
            onChange={(e) => updatePreferences({ showCoordinates: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Legal Move Highlights</p>
            <p className="text-xs text-[var(--text-muted)]">Show dots and capture rings when selecting a piece.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.showLegalMoves}
            onChange={(e) => updatePreferences({ showLegalMoves: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Board Sound Effects</p>
            <p className="text-xs text-[var(--text-muted)]">Gentle synthesized tones for moves, captures, and checks.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.soundEnabled}
            onChange={(e) => updatePreferences({ soundEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Move Trajectory Arrows</p>
            <p className="text-xs text-[var(--text-muted)]">Draw an animated from-to arrow after each move so piece paths are unmistakable.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.showMoveArrows}
            onChange={(e) => updatePreferences({ showMoveArrows: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Ghost Piece Origin</p>
            <p className="text-xs text-[var(--text-muted)]">Show a subtle outline on the square a piece just departed from.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.showGhostPiece}
            onChange={(e) => updatePreferences({ showGhostPiece: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Board Vision Overlay</p>
            <p className="text-xs text-[var(--text-muted)]">Highlight attacked, defended, and contested squares with attacker counts.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.showBoardVision}
            onChange={(e) => updatePreferences({ showBoardVision: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>
      </section>

      {/* AI Instructor & Engine Defaults */}
      <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">AI Coach &amp; Stockfish Defaults</h2>
          <span className="text-xs text-[var(--text-muted)]">
            {aiConfigured === null ? 'Checking server…' : aiConfigured ? 'Gemini configured on server' : 'Add GEMINI_API_KEY in Secrets'}
          </span>
        </div>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Auto-Explain Every Move</p>
            <p className="text-xs text-[var(--text-muted)]">Request a structured Gemini explanation after every move.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoExplainMoves}
            onChange={(e) => updatePreferences({ autoExplainMoves: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <div className="flex items-center justify-between gap-4 py-1">
          <p className="text-sm text-[var(--text-primary)]">Default Commentary Level</p>
          <select
            value={preferences.commentaryMode}
            onChange={(e) => updatePreferences({ commentaryMode: e.target.value as CommentaryMode })}
            className="px-3 py-1.5 rounded-md text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-[var(--text-primary)]">Default Stockfish Sparring Depth</span>
            <span className="font-mono-tabular text-[var(--accent-gold)]">Depth {preferences.defaultEngineDepth}</span>
          </div>
          <input
            type="range"
            min={1}
            max={12}
            value={preferences.defaultEngineDepth}
            onChange={(e) => updatePreferences({ defaultEngineDepth: Number(e.target.value) })}
            className="w-full accent-[#C9A25B]"
          />
        </div>
      </section>

      {/* Gemini AI Voice Studio & Narration */}
      <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-gold)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">AI Voice Studio (30 Gemini Voices)</h2>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {previewEngine === 'gemini'
              ? 'Active: Gemini AI Studio Voice'
              : previewEngine === 'browser'
                ? 'Active: Browser Fallback'
                : 'Streaming PCM + Lookahead Prefetch'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Voice Engine</p>
            <p className="text-xs text-[var(--text-muted)]">
              Gemini AI streams lifelike studio voices with instant browser speech fallback if offline.
            </p>
          </div>
          <div className="flex p-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
            {(
              [
                { id: 'gemini', label: 'Gemini AI Voices' },
                { id: 'browser', label: 'Browser Speech' },
              ] as Array<{ id: VoiceProvider; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePreferences({ voiceProvider: opt.id })}
                className={`px-3 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                  preferences.voiceProvider === opt.id
                    ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {preferences.voiceProvider === 'gemini' && (
          <div className="space-y-4 p-4 rounded-md bg-[var(--bg-elevated)]/60 border border-[var(--border-hairline)]">
            {/* Coaching Style Preset */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">Coaching Style Preset</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {VOICE_STYLE_PRESETS.map((preset) => {
                  const active = preferences.geminiVoiceStyle === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        updatePreferences({ geminiVoiceStyle: preset.id as VoiceStylePresetId });
                      }}
                      className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="block text-xs font-semibold text-[var(--text-primary)]">{preset.label}</span>
                      <span className="block text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* All 30 Gemini Prebuilt Voices */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Choose Studio Voice ({GEMINI_STUDIO_VOICES.length} voices)
                </p>
                <div className="flex flex-wrap gap-1">
                  {(['all', 'warm', 'clear', 'bright', 'firm', 'casual'] as const).map((group) => (
                    <button
                      key={group}
                      type="button"
                      onClick={() => setToneFilter(group)}
                      className={`px-2 py-0.5 rounded text-[11px] capitalize cursor-pointer border ${
                        toneFilter === group
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-medium'
                          : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {group}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[260px] overflow-y-auto pr-1">
                {GEMINI_STUDIO_VOICES.filter((v) => toneFilter === 'all' || v.group === toneFilter).map((voice) => {
                  const active = preferences.geminiVoiceName === voice.id;
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      onClick={() => updatePreferences({ geminiVoiceName: voice.id })}
                      className={`p-2 rounded-md border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{voice.id}</span>
                        <span className="text-[10px] text-[var(--accent-gold)] shrink-0">{voice.descriptor}</span>
                      </div>
                      <span className="block text-[10px] text-[var(--text-muted)] mt-0.5 truncate">{voice.note}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--border-hairline)] cursor-pointer">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">Lookahead Prefetch (Zero-Lag Sync)</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Quietly pre-load the next two moves while speaking so gameplay never waits for audio.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.prefetchEnabled}
                onChange={(e) => updatePreferences({ prefetchEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#C9A25B]"
              />
            </label>
          </div>
        )}

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Enable Voice Explainers</p>
            <p className="text-xs text-[var(--text-muted)]">Allow guided games, tactics, openings, encyclopedia, and lessons to speak aloud.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.voiceEnabled}
            onChange={(e) => updatePreferences({ voiceEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Auto-Speak Live Moves</p>
            <p className="text-xs text-[var(--text-muted)]">Announce each move aloud during Play Chess games.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoSpeakMoves}
            onChange={(e) => updatePreferences({ autoSpeakMoves: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <div>
            <p className="text-sm text-[var(--text-primary)]">Auto-Speak Coach Takeaways</p>
            <p className="text-xs text-[var(--text-muted)]">Read Gemini move commentary takeaways aloud when they arrive.</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoSpeakCommentary}
            onChange={(e) => updatePreferences({ autoSpeakCommentary: e.target.checked })}
            className="w-4 h-4 accent-[#C9A25B]"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-primary)]">Speech Speed</span>
              <span className="font-mono-tabular text-[var(--accent-gold)]">{preferences.speechRate.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.6}
              step={0.1}
              value={preferences.speechRate}
              onChange={(e) => updatePreferences({ speechRate: Number(e.target.value) })}
              className="w-full accent-[#C9A25B]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-primary)]">Speech Volume</span>
              <span className="font-mono-tabular text-[var(--accent-gold)]">{Math.round(preferences.speechVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={preferences.speechVolume}
              onChange={(e) => updatePreferences({ speechVolume: Number(e.target.value) })}
              className="w-full accent-[#C9A25B]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[var(--text-muted)] block" htmlFor="voice-selector">
            Browser Fallback Voice {speechSupported ? '' : '(unavailable in this browser)'}
          </label>
          <select
            id="voice-selector"
            value={preferences.preferredVoiceName}
            disabled={!speechSupported}
            onChange={(e) => updatePreferences({ preferredVoiceName: e.target.value })}
            className="w-full px-3 py-2 rounded-md text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-45"
          >
            <option value="">System Default Voice</option>
            {voices.map((v) => (
              <option key={`${v.name}-${v.lang}`} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={previewBusy}
            onClick={async () => {
              setPreviewBusy(true);
              try {
                await speakText(
                  'Welcome to Chess Academy. White opens with pawn to e4, claiming the center and opening lines for the bishop and queen.',
                  {
                    provider: preferences.voiceProvider,
                    geminiVoice: preferences.geminiVoiceName,
                    geminiStyle: preferences.geminiVoiceStyle,
                    rate: preferences.speechRate,
                    volume: preferences.speechVolume,
                    voiceName: preferences.preferredVoiceName,
                    onEngineUsed: (engine) => setPreviewEngine(engine),
                    onStart: () => setPreviewBusy(false),
                    onEnd: () => setPreviewBusy(false),
                  }
                );
              } finally {
                setPreviewBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-55 cursor-pointer"
          >
            {previewBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            Preview {preferences.voiceProvider === 'gemini' ? preferences.geminiVoiceName : 'Browser Voice'}
          </button>

          <button
            type="button"
            onClick={() => {
              clearVoiceCache();
              notify('Voice audio cache cleared.', 'info');
            }}
            className="px-3 py-2 rounded-md text-xs border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            Clear Audio Cache
          </button>
        </div>
      </section>

      {/* Local Backup & Reset */}
      <section className="p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Backup &amp; Migration</h2>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Export your complete Chess Academy progress (profile, lessons, quizzes, games, XP ledger, and achievements) as a versioned JSON archive for safekeeping or future cloud migration.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-gold)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON Backup
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-gold)] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import JSON Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)]">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--status-danger)] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset all local data
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="text-[var(--text-secondary)]">Clear all local games, lessons, and XP?</span>
              <button
                type="button"
                onClick={async () => {
                  await resetAllData();
                  setConfirmReset(false);
                }}
                className="px-3 py-1 rounded bg-[var(--status-danger)] text-white font-medium cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1 rounded border border-[var(--border-strong)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
