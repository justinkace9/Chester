import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  AchievementRecord,
  GameRecord,
  LessonProgressRecord,
  OpeningProgressRecord,
  PuzzleProgressRecord,
  QuizResultRecord,
  UserProfile,
  VideoRecord,
  XPTransaction,
} from '@/src/types/domain';
import { db, handleFirestoreError, OperationType } from './firebaseClient';

export interface LocalAcademySnapshot {
  profile: UserProfile;
  lessons: LessonProgressRecord[];
  quizzes: QuizResultRecord[];
  games: GameRecord[];
  xp: XPTransaction[];
  achievements: AchievementRecord[];
  videos: VideoRecord[];
  puzzles: PuzzleProgressRecord[];
  openings: OpeningProgressRecord[];
}

export interface MergedAcademySnapshot extends LocalAcademySnapshot {
  toPush: {
    profile: boolean;
    lessons: LessonProgressRecord[];
    quizzes: QuizResultRecord[];
    games: GameRecord[];
    xp: XPTransaction[];
    achievements: AchievementRecord[];
    videos: VideoRecord[];
    puzzles: PuzzleProgressRecord[];
    openings: OpeningProgressRecord[];
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Pure idempotent merge logic between local guest records and Firestore cloud records.
 * Exported directly so automated unit tests can verify deduplication and conflict resolution.
 */
export function mergeAcademyData(
  local: LocalAcademySnapshot,
  cloud: {
    profile: Partial<UserProfile> | null;
    lessons: LessonProgressRecord[];
    quizzes: QuizResultRecord[];
    games: GameRecord[];
    xp: XPTransaction[];
    achievements: AchievementRecord[];
    videos: VideoRecord[];
    puzzles?: PuzzleProgressRecord[];
    openings?: OpeningProgressRecord[];
  }
): MergedAcademySnapshot {
  // 1. Lessons: union by lessonId, preserve completion and best quiz score
  const lessonMap = new Map<string, LessonProgressRecord>();
  const lessonsToPush: LessonProgressRecord[] = [];
  for (const c of cloud.lessons) lessonMap.set(c.lessonId, c);
  for (const l of local.lessons) {
    const existing = lessonMap.get(l.lessonId);
    if (!existing) {
      lessonMap.set(l.lessonId, l);
      lessonsToPush.push(l);
      continue;
    }
    const mergedScore =
      l.bestQuizScore === null && existing.bestQuizScore === null
        ? null
        : Math.max(l.bestQuizScore ?? 0, existing.bestQuizScore ?? 0);
    const merged: LessonProgressRecord = {
      id: l.lessonId,
      lessonId: l.lessonId,
      completed: l.completed || existing.completed,
      exerciseCompleted: l.exerciseCompleted || existing.exerciseCompleted,
      bestQuizScore: mergedScore,
      attempts: Math.max(l.attempts, existing.attempts),
      completedAt: existing.completedAt ?? l.completedAt,
      updatedAt: l.updatedAt > existing.updatedAt ? l.updatedAt : existing.updatedAt,
    };
    lessonMap.set(l.lessonId, merged);
    if (
      merged.completed !== existing.completed ||
      merged.exerciseCompleted !== existing.exerciseCompleted ||
      merged.bestQuizScore !== existing.bestQuizScore ||
      merged.attempts > existing.attempts
    ) {
      lessonsToPush.push(merged);
    }
  }

  // 2. Quizzes: union by id
  const quizMap = new Map<string, QuizResultRecord>();
  const quizzesToPush: QuizResultRecord[] = [];
  for (const c of cloud.quizzes) quizMap.set(c.id, c);
  for (const l of local.quizzes) {
    if (!quizMap.has(l.id)) {
      quizMap.set(l.id, l);
      quizzesToPush.push(l);
    }
  }

  // 3. XP Ledger: deduplicate strictly by dedupKey (prevents double-counting XP on sign-in)
  const xpByDedup = new Map<string, XPTransaction>();
  const xpToPush: XPTransaction[] = [];
  for (const c of cloud.xp) xpByDedup.set(c.dedupKey, c);
  for (const l of local.xp) {
    if (!xpByDedup.has(l.dedupKey)) {
      xpByDedup.set(l.dedupKey, l);
      xpToPush.push(l);
    }
  }

  // 4. Achievements: union by achievementId
  const achMap = new Map<string, AchievementRecord>();
  const achToPush: AchievementRecord[] = [];
  for (const c of cloud.achievements) achMap.set(c.achievementId, c);
  for (const l of local.achievements) {
    if (!achMap.has(l.achievementId)) {
      achMap.set(l.achievementId, l);
      achToPush.push(l);
    }
  }

  // 5. Games: latest updatedAt wins, never overwrite a completed cloud game (terminal state lock)
  const gameMap = new Map<string, GameRecord>();
  const gamesToPush: GameRecord[] = [];
  for (const c of cloud.games) gameMap.set(c.id, c);
  for (const l of local.games) {
    const existing = gameMap.get(l.id);
    if (!existing) {
      gameMap.set(l.id, l);
      gamesToPush.push(l);
    } else if (existing.status !== 'completed' && l.updatedAt > existing.updatedAt) {
      gameMap.set(l.id, l);
      gamesToPush.push(l);
    }
  }

  // 6. Videos: union by id; watched = OR; latest non-empty note wins
  const videoMap = new Map<string, VideoRecord>();
  const videosToPush: VideoRecord[] = [];
  for (const c of cloud.videos) videoMap.set(c.id, c);
  for (const l of local.videos) {
    const existing = videoMap.get(l.id);
    if (!existing) {
      videoMap.set(l.id, l);
      videosToPush.push(l);
      continue;
    }
    const mergedWatched = l.watched || existing.watched;
    const latestIsLocal = l.updatedAt >= existing.updatedAt;
    const mergedNote = latestIsLocal ? l.note || existing.note : existing.note || l.note;
    const merged: VideoRecord = {
      ...(latestIsLocal ? l : existing),
      watched: mergedWatched,
      note: mergedNote,
      updatedAt: latestIsLocal ? l.updatedAt : existing.updatedAt,
    };
    videoMap.set(l.id, merged);
    if (mergedWatched !== existing.watched || mergedNote !== existing.note) {
      videosToPush.push(merged);
    }
  }

  // 6b. Tactical Puzzles: union by puzzleId; preserve solved, bestAttemptCorrect, max attempts
  const puzzleMap = new Map<string, PuzzleProgressRecord>();
  const puzzlesToPush: PuzzleProgressRecord[] = [];
  for (const c of cloud.puzzles ?? []) puzzleMap.set(c.puzzleId, c);
  for (const l of local.puzzles ?? []) {
    const existing = puzzleMap.get(l.puzzleId);
    if (!existing) {
      puzzleMap.set(l.puzzleId, l);
      puzzlesToPush.push(l);
      continue;
    }
    const merged: PuzzleProgressRecord = {
      id: l.puzzleId,
      puzzleId: l.puzzleId,
      solved: l.solved || existing.solved,
      attempts: Math.max(l.attempts, existing.attempts),
      hintsUsed: Math.max(l.hintsUsed, existing.hintsUsed),
      bestAttemptCorrect: l.bestAttemptCorrect || existing.bestAttemptCorrect,
      solvedAt: existing.solvedAt ?? l.solvedAt,
      updatedAt: l.updatedAt > existing.updatedAt ? l.updatedAt : existing.updatedAt,
    };
    puzzleMap.set(l.puzzleId, merged);
    if (
      merged.solved !== existing.solved ||
      merged.attempts > existing.attempts ||
      merged.hintsUsed > existing.hintsUsed ||
      merged.bestAttemptCorrect !== existing.bestAttemptCorrect
    ) {
      puzzlesToPush.push(merged);
    }
  }

  // 6c. Openings: union by openingId; preserve studied and max practicedCount
  const openingMap = new Map<string, OpeningProgressRecord>();
  const openingsToPush: OpeningProgressRecord[] = [];
  for (const c of cloud.openings ?? []) openingMap.set(c.openingId, c);
  for (const l of local.openings ?? []) {
    const existing = openingMap.get(l.openingId);
    if (!existing) {
      openingMap.set(l.openingId, l);
      openingsToPush.push(l);
      continue;
    }
    const merged: OpeningProgressRecord = {
      id: l.openingId,
      openingId: l.openingId,
      studied: l.studied || existing.studied,
      practicedCount: Math.max(l.practicedCount, existing.practicedCount),
      studiedAt: existing.studiedAt ?? l.studiedAt,
      updatedAt: l.updatedAt > existing.updatedAt ? l.updatedAt : existing.updatedAt,
    };
    openingMap.set(l.openingId, merged);
    if (merged.studied !== existing.studied || merged.practicedCount > existing.practicedCount) {
      openingsToPush.push(merged);
    }
  }

  // 7. Profile: keep highest streaks & study minutes
  const mergedProfile: UserProfile = {
    ...local.profile,
    displayName: cloud.profile?.displayName || local.profile.displayName,
    avatarId: cloud.profile?.avatarId || local.profile.avatarId,
    currentStreak: Math.max(local.profile.currentStreak, cloud.profile?.currentStreak ?? 1),
    longestStreak: Math.max(local.profile.longestStreak, cloud.profile?.longestStreak ?? 1),
    totalStudyMinutes: Math.max(local.profile.totalStudyMinutes, cloud.profile?.totalStudyMinutes ?? 0),
    isGuest: false,
    updatedAt: new Date().toISOString(),
  };

  return {
    profile: mergedProfile,
    lessons: Array.from(lessonMap.values()),
    quizzes: Array.from(quizMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    games: Array.from(gameMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    xp: Array.from(xpByDedup.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    achievements: Array.from(achMap.values()).sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt)),
    videos: Array.from(videoMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    puzzles: Array.from(puzzleMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    openings: Array.from(openingMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    toPush: {
      profile: true,
      lessons: lessonsToPush,
      quizzes: quizzesToPush,
      games: gamesToPush,
      xp: xpToPush,
      achievements: achToPush,
      videos: videosToPush,
      puzzles: puzzlesToPush,
      openings: openingsToPush,
    },
  };
}

// ---- Individual bounded Firestore writes ----

export async function pushProfileToCloud(user: User, profile: UserProfile): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const payload = stripUndefined({
      uid: user.uid,
      displayName: (profile.displayName || user.displayName || 'Academy Player').slice(0, 64),
      email: (user.email ?? '').slice(0, 254),
      photoURL: (user.photoURL ?? '').slice(0, 1000),
      avatarId: profile.avatarId,
      currentStreak: Math.max(1, Math.round(profile.currentStreak)),
      longestStreak: Math.max(1, Math.round(profile.longestStreak)),
      totalStudyMinutes: Math.max(0, Math.round(profile.totalStudyMinutes)),
      schemaVersion: 1,
      createdAt: profile.createdAt.slice(0, 64),
      updatedAt: new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', user.uid), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushLessonToCloud(uid: string, record: LessonProgressRecord): Promise<void> {
  const path = `users/${uid}/lessons/${record.lessonId}`;
  try {
    const payload = stripUndefined({
      id: record.lessonId.slice(0, 128),
      ownerId: uid,
      lessonId: record.lessonId.slice(0, 128),
      completed: Boolean(record.completed),
      exerciseCompleted: Boolean(record.exerciseCompleted),
      bestQuizScore: record.bestQuizScore === null ? undefined : Math.max(0, Math.min(100, Math.round(record.bestQuizScore))),
      attempts: Math.max(0, Math.round(record.attempts)),
      completedAt: record.completedAt?.slice(0, 64),
      updatedAt: record.updatedAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'lessons', record.lessonId), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushQuizToCloud(uid: string, record: QuizResultRecord): Promise<void> {
  const path = `users/${uid}/quizzes/${record.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'quizzes', record.id), {
      id: record.id.slice(0, 128),
      ownerId: uid,
      lessonId: record.lessonId.slice(0, 128),
      score: Math.max(0, Math.round(record.score)),
      totalQuestions: Math.max(1, Math.round(record.totalQuestions)),
      percentage: Math.max(0, Math.min(100, Math.round(record.percentage))),
      passed: Boolean(record.passed),
      createdAt: record.createdAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function pushGameToCloud(uid: string, game: GameRecord): Promise<void> {
  const path = `users/${uid}/games/${game.id}`;
  try {
    const safeMoves = game.moves.slice(0, 600).map((m) => stripUndefined({ ...m }));
    const payload = stripUndefined({
      id: game.id.slice(0, 128),
      ownerId: uid,
      schemaVersion: 1,
      title: (game.title || 'Chess Academy Game').slice(0, 120),
      mode: game.mode,
      playerColor: game.playerColor,
      whitePlayerName: game.whitePlayerName?.slice(0, 64),
      blackPlayerName: game.blackPlayerName?.slice(0, 64),
      engineDepth: Math.max(1, Math.min(30, Math.round(game.engineDepth))),
      blackEngineDepth: game.blackEngineDepth ? Math.max(1, Math.min(30, Math.round(game.blackEngineDepth))) : undefined,
      durationSeconds: typeof game.durationSeconds === 'number' ? Math.max(0, Math.round(game.durationSeconds)) : undefined,
      status: game.status,
      result: game.result,
      resultReason: game.resultReason?.slice(0, 200),
      endReason: game.endReason?.slice(0, 64),
      initialFen: game.initialFen.slice(0, 128),
      currentFen: game.currentFen.slice(0, 128),
      pgn: (game.pgn || '').slice(0, 20000),
      moves: safeMoves,
      clockConfig: game.clockConfig ? stripUndefined({ ...game.clockConfig }) : undefined,
      clockState: game.clockState ? stripUndefined({ ...game.clockState }) : undefined,
      createdAt: game.createdAt.slice(0, 64),
      updatedAt: game.updatedAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'games', game.id), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteGameFromCloud(uid: string, gameId: string): Promise<void> {
  const path = `users/${uid}/games/${gameId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'games', gameId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pushXpToCloud(uid: string, tx: XPTransaction): Promise<void> {
  const path = `users/${uid}/xp/${tx.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'xp', tx.id), {
      id: tx.id.slice(0, 128),
      ownerId: uid,
      dedupKey: tx.dedupKey.slice(0, 160),
      amount: Math.max(1, Math.min(10000, Math.round(tx.amount))),
      reason: tx.reason.slice(0, 200),
      category: tx.category,
      createdAt: tx.createdAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function pushAchievementToCloud(uid: string, ach: AchievementRecord): Promise<void> {
  const path = `users/${uid}/achievements/${ach.achievementId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'achievements', ach.achievementId), {
      id: ach.achievementId.slice(0, 128),
      ownerId: uid,
      achievementId: ach.achievementId.slice(0, 128),
      unlockedAt: ach.unlockedAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function pushVideoToCloud(uid: string, video: VideoRecord): Promise<void> {
  const path = `users/${uid}/videos/${video.id}`;
  try {
    const payload = stripUndefined({
      id: video.id.slice(0, 128),
      ownerId: uid,
      youtubeId: video.youtubeId,
      title: video.title.slice(0, 140),
      channel: (video.channel || '').slice(0, 100),
      category: video.category,
      difficulty: video.difficulty,
      durationLabel: (video.durationLabel || '').slice(0, 32),
      summary: (video.summary || '').slice(0, 600),
      watched: Boolean(video.watched),
      note: (video.note || '').slice(0, 1000),
      isCustom: Boolean(video.isCustom),
      createdAt: video.createdAt.slice(0, 64),
      updatedAt: video.updatedAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'videos', video.id), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteVideoFromCloud(uid: string, videoId: string): Promise<void> {
  const path = `users/${uid}/videos/${videoId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'videos', videoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pushPuzzleToCloud(uid: string, record: PuzzleProgressRecord): Promise<void> {
  const path = `users/${uid}/puzzles/${record.puzzleId}`;
  try {
    const payload = stripUndefined({
      id: record.puzzleId.slice(0, 128),
      ownerId: uid,
      puzzleId: record.puzzleId.slice(0, 128),
      solved: Boolean(record.solved),
      attempts: Math.max(0, Math.round(record.attempts)),
      hintsUsed: Math.max(0, Math.round(record.hintsUsed)),
      bestAttemptCorrect: Boolean(record.bestAttemptCorrect),
      solvedAt: record.solvedAt?.slice(0, 64),
      updatedAt: record.updatedAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'puzzles', record.puzzleId), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushOpeningToCloud(uid: string, record: OpeningProgressRecord): Promise<void> {
  const path = `users/${uid}/openings/${record.openingId}`;
  try {
    const payload = stripUndefined({
      id: record.openingId.slice(0, 128),
      ownerId: uid,
      openingId: record.openingId.slice(0, 128),
      studied: Boolean(record.studied),
      practicedCount: Math.max(0, Math.round(record.practicedCount)),
      studiedAt: record.studiedAt?.slice(0, 64),
      updatedAt: record.updatedAt.slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'openings', record.openingId), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function fetchOwnedSubcollection<T>(uid: string, subName: string, maxDocs = 200): Promise<T[]> {
  const path = `users/${uid}/${subName}`;
  try {
    const q = query(
      collection(db, 'users', uid, subName),
      where('ownerId', '==', uid),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncLocalWithCloud(
  user: User,
  local: LocalAcademySnapshot
): Promise<MergedAcademySnapshot> {
  const uid = user.uid;
  const profilePath = `users/${uid}`;
  let cloudProfile: Partial<UserProfile> | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      cloudProfile = snap.data() as Partial<UserProfile>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  const [lessons, quizzes, games, xp, achievements, videos, puzzles, openings] = await Promise.all([
    fetchOwnedSubcollection<LessonProgressRecord>(uid, 'lessons', 100),
    fetchOwnedSubcollection<QuizResultRecord>(uid, 'quizzes', 200),
    fetchOwnedSubcollection<GameRecord>(uid, 'games', 150),
    fetchOwnedSubcollection<XPTransaction>(uid, 'xp', 300),
    fetchOwnedSubcollection<AchievementRecord>(uid, 'achievements', 100),
    fetchOwnedSubcollection<VideoRecord>(uid, 'videos', 200),
    fetchOwnedSubcollection<PuzzleProgressRecord>(uid, 'puzzles', 200),
    fetchOwnedSubcollection<OpeningProgressRecord>(uid, 'openings', 100),
  ]);

  const merged = mergeAcademyData(local, {
    profile: cloudProfile,
    lessons,
    quizzes,
    games,
    xp,
    achievements,
    videos,
    puzzles,
    openings,
  });

  // Push only missing or newer local records to Firestore (respects quota and terminal game lock)
  await pushProfileToCloud(user, merged.profile);
  await Promise.all([
    ...merged.toPush.lessons.map((item) => pushLessonToCloud(uid, item)),
    ...merged.toPush.quizzes.map((item) => pushQuizToCloud(uid, item)),
    ...merged.toPush.games.map((item) => pushGameToCloud(uid, item)),
    ...merged.toPush.xp.map((item) => pushXpToCloud(uid, item)),
    ...merged.toPush.achievements.map((item) => pushAchievementToCloud(uid, item)),
    ...merged.toPush.videos.map((item) => pushVideoToCloud(uid, item)),
    ...merged.toPush.puzzles.map((item) => pushPuzzleToCloud(uid, item)),
    ...merged.toPush.openings.map((item) => pushOpeningToCloud(uid, item)),
  ]);

  return merged;
}
