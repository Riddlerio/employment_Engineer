# Play-to-Patch 코드 흐름 가이드 (파일 간 · 함수 간 구조도)

> **목적:** 프롬프트 입력 없이 30초 게임(`내 레포 1문항` + `1분 PR 스와이프`)을 통해 내 코드 결함을 진단하고, **수정 코드 · 한국어 이해 주석 · 면접 노트**를 원클릭으로 뽑아내는 핵심 뼈대의 코드 흐름을 정리한 문서입니다.

---

## 1. 파일 간 전체 흐름 (File-to-File)

```mermaid
flowchart LR
    subgraph Frontend["프론트엔드 (app/src)"]
        APP["App.tsx (진입 화면)"]
        RFD["components/RepoFirstDrill.tsx (메인 2-탭 UI)"]
        SWIPE["components/PrSwipeDrill.tsx (1분 PR 스와이프)"]
        CORE["core/repoQuestion.ts (API 호출 · 폴백 · 노트 저장)"]
    end

    subgraph Backend["백엔드 (backend/app)"]
        MAIN["main.py (FastAPI 라우터)"]
        SCAN["repo_scanner.py (AST 분석 · 패치 검증 · 근거 매칭)"]
    end

    subgraph Data["외부 API & 로컬 스냅샷"]
        GH["GitHub Public API"]
        SNAP["data-pipeline/sources_snapshot.json (공식 블로그 · 공고)"]
        OLLAMA["Local Ollama (선택: Tier 2 주석 생성)"]
    end

    APP --> RFD
    RFD --> SWIPE
    RFD --> CORE
    CORE -->|"POST /api/repo/first-question"| MAIN
    CORE -->|"POST /api/repo/explain"| MAIN
    CORE -.->|"백엔드 오프라인 시 폴백"| GH
    MAIN --> SCAN
    SCAN --> GH
    SCAN --> SNAP
    SCAN -.->|"버튼 클릭 시(Tier 2)"| OLLAMA
```

---

## 2. 함수 간 상세 호출 흐름 (Function-to-Function)

### A. 내 레포 1문항 진단 & 1클릭 패치 흐름

```mermaid
sequenceDiagram
    participant UI as RepoFirstDrill.tsx
    participant CORE as repoQuestion.ts
    participant API as main.py
    participant SCAN as repo_scanner.py

    UI->>CORE: handleAnalyze() -> fetchFirstRepoQuestion(repo)
    CORE->>API: POST /api/repo/first-question
    API->>SCAN: post_repo_first_question() -> scan_public_github_repo(repo)
    SCAN->>SCAN: _REPO_CACHE (10분 캐시 확인)
    SCAN->>SCAN: _gh_get_json() (Tree 1회 + .py 최대 15개)
    SCAN->>SCAN: scan_python_source() (AST 4종 고정밀 결함 탐지)
    alt 4종 결함이 0건일 때
        SCAN->>SCAN: extract_comprehension_fallback() (핵심 함수 1개 이해 퀴즈)
    end
    SCAN->>SCAN: _extract_snippet() (타깃 앞뒤 4줄 추출)
    SCAN->>SCAN: build_verified_patch() -> _verify_python_syntax() (ast.parse 검증 게이트)
    SCAN->>SCAN: find_related_references() (공식 블로그·공고 링크 2건 매칭)
    SCAN-->>API: RepoQuestionResponse
    API-->>CORE: JSON 응답
    CORE-->>UI: question 상태 세팅 -> 1문항 화면 표시

    UI->>UI: handleSubmit() (정답 채점 -> 1클릭 패치 & 면접 방어 카드 노출)
    UI->>CORE: handleSaveNote() -> saveInterviewNote() (localStorage 저장)
    opt 사용자가 [더 쉽게 주석 달기] 클릭 시 (Tier 2)
        UI->>CORE: handleRequestExplain() -> requestCodeExplain()
        CORE->>API: POST /api/repo/explain
        API->>SCAN: explain_code_snippet() (Ollama 호출 / 오프라인 폴백)
        SCAN-->>UI: 한국어 주석 코드 표시
    end
```

### B. 데일리 1분 PR 스와이프 흐름 (`PrSwipeDrill.tsx`)

```mermaid
flowchart TD
    START["DAILY_PR_CARDS[index] 카드 표시"] --> DEC["handleDecision(approve)"]
    DEC --> CHECK{"approve === card.shouldApprove?"}
    CHECK -->|"정답"| OK["성공 효과음/햅틱 + 초록 피드백"]
    CHECK -->|"오답"| ERR["장애 경고 효과음 + 빨간 피드백"]
    OK --> NEXT["handleNext() -> 다음 카드"]
    ERR --> NEXT
    NEXT --> DONE{"3장 완료?"}
    DONE -->|"아니오"| START
    DONE -->|"예"| STREAK["updateDailyStreak() (localStorage 연속 일수 갱신)"]
    STREAK --> SHARE["handleShare() -> 이모지 결과(🟩🟩🟥) 클립보드 복사"]
```

---

## 3. 핵심 파일별 함수 요약표

| 파일 | 핵심 함수 | 하는 일 |
| :--- | :--- | :--- |
| [repo_scanner.py](file:///c:/KANT_GAME/backend/app/repo_scanner.py) | `scan_python_source` | AST로 4종 결함(`hardcoded_secret`, `missing_http_timeout`, `swallowed_exception`, `mutable_default_arg`) 탐지 |
| [repo_scanner.py](file:///c:/KANT_GAME/backend/app/repo_scanner.py) | `extract_comprehension_fallback` | 4종 결함이 0건일 때 핵심 함수 1개를 뽑아 이해 퀴즈로 폴백 |
| [repo_scanner.py](file:///c:/KANT_GAME/backend/app/repo_scanner.py) | `build_verified_patch` | 수정 패치 + 한국어 주석 생성 후 `_verify_python_syntax` (`ast.parse()`) 통과 검증 |
| [repo_scanner.py](file:///c:/KANT_GAME/backend/app/repo_scanner.py) | `find_related_references` | 결함 스택 태그와 겹치는 공식 기술블로그·공고 링크 2건 매칭 |
| [repo_scanner.py](file:///c:/KANT_GAME/backend/app/repo_scanner.py) | `explain_code_snippet` | Tier 2 온디맨드 한국어 주석 생성 (Ollama 우선, 꺼져 있으면 결정론적 폴백) |
| [main.py](file:///c:/KANT_GAME/backend/app/main.py) | `post_repo_first_question`, `post_repo_explain` | FastAPI 엔드포인트 2개 노출 (`/api/repo/first-question`, `/api/repo/explain`) |
| [repoQuestion.ts](file:///c:/KANT_GAME/app/src/core/repoQuestion.ts) | `fetchFirstRepoQuestion`, `requestCodeExplain`, `saveInterviewNote` | 백엔드 API 호출(오프라인 시 브라우저 폴백) + `localStorage` 면접 치트시트 저장 |
| [RepoFirstDrill.tsx](file:///c:/KANT_GAME/app/src/components/RepoFirstDrill.tsx) | `handleAnalyze`, `handleSubmit`, `handleCopyText`, `handleRequestExplain` | 2-탭 화면 + 1문항 풀이 + 1클릭 수정/주석 복사 + 면접 노트 서랍 |
| [PrSwipeDrill.tsx](file:///c:/KANT_GAME/app/src/components/PrSwipeDrill.tsx) | `handleDecision`, `updateDailyStreak`, `handleShare` | 한 손 `Approve/Reject` 3장 게임 + 연속 일수 + 이모지 결과 공유 |
