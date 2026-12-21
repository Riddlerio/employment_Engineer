# Hybrid RAG Quantitative Benchmark Report

- **Indexed Docs:** 24 (19 chapter scenarios + 5 enterprise rubrics)
- **Eval Queries:** 20
- **Embedding Backend:** `local-ngram-fallback`

| Mode | Hit Rate@5 (%) | MRR@5 | Avg Latency (ms) |
| :--- | :---: | :---: | :---: |
| **BM25** | 95.0% | 0.95 | 0.01 ms |
| **DENSE** | 90.0% | 0.7183 | 0.21 ms |
| **HYBRID** | 100.0% | 0.845 | 0.23 ms |
