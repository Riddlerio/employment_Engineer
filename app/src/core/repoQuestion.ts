/**
 * 1단계 안전한 최소판 프론트엔드 코어 유틸.
 * - 브라우저 자체 GitHub 스캐너 제거: 백엔드(/api/repo/first-question)만 호출하고,
 *   오류 시 정확한 이유 안내 + 즉시 연습 가능한 샘플 함수 문제를 제공한다.
 * - 사용자가 직접 쓴 면접 답변을 localStorage에 저장하고, 익명 이벤트 4종을 기록한다.
 */
import { API_BASE_URL } from './apiClient';

export interface OfficialDocRef {
  title: string;
  url: string;
}

export interface InterviewWatchpoint {
  topic: string;
  summary: string;
  reference_example: string;
}

export interface RepoQuestionData {
  repo: string;
  commit_sha: string;
  function_id: string;
  function_name: string;
  file_path: string;
  start_line: number;
  end_line: number;
  source_url: string;
  code_lines: string[];
  question_prompt: string;
  checklist_items: string[];
  follow_up_question: string;
  watchpoint: InterviewWatchpoint | null;
  official_doc: OfficialDocRef;
  secret_warnings: string[];
  has_more_functions: boolean;
}

export interface SavedInterviewNote {
  id: string;
  repo: string;
  function_name: string;
  location: string;
  source_url: string;
  my_answer: string; // AI 대본이 아닌 사용자가 직접 쓰고 다듬은 답변
  saved_at: string;
}

const NOTES_STORAGE_KEY = 'hotfix_my_interview_notes_v2';
const EVENTS_STORAGE_KEY = 'hotfix_stage1_events_v1';

/** 서버 미실행·오류·바로 체험용 샘플 Python 함수 문제. */
export const SAMPLE_DRILL_QUESTION: RepoQuestionData = {
  repo: 'sample/ai-summary-worker',
  commit_sha: 'sample01',
  function_id: 'app/summary_client.py:fetch_summary',
  function_name: 'fetch_summary',
  file_path: 'app/summary_client.py',
  start_line: 12,
  end_line: 22,
  source_url: 'https://requests.readthedocs.io/en/latest/user/quickstart/#timeouts',
  code_lines: [
    'def fetch_summary(article_url: str, max_chars: int = 300) -> str:',
    '    if not article_url.startswith("https://"):',
    '        return ""',
    '    resp = requests.post(',
    '        "https://api.example.com/summarize",',
    '        json={"url": article_url, "limit": max_chars},',
    '    )',
    '    if resp.status_code != 200:',
    '        return ""',
    '    return resp.json().get("summary", "")',
  ],
  question_prompt:
    '`fetch_summary` 함수는 무엇을 입력받아 무엇을 돌려주나요? 그리고 외부 서버가 응답하지 않거나 비정상 JSON을 돌려주면 어떻게 동작하는지 내 말로 1~3문장으로 설명해 보세요.',
  checklist_items: [
    '입력 인자: article_url, max_chars (기본값 300)',
    '반환 동작: 정상 응답(200)이면 summary 문자열을 반환, 그 외에는 빈 문자열("") 반환',
    '제어 흐름: URL 접두사 및 상태 코드 조건 분기 있음, 함수 내부에 try/except 없음 (네트워크·JSON 오류는 호출부로 전파)',
    '추가 확인 지점: 외부 HTTP 호출 제한 시간(timeout) 확인 지점',
  ],
  follow_up_question:
    '`fetch_summary`에서 외부 API가 30초 이상 무응답이거나 JSON 파싱이 실패하면 현재 코드 기준 어떤 결과가 나오나요? 부족한 점이 있다면 어떻게 보완하겠다고 사실대로 설명해 보세요.',
  watchpoint: {
    topic: '외부 HTTP 호출 제한 시간(timeout) 확인 지점',
    summary: 'requests 호출에 timeout이 없으면 외부 서버 무응답 시 요청이 오래 묶일 수 있습니다.',
    reference_example:
      '# 참고 예시 (connect/read 제한 시간 명시)\nresp = requests.post(url, json=payload, timeout=10.0)',
  },
  official_doc: {
    title: 'Requests 공식 문서 — Timeouts',
    url: 'https://requests.readthedocs.io/en/latest/user/quickstart/#timeouts',
  },
  secret_warnings: [],
  has_more_functions: false,
};

/** 백엔드(/api/repo/first-question)에 공개 Python 레포 분석을 요청한다. */
export async function fetchFirstRepoQuestion(
  repoInput: string,
  excludeIds: string[] = []
): Promise<RepoQuestionData> {
  const clean = repoInput
    .trim()
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\/$/, '');

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) {
    throw new Error("공개 GitHub 레포는 'owner/repo' 형식으로 입력해 주세요.");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/repo/first-question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo: clean, exclude_ids: excludeIds }),
    });
  } catch {
    throw new Error(
      '분석 서버(FastAPI 8000)에 연결할 수 없습니다. 아래 [샘플 함수로 바로 연습하기]를 눌러 체험해 보세요.'
    );
  }

  if (!res.ok) {
    let detail = '레포 분석 중 오류가 발생했습니다.';
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // 기본 메시지 유지
    }
    throw new Error(detail);
  }

  return (await res.json()) as RepoQuestionData;
}

/** localStorage에서 사용자가 직접 쓴 면접 노트 목록을 불러온다. */
export function loadInterviewNotes(): SavedInterviewNote[] {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedInterviewNote[]) : [];
  } catch {
    return [];
  }
}

/** 사용자가 다듬은 자기 답변을 localStorage 면접 노트에 저장한다. */
export function saveInterviewNote(q: RepoQuestionData, myAnswer: string): SavedInterviewNote[] {
  const existing = loadInterviewNotes();
  const id = `${q.repo}:${q.function_id}`;
  const note: SavedInterviewNote = {
    id,
    repo: q.repo,
    function_name: q.function_name,
    location: `${q.file_path}:L${q.start_line}-L${q.end_line}`,
    source_url: q.source_url,
    my_answer: myAnswer.trim(),
    saved_at: new Date().toISOString().slice(0, 10),
  };
  const updated = [note, ...existing.filter((n) => n.id !== id)].slice(0, 30);
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // storage full 무시
  }
  return updated;
}

/** 익명 측정 이벤트 4종(analyze_start, answer_submit, note_save, revisit_7d)을 로컬에 기록한다. */
export function trackStage1Event(
  eventName: 'analyze_start' | 'answer_submit' | 'note_save' | 'revisit_7d'
): void {
  try {
    const raw = localStorage.getItem(EVENTS_STORAGE_KEY);
    const data = raw
      ? (JSON.parse(raw) as { firstVisit?: string; counts?: Record<string, number> })
      : {};
    const now = Date.now();
    const counts = data.counts ?? {};

    // 최초 방문 후 24시간~7일 이내 재방문 시 revisit_7d 자동 기록
    if (eventName === 'revisit_7d') {
      if (!data.firstVisit) {
        localStorage.setItem(
          EVENTS_STORAGE_KEY,
          JSON.stringify({ firstVisit: String(now), counts })
        );
        return;
      }
      const elapsedDays = (now - Number(data.firstVisit)) / (1000 * 60 * 60 * 24);
      if (elapsedDays < 1 || elapsedDays > 7) return;
    }

    counts[eventName] = (counts[eventName] ?? 0) + 1;
    localStorage.setItem(
      EVENTS_STORAGE_KEY,
      JSON.stringify({ firstVisit: data.firstVisit ?? String(now), counts })
    );
  } catch {
    // 저장 불가 환경 무시
  }
}
