from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str = "ok"


class ReviewRequest(BaseModel):
    scenario_id: str = Field(min_length=3, max_length=64)
    title: str = Field(default="", max_length=120)
    user_wrong_input: str = Field(min_length=1, max_length=500)
    trace_fail: str = Field(default="", max_length=1000)
    explanation: str = Field(default="", max_length=1000)


class ReviewResponse(BaseModel):
    scenario_id: str
    cause: str = Field(description="원인")
    principle: str = Field(description="원리")
    practical_tip: str = Field(description="실무 팁")
    cached: bool = False
    provider: str = "mock"


class LeaderboardSubmitRequest(BaseModel):
    user_key: str = Field(min_length=4, max_length=64)
    nickname: str = Field(min_length=1, max_length=20)
    tier: int = Field(ge=1, le=4)
    solved_count: int = Field(ge=0, le=10000)
    accuracy: float = Field(ge=0.0, le=100.0)
    boss_clear_ms: int = Field(ge=1, le=300000)
    play_time_sec: int = Field(ge=0, le=10_000_000)


class LeaderboardSubmitResponse(BaseModel):
    accepted: bool
    message: str
    updated: bool = False
