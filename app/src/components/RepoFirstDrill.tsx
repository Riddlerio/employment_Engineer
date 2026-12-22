import { useEffect, useState } from 'react';
import { fetchFirstRepoQuestion, RepoQuestionData } from '../core/repoQuestion';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';

interface RepoFirstDrillProps {
  onEnterTycoon: () => void;
}

export function RepoFirstDrill({ onEnterTycoon }: RepoFirstDrillProps) {
  const [repoInput, setRepoInput] = useState('Riddlerio/employment_Engineer');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [question, setQuestion] = useState<RepoQuestionData | null>(null);

  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<'SUCCESS' | 'FAIL' | null>(null);

  // Timer is OFF on the first run; enabled only on timed retry
  const [timedMode, setTimedMode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(20);

  useEffect(() => {
    if (!timedMode || !question || submitted !== null) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          haptics.error();
          sound.error();
          setSubmitted('FAIL');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timedMode, question, submitted]);

  const handleAnalyze = async () => {
    if (!repoInput.trim() || loading) return;
    haptics.tap();
    sound.tap();
    setLoading(true);
    setErrorMsg(null);
    setQuestion(null);
    setSelectedLine(null);
    setSelectedOption(null);
    setSubmitted(null);
    setTimedMode(false);
    setSecondsLeft(20);

    try {
      const data = await fetchFirstRepoQuestion(repoInput);
      setQuestion(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '레포 분석 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = () => {
    if (!question || selectedLine === null || selectedOption === null) return;
    const ok =
      selectedLine === question.fix_line_in_snippet && selectedOption === question.answer_idx;
    setSubmitted(ok ? 'SUCCESS' : 'FAIL');
    if (ok) {
      haptics.success();
      sound.success();
    } else {
      haptics.error();
      sound.error();
    }
  };

  const handleRetryTimed = () => {
    haptics.tap();
    setSelectedLine(null);
    setSelectedOption(null);
    setSubmitted(null);
    setTimedMode(true);
    setSecondsLeft(20);
  };

  return (
    <div className="h-[100dvh] flex flex-col p-4 overflow-y-auto bg-gradient-to-b from-[#0E152B] to-[#0B1020]">
      {/* Compact Header */}
      <header className="flex items-center justify-between mb-3 shrink-0">
        <div>
          <div className="text-[10px] font-mono tracking-widest text-[#00F0FF]">
            HOTFIX TYCOON · REPO FIRST DRILL
          </div>
          <h1 className="text-lg font-black text-white">내 Python 레포 1문제 진단</h1>
        </div>
        <button
          type="button"
          onClick={onEnterTycoon}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 text-slate-300 text-[11px] font-mono hover:text-[#00F0FF]"
        >
          타이쿤 모드 →
        </button>
      </header>

      {/* Step 1: Public Python Repo Input */}
      {!question && (
        <div className="flex-1 flex flex-col justify-center gap-4">
          <div className="rounded-2xl bg-[#131B33] border border-slate-800 p-4 space-y-3">
            <div className="text-xs font-bold text-white">
              공개 Python GitHub 레포를 넣으면 실제 코드에서 1문제를 뽑아드립니다.
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              로그인 없이 바로 체험할 수 있습니다. 첫 판은 타이머 없이 차분히 풀고, 바로{' '}
              <span className="text-[#00F0FF]">면접 설명 카드</span>를 확인하세요.
            </p>
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="owner/repo 또는 https://github.com/owner/repo"
              className="w-full rounded-xl bg-[#070B16] border border-slate-700 px-3.5 py-3 text-xs font-mono text-white focus:outline-none focus:border-[#00F0FF]"
            />
            {errorMsg && (
              <div className="rounded-xl bg-[#FF2E54]/15 border border-[#FF2E54]/40 px-3 py-2 text-[11px] font-mono text-[#FF2E54]">
                {errorMsg}
              </div>
            )}
            <button
              type="button"
              disabled={loading || !repoInput.trim()}
              onClick={handleAnalyze}
              className="w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-sm active:scale-95 transition disabled:opacity-50 shadow-[0_0_18px_rgba(0,240,255,0.3)]"
            >
              {loading ? '🔎 Python 레포 스캔 중...' : '⚡ 내 레포로 1문제 만들기'}
            </button>
          </div>
        </div>
      )}

      {/* Step 2: 1 Grounded Question (No timer on first run) */}
      {question && submitted === null && (
        <div className="flex-1 flex flex-col gap-3">
          <div className="rounded-xl bg-[#131B33] border border-slate-700/80 p-3">
            <div className="flex items-center justify-between text-[10px] font-mono mb-1">
              <a
                href={question.source_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#00F0FF] underline truncate max-w-[240px]"
              >
                {question.file_path}:L{question.line_number}
              </a>
              <span className={timedMode ? 'text-[#FF2E54] font-bold' : 'text-slate-400'}>
                {timedMode ? `⏱️ ${secondsLeft}s` : '첫 판 · 타이머 없음'}
              </span>
            </div>
            <h2 className="text-sm font-bold text-white">{question.title}</h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">{question.prompt}</p>
          </div>

          <div className="rounded-xl bg-[#070B16] border border-slate-800 overflow-hidden">
            <div className="px-3 py-1.5 bg-[#0F162B] border-b border-slate-800 text-[10px] font-mono text-slate-400 flex justify-between">
              <span>1. 문제가 있는 실제 코드 라인을 탭하세요</span>
              <span>
                {selectedLine ? `선택: L${question.start_line + selectedLine - 1}` : '미선택'}
              </span>
            </div>
            <div className="divide-y divide-slate-900/80 max-h-[210px] overflow-y-auto font-mono text-xs">
              {question.code_lines.map((line, idx) => {
                const relLine = idx + 1;
                const realLine = question.start_line + idx;
                const active = selectedLine === relLine;
                return (
                  <button
                    key={realLine}
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      setSelectedLine(relLine);
                    }}
                    className={`w-full text-left flex items-start gap-2.5 px-3 py-2 transition-colors ${
                      active
                        ? 'bg-[#00F0FF]/18 text-white border-l-2 border-[#00F0FF]'
                        : 'text-slate-300 hover:bg-slate-800/60 border-l-2 border-transparent'
                    }`}
                  >
                    <span className="w-7 shrink-0 text-right text-[11px] text-slate-500">
                      {realLine}
                    </span>
                    <span className="whitespace-pre-wrap break-all flex-1">{line}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-mono text-slate-400 px-1">
              2. 가장 안전한 수정 방향을 선택하세요
            </div>
            {question.options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  haptics.tap();
                  setSelectedOption(idx);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-xl font-mono text-xs border transition ${
                  selectedOption === idx
                    ? 'bg-[#00F0FF]/15 border-[#00F0FF] text-[#00F0FF]'
                    : 'bg-[#131B33] border-slate-700/80 text-slate-200'
                }`}
              >
                [{idx + 1}] {opt}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={selectedLine === null || selectedOption === null}
            onClick={handleSubmit}
            className="mt-auto w-full py-3.5 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-sm disabled:opacity-40"
          >
            정답 확인 &amp; 면접 설명 카드 보기
          </button>
        </div>
      )}

      {/* Step 3: Interview Explanation Card */}
      {question && submitted !== null && (
        <div className="flex-1 flex flex-col gap-3">
          <div
            className={`rounded-2xl p-4 border text-center ${
              submitted === 'SUCCESS'
                ? 'bg-[#0C2426] border-[#00E676]/50'
                : 'bg-[#260D16] border-[#FF2E54]/50'
            }`}
          >
            <div
              className={`text-[11px] font-mono font-bold ${
                submitted === 'SUCCESS' ? 'text-[#00E676]' : 'text-[#FF2E54]'
              }`}
            >
              {submitted === 'SUCCESS' ? '✅ 정확히 짚었습니다!' : '❌ 실제 문제 라인을 놓쳤습니다'}
            </div>
            <div className="text-xs font-mono text-slate-300 mt-1">
              근거 위치:{' '}
              <a
                href={question.source_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#00F0FF] underline"
              >
                {question.file_path}:L{question.line_number}
              </a>
            </div>
          </div>

          <div className="rounded-xl bg-[#131B33] border border-slate-800 p-3.5 space-y-2.5 text-xs">
            <div>
              <div className="text-[10px] font-mono text-amber-300 font-bold mb-0.5">
                왜 실무에서 문제인가?
              </div>
              <p className="text-slate-200 leading-relaxed">{question.why_it_matters}</p>
            </div>

            <div className="pt-2 border-t border-slate-800">
              <div className="text-[10px] font-mono text-[#FF2E54] font-bold mb-0.5">
                🎤 면접관 예상 질문
              </div>
              <p className="text-white font-semibold leading-relaxed">
                &ldquo;{question.interviewer_question}&rdquo;
              </p>
            </div>

            <div className="pt-2 border-t border-slate-800">
              <div className="text-[10px] font-mono text-[#00E676] font-bold mb-1">
                🛡️ 면접 방어 설명 포인트
              </div>
              <ul className="space-y-1 text-slate-200 list-disc pl-4">
                {question.defense_points.map((pt, i) => (
                  <li key={i} className="leading-relaxed">
                    {pt}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-auto space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRetryTimed}
                className="py-3 rounded-xl bg-[#FF2E54]/20 border border-[#FF2E54]/60 text-[#FF2E54] font-bold text-xs"
              >
                ⏱️ 20초 타이머 재도전
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuestion(null);
                  setSubmitted(null);
                }}
                className="py-3 rounded-xl bg-[#131B33] border border-slate-700 text-slate-200 font-bold text-xs"
              >
                다른 레포 진단
              </button>
            </div>
            <button
              type="button"
              onClick={onEnterTycoon}
              className="w-full py-3 rounded-xl bg-[#00F0FF] text-[#0B1020] font-black text-xs"
            >
              🎮 타이쿤 · 4대 엔진 시뮬레이터 이어하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
