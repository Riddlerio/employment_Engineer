import { useEffect, useMemo, useRef, useState } from 'react';
import { TuningConsoleScenario, TuningParam } from '../core/schema';
import { getDifficultyForTier, getTuningSafeRangeBonus } from '../core/economy';
import { useGameStore } from '../core/gameStore';
import { haptics } from '../core/haptics';

interface TuningConsoleProps {
  scenario: TuningConsoleScenario;
  gpuLevel: number;
  tier?: number;
  disabled?: boolean;
  onSubmit: (payload: { success: boolean; userInput: string }) => void;
}

function getEffectiveRange(param: TuningParam, bonusRatio: number): [number, number] {
  const [low, high] = param.safe_range;
  if (bonusRatio === 0) return [low, high];
  const width = high - low;
  const minWidth = Math.max(param.step, width * 0.55);
  const targetWidth = Math.max(minWidth, width * (1 + bonusRatio));
  const delta = (targetWidth - width) / 2;
  return [
    Math.max(param.min, Number((low - delta).toFixed(4))),
    Math.min(param.max, Number((high + delta).toFixed(4))),
  ];
}

export function TuningConsole({
  scenario,
  gpuLevel,
  tier = 1,
  disabled = false,
  onSubmit,
}: TuningConsoleProps) {
  const [values, setValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(scenario.params.map((p) => [p.id, p.initial]))
  );
  const [holdProgress, setHoldProgress] = useState(0);
  const submittedRef = useRef(false);

  // Reset state whenever scenario changes
  useEffect(() => {
    setValues(Object.fromEntries(scenario.params.map((p) => [p.id, p.initial])));
    setHoldProgress(0);
    submittedRef.current = false;
  }, [scenario.id, scenario.params]);

  const diff = getDifficultyForTier(tier);
  const roleTrackId = useGameStore((s) => s.save.roleTrackId);
  const bonusRatio =
    getTuningSafeRangeBonus(gpuLevel, tier) + (roleTrackId === 'production_ds' ? 0.1 : 0);

  const effectiveRanges = useMemo(() => {
    const map: Record<string, [number, number]> = {};
    for (const p of scenario.params) {
      map[p.id] = getEffectiveRange(p, bonusRatio);
    }
    return map;
  }, [scenario.params, bonusRatio]);

  const allInSafeRange = scenario.params.every((p) => {
    const val = values[p.id] ?? p.initial;
    const [low, high] = effectiveRanges[p.id];
    return val >= low && val <= high;
  });

  // 350ms continuous hold inside safe_range auto-stabilizes & submits
  useEffect(() => {
    if (disabled || submittedRef.current || !allInSafeRange) {
      setHoldProgress(0);
      return;
    }

    let rafId = 0;
    const startTs = performance.now();

    const step = (now: number) => {
      if (submittedRef.current || disabled) return;
      const elapsed = now - startTs;
      const ratio = Math.min(1, elapsed / diff.tuningHoldMs);
      setHoldProgress(ratio);

      if (ratio >= 1) {
        submittedRef.current = true;
        const summary = scenario.params
          .map((p) => `${p.label}=${values[p.id] ?? p.initial}${p.unit}`)
          .join(', ');
        onSubmit({ success: true, userInput: summary });
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [allInSafeRange, diff.tuningHoldMs, disabled, onSubmit, scenario.params, values]);

  const handleSliderChange = (paramId: string, nextVal: number) => {
    if (disabled || submittedRef.current) return;
    const prevVal = values[paramId];
    const [low, high] = effectiveRanges[paramId];
    const wasIn = prevVal >= low && prevVal <= high;
    const nowIn = nextVal >= low && nextVal <= high;
    if (!wasIn && nowIn) {
      haptics.selection();
    }
    setValues((prev) => ({ ...prev, [paramId]: nextVal }));
  };

  const handleManualApply = () => {
    if (disabled || submittedRef.current) return;
    haptics.tap();
    submittedRef.current = true;
    const summary = scenario.params
      .map((p) => `${p.label}=${values[p.id] ?? p.initial}${p.unit}`)
      .join(', ');
    onSubmit({ success: allInSafeRange, userInput: summary });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="rounded-xl bg-[#131B33] border border-slate-700/80 p-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#00F0FF]">
            TUNING CONSOLE
          </span>
          {bonusRatio > 0 && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/40">
              RTX 4090 SAFE +{Math.round(bonusRatio * 100)}%
            </span>
          )}
        </div>
        <h3 className="text-sm font-bold text-white">{scenario.title}</h3>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{scenario.prompt}</p>
      </div>

      {/* Sliders */}
      <div className="space-y-3">
        {scenario.params.map((param) => {
          const val = values[param.id] ?? param.initial;
          const [low, high] = effectiveRanges[param.id];
          const inSafe = val >= low && val <= high;
          const span = Math.max(0.0001, param.max - param.min);
          const safeLeftPct = ((low - param.min) / span) * 100;
          const safeWidthPct = ((high - low) / span) * 100;

          return (
            <div
              key={param.id}
              className={`rounded-xl p-3 border transition-colors ${
                inSafe
                  ? 'bg-[#0D2130] border-[#00E676]/60'
                  : 'bg-[#131B33] border-slate-700/80'
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-slate-100">{param.label}</span>
                <span
                  className={`font-mono font-bold ${
                    inSafe ? 'text-[#00E676]' : 'text-[#00F0FF]'
                  }`}
                >
                  {val}
                  {param.unit}
                </span>
              </div>

              {/* Safe Range Visual Bar */}
              <div className="relative h-2 rounded-full bg-slate-800 mb-2 overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 bg-[#00E676]/45 border-x border-[#00E676]"
                  style={{
                    left: `${safeLeftPct}%`,
                    width: `${safeWidthPct}%`,
                  }}
                />
              </div>

              <input
                type="range"
                min={param.min}
                max={param.max}
                step={param.step}
                value={val}
                disabled={disabled}
                onChange={(e) => handleSliderChange(param.id, Number(e.target.value))}
                className="w-full accent-[#00F0FF] h-2 cursor-pointer"
              />

              <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                <span>
                  {param.min}
                  {param.unit}
                </span>
                <span className={inSafe ? 'text-[#00E676]' : 'text-slate-400'}>
                  {inSafe ? 'STABLE' : 'ADJUSTING'}
                </span>
                <span>
                  {param.max}
                  {param.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hold Stability Meter */}
      <div className="rounded-xl bg-[#070B16] border border-slate-800 p-3">
        <div className="flex items-center justify-between text-[11px] font-mono mb-1.5">
          <span className={allInSafeRange ? 'text-[#00E676]' : 'text-slate-400'}>
            {allInSafeRange
              ? '안전 구간 유지 중... (자동 안정화)'
              : '모든 파라미터를 초록 안전 구간에 맞추세요'}
          </span>
          <span className="text-[#00F0FF]">{Math.round(holdProgress * 100)}%</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#00F0FF] to-[#00E676] transition-[width] duration-75"
            style={{ width: `${Math.round(holdProgress * 100)}%` }}
          />
        </div>
      </div>

      {/* Manual Apply Fallback */}
      <button
        type="button"
        disabled={disabled}
        onClick={handleManualApply}
        className="w-full py-3 rounded-xl font-bold text-xs tracking-wide border border-slate-700 bg-[#1B2647] text-slate-200 hover:border-[#00F0FF]/60 active:scale-95 transition"
      >
        수동 즉시 적용 (안전 구간 밖이면 장애 발생)
      </button>
    </div>
  );
}
