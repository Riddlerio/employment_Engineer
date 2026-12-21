from functools import lru_cache
from .schemas import ReviewRequest, ReviewResponse


@lru_cache(maxsize=512)
def _generate_cached_review(
    scenario_id: str,
    normalized_wrong_input: str,
    title: str,
    trace_fail: str,
    explanation: str,
) -> tuple[str, str, str]:
    """
    Mock 3-part senior AI engineer review (<= 300 tokens).
    Swap this function body with a real LLM call (Gemini/OpenAI/Anthropic) later
    without changing the FastAPI route or cache key contract.
    """
    short_trace = (trace_fail.splitlines()[0] if trace_fail else "런타임 예외 발생")[:120]
    cause = (
        f"입력하신 `{normalized_wrong_input[:80]}` 설정/패치가 `{scenario_id}` 장애 조건을 해소하지 못해 "
        f"`{short_trace}` 오류가 재발했습니다."
    )
    principle = (
        explanation
        if explanation
        else f"'{title or scenario_id}' 파이프라인에서는 출력 스키마·파라미터 경계값·재시도 가드레일을 명시적으로 보장해야 합니다."
    )
    practical_tip = (
        "실무에서는 PR 머지 전 스키마 단위 테스트와 스테이징 트래픽 리플레이로 "
        "경계값(temperature, top-k, tenant filter)을 자동 검증하는 체크리스트를 두세요."
    )
    return cause, principle, practical_tip


def get_senior_review(req: ReviewRequest) -> ReviewResponse:
    norm_input = req.user_wrong_input.strip()
    before_hits = _generate_cached_review.cache_info().hits

    cause, principle, practical_tip = _generate_cached_review(
        req.scenario_id.strip(),
        norm_input,
        req.title.strip(),
        req.trace_fail.strip(),
        req.explanation.strip(),
    )

    after_hits = _generate_cached_review.cache_info().hits
    return ReviewResponse(
        scenario_id=req.scenario_id,
        cause=cause,
        principle=principle,
        practical_tip=practical_tip,
        cached=after_hits > before_hits,
        provider="mock",
    )
