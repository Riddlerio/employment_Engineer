from pydantic import BaseModel, Field


class ArchitectRequest(BaseModel):
    target_jd: str = Field(min_length=5, max_length=3000)
    top_archetype: str = Field(default="AI 스타트업형")
    weak_concept_tags: dict[str, int] = Field(default_factory=dict)
    github_repo: str = Field(default="")
    github_snapshot_summary: str = Field(default="")


class ArchitectResponse(BaseModel):
    markdown_plan: str
    missions: list[str]


def run_career_architect(req: ArchitectRequest) -> ArchitectResponse:
    weak_list = sorted(req.weak_concept_tags.items(), key=lambda kv: kv[1], reverse=True)
    weak_summary = ", ".join(f"`{k}`({v}회)" for k, v in weak_list[:3]) or "기록된 취약 태그 없음"
    repo_label = req.github_repo or "(GitHub 레포 미지정)"

    missions = [
        "README.md에 장애 재현 시나리오 및 정량 지표(Latency/정확도/비용) 섹션 추가",
        f"취약 영역({weak_summary})에 대한 단위 테스트 및 Pydantic/Zod 입력 가드 커밋",
        "목표 JD 핵심 키워드와 연결되는 아키텍처 다이어그램(Mermaid) 및 트레이드오프 회고 작성",
    ]

    md = "\n".join(
        [
            "# GitHub_Action_Plan.md — 실무 보완 체크리스트 & STAR 템플릿",
            "",
            f"- **목표 기업 성향:** {req.top_archetype}",
            f"- **분석 대상 레포:** `{repo_label}`",
            f"- **게임 텔레메트리 취약 태그:** {weak_summary}",
            "",
            "## 1. 내 실제 GitHub 레포 보완 미션",
            *[f"- [ ] {m}" for m in missions],
            "",
            "## 2. GitHub 스냅샷 요약",
            req.github_snapshot_summary or "_스냅샷 미연동: `[🔄 내 GitHub 재검증]`으로 레포를 연결하세요._",
            "",
            "## 3. 면접용 빈칸 STAR 템플릿 (직접 수치 기입)",
            "- **Situation:** [서비스/프로젝트명]에서 [발생한 장애/병목]으로 인해 [지표 악화 수치] 발생",
            "- **Task:** [목표 SLA / 정확도 / 비용 제약 조건] 내에 근본 원인 해결 필요",
            "- **Action:** [적용한 RAG/QLoRA/LangGraph/가드레일 기술]을 도입하고 CI 자동 검증 구축",
            "- **Result:** [지표 개선 전 → 후 수치] 달성 (예: JSON 준수율 ___% → ___%, P99 ___ms 단축)",
        ]
    )
    return ArchitectResponse(markdown_plan=md, missions=missions)
