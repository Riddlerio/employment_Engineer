import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://127.0.0.1:8000';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

let cachedSupabase: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!cachedSupabase) {
    cachedSupabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return cachedSupabase;
}

export interface ReviewResponseData {
  scenario_id: string;
  cause: string;
  principle: string;
  practical_tip: string;
  cached: boolean;
  provider: string;
}

export interface LeaderboardRow {
  user_key: string;
  nickname: string;
  tier: number;
  solved_count: number;
  accuracy: number;
  boss_clear_ms: number;
  play_time_sec: number;
}

/**
 * Ping /health once on app boot to wake free-tier backend hosting (Render/Fly).
 */
export async function pingBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

export interface CoachResponseData {
  socratic_hint: string;
  why_wrong: string;
  concept_tag: string;
  mini_check_ox: {
    question: string;
    answer: boolean;
    explanation: string;
  };
  provider: string;
  cached: boolean;
}

export async function requestSocraticCoach(payload: {
  scenario_id: string;
  title: string;
  user_wrong_input: string;
  trace_fail: string;
  explanation: string;
}): Promise<CoachResponseData> {
  const res = await fetch(`${API_BASE_URL}/api/coach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (res.status === 429) {
    throw new Error('오늘의 소크라테스 코칭 한도(10회/일)를 모두 사용했습니다.');
  }
  if (!res.ok) {
    throw new Error(`코치 요청 실패 (HTTP ${res.status})`);
  }
  return (await res.json()) as CoachResponseData;
}

export async function requestSeniorReview(payload: {
  scenario_id: string;
  title: string;
  user_wrong_input: string;
  trace_fail: string;
  explanation: string;
}): Promise<ReviewResponseData> {
  const res = await fetch(`${API_BASE_URL}/api/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (res.status === 429) {
    throw new Error('오늘의 AI 시니어 리뷰 무료 한도(10회/일)를 모두 사용했습니다.');
  }
  if (!res.ok) {
    throw new Error(`리뷰 요청 실패 (HTTP ${res.status})`);
  }
  return (await res.json()) as ReviewResponseData;
}

export async function verifyGithubRepo(payload: {
  repo: string;
  previous_commit_sha: string;
}): Promise<{
  verified: boolean;
  latest_commit_sha: string;
  reward_tokens: number;
  message: string;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/github/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return res.json();
  } catch {
    // Frontend-only fallback: call GitHub public REST API directly (CORS-enabled)
  }

  const clean = payload.repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  const ghRes = await fetch(`https://api.github.com/repos/${clean}/commits?per_page=1`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!ghRes.ok) {
    throw new Error(`공개 GitHub 레포를 찾지 못했습니다 (${clean})`);
  }
  const commits = (await ghRes.json()) as Array<{ sha?: string }>;
  const sha = String(commits[0]?.sha ?? '').slice(0, 12);
  const prev = payload.previous_commit_sha.trim();

  if (prev && sha && sha !== prev) {
    return {
      verified: true,
      latest_commit_sha: sha,
      reward_tokens: 300,
      message: `새 커밋 감지! (${prev.slice(0, 7)} → ${sha.slice(0, 7)}) 인증 배지 & +₩300 지급!`,
    };
  }
  if (!prev && sha) {
    return {
      verified: true,
      latest_commit_sha: sha,
      reward_tokens: 150,
      message: `레포 연동 완료 (\`${sha.slice(0, 7)}\`). 다음 커밋 후 재검증 시 +₩300!`,
    };
  }
  return {
    verified: false,
    latest_commit_sha: sha,
    reward_tokens: 0,
    message: '아직 새 커밋이 없습니다. 보완 미션 커밋 후 다시 눌러주세요.',
  };
}

export async function requestCareerActionPlan(payload: {
  target_jd: string;
  top_archetype: string;
  weak_concept_tags: Record<string, number>;
  github_repo: string;
}): Promise<{ markdown_plan: string; missions: string[] }> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/architect/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return res.json();
  } catch {
    // Frontend-only deterministic fallback generator
  }

  const weakSummary =
    Object.entries(payload.weak_concept_tags)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `\`${k}\`(${v}회)`)
      .join(', ') || '기록된 취약 태그 없음';

  const missions = [
    'README.md에 장애 재현 시나리오 및 정량 지표(Latency/정확도/비용) 섹션 추가',
    `취약 영역(${weakSummary}) 단위 테스트 및 Pydantic/Zod 입력 가드 커밋`,
    '목표 기업 아키타입 기준 트레이드오프 회고 및 아키텍처 다이어그램 추가',
  ];

  const markdown_plan = [
    '# GitHub_Action_Plan.md — 실무 보완 체크리스트 & STAR 템플릿',
    '',
    `- **목표 기업 아키타입:** ${payload.top_archetype}`,
    `- **분석 대상 레포:** \`${payload.github_repo || '(미지정)'}\``,
    `- **게임 텔레메트리 취약 태그:** ${weakSummary}`,
    '',
    '## 1. 내 실제 GitHub 레포 보완 미션',
    ...missions.map((m) => `- [ ] ${m}`),
    '',
    '## 2. 면접용 빈칸 STAR 템플릿 (실측 수치 기입)',
    '- **Situation:** [프로젝트명]에서 [장애/병목]으로 인해 [지표 악화] 발생',
    '- **Task:** [목표 SLA/정확도/비용] 조건 내 근본 원인 해결',
    '- **Action:** [Hybrid RAG / QLoRA / LangGraph 가드레일] 적용 및 자동 검증 구축',
    '- **Result:** [개선 전 → 후 수치] 달성',
  ].join('\n');

  return { markdown_plan, missions };
}

export async function submitLeaderboardScore(payload: {
  user_key: string;
  nickname: string;
  tier: number;
  solved_count: number;
  accuracy: number;
  boss_clear_ms: number;
  play_time_sec: number;
}): Promise<{ accepted: boolean; updated: boolean; message: string }> {
  const res = await fetch(`${API_BASE_URL}/api/leaderboard/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const detail = typeof errBody?.detail === 'string' ? errBody.detail : `HTTP ${res.status}`;
    throw new Error(detail);
  }
  return (await res.json()) as { accepted: boolean; updated: boolean; message: string };
}
