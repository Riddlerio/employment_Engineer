"""
Quick zero-dependency Supabase connection & table check.
Usage: python backend/scripts/check_supabase.py
"""

import json
import sys
import urllib.request
from pathlib import Path

ENV_PATH = Path(__file__).resolve().parents[1] / ".env"


def load_env(path: Path) -> dict[str, str]:
    vals: dict[str, str] = {}
    if not path.exists():
        return vals
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        vals[k.strip()] = v.strip()
    return vals


def main() -> None:
    env = load_env(ENV_PATH)
    url = env.get("SUPABASE_URL", "").rstrip("/")
    key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")

    if not url or not key:
        print("❌ backend/.env에 SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 먼저 입력해 주세요.")
        sys.exit(1)

    for table in ("leaderboard", "rag_documents"):
        req = urllib.request.Request(
            f"{url}/rest/v1/{table}?select=*&limit=1",
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                rows = json.loads(resp.read().decode("utf-8"))
                print(f"✅ public.{table} 연결 성공 (샘플 {len(rows)}행 조회됨)")
        except Exception as exc:
            print(f"❌ public.{table} 조회 실패: {exc}")
            sys.exit(1)

    print("🎉 Supabase 리더보드 & Hybrid RAG 테이블 준비 완료!")


if __name__ == "__main__":
    main()
