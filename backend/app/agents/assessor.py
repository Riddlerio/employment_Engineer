import json
from pathlib import Path
from pydantic import BaseModel, Field

RUBRIC_PATH = Path(__file__).resolve().parents[3] / "data-pipeline" / "chapters" / "rubric.json"


class DecisionVectorIn(BaseModel):
    reliability: float = Field(ge=0, default=20)
    latency: float = Field(ge=0, default=20)
    cost: float = Field(ge=0, default=20)
    accuracy: float = Field(ge=0, default=20)
    velocity: float = Field(ge=0, default=20)


class ArchetypeScore(BaseModel):
    id: str
    name: str
    score: int


class AssessResponse(BaseModel):
    top_archetype: ArchetypeScore
    rankings: list[ArchetypeScore]
    diagnosis: str


def _load_rubric() -> list[dict]:
    if not RUBRIC_PATH.exists():
        return []
    return json.loads(RUBRIC_PATH.read_text(encoding="utf-8"))


def run_competency_assessor(vector: DecisionVectorIn) -> AssessResponse:
    rubric = _load_rubric()
    total = vector.reliability + vector.latency + vector.cost + vector.accuracy + vector.velocity
    avg = max(1.0, total / 5.0)
    scale = max(10.0, avg)
    norm_axis = lambda v: min(99.0, max(10.0, 50.0 + ((v - avg) / scale) * 45.0))
    norm = {
        "reliability": norm_axis(vector.reliability),
        "latency": norm_axis(vector.latency),
        "cost": norm_axis(vector.cost),
        "accuracy": norm_axis(vector.accuracy),
        "velocity": norm_axis(vector.velocity),
    }

    scored: list[ArchetypeScore] = []
    for item in rubric:
        w = item["weights"]
        dot = sum(norm[k] * float(w.get(k, 0.0)) for k in norm)
        scored.append(
            ArchetypeScore(
                id=item["id"],
                name=item["name"],
                score=min(99, max(10, round(dot))),
            )
        )

    scored.sort(key=lambda s: s.score, reverse=True)
    top = scored[0] if scored else ArchetypeScore(id="ai_startup_fast", name="AI 스타트업형", score=75)
    diagnosis = f"현재 의사결정 성향은 '{top.name}'({top.score}%)에 가장 최적화되어 있습니다."
    return AssessResponse(top_archetype=top, rankings=scored, diagnosis=diagnosis)
