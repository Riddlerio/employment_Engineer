import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from '../core/gameStore';
import {
  calcPassiveIncomePerSec,
  calcRubberBandedErrorDelaySec,
  calcTapIncome,
  calcUpgradeCost,
  canChallengeBoss,
  getDifficultyForTier,
  GPU_TIERS,
  HOUSING_TIERS,
  TIER_INFO,
  UpgradeKey,
} from '../core/economy';
import { TIMING_CONFIG } from '../core/timingConfig';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';
import { CharacterRig, RigMood } from './CharacterRig';
import { buildMistakesMarkdown, downloadMistakesMarkdown } from './TraceTerminal';
import {
  getArchetype,
  getRoleTrack,
  getStageRecommendation,
  scoreArchetypes,
} from '../core/rubric';
import {
  AgenticDiagnosisData,
  requestAgenticDiagnosis,
  requestCareerActionPlan,
  verifyGithubRepo,
} from '../core/apiClient';

type DrawerTabId = 'gear' | 'colleague' | 'housing' | 'boss' | 'rank';

interface FloatingPop {
  id: number;
  text: string;
  xPct: number;
  yPct: number;
  color: string;
}

interface CutInEvent {
  title: string;
  subtitle: string;
  accent: string;
}

interface TycoonStageProps {
  leaderboardSlot?: React.ReactNode;
}

const BEGGAR_QUOTES = [
  '서류 또 광탈...',
  '파리야 저리 가...',
  '노트북 팬 90dB;;',
  '삼각김밥 먹을까...',
  'GPU 사고 싶다...',
];

const SUCCESS_QUOTES = [
  '추론 속도 미쳤다!',
  'PR 머지 완료 ✨',
  '이제 좀 사람답네',
  '스타트업 가즈아!',
];

const SENIOR_QUOTES = ['코드리뷰 맡겨줘!', '여기 힌트 줄게 👀', '리팩토링 깔끔해!'];
const MLOPS_QUOTES = ['자동 롤백 대기중 🛡️', 'CI/CD 초록불!', 'GPU 온도 62℃ 안정'];

function randomErrorDelaySec(): number {
  const span = TIMING_CONFIG.IDLE_ERROR_MAX_SEC - TIMING_CONFIG.IDLE_ERROR_MIN_SEC;
  return TIMING_CONFIG.IDLE_ERROR_MIN_SEC + Math.floor(Math.random() * (span + 1));
}

export function TycoonStage({ leaderboardSlot }: TycoonStageProps) {
  const save = useGameStore((s) => s.save);
  const chapters = useGameStore((s) => s.chapters);
  const offlineBanner = useGameStore((s) => s.offlineBanner);
  const tickIdle = useGameStore((s) => s.tickIdle);
  const tapStage = useGameStore((s) => s.tapStage);
  const persist = useGameStore((s) => s.persist);
  const dismissOfflineBanner = useGameStore((s) => s.dismissOfflineBanner);
  const buyUpgrade = useGameStore((s) => s.buyUpgrade);
  const triggerRandomError = useGameStore((s) => s.triggerRandomError);
  const startBossRush = useGameStore((s) => s.startBossRush);
  const clearMistakes = useGameStore((s) => s.clearMistakes);
  const resetNewGame = useGameStore((s) => s.resetNewGame);
  const grantBonusTokens = useGameStore((s) => s.grantBonusTokens);

  const [activeTab, setActiveTab] = useState<DrawerTabId>('gear');
  const [confirmReset, setConfirmReset] = useState(false);
  const [githubRepo, setGithubRepo] = useState('');
  const [lastGhSha, setLastGhSha] = useState('');
  const [ghStatus, setGhStatus] = useState<string | null>(null);
  const [ghBusy, setGhBusy] = useState(false);
  const [ragReport, setRagReport] = useState<AgenticDiagnosisData | null>(null);
  const [ragBusy, setRagBusy] = useState(false);
  const [rankSubTab, setRankSubTab] = useState<'board' | 'mistakes'>('board');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    () => save.preferredChapterId || chapters[0]?.id || 'ch01_langchain'
  );
  const [errorMaxSec, setErrorMaxSec] = useState<number>(() => randomErrorDelaySec());
  const [nextErrorSec, setNextErrorSec] = useState<number>(errorMaxSec);
  const [autoIncidentEnabled, setAutoIncidentEnabled] = useState(true);
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [copiedMd, setCopiedMd] = useState(false);

  // Interactive Rig States
  const [heroMood, setHeroMood] = useState<RigMood>('IDLE');
  const [seniorMood, setSeniorMood] = useState<RigMood>('IDLE');
  const [mlopsMood, setMlopsMood] = useState<RigMood>('IDLE');
  const [heroSpeech, setHeroSpeech] = useState<string | null>(null);
  const [seniorSpeech, setSeniorSpeech] = useState<string | null>(null);
  const [mlopsSpeech, setMlopsSpeech] = useState<string | null>(null);
  const [cutIn, setCutIn] = useState<CutInEvent | null>(null);
  const [pops, setPops] = useState<FloatingPop[]>([]);
  const [sirenFlash, setSirenFlash] = useState(false);

  const persistCounterRef = useRef(0);
  const popIdRef = useRef(1);
  const moodTimeoutRef = useRef<number | null>(null);

  const isOneRoom = save.housingLevel >= 1;
  const beggarLevel: 0 | 1 | 2 =
    isOneRoom || save.tier >= 2 ? 0 : save.gpuLevel >= 1 || save.seniorAiLevel >= 1 ? 1 : 2;

  const spawnPop = (text: string, xPct: number, yPct: number, color = '#00F0FF') => {
    const id = popIdRef.current++;
    setPops((prev) => [...prev.slice(-10), { id, text, xPct, yPct, color }]);
    window.setTimeout(() => {
      setPops((prev) => prev.filter((p) => p.id !== id));
    }, 850);
  };

  const flashHeroMood = (mood: RigMood, ms = 900) => {
    setHeroMood(mood);
    if (moodTimeoutRef.current) window.clearTimeout(moodTimeoutRef.current);
    moodTimeoutRef.current = window.setTimeout(() => setHeroMood('IDLE'), ms);
  };

  const showSpeech = (
    setter: React.Dispatch<React.SetStateAction<string | null>>,
    msg: string,
    ms = 2100
  ) => {
    setter(msg);
    window.setTimeout(() => {
      setter((cur) => (cur === msg ? null : cur));
    }, ms);
  };

  const showCutIn = (event: CutInEvent) => {
    setCutIn(event);
    window.setTimeout(() => {
      setCutIn((cur) => (cur?.title === event.title ? null : cur));
    }, 1700);
  };

  // IDLE passive income tick (250ms) + periodic auto-save
  useEffect(() => {
    const id = window.setInterval(() => {
      const store = useGameStore.getState();
      if (store.phase !== 'IDLE') return;

      tickIdle(0.25);
      persistCounterRef.current += 1;
      if (persistCounterRef.current >= 12) {
        persistCounterRef.current = 0;
        persist();
      }
    }, 250);

    return () => window.clearInterval(id);
  }, [tickIdle, persist]);

  // Ambient character chatter & colleague floating income pops
  useEffect(() => {
    const id = window.setInterval(() => {
      const store = useGameStore.getState();
      if (store.phase !== 'IDLE') return;
      const cur = store.save;

      if (cur.seniorAiLevel >= 1) {
        spawnPop(`+₩${Math.round(cur.seniorAiLevel * 3)}`, 18, 46, '#FFB800');
      }
      if (cur.mlopsLevel >= 1) {
        spawnPop(`+₩${Math.round(cur.mlopsLevel * 4)}`, 82, 46, '#00E676');
      }

      if (Math.random() < 0.45) {
        const pool =
          cur.housingLevel >= 1 || cur.gpuLevel >= 1 ? SUCCESS_QUOTES : BEGGAR_QUOTES;
        showSpeech(setHeroSpeech, pool[Math.floor(Math.random() * pool.length)], 2200);
      }
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  // Random ERROR countdown
  useEffect(() => {
    if (!autoIncidentEnabled) return;
    const id = window.setInterval(() => {
      const store = useGameStore.getState();
      if (store.phase !== 'IDLE') return;
      setNextErrorSec((prev) => {
        if (prev <= 1) {
          setSirenFlash(true);
          setHeroMood('PANIC');
          haptics.impact();
          sound.error();
          window.setTimeout(() => {
            setSirenFlash(false);
            triggerRandomError(selectedChapterId);
          }, 280);
          const cur = useGameStore.getState().save;
          const next = calcRubberBandedErrorDelaySec(cur.consecutiveWins, cur.consecutiveFails);
          setErrorMaxSec(next);
          return next;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoIncidentEnabled, selectedChapterId, triggerRandomError]);

  const tierInfo = TIER_INFO[save.tier] ?? TIER_INFO[1];
  const diff = getDifficultyForTier(save.tier);
  const nextDiff = getDifficultyForTier(Math.min(4, save.tier + 1));
  const passivePerSec = calcPassiveIncomePerSec(save);
  const tapIncome = calcTapIncome(save);
  const bossGate = canChallengeBoss(save);

  const effectiveMood: RigMood =
    sirenFlash || (autoIncidentEnabled && nextErrorSec <= 3) ? 'PANIC' : heroMood;

  const tensionPct = autoIncidentEnabled
    ? Math.min(
        100,
        Math.max(4, Math.round(((errorMaxSec - nextErrorSec) / Math.max(1, errorMaxSec)) * 100))
      )
    : 0;

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const gained = tapStage();
    if (gained <= 0) return;
    haptics.tap();
    sound.tap();
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.min(88, Math.max(12, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.min(72, Math.max(22, ((e.clientY - rect.top) / rect.height) * 100));
    spawnPop(`+₩${gained.toLocaleString()}`, xPct, yPct, beggarLevel === 2 ? '#CBD5E1' : '#00F0FF');
  };

  const handleTapSenior = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const gained = tapStage();
    haptics.tap();
    sound.tap();
    setSeniorMood('HAPPY');
    showSpeech(
      setSeniorSpeech,
      SENIOR_QUOTES[Math.floor(Math.random() * SENIOR_QUOTES.length)],
      1800
    );
    spawnPop(`+₩${gained}`, 20, 42, '#FFB800');
    window.setTimeout(() => setSeniorMood('IDLE'), 700);
  };

  const handleTapMlops = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const gained = tapStage();
    haptics.tap();
    sound.tap();
    setMlopsMood('HAPPY');
    showSpeech(
      setMlopsSpeech,
      MLOPS_QUOTES[Math.floor(Math.random() * MLOPS_QUOTES.length)],
      1800
    );
    spawnPop(`+₩${gained}`, 80, 42, '#00E676');
    window.setTimeout(() => setMlopsMood('IDLE'), 700);
  };

  const handleBuy = (key: UpgradeKey) => {
    const ok = buyUpgrade(key);
    if (!ok) {
      haptics.error();
      sound.error();
      return;
    }

    haptics.success();
    sound.success();
    flashHeroMood('HAPPY', 1300);

    if (key === 'gpu') {
      const nextGpu = GPU_TIERS[Math.min(GPU_TIERS.length - 1, save.gpuLevel + 1)];
      showCutIn({
        title: `🔥 ${nextGpu.name} 장착!`,
        subtitle: `수익 ${nextGpu.badge} · ${nextGpu.perk}`,
        accent: '#00F0FF',
      });
      showSpeech(setHeroSpeech, '추론 속도 미쳤다!!', 2400);
    } else if (key === 'seniorAi') {
      setSeniorMood('HAPPY');
      showCutIn({
        title: '🧑‍💻 시니어 AI 개발자 합류!',
        subtitle: '스테이지 배치 + CodeSniper 힌트 지원',
        accent: '#FFB800',
      });
      showSpeech(setSeniorSpeech, '코드리뷰 맡겨줘!', 2400);
      window.setTimeout(() => setSeniorMood('IDLE'), 1200);
    } else if (key === 'dataEng') {
      showCutIn({
        title: '📊 데이터 엔지니어 합류!',
        subtitle: 'TrafficDefense 패킷 위험 태그 경고 활성화',
        accent: '#38BDF8',
      });
      showSpeech(setHeroSpeech, '데이터 파이프라인 든든하다!', 2200);
    } else if (key === 'backendEng') {
      showCutIn({
        title: '⚙️ 백엔드 엔지니어 합류!',
        subtitle: '장애 제한시간 +4초 · GraphWiring 오답선 자동 절단',
        accent: '#A78BFA',
      });
      showSpeech(setHeroSpeech, '서버 응답속도 10ms 컷!', 2200);
    } else if (key === 'mlops') {
      setMlopsMood('HAPPY');
      showCutIn({
        title: '🛡️ MLOps 엔지니어 합류!',
        subtitle: '스테이지 배치 + 1회 자동 롤백 방어',
        accent: '#00E676',
      });
      showSpeech(setMlopsSpeech, '롤백 파이프라인 구축 완료!', 2400);
      window.setTimeout(() => setMlopsMood('IDLE'), 1200);
    } else if (key === 'housing') {
      const nextHouse = HOUSING_TIERS[Math.min(HOUSING_TIERS.length - 1, save.housingLevel + 1)];
      showCutIn({
        title: `🏠 ${nextHouse.name} 입주!`,
        subtitle: `${nextHouse.perk} · 최대 HP ${nextHouse.hp}`,
        accent: '#C084FC',
      });
      showSpeech(setHeroSpeech, '드디어 성공의 냄새가 난다...!!', 2600);
    }
  };

  const triggerImmediateError = () => {
    setSirenFlash(true);
    setHeroMood('PANIC');
    haptics.impact();
    sound.error();
    window.setTimeout(() => {
      setSirenFlash(false);
      triggerRandomError(selectedChapterId);
    }, 220);
  };

  const renderUpgradeCard = (item: {
    key: UpgradeKey;
    icon: string;
    name: string;
    desc: string;
    level: number;
    maxLevel: number;
    badge: string;
  }) => {
    const maxed = item.level >= item.maxLevel;
    const cost = calcUpgradeCost(item.key, item.level);
    const affordable = !maxed && save.tokens >= cost;

    return (
      <div
        key={item.key}
        className="rounded-xl bg-[#131B33] border border-slate-800/90 p-3 flex items-center justify-between gap-2.5"
      >
        <div className="w-10 h-10 rounded-xl bg-[#0B1020] border border-slate-700/80 flex items-center justify-center text-lg shrink-0">
          {item.icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-white truncate">{item.name}</span>
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#00F0FF]/15 text-[#00F0FF] shrink-0">
              {item.badge}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{item.desc}</p>
        </div>
        <button
          type="button"
          disabled={!affordable}
          onClick={() => handleBuy(item.key)}
          className={`shrink-0 min-w-[82px] py-2.5 px-3 rounded-xl font-mono font-extrabold text-xs transition active:scale-95 ${
            maxed
              ? 'bg-slate-800 text-slate-500'
              : affordable
                ? 'bg-[#00F0FF] text-[#0B1020] shadow-[0_0_14px_rgba(0,240,255,0.35)]'
                : 'bg-slate-800/80 text-slate-500'
          }`}
        >
          {maxed ? 'MAX' : `₩${cost.toLocaleString()}`}
        </button>
      </div>
    );
  };

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden select-none">
      {/* =========================================================
          ZONE A: Main Character Stage (Top ~55% Height)
         ========================================================= */}
      <section
        className={`relative h-[55%] shrink-0 flex flex-col justify-between overflow-hidden border-b border-slate-800 transition-colors duration-700 ${
          isOneRoom
            ? 'bg-gradient-to-b from-[#1B153A] via-[#132042] to-[#0B1020]'
            : 'bg-gradient-to-b from-[#0E1117] via-[#0B0E16] to-[#07090F]'
        }`}
      >
        {/* Room Environment Backdrop (Gosiwon vs Neon One-room) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {!isOneRoom ? (
            <>
              {/* Flickering old fluorescent ceiling light */}
              <motion.div
                animate={{ opacity: [0.35, 0.7, 0.2, 0.65, 0.4] }}
                transition={{ duration: 3.4, repeat: Infinity }}
                className="absolute top-0 left-1/2 -translate-x-1/2 w-44 h-20 bg-amber-100/10 blur-2xl"
              />
              {/* Gosiwon wall grid */}
              <div
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.16) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              />
              {/* Wall sticky notes: 서류 광탈 */}
              <div className="absolute top-[28%] left-5 -rotate-6 px-2 py-1 rounded bg-amber-200/15 border border-amber-300/25 text-[8px] font-mono text-amber-200/70">
                서류 광탈 x14
              </div>
              <div className="absolute top-[25%] right-6 rotate-6 px-2 py-1 rounded bg-rose-300/10 border border-rose-400/20 text-[8px] font-mono text-rose-200/60">
                월세 D-3...
              </div>
            </>
          ) : (
            <>
              {/* Neon One-room city window skyline */}
              <div className="absolute top-[18%] right-5 w-28 h-20 rounded-lg border border-[#00F0FF]/35 bg-[#090F24]/80 overflow-hidden shadow-[0_0_20px_rgba(0,240,255,0.18)]">
                <div className="absolute bottom-0 left-2 w-4 h-11 bg-[#1D2D59]" />
                <div className="absolute bottom-0 left-8 w-5 h-14 bg-[#243B73]" />
                <div className="absolute bottom-0 left-15 w-4 h-9 bg-[#1A2952]" />
                <div className="absolute bottom-0 right-2 w-5 h-12 bg-[#2B3E7A]" />
                <div className="absolute top-2.5 left-3 w-1 h-1 rounded-full bg-[#00F0FF]" />
                <div className="absolute top-4 right-5 w-1 h-1 rounded-full bg-amber-300" />
              </div>
              <div
                className="absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 75% 25%, rgba(0,240,255,0.28), transparent 45%), radial-gradient(circle at 20% 35%, rgba(192,132,252,0.18), transparent 40%)',
                }}
              />
            </>
          )}
        </div>

        {/* Upgrade / Hire Interactive Cut-In Banner */}
        <AnimatePresence>
          {cutIn && (
            <motion.div
              initial={{ opacity: 0, y: -24, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.95 }}
              className="pointer-events-none absolute top-16 left-4 right-4 z-40 rounded-2xl bg-[#0B1020]/95 border-2 px-4 py-2.5 text-center shadow-2xl"
              style={{ borderColor: cutIn.accent }}
            >
              <div className="text-sm font-black text-white">{cutIn.title}</div>
              <div className="text-[11px] font-mono mt-0.5" style={{ color: cutIn.accent }}>
                {cutIn.subtitle}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* High-contrast Red Siren Overlay on Error Trigger */}
        {sirenFlash && (
          <div className="pointer-events-none absolute inset-0 z-30 bg-[#FF2E54]/30 border-4 border-[#FF2E54] flex items-center justify-center animate-pulse">
            <div className="px-4 py-2 rounded-xl bg-[#0B1020]/90 border border-[#FF2E54] text-[#FF2E54] font-mono font-black text-base tracking-widest">
              🚨 ERROR!! HOTFIX REQUIRED
            </div>
          </div>
        )}

        {/* Top HUD Overlay */}
        <header className="relative z-20 px-3.5 pt-3 pb-2 flex items-start justify-between gap-2 bg-gradient-to-b from-[#0B1020]/90 to-transparent">
          <div>
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/40">
                {tierInfo.badge} {getRoleTrack(save.roleTrackId).name}
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                목표: {getArchetype(save.targetArchetypeId).shortName}
              </span>
              <span
                className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border"
                style={{
                  color: diff.color,
                  borderColor: `${diff.color}66`,
                  backgroundColor: `${diff.color}18`,
                }}
              >
                {diff.label}
              </span>
            </div>
            <div className="text-2xl font-black font-mono text-white tracking-tight leading-none">
              ₩{Math.floor(save.tokens).toLocaleString()}
            </div>
            <div className="text-[11px] font-mono text-emerald-400 font-bold mt-1">
              +₩{passivePerSec.toFixed(1)}/s{' '}
              <span className="text-slate-400 font-normal">· 탭 +₩{tapIncome}</span>
            </div>
          </div>

          {/* Quick Icons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Open Leaderboard"
              onClick={() => {
                haptics.tap();
                setActiveTab('rank');
                setRankSubTab('board');
              }}
              className="w-8 h-8 rounded-lg bg-[#131B33]/90 border border-slate-700/80 flex items-center justify-center text-sm active:scale-95 transition"
            >
              🏆
            </button>
            <button
              type="button"
              aria-label="Open Mistake Log"
              onClick={() => {
                haptics.tap();
                setActiveTab('rank');
                setRankSubTab('mistakes');
              }}
              className="relative w-8 h-8 rounded-lg bg-[#131B33]/90 border border-slate-700/80 flex items-center justify-center text-sm active:scale-95 transition"
            >
              📝
              {save.mistakes.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#FF2E54] text-[9px] font-mono font-bold text-white flex items-center justify-center">
                  {save.mistakes.length}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label="Toggle Sound"
              onClick={() => {
                const next = sound.toggleMute();
                setMuted(next);
                if (!next) sound.tap();
              }}
              className="w-8 h-8 rounded-lg bg-[#131B33]/90 border border-slate-700/80 flex items-center justify-center text-sm active:scale-95 transition"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </header>

        {/* Offline Earnings Compact Toast */}
        {offlineBanner && (
          <div className="relative z-20 mx-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 px-3 py-1.5 flex items-center justify-between text-[11px]">
            <span className="text-emerald-200 font-mono">
              오프라인 +₩{offlineBanner.earned.toLocaleString()} ({Math.floor(offlineBanner.seconds / 60)}분)
            </span>
            <button
              type="button"
              onClick={dismissOfflineBanner}
              className="px-2 py-0.5 rounded bg-emerald-400 text-[#0B1020] font-bold text-[10px]"
            >
              수령
            </button>
          </div>
        )}

        {/* Interactive Tap Canvas */}
        <div
          onClick={handleStageTap}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              const gained = tapStage();
              if (gained > 0) spawnPop(`+₩${gained}`, 50, 40, '#00F0FF');
            }
          }}
          className="relative z-10 flex-1 flex items-end justify-center pb-3 px-2 cursor-pointer active:brightness-110"
        >
          {/* Floating +₩ Feedback Layer */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
            <AnimatePresence>
              {pops.map((p) => (
                <motion.div
                  key={p.id}
                  initial={{ opacity: 1, y: 0, scale: 0.85 }}
                  animate={{ opacity: 0, y: -46, scale: 1.1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.8, ease: 'easeOut' }}
                  style={{ left: `${p.xPct}%`, top: `${p.yPct}%`, color: p.color }}
                  className="absolute -translate-x-1/2 font-mono font-black text-sm drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
                >
                  {p.text}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* Character Lineup */}
          <div className="w-full flex items-end justify-around">
            {/* Left Slot: Senior AI (Slides in when hired) */}
            <div className="w-24 flex justify-center">
              {save.seniorAiLevel >= 1 ? (
                <motion.div
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                >
                  <CharacterRig
                    variant="senior"
                    mood={effectiveMood === 'PANIC' ? 'PANIC' : seniorMood}
                    prop="terminal"
                    badge={`SENIOR Lv.${save.seniorAiLevel}`}
                    size="sm"
                    speechBubble={seniorSpeech}
                    onTapCharacter={handleTapSenior}
                  />
                </motion.div>
              ) : (
                <div className="mb-4 px-2 py-1 rounded-lg border border-dashed border-slate-700/70 text-[9px] font-mono text-slate-600 text-center">
                  SENIOR 슬롯
                </div>
              )}
            </div>

            {/* Center Slot: Protagonist */}
            <div className="flex flex-col items-center">
              <CharacterRig
                variant="protagonist"
                mood={effectiveMood}
                prop={save.gpuLevel >= 1 ? 'rtx4090' : 'laptop'}
                badge={
                  save.gpuLevel >= 1
                    ? '🔥 RTX 4090'
                    : beggarLevel === 2
                      ? '💸 고시원 취준생'
                      : '보급형 노트북'
                }
                size="lg"
                beggarLevel={beggarLevel}
                speechBubble={heroSpeech}
              />
            </div>

            {/* Right Slot: MLOps (Slides in when hired) */}
            <div className="w-24 flex justify-center">
              {save.mlopsLevel >= 1 ? (
                <motion.div
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                >
                  <CharacterRig
                    variant="mlops"
                    mood={effectiveMood === 'PANIC' ? 'PANIC' : mlopsMood}
                    prop="terminal"
                    badge={`MLOPS Lv.${save.mlopsLevel}`}
                    size="sm"
                    speechBubble={mlopsSpeech}
                    onTapCharacter={handleTapMlops}
                  />
                </motion.div>
              ) : (
                <div className="mb-4 px-2 py-1 rounded-lg border border-dashed border-slate-700/70 text-[9px] font-mono text-slate-600 text-center">
                  MLOPS 슬롯
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mini Alert Strip */}
        <div className="relative z-20 px-3 py-2 bg-[#070B16]/95 border-t border-slate-800/90 flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[10px] font-mono mb-1">
              <span
                className={
                  nextErrorSec <= 4 && autoIncidentEnabled
                    ? 'text-[#FF2E54] font-bold'
                    : 'text-slate-300'
                }
              >
                {autoIncidentEnabled
                  ? `🚨 ERROR!! 감지까지 ${nextErrorSec}s (${(diff.errorDurationMs / 1000).toFixed(0)}s 제한)`
                  : '⏸ 자동 장애 감지 일시정지 (탭해서 코딩 중)'}
              </span>
              <button
                type="button"
                onClick={() => setAutoIncidentEnabled((v) => !v)}
                className="text-[9px] text-slate-400 underline"
              >
                {autoIncidentEnabled ? '일시정지' : '재개'}
              </button>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  tensionPct >= 75 ? 'bg-[#FF2E54]' : 'bg-[#00F0FF]'
                }`}
                style={{ width: `${tensionPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={triggerImmediateError}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-[#FF2E54] text-white font-mono font-extrabold text-[11px] active:scale-95 transition shadow-[0_0_12px_rgba(255,46,84,0.35)]"
          >
            ⚡ 핫픽스
          </button>
        </div>
      </section>

      {/* =========================================================
          ZONE B: Management Drawer Panel (Bottom ~45% Height)
         ========================================================= */}
      <section className="h-[45%] flex flex-col bg-[#0E152B] overflow-hidden">
        <nav className="grid grid-cols-5 bg-[#090E1D] border-b border-slate-800 px-1 py-1 gap-1 shrink-0">
          {(
            [
              { id: 'gear', label: '💻 장비' },
              { id: 'colleague', label: '👥 동료' },
              { id: 'housing', label: '🏠 부동산' },
              { id: 'boss', label: '💼 이직' },
              { id: 'rank', label: '🏆 랭킹' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  haptics.tap();
                  sound.tap();
                  setActiveTab(tab.id);
                }}
                className={`py-2 rounded-lg text-[11px] font-bold transition ${
                  active
                    ? 'bg-[#00F0FF]/18 text-[#00F0FF] border border-[#00F0FF]/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {activeTab === 'gear' && (() => {
            const curGpu = GPU_TIERS[save.gpuLevel] ?? GPU_TIERS[0];
            const nextGpu = GPU_TIERS[save.gpuLevel + 1];
            return (
              <>
                {renderUpgradeCard({
                  key: 'gpu',
                  icon: '🖥️',
                  name: nextGpu ? `${curGpu.name} → ${nextGpu.name}` : curGpu.name,
                  desc: nextGpu
                    ? `수익 ${nextGpu.badge} · ${nextGpu.perk}`
                    : `최고 사양 달성! (${curGpu.badge} · ${curGpu.perk})`,
                  level: save.gpuLevel,
                  maxLevel: 3,
                  badge: nextGpu ? nextGpu.badge : 'MAX',
                })}
                <div className="rounded-xl bg-[#0B1020]/70 border border-slate-800/80 p-3 text-[11px] text-slate-400 font-mono leading-relaxed">
                  💡 현재 장비: <span className="text-[#00F0FF]">{curGpu.name}</span> ({curGpu.badge}) · 탭 +₩{tapIncome}
                </div>
              </>
            );
          })()}

          {activeTab === 'colleague' && (
            <>
              {renderUpgradeCard({
                key: 'seniorAi',
                icon: '🧑‍💻',
                name: '시니어 AI 개발자',
                desc: '스테이지 합류(+₩3/s) · CodeSniper 힌트 라인 하이라이트',
                level: save.seniorAiLevel,
                maxLevel: 5,
                badge: `Lv.${save.seniorAiLevel}`,
              })}
              {renderUpgradeCard({
                key: 'dataEng',
                icon: '📊',
                name: '데이터 엔지니어',
                desc: '패시브(+₩3.5/s) · TrafficDefense 패킷 위험 태그 경고',
                level: save.dataEngLevel,
                maxLevel: 5,
                badge: `Lv.${save.dataEngLevel}`,
              })}
              {renderUpgradeCard({
                key: 'backendEng',
                icon: '⚙️',
                name: '백엔드 엔지니어',
                desc: '패시브(+₩4/s) · 장애 제한시간 +4s & GraphWiring 자동 절단',
                level: save.backendEngLevel,
                maxLevel: 5,
                badge: `Lv.${save.backendEngLevel}`,
              })}
              {renderUpgradeCard({
                key: 'mlops',
                icon: '🛡️',
                name: 'MLOps 엔지니어',
                desc: '스테이지 합류(+₩4.5/s) · 오프라인 수익 & 1회 자동 롤백',
                level: save.mlopsLevel,
                maxLevel: 5,
                badge: `Lv.${save.mlopsLevel}`,
              })}
            </>
          )}

          {activeTab === 'housing' && (() => {
            const curHouse = HOUSING_TIERS[save.housingLevel] ?? HOUSING_TIERS[0];
            const nextHouse = HOUSING_TIERS[save.housingLevel + 1];
            return (
              <>
                {renderUpgradeCard({
                  key: 'housing',
                  icon: '🏠',
                  name: nextHouse ? `${curHouse.name} → ${nextHouse.name}` : curHouse.name,
                  desc: nextHouse
                    ? `${nextHouse.perk} · 최대 HP ${nextHouse.hp}`
                    : `최고급 부동산 입주 완료! (${curHouse.perk})`,
                  level: save.housingLevel,
                  maxLevel: 4,
                  badge: nextHouse ? nextHouse.badge : 'MAX',
                })}
                <div className="rounded-xl bg-[#0B1020]/70 border border-slate-800/80 p-3 text-[11px] text-slate-400 font-mono">
                  🏡 현재 거주지: <span className="text-purple-300">{curHouse.name}</span> ({curHouse.perk})
                </div>
              </>
            );
          })()}

          {activeTab === 'boss' && (
            <div className="space-y-2.5">
              {/* 5-Archetype Competency Fit Dashboard */}
              {(() => {
                const ranked = scoreArchetypes(save.decisionVector);
                const top = ranked[0];
                return (
                  <div className="rounded-xl bg-[#111A33] border border-slate-800 p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#00F0FF] font-bold">📊 5대 기업 아키타입 적합도</span>
                      <span className="text-amber-300 font-bold">
                        TOP: {top.archetype.shortName} {top.score}%
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {ranked.map(({ archetype, score }) => (
                        <div
                          key={archetype.id}
                          className="rounded-lg bg-[#0B1020] border border-slate-800 px-1 py-1.5 text-center"
                        >
                          <div className="text-[9px] text-slate-400 truncate">
                            {archetype.shortName}
                          </div>
                          <div className="text-[11px] font-mono font-black text-[#00F0FF]">
                            {score}%
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Agentic RAG Live Market Fact-Check Trigger */}
                    <button
                      type="button"
                      disabled={ragBusy}
                      onClick={async () => {
                        haptics.tap();
                        sound.tap();
                        setRagBusy(true);
                        try {
                          const data = await requestAgenticDiagnosis({
                            role_track_id: save.roleTrackId,
                            target_archetype_id: save.targetArchetypeId,
                            weak_concept_tags: save.weakConceptTags,
                            decision_vector: save.decisionVector,
                            top_archetype_name: top.archetype.name,
                            top_archetype_score: top.score,
                          });
                          setRagReport(data);
                        } finally {
                          setRagBusy(false);
                        }
                      }}
                      className="w-full py-2 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/50 text-[#00F0FF] font-mono font-bold text-[11px] active:scale-95 transition disabled:opacity-50"
                    >
                      {ragBusy
                        ? '🔎 Agentic RAG (bge-m3) 최신 시장 근거 검색 중...'
                        : '🔎 이번 달 채용 시장 기준 Agentic RAG 팩트 진단'}
                    </button>

                    {ragReport && (
                      <div className="rounded-lg bg-[#070B16] border border-[#00F0FF]/35 p-2.5 space-y-1.5 text-[10px]">
                        <div className="flex items-center justify-between font-mono">
                          <span className="text-amber-300 font-bold">{ragReport.market_grade}</span>
                          <span className="text-slate-400">hops: {ragReport.hops_used}</span>
                        </div>
                        <p className="text-slate-200 leading-relaxed">{ragReport.blunt_feedback}</p>
                        <div className="space-y-1 pt-1 border-t border-slate-800">
                          <div className="font-mono text-[#00E676]">📌 인용된 최신 근거:</div>
                          {ragReport.citations.map((c) => (
                            <div key={c.doc_id} className="truncate text-slate-300">
                              •{' '}
                              {c.source_url ? (
                                <a
                                  href={c.source_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline text-[#00F0FF]"
                                >
                                  {c.title}
                                </a>
                              ) : (
                                c.title
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="font-mono text-[9px] text-slate-500 pt-1 border-t border-slate-800 space-y-0.5">
                          {ragReport.agent_trace.map((line, idx) => (
                            <div key={idx} className="truncate">{line}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="rounded-xl bg-gradient-to-r from-[#231028] to-[#131B33] border border-[#FF2E54]/45 p-3">
                <div className="flex items-center justify-between text-[10px] font-mono mb-1.5">
                  <span className="text-[#FF2E54] font-bold">
                    TIER {save.tier} ({diff.label}) → TIER {Math.min(4, save.tier + 1)} ({nextDiff.label})
                  </span>
                  <span className="text-slate-300">{bossGate.unlocked ? '도전 가능!' : '조건 미달'}</span>
                </div>

                {/* Next Difficulty Preview */}
                <div className="rounded-lg bg-[#0B1020]/75 border border-slate-800 px-2.5 py-1.5 mb-2 text-[10px] font-mono text-slate-300 flex justify-between">
                  <span>승진 시 난이도: 제한 {(nextDiff.errorDurationMs / 1000).toFixed(0)}s</span>
                  <span className="text-amber-300">보상 ×{nextDiff.rewardMultiplier}</span>
                </div>

                <div className="space-y-1.5 mb-2.5 text-[11px] font-mono">
                  <div>
                    <div className="flex justify-between text-slate-300 mb-0.5">
                      <span>자금 조건</span>
                      <span>
                        ₩{Math.floor(save.tokens).toLocaleString()} / ₩{bossGate.requiredMoney.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-[#00F0FF]"
                        style={{
                          width: `${Math.min(100, (save.tokens / Math.max(1, bossGate.requiredMoney)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-slate-300 mb-0.5">
                      <span>핫픽스 해결 수</span>
                      <span>
                        {save.solvedCount} / {bossGate.requiredSolved} 문제
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-[#00E676]"
                        style={{
                          width: `${Math.min(100, (save.solvedCount / Math.max(1, bossGate.requiredSolved)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!bossGate.unlocked && !save.sandboxUnlockAll}
                  onClick={() => {
                    haptics.impact();
                    startBossRush(selectedChapterId);
                  }}
                  className="w-full py-2.5 rounded-xl font-extrabold text-xs tracking-wide transition active:scale-95 disabled:opacity-40 bg-gradient-to-r from-[#FF2E54] to-amber-500 text-white"
                >
                  {bossGate.unlocked || save.sandboxUnlockAll
                    ? '🔥 이직 면접 도전! (60초 보스 러시)'
                    : '🔒 조건 달성 시 이직 면접 해금'}
                </button>
              </div>

              {/* Chapter Selector with Tier Lock */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono text-slate-400 px-0.5">
                  학습 챕터 선택 {save.sandboxUnlockAll ? '(자유 시뮬 전체 개방)' : '(승진 시 상위 해금)'}
                </div>
                {chapters.map((ch) => {
                  const locked = !save.sandboxUnlockAll && ch.tier > save.tier;
                  const selected = ch.id === selectedChapterId;
                  const rec = getStageRecommendation(ch.id, save.roleTrackId, save.targetArchetypeId);
                  const solvedInChapter = ch.scenarios.filter((sc) =>
                    save.solvedIds.includes(sc.id)
                  ).length;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        haptics.tap();
                        setSelectedChapterId(ch.id);
                      }}
                      className={`w-full text-left rounded-xl px-3 py-2 border transition flex items-center justify-between ${
                        locked
                          ? 'bg-[#0B1020]/60 border-slate-800/60 opacity-50'
                          : selected
                            ? 'bg-[#172344] border-[#00F0FF]'
                            : 'bg-[#131B33] border-slate-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#00F0FF]">
                          <span>CH.{String(ch.order).padStart(2, '0')} · {ch.boss.name}</span>
                          {rec.priority >= 2 && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 text-[9px]">
                              {rec.level === 'BEST_MATCH' ? '🔥 핵심' : '★ 필수'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-bold text-white">
                          {locked ? `🔒 ${ch.title} (Tier ${ch.tier} 승진 해금)` : ch.title}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {solvedInChapter}/{ch.scenarios.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* GitHub Action Plan & Re-Verification Loop */}
              <div className="rounded-xl bg-[#111A33] border border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#00E676] font-bold">🐙 GitHub 실무 보완 &amp; 재검증</span>
                  <span className="text-slate-400">인증 배지: {save.githubVerifiedCount}회</span>
                </div>
                <input
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="owner/repo (예: my-id/rag-project)"
                  className="w-full rounded-lg bg-[#0B1020] border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#00F0FF]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={ghBusy || !githubRepo.trim()}
                    onClick={async () => {
                      setGhBusy(true);
                      setGhStatus(null);
                      try {
                        const res = await verifyGithubRepo({
                          repo: githubRepo.trim(),
                          previous_commit_sha: lastGhSha,
                        });
                        setLastGhSha(res.latest_commit_sha);
                        setGhStatus(res.message);
                        if (res.verified && res.reward_tokens > 0) {
                          grantBonusTokens(res.reward_tokens, true);
                          haptics.success();
                          sound.success();
                        }
                      } catch (err) {
                        setGhStatus(
                          `오류: ${err instanceof Error ? err.message : '백엔드 미실행 또는 잘못된 레포'}`
                        );
                      } finally {
                        setGhBusy(false);
                      }
                    }}
                    className="py-2 rounded-lg bg-[#00E676]/20 border border-[#00E676]/50 text-[#00E676] font-bold text-[11px] disabled:opacity-40"
                  >
                    🔄 내 GitHub 재검증
                  </button>
                  <button
                    type="button"
                    disabled={ghBusy}
                    onClick={async () => {
                      const topArch = scoreArchetypes(save.decisionVector)[0]?.archetype.name ?? 'AI 스타트업형';
                      try {
                        const res = await requestCareerActionPlan({
                          target_jd: `${topArch} AI/LLM 엔지니어`,
                          top_archetype: topArch,
                          weak_concept_tags: save.weakConceptTags,
                          github_repo: githubRepo.trim(),
                        });
                        const blob = new Blob([res.markdown_plan], { type: 'text/markdown;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'GitHub_Action_Plan.md';
                        a.click();
                        URL.revokeObjectURL(url);
                        setGhStatus('✅ GitHub_Action_Plan.md 다운로드 완료!');
                      } catch {
                        setGhStatus('백엔드(8000) 실행 시 맞춤 Action Plan .md를 생성합니다.');
                      }
                    }}
                    className="py-2 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/40 text-[#00F0FF] font-bold text-[11px]"
                  >
                    📄 Action Plan .md
                  </button>
                </div>
                {ghStatus && (
                  <div className="text-[10px] font-mono text-amber-300 bg-[#0B1020] rounded-lg px-2 py-1.5">
                    {ghStatus}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'rank' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5 bg-[#090E1D] p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setRankSubTab('board')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold ${
                    rankSubTab === 'board'
                      ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                      : 'text-slate-400'
                  }`}
                >
                  🏆 글로벌 랭킹
                </button>
                <button
                  type="button"
                  onClick={() => setRankSubTab('mistakes')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold ${
                    rankSubTab === 'mistakes'
                      ? 'bg-[#FF2E54]/20 text-[#FF2E54]'
                      : 'text-slate-400'
                  }`}
                >
                  📝 오답노트 ({save.mistakes.length})
                </button>
              </div>

              {rankSubTab === 'board' ? (
                <>
                  {leaderboardSlot ?? (
                    <div className="rounded-xl bg-[#131B33] border border-slate-800 p-4 text-center text-xs text-slate-400">
                      리더보드 로딩 중...
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-800/80 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirmReset) {
                          setConfirmReset(true);
                          window.setTimeout(() => setConfirmReset(false), 3000);
                          return;
                        }
                        haptics.impact();
                        setConfirmReset(false);
                        resetNewGame();
                        setActiveTab('gear');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold transition ${
                        confirmReset
                          ? 'bg-[#FF2E54] text-white'
                          : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {confirmReset ? '⚠️ 한 번 더 누르면 처음부터 초기화!' : '🔄 처음부터 다시 시작'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  {save.mistakes.length > 0 && (
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => downloadMistakesMarkdown(save.mistakes)}
                        className="px-2.5 py-1 rounded-lg bg-[#00F0FF]/15 text-[#00F0FF] text-[10px] font-mono font-bold"
                      >
                        .md 저장
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(buildMistakesMarkdown(save.mistakes));
                            setCopiedMd(true);
                            window.setTimeout(() => setCopiedMd(false), 1500);
                          } catch {
                            downloadMistakesMarkdown(save.mistakes);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[10px] font-mono"
                      >
                        {copiedMd ? '복사됨!' : 'MD 복사'}
                      </button>
                      <button
                        type="button"
                        onClick={clearMistakes}
                        className="px-2.5 py-1 rounded-lg bg-[#FF2E54]/15 text-[#FF2E54] text-[10px] font-mono"
                      >
                        비우기
                      </button>
                    </div>
                  )}

                  {save.mistakes.length === 0 ? (
                    <div className="rounded-xl bg-[#131B33] border border-slate-800 p-5 text-center text-xs text-slate-400">
                      기록된 오답이 없습니다. 장애 실패 시 이곳에 자동 저장됩니다.
                    </div>
                  ) : (
                    save.mistakes.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl bg-[#131B33] border border-slate-800 p-2.5 space-y-1"
                      >
                        <div className="text-xs font-bold text-white">{m.title}</div>
                        <div className="text-[10px] font-mono text-[#FF2E54] bg-[#070B16] p-1.5 rounded break-all">
                          {m.traceFail}
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">{m.explanation}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
