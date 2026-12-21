import { useEffect, useRef, useState } from 'react';
import { motion, PanInfo } from 'framer-motion';
import { TrafficDefenseScenario, TrafficTarget } from '../core/schema';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';

interface TrafficDefenseProps {
  scenario: TrafficDefenseScenario;
  dataEngLevel: number;
  gpuLevel: number;
  disabled?: boolean;
  onSubmit: (payload: { success: boolean; userInput: string }) => void;
}

export function TrafficDefense({
  scenario,
  dataEngLevel,
  gpuLevel,
  disabled = false,
  onSubmit,
}: TrafficDefenseProps) {
  const [index, setIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<'HIT' | 'MISS' | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    setIndex(0);
    setCorrectCount(0);
    setFeedback(null);
    finishedRef.current = false;
  }, [scenario.id]);

  const currentPacket = scenario.packets[index];
  const showTagWarning = dataEngLevel >= 1 && scenario.buff_hooks.show_tags;

  const classify = (choice: TrafficTarget) => {
    if (disabled || finishedRef.current || !currentPacket) return;

    const isCorrect = currentPacket.target === choice;
    const nextCorrect = correctCount + (isCorrect ? 1 : 0);
    const nextIdx = index + 1;

    setCorrectCount(nextCorrect);
    setFeedback(isCorrect ? 'HIT' : 'MISS');
    window.setTimeout(() => setFeedback(null), 260);

    if (isCorrect) {
      haptics.medium();
      sound.tap();
    } else {
      haptics.error();
      sound.error();
    }

    if (nextIdx >= scenario.packets.length) {
      finishedRef.current = true;
      const accuracy = nextCorrect / scenario.packets.length;
      const success = accuracy >= scenario.target_accuracy;
      onSubmit({
        success,
        userInput: `Classified ${nextCorrect}/${scenario.packets.length} (${Math.round(
          accuracy * 100
        )}%)`,
      });
    } else {
      setIndex(nextIdx);
    }
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (disabled) return;
    if (info.offset.x < -65) {
      classify('DISCARD');
    } else if (info.offset.x > 65) {
      classify('LLM');
    } else if (info.offset.y > 60) {
      classify('CACHE');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="rounded-xl bg-[#131B33] border border-slate-700/80 p-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#00F0FF]">
            TRAFFIC DEFENSE ({index + 1}/{scenario.packets.length})
          </span>
          <div className="flex items-center gap-1.5">
            {gpuLevel >= 2 && (
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#00F0FF]/15 text-[#00F0FF]">
                A100 감속
              </span>
            )}
            {showTagWarning && (
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300">
                DATA 태그 활성
              </span>
            )}
          </div>
        </div>
        <h3 className="text-sm font-bold text-white">{scenario.title}</h3>
        <p className="text-xs text-slate-300 mt-1">
          목표 정확도 {Math.round(scenario.target_accuracy * 100)}% 이상 · 스와이프 또는 하단 버튼으로 라우팅
        </p>
      </div>

      {/* Progress Bar */}
      <div className="flex items-center justify-between text-[11px] font-mono px-1">
        <span className="text-slate-400">
          정답 <span className="text-[#00E676] font-bold">{correctCount}</span> / {index}
        </span>
        <span className="text-slate-400">← 차단 | ↓ 캐시/SLM | LLM →</span>
      </div>

      {/* Swipeable Packet Card */}
      <div className="relative h-[168px] flex items-center justify-center">
        {currentPacket && (
          <motion.div
            key={currentPacket.id}
            drag={!disabled}
            dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
            dragElastic={0.7}
            onDragEnd={handleDragEnd}
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className={`w-full rounded-2xl p-4 border-2 bg-[#090F22] cursor-grab active:cursor-grabbing shadow-xl ${
              feedback === 'HIT'
                ? 'border-[#00E676]'
                : feedback === 'MISS'
                  ? 'border-[#FF2E54]'
                  : 'border-[#00F0FF]/50'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-mono text-slate-400">
                PACKET #{index + 1}
              </span>
              {showTagWarning ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  TAG: {currentPacket.tag}
                </span>
              ) : (
                <span className="text-[10px] font-mono text-slate-600">
                  [DATA 동료 고용 시 태그 표시]
                </span>
              )}
            </div>
            <p className="text-sm font-mono text-white leading-relaxed break-words">
              &ldquo;{currentPacket.text}&rdquo;
            </p>
          </motion.div>
        )}
      </div>

      {/* 3-Button Accessible Fallback */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => classify('DISCARD')}
          className="py-3 rounded-xl bg-[#FF2E54]/18 border border-[#FF2E54]/60 text-[#FF2E54] font-bold text-xs active:scale-95 transition"
        >
          🗑 차단
          <div className="text-[9px] font-mono opacity-80">DISCARD</div>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => classify('CACHE')}
          className="py-3 rounded-xl bg-amber-400/15 border border-amber-400/60 text-amber-300 font-bold text-xs active:scale-95 transition"
        >
          ⚡ 캐시/SLM
          <div className="text-[9px] font-mono opacity-80">FAST ROUTE</div>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => classify('LLM')}
          className="py-3 rounded-xl bg-[#00F0FF]/15 border border-[#00F0FF]/60 text-[#00F0FF] font-bold text-xs active:scale-95 transition"
        >
          🧠 대형 LLM
          <div className="text-[9px] font-mono opacity-80">DEEP REASON</div>
        </button>
      </div>
    </div>
  );
}
