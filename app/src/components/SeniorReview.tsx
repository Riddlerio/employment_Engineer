import { useEffect, useState } from 'react';
import { CoachResponseData, requestSocraticCoach } from '../core/apiClient';
import { useGameStore } from '../core/gameStore';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';

export interface SeniorReviewTarget {
  scenarioId: string;
  title: string;
  userWrongInput: string;
  traceFail: string;
  explanation: string;
}

interface SeniorReviewProps {
  target: SeniorReviewTarget | null;
  onClose: () => void;
}

const COLD_START_LINES = [
  '[Senior] 에러 로그 분석 중...',
  '[Senior] 스택 트레이스 확인 중...',
  '[Senior] 소크라테스 힌트 & O/X 복구 문제 생성 중...',
];

function buildOfflineCoach(target: SeniorReviewTarget): CoachResponseData {
  const tag = target.scenarioId.startsWith('lc_')
    ? 'langchain_pipeline'
    : target.scenarioId.startsWith('rag_')
      ? 'hybrid_rag'
      : target.scenarioId.startsWith('lg_')
        ? 'langgraph_routing'
        : 'qlora_serving';
  return {
    socratic_hint: '정답 코드를 바로 보기 전에, Traceback이 가리키는 경계 조건(스키마·필터·임계값)이 어디서 깨졌는지 먼저 짚어보세요.',
    why_wrong: `입력하신 \`${target.userWrongInput.slice(0, 65)}\` 설정은 핵심 장애 조건을 해소하지 못했습니다.`,
    concept_tag: tag,
    mini_check_ox: {
      question: `[${tag}] 프로덕션 AI 파이프라인에서는 출력 스키마·경계값·타임아웃 가드를 코드 레벨에 명시해야 한다.`,
      answer: true,
      explanation: target.explanation,
    },
    provider: 'offline-fallback',
    cached: false,
  };
}

export function SeniorReview({ target, onClose }: SeniorReviewProps) {
  const recordWeakTag = useGameStore((s) => s.recordWeakTag);
  const grantBonusTokens = useGameStore((s) => s.grantBonusTokens);

  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [coach, setCoach] = useState<CoachResponseData | null>(null);
  const [oxResult, setOxResult] = useState<'CORRECT' | 'WRONG' | null>(null);

  useEffect(() => {
    if (!loading) {
      setLoadingStep(0);
      return;
    }
    const id = window.setInterval(() => {
      setLoadingStep((s) => (s + 1) % COLD_START_LINES.length);
    }, 1200);
    return () => window.clearInterval(id);
  }, [loading]);

  useEffect(() => {
    if (!target) {
      setCoach(null);
      setOxResult(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setCoach(null);
    setOxResult(null);

    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 1200));

    Promise.all([
      minDelay,
      requestSocraticCoach({
        scenario_id: target.scenarioId,
        title: target.title,
        user_wrong_input: target.userWrongInput,
        trace_fail: target.traceFail,
        explanation: target.explanation,
      }).catch(() => buildOfflineCoach(target)),
    ]).then(([, result]) => {
      if (cancelled) return;
      setLoading(false);
      setCoach(result);
      recordWeakTag(result.concept_tag);
    });

    return () => {
      cancelled = true;
    };
  }, [target, recordWeakTag]);

  if (!target) return null;

  const roleTrackId = useGameStore((s) => s.save.roleTrackId);
  const oxBonus = roleTrackId === 'production_ds' ? 72 : 60;

  const handleOxAnswer = (userChoice: boolean) => {
    if (!coach || oxResult !== null) return;
    const correct = userChoice === coach.mini_check_ox.answer;
    setOxResult(correct ? 'CORRECT' : 'WRONG');
    if (correct) {
      haptics.success();
      sound.success();
      grantBonusTokens(oxBonus);
    } else {
      haptics.error();
      sound.error();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#060913]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-[400px] rounded-2xl bg-[#131B33] border border-[#00F0FF]/40 p-5 shadow-2xl max-h-[88dvh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-[#00F0FF]">
              SOCRATIC COACH AGENT (NO SPOILER)
            </div>
            <h3 className="text-sm font-extrabold text-white">{target.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-mono"
          >
            닫기
          </button>
        </div>

        {loading && (
          <div className="space-y-3 py-4">
            <div className="text-xs font-mono text-[#00F0FF] animate-pulse">
              {COLD_START_LINES[loadingStep]}
            </div>
            <div className="h-3 rounded bg-slate-800 animate-pulse w-5/6" />
            <div className="h-3 rounded bg-slate-800 animate-pulse w-full" />
            <div className="h-3 rounded bg-slate-800 animate-pulse w-2/3" />
          </div>
        )}

        {!loading && coach && (
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
                취약 태그: #{coach.concept_tag}
              </span>
              <span className="text-slate-500">
                {coach.provider} {coach.cached ? '· HIT' : ''}
              </span>
            </div>

            <div className="rounded-xl bg-[#0B1020] border border-slate-800 p-3">
              <div className="text-[10px] font-mono text-[#FF2E54] font-bold mb-1">왜 틀렸을까?</div>
              <p className="text-slate-200 leading-relaxed">{coach.why_wrong}</p>
            </div>

            <div className="rounded-xl bg-[#0B1020] border border-slate-800 p-3">
              <div className="text-[10px] font-mono text-[#00F0FF] font-bold mb-1">💡 소크라테스 힌트</div>
              <p className="text-slate-200 leading-relaxed">{coach.socratic_hint}</p>
            </div>

            {/* O/X Mini-Check to recover 50% lost reward */}
            <div className="rounded-xl bg-[#0E1833] border border-[#00E676]/40 p-3 space-y-2">
              <div className="text-[10px] font-mono text-[#00E676] font-bold">
                ⚡ MINI O/X 체크 (정답 시 수익 복구 +₩{oxBonus})
              </div>
              <p className="text-slate-100 leading-relaxed">{coach.mini_check_ox.question}</p>

              {oxResult === null ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOxAnswer(true)}
                    className="py-2 rounded-xl bg-[#00E676]/20 border border-[#00E676]/60 text-[#00E676] font-black text-sm active:scale-95 transition"
                  >
                    ⭕ O (맞다)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOxAnswer(false)}
                    className="py-2 rounded-xl bg-[#FF2E54]/20 border border-[#FF2E54]/60 text-[#FF2E54] font-black text-sm active:scale-95 transition"
                  >
                    ❌ X (아니다)
                  </button>
                </div>
              ) : (
                <div
                  className={`rounded-lg p-2 text-[11px] font-mono ${
                    oxResult === 'CORRECT'
                      ? 'bg-[#00E676]/15 text-[#00E676]'
                      : 'bg-[#FF2E54]/15 text-[#FF2E54]'
                  }`}
                >
                  {oxResult === 'CORRECT'
                    ? `✅ 정답! 잃은 수익을 복구했습니다 (+₩${oxBonus}).`
                    : '❌ 오답! 아래 핵심 해설을 확인하세요.'}
                  <div className="text-slate-200 font-sans mt-1">
                    {coach.mini_check_ox.explanation}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
