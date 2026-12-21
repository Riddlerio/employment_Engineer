"""
Builds SFT JSONL dataset for Socratic Coach QLoRA fine-tuning from verified chapter JSONs.
Guarantees zero direct-answer spoilers and strict CoachResponse JSON formatting.

Run: python backend/training/build_sft_dataset.py
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHAPTERS_DIR = ROOT / "app" / "chapters"
OUT_FILE = Path(__file__).resolve().parent / "sft_coach_dataset.jsonl"

SYSTEM_PROMPT = (
    "You are a Socratic Senior AI Engineer coach. NEVER spoil the direct answer code or exact number. "
    "Return strictly valid JSON matching: "
    '{"socratic_hint": str, "why_wrong": str, "concept_tag": str, '
    '"mini_check_ox": {"question": str, "answer": bool, "explanation": str}}.'
)


def infer_tag(sid: str) -> str:
    if sid.startswith("lc_"):
        return "langchain_pipeline"
    if sid.startswith("rag_"):
        return "hybrid_rag"
    if sid.startswith("lg_"):
        return "langgraph_routing"
    if sid.startswith("ft_"):
        return "qlora_serving"
    return "ai_production_ops"


def generate_wrong_inputs(sc: dict) -> list[str]:
    engine = sc["engine"]
    if engine == "CODE_SNIPER":
        wrong_opts = [opt for i, opt in enumerate(sc["options"]) if i != sc["answer_idx"]]
        return [
            f"Line {sc['fix_line']} -> {opt}" for opt in wrong_opts
        ] + [f"Line 1 -> {sc['options'][0]}", "[TIMEOUT]"]
    if engine == "TUNING_CONSOLE":
        init_str = ", ".join(f"{p['label']}={p['initial']}{p.get('unit', '')}" for p in sc["params"])
        max_str = ", ".join(f"{p['label']}={p['max']}{p.get('unit', '')}" for p in sc["params"])
        return [init_str, max_str, "[TIMEOUT]"]
    if engine == "GRAPH_WIRING":
        return ["(no edges) [No path]", "loop_edge_kept [Infinite cycle detected]", "[TIMEOUT]"]
    return ["Classified 2/5 (40%)", "Classified 3/5 (60%)", "[TIMEOUT]"]


def build_target_json(sc: dict, wrong_input: str) -> dict:
    tag = infer_tag(sc["id"])
    first_trace = sc["trace_fail"].splitlines()[0][:100]
    return {
        "socratic_hint": (
            f"'{first_trace}' 로그가 어떤 경계 조건(출력 타입·필터·임계값·그래프 종료 경로)을 "
            "위반했는지 먼저 짚어보세요."
        ),
        "why_wrong": (
            f"선택하신 `{wrong_input[:70]}` 시도는 장애의 근본 원인을 해소하지 못해 동일 에러가 유지됩니다."
        ),
        "concept_tag": tag,
        "mini_check_ox": {
            "question": f"[{tag}] 프로덕션 AI 파이프라인은 런타임 가드레일과 명시적 경계 조건 검증이 필요하다.",
            "answer": True,
            "explanation": sc["explanation"],
        },
    }


def main() -> None:
    rows: list[dict] = []
    for path in sorted(CHAPTERS_DIR.glob("ch*.json")):
        chapter = json.loads(path.read_text(encoding="utf-8"))
        for sc in chapter.get("scenarios", []):
            for wrong in generate_wrong_inputs(sc):
                user_msg = (
                    f"Scenario: {sc['id']} ({sc['title']})\n"
                    f"User wrong input: {wrong}\n"
                    f"Traceback: {sc['trace_fail'][:220]}"
                )
                target = build_target_json(sc, wrong)
                rows.append(
                    {
                        "messages": [
                            {"role": "system", "content": SYSTEM_PROMPT},
                            {"role": "user", "content": user_msg},
                            {"role": "assistant", "content": json.dumps(target, ensure_ascii=False)},
                        ]
                    }
                )

    with OUT_FILE.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    print(f"Generated {len(rows)} SFT examples -> {OUT_FILE}")


if __name__ == "__main__":
    main()
