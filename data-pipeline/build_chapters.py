"""
Triple-verification gate for chapter JSONs:
1) JSON structural & bounds check
2) Python syntax check via ast.parse() on CODE_SNIPER patched code
3) Cross-reference check (boss.scenario_ids)
Run: python data-pipeline/build_chapters.py
"""

import ast
import json
import sys
from pathlib import Path

CHAPTERS_DIR = Path(__file__).resolve().parents[1] / "app" / "chapters"


def verify_code_sniper_python_ast(scenario: dict) -> list[str]:
    errors: list[str] = []
    lines = list(scenario.get("code_lines", []))
    fix_line = int(scenario.get("fix_line", 1))
    options = scenario.get("options", [])
    ans_idx = int(scenario.get("answer_idx", 0))

    if not (1 <= fix_line <= len(lines)):
        return [f"{scenario['id']}: fix_line out of bounds"]
    if not (0 <= ans_idx < len(options)):
        return [f"{scenario['id']}: answer_idx out of bounds"]

    patched = list(lines)
    patched[fix_line - 1] = options[ans_idx]
    source = "\n".join(patched)
    try:
        ast.parse(source)
    except SyntaxError as exc:
        errors.append(f"{scenario['id']}: patched Python failed ast.parse ({exc.msg} at L{exc.lineno})")
    return errors


def main() -> None:
    files = sorted(
        p for p in CHAPTERS_DIR.glob("*.json") if not p.name.startswith("_") and p.name != "manifest.json"
    )
    all_errors: list[str] = []
    checked_sniper = 0

    for path in files:
        chapter = json.loads(path.read_text(encoding="utf-8"))
        local_ids = {sc["id"] for sc in chapter.get("scenarios", [])}
        for sid in chapter.get("boss", {}).get("scenario_ids", []):
            if sid not in local_ids:
                all_errors.append(f"{path.name}: missing boss scenario_id '{sid}'")

        for sc in chapter.get("scenarios", []):
            if sc.get("engine") == "CODE_SNIPER":
                checked_sniper += 1
                all_errors.extend(verify_code_sniper_python_ast(sc))

    if all_errors:
        print("Chapter AST/integrity verification failed:")
        for err in all_errors:
            print(f"  - {err}")
        sys.exit(1)

    print(
        f"OK: Verified {len(files)} chapters and {checked_sniper} CODE_SNIPER scenarios with ast.parse()."
    )


if __name__ == "__main__":
    main()
