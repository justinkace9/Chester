import type {
  AchievementRecord,
  BoardThemeId,
  ExportBundleV1,
  GameMode,
  GameRecord,
  LessonProgressRecord,
  OpeningProgressRecord,
  PuzzleProgressRecord,
  QuizResultRecord,
  UserPreferences,
  UserProfile,
  VideoRecord,
  VoiceStylePresetId,
  XPTransaction,
} from '@/src/types/domain';
import {
  DEFAULT_GEMINI_VOICE,
  DEFAULT_VOICE_STYLE,
  isValidGeminiVoice,
  VOICE_STYLE_MAP,
} from '@/src/data/voices/geminiVoices';
import type { PreferenceProvider, StorageProvider } from '@/src/services/storage/StorageProvider';
import { IndexedDBProvider } from '@/src/services/storage/IndexedDBProvider';
import { LocalStorageProvider } from '@/src/services/storage/LocalStorageProvider';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  boardTheme: 'slate_walnut',
  commentaryMode: 'beginner',
  autoExplainMoves: true,
  defaultEngineDepth: 4,
  defaultClockPresetId: 'none',
  defaultIncrementSeconds: 0,
  autoFlipLocal: false,
  soundEnabled: true,
  showCoordinates: true,
  showLegalMoves: true,
  showMoveArrows: true,
  showGhostPiece: true,
  showBoardVision: false,
  sidebarCollapsed: false,
  coachDrawerOpen: true,
  voiceEnabled: true,
  voiceProvider: 'gemini',
  geminiVoiceName: DEFAULT_GEMINI_VOICE,
  geminiVoiceStyle: DEFAULT_VOICE_STYLE,
  prefetchEnabled: true,
  autoSpeakMoves: false,
  autoSpeakCommentary: false,
  speechRate: 1.0,
  speechVolume: 1.0,
  preferredVoiceName: '',
};

const VALID_BOARD_THEMES: BoardThemeId[] = ['slate_walnut', 'club_forest', 'obsidian_stone'];
const VALID_CLOCK_PRESETS = new Set(['none', '1m', '3m', '5m', '10m', '15m', '30m']);

export function normalizeGameMode(mode: GameMode): Exclude<GameMode, 'local_free'> {
  return mode === 'local_free' ? 'practice' : mode;
}

export const CURRENT_SCHEMA_VERSION = 1;
const PROFILE_ID = 'local_guest_profile';
const PREFS_KEY = 'preferences_v1';

export function todayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetweenDateKeys(a: string, b: string): number {
  const d1 = new Date(`${a}T00:00:00Z`).getTime();
  const d2 = new Date(`${b}T00:00:00Z`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return 0;
  return Math.round((d2 - d1) / 86_400_000);
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export class AcademyRepository {
  private readonly storage: StorageProvider;
  private readonly prefs: PreferenceProvider;

  constructor(storage?: StorageProvider, prefs?: PreferenceProvider) {
    this.storage = storage ?? new IndexedDBProvider();
    this.prefs = prefs ?? new LocalStorageProvider();
  }

  get providerName(): string {
    return this.storage.providerName;
  }

  async init(): Promise<void> {
    await this.storage.init();
  }

  // ---- Preferences (LocalStorage) ----
  getPreferences(): UserPreferences {
    const raw = this.prefs.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    try {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        theme: parsed.theme === 'light' ? 'light' : 'dark',
        boardTheme: VALID_BOARD_THEMES.includes(parsed.boardTheme as BoardThemeId)
          ? (parsed.boardTheme as BoardThemeId)
          : 'slate_walnut',
        commentaryMode:
          parsed.commentaryMode === 'intermediate' || parsed.commentaryMode === 'advanced'
            ? parsed.commentaryMode
            : 'beginner',
        autoExplainMoves: typeof parsed.autoExplainMoves === 'boolean' ? parsed.autoExplainMoves : true,
        defaultEngineDepth:
          typeof parsed.defaultEngineDepth === 'number' && parsed.defaultEngineDepth >= 1 && parsed.defaultEngineDepth <= 16
            ? Math.round(parsed.defaultEngineDepth)
            : 4,
        defaultClockPresetId:
          typeof parsed.defaultClockPresetId === 'string' && VALID_CLOCK_PRESETS.has(parsed.defaultClockPresetId)
            ? parsed.defaultClockPresetId
            : 'none',
        defaultIncrementSeconds:
          typeof parsed.defaultIncrementSeconds === 'number' &&
          parsed.defaultIncrementSeconds >= 0 &&
          parsed.defaultIncrementSeconds <= 60
            ? Math.round(parsed.defaultIncrementSeconds)
            : 0,
        autoFlipLocal: typeof parsed.autoFlipLocal === 'boolean' ? parsed.autoFlipLocal : false,
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        showCoordinates: typeof parsed.showCoordinates === 'boolean' ? parsed.showCoordinates : true,
        showLegalMoves: typeof parsed.showLegalMoves === 'boolean' ? parsed.showLegalMoves : true,
        showMoveArrows: typeof parsed.showMoveArrows === 'boolean' ? parsed.showMoveArrows : true,
        showGhostPiece: typeof parsed.showGhostPiece === 'boolean' ? parsed.showGhostPiece : true,
        showBoardVision: typeof parsed.showBoardVision === 'boolean' ? parsed.showBoardVision : false,
        sidebarCollapsed: typeof parsed.sidebarCollapsed === 'boolean' ? parsed.sidebarCollapsed : false,
        coachDrawerOpen: typeof parsed.coachDrawerOpen === 'boolean' ? parsed.coachDrawerOpen : true,
        voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
        voiceProvider: parsed.voiceProvider === 'browser' ? 'browser' : 'gemini',
        geminiVoiceName:
          typeof parsed.geminiVoiceName === 'string' && isValidGeminiVoice(parsed.geminiVoiceName)
            ? parsed.geminiVoiceName
            : DEFAULT_GEMINI_VOICE,
        geminiVoiceStyle:
          typeof parsed.geminiVoiceStyle === 'string' && VOICE_STYLE_MAP.has(parsed.geminiVoiceStyle as VoiceStylePresetId)
            ? (parsed.geminiVoiceStyle as VoiceStylePresetId)
            : DEFAULT_VOICE_STYLE,
        prefetchEnabled: typeof parsed.prefetchEnabled === 'boolean' ? parsed.prefetchEnabled : true,
        autoSpeakMoves: typeof parsed.autoSpeakMoves === 'boolean' ? parsed.autoSpeakMoves : false,
        autoSpeakCommentary: typeof parsed.autoSpeakCommentary === 'boolean' ? parsed.autoSpeakCommentary : false,
        speechRate:
          typeof parsed.speechRate === 'number' && parsed.speechRate >= 0.6 && parsed.speechRate <= 1.8
            ? Number(parsed.speechRate.toFixed(2))
            : 1.0,
        speechVolume:
          typeof parsed.speechVolume === 'number' && parsed.speechVolume >= 0 && parsed.speechVolume <= 1
            ? Number(parsed.speechVolume.toFixed(2))
            : 1.0,
        preferredVoiceName: typeof parsed.preferredVoiceName === 'string' ? parsed.preferredVoiceName.slice(0, 120) : '',
      };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  }

  savePreferences(next: UserPreferences): void {
    this.prefs.setItem(PREFS_KEY, JSON.stringify(next));
  }

  // ---- Profile (IndexedDB) ----
  async getOrCreateProfile(): Promise<UserProfile> {
    await this.init();
    const existing = await this.storage.get<UserProfile>('profiles', PROFILE_ID);
    const today = todayDateKey();

    if (existing) {
      const gap = daysBetweenDateKeys(existing.lastActiveDate, today);
      let nextStreak = existing.currentStreak;
      let changed = false;

      if (gap === 1) {
        nextStreak = existing.currentStreak + 1;
        changed = true;
      } else if (gap > 1) {
        nextStreak = 1;
        changed = true;
      } else if (gap < 0) {
        // Guard against system clock rollback
        changed = false;
      }

      if (changed) {
        const updated: UserProfile = {
          ...existing,
          lastActiveDate: today,
          currentStreak: nextStreak,
          longestStreak: Math.max(existing.longestStreak, nextStreak),
          updatedAt: new Date().toISOString(),
        };
        await this.storage.put('profiles', updated);
        return updated;
      }
      return existing;
    }

    const now = new Date().toISOString();
    const fresh: UserProfile = {
      id: PROFILE_ID,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      displayName: 'Academy Guest',
      avatarId: 'knight',
      createdAt: now,
      updatedAt: now,
      lastActiveDate: today,
      currentStreak: 1,
      longestStreak: 1,
      totalStudyMinutes: 0,
      isGuest: true,
    };
    await this.storage.put('profiles', fresh);
    return fresh;
  }

  async updateProfile(patch: Partial<Pick<UserProfile, 'displayName' | 'avatarId' | 'totalStudyMinutes'>>): Promise<UserProfile> {
    const profile = await this.getOrCreateProfile();
    const cleanName = patch.displayName?.trim().slice(0, 32);
    const updated: UserProfile = {
      ...profile,
      displayName: cleanName || profile.displayName,
      avatarId: patch.avatarId ?? profile.avatarId,
      totalStudyMinutes:
        typeof patch.totalStudyMinutes === 'number'
          ? Math.max(0, Math.round(patch.totalStudyMinutes))
          : profile.totalStudyMinutes,
      updatedAt: new Date().toISOString(),
    };
    await this.storage.put('profiles', updated);
    return updated;
  }

  // ---- Lessons & Quizzes ----
  async getAllLessonProgress(): Promise<LessonProgressRecord[]> {
    return this.storage.getAll<LessonProgressRecord>('lessons');
  }

  async saveLessonProgress(record: LessonProgressRecord): Promise<void> {
    await this.storage.put('lessons', {
      ...record,
      id: record.lessonId,
      updatedAt: new Date().toISOString(),
    });
  }

  async getAllQuizResults(): Promise<QuizResultRecord[]> {
    const list = await this.storage.getAll<QuizResultRecord>('quizzes');
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveQuizResult(result: QuizResultRecord): Promise<void> {
    await this.storage.put('quizzes', result);
  }

  // ---- Games ----
  async getAllGames(): Promise<GameRecord[]> {
    const games = await this.storage.getAll<GameRecord>('games');
    return games.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getGame(id: string): Promise<GameRecord | null> {
    return this.storage.get<GameRecord>('games', id);
  }

  async saveGame(game: GameRecord): Promise<void> {
    await this.storage.put('games', {
      ...game,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteGame(id: string): Promise<void> {
    await this.storage.delete('games', id);
  }

  // ---- XP Ledger (Deduplicated) ----
  async getAllXpTransactions(): Promise<XPTransaction[]> {
    const list = await this.storage.getAll<XPTransaction>('xp');
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async recordXpTransaction(tx: XPTransaction): Promise<{ awarded: boolean; transaction: XPTransaction | null }> {
    const all = await this.storage.getAll<XPTransaction>('xp');
    if (all.some((existing) => existing.dedupKey === tx.dedupKey)) {
      return { awarded: false, transaction: null };
    }
    await this.storage.put('xp', tx);
    return { awarded: true, transaction: tx };
  }

  // ---- Achievements ----
  async getAllAchievements(): Promise<AchievementRecord[]> {
    const list = await this.storage.getAll<AchievementRecord>('achievements');
    return list.sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt));
  }

  async unlockAchievement(achievementId: string): Promise<boolean> {
    const existing = await this.storage.get<AchievementRecord>('achievements', achievementId);
    if (existing) return false;
    await this.storage.put('achievements', {
      id: achievementId,
      achievementId,
      unlockedAt: new Date().toISOString(),
    });
    return true;
  }

  // ---- Videos (Custom URLs, Watched State, Notes) ----
  async getAllVideos(): Promise<VideoRecord[]> {
    const list = await this.storage.getAll<VideoRecord>('videos');
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveVideo(video: VideoRecord): Promise<void> {
    await this.storage.put('videos', {
      ...video,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteVideo(id: string): Promise<void> {
    await this.storage.delete('videos', id);
  }

  // ---- Puzzles & Openings ----
  async getAllPuzzleProgress(): Promise<PuzzleProgressRecord[]> {
    return this.storage.getAll<PuzzleProgressRecord>('puzzles');
  }

  async savePuzzleProgress(record: PuzzleProgressRecord): Promise<void> {
    await this.storage.put('puzzles', {
      ...record,
      id: record.puzzleId,
      updatedAt: new Date().toISOString(),
    });
  }

  async getAllOpeningProgress(): Promise<OpeningProgressRecord[]> {
    return this.storage.getAll<OpeningProgressRecord>('openings');
  }

  async saveOpeningProgress(record: OpeningProgressRecord): Promise<void> {
    await this.storage.put('openings', {
      ...record,
      id: record.openingId,
      updatedAt: new Date().toISOString(),
    });
  }

  // ---- Bulk Merge Helpers (for Cloud Sync) ----
  async bulkPutLessons(items: LessonProgressRecord[]): Promise<void> {
    await this.storage.bulkPut('lessons', items);
  }
  async bulkPutQuizzes(items: QuizResultRecord[]): Promise<void> {
    await this.storage.bulkPut('quizzes', items);
  }
  async bulkPutGames(items: GameRecord[]): Promise<void> {
    await this.storage.bulkPut('games', items);
  }
  async bulkPutXp(items: XPTransaction[]): Promise<void> {
    await this.storage.bulkPut('xp', items);
  }
  async bulkPutAchievements(items: AchievementRecord[]): Promise<void> {
    await this.storage.bulkPut('achievements', items);
  }
  async bulkPutVideos(items: VideoRecord[]): Promise<void> {
    await this.storage.bulkPut('videos', items);
  }
  async bulkPutPuzzles(items: PuzzleProgressRecord[]): Promise<void> {
    await this.storage.bulkPut('puzzles', items);
  }
  async bulkPutOpenings(items: OpeningProgressRecord[]): Promise<void> {
    await this.storage.bulkPut('openings', items);
  }
  async putProfileDirect(profile: UserProfile): Promise<void> {
    await this.storage.put('profiles', profile);
  }

  // ---- Export / Import Versioned JSON Backup ----
  async exportBackup(): Promise<ExportBundleV1> {
    const [profile, lessons, quizzes, games, xp, achievements, videos, puzzles, openings] =
      await Promise.all([
        this.getOrCreateProfile(),
        this.getAllLessonProgress(),
        this.getAllQuizResults(),
        this.getAllGames(),
        this.getAllXpTransactions(),
        this.getAllAchievements(),
        this.getAllVideos(),
        this.getAllPuzzleProgress(),
        this.getAllOpeningProgress(),
      ]);

    return {
      format: 'chess-academy-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile,
      preferences: this.getPreferences(),
      lessons,
      quizzes,
      games,
      xp,
      achievements,
      videos,
      puzzles,
      openings,
    };
  }

  async importBackup(rawJson: string): Promise<{ importedCounts: Record<string, number> }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('The selected file is not valid JSON.');
    }

    const migrated = migrateBackupBundle(parsed);

    await this.storage.clearAll();
    await this.storage.put('profiles', migrated.profile);
    await this.storage.bulkPut('lessons', migrated.lessons);
    await this.storage.bulkPut('quizzes', migrated.quizzes);
    await this.storage.bulkPut('games', migrated.games);
    await this.storage.bulkPut('xp', migrated.xp);
    await this.storage.bulkPut('achievements', migrated.achievements);
    if (migrated.videos && migrated.videos.length > 0) {
      await this.storage.bulkPut('videos', migrated.videos);
    }
    if (migrated.puzzles && migrated.puzzles.length > 0) {
      await this.storage.bulkPut('puzzles', migrated.puzzles);
    }
    if (migrated.openings && migrated.openings.length > 0) {
      await this.storage.bulkPut('openings', migrated.openings);
    }
    this.savePreferences(migrated.preferences);

    return {
      importedCounts: {
        lessons: migrated.lessons.length,
        quizzes: migrated.quizzes.length,
        games: migrated.games.length,
        xp: migrated.xp.length,
        achievements: migrated.achievements.length,
        videos: migrated.videos?.length ?? 0,
        puzzles: migrated.puzzles?.length ?? 0,
        openings: migrated.openings?.length ?? 0,
      },
    };
  }

  async resetAllLocalData(): Promise<void> {
    await this.storage.clearAll();
    this.savePreferences({ ...DEFAULT_PREFERENCES });
  }
}

/**
 * Validates and migrates backup bundles across schema versions.
 */
export function migrateBackupBundle(input: unknown): ExportBundleV1 {
  if (!input || typeof input !== 'object') {
    throw new Error('Backup data must be a JSON object.');
  }

  const candidate = input as Partial<ExportBundleV1>;
  if (candidate.format !== 'chess-academy-backup') {
    throw new Error('Unrecognized backup format. Expected a Chess Academy backup file.');
  }

  if (candidate.schemaVersion !== 1) {
    throw new Error(`Unsupported backup schema version: ${String(candidate.schemaVersion)}.`);
  }

  if (!candidate.profile || typeof candidate.profile !== 'object' || !candidate.profile.id) {
    throw new Error('Backup file is missing a valid player profile.');
  }

  const safeArray = <T>(val: unknown): T[] => (Array.isArray(val) ? (val as T[]) : []);

  return {
    format: 'chess-academy-backup',
    schemaVersion: 1,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    profile: {
      ...candidate.profile,
      id: PROFILE_ID,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      displayName: String(candidate.profile.displayName || 'Academy Guest').slice(0, 32),
      currentStreak: Number.isFinite(candidate.profile.currentStreak) ? Math.max(1, candidate.profile.currentStreak) : 1,
      longestStreak: Number.isFinite(candidate.profile.longestStreak) ? Math.max(1, candidate.profile.longestStreak) : 1,
      totalStudyMinutes: Number.isFinite(candidate.profile.totalStudyMinutes)
        ? Math.max(0, candidate.profile.totalStudyMinutes)
        : 0,
      isGuest: true,
    },
    preferences: {
      ...DEFAULT_PREFERENCES,
      ...(candidate.preferences && typeof candidate.preferences === 'object' ? candidate.preferences : {}),
    },
    lessons: safeArray<LessonProgressRecord>(candidate.lessons),
    quizzes: safeArray<QuizResultRecord>(candidate.quizzes),
    games: safeArray<GameRecord>(candidate.games),
    xp: safeArray<XPTransaction>(candidate.xp),
    achievements: safeArray<AchievementRecord>(candidate.achievements),
    videos: safeArray<VideoRecord>(candidate.videos),
    puzzles: safeArray<PuzzleProgressRecord>(candidate.puzzles),
    openings: safeArray<OpeningProgressRecord>(candidate.openings),
  };
}

export const academyRepository = new AcademyRepository();
