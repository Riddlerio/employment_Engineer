import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../core/gameStore';
import { TIMING_CONFIG } from '../core/timingConfig';
import { getDifficultyForTier, getExtraTimeBonusMs } from '../core/economy';
import { createAccurateTimer, AccurateTimerHandle } from '../core/guards';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';
import { CodeSniper } from '../engines/CodeSniper';
import { TuningConsole } from '../engines/TuningConsole';
import { GraphWiring } from '../engines/GraphWiring';
import { TrafficDefense } from '../engines/TrafficDefense';

export function ErrorArena() {
  const activeScenario = useGameStore((s) => s.activeScenario);
  const save = useGameStore((s) => s.save);
  const isSubmitting = useGameStore((s) => s.isSubmitting);
  const errorAutoRollbackAvailable = useGameStore((s) => s.errorAutoRollbackAvailable);
  const submitErrorAttempt = useGameStore((s) => s.submitErrorAttempt);

  const diff = getDifficultyForTier(save.tier);
  const engineBaseMs =
    activeScenario?.engine === 'GRAPH_WIRING'
      ? diff.errorDurationMs + 4000
      : activeScenario?.engine === 'TRAFFIC_DEFENSE'
        ? Math.max(12000, diff.errorDurationMs - 3000) + (save.gpuLevel >= 2 ? 2500 : 0)
        : diff.errorDurationMs;
  const durationMs = engineBaseMs + getExtraTimeBonusMs(save.backendEngLevel);

  const [anticipating, setAnticipating] = useState(true);
  const [remainingMs, setRemainingMs] = useState<number>(durationMs);
  const [inCoyote, setInCoyote] = useState(false);
  const [rollbackToast, setRollbackToast] = useState(false);
  const [shaking, setShaking] = useState(false);

  const timerRef = useRef<AccurateTimerHandle | null>(null);
  const coyoteRef = useRef(false);
  const lastTickStepRef = useRef<number>(-1);

  useEffect(() => {
    if (!activeScenario) return;
    setAnticipating(true);
    setRemainingMs(durationMs);
    setInCoyote(false);
    coyoteRef.current = false;
    lastTickStepRef.current = -1;

    const anticipationId = window.setTimeout(() => {
      setAnticipating(false);
      const timer = createAccurateTimer(
        durationMs,
        (rem, coyote) => {
          setRemainingMs(rem);
          setInCoyote(coyote);
          coyoteRef.current = coyote;

          const sec = rem / 1000;
          if (sec <= TIMING_CONFIG.URGENCY_THRESHOLD_SEC && sec > 0) {
            const step =
              sec <= TIMING_CONFIG.CRITICAL_THRESHOLD_SEC
                ? Math.floor(sec * 2) // 2x heartbeat acceleration
                : Math.floor(sec);
            if (step !== lastTickStepRef.current) {
              lastTickStepRef.current = step;
              sound.tick(sec <= TIMING_CONFIG.CRITICAL_THRESHOLD_SEC);
            }
          }
        },
        () => {
          haptics.error();
          sound.error();
          useGameStore.getState().submitErrorAttempt({
            success: false,
            userInput: '[TIMEOUT]',
          });
        }
      );
      timerRef.current = timer;
      timer.start();
    }, TIMING_CONFIG.ERROR_ANTICIPATION_MS);

    return () => {
      window.clearTimeout(anticipationId);
      timerRef.current?.stop();
      timerRef.current = null;
    };
  }, [activeScenario, durationMs]);

  if (!activeScenario) return null;

  const remainingSec = remainingMs / 1000;
  const isUrgent = !anticipating && remainingSec <= TIMING_CONFIG.URGENCY_THRESHOLD_SEC;
  const isCritical = !anticipating && remainingSec <= TIMING_CONFIG.CRITICAL_THRESHOLD_SEC;
  const pct = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));

  const triggerShake = () => {
    setShaking(true);
    window.setTimeout(() => setShaking(false), TIMING_CONFIG.SCREEN_SHAKE_MS);
  };

  const handleEngineSubmit = (payload: { success: boolean; userInput: string }) => {
    const hadRollback = useGameStore.getState().errorAutoRollbackAvailable;
    const isClutch = payload.success && coyoteRef.current;

    triggerShake();
    if (payload.success) {
      timerRef.current?.stop();
      haptics.success();
      if (isClutch) sound.clutch();
      else sound.success();
    } else if (hadRollback) {
      haptics.impact();
      sound.error();
      setRollbackToast(true);
      window.setTimeout(() => setRollbackToast(false), 1600);
    } else {
      timerRef.current?.stop();
      haptics.error();
      sound.error();
    }

    // 60ms Hitstop freeze frame before state settle
    window.setTimeout(() => {
      submitErrorAttempt({
        success: payload.success,
        userInput: payload.userInput,
        clutchSave: isClutch,
      });
    }, TIMING_CONFIG.HITSTOP_FREEZE_MS);
  };

  return (
    <div
      className={`relative flex-1 flex flex-col p-4 overflow-y-auto ${
        shaking ? 'animate-hotfix-shake' : ''
      }`}
    >
      {/* Urgency Red Vignette */}
      {isUrgent && (
        <div
          className={`pointer-events-none fixed inset-0 z-20 border-4 border-[#FF2E54]/60 shadow-[inset_0_0_50px_rgba(255,46,84,0.45)] ${
            isCritical ? 'animate-pulse' : ''
          }`}
        />
      )}

      {/* Anticipation Banner */}
      {anticipating && (
        <div className="fixed inset-0 z-30 bg-[#0B1020]/90 flex items-center justify-center p-6">
          <div className="w-full max-w-[360px] rounded-2xl border-2 border-[#FF2E54] bg-[#1A0D18] p-6 text-center shadow-[0_0_30px_rgba(255,46,84,0.4)]">
            <div className="text-xs font-mono tracking-widest text-[#FF2E54] mb-1">
              ALERT // P0 INCIDENT
            </div>
            <div className="text-2xl font-black text-white tracking-tight">
              프로덕션 장애 발생!
            </div>
            <div className="text-xs text-slate-300 mt-2 font-mono">
              {activeScenario.engine === 'CODE_SNIPER'
                ? 'CODE SNIPER 투입'
                : activeScenario.engine === 'TUNING_CONSOLE'
                  ? 'TUNING CONSOLE 투입'
                  : activeScenario.engine === 'GRAPH_WIRING'
                    ? 'GRAPH WIRING 투입'
                    : 'TRAFFIC DEFENSE 투입'}
            </div>
          </div>
        </div>
      )}

      {/* Top Timer Bar */}
      <div className="mb-3">
        <div className="flex items-center justify-between text-xs font-mono mb-1.5">
          <span className="text-[#FF2E54] font-bold flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-[#FF2E54] animate-ping" />
            HOTFIX · {diff.label}
          </span>
          <div className="flex items-center gap-2">
            {errorAutoRollbackAvailable && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                MLOps 롤백 1회
              </span>
            )}
            <span
              className={`font-bold text-sm ${
                inCoyote
                  ? 'text-amber-300'
                  : isUrgent
                    ? 'text-[#FF2E54]'
                    : 'text-[#00F0FF]'
              }`}
            >
              {inCoyote ? 'CLUTCH!' : `${remainingSec.toFixed(2)}s`}
            </span>
          </div>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-75 ${
              isUrgent ? 'bg-[#FF2E54]' : 'bg-[#00F0FF]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Auto-Rollback Toast */}
      {rollbackToast && (
        <div className="mb-3 rounded-xl bg-emerald-500/20 border border-emerald-400/60 px-3 py-2 text-xs font-mono text-emerald-200 text-center">
          🛡️ MLOps 동료가 장애를 자동 롤백했습니다! 다시 시도하세요.
        </div>
      )}

      {/* Active Engine */}
      <div className="flex-1">
        {activeScenario.engine === 'CODE_SNIPER' && (
          <CodeSniper
            scenario={activeScenario}
            seniorAiLevel={save.seniorAiLevel}
            disabled={anticipating || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
        {activeScenario.engine === 'TUNING_CONSOLE' && (
          <TuningConsole
            scenario={activeScenario}
            gpuLevel={save.gpuLevel}
            tier={save.tier}
            disabled={anticipating || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
        {activeScenario.engine === 'GRAPH_WIRING' && (
          <GraphWiring
            scenario={activeScenario}
            backendEngLevel={save.backendEngLevel}
            disabled={anticipating || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
        {activeScenario.engine === 'TRAFFIC_DEFENSE' && (
          <TrafficDefense
            scenario={activeScenario}
            dataEngLevel={save.dataEngLevel}
            gpuLevel={save.gpuLevel}
            disabled={anticipating || isSubmitting}
            onSubmit={handleEngineSubmit}
          />
        )}
      </div>
    </div>
  );
}
