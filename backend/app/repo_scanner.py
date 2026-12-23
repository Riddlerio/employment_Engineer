"""
1단계 안전한 최소판 백엔드 엔진: 공개 Python 레포 AST 핵심 함수 설명 연습기.

핵심 원칙:
  1) 보안 우선: private 레포는 즉시 거절하고, 비밀 키 문자열은 완전 마스킹 후 폐기 안내만 제공 (문제 출제 금지)
  2) 주 기능 = 내 함수 설명하기: __init__.py/테스트 제외, 클래스 메서드 포함 분기·외부호출이 있는 핵심 함수 선별
  3) 인출 훈련 우선: 답을 보기 전에 함수 코드만 보여주고, 제출 후 확인 항목(입력·반환·실패 동작·공식 문서 1개)과 비교
  4) 자동 수정 패치 및 "검증됨" 문구 비활성화: 참고 예시만 제공
"""

import ast
import base64
import json
import os
import re
import time
import urllib.request
from collections import OrderedDict
from pathlib import Path
from pydantic import BaseModel, Field

# ── 상수 및 보안 정규식 ──────────────────────────────────────────────────────
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")

# 주요 서비스 API 키/토큰 패턴 (탐지 시 마스킹 처리 + 즉시 폐기 안내)
SECRET_RE = re.compile(
    r"(sk-proj-[A-Za-z0-9_-]{16,}"
    r"|sk-ant-[A-Za-z0-9_-]{16,}"
    r"|sk-[A-Za-z0-9]{16,}"
    r"|github_pat_[A-Za-z0-9_]{20,}"
    r"|ghp_[A-Za-z0-9]{20,}"
    r"|sb_secret_[A-Za-z0-9_-]{12,}"
    r"|AIza[0-9A-Za-z_-]{20,})"
)

REQUESTS_HTTP_METHODS = {"get", "post", "put", "delete", "patch", "request"}

# 메모리 폭주 방지용 상한 제한 캐시 (최대 128건, 10분 TTL)
_CACHE_TTL_SEC = 600
_CACHE_MAX_SIZE = 128
_REPO_CACHE: OrderedDict[str, tuple[float, list[dict], list[str], str]] = OrderedDict()

# 주제별 직접 선별한 공식 문서 1개 매핑 (외부 크롤링/단어 세기 제거)
OFFICIAL_DOC_LINKS: dict[str, tuple[str, str]] = {
    "requests_missing_timeout": (
        "Requests 공식 문서 — Timeouts",
        "https://requests.readthedocs.io/en/latest/user/quickstart/#timeouts",
    ),
    "bare_except": (
        "Python 공식 문서 — Errors and Exceptions",
        "https://docs.python.org/3/tutorial/errors.html#handling-exceptions",
    ),
    "mutable_default_arg": (
        "Python 공식 문서 — Default Argument Values",
        "https://docs.python.org/3/tutorial/controlflow.html#default-argument-values",
    ),
    "function_explanation": (
        "Python 공식 문서 — Defining Functions",
        "https://docs.python.org/3/tutorial/controlflow.html#defining-functions",
    ),
}


# ── API 요청/응답 스키마 ─────────────────────────────────────────────────────
class RepoQuestionRequest(BaseModel):
    repo: str = Field(description="공개 GitHub 레포 ('owner/repo' 또는 전체 URL)")
    exclude_ids: list[str] = Field(
        default_factory=list,
        description="이미 연습한 함수 ID('file_path:func_name') 목록 (다음 함수 선택용)",
    )


class OfficialDocRef(BaseModel):
    title: str
    url: str


class InterviewWatchpoint(BaseModel):
    """제출 후에만 공개되는 '면접에서 물어볼 만한 지점' (단정적 결함 표현 지양)."""

    topic: str
    summary: str
    reference_example: str


class RepoQuestionResponse(BaseModel):
    repo: str
    commit_sha: str
    function_id: str  # "file_path:func_name"
    function_name: str
    file_path: str
    start_line: int
    end_line: int
    source_url: str
    # 제출 전 화면용 (줄 번호·결함 이름 없이 순수 코드 + 서술형 질문만 표시)
    code_lines: list[str]
    question_prompt: str
    # 제출 후 비교용 (AST에서 직접 추출한 확인 항목 + 선택적 면접 지점 + 공식 문서 1개)
    checklist_items: list[str]
    follow_up_question: str
    watchpoint: InterviewWatchpoint | None = None
    official_doc: OfficialDocRef
    secret_warnings: list[str] = Field(default_factory=list)
    has_more_functions: bool = False


# ── 1. 시크릿 탐지 및 마스킹 (절대 원문 노출 금지) ────────────────────────────
def find_and_redact_secrets(source: str, file_path: str) -> tuple[str, list[str]]:
    """
    소스 코드에서 주요 시크릿 패턴을 찾아 원문을 '***REDACTED***'로 치환한다.
    비밀 키는 문제로 출제하지 않고 즉시 폐기 안내 경고만 반환한다.
    """
    warnings: list[str] = []
    redacted_lines: list[str] = []

    for lineno, line in enumerate(source.splitlines(), start=1):
        if SECRET_RE.search(line):
            warnings.append(
                f"{file_path}:L{lineno}에서 API 키/토큰 패턴이 감지되었습니다. 노출된 키는 즉시 폐기(Rotate)하세요."
            )
            redacted_lines.append(SECRET_RE.sub("***REDACTED***", line))
        else:
            redacted_lines.append(line)

    return "\n".join(redacted_lines), warnings


# ── 2. 보수적 '면접에서 물어볼 만한 지점' 탐지 (오탐 최소화) ──────────────────
def _detect_watchpoint(
    func_node: ast.FunctionDef | ast.AsyncFunctionDef,
) -> tuple[str, InterviewWatchpoint | None]:
    """
    함수 본문 안에서 오탐 가능성이 낮은 3가지 지점만 보수적으로 확인한다.
    - requests.<method>(...) 호출에 timeout 누락 (httpx 및 .json().get() 체인은 제외)
    - bare except: (구체적 예외인 except FileNotFoundError: pass 등은 제외)
    - 가변 기본 인자 (list/dict/set)
    """
    # 1) 가변 기본 인자 확인
    for default in func_node.args.defaults:
        if isinstance(default, (ast.List, ast.Dict, ast.Set)):
            return (
                "mutable_default_arg",
                InterviewWatchpoint(
                    topic="가변 기본 인자 사용 지점",
                    summary="리스트/딕셔너리를 기본 인자로 두면 함수 호출 간 데이터가 공유될 수 있어 면접에서 자주 질문합니다.",
                    reference_example=(
                        "# 참고 예시 (기본값은 None으로 두고 내부에서 새 객체 생성)\n"
                        f"def {func_node.name}(..., items=None):\n"
                        "    items = [] if items is None else list(items)"
                    ),
                ),
            )

    # 2) requests.<http_method>(...) 직접 호출에 timeout 누락 확인
    for node in ast.walk(func_node):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            # 정확히 requests.get(...) 형태만 검사하여 .json().get("k") 및 httpx 오탐 차단
            if (
                isinstance(node.func.value, ast.Name)
                and node.func.value.id == "requests"
                and node.func.attr in REQUESTS_HTTP_METHODS
            ):
                has_timeout = any(kw.arg == "timeout" for kw in node.keywords)
                if not has_timeout:
                    return (
                        "requests_missing_timeout",
                        InterviewWatchpoint(
                            topic="외부 HTTP 호출 제한 시간(timeout) 확인 지점",
                            summary="requests 호출에 timeout이 없으면 외부 서버 무응답 시 요청이 오래 묶일 수 있습니다.",
                            reference_example=(
                                "# 참고 예시 (connect/read 제한 시간 명시)\n"
                                "resp = requests.get(url, timeout=10.0)"
                            ),
                        ),
                    )

        # 3) 예외 타입이 없는 bare except: 확인 (의도적 FileNotFoundError 등은 제외)
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            return (
                "bare_except",
                InterviewWatchpoint(
                    topic="예외 타입이 비어 있는 bare except 지점",
                    summary="예외 타입을 지정하지 않으면 예상치 못한 오류나 종료 신호까지 함께 잡혀 원인 추적이 어려워집니다.",
                    reference_example=(
                        "# 참고 예시 (예상 가능한 구체 예외만 잡고 로그 남기기)\n"
                        "except ValueError as exc:\n"
                        "    logger.warning('invalid input: %s', exc)"
                    ),
                ),
            )

    return "function_explanation", None


# ── 3. Python AST 핵심 함수 선별기 (클래스 메서드 포함) ───────────────────────
def extract_candidate_functions(source: str, file_path: str) -> list[dict]:
    """
    단일 Python 파일에서 설명 연습에 적합한 함수/메서드 후보를 추출하고 중요도순으로 정렬한다.
    - 최상위 함수와 클래스 내부 메서드를 모두 포함 (던더 __init__ 등 제외)
    - 본문이 4줄 이상이고 분기(if/for/try) 또는 외부 호출이 있는 함수를 우선 선별
    """
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []

    lines = source.splitlines()
    candidates: list[dict] = []

    def _inspect_func(
        node: ast.FunctionDef | ast.AsyncFunctionDef,
        qual_name: str,
    ) -> None:
        if node.name.startswith("__") and node.name.endswith("__"):
            return
        start_ln = node.lineno
        end_ln = getattr(node, "end_lineno", start_ln) or start_ln
        line_count = end_ln - start_ln + 1
        if line_count < 3 or line_count > 65:
            return

        # AST로 함수 특성(분기, 예외 처리, 외부 호출, 반환 여부) 추출
        has_branch = any(isinstance(n, (ast.If, ast.For, ast.AsyncFor, ast.While)) for n in ast.walk(node))
        has_try = any(isinstance(n, ast.Try) for n in ast.walk(node))
        returns_value = any(isinstance(n, ast.Return) and n.value is not None for n in ast.walk(node))
        calls = [n for n in ast.walk(node) if isinstance(n, ast.Call)]

        # 중요도 점수: 분기·예외·외부 호출이 있고 적당한 길이인 함수 우선
        score = min(line_count, 30)
        if has_branch:
            score += 15
        if has_try:
            score += 12
        if len(calls) >= 2:
            score += 10

        arg_names = [a.arg for a in node.args.args if a.arg not in ("self", "cls")]
        doc_key, watchpoint = _detect_watchpoint(node)
        if watchpoint is not None:
            score += 8

        # 제출 후 사용자가 자기 답과 비교할 AST 기반 사실 확인 항목
        checklist = [
            f"입력 인자: {', '.join(arg_names) if arg_names else '없음 (내부 상태/설정 참조)'}",
            f"반환 동작: {'값을 반환(return)함' if returns_value else '반환값 없이 상태 변경/부수효과 수행'}",
            f"제어 흐름: {'조건/반복 분기가 있음' if has_branch else '단일 순차 흐름'}, "
            f"{'예외 처리(try/except)가 포함됨' if has_try else '함수 내부에 try/except 없음 (호출부로 예외 전파)'}",
        ]
        if watchpoint is not None:
            checklist.append(f"추가 확인 지점: {watchpoint.topic}")

        doc_title, doc_url = OFFICIAL_DOC_LINKS[doc_key]
        snippet_lines = lines[start_ln - 1 : end_ln]

        candidates.append(
            {
                "score": score,
                "function_id": f"{file_path}:{qual_name}",
                "function_name": qual_name,
                "file_path": file_path,
                "start_line": start_ln,
                "end_line": end_ln,
                "code_lines": snippet_lines,
                "question_prompt": (
                    f"`{qual_name}` 함수는 무엇을 입력받아 무엇을 돌려주나요? "
                    "그리고 예상치 못한 입력이나 외부 오류가 나면 어떻게 동작하는지 내 말로 1~3문장으로 설명해 보세요."
                ),
                "checklist_items": checklist,
                "follow_up_question": (
                    f"`{qual_name}`에서 입력이 비어 있거나 외부 호출이 실패하면 현재 코드 기준 어떤 결과가 나오나요? "
                    "부족한 부분이 있다면 어떻게 보완하겠다고 사실대로 설명해 보세요."
                ),
                "watchpoint": watchpoint.model_dump() if watchpoint else None,
                "official_doc": {"title": doc_title, "url": doc_url},
            }
        )

    for top in tree.body:
        if isinstance(top, (ast.FunctionDef, ast.AsyncFunctionDef)):
            _inspect_func(top, top.name)
        elif isinstance(top, ast.ClassDef):
            for item in top.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    _inspect_func(item, f"{top.name}.{item.name}")

    candidates.sort(key=lambda c: c["score"], reverse=True)
    return candidates


# ── 4. GitHub 공개 레포 수집 + 보안 게이트 + 상한 캐시 ────────────────────────
def _gh_get_json(url: str, timeout: float = 6.0) -> object:
    """GitHub Public API 호출 헬퍼 (공개 레포 읽기 전용 토큰 사용 권장)."""
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "hotfix-tycoon-stage1/1.0",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _put_cache(key: str, val: tuple[float, list[dict], list[str], str]) -> None:
    """최대 128건 LRU 상한을 유지하며 캐시에 저장한다."""
    if key in _REPO_CACHE:
        _REPO_CACHE.move_to_end(key)
    _REPO_CACHE[key] = val
    while len(_REPO_CACHE) > _CACHE_MAX_SIZE:
        _REPO_CACHE.popitem(last=False)


def _is_target_python_file(item: dict) -> bool:
    """__init__.py, 테스트 파일, 지나치게 큰 파일을 제외한 분석 대상 .py 파일만 선별한다."""
    if item.get("type") != "blob":
        return False
    path = str(item.get("path", ""))
    lower = path.lower()
    if not lower.endswith(".py"):
        return False
    if lower.endswith("__init__.py"):
        return False
    if any(skip in lower for skip in ("test_", "_test.py", "/tests/", "tests/", "migrations/", "venv/")):
        return False
    return 0 < int(item.get("size", 0)) < 40000


def scan_public_github_repo(repo_input: str, exclude_ids: list[str] | None = None) -> RepoQuestionResponse:
    """
    공개 Python GitHub 레포를 분석해 핵심 함수 설명 1문항을 반환한다.
    - private 레포는 즉시 차단
    - 전체 분석 시간 8초 상한 적용
    """
    clean = repo_input.strip().removeprefix("https://github.com/").removeprefix("http://github.com/").strip("/")
    if not REPO_RE.match(clean):
        raise ValueError("공개 GitHub 레포는 'owner/repo' 형식으로 입력해 주세요.")

    now = time.time()
    cached = _REPO_CACHE.get(clean)
    if cached and (now - cached[0]) < _CACHE_TTL_SEC:
        _REPO_CACHE.move_to_end(clean)
        _, candidates, secret_warnings, commit_sha = cached
    else:
        deadline = now + 7.5  # 전체 요청 8초 내 완료 목표
        repo_meta = _gh_get_json(f"https://api.github.com/repos/{clean}")
        if not isinstance(repo_meta, dict):
            raise ValueError("레포 정보를 읽을 수 없습니다.")

        # 보안 게이트: 비공개 레포는 토큰 권한과 무관하게 즉시 거절
        if repo_meta.get("private") is True:
            raise ValueError("비공개(private) 레포는 보안상 지원하지 않습니다. 공개 레포만 입력해 주세요.")

        branch = str(repo_meta.get("default_branch") or "main")
        tree_data = _gh_get_json(f"https://api.github.com/repos/{clean}/git/trees/{branch}?recursive=1")
        commit_sha = str(tree_data.get("sha") or branch) if isinstance(tree_data, dict) else branch

        py_files = [
            item["path"]
            for item in (tree_data.get("tree", []) if isinstance(tree_data, dict) else [])
            if _is_target_python_file(item)
        ][:15]

        if not py_files:
            raise ValueError(f"`{clean}`에서 분석할 Python(.py) 소스 파일을 찾지 못했습니다.")

        candidates = []
        secret_warnings = []

        for path in py_files:
            if time.time() >= deadline and candidates:
                break
            try:
                file_obj = _gh_get_json(
                    f"https://api.github.com/repos/{clean}/contents/{path}?ref={commit_sha}",
                    timeout=4.0,
                )
                raw_src = base64.b64decode(file_obj.get("content", "")).decode("utf-8", errors="ignore")
            except Exception:
                continue

            # 시크릿 마스킹 후 AST 함수 선별 (원본 키는 캐시/응답 어디에도 남지 않음)
            safe_src, warnings = find_and_redact_secrets(raw_src, path)
            secret_warnings.extend(warnings)
            candidates.extend(extract_candidate_functions(safe_src, path))

        if not candidates:
            raise ValueError(f"`{clean}`에서 설명 연습할 만한 Python 함수를 찾지 못했습니다.")

        candidates.sort(key=lambda c: c["score"], reverse=True)
        _put_cache(clean, (now, candidates, secret_warnings, commit_sha))

    excluded = set(exclude_ids or [])
    remaining = [c for c in candidates if c["function_id"] not in excluded]
    chosen = remaining[0] if remaining else candidates[0]
    has_more = len(remaining) > 1

    return RepoQuestionResponse(
        repo=clean,
        commit_sha=commit_sha[:12],
        function_id=chosen["function_id"],
        function_name=chosen["function_name"],
        file_path=chosen["file_path"],
        start_line=chosen["start_line"],
        end_line=chosen["end_line"],
        source_url=(
            f"https://github.com/{clean}/blob/{commit_sha}/{chosen['file_path']}"
            f"#L{chosen['start_line']}-L{chosen['end_line']}"
        ),
        code_lines=chosen["code_lines"],
        question_prompt=chosen["question_prompt"],
        checklist_items=chosen["checklist_items"],
        follow_up_question=chosen["follow_up_question"],
        watchpoint=InterviewWatchpoint(**chosen["watchpoint"]) if chosen["watchpoint"] else None,
        official_doc=OfficialDocRef(**chosen["official_doc"]),
        secret_warnings=secret_warnings,
        has_more_functions=has_more,
    )


if __name__ == "__main__":
    backend_app = Path(__file__).resolve().parent
    total_files = 0
    total_funcs = 0
    for p in sorted(backend_app.rglob("*.py")):
        if p.name == "__init__.py":
            continue
        total_files += 1
        safe_src, _ = find_and_redact_secrets(p.read_text(encoding="utf-8"), str(p.relative_to(backend_app.parent)))
        total_funcs += len(extract_candidate_functions(safe_src, str(p.relative_to(backend_app.parent))))
    print(f"Scanned {total_files} local Python files -> extracted {total_funcs} explainable functions/methods.")
