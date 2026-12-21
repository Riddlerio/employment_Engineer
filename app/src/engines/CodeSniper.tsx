import { useEffect, useState } from 'react';
import { CodeSniperScenario } from '../core/schema';
import { haptics } from '../core/haptics';

interface CodeSniperProps {
  scenario: CodeSniperScenario;
  seniorAiLevel: number;
  disabled?: boolean;
  onSubmit: (payload: { success: boolean; userInput: string }) => void;
}

export function CodeSniper({
  scenario,
  seniorAiLevel,
  disabled = false,
  onSubmit,
}: CodeSniperProps) {
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  useEffect(() => {
    setSelectedLine(null);
    setSelectedOption(null);
  }, [scenario.id]);

  const hintSet = new Set(seniorAiLevel >= 1 ? scenario.buff_hooks.hint_lines : []);

  const handleLineClick = (lineNumber: number) => {
    if (disabled) return;
    haptics.tap();
    setSelectedLine(lineNumber);
  };

  const handleOptionClick = (idx: number) => {
    if (disabled) return;
    haptics.tap();
    setSelectedOption(idx);
  };

  const handleDeploy = () => {
    if (disabled || selectedLine === null || selectedOption === null) return;
    const success =
      selectedLine === scenario.fix_line && selectedOption === scenario.answer_idx;
    const chosenCode = scenario.options[selectedOption] ?? '';
    onSubmit({
      success,
      userInput: `Line ${selectedLine} -> ${chosenCode}`,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Prompt Header */}
      <div className="rounded-xl bg-[#131B33] border border-slate-700/80 p-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#00F0FF]">
            CODE SNIPER
          </span>
          {seniorAiLevel >= 1 && hintSet.size > 0 && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
              SENIOR AI HINT ACTIVE
            </span>
          )}
        </div>
        <h3 className="text-sm font-bold text-white">{scenario.title}</h3>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{scenario.prompt}</p>
      </div>

      {/* Interactive Code Block */}
      <div className="rounded-xl bg-[#070B16] border border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#0F162B] border-b border-slate-800 text-[10px] font-mono text-slate-400">
          <span>1. 버그가 있는 라인을 탭하세요</span>
          <span>
            {selectedLine ? `선택: L${selectedLine}` : '라인 미선택'}
          </span>
        </div>
        <div className="divide-y divide-slate-900/80 max-h-[220px] overflow-y-auto font-mono text-xs">
          {scenario.code_lines.map((line, idx) => {
            const lineNum = idx + 1;
            const isSelected = selectedLine === lineNum;
            const isHint = hintSet.has(lineNum);

            return (
              <button
                key={lineNum}
                type="button"
                disabled={disabled}
                onClick={() => handleLineClick(lineNum)}
                className={`w-full text-left flex items-start gap-2.5 px-3 py-2 transition-colors ${
                  isSelected
                    ? 'bg-[#00F0FF]/18 text-white border-l-2 border-[#00F0FF]'
                    : isHint
                      ? 'bg-amber-400/10 text-amber-100 border-l-2 border-amber-400/80 hover:bg-amber-400/15'
                      : 'text-slate-300 hover:bg-slate-800/60 border-l-2 border-transparent'
                }`}
              >
                <span className="w-5 shrink-0 text-right text-[11px] text-slate-500 select-none">
                  {lineNum}
                </span>
                <span className="whitespace-pre-wrap break-all flex-1">{line}</span>
                {isHint && !isSelected && (
                  <span className="text-[9px] uppercase text-amber-300 shrink-0 self-center">
                    HINT
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fix Options */}
      <div className="space-y-2">
        <div className="text-[11px] font-mono text-slate-400 px-1">
          2. 패치할 코드 블록을 선택하세요
        </div>
        <div className="grid grid-cols-1 gap-2">
          {scenario.options.map((option, idx) => {
            const active = selectedOption === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => handleOptionClick(idx)}
                className={`w-full text-left px-3 py-2.5 rounded-xl font-mono text-xs border transition-all active:scale-[0.99] ${
                  active
                    ? 'bg-[#00F0FF]/15 border-[#00F0FF] text-[#00F0FF] shadow-[0_0_12px_rgba(0,240,255,0.2)]'
                    : 'bg-[#131B33] border-slate-700/80 text-slate-200 hover:border-slate-500'
                }`}
              >
                <span className="text-slate-500 mr-2">[{idx + 1}]</span>
                <span className="break-all">{option}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Submit */}
      <button
        type="button"
        disabled={disabled || selectedLine === null || selectedOption === null}
        onClick={handleDeploy}
        className="w-full py-3.5 rounded-xl font-bold text-sm tracking-wide transition-all active:scale-95 disabled:opacity-40 disabled:active:scale-100 bg-[#00F0FF] text-[#0B1020] shadow-[0_0_18px_rgba(0,240,255,0.3)]"
      >
        HOTFIX 패치 배포
      </button>
    </div>
  );
}
