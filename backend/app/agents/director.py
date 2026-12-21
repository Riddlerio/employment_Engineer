from pydantic import BaseModel, Field


class DirectorRequest(BaseModel):
    tier: int = Field(ge=1, le=4, default=1)
    weak_concept_tags: dict[str, int] = Field(default_factory=dict)
    solved_ids: list[str] = Field(default_factory=list)


class DirectorResponse(BaseModel):
    focus_tag: str
    recommended_chapter: str
    boss_followup_question: str


TAG_TO_CHAPTER = {
    "langchain_pipeline": ("ch01_langchain", "LCEL 파이프라인에서 429 폭주 시 fallback과 retry 순서를 어떻게 설계하시겠습니까?"),
    "hybrid_rag": ("ch02_rag", "멀티테넌트 VectorDB에서 권한 누수와 검색 정확도 저하를 동시에 막는 설계는?"),
    "langgraph_routing": ("ch03_langgraph", "에이전트 그래프의 무한 루프를 감지하고 안전하게 종료하는 체크포인트 전략은?"),
    "qlora_serving": ("ch04_finetuning", "24GB VRAM 한계에서 LoRA Rank와 배치 크기를 어떻게 트레이드오프하시겠습니까?"),
}


def run_scenario_director(req: DirectorRequest) -> DirectorResponse:
    if req.weak_concept_tags:
        focus_tag = max(req.weak_concept_tags.items(), key=lambda kv: kv[1])[0]
    else:
        default_tags = ["langchain_pipeline", "hybrid_rag", "langgraph_routing", "qlora_serving"]
        focus_tag = default_tags[min(len(default_tags) - 1, req.tier - 1)]

    chapter, followup = TAG_TO_CHAPTER.get(
        focus_tag,
        ("ch01_langchain", "프로덕션 장애 복구 후 재발 방지를 위한 자동 검증 파이프라인을 어떻게 구축하시겠습니까?"),
    )
    return DirectorResponse(
        focus_tag=focus_tag,
        recommended_chapter=chapter,
        boss_followup_question=followup,
    )
