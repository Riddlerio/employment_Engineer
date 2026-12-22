# Hybrid RAG Quantitative Benchmark Report

- **Indexed Docs:** 24 (19 chapter scenarios + 5 enterprise rubrics)
- **Eval Queries:** 20
- **Embedding Backend:** `ollama:bge-m3`

| Mode | Hit Rate@5 (%) | MRR@5 | Avg Latency (ms) |
| :--- | :---: | :---: | :---: |
| **BM25** | 95.0% | 0.95 | 0.01 ms |
| **DENSE** | 100.0% | 0.975 | 389.86 ms |
| **HYBRID** | 100.0% | 0.9625 | 27.75 ms |
