import hashlib
import json
import math
import os
import re
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[3]
CHAPTERS_DIR = ROOT_DIR / "app" / "chapters"
RUBRIC_PATH = ROOT_DIR / "data-pipeline" / "chapters" / "rubric.json"


@dataclass
class RagDocument:
    doc_id: str
    source_type: str
    title: str
    content: str
    metadata: dict = field(default_factory=dict)
    embedding: list[float] = field(default_factory=list)


def tokenize(text: str) -> list[str]:
    """Simple bilingual tokenizer preserving error codes, camel/snake identifiers, and Korean words."""
    return re.findall(r"[a-zA-Z0-9_]+|[가-힣]+", text.lower())


def _hash_embed(text: str, dim: int = 128) -> list[float]:
    """
    Deterministic char 3-gram + token projection fallback for zero-dependency offline RAG evaluation.
    shortcut: offline fallback when Ollama is not running; set OLLAMA_EMBED_MODEL for real embeddings.
    """
    vec = [0.0] * dim
    tokens = tokenize(text)
    features = list(tokens)
    for t in tokens:
        if len(t) >= 3:
            for i in range(len(t) - 2):
                features.append(t[i : i + 3])
    for feat in features:
        h = int(hashlib.md5(feat.encode("utf-8")).hexdigest()[:8], 16)
        idx = h % dim
        sign = 1.0 if (h & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def embed_text(text: str) -> tuple[list[float], str]:
    """Uses local Ollama (/api/embeddings) if OLLAMA_EMBED_MODEL is set and reachable; else hash fallback."""
    model = os.getenv("OLLAMA_EMBED_MODEL", "").strip()
    if model:
        base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
        try:
            body = json.dumps({"model": model, "prompt": text}).encode("utf-8")
            req = urllib.request.Request(
                f"{base_url}/api/embeddings",
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                emb = data.get("embedding")
                if isinstance(emb, list) and emb:
                    return [float(x) for x in emb], f"ollama:{model}"
        except Exception:
            pass
    return _hash_embed(text), "local-ngram-fallback"


def load_seed_documents() -> list[RagDocument]:
    docs: list[RagDocument] = []

    if CHAPTERS_DIR.exists():
        for path in sorted(CHAPTERS_DIR.glob("ch*.json")):
            chapter = json.loads(path.read_text(encoding="utf-8"))
            for sc in chapter.get("scenarios", []):
                content = "\n".join(
                    [
                        sc.get("prompt", ""),
                        f"Trace Fail: {sc.get('trace_fail', '')}",
                        f"Trace Success: {sc.get('trace_success', '')}",
                        f"Explanation: {sc.get('explanation', '')}",
                    ]
                )
                docs.append(
                    RagDocument(
                        doc_id=sc["id"],
                        source_type="chapter_scenario",
                        title=sc["title"],
                        content=content,
                        metadata={"chapter_id": chapter["id"], "engine": sc["engine"]},
                    )
                )

    if RUBRIC_PATH.exists():
        for item in json.loads(RUBRIC_PATH.read_text(encoding="utf-8")):
            content = (
                f"{item['name']} | 핵심 장애: {item['focus']} | "
                f"Hard Fail: {', '.join(item.get('hard_fail_tags', []))}"
            )
            docs.append(
                RagDocument(
                    doc_id=f"rubric_{item['id']}",
                    source_type="archetype_rubric",
                    title=item["name"],
                    content=content,
                    metadata={"archetype_id": item["id"]},
                )
            )

    return docs


def build_in_memory_index() -> tuple[list[RagDocument], str]:
    docs = load_seed_documents()
    backend_used = "local-ngram-fallback"
    for d in docs:
        d.embedding, backend_used = embed_text(f"{d.title}\n{d.content}")
    return docs, backend_used
