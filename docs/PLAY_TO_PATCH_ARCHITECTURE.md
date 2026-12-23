# 《HOTFIX TYCOON: Play-to-Patch》 최종 설계 및 아키텍처 문서

> **핵심 정의:** 바이브코딩으로 레포를 만들었지만 면접에서 설명하지 못하는 취준생을 위해, **프롬프트 입력 0자 + 30초 게임(`내 레포 1문항` · `1분 PR 스와이프`)**으로 내가 모르는 결함만 찾아내고 **1클릭 수정 코드 · 한국어 이해 주석 · 면접 방어 노트**를 바로 뽑아주는 실무 리허설 앱.

---

## 1. 왜 이 구조인가? (클라우드 AI 에이전트와의 차별점)

- **클라우드 AI 에이전트가 더 잘하는 영역(포기):** 매일 아침 레포 전체를 길게 리뷰해 주는 튜터 기능 → 안 읽고 닫거나 ChatGPT/Copilot에 밀림.
- **이 앱만 줄 수 있는 영역(집중):**
  1. **Active Recall (인출 훈련):** 설명을 눈으로 읽는 대신 30초 만에 내 코드 결함을 직접 찍고, PR을 `Approve / Reject`로 판단해 뇌에 각인.
  2. **세팅 0초 + 1클릭 실질 산출물:** 프롬프트를 길게 쓰지 않아도 게임에서 틀린 구간에 바로 **검증된 수정 코드 · 한국어 주석 · 면접 치트시트**를 생성.

---

## 2. 현실적인 문제 6가지 & 아키텍처 수정안

| # | 현실적 문제 | 아키텍처 수정안 (반영 완료 / 설계) |
| :--- | :--- | :--- |
| **1** | **자동 수정 코드의 문법 에러 위험** (멀티라인 호출 치환 시 깨짐) | AST 기반 패치 생성 직후 **`ast.parse()` 문법 검증 게이트** 통과 시에만 검증 패치로 반환 (실패 시 안전 주석 폴백) |
| **2** | **결함 0건 레포에서 빈 화면 이탈** | **2단계 스캔 폴백:** 4종 결함 0건 시 AST로 핵심 함수 1개를 뽑아 **이해 확인 퀴즈 + 한국어 주석**으로 자동 전환 |
| **3** | **GitHub 비인증 API 시간당 60회 제한** | 백엔드 `GITHUB_TOKEN`(시간당 5,000회) + **10분 메모리 캐시** + 핵심 `.py` 최대 15파일 선별 조회 |
| **4** | **LLM 응답 지연(5~15초)으로 게임 리듬 파괴** | **2-Tier 생성 분리:** Tier 1(즉시, LLM 0회) AST 패치·주석·근거 링크 반환 / Tier 2(온디맨드) 버튼 클릭 시만 로컬 LLM 호출 |
| **5** | **PR 스와이프 콘텐츠 고갈** | 초기 시드 카드(정상/결함 쌍) + 월간 `data-pipeline`에서 `ast.parse()` 검증된 오픈소스 버그 픽스 카드 지속 공급 |
| **6** | **GitHub 쓰기 권한 공포 & 기기 미동기화** | **점진적 권한:** 1단계 로그인 없이 `코드 복사 + localStorage` → 2단계 필요 시에만 GitHub OAuth 새 브랜치 PR (main 직접 push 금지) |

---

## 3. 최종 전체 시스템 아키텍처

```mermaid
flowchart TB
    subgraph Client["1. Frontend (React 18 · TS · Vite · Capacitor)"]
        U["사용자 (로그인 0초 진입)"]
        RFD["RepoFirstDrill: 내 레포 1문항 (결함 찾기 / 이해 퀴즈)"]
        PATCH_UI["1클릭 산출물: 수정 코드 복사 · 한국어 주석 복사 · 면접 노트 저장"]
        SWIPE["PrSwipeDrill: 데일리 1분 PR 스와이프 (Approve / Reject · 이모지 공유)"]
        LOCAL[("localStorage: Streak · 누적 면접 치트시트")]

        U --> RFD --> PATCH_UI
        PATCH_UI -.-> LOCAL
        U --> SWIPE
        SWIPE -.-> LOCAL
    end

    subgraph API["2. Backend (FastAPI · Python 3.12)"]
        GW["POST /api/repo/first-question · POST /api/repo/explain"]
        CACHE["10분 메모리 캐시 + GITHUB_TOKEN"]
        AST_ENG["repo_scanner.py: AST 4종 결함 탐지 + 0건 시 핵심 함수 추출"]
        PATCH_GEN["build_verified_patch(): 수정 패치 + 한국어 주석 생성"]
        VERIFY["_verify_python_syntax(): ast.parse() 문법 검증 게이트"]
        TAG_MATCH["find_related_references(): 결함 태그 -> 공식 블로그 · 공고 링크"]
        LLM_ON["explain_code_snippet(): Tier 2 온디맨드 Ollama (버튼 클릭 시만)"]
        LB_SVC["leaderboard.py (점수 검증 후 서버 전용 쓰기)"]

        GW --> CACHE --> AST_ENG --> PATCH_GEN --> VERIFY
        AST_ENG --> TAG_MATCH
        GW -.->|"사용자 심화 요청 시"| LLM_ON
    end

    subgraph Data["3. Data · Retrieval · Offline Pipeline"]
        GH["GitHub Public API (Tree 1회 + 핵심 .py 최대 15개)"]
        PIPE["Offline Pipeline: 공식 RSS · Greenhouse JD · 사람인 API(옵션) · MIT commitpackft"]
        EMB["로컬 bge-m3 임베딩 (1024차원)"]
        SB_RAG[("Supabase rag_documents — pgvector · RLS 차단 · service_role 전용")]
        SB_LB[("Supabase leaderboard — RLS 공개 SELECT · 서버 전용 INSERT")]

        PIPE --> EMB --> SB_RAG
    end

    RFD --> GW
    VERIFY --> PATCH_UI
    TAG_MATCH --> PATCH_UI
    LLM_ON --> PATCH_UI
    CACHE --> GH
    TAG_MATCH -.-> SB_RAG
    SWIPE -.->|"순위 조회"| SB_LB
    SWIPE -->|"점수 제출"| LB_SVC --> SB_LB
```

---

## 4. 핵심 실행 시퀀스 (함수 간 흐름)

```mermaid
sequenceDiagram
    participant U as 사용자
    participant FE as RepoFirstDrill.tsx
    participant CORE as repoQuestion.ts
    participant API as main.py
    participant SCAN as repo_scanner.py

    U->>FE: 공개 Python GitHub URL 입력
    FE->>CORE: fetchFirstRepoQuestion(repo)
    CORE->>API: POST /api/repo/first-question
    API->>SCAN: scan_public_github_repo(repo)
    SCAN->>SCAN: _REPO_CACHE 확인 -> _gh_get_json() -> scan_python_source()
    alt 4종 결함 0건 시
        SCAN->>SCAN: extract_comprehension_fallback()
    end
    SCAN->>SCAN: build_verified_patch() -> _verify_python_syntax()
    SCAN->>SCAN: find_related_references()
    SCAN-->>FE: 1문항 + 검증 패치/주석 + 면접 카드 + 근거 링크

    U->>FE: 30초 1문항 풀이 완료
    FE-->>U: [수정 코드 복사] · [주석 코드 복사] · [면접 노트 저장]

    opt [더 쉽게 주석 달기] 클릭 시 (Tier 2)
        FE->>CORE: requestCodeExplain()
        CORE->>API: POST /api/repo/explain
        API->>SCAN: explain_code_snippet() (Ollama / 폴백)
        SCAN-->>FE: 맞춤형 한국어 주석 반환
    end
```

---

## 5. 파일별 구현 현황

| 파일 | 역할 | 검증 상태 |
| :--- | :--- | :--- |
| [repo_scanner.py](file:///c:/KANT_GAME/backend/app/repo_scanner.py) | AST 4종 스캔 · 0건 폴백 · `ast.parse()` 검증 패치 · 근거 매칭 · Tier 2 주석 | 로컬 20파일 셀프 테스트 통과 (`patch_verified=True`, `refs=2`) |
| [main.py](file:///c:/KANT_GAME/backend/app/main.py) | `/api/repo/first-question`, `/api/repo/explain` 라우터 | 연결 완료 |
| [repoQuestion.ts](file:///c:/KANT_GAME/app/src/core/repoQuestion.ts) | 백엔드 호출 · 브라우저 폴백 · `localStorage` 면접 노트 저장 | `tsc -b && vite build` 통과 |
| [RepoFirstDrill.tsx](file:///c:/KANT_GAME/app/src/components/RepoFirstDrill.tsx) | 2-탭 메인 UI · 1클릭 패치/주석/노트 패널 | `tsc -b && vite build` 통과 |
| [PrSwipeDrill.tsx](file:///c:/KANT_GAME/app/src/components/PrSwipeDrill.tsx) | 데일리 1분 `Approve/Reject` 스와이프 · Streak · 이모지 공유 | `tsc -b && vite build` 통과 |
| [CODE_FLOW_GUIDE.md](file:///c:/KANT_GAME/docs/CODE_FLOW_GUIDE.md) | 파일 간 · 함수 간 상세 코드 흐름 가이드 | 작성 완료 |

---

## 6. 현실적인 사업성 & 검증 로드맵

| 단계 | 목표 | 판단 |
| :--- | :--- | :--- |
| **1단계 (지금)** | 초저비용 무료 배포 후 커뮤니티·오픈채팅에서 **실사용자 50~100명 반응(재방문·공유율)** 확인 | **가장 현실적 (리스크 0)** |
| **2단계 (사업화 시)** | 취준생 B2C 유료 구독은 LTV 한계가 크므로, **부트캠프·대학 대상 "바이브코딩 과제 이해도 검증 B2B 툴"**로 피벗 검토 | **실제 지불 의사(WTP)가 존재하는 시장** |
