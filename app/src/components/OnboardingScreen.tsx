import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from '../core/gameStore';
import {
  ARCHETYPES,
  getArchetype,
  getRoleTrack,
  getStageRecommendation,
  ROLE_TRACKS,
  RoleTrackId,
} from '../core/rubric';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';
import { CharacterRig } from './CharacterRig';

type Step = 1 | 2 | 3 | 4;

const ARCHETYPE_THEME: Record<
  string,
  { gradient: string; accent: string; emoji: string; svgPattern: string }
> = {
  fintech_strict: {
    gradient: 'from-[#0A2540] via-[#0F3460] to-[#081226]',
    accent: '#38BDF8',
    emoji: '🏦',
    svgPattern: 'M0 80 L40 50 L80 65 L120 25 L160 40 L200 10',
  },
  ai_startup_fast: {
    gradient: 'from-[#2A0E3D] via-[#3B1254] to-[#0E0B1E]',
    accent: '#00F0FF',
    emoji: '🚀',
    svgPattern: 'M10 90 Q80 15 190 20',
  },
  platform_scale: {
    gradient: 'from-[#0D2B2A] via-[#103E3A] to-[#08151A]',
    accent: '#00E676',
    emoji: '🌐',
    svgPattern: 'M0 60 H60 V30 H120 V70 H200',
  },
  commerce_metric: {
    gradient: 'from-[#361B0A] via-[#4A250E] to-[#140D0B]',
    accent: '#FFB800',
    emoji: '📊',
    svgPattern: 'M20 85 V45 M60 85 V25 M100 85 V55 M140 85 V15 M180 85 V35',
  },
  enterprise_ax: {
    gradient: 'from-[#2B1022] via-[#421531] to-[#120A16]',
    accent: '#F472B6',
    emoji: '🛡️',
    svgPattern: 'M100 10 L165 35 V70 C165 95 100 112 100 112 C100 112 35 95 35 70 V35 Z',
  },
};

const CHAPTER_THEME: Record<
  string,
  { gradient: string; accent: string; emoji: string; engines: string; shortTag: string }
> = {
  ch01_langchain: {
    gradient: 'from-[#0D213B] via-[#133259] to-[#081020]',
    accent: '#00F0FF',
    emoji: '⛓️',
    engines: 'CODE SNIPER · TUNING',
    shortTag: 'CH.01 LCEL/가드',
  },
  ch02_rag: {
    gradient: 'from-[#0C2B22] via-[#124536] to-[#071514]',
    accent: '#00E676',
    emoji: '🔍',
    engines: 'CODE SNIPER · TUNING',
    shortTag: 'CH.02 Hybrid RAG',
  },
  ch03_langgraph: {
    gradient: 'from-[#26113B] via-[#3A1959] to-[#0E0A1B]',
    accent: '#C084FC',
    emoji: '🕸️',
    engines: 'GRAPH WIRING · TRAFFIC',
    shortTag: 'CH.03 LangGraph/보안',
  },
  ch04_finetuning: {
    gradient: 'from-[#3B0F1D] via-[#571429] to-[#14080E]',
    accent: '#FF2E54',
    emoji: '🔥',
    engines: 'QLORA · TRAFFIC · GRAPH',
    shortTag: 'CH.04 QLoRA/서빙',
  },
};

export function OnboardingScreen() {
  const save = useGameStore((s) => s.save);
  const chapters = useGameStore((s) => s.chapters);
  const completeOnboarding = useGameStore((s) => s.completeOnboarding);

  const [step, setStep] = useState<Step>(1);
  const [nickname, setNickname] = useState(save.nickname || 'AI취준생');
  const [roleTrackId, setRoleTrackId] = useState<RoleTrackId>(save.roleTrackId || 'llm_engineer');
  const [archetypeId, setArchetypeId] = useState(save.targetArchetypeId || ARCHETYPES[1].id);
  const [chapterId, setChapterId] = useState(
    save.preferredChapterId || chapters[0]?.id || 'ch01_langchain'
  );
  const [sandboxUnlockAll, setSandboxUnlockAll] = useState(true);

  const selectedRole = getRoleTrack(roleTrackId);
  const selectedArch = getArchetype(archetypeId);

  // Sort chapters by (Role x Company) recommendation priority so BEST MATCH is always on top
  const rankedChapters = useMemo(() => {
    return [...chapters]
      .map((ch) => ({
        chapter: ch,
        rec: getStageRecommendation(ch.id, roleTrackId, archetypeId),
      }))
      .sort((a, b) => b.rec.priority - a.rec.priority || a.chapter.order - b.chapter.order);
  }, [chapters, roleTrackId, archetypeId]);

  const goStep = (next: Step) => {
    haptics.tap();
    sound.tap();
    if (next === 4 && rankedChapters.length > 0) {
      // Auto-select top recommended stage for the chosen Role x Company
      setChapterId(rankedChapters[0].chapter.id);
    }
    setStep(next);
  };

  const handleStart = () => {
    haptics.success();
    sound.success();
    completeOnboarding({
      nickname,
      roleTrackId,
      targetArchetypeId: archetypeId,
      preferredChapterId: chapterId,
      sandboxUnlockAll,
    });
  };

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-[#0B1020]">
      {/* 4-Step Progress Header */}
      <header className="px-4 pt-3.5 pb-2.5 border-b border-slate-800/80 bg-[#0D1428] shrink-0">
        <div className="flex items-center justify-between mb-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => goStep((step - 1) as Step)}
              className="text-xs font-mono text-slate-300 hover:text-[#00F0FF] px-2 py-1 rounded-lg bg-slate-800/70"
            >
              ← 이전
            </button>
          ) : (
            <span className="text-[10px] font-mono tracking-widest text-[#00F0FF]">
              HOTFIX TYCOON
            </span>
          )}
          <span className="text-[11px] font-mono text-slate-400">STEP {step} / 4</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className={`h-1.5 rounded-full transition-colors ${
                n <= step ? 'bg-[#00F0FF]' : 'bg-slate-800'
              }`}
            />
          ))}
        </div>
      </header>

      <div className="flex-1 relative overflow-hidden">
        <AnimatePresence mode="wait">
          {/* STEP 1: Guest Login */}
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.2 }}
              className="h-full flex flex-col justify-between p-5 bg-gradient-to-b from-[#131C3A] via-[#0D1326] to-[#070A14]"
            >
              <div className="text-center mt-2">
                <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#00F0FF]/15 border border-[#00F0FF]/40 text-[10px] font-mono text-[#00F0FF] mb-2">
                  실제 채용 JD 기반 AI/LLM 시뮬레이터
                </div>
                <h1 className="text-2xl font-black text-white tracking-tight">AI 취준생 키우기</h1>
                <p className="text-xs text-slate-400 mt-1">
                  직무와 목표 기업에 맞춘 실제 프로덕션 장애를 해결하세요.
                </p>
              </div>

              <div className="flex flex-col items-center my-2">
                <CharacterRig
                  variant="protagonist"
                  mood="IDLE"
                  prop="laptop"
                  badge="💸 고시원 취준생"
                  size="lg"
                  beggarLevel={2}
                  speechBubble="서류 광탈 그만... 실무로 증명한다!"
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-300 mb-1.5">
                    닉네임 (간편 게스트 로그인)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="닉네임 입력"
                    className="w-full rounded-xl bg-[#070B16] border border-slate-700 px-4 py-3 text-sm font-bold text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => goStep(2)}
                  className="w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-sm active:scale-95 transition shadow-[0_0_20px_rgba(0,240,255,0.35)]"
                >
                  다음: 직무(직업) 선택 →
                </button>
              </div>
            </motion.div>
          )}

          {/* STEP 2: Role Track Selection (3 Evidence-Backed Careers) */}
          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.2 }}
              className="h-full flex flex-col p-4"
            >
              <div className="mb-3 shrink-0">
                <h2 className="text-lg font-black text-white">지원 직무(직업) 선택</h2>
                <p className="text-xs text-slate-400">
                  국내 주요 AI 채용 JD 기반으로 직무별 특화 버프와 추천 스테이지가 달라집니다.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 pb-2">
                {ROLE_TRACKS.map((role) => {
                  const active = role.id === roleTrackId;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        sound.tap();
                        setRoleTrackId(role.id);
                      }}
                      className={`relative w-full min-h-[146px] rounded-2xl overflow-hidden text-left p-4 border-2 transition-all active:scale-[0.99] bg-gradient-to-br ${role.gradient} ${
                        active
                          ? 'border-[#00F0FF] shadow-[0_0_22px_rgba(0,240,255,0.3)]'
                          : 'border-slate-800/90 opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="pointer-events-none absolute right-3 bottom-1 text-7xl opacity-15 select-none">
                        {role.emoji}
                      </div>

                      <div className="relative z-10 flex flex-col justify-between h-full gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#0B1020]/75 border"
                            style={{ color: role.accent, borderColor: `${role.accent}66` }}
                          >
                            {role.evidenceSource}
                          </span>
                          {active && (
                            <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-[#00F0FF] text-[#0B1020] shrink-0">
                              SELECTED
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="text-lg font-black text-white">
                            {role.emoji} {role.name}
                          </div>
                          <div className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                            {role.evidenceSummary}
                          </div>
                        </div>

                        <div
                          className="text-[10px] font-mono font-bold pt-1"
                          style={{ color: role.accent }}
                        >
                          ⚡ 특화 버프: {role.perkLabel}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => goStep(3)}
                className="mt-3 shrink-0 w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-sm active:scale-95 transition shadow-[0_0_18px_rgba(0,240,255,0.32)]"
              >
                다음: 목표 기업 선택 →
              </button>
            </motion.div>
          )}

          {/* STEP 3: Target Enterprise Selection (5 Archetypes + Required Stages) */}
          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.2 }}
              className="h-full flex flex-col p-4"
            >
              <div className="mb-3 shrink-0">
                <h2 className="text-lg font-black text-white">목표 기업 아키타입 선택</h2>
                <p className="text-xs text-slate-400">
                  각 기업 유형의 실제 채용 공고에 따라 <span className="text-[#00F0FF]">필수 요구 스테이지</span>가 다릅니다.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 pb-2">
                {ARCHETYPES.map((arch) => {
                  const active = arch.id === archetypeId;
                  const theme = ARCHETYPE_THEME[arch.id] ?? ARCHETYPE_THEME.ai_startup_fast;

                  return (
                    <button
                      key={arch.id}
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        sound.tap();
                        setArchetypeId(arch.id);
                      }}
                      className={`relative w-full min-h-[142px] rounded-2xl overflow-hidden text-left p-4 border-2 transition-all active:scale-[0.99] bg-gradient-to-br ${theme.gradient} ${
                        active
                          ? 'border-[#00F0FF] shadow-[0_0_22px_rgba(0,240,255,0.3)]'
                          : 'border-slate-800/90 opacity-85 hover:opacity-100'
                      }`}
                    >
                      <svg
                        viewBox="0 0 200 110"
                        className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
                        preserveAspectRatio="none"
                      >
                        <path
                          d={theme.svgPattern}
                          fill="none"
                          stroke={theme.accent}
                          strokeWidth="4"
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="pointer-events-none absolute right-3 bottom-1 text-6xl opacity-18 select-none">
                        {theme.emoji}
                      </div>

                      <div className="relative z-10 flex flex-col justify-between h-full gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#0B1020]/75 border"
                            style={{ color: theme.accent, borderColor: `${theme.accent}66` }}
                          >
                            📌 {arch.evidence_companies}
                          </span>
                          {active && (
                            <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-[#00F0FF] text-[#0B1020] shrink-0">
                              SELECTED
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="text-base font-black text-white">
                            {theme.emoji} {arch.name}
                          </div>
                          <div className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                            {arch.evidence_summary}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1 pt-1">
                          {arch.required_chapters.map((cid) => (
                            <span
                              key={cid}
                              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#0B1020]/80 text-amber-300 border border-amber-400/35"
                            >
                              ★ 필수: {CHAPTER_THEME[cid]?.shortTag ?? cid}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => goStep(4)}
                className="mt-3 shrink-0 w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-sm active:scale-95 transition shadow-[0_0_18px_rgba(0,240,255,0.32)]"
              >
                다음: 맞춤 스테이지 추천 보기 →
              </button>
            </motion.div>
          )}

          {/* STEP 4: Role x Company Matched Stage Picker */}
          {step === 4 && (
            <motion.div
              key="step4"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.2 }}
              className="h-full flex flex-col p-4"
            >
              <div className="mb-2.5 shrink-0">
                <div className="text-[10px] font-mono text-[#00F0FF] mb-0.5">
                  {selectedRole.emoji} {selectedRole.name} × {selectedArch.name}
                </div>
                <h2 className="text-lg font-black text-white">맞춤 추천 스테이지 선택</h2>
                <p className="text-[11px] text-slate-400">
                  실제 JD 근거로 가장 중요한 스테이지를 상단에 배치했습니다.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 pb-2">
                {rankedChapters.map(({ chapter: ch, rec }) => {
                  const active = ch.id === chapterId;
                  const theme = CHAPTER_THEME[ch.id] ?? CHAPTER_THEME.ch01_langchain;

                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        sound.tap();
                        setChapterId(ch.id);
                      }}
                      className={`relative w-full min-h-[138px] rounded-2xl overflow-hidden text-left p-4 border-2 transition-all active:scale-[0.99] bg-gradient-to-br ${theme.gradient} ${
                        active
                          ? 'border-[#00F0FF] shadow-[0_0_22px_rgba(0,240,255,0.32)]'
                          : 'border-slate-800/90 opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div
                        className="pointer-events-none absolute inset-0 opacity-20"
                        style={{
                          backgroundImage:
                            'linear-gradient(rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
                          backgroundSize: '20px 20px',
                        }}
                      />
                      <div className="pointer-events-none absolute right-3 bottom-1 text-6xl opacity-18 select-none">
                        {theme.emoji}
                      </div>

                      <div className="relative z-10 flex flex-col justify-between h-full gap-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                              rec.level === 'BEST_MATCH'
                                ? 'bg-[#FF2E54]/25 text-amber-200 border-[#FF2E54]'
                                : rec.level === 'COMPANY_REQUIRED'
                                  ? 'bg-amber-400/20 text-amber-200 border-amber-400/60'
                                  : rec.level === 'ROLE_RECOMMENDED'
                                    ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/50'
                                    : 'bg-slate-900/70 text-slate-400 border-slate-700'
                            }`}
                          >
                            {rec.label}
                          </span>
                          {active && (
                            <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-[#00F0FF] text-[#0B1020] shrink-0">
                              SELECTED
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="text-base font-black text-white">
                            STAGE {String(ch.order).padStart(2, '0')} · {ch.title}
                          </div>
                          <div className="text-[11px] text-slate-200 mt-0.5">{rec.reason}</div>
                        </div>

                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-300 pt-1">
                          <span>BOSS: {ch.boss.name}</span>
                          <span style={{ color: theme.accent }}>{theme.engines}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <label className="mt-2 mb-2.5 shrink-0 flex items-center justify-between rounded-xl bg-[#131B33] border border-slate-800 px-3 py-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-200">
                  자유 시뮬 모드 (전 스테이지/보스 즉시 개방)
                </span>
                <input
                  type="checkbox"
                  checked={sandboxUnlockAll}
                  onChange={(e) => setSandboxUnlockAll(e.target.checked)}
                  className="w-4 h-4 accent-[#00F0FF]"
                />
              </label>

              <button
                type="button"
                onClick={handleStart}
                className="shrink-0 w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-sm active:scale-95 transition shadow-[0_0_20px_rgba(0,240,255,0.35)]"
              >
                🚀 시뮬레이션 시작하기
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
