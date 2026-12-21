"""
Run 3-way Hybrid RAG benchmark: BM25 vs Dense vs Hybrid RRF (alpha=0.5).
Usage (from backend/):
  python -m app.rag.eval_rag
  OLLAMA_EMBED_MODEL=nomic-embed-text python -m app.rag.eval_rag
"""

import time
from pathlib import Path
from .indexer import build_in_memory_index
from .retriever import HybridRetriever, SearchMode

EVAL_QUERIES: list[tuple[str, str]] = [
    ("AIMessage JSON serializable StrOutputParser 에러", "lc_01_lcel_parser"),
    ("프롬프트 중괄호 KeyError 이스케이프", "lc_02_prompt_injection_var"),
    ("Pydantic 구조화 출력 with_structured_output", "lc_03_structured_output"),
    ("429 RateLimit 배치 재시도 with_retry", "lc_04_rate_limit_retry"),
    ("청크 오버랩 문맥 단절 chunk_overlap", "rag_01_chunk_overlap"),
    ("멀티테넌트 VectorDB tenant_id 보안 유출", "rag_02_metadata_filter"),
    ("고유명사 ERR_4091 키워드 검색 실패 BM25", "rag_05_tuning_hybrid_alpha"),
    ("Cross-Encoder 리랭커 지연시간 P99 초과", "rag_06_tuning_rerank"),
    ("LangGraph 에이전트 무한루프 GraphRecursionError", "lg_01_cycle_break"),
    ("프롬프트 인젝션 SQLI 트래픽 게이트웨이 차단", "lg_03_traffic_router"),
    ("LoRA NaN Loss CUDA OOM 학습률 튜닝", "ft_01_lora_tuning"),
    ("핀테크 PII 마스킹 서킷브레이커 극한 안정성", "rubric_fintech_strict"),
    # Semantic / Paraphrased hard queries (low exact-keyword overlap)
    ("다른 회사 고객의 비공개 문서가 검색 결과에 섞여 나오는 보안 사고", "rag_02_metadata_filter"),
    ("응답이 문자열이 아니라 객체 그대로 떨어져서 API 직렬화가 터짐", "lc_01_lcel_parser"),
    ("문서 자를 때 경계 문장이 끊겨서 검색 재현율이 반토막 남", "rag_01_chunk_overlap"),
    ("에이전트가 끝없이 같은 도구를 반복 호출하다가 재귀 한도 초과", "lg_01_cycle_break"),
    ("안전 검사 단계를 건너뛰고 모델 출력이 유저에게 바로 나가는 문제", "lg_02_guardrail_wire"),
    ("단순 인사나 번역까지 비싼 대형 모델로 보내서 GPU 요금 폭탄", "ft_02_serving_traffic"),
    ("학습 끝난 체크포인트가 성능 검증 없이 바로 실서비스에 올라감", "ft_03_eval_pipeline"),
    ("모르는 질문인데도 모델이 그럴듯한 환불 규정을 지어내서 답변함", "rag_03_context_grounding"),
]


def evaluate_mode(retriever: HybridRetriever, mode: SearchMode, top_k: int = 5) -> dict:
    hits = 0
    mrr_sum = 0.0
    t0 = time.perf_counter()

    for query, expected_id in EVAL_QUERIES:
        results = retriever.search(query, mode=mode, top_k=top_k, alpha=0.5)
        doc_ids = [doc.doc_id for doc, _ in results]
        if expected_id in doc_ids:
            hits += 1
            rank = doc_ids.index(expected_id) + 1
            mrr_sum += 1.0 / rank

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    n = len(EVAL_QUERIES)
    return {
        "mode": mode,
        "hit_rate_5": round((hits / n) * 100.0, 1),
        "mrr_5": round(mrr_sum / n, 4),
        "avg_latency_ms": round(elapsed_ms / n, 2),
    }


def main() -> None:
    docs, embed_backend = build_in_memory_index()
    retriever = HybridRetriever(docs)
    rows = [evaluate_mode(retriever, mode) for mode in ("bm25", "dense", "hybrid")]

    lines = [
        "# Hybrid RAG Quantitative Benchmark Report",
        "",
        f"- **Indexed Docs:** {len(docs)} (19 chapter scenarios + 5 enterprise rubrics)",
        f"- **Eval Queries:** {len(EVAL_QUERIES)}",
        f"- **Embedding Backend:** `{embed_backend}`",
        "",
        "| Mode | Hit Rate@5 (%) | MRR@5 | Avg Latency (ms) |",
        "| :--- | :---: | :---: | :---: |",
        *[
            f"| **{r['mode'].upper()}** | {r['hit_rate_5']}% | {r['mrr_5']} | {r['avg_latency_ms']} ms |"
            for r in rows
        ],
    ]
    report = "\n".join(lines) + "\n"
    out_path = Path(__file__).resolve().parent / "rag_benchmark_report.md"
    out_path.write_text(report, encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
