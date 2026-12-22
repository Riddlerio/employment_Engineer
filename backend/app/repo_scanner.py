"""
High-precision Python AST defect scanner for public GitHub repositories.
Generates 1 grounded CodeSniper question + 1 interview defense card directly from real repo code.

Self-test on local backend:
  cd backend && python -m app.repo_scanner
"""

import ast
import base64
import json
import os
import re
import urllib.request
from pathlib import Path
from pydantic import BaseModel, Field

REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
SECRET_RE = re.compile(r"(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|sb_secret_[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,})")
HTTP_CALL_FUNCS = {"get", "post", "put", "delete", "patch", "request", "urlopen"}


class RepoQuestionRequest(BaseModel):
    repo: str = Field(description="Public GitHub repo in 'owner/repo' or full URL format")


class RepoQuestionResponse(BaseModel):
    repo: str
    file_path: str
    line_number: int
    rule_id: str
    title: str
    prompt: str
    code_lines: list[str]
    start_line: int
    fix_line_in_snippet: int
    options: list[str]
    answer_idx: int
    why_it_matters: str
    interviewer_question: str
    defense_points: list[str]
    source_url: str


def _extract_snippet(source: str, target_line: int, radius: int = 4) -> tuple[list[str], int, int]:
    all_lines = source.splitlines()
    start_idx = max(0, target_line - 1 - radius)
    end_idx = min(len(all_lines), target_line + radius)
    snippet = all_lines[start_idx:end_idx]
    return snippet, start_idx + 1, target_line - start_idx


def scan_python_source(source: str, file_path: str) -> list[dict]:
    """Runs high-precision AST checks on a single Python file (low false-positive rules only)."""
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []

    findings: list[dict] = []
    lines = source.splitlines()

    for node in ast.walk(tree):
        # 1. Hardcoded secret string literal
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and SECRET_RE.search(node.value):
            findings.append(
                {
                    "priority": 100,
                    "rule_id": "hardcoded_secret",
                    "file_path": file_path,
                    "line": getattr(node, "lineno", 1),
                    "title": "소스 코드에 시크릿/API 키 하드코딩 위험",
                    "prompt": f"`{file_path}`에서 키 패턴 문자열이 발견되었습니다. 문제 라인을 탭하고 안전한 환경변수 참조로 패치하세요.",
                    "options": [
                        "api_key = os.environ['API_KEY']  # 환경변수에서 주입",
                        "api_key = 'hardcoded_backup_key'",
                        "# 키가 노출되어도 private 레포면 그대로 둔다",
                    ],
                    "answer_idx": 0,
                    "why_it_matters": "커밋 히스토리에 키가 한 번 남으면 삭제해도 봇이 수 초 내 탈취할 수 있습니다.",
                    "interviewer_question": f"{file_path}에서 외부 API 키나 시크릿은 어떻게 관리하고, 실수로 커밋됐을 때 대응 절차는 무엇인가요?",
                    "defense_points": [
                        "모든 시크릿은 .env(.gitignore 처리) 및 배포 플랫폼 Secret Manager에서 os.environ으로 주입",
                        "노출 시 즉시 키 폐기(Rotate) 후 git filter-repo로 히스토리 정리 및 pre-commit 시크릿 스캐너 도입",
                    ],
                }
            )

        # 2. HTTP call missing explicit timeout=
        if isinstance(node, ast.Call):
            func_name = ""
            if isinstance(node.func, ast.Attribute):
                func_name = node.func.attr
            elif isinstance(node.func, ast.Name):
                func_name = node.func.id

            if func_name in HTTP_CALL_FUNCS:
                # Confirm it looks like requests / httpx / urllib call
                call_src = ast.get_source_segment(source, node) or ""
                if any(pkg in call_src for pkg in ("requests.", "httpx.", "urlopen")):
                    has_timeout = any(kw.arg == "timeout" for kw in node.keywords)
                    if not has_timeout:
                        ln = node.lineno
                        orig = lines[ln - 1].strip() if 1 <= ln <= len(lines) else call_src
                        findings.append(
                            {
                                "priority": 90,
                                "rule_id": "missing_http_timeout",
                                "file_path": file_path,
                                "line": ln,
                                "title": "외부 HTTP 호출에 timeout 미지정 (무한 대기 위험)",
                                "prompt": f"`{file_path}` L{ln}의 네트워크 호출에 `timeout`이 빠져 워커 스레드가 영구 블로킹될 수 있습니다. 버그 라인을 찾아 패치하세요.",
                                "options": [
                                    f"{orig.rstrip(')')}, timeout=10.0)" if orig.endswith(")") else "# timeout=10.0 명시적 지정",
                                    "# 네트워크가 느릴 수 있으므로 timeout=None 유지",
                                    "time.sleep(60)  # 수동 대기 후 재호출",
                                ],
                                "answer_idx": 0,
                                "why_it_matters": "외부 API가 응답을 멈추면 timeout 없는 요청이 워커 풀을 고갈시켜 전체 서버 장애로 번집니다.",
                                "interviewer_question": f"{file_path} L{ln}에서 외부 API가 30초 이상 무응답일 때 서버 워커가 고갈되지 않도록 어떻게 방어했나요?",
                                "defense_points": [
                                    "모든 외부 I/O 호출에 connect/read timeout을 명시적으로 제한",
                                    "타임아웃 발생 시 지수 백오프 재시도(최대 2~3회) 또는 안전한 Fallback 응답 반환",
                                ],
                            }
                        )

        # 3. Swallowed exception (except: pass / except Exception: pass) or bare except
        if isinstance(node, ast.ExceptHandler):
            is_bare = node.type is None
            is_silent_pass = len(node.body) == 1 and isinstance(node.body[0], (ast.Pass, ast.Continue))
            if is_bare or is_silent_pass:
                ln = node.lineno
                findings.append(
                    {
                        "priority": 85 if is_silent_pass else 80,
                        "rule_id": "swallowed_exception" if is_silent_pass else "bare_except",
                        "file_path": file_path,
                        "line": ln,
                        "title": "예외 삼킴(silent pass)으로 장애 원인 추적 불가",
                        "prompt": f"`{file_path}` L{ln}에서 예외를 로깅 없이 삼키고 있습니다. 해당 예외 처리 라인을 탭하고 안전한 핸들링으로 패치하세요.",
                        "options": [
                            "except Exception as exc: logger.warning('handled error: %s', exc)",
                            "except: pass  # 모든 에러를 조용히 무시",
                            "except BaseException: return None",
                        ],
                        "answer_idx": 0,
                        "why_it_matters": "에러를 로그 없이 삼키면 프로덕션에서 조용한 데이터 유실이나 원인 불명 버그로 이어집니다.",
                        "interviewer_question": f"{file_path} L{ln}에서 예외를 무시(pass)한 의도는 무엇이며, 운영 환경에서 이 오류를 어떻게 관측(Observability)할 수 있나요?",
                        "defense_points": [
                            "구체적 예외 타입을 명시하고 구조화 로깅(logger.warning/exception)으로 원인 추적 가능성 확보",
                            "복구 가능한 폴백 경로라도 실패 카운트/메트릭을 남겨 장애 징후를 모니터링",
                        ],
                    }
                )

        # 4. Mutable default argument (def f(x=[]):)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for default in node.args.defaults:
                if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                    ln = node.lineno
                    findings.append(
                        {
                            "priority": 75,
                            "rule_id": "mutable_default_arg",
                            "file_path": file_path,
                            "line": ln,
                            "title": "가변 기본 인자(Mutable Default)로 호출 간 상태 오염",
                            "prompt": f"`{file_path}` L{ln} 함수 `{node.name}`이 리스트/딕셔너리를 기본 인자로 사용해 이전 호출 데이터가 누적됩니다. 라인을 선택해 패치하세요.",
                            "options": [
                                f"def {node.name}(..., items=None): items = items or []",
                                f"def {node.name}(..., items=[]): items.clear()",
                                "# 파이썬 함수 호출마다 기본값이 새로 생성되므로 유지",
                            ],
                            "answer_idx": 0,
                            "why_it_matters": "Python 기본 인자는 함수 정의 시 1회만 평가되어, 여러 요청 간 데이터가 섞이는 심각한 버그를 만듭니다.",
                            "interviewer_question": f"{file_path} L{ln}의 `{node.name}` 함수에서 가변 기본 인자를 쓰면 동시 요청 시 어떤 문제가 생기나요?",
                            "defense_points": [
                                "기본값은 불변인 None으로 두고 함수 본문에서 새 객체(list/dict)를 초기화",
                                "동시성/상태 격리가 필요한 서버 핸들러에서는 공유 가변 상태를 엄격히 금지",
                            ],
                        }
                    )
                    break

    findings.sort(key=lambda x: x["priority"], reverse=True)
    return findings


def _gh_get_json(url: str) -> object:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "hotfix-tycoon-scanner/1.0"}
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def scan_public_github_repo(repo_input: str) -> RepoQuestionResponse:
    clean = repo_input.strip().removeprefix("https://github.com/").removeprefix("http://github.com/").strip("/")
    if not REPO_RE.match(clean):
        raise ValueError("공개 GitHub 레포는 'owner/repo' 형식으로 입력해 주세요.")

    repo_meta = _gh_get_json(f"https://api.github.com/repos/{clean}")
    branch = str(repo_meta.get("default_branch") or "main")
    tree_data = _gh_get_json(f"https://api.github.com/repos/{clean}/git/trees/{branch}?recursive=1")

    py_files = [
        item["path"]
        for item in tree_data.get("tree", [])
        if item.get("type") == "blob"
        and str(item.get("path", "")).endswith(".py")
        and "test" not in str(item.get("path", "")).lower()
        and int(item.get("size", 0)) < 40000
    ][:12]

    if not py_files:
        raise ValueError(f"`{clean}`에서 분석할 Python(.py) 소스 파일을 찾지 못했습니다.")

    best: dict | None = None
    best_source = ""

    for path in py_files:
        try:
            file_obj = _gh_get_json(f"https://api.github.com/repos/{clean}/contents/{path}?ref={branch}")
            raw_b64 = file_obj.get("content", "")
            src = base64.b64decode(raw_b64).decode("utf-8", errors="ignore")
        except Exception:
            continue

        hits = scan_python_source(src, path)
        if hits and (best is None or hits[0]["priority"] > best["priority"]):
            best = hits[0]
            best_source = src
            if best["priority"] >= 90:
                break

    if best is None:
        raise ValueError(
            f"`{clean}`의 상위 {len(py_files)}개 Python 파일에서 고정밀 결함 패턴이 발견되지 않았습니다. (코드가 깔끔합니다!)"
        )

    snippet, start_line, fix_in_snippet = _extract_snippet(best_source, best["line"])
    return RepoQuestionResponse(
        repo=clean,
        file_path=best["file_path"],
        line_number=best["line"],
        rule_id=best["rule_id"],
        title=best["title"],
        prompt=best["prompt"],
        code_lines=snippet,
        start_line=start_line,
        fix_line_in_snippet=fix_in_snippet,
        options=best["options"],
        answer_idx=best["answer_idx"],
        why_it_matters=best["why_it_matters"],
        interviewer_question=best["interviewer_question"],
        defense_points=best["defense_points"],
        source_url=f"https://github.com/{clean}/blob/{branch}/{best['file_path']}#L{best['line']}",
    )


if __name__ == "__main__":
    # Local precision self-check on our own backend/app Python files
    backend_app = Path(__file__).resolve().parent
    total_files = 0
    total_hits: list[dict] = []
    for p in sorted(backend_app.rglob("*.py")):
        total_files += 1
        hits = scan_python_source(p.read_text(encoding="utf-8"), str(p.relative_to(backend_app.parent)))
        total_hits.extend(hits)
    print(f"Scanned {total_files} local Python files -> found {len(total_hits)} high-precision defects:")
    for h in total_hits[:8]:
        print(f"  - [{h['rule_id']}] {h['file_path']}:L{h['line']} — {h['title']}")
