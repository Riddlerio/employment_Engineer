/**
 * 1단계 안전한 최소판 메인 화면: 듀오링고 스타일 4단계 함수 설명 연습기.
 *
 * 화면 흐름 (상단 진행 바 + 한 화면 1단계 집중):
 *   1단계(레포 입력) -> 2단계(내 말로 먼저 설명 · 줄번호/지적 숨김)
 *   -> 3단계(AST 확인 항목과 비교 + 내 답 다듬기) -> 4단계(내 노트 저장 완료)
 *
 * 마스코트 코딩 펫(🦉)이 각 단계마다 짧은 말풍선으로 안내한다.
 */
import { useEffect, useState } from 'react';
import {
  fetchFirstRepoQuestion,
  loadInterviewNotes,
  RepoQuestionData,
  SAMPLE_DRILL_QUESTION,
  SavedInterviewNote,
  saveInterviewNote,
  trackStage1Event,
} from '../core/repoQuestion';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';

interface RepoFirstDrillProps {
  // 1단계에서는 타이쿤 입구를 숨기되, 기존 App.tsx 호환을 위해 prop 시그니처는 유지한다.
  onEnterTycoon: () => void;
}

type DrillStep = 1 | 2 | 3 | 4;

/** 단계별 마스코트 코딩 펫의 말풍선 대사 */
const PET_LINES: Record<DrillStep, string> = {
  1: '공개 Python 레포 주소를 넣어봐! 없으면 샘플 함수로 바로 시작해도 돼 🦉',
  2: '이 함수는 뭘 받고 뭘 돌려줘? 실패하면 어떻게 돼? 한 줄만 써봐 👀',
  3: '좋아! 아래 AST 확인 항목이랑 비교해서 내 면접 답변을 다듬어봐 ✨',
  4: '오, 핵심 짚었네! 내 말로 적은 면접 노트에 저장 완료 🎉',
};

export function RepoFirstDrill({ onEnterTycoon: _onEnterTycoon }: RepoFirstDrillProps) {
  const [step, setStep] = useState<DrillStep>(1);
  const [repoInput, setRepoInput] = useState('Riddlerio/employment_Engineer');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [question, setQuestion] = useState<RepoQuestionData | null>(null);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [myAnswer, setMyAnswer] = useState('');

  const [notes, setNotes] = useState<SavedInterviewNote[]>(() => loadInterviewNotes());
  const [showNotes, setShowNotes] = useState(false);

  // 7일 내 재방문 이벤트 체크
  useEffect(() => {
    trackStage1Event('revisit_7d');
  }, []);

  /** 공개 Python 레포를 백엔드에 요청해 설명할 핵심 함수 1개를 받아온다. */
  const handleAnalyze = async (excludeIds: string[] = []) => {
    if (!repoInput.trim() || loading) return;
    haptics.tap();
    sound.tap();
    trackStage1Event('analyze_start');
    setLoading(true);
    setErrorMsg(null);

    try {
      const data = await fetchFirstRepoQuestion(repoInput, excludeIds);
      setQuestion(data);
      setSeenIds((prev) => Array.from(new Set([...prev, data.function_id])));
      setMyAnswer('');
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '레포 분석 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  /** 서버가 꺼져 있거나 바로 체험하고 싶을 때 샘플 함수 문제로 진입한다. */
  const handleStartSample = () => {
    haptics.tap();
    sound.tap();
    setErrorMsg(null);
    setQuestion(SAMPLE_DRILL_QUESTION);
    setMyAnswer('');
    setStep(2);
  };

  /** 사용자가 내 말로 답을 작성한 뒤 제출하면 3단계(확인 항목 비교)로 이동한다. */
  const handleSubmitAnswer = () => {
    if (!myAnswer.trim()) return;
    haptics.success();
    sound.success();
    trackStage1Event('answer_submit');
    setStep(3);
  };

  /** 다듬은 내 답변을 localStorage 면접 노트에 저장하고 4단계로 이동한다. */
  const handleSaveNote = () => {
    if (!question || !myAnswer.trim()) return;
    haptics.success();
    sound.success();
    trackStage1Event('note_save');
    setNotes(saveInterviewNote(question, myAnswer));
    setStep(4);
  };

  const progressPct = (step / 4) * 100;

  return (
    <div className="h-[100dvh] flex flex-col p-4 overflow-y-auto bg-gradient-to-b from-[#0E152B] to-[#0B1020]">
      {/* 상단 듀오링고식 진행 바 + 내 노트 버튼 */}
      <header className="space-y-2.5 mb-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#00E676] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="text-[11px] font-mono text-slate-400 shrink-0">{step} / 4</span>
          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-300 text-[11px] font-mono shrink-0"
          >
            📝 내 노트({notes.length})
          </button>
        </div>

        {/* 마스코트 코딩 펫 + 단계별 말풍선 */}
        <div className="flex items-center gap-2.5 rounded-2xl bg-[#131B33] border border-slate-800 px-3 py-2.5">
          <div
            aria-hidden="true"
            className="w-10 h-10 rounded-xl bg-[#00E676]/15 border border-[#00E676]/40 flex items-center justify-center text-xl shrink-0"
          >
            🦉
          </div>
          <p className="text-xs text-slate-100 leading-relaxed">{PET_LINES[step]}</p>
        </div>
      </header>

      {/* 저장된 내 면접 노트 서랍 */}
      {showNotes && (
        <div className="mb-3 rounded-xl bg-[#131B33] border border-amber-400/30 p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between font-mono text-[11px] text-amber-300">
            <span>📝 내가 직접 쓴 면접 답변 노트 ({notes.length})</span>
            <button type="button" onClick={() => setShowNotes(false)} className="text-slate-400">
              닫기
            </button>
          </div>
          {notes.length === 0 ? (
            <p className="text-slate-400 text-[11px]">
              아직 저장된 답변이 없습니다. 함수를 내 말로 설명하고 저장해 보세요.
            </p>
          ) : (
            <div className="space-y-2 max-h-[190px] overflow-y-auto">
              {notes.map((n) => (
                <div key={n.id} className="rounded-lg bg-[#070B16] p-2.5 border border-slate-800">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#00F0FF]">
                    <span>
                      {n.function_name} · {n.location}
                    </span>
                    <span className="text-slate-500">{n.saved_at}</span>
                  </div>
                  <p className="text-slate-100 mt-1 whitespace-pre-wrap leading-relaxed">
                    {n.my_answer}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1단계: 공개 Python 레포 주소 입력 또는 샘플 시작 */}
      {step === 1 && (
        <div className="flex-1 flex flex-col justify-center gap-3">
          <div className="rounded-2xl bg-[#131B33] border border-slate-800 p-4 space-y-3">
            <h1 className="text-base font-black text-white">내 Python 함수, 면접관 앞에서 설명해 보기</h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              로그인과 프롬프트 없이 공개 GitHub 레포에서 핵심 함수 1개를 꺼내드립니다.
              답을 보기 전에 먼저 내 말로 설명해 보세요.
            </p>
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="owner/repo 또는 https://github.com/owner/repo"
              className="w-full rounded-xl bg-[#070B16] border border-slate-700 px-3.5 py-3 text-xs font-mono text-white focus:outline-none focus:border-[#00E676]"
            />
            {errorMsg && (
              <div className="rounded-xl bg-[#FF2E54]/15 border border-[#FF2E54]/40 px-3 py-2 text-[11px] text-[#FF2E54] leading-relaxed">
                {errorMsg}
              </div>
            )}
            <button
              type="button"
              disabled={loading || !repoInput.trim()}
              onClick={() => handleAnalyze([])}
              className="w-full py-3.5 rounded-xl bg-[#00E676] text-[#0B1020] font-black text-sm active:scale-95 transition disabled:opacity-50"
            >
              {loading ? '🔎 공개 Python 함수 고르는 중...' : '⚡ 내 레포로 연습 시작'}
            </button>
            <button
              type="button"
              onClick={handleStartSample}
              className="w-full py-2.5 rounded-xl bg-slate-800/80 text-slate-200 font-bold text-xs hover:text-[#00E676]"
            >
              샘플 함수로 바로 연습하기
            </button>
          </div>
        </div>
      )}

      {/* 2단계: 내 말로 먼저 설명하기 (줄 번호 · 결함 이름 · 해설 모두 숨김) */}
      {step === 2 && question && (
        <div className="flex-1 flex flex-col gap-3">
          {/* 비밀 키 감지 경고 (마스킹된 안내만 표시) */}
          {question.secret_warnings.length > 0 && (
            <div className="rounded-xl bg-[#FF2E54]/15 border border-[#FF2E54]/50 p-3 text-[11px] text-[#FF2E54] space-y-1">
              <div className="font-bold">⚠️ 보안 안내 (키 원문은 가렸습니다)</div>
              {question.secret_warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          {/* 순수 함수 코드 블록 (줄 번호 숨김) */}
          <div className="rounded-xl bg-[#070B16] border border-slate-800 overflow-hidden">
            <div className="px-3 py-1.5 bg-[#0F162B] border-b border-slate-800 text-[11px] font-mono text-slate-300">
              함수: <span className="text-[#00E676] font-bold">{question.function_name}</span>
            </div>
            <pre className="p-3 max-h-[220px] overflow-auto font-mono text-xs text-slate-200 leading-relaxed">
              {question.code_lines.join('\n')}
            </pre>
          </div>

          {/* 서술형 질문 + 내 답변 입력 */}
          <div className="rounded-xl bg-[#131B33] border border-slate-800 p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-white leading-relaxed">
              {question.question_prompt}
            </p>
            <textarea
              rows={4}
              value={myAnswer}
              onChange={(e) => setMyAnswer(e.target.value)}
              placeholder="예: URL을 받아 외부 요약 API를 호출하고 문자열을 돌려줍니다. 실패하면 빈 문자열을 반환하는데, 현재 timeout과 예외 처리가 빠져 있습니다."
              className="w-full rounded-xl bg-[#070B16] border border-slate-700 p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-[#00E676]"
            />
          </div>

          <button
            type="button"
            disabled={myAnswer.trim().length < 5}
            onClick={handleSubmitAnswer}
            className="mt-auto w-full py-3.5 rounded-xl bg-[#00E676] text-[#0B1020] font-black text-sm disabled:opacity-40"
          >
            내 설명 제출하고 확인 항목 보기
          </button>
        </div>
      )}

      {/* 3단계: AST 확인 항목과 비교 + 내 답 다듬기 */}
      {step === 3 && question && (
        <div className="flex-1 flex flex-col gap-3">
          {/* 근거 위치 (제출 후 공개) */}
          <div className="rounded-xl bg-[#131B33] border border-slate-800 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-[#00E676] font-bold">✅ AST 확인 항목과 비교해 보세요</span>
              <a
                href={question.source_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#00F0FF] underline truncate max-w-[190px]"
              >
                {question.file_path}:L{question.start_line}-L{question.end_line}
              </a>
            </div>
            <ul className="space-y-1.5 text-slate-200 list-disc pl-4">
              {question.checklist_items.map((item, idx) => (
                <li key={idx} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>

            {/* 면접에서 물어볼 만한 지점 (있을 때만 표시, 참고 예시만 제공) */}
            {question.watchpoint && (
              <div className="pt-2.5 border-t border-slate-800 space-y-1.5">
                <div className="text-[11px] font-mono text-amber-300 font-bold">
                  🔎 면접에서 물어볼 만한 지점: {question.watchpoint.topic}
                </div>
                <p className="text-slate-300 leading-relaxed">{question.watchpoint.summary}</p>
                <pre className="p-2.5 rounded-lg bg-[#070B16] border border-slate-800 font-mono text-[11px] text-slate-200 overflow-x-auto">
                  {question.watchpoint.reference_example}
                </pre>
              </div>
            )}

            {/* 꼬리 질문 & 공식 문서 1개 */}
            <div className="pt-2.5 border-t border-slate-800 space-y-1.5">
              <div className="text-[11px] font-mono text-[#00F0FF] font-bold">🎤 꼬리 질문</div>
              <p className="text-white leading-relaxed">{question.follow_up_question}</p>
              <a
                href={question.official_doc.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-[11px] font-mono text-[#00E676] underline pt-1"
              >
                📚 {question.official_doc.title} →
              </a>
            </div>
          </div>

          {/* 내 면접 답변 직접 다듬기 */}
          <div className="rounded-xl bg-[#131B33] border border-slate-800 p-3.5 space-y-2">
            <div className="text-[11px] font-mono text-amber-300 font-bold">
              ✏️ 놓친 부분을 반영해 내 면접 답변 다듬기 (사실 그대로)
            </div>
            <textarea
              rows={4}
              value={myAnswer}
              onChange={(e) => setMyAnswer(e.target.value)}
              className="w-full rounded-xl bg-[#070B16] border border-slate-700 p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-[#00E676]"
            />
          </div>

          <button
            type="button"
            disabled={!myAnswer.trim()}
            onClick={handleSaveNote}
            className="mt-auto w-full py-3.5 rounded-xl bg-[#00E676] text-[#0B1020] font-black text-sm disabled:opacity-40"
          >
            💾 다듬은 내 답변 노트에 저장
          </button>
        </div>
      )}

      {/* 4단계: 저장 완료 + 다음 함수 연습 */}
      {step === 4 && question && (
        <div className="flex-1 flex flex-col justify-center gap-4">
          <div className="rounded-2xl bg-[#131B33] border border-[#00E676]/40 p-5 space-y-3 text-center">
            <div className="text-3xl">🎉</div>
            <h2 className="text-base font-black text-white">내 면접 답변이 저장되었습니다</h2>
            <div className="rounded-xl bg-[#070B16] border border-slate-800 p-3 text-left text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
              {myAnswer}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              {question.has_more_functions && question.repo !== SAMPLE_DRILL_QUESTION.repo ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleAnalyze(seenIds)}
                  className="py-3 rounded-xl bg-[#00E676] text-[#0B1020] font-black text-xs"
                >
                  {loading ? '불러오는 중...' : '➡️ 다음 함수 연습'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setQuestion(null);
                  }}
                  className="py-3 rounded-xl bg-[#00E676] text-[#0B1020] font-black text-xs"
                >
                  🔁 다른 레포 입력
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNotes(true)}
                className="py-3 rounded-xl bg-slate-800 text-amber-300 font-bold text-xs"
              >
                📝 내 노트 보기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
