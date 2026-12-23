import os
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from .agents.agentic_rag import (
    AgenticDiagnosisRequest,
    AgenticDiagnosisResponse,
    run_agentic_rag_diagnosis,
)
from .agents.architect import ArchitectRequest, ArchitectResponse, run_career_architect
from .agents.assessor import AssessResponse, DecisionVectorIn, run_competency_assessor
from .agents.coach import CoachRequest, CoachResponse, run_socratic_coach
from .agents.director import DirectorRequest, DirectorResponse, run_scenario_director
from .agents.graph import run_career_pipeline
from .github_analyzer import (
    GitHubSnapshotRequest,
    GitHubSnapshotResponse,
    GitHubVerifyRequest,
    GitHubVerifyResponse,
    fetch_github_snapshot,
    verify_github_progress,
)
from .leaderboard import upsert_leaderboard_entry
from .repo_scanner import (
    RepoQuestionRequest,
    RepoQuestionResponse,
    scan_public_github_repo,
)
from .reviewer import get_senior_review
from .schemas import (
    HealthResponse,
    LeaderboardSubmitRequest,
    LeaderboardSubmitResponse,
    ReviewRequest,
    ReviewResponse,
)

load_dotenv()

limiter = Limiter(key_func=get_remote_address)

app = FastAPI(
    title="HOTFIX TYCOON API",
    version="0.5.0",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,capacitor://localhost,http://localhost",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok")


@app.post("/api/review", response_model=ReviewResponse)
@limiter.limit("10/day")
async def post_review(request: Request, body: ReviewRequest) -> ReviewResponse:
    _ = request  # required by slowapi decorator
    return get_senior_review(body)


@app.post("/api/leaderboard/submit", response_model=LeaderboardSubmitResponse)
@limiter.limit("30/hour")
async def post_leaderboard_submit(
    request: Request, body: LeaderboardSubmitRequest
) -> LeaderboardSubmitResponse:
    _ = request
    return upsert_leaderboard_entry(body)


@app.post("/api/coach", response_model=CoachResponse)
@limiter.limit("10/day")
async def post_coach(request: Request, body: CoachRequest) -> CoachResponse:
    _ = request
    return run_socratic_coach(body)


@app.post("/api/assess", response_model=AssessResponse)
async def post_assess(body: DecisionVectorIn) -> AssessResponse:
    return run_competency_assessor(body)


@app.post("/api/director/next", response_model=DirectorResponse)
async def post_director_next(body: DirectorRequest) -> DirectorResponse:
    return run_scenario_director(body)


@app.post("/api/architect/plan", response_model=ArchitectResponse)
@limiter.limit("10/day")
async def post_architect_plan(request: Request, body: ArchitectRequest) -> ArchitectResponse:
    _ = request
    return run_career_architect(body)


@app.post("/api/agents/career-snapshot")
async def post_career_snapshot(body: dict) -> dict:
    return run_career_pipeline(body)


@app.post("/api/agentic-rag/diagnose", response_model=AgenticDiagnosisResponse)
@limiter.limit("15/day")
async def post_agentic_rag_diagnose(
    request: Request, body: AgenticDiagnosisRequest
) -> AgenticDiagnosisResponse:
    _ = request
    return run_agentic_rag_diagnosis(body)


@app.post("/api/github/snapshot", response_model=GitHubSnapshotResponse)
@limiter.limit("20/hour")
async def post_github_snapshot(
    request: Request, body: GitHubSnapshotRequest
) -> GitHubSnapshotResponse:
    _ = request
    try:
        return fetch_github_snapshot(body.repo)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/github/verify", response_model=GitHubVerifyResponse)
@limiter.limit("20/hour")
async def post_github_verify(
    request: Request, body: GitHubVerifyRequest
) -> GitHubVerifyResponse:
    _ = request
    try:
        return verify_github_progress(body)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repo/first-question", response_model=RepoQuestionResponse)
@limiter.limit("20/hour")
def post_repo_first_question(
    request: Request, body: RepoQuestionRequest
) -> RepoQuestionResponse:
    """동기 def 라우트: 블로킹 GitHub HTTP 호출을 스레드풀에서 실행해 이벤트 루프 정지를 막는다."""
    _ = request
    try:
        return scan_public_github_repo(body.repo, exclude_ids=body.exclude_ids)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
