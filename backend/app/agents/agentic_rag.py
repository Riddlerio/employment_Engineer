"""
Self-Correcting Agentic RAG Career Diagnostics on Supabase pgvector (bge-m3 1024-dim + BM25 RRF).

Loop (guarded by max_hops=2):
  1. Query Planner: builds targeted query from (role, company archetype, weak tags)
  2. Hybrid Retrieve: calls Supabase match_rag_hybrid(filter_month) with live Ollama bge-m3 embedding
  3. Relevance Grader: checks evidence score & external URL coverage; if weak -> Query Rewriter -> retry
  4. Citation Synthesizer: outputs blunt market-fit diagnosis + real official source URLs + GitHub missions

Self-test:
  cd backend && python -m app.agents.agentic_rag
"""

import json
import os
import urllib.request
from pathlib import Path
from pydantic import BaseModel, Field

from .assessor import DecisionVectorIn, run_competency_assessor
from ..rag.indexer import ROOT_DIR, _hash_embed, embed_text

ENV_PATH = ROOT_DIR / "backend" / ".env"


class AgenticDiagnosisRequest(BaseModel):
    role_track_id: str = "llm_engineer"
    target_archetype_id: str = "fintech_strict"
    weak_concept_tags: dict[str, int] = Field(default_factory=dict)
    decision_vector: DecisionVectorIn = Field(default_factory=DecisionVectorIn)
    trend_month: str = "2026-12"
    max_hops: int = Field(default=2, ge=1, le=2)


class CitationItem(BaseModel):
    doc_id: str
    title: str
    source_url: str | None = None
    rrf_score: float


class AgenticDiagnosisResponse(BaseModel):
    trend_month: str
    top_archetype: str
    archetype_score: int
    market_grade: str
    blunt_feedback: str
    citations: list[CitationItem]
    github_missions: list[str]
    agent_trace: list[str]
    hops_used: int


ROLE_KEYWORDS = {
    "llm_engineer": "LLM inference vLLM fine-tuning QLoRA structured output",
    "ax_builder": "AI Agent LangGraph workflow guardrail prompt injection",
    "production_ds": "Hybrid RAG reranker evaluation benchmark retrieval accuracy",
}

ARCHETYPE_KEYWORDS = {
    "fintech_strict": "security PII guardrail audit reliability",
    "ai_startup_fast": "vLLM latency cost QLoRA fast iteration",
    "platform_scale": "scalable traffic latency cache throughput",
    "commerce_metric": "RAG retrieval accuracy evaluation drift",
    "enterprise_ax": "multi-tenant ACL agent governance hallucination",
}


def _load_env() -> None:
    if not ENV_PATH.exists():
        return
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


def _embed_1024(text: str) -> tuple[list[float], str]:
    vec, backend = embed_text(text)
    if len(vec) == 1024:
        return vec, backend
    return _hash_embed(text, dim=1024), "local-ngram-1024-fallback"


def _supabase_hybrid_search(query: str, trend_month: str | None, top_k: int = 5) -> list[dict]:
    _load_env()
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        return []

    q_vec, _ = _embed_1024(query)
    payload = {
        "query_text": query,
        "query_embedding": q_vec,
        "match_count": top_k,
        "filter_month": trend_month,
    }
    req = urllib.request.Request(
        f"{url}/rest/v1/rpc/match_rag_hybrid",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8")) or []
    except Exception:
        return []


def run_agentic_rag_diagnosis(req: AgenticDiagnosisRequest) -> AgenticDiagnosisResponse:
    trace: list[str] = []
    assessment = run_competency_assessor(req.decision_vector)

    # 1. Query Planner
    weak_top = (
        max(req.weak_concept_tags.items(), key=lambda kv: kv[1])[0]
        if req.weak_concept_tags
        else "production_ops"
    )
    role_kw = ROLE_KEYWORDS.get(req.role_track_id, ROLE_KEYWORDS["llm_engineer"])
    arch_kw = ARCHETYPE_KEYWORDS.get(req.target_archetype_id, ARCHETYPE_KEYWORDS["fintech_strict"])

    query = f"{weak_top} {role_kw} {arch_kw}"
    trace.append(f"[PLAN] role={req.role_track_id}, target={req.target_archetype_id}, weak=#{weak_top}")

    hits: list[dict] = []
    hops_used = 0

    for hop in range(1, req.max_hops + 1):
        hops_used = hop
        trace.append(f"[RETRIEVE #{hop}] Supabase bge-m3 Hybrid RRF (month={req.trend_month}) query='{query[:72]}'")
        hits = _supabase_hybrid_search(query, req.trend_month, top_k=5)

        # 3. Relevance Grader: require >= 3 docs AND at least 1 external official URL citation
        ext_urls = [h for h in hits if (h.get("metadata") or {}).get("source_url")]
        if len(hits) >= 3 and len(ext_urls) >= 1:
            trace.append(f"[GRADE #{hop}] PASS (docs={len(hits)}, external_citations={len(ext_urls)})")
            break

        trace.append(f"[GRADE #{hop}] WEAK_EVIDENCE (docs={len(hits)}, external_citations={len(ext_urls)}) -> REWRITE")
        # Query Rewriter: broaden to English JD + engineering blog keywords to pull official external sources
        query = f"AI engineer production {arch_kw} LLM agent RAG evaluation"

    # 4. Citation Synthesizer (prioritize official external source_url docs first)
    ordered_hits = sorted(
        hits,
        key=lambda h: (1 if (h.get("metadata") or {}).get("source_url") else 0, float(h.get("rrf_score", 0.0))),
        reverse=True,
    )
    citations: list[CitationItem] = []
    seen_ids: set[str] = set()
    for h in ordered_hits[:4]:
        did = str(h.get("doc_id", ""))
        if did in seen_ids:
            continue
        seen_ids.add(did)
        citations.append(
            CitationItem(
                doc_id=did,
                title=str(h.get("title", did)),
                source_url=(h.get("metadata") or {}).get("source_url"),
                rrf_score=round(float(h.get("rrf_score", 0.0)), 4),
            )
        )

    score = assessment.top_archetype.score
    grade = (
        "상위 일치 (핵심 성향 부합)"
        if score >= 75
        else "보통 일치 (취약 영역 1~2개 보강 권장)"
        if score >= 58
        else "탐색 단계 (실무 근거 보강 필요)"
    )
    blunt_feedback = (
        f"[{req.trend_month} 시장 기준] 현재 성향은 '{assessment.top_archetype.name}'({score}%)에 가깝지만, "
        f"취약 태그 `#{weak_top}`의 실무 방어 근거가 부족합니다. 아래 공식 출처의 요구 수준에 맞춰 GitHub에 정량 증거를 추가하세요."
    )
    missions = [
        f"`#{weak_top}` 장애 재현 테스트 + 가드레일 코드를 GitHub 레포에 커밋",
        f"인용된 {req.trend_month} 최신 채용/기술블로그 기준에 맞춰 README에 Latency·정확도 정량 표 추가",
        "커밋 후 앱에서 [🔄 내 GitHub 재검증]을 눌러 인증 배지 획득",
    ]
    trace.append(f"[SYNTHESIZE] grade={grade}, citations={len(citations)}")

    return AgenticDiagnosisResponse(
        trend_month=req.trend_month,
        top_archetype=assessment.top_archetype.name,
        archetype_score=score,
        market_grade=grade,
        blunt_feedback=blunt_feedback,
        citations=citations,
        github_missions=missions,
        agent_trace=trace,
        hops_used=hops_used,
    )


if __name__ == "__main__":
    sample = run_agentic_rag_diagnosis(
        AgenticDiagnosisRequest(
            role_track_id="ax_builder",
            target_archetype_id="fintech_strict",
            weak_concept_tags={"langgraph_routing": 3, "ai_security": 2},
        )
    )
    print(json.dumps(sample.model_dump(), ensure_ascii=False, indent=2))
