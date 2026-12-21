import { create } from 'zustand';
import {
  Chapter,
  MistakeLog,
  SaveData,
  SaveDataSchema,
  Scenario,
} from './schema';
import {
  calcSafeOfflineSec,
  safeLoadSave,
  safeNum,
  safeWriteSave,
} from './guards';
import {
  calcOfflineEarnings,
  calcPassiveIncomePerSec,
  calcTapIncome,
  calcUpgradeCost,
  getDifficultyForTier,
  getGpuMultiplier,
  getMaxHp,
  UpgradeKey,
} from './economy';
import { getAllScenarios, getBossScenarios, loadChapters, syncOtaChapters } from './otaLoader';
import { DecisionVector, DEFAULT_DECISION_VECTOR, getRoleTrack, RoleTrackId } from './rubric';

export type GamePhase = 'IDLE' | 'ERROR' | 'BOSS' | 'RESULT';

export interface ActiveResult {
  mode: 'ERROR' | 'BOSS';
  success: boolean;
  clutchSave: boolean;
  autoRolledBack: boolean;
  scenario: Scenario;
  chapterId: string;
  userInput: string;
  rewardTokens: number;
  traceLog: string;
  promotedToTier?: number;
  bossClearMs?: number;
}

export interface BossSession {
  chapter: Chapter;
  scenarios: Scenario[];
  currentIndex: number;
  bossHp: number;
  maxBossHp: number;
  playerHp: number;
  maxPlayerHp: number;
  startedAtMs: number;
  inTransition: boolean;
  autoRollbackAvailable: boolean;
  activeCascadingModifier: string | null;
}

const SAVE_STORAGE_KEY = 'hotfix_tycoon_save_v1';

function generateUserKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().slice(0, 12);
    }
  } catch {
    // fallback below
  }
  return `u_${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultSave(): SaveData {
  return {
    saveVersion: 3,
    userKey: generateUserKey(),
    nickname: 'AI취준생',
    tier: 1,
    tokens: 0,
    totalEarned: 0,
    hp: 3,
    maxHp: 3,
    gpuLevel: 0,
    seniorAiLevel: 0,
    dataEngLevel: 0,
    backendEngLevel: 0,
    mlopsLevel: 0,
    housingLevel: 0,
    solvedIds: [],
    solvedCount: 0,
    attemptCount: 0,
    consecutiveWins: 0,
    consecutiveFails: 0,
    playTimeSec: 0,
    bestBossClearMs: null,
    decisionVector: { ...DEFAULT_DECISION_VECTOR },
    weakConceptTags: {},
    githubVerifiedCount: 0,
    onboarded: false,
    roleTrackId: 'llm_engineer',
    targetArchetypeId: 'ai_startup_fast',
    preferredChapterId: 'ch01_langchain',
    sandboxUnlockAll: true,
    mistakes: [],
    lastSavedMs: Date.now(),
  };
}

interface GameStoreState {
  phase: GamePhase;
  save: SaveData;
  chapters: Chapter[];
  activeChapterId: string | null;
  activeScenario: Scenario | null;
  bossSession: BossSession | null;
  lastResult: ActiveResult | null;
  isSubmitting: boolean;
  offlineBanner: { seconds: number; earned: number } | null;
  errorAutoRollbackAvailable: boolean;

  // Lifecycle
  hydrate: () => void;
  syncOta: () => Promise<void>;
  completeOnboarding: (params: {
    nickname: string;
    roleTrackId: RoleTrackId;
    targetArchetypeId: string;
    preferredChapterId: string;
    sandboxUnlockAll: boolean;
  }) => void;
  persist: () => void;
  tickIdle: (dtSec: number) => void;
  tapStage: () => number;
  dismissOfflineBanner: () => void;
  setNickname: (name: string) => void;

  // Upgrades
  buyUpgrade: (key: UpgradeKey) => boolean;

  // Error Minigame FSM
  triggerRandomError: (preferredChapterId?: string) => boolean;
  submitErrorAttempt: (params: {
    success: boolean;
    userInput: string;
    clutchSave?: boolean;
  }) => void;

  // Boss Rush FSM
  startBossRush: (chapterId?: string) => boolean;
  submitBossScenarioAttempt: (params: {
    success: boolean;
    userInput: string;
    clutchSave?: boolean;
  }) => {
    finished: boolean;
    advanced: boolean;
    autoRolledBack: boolean;
    cascadingModifier: string | null;
  };
  finishBossTransition: () => void;
  expireBossRush: () => void;

  // Result & Recovery
  recordTradeoffDecision: (deltas: Partial<DecisionVector>) => void;
  recordWeakTag: (tag: string) => void;
  grantBonusTokens: (amount: number, markGithubVerified?: boolean) => void;
  returnToIdle: () => void;
  resetToIdleSafe: () => void;
  resetNewGame: () => void;
  clearMistakes: () => void;
}

function loadInitialSave(): SaveData {
  const fallback = createDefaultSave();
  return safeLoadSave(SAVE_STORAGE_KEY, SaveDataSchema, fallback);
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  phase: 'IDLE',
  save: loadInitialSave(),
  chapters: loadChapters(),
  activeChapterId: null,
  activeScenario: null,
  bossSession: null,
  lastResult: null,
  isSubmitting: false,
  offlineBanner: null,
  errorAutoRollbackAvailable: false,

  hydrate: () => {
    const chapters = loadChapters();
    const loaded = loadInitialSave();
    const now = Date.now();
    const offlineSec = calcSafeOfflineSec(loaded.lastSavedMs, now);
    const earned = calcOfflineEarnings(loaded, offlineSec);

    const updatedSave: SaveData = {
      ...loaded,
      saveVersion: 2,
      tokens: safeNum(loaded.tokens + earned, 0),
      totalEarned: safeNum(loaded.totalEarned + earned, 0),
      maxHp: getMaxHp(loaded.housingLevel),
      hp: Math.min(loaded.hp || getMaxHp(loaded.housingLevel), getMaxHp(loaded.housingLevel)),
      lastSavedMs: now,
    };

    safeWriteSave(SAVE_STORAGE_KEY, updatedSave);
    set({
      chapters,
      save: updatedSave,
      offlineBanner: earned > 0 ? { seconds: offlineSec, earned } : null,
    });
  },

  syncOta: async () => {
    const res = await syncOtaChapters();
    if (res.updated) {
      set({ chapters: res.chapters });
    }
  },

  completeOnboarding: ({
    nickname,
    roleTrackId,
    targetArchetypeId,
    preferredChapterId,
    sandboxUnlockAll,
  }) => {
    const cur = get().save;
    const role = getRoleTrack(roleTrackId);
    const boost = role.initialVectorBoost;
    const nextSave: SaveData = {
      ...cur,
      nickname: nickname.trim().slice(0, 20) || 'AI취준생',
      roleTrackId,
      targetArchetypeId,
      preferredChapterId,
      sandboxUnlockAll,
      decisionVector: {
        reliability: DEFAULT_DECISION_VECTOR.reliability + (boost.reliability ?? 0),
        latency: DEFAULT_DECISION_VECTOR.latency + (boost.latency ?? 0),
        cost: DEFAULT_DECISION_VECTOR.cost + (boost.cost ?? 0),
        accuracy: DEFAULT_DECISION_VECTOR.accuracy + (boost.accuracy ?? 0),
        velocity: DEFAULT_DECISION_VECTOR.velocity + (boost.velocity ?? 0),
      },
      onboarded: true,
      lastSavedMs: Date.now(),
    };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
  },

  persist: () => {
    const current = get().save;
    const next: SaveData = { ...current, lastSavedMs: Date.now() };
    safeWriteSave(SAVE_STORAGE_KEY, next);
    set({ save: next });
  },

  tickIdle: (dtSec) => {
    const { phase, save } = get();
    if (phase !== 'IDLE') return;
    const safeDt = safeNum(dtSec, 0);
    if (safeDt <= 0) return;

    const gained = calcPassiveIncomePerSec(save) * safeDt;
    const nextSave: SaveData = {
      ...save,
      tokens: safeNum(save.tokens + gained, save.tokens),
      totalEarned: safeNum(save.totalEarned + gained, save.totalEarned),
      playTimeSec: safeNum(save.playTimeSec + safeDt, save.playTimeSec),
      lastSavedMs: Date.now(),
    };
    set({ save: nextSave });
  },

  tapStage: () => {
    const { phase, save } = get();
    if (phase !== 'IDLE') return 0;
    const gained = calcTapIncome(save);
    const nextSave: SaveData = {
      ...save,
      tokens: safeNum(save.tokens + gained, save.tokens),
      totalEarned: safeNum(save.totalEarned + gained, save.totalEarned),
      lastSavedMs: Date.now(),
    };
    set({ save: nextSave });
    return gained;
  },

  dismissOfflineBanner: () => set({ offlineBanner: null }),

  setNickname: (name) => {
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) return;
    const nextSave: SaveData = { ...get().save, nickname: trimmed, lastSavedMs: Date.now() };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
  },

  buyUpgrade: (key) => {
    const { phase, save } = get();
    if (phase !== 'IDLE') return false;

    const currentLevel =
      key === 'gpu'
        ? save.gpuLevel
        : key === 'seniorAi'
          ? save.seniorAiLevel
          : key === 'dataEng'
            ? save.dataEngLevel
            : key === 'backendEng'
              ? save.backendEngLevel
              : key === 'mlops'
                ? save.mlopsLevel
                : save.housingLevel;

    const maxLevel = key === 'gpu' ? 3 : key === 'housing' ? 4 : 5;
    if (currentLevel >= maxLevel) return false;

    const cost = calcUpgradeCost(key, currentLevel);
    if (save.tokens < cost) return false;

    const nextSave: SaveData = {
      ...save,
      tokens: safeNum(save.tokens - cost, 0),
      gpuLevel: key === 'gpu' ? currentLevel + 1 : save.gpuLevel,
      seniorAiLevel: key === 'seniorAi' ? currentLevel + 1 : save.seniorAiLevel,
      dataEngLevel: key === 'dataEng' ? currentLevel + 1 : save.dataEngLevel,
      backendEngLevel: key === 'backendEng' ? currentLevel + 1 : save.backendEngLevel,
      mlopsLevel: key === 'mlops' ? currentLevel + 1 : save.mlopsLevel,
      housingLevel: key === 'housing' ? currentLevel + 1 : save.housingLevel,
      lastSavedMs: Date.now(),
    };

    if (key === 'housing') {
      const nextMaxHp = getMaxHp(nextSave.housingLevel);
      nextSave.maxHp = nextMaxHp;
      nextSave.hp = nextMaxHp;
    }

    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
    return true;
  },

  triggerRandomError: (preferredChapterId) => {
    const { phase, chapters, save } = get();
    if (phase !== 'IDLE') return false;

    const pool = getAllScenarios(chapters).filter((entry) =>
      preferredChapterId ? entry.chapter.id === preferredChapterId : entry.chapter.tier <= save.tier
    );
    if (pool.length === 0) return false;

    const unsolved = pool.filter((entry) => !save.solvedIds.includes(entry.scenario.id));
    const candidates = unsolved.length > 0 ? unsolved : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];

    set({
      phase: 'ERROR',
      activeChapterId: picked.chapter.id,
      activeScenario: picked.scenario,
      isSubmitting: false,
      errorAutoRollbackAvailable: save.mlopsLevel >= 1,
    });
    return true;
  },

  submitErrorAttempt: ({ success, userInput, clutchSave = false }) => {
    const state = get();
    if (state.phase !== 'ERROR' || state.isSubmitting || !state.activeScenario || !state.activeChapterId) {
      return;
    }

    set({ isSubmitting: true });

    const { save, activeScenario, activeChapterId, errorAutoRollbackAvailable } = state;

    if (!success && errorAutoRollbackAvailable) {
      set({
        isSubmitting: false,
        errorAutoRollbackAvailable: false,
      });
      return;
    }

    const gpuMult = getGpuMultiplier(save.gpuLevel);
    const tierDiff = getDifficultyForTier(save.tier);
    const streakBonus =
      success && save.housingLevel >= 2 && save.consecutiveWins >= 1 ? 1.2 : 1.0;
    const penthouseMult = save.housingLevel >= 4 ? 2.0 : 1.0;
    const roleBonus =
      (save.roleTrackId === 'llm_engineer' &&
        (activeScenario.engine === 'CODE_SNIPER' || activeChapterId === 'ch04_finetuning')) ||
      (save.roleTrackId === 'ax_builder' &&
        (activeScenario.engine === 'GRAPH_WIRING' || activeScenario.engine === 'TRAFFIC_DEFENSE'))
        ? 1.15
        : 1.0;

    const rewardTokens = success
      ? Math.round(
          activeScenario.reward_tokens *
            0.55 *
            gpuMult *
            tierDiff.rewardMultiplier *
            streakBonus *
            penthouseMult *
            roleBonus *
            (clutchSave ? 1.25 : 1)
        )
      : 0;

    const solvedIds =
      success && !save.solvedIds.includes(activeScenario.id)
        ? [...save.solvedIds, activeScenario.id]
        : save.solvedIds;

    const nextMistakes: MistakeLog[] = success
      ? save.mistakes
      : [
          {
            id: `${activeScenario.id}_${Date.now()}`,
            scenarioId: activeScenario.id,
            chapterId: activeChapterId,
            title: activeScenario.title,
            engine: activeScenario.engine,
            userInput,
            traceFail: activeScenario.trace_fail,
            explanation: activeScenario.explanation,
            timestamp: Date.now(),
          },
          ...save.mistakes,
        ].slice(0, 50);

    const nextSave: SaveData = {
      ...save,
      tokens: safeNum(save.tokens + rewardTokens, save.tokens),
      totalEarned: safeNum(save.totalEarned + rewardTokens, save.totalEarned),
      solvedIds,
      solvedCount: save.solvedCount + (success ? 1 : 0),
      attemptCount: save.attemptCount + 1,
      consecutiveWins: success ? save.consecutiveWins + 1 : 0,
      consecutiveFails: success ? 0 : save.consecutiveFails + 1,
      mistakes: nextMistakes,
      lastSavedMs: Date.now(),
    };

    safeWriteSave(SAVE_STORAGE_KEY, nextSave);

    set({
      phase: 'RESULT',
      save: nextSave,
      isSubmitting: false,
      lastResult: {
        mode: 'ERROR',
        success,
        clutchSave,
        autoRolledBack: false,
        scenario: activeScenario,
        chapterId: activeChapterId,
        userInput,
        rewardTokens,
        traceLog: success ? activeScenario.trace_success : activeScenario.trace_fail,
      },
    });
  },

  startBossRush: (chapterId) => {
    const { phase, chapters, save } = get();
    if (phase !== 'IDLE' || chapters.length === 0) return false;

    const chapter =
      (chapterId ? chapters.find((c) => c.id === chapterId) : chapters.find((c) => c.tier === save.tier)) ??
      chapters[0];

    const bossScenarios = getBossScenarios(chapter);
    if (bossScenarios.length === 0) return false;

    const maxPlayerHp = getMaxHp(save.housingLevel);

    set({
      phase: 'BOSS',
      isSubmitting: false,
      activeChapterId: chapter.id,
      activeScenario: bossScenarios[0],
      bossSession: {
        chapter,
        scenarios: bossScenarios,
        currentIndex: 0,
        bossHp: bossScenarios.length,
        maxBossHp: bossScenarios.length,
        playerHp: maxPlayerHp,
        maxPlayerHp,
        startedAtMs: Date.now(),
        inTransition: false,
        autoRollbackAvailable: save.mlopsLevel >= 1,
        activeCascadingModifier: null,
      },
    });
    return true;
  },

  submitBossScenarioAttempt: ({ success, userInput, clutchSave = false }) => {
    const state = get();
    if (state.phase !== 'BOSS' || state.isSubmitting || !state.bossSession || !state.activeScenario) {
      return { finished: false, advanced: false, autoRolledBack: false, cascadingModifier: null };
    }

    set({ isSubmitting: true });
    const { bossSession, save, activeScenario } = state;

    if (!success) {
      if (bossSession.autoRollbackAvailable) {
        set({
          isSubmitting: false,
          bossSession: { ...bossSession, autoRollbackAvailable: false },
        });
        return { finished: false, advanced: false, autoRolledBack: true, cascadingModifier: null };
      }

      const nextPlayerHp = Math.max(0, bossSession.playerHp - 1);
      const nextMistakes: MistakeLog[] = [
        {
          id: `${activeScenario.id}_${Date.now()}`,
          scenarioId: activeScenario.id,
          chapterId: bossSession.chapter.id,
          title: activeScenario.title,
          engine: activeScenario.engine,
          userInput,
          traceFail: activeScenario.trace_fail,
          explanation: activeScenario.explanation,
          timestamp: Date.now(),
        },
        ...save.mistakes,
      ].slice(0, 50);

      const nextSave: SaveData = {
        ...save,
        attemptCount: save.attemptCount + 1,
        consecutiveWins: 0,
        consecutiveFails: save.consecutiveFails + 1,
        mistakes: nextMistakes,
        lastSavedMs: Date.now(),
      };
      safeWriteSave(SAVE_STORAGE_KEY, nextSave);

      if (nextPlayerHp <= 0) {
        set({
          phase: 'RESULT',
          save: nextSave,
          isSubmitting: false,
          bossSession: null,
          lastResult: {
            mode: 'BOSS',
            success: false,
            clutchSave: false,
            autoRolledBack: false,
            scenario: activeScenario,
            chapterId: bossSession.chapter.id,
            userInput,
            rewardTokens: 0,
            traceLog: activeScenario.trace_fail,
          },
        });
        return { finished: true, advanced: false, autoRolledBack: false, cascadingModifier: null };
      }

      set({
        save: nextSave,
        isSubmitting: false,
        bossSession: { ...bossSession, playerHp: nextPlayerHp },
      });
      return { finished: false, advanced: false, autoRolledBack: false, cascadingModifier: null };
    }

    const nextBossHp = Math.max(0, bossSession.bossHp - 1);
    const nextIndex = bossSession.currentIndex + 1;
    const solvedIds = save.solvedIds.includes(activeScenario.id)
      ? save.solvedIds
      : [...save.solvedIds, activeScenario.id];

    if (nextIndex >= bossSession.scenarios.length || nextBossHp <= 0) {
      const clearMs = Math.max(4000, Date.now() - bossSession.startedAtMs);
      const promotedTier = Math.min(4, Math.max(save.tier, bossSession.chapter.tier + 1));
      const penthouseMult = save.housingLevel >= 4 ? 2.0 : 1.0;
      const bonusReward = Math.round(
        450 * getGpuMultiplier(save.gpuLevel) * getDifficultyForTier(save.tier).rewardMultiplier * penthouseMult
      );
      const bestBossClearMs =
        save.bestBossClearMs === null ? clearMs : Math.min(save.bestBossClearMs, clearMs);

      const nextSave: SaveData = {
        ...save,
        tier: promotedTier,
        tokens: safeNum(save.tokens + bonusReward, save.tokens),
        totalEarned: safeNum(save.totalEarned + bonusReward, save.totalEarned),
        solvedIds,
        solvedCount: save.solvedCount + 1,
        attemptCount: save.attemptCount + 1,
        consecutiveWins: save.consecutiveWins + 1,
        consecutiveFails: 0,
        bestBossClearMs,
        lastSavedMs: Date.now(),
      };
      safeWriteSave(SAVE_STORAGE_KEY, nextSave);

      set({
        phase: 'RESULT',
        save: nextSave,
        isSubmitting: false,
        bossSession: null,
        lastResult: {
          mode: 'BOSS',
          success: true,
          clutchSave,
          autoRolledBack: false,
          scenario: activeScenario,
          chapterId: bossSession.chapter.id,
          userInput,
          rewardTokens: bonusReward,
          traceLog: activeScenario.trace_success,
          promotedToTier: promotedTier > save.tier ? promotedTier : undefined,
          bossClearMs: clearMs,
        },
      });
      return { finished: true, advanced: true, autoRolledBack: false, cascadingModifier: null };
    }

    // Check if boss triggers a Cascading Attack modifier on this stage transition
    const modifiers = bossSession.chapter.boss.cascading_modifiers ?? [];
    const cascadingModifier = modifiers[nextIndex - 1] ?? null;

    const nextSave: SaveData = {
      ...save,
      solvedIds,
      solvedCount: save.solvedCount + 1,
      attemptCount: save.attemptCount + 1,
      consecutiveWins: save.consecutiveWins + 1,
      consecutiveFails: 0,
      lastSavedMs: Date.now(),
    };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);

    set({
      save: nextSave,
      isSubmitting: false,
      bossSession: {
        ...bossSession,
        bossHp: nextBossHp,
        currentIndex: nextIndex,
        inTransition: true,
        activeCascadingModifier: cascadingModifier ?? bossSession.activeCascadingModifier,
      },
    });
    return { finished: false, advanced: true, autoRolledBack: false, cascadingModifier };
  },

  finishBossTransition: () => {
    const { bossSession } = get();
    if (!bossSession) return;
    const nextScenario = bossSession.scenarios[bossSession.currentIndex] ?? null;
    set({
      activeScenario: nextScenario,
      bossSession: { ...bossSession, inTransition: false },
    });
  },

  expireBossRush: () => {
    const { phase, bossSession, activeScenario, save } = get();
    if (phase !== 'BOSS' || !bossSession || !activeScenario) return;

    const nextSave: SaveData = {
      ...save,
      attemptCount: save.attemptCount + 1,
      consecutiveWins: 0,
      consecutiveFails: save.consecutiveFails + 1,
      lastSavedMs: Date.now(),
    };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);

    set({
      phase: 'RESULT',
      save: nextSave,
      isSubmitting: false,
      bossSession: null,
      lastResult: {
        mode: 'BOSS',
        success: false,
        clutchSave: false,
        autoRolledBack: false,
        scenario: activeScenario,
        chapterId: bossSession.chapter.id,
        userInput: '[TIMEOUT]',
        rewardTokens: 0,
        traceLog: `TimeoutError: Boss Interview time limit exceeded.\n${activeScenario.trace_fail}`,
      },
    });
  },

  recordTradeoffDecision: (deltas) => {
    const cur = get().save;
    const v = cur.decisionVector;
    const nextSave: SaveData = {
      ...cur,
      decisionVector: {
        reliability: safeNum(v.reliability + (deltas.reliability ?? 0), v.reliability),
        latency: safeNum(v.latency + (deltas.latency ?? 0), v.latency),
        cost: safeNum(v.cost + (deltas.cost ?? 0), v.cost),
        accuracy: safeNum(v.accuracy + (deltas.accuracy ?? 0), v.accuracy),
        velocity: safeNum(v.velocity + (deltas.velocity ?? 0), v.velocity),
      },
      lastSavedMs: Date.now(),
    };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
  },

  recordWeakTag: (tag) => {
    const clean = tag.trim();
    if (!clean) return;
    const cur = get().save;
    const nextSave: SaveData = {
      ...cur,
      weakConceptTags: {
        ...cur.weakConceptTags,
        [clean]: (cur.weakConceptTags[clean] ?? 0) + 1,
      },
      lastSavedMs: Date.now(),
    };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
  },

  grantBonusTokens: (amount, markGithubVerified = false) => {
    const cur = get().save;
    const bonus = safeNum(amount, 0);
    const nextSave: SaveData = {
      ...cur,
      tokens: safeNum(cur.tokens + bonus, cur.tokens),
      totalEarned: safeNum(cur.totalEarned + bonus, cur.totalEarned),
      githubVerifiedCount: cur.githubVerifiedCount + (markGithubVerified ? 1 : 0),
      lastSavedMs: Date.now(),
    };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
  },

  returnToIdle: () =>
    set({
      phase: 'IDLE',
      activeChapterId: null,
      activeScenario: null,
      bossSession: null,
      lastResult: null,
      isSubmitting: false,
    }),

  resetToIdleSafe: () =>
    set({
      phase: 'IDLE',
      activeChapterId: null,
      activeScenario: null,
      bossSession: null,
      lastResult: null,
      isSubmitting: false,
    }),

  resetNewGame: () => {
    const fresh = createDefaultSave();
    safeWriteSave(SAVE_STORAGE_KEY, fresh);
    set({
      phase: 'IDLE',
      save: fresh,
      activeChapterId: null,
      activeScenario: null,
      bossSession: null,
      lastResult: null,
      offlineBanner: null,
      isSubmitting: false,
    });
  },

  clearMistakes: () => {
    const nextSave: SaveData = { ...get().save, mistakes: [], lastSavedMs: Date.now() };
    safeWriteSave(SAVE_STORAGE_KEY, nextSave);
    set({ save: nextSave });
  },
}));
