import { SaveData } from './schema';
import { safeNum } from './guards';
import { TIMING_CONFIG } from './timingConfig';

export interface DifficultyProfile {
  label: 'EASY' | 'NORMAL' | 'HARD' | 'NIGHTMARE';
  color: string;
  errorDurationMs: number;
  tuningHoldMs: number;
  safeRangeModifier: number;
  rewardMultiplier: number;
}

export const TIER_INFO: Record<
  number,
  {
    name: string;
    badge: string;
    minSolvedForBoss: number;
    minMoneyForBoss: number;
    difficulty: DifficultyProfile;
  }
> = {
  1: {
    name: '취준생',
    badge: 'Lv.1',
    minSolvedForBoss: 3,
    minMoneyForBoss: 350,
    difficulty: {
      label: 'EASY',
      color: '#00E676',
      errorDurationMs: 22000,
      tuningHoldMs: 300,
      safeRangeModifier: 0.12,
      rewardMultiplier: 1.0,
    },
  },
  2: {
    name: '스타트업 AI 엔지니어',
    badge: 'Lv.2',
    minSolvedForBoss: 8,
    minMoneyForBoss: 2000,
    difficulty: {
      label: 'NORMAL',
      color: '#FFB800',
      errorDurationMs: 17000,
      tuningHoldMs: 400,
      safeRangeModifier: 0,
      rewardMultiplier: 1.8,
    },
  },
  3: {
    name: '유니콘 시니어',
    badge: 'Lv.3',
    minSolvedForBoss: 15,
    minMoneyForBoss: 8500,
    difficulty: {
      label: 'HARD',
      color: '#FF2E54',
      errorDurationMs: 14000,
      tuningHoldMs: 480,
      safeRangeModifier: -0.08,
      rewardMultiplier: 3.0,
    },
  },
  4: {
    name: '빅테크 AI Lab 스태프',
    badge: 'Lv.4',
    minSolvedForBoss: 25,
    minMoneyForBoss: 28000,
    difficulty: {
      label: 'NIGHTMARE',
      color: '#C084FC',
      errorDurationMs: 12000,
      tuningHoldMs: 540,
      safeRangeModifier: -0.15,
      rewardMultiplier: 4.5,
    },
  },
};

export const GPU_TIERS = [
  { level: 0, name: '보급형 노트북', mult: 1.0, badge: '×1', perk: '기본 장비' },
  { level: 1, name: 'RTX 4090 워크스테이션', mult: 2.5, badge: '×2.5', perk: 'Tuning 안전구간 +20%' },
  { level: 2, name: 'NVIDIA A100 서버', mult: 6.0, badge: '×6', perk: 'TrafficDefense 속도 -15%' },
  { level: 3, name: 'NVIDIA H100 클러스터', mult: 15.0, badge: '×15', perk: '보스 전환 브리핑 +1.5s' },
] as const;

export const HOUSING_TIERS = [
  { level: 0, name: '고시원 2평', hp: 3, badge: 'HP 3', perk: '파리 날리는 시작 방' },
  { level: 1, name: '풀옵션 원룸', hp: 4, badge: 'HP 4', perk: '파리 소멸 · 보스전 +15%' },
  { level: 2, name: '테헤란로 오피스텔', hp: 4, badge: '콤보+20%', perk: '연승 콤보 보상 +20%' },
  { level: 3, name: '한강뷰 아파트', hp: 5, badge: '캐스케이드+5s', perk: '보스 Cascading +5s' },
  { level: 4, name: '시그니엘 펜트하우스', hp: 6, badge: '보상×2', perk: '모든 보상 ×2배' },
] as const;

export function getDifficultyForTier(tier: number): DifficultyProfile {
  return (TIER_INFO[tier] ?? TIER_INFO[1]).difficulty;
}

export const UPGRADE_BASE_COST = {
  gpu: 180,
  seniorAi: 90,
  dataEng: 110,
  backendEng: 140,
  mlops: 130,
  housing: 260,
} as const;

export type UpgradeKey = keyof typeof UPGRADE_BASE_COST;

/**
 * Progression cost curve: base * 1.15^lv for colleagues, steeper jump for GPU/Housing tiers.
 */
export function calcUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const base = UPGRADE_BASE_COST[key];
  const lv = safeNum(currentLevel, 0);
  if (key === 'gpu') {
    const table = [180, 1400, 7500];
    return table[lv] ?? Math.floor(base * Math.pow(3.5, lv));
  }
  if (key === 'housing') {
    const table = [260, 1200, 4800, 16000];
    return table[lv] ?? Math.floor(base * Math.pow(3.2, lv));
  }
  return Math.floor(base * Math.pow(1.15, lv));
}

export function getGpuMultiplier(gpuLevel: number): number {
  return (GPU_TIERS[gpuLevel] ?? GPU_TIERS[0]).mult;
}

export function getTuningSafeRangeBonus(gpuLevel: number, tier: number = 1): number {
  const gpuBonus = gpuLevel >= 1 ? 0.2 : 0;
  const tierMod = getDifficultyForTier(tier).safeRangeModifier;
  return gpuBonus + tierMod;
}

export function getExtraTimeBonusMs(backendEngLevel: number): number {
  return backendEngLevel >= 1 ? 4000 : 0;
}

export function getBossTransitionBonusMs(gpuLevel: number): number {
  return gpuLevel >= 3 ? 1500 : 0;
}

export function getCascadingTimeBonusSec(housingLevel: number): number {
  return housingLevel >= 3 ? 5 : 0;
}

export function getMaxHp(housingLevel: number): number {
  return (HOUSING_TIERS[housingLevel] ?? HOUSING_TIERS[0]).hp;
}

/**
 * Slow-burn Beggar Life passive income scaling across 4 GPU tiers & 4 colleagues.
 */
export function calcPassiveIncomePerSec(
  save: Pick<
    SaveData,
    'tier' | 'gpuLevel' | 'seniorAiLevel' | 'dataEngLevel' | 'backendEngLevel' | 'mlopsLevel'
  >
): number {
  const tier = safeNum(save.tier, 1);
  const baseRate = tier === 1 ? 1.0 : 4.0 + (tier - 2) * 10.0;
  const colleagueBonus =
    safeNum(save.seniorAiLevel, 0) * 3.0 +
    safeNum(save.dataEngLevel, 0) * 3.5 +
    safeNum(save.backendEngLevel, 0) * 4.0 +
    safeNum(save.mlopsLevel, 0) * 4.5;
  const gpuMult = getGpuMultiplier(save.gpuLevel);
  return Number(((baseRate + colleagueBonus) * gpuMult).toFixed(1));
}

export function calcTapIncome(save: Pick<SaveData, 'tier' | 'gpuLevel' | 'housingLevel'>): number {
  const tier = safeNum(save.tier, 1);
  const baseTap = tier === 1 ? 1 : 5 + (tier - 2) * 10;
  const housingBonus = safeNum(save.housingLevel, 0) * 2;
  return Math.max(1, Math.round((baseTap + housingBonus) * getGpuMultiplier(save.gpuLevel)));
}

export function calcOfflineEarnings(
  save: Pick<
    SaveData,
    'tier' | 'gpuLevel' | 'seniorAiLevel' | 'dataEngLevel' | 'backendEngLevel' | 'mlopsLevel'
  >,
  offlineSec: number
): number {
  const safeSec = safeNum(offlineSec, 0);
  if (safeSec < 5) return 0;
  const perSec = calcPassiveIncomePerSec(save);
  const efficiency = save.mlopsLevel >= 1 ? Math.min(0.9, 0.5 + save.mlopsLevel * 0.1) : 0.2;
  return Math.floor(perSec * safeSec * efficiency);
}

/**
 * Rubber-banding pacing:
 * 2+ consecutive fails -> +5s breathing room; 3+ consecutive wins -> -3s hyper tempo.
 */
export function calcRubberBandedErrorDelaySec(consecutiveWins: number, consecutiveFails: number): number {
  const span = TIMING_CONFIG.IDLE_ERROR_MAX_SEC - TIMING_CONFIG.IDLE_ERROR_MIN_SEC;
  let base = TIMING_CONFIG.IDLE_ERROR_MIN_SEC + Math.floor(Math.random() * (span + 1));
  if (consecutiveFails >= 2) base += 5;
  else if (consecutiveWins >= 3) base = Math.max(7, base - 3);
  return base;
}

export function canChallengeBoss(save: Pick<SaveData, 'tier' | 'solvedCount' | 'tokens'>): {
  unlocked: boolean;
  requiredSolved: number;
  remainingSolved: number;
  requiredMoney: number;
  remainingMoney: number;
} {
  const info = TIER_INFO[save.tier] ?? TIER_INFO[1];
  const solved = safeNum(save.solvedCount, 0);
  const money = safeNum(save.tokens, 0);
  const remainingSolved = Math.max(0, info.minSolvedForBoss - solved);
  const remainingMoney = Math.max(0, info.minMoneyForBoss - Math.floor(money));
  return {
    unlocked: remainingSolved === 0 && remainingMoney === 0,
    requiredSolved: info.minSolvedForBoss,
    remainingSolved,
    requiredMoney: info.minMoneyForBoss,
    remainingMoney,
  };
}
