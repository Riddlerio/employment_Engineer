# PROJECT_BLUEPRINT.md — 《HOTFIX TYCOON》 최종 제품 전략 & 아키텍처 명세서

> **한 줄 정의:**  
> 겉은 **60초 만에 손으로 푸는 가벼운 실무 디버깅 게임**, 속은 **내 GitHub 레포의 실제 코드·구조 결함을 짚고 최신 채용 기준(Agentic RAG)으로 면접 방어까지 훈련해 주는 1:1 시니어 전담 튜터**.

---

## 1. 왜 이 앱이 필요한가? (시장 문제점 & ChatGPT 대비 차별점)

### 기존 채용사이트(원티드·링크드인·사람인)의 구조적 한계
1. **복붙 JD의 함정:** 5인 스타트업과 빅테크가 똑같이 *"Python 능숙, RAG 경험"*을 적어 취준생이 현업 기준 수준을 파악할 수 없음.
2. **피드백 없는 광탈 블랙박스:** 기업 고객 중심 수익 구조(이해충돌) 때문에 불합격 사유를 절대 알려주지 않음.
3. **키워드 매칭의 한계:** 전 직군을 다루다 보니 이력서 키워드 매칭에 그치며, 기존 코딩테스트(알고리즘)는 AI/LLM 프로덕션 역량(RAG·LangGraph·vLLM·보안)을 평가하지 못함.
4. **바이브코딩(AI 코딩) 면접 광탈:** AI로 GitHub 프로젝트는 빠르게 만들지만, 면접에서 *"이 코드 왜 이렇게 짰는지, 장애가 어디서 터지는지"* 설명하지 못해 탈락하는 취준생·주니어 급증.

### ChatGPT로는 대체 불가능한 이 앱만의 3대 고유 특성
1. **클라이언트 로컬 인터랙션:** 채팅창으로 글만 읽는 게 아니라 직접 **버그 라인 탭(`CodeSniper`), 노드 선 절단(`GraphWiring`), 슬라이더 홀드(`TuningConsole`), 인젝션 스와이프(`TrafficDefense`)** 수행 (첫 판은 타이머 없이, 재도전부터 타이머 선택).
2. **내 GitHub 레포 기반 진단 (`RepoFirstDrill`):** 공개 Python 레포 주소 입력 → 실제 내 소스 코드에서 Python AST로 탐지된 결함 1문제 → 즉시 면접 설명 카드 제공.
3. **근거 기반 설명:** **① 내 레포 실제 파일:줄번호 + ② 수집된 공식 블로그/JD 출처 URL(`Supabase bge-m3 Hybrid RAG`) + ③ 정적 검증 룰**을 근거로 제시.

---

## 2. 타겟 & 확장 전략 (교두보 Wedge 전략)

- **1차 교두보 (`AI/LLM · AX · 프로덕션 DS`):**
  - 기존 코테·족보가 전무하고 6개월마다 스택이 바뀌어 취준생과 **현직 직무 전환자** 모두 가장 막막해하는 공백 시장.
  - 제품 자체를 **Hybrid RAG + Agentic RAG + QLoRA**로 구현해 1인 개발자의 기술 역량을 직접 증명(Dogfooding).
- **2차 확장:** 게임 엔진(4대 UI)과 데이터(`chapters/*.json`, `rag_documents`)가 100% 분리되어 있어, 코드 재작성 없이 JSON·스캐너 룰만 추가해 `백엔드 장애 대응 → DevOps/클라우드 → 전 개발 직군`으로 확장 가능.

---

## 3. 문제 분류 기준 & 3중 근거 체계

### 4차원 분류 기준 (Taxonomy)
| 축 | 분류 값 | 역할 |
| :--- | :--- | :--- |
| **직무 (`role`)** | `LLM 엔지니어` · `AX 자동화 빌더` · `프로덕션 DS` | 추천 스테이지 우선순위 및 특화 버프 |
| **난이도 (`tier`)** | `L1(취준)` · `L2(주니어)` · `L3(시니어)` · `L4(스태프)` | 제한시간(22s→12s), 튜닝 홀드, Cascading 제약 |
| **회사 종류 (`industry`)** | `핀테크` · `AI 스타트업` · `대규모 플랫폼` · `커머스·데이터` · `엔터프라이즈 AX` | 필수 통과 스테이지 및 5축 내적 가중치(`rubric.json`) |
| **회사 크기 (`size`)** | `초기 스타트업` · `유니콘/중견` · `빅테크/대기업` | 트레이드오프 우선순위(속도·비용 vs 확장성 vs 거버넌스·보안) |

### 3중 근거 출처
1. **내 레포 팩트 (GitHub REST + Python AST):** 실제 파일 경로·줄 번호·의존성(`package.json`/`pyproject.toml`)·최근 커밋.
2. **수집된 공식 블로그 · 공개 JD (Supabase `bge-m3` Hybrid RAG):** 공식 블로그 RSS + Greenhouse 공개 JD(`source_url` + `trend_month` 보존, `service_role` 전용 접근).
3. **고정밀 정적 검증 룰 (목표 정밀도 90%+):** Python `ast` 기반 `except: pass`(예외 삼킴), HTTP `timeout=` 누락, 가변 기본 인자, 시크릿 키 패턴 등 검증된 결함만 출제.

---

## 4. 최종 통합 아키텍처 다이어그램

```mermaid
flowchart TB
  subgraph MOBILE["1. 진입 & 리텐션 (Web 선런칭 -> Capacitor 모바일 푸시)"]
    PUSH["출퇴근 스마트 푸시 / 홈 위젯\n'🚨 네 레포 main.py 장애! 20초 방어'"]
    AUTH["GitHub OAuth 로그인\n(Supabase Auth · public_repo 읽기전용)"]
    STREAK["듀오링고형 Daily 60초 루틴\n연속 스트릭 🔥 · 전국 Daily 랭킹"]
    PUSH --> STREAK
    AUTH --> STREAK
  end

  subgraph REPO["2. Repo-to-Game 변환 파이프라인 (1.5~2.5초, 커밋 SHA 캐싱)"]
    SCAN["GitHub REST 스캐너\n폴더 트리 · 의존성 · 최근 커밋 · 핵심 소스"]
    RULE["고정밀 정적 결함 탐지 (Python AST + TS)\n타임아웃 누락 · 예외 삼킴 · 키 노출 · 구조 결함"]
    GEN["3스테이지 보스전 JSON 조립 + Zod 검증\nCodeSniper(내 코드) · GraphWiring(내 구조) · Tuning"]
    SCAN --> RULE --> GEN
  end

  subgraph PLAY["3. 0ms 게임 플레이 & 서든데스 압박 (Client Local FSM)"]
    DAILY["가벼운 Daily 워밍업 (15s)\n고정 골든셋 (Swipe / Slider)"]
    SUDDEN["🚨 서든데스 CTO 압박 질문 (20s)\n내 레포 실제 파일·커밋 기반 출제\n(3연승 또는 새 커밋 감지 시 발동)"]
    DAILY -->|"3연승 / 커밋 트리거"| SUDDEN
  end

  subgraph AI["4. AI 백본 — 최신 DB Agentic RAG + QLoRA (플레이 후만 개입)"]
    DB[("Supabase PostgreSQL\n• leaderboard (RLS + service_role)\n• rag_documents (bge-m3 1024 + BM25)\n• 매월 1일 RSS/Greenhouse 자동 갱신")]
    ARAG["Agentic RAG (LangGraph)\nPlan -> Hybrid Retrieve(filter_month)\n-> Grade/Rewrite (max 2 hops) -> URL 인용"]
    COACH["Socratic Coach (QLoRA Qwen2.5-Coder-7B)\n오답 시 노스포일러 힌트 + O/X 복구\n(bigcode/commitpackft MIT 학습)"]
    DB <-->|"bge-m3 Hybrid RRF"| ARAG
  end

  subgraph VALUE["5. 개발(Develop) + 면접(Career) 실전 산출물"]
    OUT1["📋 IDE 1클릭 핫픽스 프롬프트\n(Cursor/VSCode에 붙여넣어 즉시 결함 수정)"]
    OUT2["🛡️ 면접 꼬리질문 방어 대본\n(내 파일 L42 + 토스/카카오 공식 URL 근거)"]
    OUT3["🏅 GitHub README 인증 배지 (SVG)\n![HOTFIX Verified: S등급 · 19.4s]\n(자연 바이럴 + 면접 직전 1회성 패스 수익화)"]
  end

  AUTH -->|"provider_token"| SCAN
  GEN --> SUDDEN
  SUDDEN -->|"오답"| COACH --> OUT1
  SUDDEN -->|"완료"| ARAG
  ARAG --> OUT1
  ARAG --> OUT2
  ARAG --> OUT3
  OUT3 -.->|"커밋 후 재검증 루프"| SCAN
```

---

## 5. 기술 스택 선정 근거 요약

| 구성 요소 | 선택 기술 | 선정 이유 (트레이드오프) |
| :--- | :--- | :--- |
| **코치 LLM** | `Qwen2.5-Coder-7B-Instruct` (4-bit QLoRA) | 오답 300토큰 JSON 코칭에 한정되므로 대형 모델 대신 Python 버그 파악에 강하고 로컬 8GB GPU(`RTX 5060`)에서도 1~2초 응답하는 경량 코드 모델 채택 |
| **임베딩 & RAG** | `bge-m3` (1024차원) + Supabase `pgvector` + BM25 RRF | 한국어 블로그 + 영문 JD + 에러코드 혼합 환경에서 `Hit@5 100.0% / MRR 0.9625 / 27.75ms` 실측 검증 |
| **학습 데이터셋** | `bigcode/commitpackft` (MIT, Python) | 저작권·약관 리스크 0%, 실제 오픈소스 버그 수정 커밋 기반 노스포일러 JSON 학습 |
| **DB & 보안** | Supabase RLS (`SELECT` 전용) + FastAPI `service_role` | 클라이언트 점수 조작 원천 차단 (Sanity Check + `slowapi`), Security Advisor 경고 0건 |
| **오케스트레이션** | LangGraph 4-에이전트 + `LLMProvider` 듀얼 어댑터 | `max_hops=2` 루프 가드, 로컬 Ollama(₩0) ↔ 클라우드 API 환경변수 1줄 전환 |

---

## 6. 현재 구현 완료 현황 vs 남은 실행 로드맵

### 구현 & 검증 완료 (현재 레포 `Riddlerio/employment_Engineer`)
- [x] 프론트엔드 9:16 2-Zone UI, 관절형 `CharacterRig`, 4단계 JD 온보딩, 4대 엔진(`CodeSniper`/`TuningConsole`/`GraphWiring`/`TrafficDefense`), 프론트 단독 백본 폴백
- [x] Supabase `hotfix-tycoon` 프로젝트 구축, `leaderboard`(RLS) & `rag_documents`(`bge-m3` 1024차원 + `trend_month` 65건 실데이터 적재), Security Advisor 0건
- [x] `ollama:bge-m3` Hybrid RAG 20-쿼리 실측(`Hit@5 100%`) 및 Self-Correcting `Agentic RAG` (`agentic_rag.py`) 실동작 검증
- [x] 월간 공식 RSS/Greenhouse 수집기(`fetch_sources.py`), 트렌드 분석기(`2026-12` 40건 실측), 3중 검증 CI(`Zod` + `ast.parse()`)
- [x] Colab T4/L4 QLoRA 학습 파이프라인(`Qwen2.5-Coder-7B` + `bigcode/commitpackft` MIT 500쌍)

### 다음 우선순위 실행 단계 (실서비스화)
1. **1순위 — `Repo-to-Game` 정적 스캐너 정확도 검증 (`backend/app/repo_scanner.py`):** Python AST + TS 6대 정밀 룰로 실제 레포 3~5개 정탐/오탐 실측
2. **2순위 — GitHub OAuth 로그인 + 내 레포 2초 컷 3스테이지 보스전 + README SVG 배지 연결**
3. **3순위 — Vercel(웹) + Render(백엔드) 무료 선런칭 & 커뮤니티(50명) 실유저 수요 검증**
4. **4순위 — 반응 확인 후 Capacitor 모바일 앱(출퇴근 푸시 알림) + 면접 직전 1회성 유료 패스 확장**
