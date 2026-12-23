import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CURATED_VIDEOS } from '@/src/data/videos/curatedVideos';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { usePublishChesterContext } from '@/src/contexts/ChesterContext';
import { createId } from '@/src/repositories/AcademyRepository';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeThumbnailUrl,
  extractYouTubeId,
} from '@/src/utils/youtube';
import { isSpeechSupported, speakText, stopSpeech } from '@/src/services/voice/speechService';
import type { VideoCategory, VideoRecord } from '@/src/types/domain';

const CATEGORIES: Array<{ id: 'all' | VideoCategory | 'saved'; label: string }> = [
  { id: 'all', label: 'All Videos' },
  { id: 'foundations', label: 'Foundations' },
  { id: 'openings', label: 'Openings' },
  { id: 'tactics', label: 'Tactics' },
  { id: 'endgames', label: 'Endgames' },
  { id: 'classics', label: 'Classic Games' },
  { id: 'saved', label: 'My Saved URLs' },
];

export function VideoLibraryPage() {
  const { videos, saveVideo, deleteVideo, preferences, notify } = useAcademy();

  const mergedCatalog = useMemo<VideoRecord[]>(() => {
    const savedById = new Map(videos.map((v) => [v.id, v]));
    const curatedMerged = CURATED_VIDEOS.map((cur) => {
      const saved = savedById.get(cur.id);
      if (!saved) return cur;
      return {
        ...cur,
        watched: saved.watched,
        note: saved.note,
        updatedAt: saved.updatedAt,
      };
    });
    const customList = videos.filter((v) => v.isCustom);
    return [...customList, ...curatedMerged];
  }, [videos]);

  const [selectedId, setSelectedId] = useState<string>(CURATED_VIDEOS[0].id);
  const [categoryFilter, setCategoryFilter] = useState<'all' | VideoCategory | 'saved'>('all');
  const [search, setSearch] = useState('');
  const [speakingSummary, setSpeakingSummary] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [channelInput, setChannelInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<VideoCategory>('custom');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const activeVideo = useMemo(
    () => mergedCatalog.find((v) => v.id === selectedId) ?? mergedCatalog[0] ?? null,
    [mergedCatalog, selectedId]
  );

  const [draftNote, setDraftNote] = useState(activeVideo?.note ?? '');
  const [editingVideoId, setEditingVideoId] = useState<string | null>(activeVideo?.id ?? null);

  if (activeVideo && editingVideoId !== activeVideo.id) {
    setEditingVideoId(activeVideo.id);
    setDraftNote(activeVideo.note ?? '');
  }

  const chesterContext = useMemo(
    () =>
      activeVideo
        ? {
            route: 'videos' as const,
            title: activeVideo.title,
            subtitle: `${activeVideo.channel} · ${activeVideo.category}`,
            extraNotes: activeVideo.summary,
            quickPrompts: [
              `Summarize the key lessons of "${activeVideo.title}"`,
              'Give me a quick practice question on this topic',
              'Which Academy lesson or opening connects to this video?',
            ],
          }
        : null,
    [activeVideo]
  );
  usePublishChesterContext(chesterContext);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedCatalog.filter((v) => {
      if (categoryFilter === 'saved' && !v.isCustom) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'saved' && v.category !== categoryFilter) return false;
      if (!q) return true;
      return `${v.title} ${v.channel} ${v.summary} ${v.note}`.toLowerCase().includes(q);
    });
  }, [categoryFilter, mergedCatalog, search]);

  const watchedCount = mergedCatalog.filter((v) => v.watched).length;
  const previewYoutubeId = extractYouTubeId(urlInput);

  const handleToggleWatched = async (video: VideoRecord) => {
    await saveVideo({
      ...video,
      watched: !video.watched,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveNote = async () => {
    if (!activeVideo) return;
    await saveVideo({
      ...activeVideo,
      note: draftNote.trim().slice(0, 1000),
      updatedAt: new Date().toISOString(),
    });
    notify('Video note saved.', 'success');
  };

  const handleReadSummary = async () => {
    if (!activeVideo) return;
    if (speakingSummary) {
      stopSpeech();
      setSpeakingSummary(false);
      return;
    }
    if (!isSpeechSupported()) {
      notify('Browser voice synthesis is unavailable on this device.', 'info');
      return;
    }
    setSpeakingSummary(true);
    await speakText(`${activeVideo.title}. ${activeVideo.summary || activeVideo.note}`, {
      provider: preferences.voiceProvider,
      geminiVoice: preferences.geminiVoiceName,
      geminiStyle: preferences.geminiVoiceStyle,
      rate: preferences.speechRate,
      volume: preferences.speechVolume,
      voiceName: preferences.preferredVoiceName,
    });
    setSpeakingSummary(false);
  };

  const handleAddCustomVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    const ytId = extractYouTubeId(urlInput);
    if (!ytId) {
      setFormError('Please enter a valid YouTube link (e.g. youtube.com/watch?v=... or youtu.be/...).');
      return;
    }
    const cleanTitle = titleInput.trim().slice(0, 140) || 'Saved Chess Video';
    const now = new Date().toISOString();
    const record: VideoRecord = {
      id: createId('vid'),
      youtubeId: ytId,
      title: cleanTitle,
      channel: channelInput.trim().slice(0, 100) || 'YouTube',
      category: categoryInput,
      difficulty: 'beginner',
      durationLabel: 'YouTube',
      summary: noteInput.trim().slice(0, 600),
      watched: false,
      note: noteInput.trim().slice(0, 1000),
      isCustom: true,
      createdAt: now,
      updatedAt: now,
    };
    await saveVideo(record);
    setSelectedId(record.id);
    setAddOpen(false);
    setUrlInput('');
    setTitleInput('');
    setChannelInput('');
    setNoteInput('');
    setCategoryInput('custom');
    setFormError(null);
    notify('Added video to your library.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Video Library
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Watch curated chess tutorials directly in Chess Academy or save your own YouTube links.{' '}
            <span className="font-mono-tabular text-[var(--accent-gold)]">
              {watchedCount}/{mergedCatalog.length} watched
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setAddOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add YouTube Video
        </button>
      </div>

      {/* Featured Embedded Player */}
      {activeVideo && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 rounded-lg overflow-hidden border border-[var(--border-hairline)] bg-black aspect-video">
            <iframe
              key={activeVideo.youtubeId}
              src={buildYouTubeEmbedUrl(activeVideo.youtubeId)}
              title={activeVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              loading="lazy"
              className="w-full h-full border-0"
            />
          </div>

          <div className="lg:col-span-4 p-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <span>{activeVideo.category}</span>
                <span className="font-mono-tabular">{activeVideo.durationLabel}</span>
              </div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)] leading-snug">
                {activeVideo.title}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {activeVideo.channel} · <span className="capitalize">{activeVideo.difficulty}</span>
              </p>
            </div>

            {activeVideo.summary && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {activeVideo.summary}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleToggleWatched(activeVideo)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border cursor-pointer ${
                  activeVideo.watched
                    ? 'border-[var(--status-success)] bg-[var(--status-success-soft)] text-[var(--status-success)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-[var(--text-primary)]'
                }`}
              >
                {activeVideo.watched ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                {activeVideo.watched ? 'Watched' : 'Mark Watched'}
              </button>

              <button
                type="button"
                onClick={handleReadSummary}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] cursor-pointer"
              >
                {speakingSummary ? <VolumeX className="w-3.5 h-3.5 text-[var(--accent-gold)]" /> : <Volume2 className="w-3.5 h-3.5" />}
                {speakingSummary ? 'Stop Audio' : 'Read Aloud'}
              </button>

              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.youtubeId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ExternalLink className="w-3.5 h-3.5" /> YouTube
              </a>
            </div>

            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
              <label className="text-[11px] font-medium text-[var(--text-muted)] block">
                Personal study note
              </label>
              <textarea
                rows={3}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                onBlur={() => {
                  if (draftNote !== activeVideo.note) {
                    handleSaveNote().catch(() => undefined);
                  }
                }}
                maxLength={1000}
                placeholder="Jot down key takeaways or timestamps…"
                className="w-full p-2.5 rounded-md text-xs bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] resize-y"
              />
              <button
                type="button"
                onClick={handleSaveNote}
                className="px-3 py-1.5 rounded text-[11px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-gold)] cursor-pointer"
              >
                Save Note
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
                categoryFilter === cat.id
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search videos…"
            aria-label="Search videos"
            className="w-full pl-8 pr-3 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          />
        </div>
      </div>

      {/* Video Grid */}
      {filteredVideos.length === 0 ? (
        <div className="py-12 text-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">No videos in this view yet</p>
          <p className="text-xs text-[var(--text-muted)]">
            Try switching categories or paste any YouTube tutorial URL to save it here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVideos.map((video) => {
            const isActive = activeVideo?.id === video.id;
            return (
              <div
                key={video.id}
                className={`rounded-lg border overflow-hidden bg-[var(--bg-surface)] flex flex-col transition-colors ${
                  isActive ? 'border-[var(--accent-gold)]' : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    stopSpeech();
                    setSpeakingSummary(false);
                    setSelectedId(video.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-left cursor-pointer group"
                >
                  <div className="relative aspect-video bg-black overflow-hidden">
                    <img
                      src={buildYouTubeThumbnailUrl(video.youtubeId)}
                      alt={video.title}
                      loading="lazy"
                      className="w-full h-full object-cover opacity-90 group-hover:opacity-100 group-hover:scale-[1.02] transition-all duration-200"
                    />
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono-tabular text-white">
                      {video.durationLabel}
                    </span>
                  </div>
                  <div className="p-3.5 space-y-1">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug">
                      {video.title}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {video.channel} · <span className="capitalize">{video.category}</span>
                    </p>
                  </div>
                </button>

                <div className="mt-auto px-3.5 pb-3 pt-1 flex items-center justify-between gap-2 text-xs">
                  <span className={video.watched ? 'text-[var(--status-success)] inline-flex items-center gap-1' : 'text-[var(--text-muted)]'}>
                    {video.watched ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Watched
                      </>
                    ) : (
                      video.isCustom ? 'Saved URL' : 'Curated'
                    )}
                  </span>

                  {video.isCustom && (
                    pendingDeleteId === video.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteVideo(video.id);
                            setPendingDeleteId(null);
                            if (selectedId === video.id) setSelectedId(CURATED_VIDEOS[0].id);
                          }}
                          className="px-2 py-0.5 rounded bg-[var(--status-danger)] text-white text-[11px] font-medium cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="text-[11px] text-[var(--text-muted)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(video.id)}
                        aria-label={`Remove ${video.title}`}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Custom YouTube URL Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-video-title"
        >
          <form
            onSubmit={handleAddCustomVideo}
            className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden animate-academy-in"
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h2 id="add-video-title" className="text-sm font-semibold text-[var(--text-primary)]">
                Add YouTube Video
              </h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close add video dialog"
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-secondary)]">YouTube URL or Video ID</span>
                <input
                  type="text"
                  required
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
              </label>

              {previewYoutubeId && (
                <div className="rounded overflow-hidden border border-[var(--border-hairline)] aspect-video bg-black">
                  <img
                    src={buildYouTubeThumbnailUrl(previewYoutubeId)}
                    alt="YouTube preview thumbnail"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-[var(--text-secondary)]">Title</span>
                <input
                  type="text"
                  maxLength={140}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Italian Game Basics"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[var(--text-secondary)]">Channel (optional)</span>
                  <input
                    type="text"
                    maxLength={100}
                    value={channelInput}
                    onChange={(e) => setChannelInput(e.target.value)}
                    placeholder="Creator name"
                    className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[var(--text-secondary)]">Category</span>
                  <select
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value as VideoCategory)}
                    className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    <option value="custom">My Saved URLs</option>
                    <option value="foundations">Foundations</option>
                    <option value="openings">Openings</option>
                    <option value="tactics">Tactics</option>
                    <option value="endgames">Endgames</option>
                    <option value="classics">Classic Games</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[var(--text-secondary)]">Notes / Summary (optional)</span>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Why you saved this video…"
                  className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] resize-y"
                />
              </label>

              {formError && (
                <div className="p-2.5 rounded border border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-3.5 py-2 rounded border border-[var(--border-hairline)] hover:border-[var(--border-strong)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded font-semibold bg-[var(--accent-gold)] text-[var(--accent-gold-contrast)] hover:bg-[var(--accent-gold-hover)] cursor-pointer"
                >
                  Save Video
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
