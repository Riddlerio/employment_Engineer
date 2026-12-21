import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../core/gameStore';
import { TIMING_CONFIG } from '../core/timingConfig';
import { getBossTransitionBonusMs, getCascadingTimeBonusSec } from '../core/economy';
import { AccurateTimerHandle, createAccurateTimer } from '../core/guards';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';
import { CodeSniper } from '../engines/CodeSniper';
import { TuningConsole } from '../engines/TuningConsole';
import { GraphWiring } from '../engines/GraphWiring';
import { TrafficDefense } from '../engines/TrafficDefense';
import { CharacterRig, RigMood } from './CharacterRig';

export function BossArena() {
  const bossSession = useGameStore((s) => s.bossSession);
  const activeScenario = useGameStore((s) => s.activeScenario);
  const save = useGameStore((s) => s.save);
  const isSubmitting = useGameStore((s) => s.isSubmitting);
  const submitBossScenarioAttempt = useGameStore((s) => s.submitBossScenarioAttempt);
  const finishBossTransition = useGameStore((s) => s.finishBossTransition);
  const expireBossRush = useGameStore((s) => s.expireBossRush);

  const totalDurationMs =
    ((bossSession?.chapter.boss.time_limit_sec ?? 60) + getCascadingTimeBonusSec(save.housingLevel)) *
    1000;
  const [remainingMs, setRemainingMs] = useState<number>(totalDurationMs);
  const [inCoyote, setInCoyote] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [cascadingOverlay, setCascadingOverlay] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [bossMood, setBossMood] = useState<RigMood>('IDLE');

  const timerRef = useRef<AccurateTimerHandle | null>(null);
  const coyoteRef = useRef(false);
  const lastTickStepRef = useRef<number>(-1);

  // Start total 60s boss timer once per boss session
  useEffect(() => {
    const duration = (useGameStore.getState().bossSession?.chapter.boss.time_limit_sec ?? 60) * 1000;
    setRemainingMs(duration);
    setInCoyote(false);
    coyoteRef.current = false;
    lastTickStepRef.current = -1;

    const timer = createAccurateTimer(
      duration,
      (rem, coyote) => {
        setRemainingMs(rem);
        setInCoyote(coyote);
        coyoteRef.current = coyote;

        const sec = rem / 1000;
        if (sec <= TIMING_CONFIG.URGENCY_THRESHOLD_SEC && sec > 0) {
          const step =
            sec <= TIMING_CONFIG.CRITICAL_THRESHOLD_SEC ? Math.floor(sec * 2) : Math.floor(sec);
          if (step !== lastTickStepRef.current) {
            lastTickStepRef.current = step;
            sound.tick(sec <= TIMING_CONFIG.CRITICAL_THRESHOLD_SEC);
          }
        }
      },
      () => {
        haptics.error();
        sound.error();
        expireBossRush();
      }
    );
    timerRef.current = timer;
    timer.start();

    return () => {
      timer.stop();
      timerRef.current = null;
    };
  }, [expireBossRush]);

  if (!bossSession || !activeScenario) return null;

  const remainingSec = remainingMs / 1000;
  const isUrgent = remainingSec <= TIMING_CONFIG.URGENCY_THRESHOLD_SEC;
  const isCritical = remainingSec <= TIMING_CONFIG.CRITICAL_THRESHOLD_SEC;
  const timerPct = Math.max(0, Math.min(100, (remainingMs / totalDurationMs) * 100));
  const bossHpPct = (bossSession.bossHp / bossSession.maxBossHp) * 100;

  const handleEngineSubmit = (payload: { success: boolean; userInput: string }) => {
    setShaking(true);
    window.setTimeout(() => setShaking(false), TIMING_CONFIG.SCREEN_SHAKE_MS);

    const outcome = submitBossScenarioAttempt({
      success: payload.success,
      userInput: payload.userInput,
      clutchSave: payload.success && coyoteRef.current,
    });

    if (outcome.finished) {
      timerRef.current?.stop();
      if (payload.success) {
        haptics.success();
        sound.success();
      } else {
        haptics.error();
        sound.error();
      }
      return;
    }

    if (outcome.autoRolledBack) {
      haptics.impact();
      sound.error();
      setStatusBanner('🛡️ MLOps 자동 롤백 발동! HP 피해 무효화');
      window.setTimeout(() => setStatusBanner(null), 1400);
      return;
    }

    if (outcome.advanced) {
      haptics.success();
      sound.success();
      setBossMood('PANIC');
      timerRef.current?.pause();

      const pauseMs =
        (outcome.cascadingModifier
          ? TIMING_CONFIG.BOSS_CASCADING_PAUSE_MS
          : TIMING_CONFIG.BOSS_NEXT_TRANSITION_MS) + getBossTransitionBonusMs(save.gpuLevel);

      if (outcome.cascadingModifier) {
        setCascadingOverlay(outcome.cascadingModifier);
      } else {
        setStatusBanner('✅ 방어 성공! 다음 면접 질문 로딩 중...');
      }

      window.setTimeout(() => {
        setStatusBanner(null);
        setCascadingOverlay(null);
        setBossMood('IDLE');
        finishBossTransition();
        timerRef.current?.resume();
      }, pauseMs);
    } else {
      haptics.error();
      sound.error();
      setBossMood('HAPPY');
      setStatusBanner('❌ 오답! 면접관 압박으로 HP -1');
      window.setTimeout(() => {
        setStatusBanner(null);
        setBossMood('IDLE');
      }, 1300);
    }
  };

  return (
    <div
      className={`relative flex-1 flex flex-col p-4 overflow-y-auto ${
        shaking ? 'animate-hotfix-shake' : ''
      }`}
    >
      {isUrgent && (
        <div
          className={`pointer-events-none fixed inset-0 z-20 border-4 border-[#FF2E54]/65 shadow-[inset_0_0_55px_rgba(255,46,84,0.5)] ${
            isCritical ? 'animate-pulse' : ''
          }`}
        />
      )}

      {/* Boss Header Card with Articulated Boss Mannequin Rig */}
      <div className="rounded-2xl bg-gradient-to-br from-[#1C1229] to-[#131B33] border border-[#FF2E54]/40 p-3.5 mb-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2.5">
            <CharacterRig
              variant="boss"
              mood={bossMood}
              prop="none"
              badge="CTO"
              size="sm"
              className="shrink-0 -my-2"
            />
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-[#FF2E54]">
                BOSS RUSH // STAGE {bossSession.currentIndex + 1}/{bossSession.scenarios.length}
              </div>
              <div className="text-base font-extrabold text-white">
                {bossSession.chapter.boss.name}
              </div>
              <div className="text-[11px] text-slate-400">
                {bossSession.chapter.boss.role}
              </div>
            </div>
          </div>
          <div className="text-right font-mono shrink-0">
            <div className="text-[10px] text-slate-400">남은 시간</div>
            <div
              className={`text-base font-black ${
                inCoyote
                  ? 'text-amber-300'
                  : isUrgent
                    ? 'text-[#FF2E54]'
                    : 'text-[#00F0FF]'
              }`}
            >
              {inCoyote ? 'CLUTCH!' : `${remainingSec.toFixed(1)}s`}
            </div>
          </div>
        </div>

        {/* Boss HP Bar */}
        <div className="mb-2">
          <div className="flex justify-between text-[10px] font-mono text-slate-300 mb-1">
            <span>BOSS HP</span>
            <span>
              {bossSession.bossHp} / {bossSession.maxBossHp}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#FF2E54] to-amber-400 transition-all duration-300"
              style={{ width: `${bossHpPct}%` }}
            />
          </div>
        </div>

        {/* Timer Bar & Player HP */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1 text-xs">
            <span className="text-[10px] font-mono text-slate-400 mr-1">MY HP</span>
            {Array.from({ length: bossSession.maxPlayerHp }).map((_, i) => (
              <span
                key={i}
                className={i < bossSession.playerHp ? 'text-[#FF2E54]' : 'text-slate-700'}
              >
                ♥
              </span>
            ))}
          </div>
          {bossSession.autoRollbackAvailable && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
              MLOps 롤백 대기
            </span>
          )}
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden mt-2">
          <div
            className={`h-full transition-[width] duration-75 ${
              isUrgent ? 'bg-[#FF2E54]' : 'bg-[#00F0FF]'
            }`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      </div>

      {/* Transition / Feedback Toast */}
      {statusBanner && (
        <div className="mb-3 rounded-xl bg-[#00F0FF]/15 border border-[#00F0FF]/50 px-3 py-2 text-xs font-mono text-[#00F0FF] text-center">
          {statusBanner}
        </div>
      )}

      {/* Cascading Attack Dialogue Overlay (800ms pause) */}
      {cascadingOverlay && (
        <div className="fixed inset-0 z-40 bg-[#0B1020]/88 flex items-center justify-center p-6">
          <div className="w-full max-w-[360px] rounded-2xl border-2 border-[#FF2E54] bg-[#210D1B] p-5 text-center shadow-[0_0_32px_rgba(255,46,84,0.45)]">
            <div className="text-[10px] font-mono uppercase tracking-widest text-amber-300 mb-1">
              ⚡ CASCADING ATTACK // 추가 제약 조건
            </div>
            <div className="text-sm font-extrabold text-white leading-relaxed">
              {cascadingOverlay}
            </div>
          </div>
        </div>
      )}

      {/* Active Engine */}
      <div className="flex-1">
        {activeScenario.engine === 'CODE_SNIPER' && (
          <CodeSniper
            scenario={activeScenario}
            seniorAiLevel={save.seniorAiLevel}
            disabled={bossSession.inTransition || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
        {activeScenario.engine === 'TUNING_CONSOLE' && (
          <TuningConsole
            scenario={activeScenario}
            gpuLevel={save.gpuLevel}
            tier={save.tier}
            disabled={bossSession.inTransition || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
        {activeScenario.engine === 'GRAPH_WIRING' && (
          <GraphWiring
            scenario={activeScenario}
            backendEngLevel={save.backendEngLevel}
            disabled={bossSession.inTransition || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
        {activeScenario.engine === 'TRAFFIC_DEFENSE' && (
          <TrafficDefense
            scenario={activeScenario}
            dataEngLevel={save.dataEngLevel}
            gpuLevel={save.gpuLevel}
            disabled={bossSession.inTransition || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
      </div>
    </div>
  );
}
