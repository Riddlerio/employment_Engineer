import math
from collections import Counter
from typing import Literal
from .indexer import RagDocument, build_in_memory_index, embed_text, tokenize

SearchMode = Literal["bm25", "dense", "hybrid"]


class HybridRetriever:
    """In-memory BM25 + Dense Cosine + RRF Hybrid Retriever (mirrors Supabase match_rag_hybrid)."""

    def __init__(self, docs: list[RagDocument]) -> None:
        self.docs = docs
        self.doc_tokens = [tokenize(f"{d.title} {d.content}") for d in docs]
        self.doc_tf = [Counter(toks) for toks in self.doc_tokens]
        self.avg_dl = sum(len(t) for t in self.doc_tokens) / max(1, len(docs))

        self.df: Counter[str] = Counter()
        for tf in self.doc_tf:
            for term in tf:
                self.df[term] += 1

    def _bm25_ranks(self, query: str, k1: float = 1.5, b: float = 0.75) -> list[tuple[int, float]]:
        q_terms = tokenize(query)
        n_docs = len(self.docs)
        scores: list[tuple[int, float]] = []

        for idx, tf in enumerate(self.doc_tf):
            dl = len(self.doc_tokens[idx]) or 1
            score = 0.0
            for term in q_terms:
                freq = tf.get(term, 0)
                if freq == 0:
                    continue
                df = self.df.get(term, 0)
                idf = math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
                denom = freq + k1 * (1.0 - b + b * (dl / self.avg_dl))
                score += idf * (freq * (k1 + 1.0)) / denom
            scores.append((idx, score))

        scores.sort(key=lambda x: x[1], reverse=True)
        return scores

    def _dense_ranks(self, query: str) -> list[tuple[int, float]]:
        q_vec, _ = embed_text(query)
        q_norm = math.sqrt(sum(v * v for v in q_vec)) or 1.0
        scores: list[tuple[int, float]] = []

        for idx, doc in enumerate(self.docs):
            d_vec = doc.embedding
            if len(d_vec) != len(q_vec):
                scores.append((idx, 0.0))
                continue
            dot = sum(a * b for a, b in zip(q_vec, d_vec))
            d_norm = math.sqrt(sum(v * v for v in d_vec)) or 1.0
            scores.append((idx, dot / (q_norm * d_norm)))

        scores.sort(key=lambda x: x[1], reverse=True)
        return scores

    def search(
        self,
        query: str,
        mode: SearchMode = "hybrid",
        top_k: int = 5,
        alpha: float = 0.5,
        rrf_k: int = 60,
    ) -> list[tuple[RagDocument, float]]:
        if mode == "bm25":
            ranked = self._bm25_ranks(query)[:top_k]
            return [(self.docs[i], s) for i, s in ranked]
        if mode == "dense":
            ranked = self._dense_ranks(query)[:top_k]
            return [(self.docs[i], s) for i, s in ranked]

        bm25 = self._bm25_ranks(query)
        dense = self._dense_ranks(query)
        rrf_scores: dict[int, float] = {}

        for rank, (idx, _) in enumerate(bm25, start=1):
            rrf_scores[idx] = rrf_scores.get(idx, 0.0) + (1.0 - alpha) / (rrf_k + rank)
        for rank, (idx, _) in enumerate(dense, start=1):
            rrf_scores[idx] = rrf_scores.get(idx, 0.0) + alpha / (rrf_k + rank)

        merged = sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True)[:top_k]
        return [(self.docs[i], s) for i, s in merged]


_cached_retriever: HybridRetriever | None = None


def get_retriever() -> HybridRetriever:
    global _cached_retriever
    if _cached_retriever is None:
        docs, _ = build_in_memory_index()
        _cached_retriever = HybridRetriever(docs)
    return _cached_retriever
