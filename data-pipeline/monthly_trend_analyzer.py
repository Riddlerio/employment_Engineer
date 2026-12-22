"""
Analyzes the current month's collected official JDs & engineering blog RSS feeds
to extract live hiring/engineering trend weights (no stale hardcoded assumptions).

Run: python data-pipeline/monthly_trend_analyzer.py
"""

import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
SNAPSHOT_PATH = BASE_DIR / "sources_snapshot.json"
OUT_JSON = BASE_DIR / "monthly_trend_latest.json"
OUT_MD = BASE_DIR / "monthly_trend_latest.md"

TREND_TOPICS: dict[str, str] = {
    "AI Agent & Orchestration": r"\b(agent|agents|langgraph|workflow|tool calling|mcp|orchestrat)",
    "Inference & Serving (vLLM/Latency)": r"\b(vllm|inference|serving|latency|throughput|gpu|cuda|p99|quantiz)",
    "RAG & Search / VectorDB": r"\b(rag|retrieval|vector|embedding|search|rerank|chunk|pgvector|bm25)",
    "Fine-tuning & Post-training (QLoRA/RL)": r"\b(fine[- ]?tun|qlora|lora|rlhf|post[- ]?train|sft|eval|benchmark)",
    "Security, Safety & Guardrails": r"\b(security|safety|guardrail|pii|injection|alignment|privacy|acl|auth)",
    "Production Platform & MLOps": r"\b(kubernetes|k8s|docker|ci/cd|mlops|monitoring|observability|distributed|scale)",
}


def main() -> None:
    if not SNAPSHOT_PATH.exists():
        raise FileNotFoundError(f"Run fetch_sources.py first: missing {SNAPSHOT_PATH}")

    snap = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    items = snap.get("items", [])
    fetched_at = snap.get("fetched_at") or datetime.now(timezone.utc).isoformat()
    trend_month = fetched_at[:7]  # YYYY-MM

    counts: Counter[str] = Counter()
    source_counts: Counter[str] = Counter()
    sample_urls: dict[str, list[str]] = {k: [] for k in TREND_TOPICS}

    for item in items:
        source_counts[item.get("source", "unknown")] += 1
        blob = f"{item.get('title', '')} {item.get('content', '')}".lower()
        for topic, pattern in TREND_TOPICS.items():
            if re.search(pattern, blob, re.I):
                counts[topic] += 1
                url = item.get("url", "")
                if url and len(sample_urls[topic]) < 3 and url not in sample_urls[topic]:
                    sample_urls[topic].append(url)

    total_hits = sum(counts.values()) or 1
    ranked = [
        {
            "topic": topic,
            "mentions": counts[topic],
            "share_pct": round((counts[topic] / total_hits) * 100.0, 1),
            "sample_urls": sample_urls[topic],
        }
        for topic in TREND_TOPICS
    ]
    ranked.sort(key=lambda r: r["mentions"], reverse=True)

    report_data = {
        "trend_month": trend_month,
        "fetched_at": fetched_at,
        "total_documents": len(items),
        "sources": dict(source_counts),
        "ranked_topics": ranked,
    }
    OUT_JSON.write_text(json.dumps(report_data, ensure_ascii=False, indent=2), encoding="utf-8")

    md_lines = [
        f"# Monthly AI/LLM Hiring & Tech Trend Report ({trend_month})",
        "",
        f"- **Collected At:** `{fetched_at}`",
        f"- **Analyzed Official Docs:** {len(items)} ({', '.join(f'{k}:{v}' for k, v in source_counts.items())})",
        "",
        "| Rank | Skill / Failure Domain | Mentions | Share (%) |",
        "| :---: | :--- | :---: | :---: |",
        *[
            f"| #{i} | **{r['topic']}** | {r['mentions']} | {r['share_pct']}% |"
            for i, r in enumerate(ranked, start=1)
        ],
    ]
    OUT_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print("\n".join(md_lines))


if __name__ == "__main__":
    main()
