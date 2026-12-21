import rawRubric from '../../../data-pipeline/chapters/rubric.json';

export type RoleTrackId = 'llm_engineer' | 'ax_builder' | 'production_ds';

export interface DecisionVector {
  reliability: number;
  latency: number;
  cost: number;
  accuracy: number;
  velocity: number;
}

export interface RoleTrack {
  id: RoleTrackId;
  name: string;
  emoji: string;
  gradient: string;
  accent: string;
  evidenceSource: string;
  evidenceSummary: string;
  perkLabel: string;
  preferredChapters: string[];
  initialVectorBoost: Partial<DecisionVector>;
}

export interface ArchetypeRubric {
  id: string;
  name: string;
  shortName: string;
  weights: DecisionVector;
  hard_fail_tags: string[];
  focus: string;
  evidence_companies: string;
  evidence_summary: string;
  required_chapters: string[];
}

export interface TradeoffChoice {
  id: string;
  label: string;
  summary: string;
  deltas: Partial<DecisionVector>;
}

export const ROLE_TRACKS: RoleTrack[] = [
  {
    id: 'llm_engineer',
    name: 'LLM 엔지니어',
    emoji: '🧠',
    gradient: 'from-[#0E2447] via-[#153566] to-[#081020]',
    accent: '#00F0FF',
    evidenceSource: '근거: 토스 · 업스테이지 · 네이버 LLM 서빙/모델링 JD',
    evidenceSummary: 'vLLM 서빙 최적화, QLoRA 파인튜닝, 구조화 출력 & 429 재시도 파이프라인',
    perkLabel: 'CodeSniper·파인튜닝 보상 +15% · 초기 정확도 +6',
    preferredChapters: ['ch01_langchain', 'ch04_finetuning'],
    initialVectorBoost: { accuracy: 6, latency: 3 },
  },
  {
    id: 'ax_builder',
    name: 'AX 자동화 빌더',
    emoji: '⚙️',
    gradient: 'from-[#2A1142] via-[#3D1861] to-[#0E0A1B]',
    accent: '#C084FC',
    evidenceSource: '근거: 카카오페이증권 · 뤼튼 · 삼성SDS/LG CNS AX JD',
    evidenceSummary: 'LangGraph 멀티에이전트 오케스트레이션, 툴 루프 제어 & 인젝션 가드레일',
    perkLabel: 'GraphWiring·TrafficDefense 보상 +15% · 초기 속도 +6',
    preferredChapters: ['ch01_langchain', 'ch03_langgraph'],
    initialVectorBoost: { velocity: 6, reliability: 3 },
  },
  {
    id: 'production_ds',
    name: '프로덕션 DS',
    emoji: '📊',
    gradient: 'from-[#0D2E25] via-[#134739] to-[#081513]',
    accent: '#00E676',
    evidenceSource: '근거: 쿠팡 · 토스증권 · 네이버 검색/RAG DS JD',
    evidenceSummary: 'Hybrid RAG(BM25+Vector), 리랭커 P99 튜닝, Golden Set 평가(EvalGate)',
    perkLabel: 'Tuning 안전구간 +10% · 오답 O/X 복구 보너스 · 초기 비용 +6',
    preferredChapters: ['ch02_rag', 'ch04_finetuning'],
    initialVectorBoost: { cost: 6, accuracy: 3 },
  },
];

export const ARCHETYPES: ArchetypeRubric[] = rawRubric as ArchetypeRubric[];

export const DEFAULT_DECISION_VECTOR: DecisionVector = {
  reliability: 20,
  latency: 20,
  cost: 20,
  accuracy: 20,
  velocity: 20,
};

export function getRoleTrack(roleId: string): RoleTrack {
  return ROLE_TRACKS.find((r) => r.id === roleId) ?? ROLE_TRACKS[0];
}

export function getArchetype(archetypeId: string): ArchetypeRubric {
  return ARCHETYPES.find((a) => a.id === archetypeId) ?? ARCHETYPES[1];
}

export type StageMatchLevel = 'BEST_MATCH' | 'COMPANY_REQUIRED' | 'ROLE_RECOMMENDED' | 'OPTIONAL';

export function getStageRecommendation(
  chapterId: string,
  roleId: string,
  archetypeId: string
): { level: StageMatchLevel; label: string; reason: string; priority: number } {
  const role = getRoleTrack(roleId);
  const arch = getArchetype(archetypeId);
  const isCompanyReq = arch.required_chapters.includes(chapterId);
  const isRolePref = role.preferredChapters.includes(chapterId);

  if (isCompanyReq && isRolePref) {
    return {
      level: 'BEST_MATCH',
      label: '🔥 BEST MATCH (직무×기업 핵심)',
      reason: `${arch.shortName} 필수 요건 + ${role.name} 핵심 스택 동시 충족`,
      priority: 3,
    };
  }
  if (isCompanyReq) {
    return {
      level: 'COMPANY_REQUIRED',
      label: `★ ${arch.shortName} 필수 스테이지`,
      reason: `${arch.evidence_companies} 필수 검증 영역`,
      priority: 2,
    };
  }
  if (isRolePref) {
    return {
      level: 'ROLE_RECOMMENDED',
      label: `✨ ${role.name} 추천`,
      reason: `${role.name} 직무 핵심 실무 트랙`,
      priority: 1,
    };
  }
  return {
    level: 'OPTIONAL',
    label: '선택 체험 스테이지',
    reason: '추가 역량 확장용',
    priority: 0,
  };
}

/**
 * Computes deviation-normalized dot-product fit (%) for each of the 5 enterprise archetypes.
 */
export function scoreArchetypes(vector: DecisionVector): Array<{
  archetype: ArchetypeRubric;
  score: number;
}> {
  const total =
    vector.reliability + vector.latency + vector.cost + vector.accuracy + vector.velocity;
  const avg = Math.max(1, total / 5);
  const scale = Math.max(10, avg);
  const normAxis = (v: number) => Math.min(99, Math.max(10, 50 + ((v - avg) / scale) * 45));

  const norm = {
    reliability: normAxis(vector.reliability),
    latency: normAxis(vector.latency),
    cost: normAxis(vector.cost),
    accuracy: normAxis(vector.accuracy),
    velocity: normAxis(vector.velocity),
  };

  return ARCHETYPES.map((archetype) => {
    const w = archetype.weights;
    const dot =
      norm.reliability * w.reliability +
      norm.latency * w.latency +
      norm.cost * w.cost +
      norm.accuracy * w.accuracy +
      norm.velocity * w.velocity;
    return { archetype, score: Math.min(99, Math.max(10, Math.round(dot))) };
  }).sort((a, b) => b.score - a.score);
}

export function getTradeoffPairForEngine(
  engine: 'CODE_SNIPER' | 'TUNING_CONSOLE' | 'GRAPH_WIRING' | 'TRAFFIC_DEFENSE'
): [TradeoffChoice, TradeoffChoice] {
  if (engine === 'CODE_SNIPER') {
    return [
      {
        id: 'strict_guard',
        label: '🛡️ 방어 코드 & 테스트 추가',
        summary: '안정성 +8, 정확도 +5 (배포 속도 소폭 양보)',
        deltas: { reliability: 8, accuracy: 5 },
      },
      {
        id: 'fast_ship',
        label: '⚡ 즉시 핫픽스 머지',
        summary: '실행 속도 +9, 지연 단축 +4',
        deltas: { velocity: 9, latency: 4 },
      },
    ];
  }
  if (engine === 'TUNING_CONSOLE') {
    return [
      {
        id: 'precision_tune',
        label: '🎯 정확도 우선 (Reranker/저온)',
        summary: '정확도 +9, 안정성 +4',
        deltas: { accuracy: 9, reliability: 4 },
      },
      {
        id: 'cost_latency_tune',
        label: '💸 경량 모델 & 캐시 최적화',
        summary: '비용 절감 +8, 지연 단축 +6',
        deltas: { cost: 8, latency: 6 },
      },
    ];
  }
  if (engine === 'GRAPH_WIRING') {
    return [
      {
        id: 'guardrail_first',
        label: '🔒 가드레일·ACL 노드 강제',
        summary: '안정성 +8, 정확도 +6',
        deltas: { reliability: 8, accuracy: 6 },
      },
      {
        id: 'parallel_fast',
        label: '🚀 병렬 브랜치로 P99 단축',
        summary: '지연 단축 +8, 속도 +5',
        deltas: { latency: 8, velocity: 5 },
      },
    ];
  }
  return [
    {
      id: 'slm_cache_heavy',
      label: '💰 SLM/캐시 비율 공격적 확대',
      summary: '비용 절감 +9, 지연 단축 +5',
      deltas: { cost: 9, latency: 5 },
    },
    {
      id: 'strict_block',
      label: '🛡️ 오탐 감수하고 인젝션 엄격 차단',
      summary: '안정성 +9, 정확도 +4',
      deltas: { reliability: 9, accuracy: 4 },
    },
  ];
}
