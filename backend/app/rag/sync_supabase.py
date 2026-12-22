"""
Indexes current-month trend report + official RSS/Greenhouse JDs + chapter scenarios + rubrics
using 1024-dim bge-m3 (via Ollama) and upserts into Supabase public.rag_documents.

Usage (from backend/):
  python -m app.rag.sync_supabase
"""

import hashlib
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from .indexer import ROOT_DIR, _hash_embed, embed_text, load_seed_documents

ENV_PATH = ROOT_DIR / "backend" / ".env"
SNAPSHOT_PATH = ROOT_DIR / "data-pipeline" / "sources_snapshot.json"
TREND_JSON_PATH = ROOT_DIR / "data-pipeline" / "monthly_trend_latest.json"
TREND_MD_PATH = ROOT_DIR / "data-pipeline" / "monthly_trend_latest.md"


def load_dotenv_simple(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


def embed_1024(text: str) -> tuple[list[float], str]:
    vec, backend = embed_text(text)
    if len(vec) == 1024:
        return vec, backend
    # shortcut: offline 1024-dim fallback when Ollama bge-m3 is not running locally
    return _hash_embed(text, dim=1024), "local-ngram-1024-fallback"


def build_all_rows() -> tuple[list[dict], str, str]:
    rows: list[dict] = []
    backend_used = "local-ngram-1024-fallback"
    trend_month = datetime.now(timezone.utc).strftime("%Y-%m")

    if TREND_JSON_PATH.exists():
        t_meta = json.loads(TREND_JSON_PATH.read_text(encoding="utf-8"))
        trend_month = t_meta.get("trend_month", trend_month)
        trend_md = TREND_MD_PATH.read_text(encoding="utf-8") if TREND_MD_PATH.exists() else json.dumps(t_meta)
        vec, backend_used = embed_1024(trend_md)
        rows.append(
            {
                "doc_id": f"monthly_trend_{trend_month}",
                "source_type": "monthly_trend_report",
                "trend_month": trend_month,
                "title": f"[{trend_month}] AI/LLM 채용 시장 & 기술 트렌드 실측 리포트",
                "content": trend_md[:2500],
                "metadata": {
                    "trend_month": trend_month,
                    "top_topics": [r["topic"] for r in t_meta.get("ranked_topics", [])[:3]],
                    "embedding_model": backend_used,
                },
                "embedding": vec,
            }
        )

    for doc in load_seed_documents():
        vec, backend_used = embed_1024(f"{doc.title}\n{doc.content}")
        rows.append(
            {
                "doc_id": doc.doc_id,
                "source_type": doc.source_type,
                "trend_month": trend_month,
                "title": doc.title,
                "content": doc.content,
                "metadata": {**doc.metadata, "embedding_model": backend_used},
                "embedding": vec,
            }
        )

    if SNAPSHOT_PATH.exists():
        snap = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
        for item in snap.get("items", []):
            url = item.get("url", "")
            title = item.get("title", "")
            content = item.get("content", title)
            if not url or not title:
                continue
            uid = hashlib.sha256(url.encode("utf-8")).hexdigest()[:12]
            doc_id = f"{item.get('source', 'ext')}_{uid}"
            vec, backend_used = embed_1024(f"{title}\n{content}")
            rows.append(
                {
                    "doc_id": doc_id,
                    "source_type": item.get("type", "external"),
                    "trend_month": trend_month,
                    "title": title[:240],
                    "content": content[:2000],
                    "metadata": {
                        "source": item.get("source"),
                        "source_url": url,
                        "published_at": item.get("published_at", ""),
                        "embedding_model": backend_used,
                    },
                    "embedding": vec,
                }
            )

    return rows, backend_used, trend_month


def supabase_post(url: str, key: str, path: str, payload: object, extra_headers: dict | None = None) -> object:
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(
        f"{url.rstrip('/')}{path}",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def main() -> None:
    load_dotenv_simple(ENV_PATH)
    url = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        print("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in backend/.env")
        sys.exit(1)

    rows, backend_used, trend_month = build_all_rows()
    for i in range(0, len(rows), 20):
        chunk = rows[i : i + 20]
        supabase_post(
            url,
            key,
            "/rest/v1/rag_documents?on_conflict=doc_id",
            chunk,
            {"Prefer": "resolution=merge-duplicates,return=minimal"},
        )

    print(
        f"Upserted {len(rows)} docs for {trend_month} into Supabase public.rag_documents (embed={backend_used})."
    )

    test_query = "LLM RAG inference agent security"
    q_vec, _ = embed_1024(test_query)
    hits = supabase_post(
        url,
        key,
        "/rest/v1/rpc/match_rag_hybrid",
        {
            "query_text": test_query,
            "query_embedding": q_vec,
            "match_count": 3,
            "filter_month": trend_month,
        },
    )
    print(f"Verified match_rag_hybrid(filter_month='{trend_month}') -> top {len(hits or [])}:")
    for h in hits or []:
        src = (h.get("metadata") or {}).get("source_url") or h.get("doc_id")
        print(f"  - [{h.get('rrf_score', 0):.4f}] {h.get('title')} ({src})")


if __name__ == "__main__":
    main()
