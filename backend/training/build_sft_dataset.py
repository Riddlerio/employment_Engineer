"""
Builds a 500-example SFT JSONL dataset for the Socratic Coach QLoRA model from
HuggingFace's permissively licensed `bigcode/commitpackft` (MIT, Python subset).

- Source: https://huggingface.co/datasets/bigcode/commitpackft (License: MIT)
- Filters real Python bug-fix commits (`old_contents` -> `new_contents` + `subject`)
- Formats into strict zero-spoiler CoachResponse JSON (never leaks `new_contents`)

Usage:
  python backend/training/build_sft_dataset.py --limit 500
"""

import argparse
import json
import re
from pathlib import Path

OUT_FILE = Path(__file__).resolve().parent / "sft_coach_dataset.jsonl"

SYSTEM_PROMPT = (
    "You are a Socratic Senior AI Engineer coach. NEVER spoil the direct answer code or exact patch. "
    "Return strictly valid JSON matching: "
    '{"socratic_hint": str, "why_wrong": str, "concept_tag": str, '
    '"mini_check_ox": {"question": str, "answer": bool, "explanation": str}}.'
)

BUG_RE = re.compile(
    r"\b(fix|bug|error|exception|crash|none|null|keyerror|typeerror|valueerror|index|timeout|leak|guard|check|handle)\b",
    re.I,
)


def classify_tag(subject: str, code: str) -> tuple[str, str, str]:
    text = f"{subject} {code}".lower()
    if any(k in text for k in ("none", "null", "attributeerror", "optional")):
        return (
            "null_safety",
            "값이 None이거나 누락될 수 있는 경계 조건에서 방어 체크가 빠졌는지 추적해 보세요.",
            "외부 입력이나 조회 결과가 None일 수 있는 경로에서는 접근 전 명시적 가드 체크가 필요하다.",
        )
    if any(k in text for k in ("keyerror", "index", "bound", "empty", "len(")):
        return (
            "bounds_and_keys",
            "딕셔너리 키 존재 여부나 시퀀스 인덱스 범위를 가정하고 접근한 라인을 점검해 보세요.",
            "딕셔너리/리스트 접근 시 키 누락이나 빈 컬렉션 케이스를 방어하지 않으면 런타임 예외가 발생한다.",
        )
    if any(k in text for k in ("type", "json", "parse", "encode", "decode", "utf", "str")):
        return (
            "type_and_serialization",
            "함수 입출력 타입이나 직렬화/인코딩 변환 경계에서 기대 타입이 어긋난 지점을 찾아보세요.",
            "직렬화·파싱 경계에서는 입력 타입 검증과 명시적 변환을 거쳐야 런타임 TypeError를 막을 수 있다.",
        )
    if any(k in text for k in ("timeout", "async", "lock", "thread", "retry", "connection", "http")):
        return (
            "resilience_and_io",
            "네트워크·동시성 호출에서 타임아웃, 재시도, 또는 리소스 정리 누락이 없는지 확인해 보세요.",
            "외부 I/O 및 비동기 호출에는 타임아웃과 예외 복구 경로를 반드시 설정해야 장애 전파를 막는다.",
        )
    return (
        "python_bug_defense",
        "커밋 이슈와 관련된 분기 조건·예외 처리 흐름에서 의도와 다르게 동작하는 줄을 추적해 보세요.",
        "프로덕션 파이프라인에서는 엣지 케이스 입력에 대한 방어 분기와 테스트 검증이 필수적이다.",
    )


def build_from_commitpackft(limit: int, out_path: Path) -> int:
    from datasets import load_dataset

    # Streaming mode avoids downloading the entire multi-GB archive
    ds = load_dataset("bigcode/commitpackft", "python", split="train", streaming=True)

    rows: list[dict] = []
    for sample in ds:
        subject = str(sample.get("subject") or sample.get("message") or "").strip().splitlines()[0]
        old_code = str(sample.get("old_contents") or "").strip()
        new_code = str(sample.get("new_contents") or "").strip()

        if not subject or not old_code or not new_code or old_code == new_code:
            continue
        if not BUG_RE.search(subject):
            continue
        line_count = len(old_code.splitlines())
        if not (3 <= line_count <= 35) or len(old_code) > 1200:
            continue

        tag, hint, ox_q = classify_tag(subject, old_code)
        clean_subject = subject[:120]

        user_msg = (
            f"[Real Open-Source Bug Commit — bigcode/commitpackft (MIT)]\n"
            f"Issue/Symptom: {clean_subject}\n"
            f"Buggy Python Code:\n```python\n{old_code[:700]}\n```\n"
            "유저가 이 버그를 제대로 고치지 못했습니다. 정답 패치 코드를 스포일러하지 말고 소크라테스 코칭 JSON을 반환하세요."
        )

        target = {
            "socratic_hint": hint,
            "why_wrong": f"'{clean_subject}' 이슈가 가리키는 핵심 원인(예외·경계 조건)이 기존 코드에서 해소되지 않았습니다.",
            "concept_tag": tag,
            "mini_check_ox": {
                "question": f"[{tag}] {ox_q}",
                "answer": True,
                "explanation": f"실제 수정 의도('{clean_subject}')처럼 엣지 케이스와 타입/경계 조건을 명시적으로 방어해야 합니다.",
            },
        }

        rows.append(
            {
                "source_dataset": "bigcode/commitpackft",
                "license": "MIT",
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_msg},
                    {"role": "assistant", "content": json.dumps(target, ensure_ascii=False)},
                ],
            }
        )
        if len(rows) >= limit:
            break

    with out_path.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=500)
    parser.add_argument("--out", default=str(OUT_FILE))
    args = parser.parse_args()

    out_path = Path(args.out)
    count = build_from_commitpackft(args.limit, out_path)
    print(f"Generated {count} MIT-licensed SFT examples from bigcode/commitpackft (python) -> {out_path}")


if __name__ == "__main__":
    main()
