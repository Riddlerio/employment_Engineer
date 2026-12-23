import base64
import os
import re
import httpx
from pydantic import BaseModel, Field

REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class GitHubSnapshotRequest(BaseModel):
    repo: str = Field(description="owner/repo format, e.g. octocat/Hello-World")


class GitHubSnapshotResponse(BaseModel):
    repo: str
    latest_commit_sha: str
    latest_commit_message: str
    top_files: list[str]
    has_readme: bool
    has_tests: bool
    readme_excerpt: str
    summary: str


class GitHubVerifyRequest(BaseModel):
    repo: str
    previous_commit_sha: str = ""


class GitHubVerifyResponse(BaseModel):
    verified: bool
    latest_commit_sha: str
    reward_tokens: int
    message: str


def _gh_headers() -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "hotfix-tycoon-career-agent",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_github_snapshot(repo: str) -> GitHubSnapshotResponse:
    clean = repo.strip().removeprefix("https://github.com/").strip("/")
    if not REPO_RE.match(clean):
        raise ValueError("repo must be in 'owner/repo' format")

    headers = _gh_headers()
    base = f"https://api.github.com/repos/{clean}"

    with httpx.Client(timeout=10.0, headers=headers) as client:
        # 보안 게이트: 비공개(private) 레포는 토큰 권한과 무관하게 즉시 거절
        meta_res = client.get(base)
        meta_res.raise_for_status()
        if meta_res.json().get("private") is True:
            raise ValueError("비공개(private) 레포는 보안상 지원하지 않습니다.")

        commits_res = client.get(f"{base}/commits", params={"per_page": 1})
        commits_res.raise_for_status()
        commit_obj = (commits_res.json() or [{}])[0]
        sha = str(commit_obj.get("sha", ""))[:12]
        msg = str(commit_obj.get("commit", {}).get("message", "")).splitlines()[0][:120]

        tree_res = client.get(f"{base}/contents")
        top_files = (
            [str(item.get("name", "")) for item in tree_res.json()[:20]]
            if tree_res.status_code == 200 and isinstance(tree_res.json(), list)
            else []
        )

        readme_excerpt = ""
        readme_res = client.get(f"{base}/readme")
        if readme_res.status_code == 200:
            raw_b64 = readme_res.json().get("content", "")
            try:
                readme_excerpt = base64.b64decode(raw_b64).decode("utf-8", errors="ignore")[:800]
            except Exception:
                readme_excerpt = ""

    lower_files = {f.lower() for f in top_files}
    has_readme = any(f.startswith("readme") for f in lower_files) or bool(readme_excerpt)
    has_tests = any("test" in f or "spec" in f for f in lower_files)
    summary = (
        f"Repo `{clean}` @ `{sha}` ('{msg}') | "
        f"README={'OK' if has_readme else 'MISSING'}, Tests={'OK' if has_tests else 'MISSING'}, "
        f"Files={', '.join(top_files[:8])}"
    )

    return GitHubSnapshotResponse(
        repo=clean,
        latest_commit_sha=sha,
        latest_commit_message=msg,
        top_files=top_files,
        has_readme=has_readme,
        has_tests=has_tests,
        readme_excerpt=readme_excerpt,
        summary=summary,
    )


def verify_github_progress(req: GitHubVerifyRequest) -> GitHubVerifyResponse:
    snap = fetch_github_snapshot(req.repo)
    prev = req.previous_commit_sha.strip()

    if prev and snap.latest_commit_sha and snap.latest_commit_sha != prev:
        return GitHubVerifyResponse(
            verified=True,
            latest_commit_sha=snap.latest_commit_sha,
            reward_tokens=300,
            message=f"새 커밋 감지! ({prev[:7]} → {snap.latest_commit_sha[:7]}) 인증 배지 & +₩300 지급!",
        )

    if not prev and snap.has_readme:
        return GitHubVerifyResponse(
            verified=True,
            latest_commit_sha=snap.latest_commit_sha,
            reward_tokens=150,
            message=f"초기 스냅샷 연동 완료 (`{snap.latest_commit_sha[:7]}`). 다음 커밋 후 재검증 시 +₩300!",
        )

    return GitHubVerifyResponse(
        verified=False,
        latest_commit_sha=snap.latest_commit_sha,
        reward_tokens=0,
        message="아직 새로운 커밋이 감지되지 않았습니다. 보완 미션 커밋 후 다시 눌러주세요.",
    )
