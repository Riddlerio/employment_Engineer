from functools import lru_cache
from pydantic import BaseModel, Field
from ..providers import get_llm_provider


class MiniCheckOX(BaseModel):
    question: str
    answer: bool  # True = O, False = X
    explanation: str


class CoachResponse(BaseModel):
    socratic_hint: str
    why_wrong: str
    concept_tag: str
    mini_check_ox: MiniCheckOX
    provider: str = "mock"
    cached: bool = False


class CoachRequest(BaseModel):
    scenario_id: str = Field(min_length=3, max_length=64)
    title: str = Field(default="", max_length=120)
    user_wrong_input: str = Field(min_length=1, max_length=500)
    trace_fail: str = Field(default="", max_length=1000)
    explanation: str = Field(default="", max_length=1000)


COACH_SYSTEM_PROMPT = (
    "You are a Socratic Senior AI Engineer coach. NEVER spoil the direct answer code or exact number. "
    "Return strictly valid JSON matching: "
    '{"socratic_hint": str, "why_wrong": str, "concept_tag": str, '
    '"mini_check_ox": {"question": str, "answer": bool, "explanation": str}}.'
)


def _infer_concept_tag(scenario_id: str) -> str:
    if scenario_id.startswith("lc_"):
        return "langchain_pipeline"
    if scenario_id.startswith("rag_"):
        return "hybrid_rag"
    if scenario_id.startswith("lg_"):
        return "langgraph_routing"
    if scenario_id.startswith("ft_"):
        return "qlora_serving"
    return "ai_production_ops"


@lru_cache(maxsize=512)
def _run_coach_cached(
    scenario_id: str,
    wrong_input: str,
    title: str,
    trace_fail: str,
    explanation: str,
) -> dict:
    provider = get_llm_provider()
    user_prompt = (
        f"Scenario: {scenario_id} ({title})\n"
        f"User wrong input: {wrong_input}\n"
        f"Traceback: {trace_fail[:250]}\n"
        f"Reference principle (do not spoil exact fix): {explanation[:250]}"
    )

    llm_out = provider.generate_json(COACH_SYSTEM_PROMPT, user_prompt, CoachResponse)
    if llm_out is not None:
        data = llm_out.model_dump()
        data["provider"] = provider.name
        return data

    tag = _infer_concept_tag(scenario_id)
    short_trace = (trace_fail.splitlines()[0] if trace_fail else "런타임 예외")[:100]
    return {
        "socratic_hint": f"'{short_trace}' 로그가 어떤 경계 조건(스키마·필터·임계값)을 위반했는지 먼저 추적해 보세요.",
        "why_wrong": f"선택하신 `{wrong_input[:70]}` 입력은 장애의 근본 원인을 우회하지 못해 동일 예외가 재발합니다.",
        "concept_tag": tag,
        "mini_check_ox": {
            "question": f"[{tag}] 프로덕션 AI 파이프라인에서는 출력 스키마·경계값 검증을 런타임 가드로 강제해야 한다.",
            "answer": True,
            "explanation": "네! 스키마·경계값·타임아웃 가드레일이 있어야 장애 전파를 막을 수 있습니다.",
        },
        "provider": "mock",
    }


def run_socratic_coach(req: CoachRequest) -> CoachResponse:
    before_hits = _run_coach_cached.cache_info().hits
    data = _run_coach_cached(
        req.scenario_id.strip(),
        req.user_wrong_input.strip(),
        req.title.strip(),
        req.trace_fail.strip(),
        req.explanation.strip(),
    )
    after_hits = _run_coach_cached.cache_info().hits
    return CoachResponse(**data, cached=after_hits > before_hits)
