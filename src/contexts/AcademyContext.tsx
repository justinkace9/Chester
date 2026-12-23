import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  AchievementRecord,
  GameRecord,
  LearningStats,
  LessonProgressRecord,
  NavRoute,
  OpeningProgressRecord,
  PuzzleProgressRecord,
  QuizResultRecord,
  UserPreferences,
  UserProfile,
  VideoRecord,
  XPTransaction,
} from '@/src/types/domain';
import {
  academyRepository,
  createId,
  DEFAULT_PREFERENCES,
} from '@/src/repositories/AcademyRepository';
import { XpService } from '@/src/services/progress/xpService';
import { ACADEMY_LESSONS, INTRO_LESSON_IDS, PIECE_LESSON_IDS } from '@/src/data/curriculum/lessons';
import { getRankForXp } from '@/src/data/ranks';
import { checkAiHealth } from '@/src/services/ai/coachService';
import {
  auth,
  formatAuthErrorMessage,
  signInWithGoogle as firebaseSignInWithGoogle,
  signOutGoogle,
  testFirestoreConnection,
} from '@/src/services/firebase/firebaseClient';
import {
  deleteGameFromCloud,
  deleteVideoFromCloud,
  pushAchievementToCloud,
  pushGameToCloud,
  pushLessonToCloud,
  pushOpeningToCloud,
  pushProfileToCloud,
  pushPuzzleToCloud,
  pushQuizToCloud,
  pushVideoToCloud,
  pushXpToCloud,
  syncLocalWithCloud,
} from '@/src/services/firebase/cloudSyncService';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'danger';
}

interface AcademyContextValue {
  ready: boolean;
  authReady: boolean;
  authUser: User | null;
  syncStatus: CloudSyncStatus;
  signInWithGoogle: () => Promise<void>;
  signOutAccount: () => Promise<void>;
  syncNow: () => Promise<void>;
  route: NavRoute;
  setRoute: (route: NavRoute) => void;
  selectedLessonId: string | null;
  openLesson: (lessonId: string) => void;
  resumeGameId: string | null;
  openSavedGame: (gameId: string) => void;
  clearResumeGameId: () => void;
  profile: UserProfile | null;
  preferences: UserPreferences;
  lessons: LessonProgressRecord[];
  quizzes: QuizResultRecord[];
  games: GameRecord[];
  xpTransactions: XPTransaction[];
  achievements: AchievementRecord[];
  videos: VideoRecord[];
  puzzles: PuzzleProgressRecord[];
  openings: OpeningProgressRecord[];
  pendingOpeningLaunch: { title: string; fen: string; sanMoves: string[]; playerColor: 'w' | 'b' } | null;
  launchOpeningInPlay: (launch: { title: string; fen: string; sanMoves: string[]; playerColor: 'w' | 'b' }) => void;
  clearPendingOpeningLaunch: () => void;
  stats: LearningStats;
  rankInfo: ReturnType<typeof getRankForXp>;
  aiConfigured: boolean | null;
  storageProviderName: string;
  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  updateProfile: (patch: Partial<Pick<UserProfile, 'displayName' | 'avatarId'>>) => Promise<void>;
  saveGame: (game: GameRecord) => Promise<void>;
  deleteGame: (gameId: string) => Promise<void>;
  saveVideo: (video: VideoRecord) => Promise<void>;
  deleteVideo: (videoId: string) => Promise<void>;
  savePuzzleProgress: (record: PuzzleProgressRecord, xpReward?: number, title?: string) => Promise<void>;
  saveOpeningProgress: (record: OpeningProgressRecord, xpReward?: number, title?: string) => Promise<void>;
  completeLesson: (params: {
    lessonId: string;
    xpReward: number;
    lessonTitle: string;
    exerciseCompleted?: boolean;
  }) => Promise<boolean>;
  recordQuizResult: (params: {
    lessonId: string;
    score: number;
    totalQuestions: number;
  }) => Promise<{ passed: boolean; xpAwarded: number }>;
  awardOnce: (params: {
    dedupKey: string;
    amount: number;
    reason: string;
    category: XPTransaction['category'];
  }) => Promise<boolean>;
  unlockAchievement: (achievementId: string) => Promise<boolean>;
  exportBackupJson: () => Promise<string>;
  importBackupJson: (jsonText: string) => Promise<void>;
  resetAllData: () => Promise<void>;
}

const AcademyContext = createContext<AcademyContextValue | null>(null);

export function AcademyProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');

  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(ACADEMY_LESSONS[0].id);
  const [resumeGameId, setResumeGameId] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    try {
      return academyRepository.getPreferences();
    } catch {
      return DEFAULT_PREFERENCES;
    }
  });
  const [lessons, setLessons] = useState<LessonProgressRecord[]>([]);
  const [quizzes, setQuizzes] = useState<QuizResultRecord[]>([]);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [xpTransactions, setXpTransactions] = useState<XPTransaction[]>([]);
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [puzzles, setPuzzles] = useState<PuzzleProgressRecord[]>([]);
  const [openings, setOpenings] = useState<OpeningProgressRecord[]>([]);
  const [pendingOpeningLaunch, setPendingOpeningLaunch] = useState<{
    title: string;
    fen: string;
    sanMoves: string[];
    playerColor: 'w' | 'b';
  } | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const xpServiceRef = useRef(new XpService(academyRepository));
  const authUserRef = useRef<User | null>(null);
  const mergeInFlightRef = useRef<Promise<void> | null>(null);
  authUserRef.current = authUser;

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reloadAll = useCallback(async () => {
    const [p, l, q, g, x, a, v, pz, op] = await Promise.all([
      academyRepository.getOrCreateProfile(),
      academyRepository.getAllLessonProgress(),
      academyRepository.getAllQuizResults(),
      academyRepository.getAllGames(),
      academyRepository.getAllXpTransactions(),
      academyRepository.getAllAchievements(),
      academyRepository.getAllVideos(),
      academyRepository.getAllPuzzleProgress(),
      academyRepository.getAllOpeningProgress(),
    ]);
    setProfile(p);
    setLessons(l);
    setQuizzes(q);
    setGames(g);
    setXpTransactions(x);
    setAchievements(a);
    setVideos(v);
    setPuzzles(pz);
    setOpenings(op);

    if (p.currentStreak >= 3) {
      const unlocked = await xpServiceRef.current.unlockAchievementIfNew('streak_three');
      if (unlocked) {
        const [freshX, freshA] = await Promise.all([
          academyRepository.getAllXpTransactions(),
          academyRepository.getAllAchievements(),
        ]);
        setXpTransactions(freshX);
        setAchievements(freshA);
      }
    }
  }, []);

  const runCloudMerge = useCallback(
    async (user: User, silent = false) => {
      if (mergeInFlightRef.current) {
        return mergeInFlightRef.current;
      }

      const task = (async () => {
        setSyncStatus('syncing');
        try {
          const [p, l, q, g, x, a, v, pz, op] = await Promise.all([
            academyRepository.getOrCreateProfile(),
            academyRepository.getAllLessonProgress(),
            academyRepository.getAllQuizResults(),
            academyRepository.getAllGames(),
            academyRepository.getAllXpTransactions(),
            academyRepository.getAllAchievements(),
            academyRepository.getAllVideos(),
            academyRepository.getAllPuzzleProgress(),
            academyRepository.getAllOpeningProgress(),
          ]);

          const localProfile: UserProfile = {
            ...p,
            displayName: p.displayName === 'Academy Guest' && user.displayName ? user.displayName : p.displayName,
          };

          const merged = await syncLocalWithCloud(user, {
            profile: localProfile,
            lessons: l,
            quizzes: q,
            games: g,
            xp: x,
            achievements: a,
            videos: v,
            puzzles: pz,
            openings: op,
          });

          await Promise.all([
            academyRepository.putProfileDirect(merged.profile),
            academyRepository.bulkPutLessons(merged.lessons),
            academyRepository.bulkPutQuizzes(merged.quizzes),
            academyRepository.bulkPutGames(merged.games),
            academyRepository.bulkPutXp(merged.xp),
            academyRepository.bulkPutAchievements(merged.achievements),
            academyRepository.bulkPutVideos(merged.videos),
            academyRepository.bulkPutPuzzles(merged.puzzles),
            academyRepository.bulkPutOpenings(merged.openings),
          ]);

          setProfile(merged.profile);
          setLessons(merged.lessons);
          setQuizzes(merged.quizzes);
          setGames(merged.games);
          setXpTransactions(merged.xp);
          setAchievements(merged.achievements);
          setVideos(merged.videos);
          setPuzzles(merged.puzzles);
          setOpenings(merged.openings);
          setSyncStatus('synced');

          if (!silent) {
            const parts: string[] = [];
            if (merged.toPush.lessons.length > 0) parts.push(`${merged.toPush.lessons.length} lessons`);
            if (merged.toPush.puzzles.length > 0) parts.push(`${merged.toPush.puzzles.length} puzzles`);
            if (merged.toPush.openings.length > 0) parts.push(`${merged.toPush.openings.length} openings`);
            if (merged.toPush.games.length > 0) parts.push(`${merged.toPush.games.length} games`);
            if (parts.length > 0) {
              notify(`Merged guest progress (${parts.join(', ')}) into your Google account.`, 'success');
            } else {
              notify('Progress and games synced with your Google account.', 'success');
            }
          }
        } catch (err) {
          setSyncStatus('error');
          if (!silent) {
            const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
            notify(
              msg.includes('Quota')
                ? 'Cloud quota reached for today; local data is still saved.'
                : 'Could not sync right now — working locally.',
              'danger'
            );
          }
        } finally {
          mergeInFlightRef.current = null;
        }
      })();

      mergeInFlightRef.current = task;
      return task;
    },
    [notify]
  );

  // Initial local bootstrap + Firestore connectivity check
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await academyRepository.init();
        await reloadAll();
      } finally {
        if (active) setReady(true);
      }
    })();

    testFirestoreConnection().catch(() => undefined);

    checkAiHealth().then((health) => {
      if (active) setAiConfigured(health.aiConfigured);
    });

    return () => {
      active = false;
    };
  }, [reloadAll]);

  // Firebase Auth readiness gate & automatic guest <-> cloud sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user) {
        runCloudMerge(user, true).catch(() => undefined);
      } else {
        setSyncStatus('idle');
      }
    });
    return () => unsub();
  }, [runCloudMerge]);

  // Synchronize light/dark theme class on <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  const signInWithGoogle = useCallback(async () => {
    try {
      const user = await firebaseSignInWithGoogle();
      setAuthUser(user);
      await runCloudMerge(user, false);
    } catch (err) {
      notify(formatAuthErrorMessage(err), 'danger');
    }
  }, [notify, runCloudMerge]);

  const signOutAccount = useCallback(async () => {
    try {
      await signOutGoogle();
      setAuthUser(null);
      setSyncStatus('idle');
      notify('Signed out. Continuing in local guest mode.', 'info');
    } catch {
      notify('Could not sign out right now.', 'danger');
    }
  }, [notify]);

  const syncNow = useCallback(async () => {
    if (!authUserRef.current) return;
    await runCloudMerge(authUserRef.current, false);
  }, [runCloudMerge]);

  const mirrorAsync = useCallback((fn: () => Promise<void>) => {
    if (!authUserRef.current) return;
    setSyncStatus('syncing');
    fn()
      .then(() => setSyncStatus('synced'))
      .catch(() => setSyncStatus('error'));
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      academyRepository.savePreferences(next);
      return next;
    });
  }, []);

  const updateProfile = useCallback(
    async (patch: Partial<Pick<UserProfile, 'displayName' | 'avatarId'>>) => {
      const updated = await academyRepository.updateProfile(patch);
      setProfile(updated);
      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => pushProfileToCloud(user, updated));
      }
      notify(user ? 'Profile saved & synced.' : 'Profile updated locally.', 'success');
    },
    [mirrorAsync, notify]
  );

  const refreshProgressSlice = useCallback(async () => {
    const [l, q, x, a] = await Promise.all([
      academyRepository.getAllLessonProgress(),
      academyRepository.getAllQuizResults(),
      academyRepository.getAllXpTransactions(),
      academyRepository.getAllAchievements(),
    ]);
    setLessons(l);
    setQuizzes(q);
    setXpTransactions(x);
    setAchievements(a);
  }, []);

  const unlockAchievement = useCallback(
    async (achievementId: string) => {
      const unlocked = await xpServiceRef.current.unlockAchievementIfNew(achievementId);
      if (unlocked) {
        await refreshProgressSlice();
        const user = authUserRef.current;
        if (user) {
          const all = await academyRepository.getAllAchievements();
          const entry = all.find((item) => item.achievementId === achievementId);
          if (entry) mirrorAsync(() => pushAchievementToCloud(user.uid, entry));
        }
      }
      return unlocked;
    },
    [mirrorAsync, refreshProgressSlice]
  );

  const awardOnce = useCallback(
    async (params: {
      dedupKey: string;
      amount: number;
      reason: string;
      category: XPTransaction['category'];
    }) => {
      const res = await xpServiceRef.current.award(params);
      if (res.awarded) {
        await refreshProgressSlice();
        const user = authUserRef.current;
        if (user && res.transaction) {
          mirrorAsync(() => pushXpToCloud(user.uid, res.transaction!));
        }
      }
      return res.awarded;
    },
    [mirrorAsync, refreshProgressSlice]
  );

  const saveGame = useCallback(
    async (game: GameRecord) => {
      await academyRepository.saveGame(game);
      const updatedGames = await academyRepository.getAllGames();
      setGames(updatedGames);

      const user = authUserRef.current;
      if (user) {
        const stored = updatedGames.find((g) => g.id === game.id) ?? game;
        mirrorAsync(() => pushGameToCloud(user.uid, stored));
      }

      if (game.moves.length >= 1) {
        await unlockAchievement('first_game_move');
      }
      if (game.status === 'completed') {
        await unlockAchievement('first_game_saved');
        await awardOnce({
          dedupKey: `game_complete:${game.id}`,
          amount: 45,
          reason: `Completed game: ${game.title}`,
          category: 'game',
        });
      }
      await refreshProgressSlice();
    },
    [awardOnce, mirrorAsync, refreshProgressSlice, unlockAchievement]
  );

  const deleteGame = useCallback(
    async (gameId: string) => {
      await academyRepository.deleteGame(gameId);
      setGames(await academyRepository.getAllGames());
      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => deleteGameFromCloud(user.uid, gameId));
      }
      notify('Game removed from history.', 'info');
    },
    [mirrorAsync, notify]
  );

  const saveVideo = useCallback(
    async (video: VideoRecord) => {
      await academyRepository.saveVideo(video);
      const all = await academyRepository.getAllVideos();
      setVideos(all);
      const stored = all.find((v) => v.id === video.id) ?? video;

      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => pushVideoToCloud(user.uid, stored));
      }

      if (stored.watched) {
        const awarded = await awardOnce({
          dedupKey: `video_watched:${stored.youtubeId}`,
          amount: 30,
          reason: `Watched video: ${stored.title}`,
          category: 'video',
        });
        if (awarded) {
          notify('Video marked watched (+30 XP)', 'success');
        }
      }
    },
    [awardOnce, mirrorAsync, notify]
  );

  const deleteVideo = useCallback(
    async (videoId: string) => {
      await academyRepository.deleteVideo(videoId);
      setVideos(await academyRepository.getAllVideos());
      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => deleteVideoFromCloud(user.uid, videoId));
      }
      notify('Video removed from your library.', 'info');
    },
    [mirrorAsync, notify]
  );

  const completeLesson = useCallback(
    async (params: { lessonId: string; xpReward: number; lessonTitle: string; exerciseCompleted?: boolean }) => {
      const existingList = await academyRepository.getAllLessonProgress();
      const existing = existingList.find((item) => item.lessonId === params.lessonId);
      const now = new Date().toISOString();

      const nextRecord: LessonProgressRecord = {
        id: params.lessonId,
        lessonId: params.lessonId,
        completed: true,
        exerciseCompleted: Boolean(params.exerciseCompleted || existing?.exerciseCompleted),
        bestQuizScore: existing?.bestQuizScore ?? null,
        attempts: (existing?.attempts ?? 0) + 1,
        completedAt: existing?.completedAt ?? now,
        updatedAt: now,
      };
      await academyRepository.saveLessonProgress(nextRecord);

      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => pushLessonToCloud(user.uid, nextRecord));
      }

      const awarded = await awardOnce({
        dedupKey: `lesson:${params.lessonId}`,
        amount: params.xpReward,
        reason: `Completed lesson: ${params.lessonTitle}`,
        category: 'lesson',
      });

      const updatedLessons = await academyRepository.getAllLessonProgress();
      const completedIds = new Set(updatedLessons.filter((l) => l.completed).map((l) => l.lessonId));

      await unlockAchievement('first_lesson');
      if (INTRO_LESSON_IDS.every((id) => completedIds.has(id))) {
        await unlockAchievement('intro_graduate');
      }
      const piecesDone = PIECE_LESSON_IDS.filter((id) => completedIds.has(id)).length;
      if (piecesDone >= 3) {
        await unlockAchievement('piece_apprentice');
      }
      if (piecesDone === PIECE_LESSON_IDS.length) {
        await unlockAchievement('piece_master');
      }

      await refreshProgressSlice();

      if (awarded) {
        notify(`Lesson completed (+${params.xpReward} XP)`, 'success');
      }
      return awarded;
    },
    [awardOnce, mirrorAsync, notify, refreshProgressSlice, unlockAchievement]
  );

  const recordQuizResult = useCallback(
    async (params: { lessonId: string; score: number; totalQuestions: number }) => {
      const pct = params.totalQuestions > 0 ? Math.round((params.score / params.totalQuestions) * 100) : 0;
      const passed = pct >= 70;
      const now = new Date().toISOString();

      const quizRecord: QuizResultRecord = {
        id: createId('quiz'),
        lessonId: params.lessonId,
        score: params.score,
        totalQuestions: params.totalQuestions,
        percentage: pct,
        passed,
        createdAt: now,
      };
      await academyRepository.saveQuizResult(quizRecord);

      const existingList = await academyRepository.getAllLessonProgress();
      const existing = existingList.find((l) => l.lessonId === params.lessonId);
      const bestScore =
        existing?.bestQuizScore !== null && existing?.bestQuizScore !== undefined
          ? Math.max(existing.bestQuizScore, pct)
          : pct;

      const lessonRecord: LessonProgressRecord = {
        id: params.lessonId,
        lessonId: params.lessonId,
        completed: Boolean(existing?.completed || passed),
        exerciseCompleted: Boolean(existing?.exerciseCompleted),
        bestQuizScore: bestScore,
        attempts: (existing?.attempts ?? 0) + 1,
        completedAt: existing?.completedAt ?? (passed ? now : undefined),
        updatedAt: now,
      };
      await academyRepository.saveLessonProgress(lessonRecord);

      const user = authUserRef.current;
      if (user) {
        mirrorAsync(async () => {
          await pushQuizToCloud(user.uid, quizRecord);
          await pushLessonToCloud(user.uid, lessonRecord);
        });
      }

      let xpAwarded = 0;
      if (passed) {
        const awarded = await awardOnce({
          dedupKey: `quiz_pass:${params.lessonId}`,
          amount: 25,
          reason: `Passed knowledge check (${pct}%)`,
          category: 'quiz',
        });
        if (awarded) xpAwarded = 25;
      }
      if (pct === 100) {
        await unlockAchievement('perfect_quiz');
      }

      await refreshProgressSlice();
      return { passed, xpAwarded };
    },
    [awardOnce, mirrorAsync, refreshProgressSlice, unlockAchievement]
  );

  const savePuzzleProgress = useCallback(
    async (record: PuzzleProgressRecord, xpReward = 20, title = 'Tactical Puzzle') => {
      await academyRepository.savePuzzleProgress(record);
      const list = await academyRepository.getAllPuzzleProgress();
      setPuzzles(list);
      const stored = list.find((p) => p.puzzleId === record.puzzleId) ?? record;
      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => pushPuzzleToCloud(user.uid, stored));
      }
      if (record.solved) {
        const awarded = await awardOnce({
          dedupKey: `puzzle:${record.puzzleId}`,
          amount: xpReward,
          reason: `Solved puzzle: ${title}`,
          category: 'puzzle',
        });
        if (awarded) {
          await refreshProgressSlice();
          notify(`Puzzle solved (+${xpReward} XP)`, 'success');
        }
      }
    },
    [awardOnce, mirrorAsync, notify, refreshProgressSlice]
  );

  const saveOpeningProgress = useCallback(
    async (record: OpeningProgressRecord, xpReward = 25, title = 'Chess Opening') => {
      await academyRepository.saveOpeningProgress(record);
      const list = await academyRepository.getAllOpeningProgress();
      setOpenings(list);
      const stored = list.find((o) => o.openingId === record.openingId) ?? record;
      const user = authUserRef.current;
      if (user) {
        mirrorAsync(() => pushOpeningToCloud(user.uid, stored));
      }
      if (record.studied) {
        const awarded = await awardOnce({
          dedupKey: `opening:${record.openingId}`,
          amount: xpReward,
          reason: `Studied opening: ${title}`,
          category: 'opening',
        });
        if (awarded) {
          await refreshProgressSlice();
          notify(`Opening studied (+${xpReward} XP)`, 'success');
        }
      }
    },
    [awardOnce, mirrorAsync, notify, refreshProgressSlice]
  );

  const launchOpeningInPlay = useCallback(
    (launch: { title: string; fen: string; sanMoves: string[]; playerColor: 'w' | 'b' }) => {
      setPendingOpeningLaunch(launch);
      setRoute('play');
    },
    []
  );

  const clearPendingOpeningLaunch = useCallback(() => {
    setPendingOpeningLaunch(null);
  }, []);

  const openLesson = useCallback((lessonId: string) => {
    setSelectedLessonId(lessonId);
    setRoute('academy');
  }, []);

  const openSavedGame = useCallback((gameId: string) => {
    setResumeGameId(gameId);
    setRoute('play');
  }, []);

  const clearResumeGameId = useCallback(() => {
    setResumeGameId(null);
  }, []);

  const exportBackupJson = useCallback(async () => {
    const bundle = await academyRepository.exportBackup();
    return JSON.stringify(bundle, null, 2);
  }, []);

  const importBackupJson = useCallback(
    async (jsonText: string) => {
      await academyRepository.importBackup(jsonText);
      setPreferences(academyRepository.getPreferences());
      await reloadAll();
      notify('Backup restored into local IndexedDB.', 'success');
    },
    [notify, reloadAll]
  );

  const resetAllData = useCallback(async () => {
    await academyRepository.resetAllLocalData();
    setPreferences({ ...DEFAULT_PREFERENCES });
    await reloadAll();
    notify('Local academy data reset.', 'info');
  }, [notify, reloadAll]);

  const stats = useMemo(
    () =>
      XpService.computeStats({
        xp: xpTransactions,
        lessons,
        quizzes,
        games,
        achievements,
        currentStreak: profile?.currentStreak ?? 1,
        totalLessons: ACADEMY_LESSONS.length,
        introLessonIds: INTRO_LESSON_IDS,
        pieceLessonIds: PIECE_LESSON_IDS,
      }),
    [achievements, games, lessons, profile?.currentStreak, quizzes, xpTransactions]
  );

  const rankInfo = useMemo(() => getRankForXp(stats.totalXp), [stats.totalXp]);

  const value = useMemo<AcademyContextValue>(
    () => ({
      ready,
      authReady,
      authUser,
      syncStatus,
      signInWithGoogle,
      signOutAccount,
      syncNow,
      route,
      setRoute,
      selectedLessonId,
      openLesson,
      resumeGameId,
      openSavedGame,
      clearResumeGameId,
      profile,
      preferences,
      lessons,
      quizzes,
      games,
      xpTransactions,
      achievements,
      videos,
      puzzles,
      openings,
      pendingOpeningLaunch,
      launchOpeningInPlay,
      clearPendingOpeningLaunch,
      stats,
      rankInfo,
      aiConfigured,
      storageProviderName: authUser ? 'IndexedDB + Firestore Cloud' : academyRepository.providerName,
      toasts,
      notify,
      dismissToast,
      updatePreferences,
      updateProfile,
      saveGame,
      deleteGame,
      saveVideo,
      deleteVideo,
      savePuzzleProgress,
      saveOpeningProgress,
      completeLesson,
      recordQuizResult,
      awardOnce,
      unlockAchievement,
      exportBackupJson,
      importBackupJson,
      resetAllData,
    }),
    [
      ready,
      authReady,
      authUser,
      syncStatus,
      signInWithGoogle,
      signOutAccount,
      syncNow,
      route,
      selectedLessonId,
      openLesson,
      resumeGameId,
      openSavedGame,
      clearResumeGameId,
      profile,
      preferences,
      lessons,
      quizzes,
      games,
      xpTransactions,
      achievements,
      videos,
      puzzles,
      openings,
      pendingOpeningLaunch,
      launchOpeningInPlay,
      clearPendingOpeningLaunch,
      stats,
      rankInfo,
      aiConfigured,
      toasts,
      notify,
      dismissToast,
      updatePreferences,
      updateProfile,
      saveGame,
      deleteGame,
      saveVideo,
      deleteVideo,
      savePuzzleProgress,
      saveOpeningProgress,
      completeLesson,
      recordQuizResult,
      awardOnce,
      unlockAchievement,
      exportBackupJson,
      importBackupJson,
      resetAllData,
    ]
  );

  return <AcademyContext.Provider value={value}>{children}</AcademyContext.Provider>;
}

export function useAcademy(): AcademyContextValue {
  const ctx = useContext(AcademyContext);
  if (!ctx) {
    throw new Error('useAcademy must be used inside AcademyProvider.');
  }
  return ctx;
}
