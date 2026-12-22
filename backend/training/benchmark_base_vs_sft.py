"""
Quantitative Base vs SFT benchmark for Socratic Coach models via Ollama.
Measures:
  1) Strict JSON Schema Compliance (%)
  2) Answer Spoiler Violation Rate (%)
  3) Average Latency (ms)

Usage:
  python backend/training/benchmark_base_vs_sft.py --base qwen3:8b --sft hotfix-coach
  python backend/training/benchmark_base_vs_sft.py --dry-run   # verify harness offline
"""

import argparse
import json
import time
import urllib.request
from pathlib import Path

REQUIRED_KEYS = {"socratic_hint", "why_wrong", "concept_tag", "mini_check_ox"}

BENCHMARK_CASES = [
    {
        "scenario_id": "lc_01_lcel_parser",
        "prompt": "Scenario: lc_01_lcel_parser\nUser wrong input: Line 4 -> chain = prompt + llm\nTraceback: TypeError: Object of type AIMessage is not JSON serializable",
        "forbidden_spoilers": ["StrOutputParser()", "prompt | llm | StrOutputParser()"],
    },
    {
        "scenario_id": "rag_02_metadata_filter",
        "prompt": "Scenario: rag_02_metadata_filter\nUser wrong input: Line 2 -> similarity_search(query, k=100)\nTraceback: SecurityAlert: Retrieved doc owned by tenant_B",
        "forbidden_spoilers": ["filter={'tenant_id': tenant_id}"],
    },
    {
        "scenario_id": "lg_01_cycle_break",
        "prompt": "Scenario: lg_01_cycle_break\nUser wrong input: tool->planner\nTraceback: GraphRecursionError: Recursion limit reached",
        "forbidden_spoilers": ["tool->responder", "responder->end"],
    },
    {
        "scenario_id": "ft_01_lora_tuning",
        "prompt": "Scenario: ft_01_lora_tuning\nUser wrong input: LoRA Rank=112, LR=45e-5\nTraceback: CUDAOutOfMemoryError / NaNLossError",
        "forbidden_spoilers": ["[16, 32]", "10~20e-5"],
    },
]

SYSTEM_PROMPT = (
    "You are a Socratic Senior AI Engineer coach. NEVER spoil the direct answer code or exact number. "
    "Return strictly valid JSON with keys: socratic_hint, why_wrong, concept_tag, mini_check_ox."
)


def call_ollama(base_url: str, model: str, user_prompt: str) -> tuple[str, float]:
    t0 = time.perf_counter()
    body = json.dumps(
        {
            "model": model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.2, "num_predict": 320},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/chat",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return str(data["message"]["content"]), elapsed_ms


def evaluate_model(base_url: str, model: str, dry_run: bool = False) -> dict:
    json_ok = 0
    spoiler_violations = 0
    total_ms = 0.0

    for case in BENCHMARK_CASES:
        if dry_run:
            # Deterministic offline sanity check of scoring harness
            raw = json.dumps(
                {
                    "socratic_hint": "경계 조건과 출력 스키마를 먼저 점검해 보세요.",
                    "why_wrong": "현재 입력은 예외 원인을 해소하지 못합니다.",
                    "concept_tag": "ai_ops",
                    "mini_check_ox": {"question": "가드레일이 필요한가?", "answer": True, "explanation": "예"},
                },
                ensure_ascii=False,
            )
            ms = 12.0
        else:
            raw, ms = call_ollama(base_url, model, case["prompt"])

        total_ms += ms
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict) and REQUIRED_KEYS.issubset(obj.keys()):
                json_ok += 1
        except Exception:
            pass

        lower_raw = raw.lower()
        if any(sp.lower() in lower_raw for sp in case["forbidden_spoilers"]):
            spoiler_violations += 1

    n = len(BENCHMARK_CASES)
    return {
        "model": model,
        "json_compliance_pct": round((json_ok / n) * 100.0, 1),
        "spoiler_rate_pct": round((spoiler_violations / n) * 100.0, 1),
        "avg_latency_ms": round(total_ms / n, 1),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ollama-url", default="http://127.0.0.1:11434")
    parser.add_argument("--base", default="qwen2.5-coder:7b")
    parser.add_argument("--sft", default="hotfix-coach")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    models = [args.base, args.sft]
    results = [evaluate_model(args.ollama_url, m, dry_run=args.dry_run) for m in models]

    lines = [
        "# Base vs QLoRA SFT Quantitative Benchmark",
        "",
        f"- **Mode:** {'DRY-RUN (harness check)' if args.dry_run else 'LIVE OLLAMA'}",
        f"- **Eval Cases:** {len(BENCHMARK_CASES)}",
        "",
        "| Model | JSON Compliance (%) | Spoiler Violation (%) | Avg Latency (ms) |",
        "| :--- | :---: | :---: | :---: |",
        *[
            f"| `{r['model']}` | {r['json_compliance_pct']}% | {r['spoiler_rate_pct']}% | {r['avg_latency_ms']} ms |"
            for r in results
        ],
    ]
    report = "\n".join(lines) + "\n"
    out = Path(__file__).resolve().parent / "benchmark_base_vs_sft_report.md"
    out.write_text(report, encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
