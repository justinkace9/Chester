import { describe, expect, it } from 'vitest';
import { IndexedDBProvider } from '@/src/services/storage/IndexedDBProvider';
import { LocalStorageProvider } from '@/src/services/storage/LocalStorageProvider';
import { FirebaseProvider, FirebaseProviderNotConfiguredError } from '@/src/services/storage/FirebaseProvider';
import { AcademyRepository, migrateBackupBundle } from '@/src/repositories/AcademyRepository';
import { XpService } from '@/src/services/progress/xpService';
import { ACADEMY_RANKS, getRankForXp } from '@/src/data/ranks';
import { INITIAL_FEN } from '@/src/engines/chess/chessRules';

describe('Storage Abstraction, Persistence & Progression', () => {
  it('auto-creates a local guest profile and persists updates across calls', async () => {
    const provider = new IndexedDBProvider({ forceMemory: true });
    const repo = new AcademyRepository(provider, new LocalStorageProvider('test_p1_'));

    const profile = await repo.getOrCreateProfile();
    expect(profile.isGuest).toBe(true);
    expect(profile.currentStreak).toBe(1);

    const updated = await repo.updateProfile({ displayName: 'Elena' });
    expect(updated.displayName).toBe('Elena');

    const reloaded = await repo.getOrCreateProfile();
    expect(reloaded.displayName).toBe('Elena');
  });

  it('prevents duplicate XP awards and unlocks achievements exactly once', async () => {
    const repo = new AcademyRepository(new IndexedDBProvider({ forceMemory: true }), new LocalStorageProvider('test_xp_'));
    const xp = new XpService(repo);

    const first = await xp.award({
      dedupKey: 'lesson:intro-01',
      amount: 40,
      reason: 'Completed lesson 1',
      category: 'lesson',
    });
    const duplicate = await xp.award({
      dedupKey: 'lesson:intro-01',
      amount: 40,
      reason: 'Completed lesson 1 again',
      category: 'lesson',
    });

    expect(first.awarded).toBe(true);
    expect(duplicate.awarded).toBe(false);

    const unlockedFirst = await xp.unlockAchievementIfNew('first_lesson');
    const unlockedSecond = await xp.unlockAchievementIfNew('first_lesson');
    expect(unlockedFirst).toBe(true);
    expect(unlockedSecond).toBe(false);

    const total = XpService.sumXp(await repo.getAllXpTransactions());
    // 40 (lesson) + 40 (first_lesson achievement reward)
    expect(total).toBe(80);
  });

  it('calculates all 10 educational academy ranks accurately', () => {
    expect(ACADEMY_RANKS).toHaveLength(10);
    expect(getRankForXp(0).currentRank.title).toBe('Chess Newcomer');
    expect(getRankForXp(150).currentRank.title).toBe('Apprentice');
    expect(getRankForXp(1050).currentRank.title).toBe('Tactician');
    expect(getRankForXp(6000).currentRank.title).toBe('Chess Master');
    expect(getRankForXp(6000).nextRank).toBeNull();
  });

  it('exports, validates, migrates, and restores versioned JSON backups', async () => {
    const repoA = new AcademyRepository(new IndexedDBProvider({ forceMemory: true }), new LocalStorageProvider('test_exp_'));
    await repoA.getOrCreateProfile();
    await repoA.updateProfile({ displayName: 'Marcus' });
    await repoA.saveGame({
      id: 'game_1',
      schemaVersion: 1,
      title: 'Test Match',
      mode: 'vs_stockfish',
      playerColor: 'w',
      engineDepth: 4,
      status: 'active',
      result: '*',
      initialFen: INITIAL_FEN,
      currentFen: INITIAL_FEN,
      pgn: '',
      moves: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const backup = await repoA.exportBackup();
    const json = JSON.stringify(backup);

    const repoB = new AcademyRepository(new IndexedDBProvider({ forceMemory: true }), new LocalStorageProvider('test_imp_'));
    const imported = await repoB.importBackup(json);
    expect(imported.importedCounts.games).toBe(1);

    const restoredProfile = await repoB.getOrCreateProfile();
    expect(restoredProfile.displayName).toBe('Marcus');
    expect((await repoB.getGame('game_1'))?.title).toBe('Test Match');

    // Rejects invalid format or unsupported schema version
    expect(() => migrateBackupBundle({ format: 'wrong', schemaVersion: 1 })).toThrow();
    expect(() => migrateBackupBundle({ format: 'chess-academy-backup', schemaVersion: 99 })).toThrow();
  });

  it('keeps FirebaseProvider explicitly inactive as a future extension stub', async () => {
    const stub = new FirebaseProvider();
    await expect(stub.init()).rejects.toBeInstanceOf(FirebaseProviderNotConfiguredError);
  });
});
