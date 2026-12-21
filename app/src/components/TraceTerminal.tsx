import { useEffect, useState } from 'react';
import { useGameStore } from '../core/gameStore';
import { MistakeLog } from '../core/schema';
import { TIER_INFO } from '../core/economy';
import { TIMING_CONFIG } from '../core/timingConfig';
import { getTradeoffPairForEngine, TradeoffChoice } from '../core/rubric';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';

interface TraceTerminalProps {
  onOpenSeniorReview?: (payload: {
    scenarioId: string;
    title: string;
    userWrongInput: string;
    traceFail: string;
    explanation: string;
  }) => void;
}

export function buildMistakesMarkdown(mistakes: MistakeLog[]): string {
  const header = [
    '# HOTFIX TYCOON — 오답 노트 (Study-as-Code)',
    `> Exported at: ${new Date().toISOString()}`,
    `> Total logged mistakes: ${mistakes.length}`,
    '',
  ];

  const body = mistakes.map((m, idx) =>
    [
      `## ${idx + 1}. ${m.title} (\`${m.scenarioId}\`)`,
      `- **Chapter:** \`${m.chapterId}\` | **Engine:** \`${m.engine}\``,
      `- **My Input:** \`${m.userInput}\``,
      `- **Traceback:**`,
      '```text',
      m.traceFail,
      '```',
      `- **핵심 해설:** ${m.explanation}`,
      '',
    ].join('\n')
  );

  return [...header, ...body].join('\n');
}

export function downloadMistakesMarkdown(mistakes: MistakeLog[]): void {
  const md = buildMistakesMarkdown(mistakes);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hotfix-tycoon-mistakes-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function TraceTerminal({ onOpenSeniorReview }: TraceTerminalProps) {
  const lastResult = useGameStore((s) => s.lastResult);
  const mistakes = useGameStore((s) => s.save.mistakes);
  const recordTradeoffDecision = useGameStore((s) => s.recordTradeoffDecision);
  const returnToIdle = useGameStore((s) => s.returnToIdle);
  const [copied, setCopied] = useState(false);
  const [displayReward, setDisplayReward] = useState(0);
  const [chosenTradeoff, setChosenTradeoff] = useState<string | null>(null);

  useEffect(() => {
    if (!lastResult) return;
    const target = lastResult.rewardTokens;
    if (target <= 0) {
      setDisplayReward(0);
      return;
    }
    let rafId = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTs) / TIMING_CONFIG.SCORE_ROLLUP_MS);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      setDisplayReward(Math.round(target * eased));
      if (t < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [lastResult]);

  if (!lastResult) return null;

  const handleCopyMd = async () => {
    try {
      await navigator.clipboard.writeText(buildMistakesMarkdown(mistakes));
      haptics.tap();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      downloadMistakesMarkdown(mistakes);
    }
  };

  const handleDownloadMd = () => {
    haptics.tap();
    downloadMistakesMarkdown(mistakes);
  };

  return (
    <div className="flex-1 flex flex-col p-4 overflow-y-auto gap-4">
      {/* Status Hero */}
      <div
        className={`rounded-2xl p-5 border text-center ${
          lastResult.success
            ? 'bg-[#0C2426] border-[#00E676]/50'
            : 'bg-[#260D16] border-[#FF2E54]/50'
        }`}
      >
        <div className="flex items-center justify-center gap-2 mb-1">
          <span
            className={`text-[11px] font-mono uppercase tracking-widest font-bold ${
              lastResult.success ? 'text-[#00E676]' : 'text-[#FF2E54]'
            }`}
          >
            {lastResult.mode === 'BOSS' ? 'BOSS RUSH RESULT' : 'HOTFIX RESULT'}
          </span>
          {lastResult.clutchSave && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40">
              CLUTCH SAVE ×1.25
            </span>
          )}
        </div>

        <h2 className="text-2xl font-black text-white">
          {lastResult.success ? '배포 성공! (RESOLVED)' : '배포 실패 (ROLLBACK)'}
        </h2>

        {lastResult.promotedToTier && (
          <div className="mt-3 rounded-xl bg-[#00F0FF]/15 border border-[#00F0FF]/50 py-2 px-3 text-xs font-bold text-[#00F0FF]">
            🎉 승진 완료! {TIER_INFO[lastResult.promotedToTier]?.name ?? `Tier ${lastResult.promotedToTier}`} 합격!
          </div>
        )}

        <div className="mt-3 flex items-center justify-center gap-4 text-xs font-mono">
          <div>
            <span className="text-slate-400">보상: </span>
            <span className="text-[#00F0FF] font-bold">+₩{displayReward.toLocaleString()}</span>
          </div>
          {lastResult.bossClearMs && (
            <div>
              <span className="text-slate-400">클리어: </span>
              <span className="text-amber-300 font-bold">
                {(lastResult.bossClearMs / 1000).toFixed(2)}s
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Trace / Traceback Terminal */}
      <div className="rounded-xl bg-[#060913] border border-slate-800 overflow-hidden">
        <div className="px-3 py-2 bg-[#0F162B] border-b border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>TRACE TERMINAL // {lastResult.scenario.id}</span>
          <span>{lastResult.success ? 'EXIT 0' : 'EXIT 1'}</span>
        </div>
        <div className="p-3 font-mono text-xs space-y-2">
          <div className="text-slate-400">
            $ input: <span className="text-slate-200">{lastResult.userInput}</span>
          </div>
          <pre
            className={`whitespace-pre-wrap break-words leading-relaxed ${
              lastResult.success ? 'text-[#00E676]' : 'text-[#FF2E54]'
            }`}
          >
            {lastResult.traceLog}
          </pre>
        </div>
      </div>

      {/* Explanation Card */}
      <div className="rounded-xl bg-[#131B33] border border-slate-800 p-3.5">
        <div className="text-[10px] font-mono uppercase tracking-widest text-[#00F0FF] mb-1">
          POST-MORTEM 핵심 원리
        </div>
        <p className="text-xs text-slate-200 leading-relaxed">
          {lastResult.scenario.explanation}
        </p>
      </div>

      {/* 1-Tap Tradeoff Decision Card on Success */}
      {lastResult.success && (
        <div className="rounded-xl bg-[#111A33] border border-[#00F0FF]/35 p-3 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <span className="text-[#00F0FF] font-bold">⚖️ 1-TAP 트레이드오프 의사결정</span>
            <span className="text-slate-400">
              {chosenTradeoff ? '성향 벡터 반영됨 ✓' : '기업 적합도에 반영'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {getTradeoffPairForEngine(lastResult.scenario.engine).map((choice: TradeoffChoice) => {
              const picked = chosenTradeoff === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={chosenTradeoff !== null}
                  onClick={() => {
                    haptics.tap();
                    sound.tap();
                    setChosenTradeoff(choice.id);
                    recordTradeoffDecision(choice.deltas);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition text-xs ${
                    picked
                      ? 'bg-[#00F0FF]/18 border-[#00F0FF] text-white'
                      : chosenTradeoff
                        ? 'bg-[#0B1020]/50 border-slate-800 text-slate-500'
                        : 'bg-[#0B1020] border-slate-700 hover:border-[#00F0FF]/60 text-slate-100'
                  }`}
                >
                  <div className="font-bold">{choice.label}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    {choice.summary}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fail Actions: Senior Review + MD Export */}
      {!lastResult.success && (
        <div className="space-y-2">
          {onOpenSeniorReview && (
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                onOpenSeniorReview({
                  scenarioId: lastResult.scenario.id,
                  title: lastResult.scenario.title,
                  userWrongInput: lastResult.userInput,
                  traceFail: lastResult.traceLog,
                  explanation: lastResult.scenario.explanation,
                });
              }}
              className="w-full py-3 rounded-xl bg-amber-400/15 border border-amber-400/50 text-amber-200 font-bold text-xs active:scale-95 transition"
            >
              🤖 AI 시니어 개발자에게 3줄 코드리뷰 받기
            </button>
          )}

          {mistakes.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadMd}
                className="py-2.5 rounded-xl bg-[#131B33] border border-slate-700 text-slate-200 text-xs font-semibold active:scale-95 transition"
              >
                오답노트 .md 저장 ({mistakes.length})
              </button>
              <button
                type="button"
                onClick={handleCopyMd}
                className="py-2.5 rounded-xl bg-[#131B33] border border-slate-700 text-slate-200 text-xs font-semibold active:scale-95 transition"
              >
                {copied ? '복사 완료!' : 'Markdown 복사'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Return Button */}
      <button
        type="button"
        onClick={() => {
          haptics.tap();
          sound.tap();
          returnToIdle();
        }}
        className="mt-auto w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-extrabold text-sm active:scale-95 transition shadow-[0_0_16px_rgba(0,240,255,0.28)]"
      >
        메인 스테이지로 복귀
      </button>
    </div>
  );
}
