# 《AI 취준생 키우기: HOTFIX TYCOON》

> **실제 채용 공고(JD)와 AI 프로덕션 장애 사례를 게임으로 풀어낸 AI/LLM 실무 시뮬레이터 & 커리어 에이전트**
>
> `React 18` · `TypeScript` · `Tailwind CSS` · `Capacitor (9:16 Mobile)` · `FastAPI` · `LangGraph` · `Supabase pgvector Hybrid RAG` · `Unsloth QLoRA`

![HOTFIX TYCOON Overview](docs/images/hotfix-tycoon-overview.svg)

---

## 🎯 프로젝트 배경 (Why This Project?)

기존의 개발자 학습 앱은 단순 **4지선다 객관식 퀴즈**에 머물러 실제 AI 프로덕션 장애 감각(LCEL 직렬화 오류, 멀티테넌트 VectorDB 유출, LangGraph 무한루프, LoRA OOM 등)을 체감하기 어렵습니다.

**HOTFIX TYCOON**은 익숙한 **《거지키우기》 모바일 방치형 타이쿤 UX** 위에 **실제 AI/LLM 엔지니어링 풀스택 백본**을 결합했습니다.
- **플레이어 경험:** 고시원 취준생(`+₩1/s`, 파리 날리는 책상)에서 시작해, 갑작스러운 프로덕션 장애(`🚨 ERROR!!`)를 **4대 인터랙티브 엔진**으로 해결하고, GPU·동료·주거를 업그레이드하며 **60초 CTO 기술 면접 보스 러시**를 돌파합니다.
- **현실 커리어 연결:** 플레이 중 수집된 5축 의사결정 벡터와 취약 태그를 분석해 **5대 기업 아키타입 적합도(%)**와 **내 실제 GitHub 레포 보완 체크리스트(`GitHub_Action_Plan.md`)**를 생성하고, 실제 커밋 시 인앱 인증 배지와 보상을 지급합니다.

---

## 🕹️ 한눈에 보는 게임 플레이 루프

```mermaid
flowchart LR
  A["1. 4단계 온보딩\n로그인 · 직무 3종 · 목표 기업 5종\n(실제 JD 기반 스테이지 추천)"]
  B["2. 거지키우기 2-Zone 무대\n탭/패시브 수익 · 장비/동료/부동산\n(고시원 파리 → 원룸 야경 반전)"]
  C["3. 🚨 프로덕션 장애\n4대 인터랙티브 엔진\n(CodeSniper · Tuning · Graph · Traffic)"]
  D1["정답 ✅\n1-TAP 트레이드오프 카드\n(5축 성향 벡터 반영)"]
  D2["오답 ❌\n소크라테스 코치 (노스포일러)\nO/X 정답 시 수익 50% 복구"]
  E["4. 60초 CTO 보스 러시\nCascading Attack 돌파\n→ 승진 & 난이도 스케일링"]
  F["5. 현실 GitHub 연동\n5대 기업 적합도(%)\nAction_Plan.md & 커밋 재검증"]

  A --> B --> C
  C --> D1 --> B
  C --> D2 --> B
  B --> E --> F
```

### 4대 실무 디버깅 엔진 (4지선다 퀴즈 전면 배제)

| 엔진 | 조작 방식 | 실무 장애 예시 | 동료/장비 버프 연동 |
| :--- | :--- | :--- | :--- |
| **1. `CodeSniper`** | 코드 버그 라인 탭 → 패치 블록 선택 | LCEL `StrOutputParser` 누락, 멀티테넌트 `tenant_id` 필터 누락 | 시니어 AI 동료 (`hint_lines` 하이라이트) |
| **2. `TuningConsole`** | 슬라이더 조작 후 `350ms` 안전 구간 유지 | Temperature 환각, Top-K/Reranker P99, LoRA Rank/LR OOM | `RTX 4090` (+20%), `프로덕션 DS` (+10%) |
| **3. `GraphWiring`** | 노드 탭 연결 · 엣지 탭 절단 + **BFS DAG 검증** | LangGraph 툴 무한루프 절단, Guardrail/EvalGate 우회 차단 | 백엔드 동료 (`auto_cut_edge_id` 자동 절단) |
| **4. `TrafficDefense`** | 좌/우/하 스와이프 + 3버튼 폴백 라우팅 | 프롬프트 인젝션/SQLi 차단, FAQ 캐시/SLM vs 대형 LLM 분배 | 데이터 동료 (`packet_tags` 경고), `A100` 감속 |

---

## 📌 실제 채용 공고(JD) 기반 직무 × 기업 매핑

국내 주요 기업(토스, 카카오페이증권, 업스테이지, 뤼튼, 네이버, 쿠팡, 삼성SDS, LG CNS)의 실제 AI/LLM·AX·DS 채용 공고 요구 역량을 분석해 `data-pipeline/chapters/rubric.json`과 4단계 온보딩 추천 엔진에 반영했습니다.

| 기업 아키타입 | 참고 채용 JD 출처 | 핵심 평가 축 | 필수 검증 스테이지 |
| :--- | :--- | :--- | :--- |
| **🏦 핀테크형** | 토스 · 카카오페이증권 | 안정성(`0.40`), 지연(`0.25`) | `CH.01 파이프라인` + `CH.03 LangGraph/보안` |
| **🚀 AI 스타트업형** | 업스테이지 · 뤼튼 | 속도(`0.35`), 비용(`0.30`) | `CH.01 파이프라인` + `CH.04 QLoRA/서빙` |
| **🌐 대규모 플랫폼형** | 네이버 · 쿠팡 | 지연(`0.35`), 안정성(`0.30`) | `CH.02 Hybrid RAG` + `CH.03 게이트웨이` |
| **📊 커머스·데이터형** | 쿠팡 · 토스증권 DS | 정확도(`0.35`), 지연(`0.25`) | `CH.02 Hybrid RAG` + `CH.04 Eval/튜닝` |
| **🛡️ 엔터프라이즈 AX형** | 삼성SDS · LG CNS | 안정성(`0.35`), 정확도(`0.35`) | `CH.02 멀티테넌트 ACL` + `CH.03 가드레일` |

---

## 🧠 AI/LLM 엔지니어링 포트폴리오 핵심 4대 축

| 엔지니어링 역량 | 구현 내용 | 검증 및 정량 지표 |
| :--- | :--- | :--- |
| **1. Hybrid RAG (`pgvector` + BM25 RRF)** | Supabase `pgvector` + `tsvector` RRF RPC (`supabase_rag_schema.sql`) 및 로컬 Ollama(`nomic-embed-text` / `bge-m3`) 3종 비교 벤치마크 | 24문서 × 20질의(키워드 12 + 의미 패러프레이즈 8) 실측: **`BM25` 95% / `DENSE` 90% / `HYBRID` 100.0% (Hit@5)** |
| **2. QLoRA 파인튜닝 (`Qwen3-8B` Colab L4)** | 정답 스포일러 없이 엄격 JSON을 출력하는 소크라테스 코치 SFT 데이터셋(`build_sft_dataset.py`) + Colab L4 `bf16` Unsloth 학습 & GGUF 변환 | `benchmark_base_vs_sft.py`: JSON 스키마 준수율(%), 스포일러 위반율(%), 평균 지연시간(ms) 자동 비교표 출력 |
| **3. LangGraph 4-에이전트 & 3중 검증** | `Director` · `Socratic Coach` · `Competency Assessor` · `Career Architect` 오케스트레이션 + `Zod` + Python `ast.parse()` + 교차 참조 CI | 4개 챕터 19시나리오 & `CODE_SNIPER` 8/8 `ast.parse()` 통과, `manifest.json` 자동 OTA 배포 |
| **4. 프로덕션 가드 & ₩0 서빙 설계** | `LocalOllamaProvider` / `MockLLMProvider` 어댑터, `slowapi` IP당 일일 제한, Supabase RLS + Sanity Check Upsert, 프론트엔드 단독 백본 폴백 | 백엔드/DB 미연동 상태에서도 100% 무중단 체험 가능, 드리프트 없는 `rAF` 타이머 & `isSubmitting` 뮤텍스 락 |

---

## 🏗️ 전체 시스템 아키텍처

```mermaid
flowchart TB
  subgraph FE["Frontend — app/ (React 18 + TS + Vite + Tailwind v4 + Capacitor)"]
    ONB["4-Step Onboarding\nLogin · 3 Roles · 5 Companies · Matched Stages"]
    STAGE["TycoonStage (9:16 Beggar Life 55%/45%)\nCharacterRig SVG · 5-Tab Management Drawer"]
    FSM["Zustand FSM (IDLE / ERROR / BOSS / RESULT)\nGuards (rAF Timer, Mutex, Zod SafeSave, Audio)"]
    ENG["4 Interactive Engines\nCodeSniper | TuningConsole | GraphWiring | TrafficDefense"]
    OTA["otaLoader.ts\nmanifest.json + Zod Local Cache"]
    ONB --> STAGE --> FSM --> ENG
    OTA --> FSM
  end

  subgraph BE["Backend — backend/ (Python 3.12 + FastAPI + LangGraph)"]
    API["FastAPI + slowapi\n/health | /api/coach | /api/assess | /api/github/verify | /api/leaderboard/submit"]
    PROV["LLMProvider Adapter\nLocalOllamaProvider (QLoRA GGUF) / Mock"]
    AGENTS["LangGraph 4-Agents\nDirector | Coach | Assessor | Architect"]
    RAG["Hybrid RAG\nBM25 + Dense + RRF (eval_rag.py)"]
    GH["GitHub REST Analyzer\nSnapshot & Commit Re-verification"]
    API --> AGENTS --> PROV
    API --> RAG
    API --> GH
  end

  subgraph DATA["Data, CI & Training"]
    DB[("Supabase PostgreSQL\nRLS Leaderboard + pgvector Hybrid RPC")]
    PIPE["data-pipeline (GitHub Actions)\nRSS/Greenhouse -> ast.parse() -> Zod -> manifest.json"]
    TRAIN["backend/training\nSFT JSONL -> Colab L4 Unsloth QLoRA -> GGUF"]
  end

  FE <-->|"REST (Frontend-only Fallback 포함)"| API
  FE -->|"Public SELECT (RLS)"| DB
  API -->|"service_role Upsert / RPC"| DB
  PIPE -->|"OTA JSON"| OTA
  TRAIN -->|"Ollama Modelfile"| PROV
```

---

## 📂 디렉터리 구조

```text
employment_Engineer/
├── docs/images/hotfix-tycoon-overview.svg  # 포트폴리오 개요 인포그래픽
├── .github/workflows/
│   ├── validate-chapters.yml               # Push/PR 시 Zod + 교차 참조 CI
│   ├── keep-alive.yml                      # 무료 티어 DB/백엔드 일일 핑
│   └── monthly-data-pipeline.yml           # 매월 1일 RSS/Greenhouse 수집 & 검증
├── app/                                    # 프론트엔드 (React + Vite + Capacitor)
│   ├── chapters/                           # Study-as-Code OTA JSON (ch01~ch04 + manifest.json)
│   ├── scripts/validateChapters.ts         # CLI/CI 중복·경계·참조 검증 & manifest 빌더
│   └── src/
│       ├── core/                           # timingConfig, schema, guards, otaLoader, gameStore, economy, rubric, apiClient, haptics, sound
│       ├── engines/                        # CodeSniper, TuningConsole, GraphWiring, TrafficDefense
│       └── components/                     # OnboardingScreen, CharacterRig, TycoonStage, ErrorArena, BossArena, TraceTerminal, SeniorReview, Leaderboard, ErrorBoundary
├── backend/                                # 백엔드 (Python 3.12 + FastAPI + LangGraph)
│   ├── supabase_schema.sql                 # public.leaderboard + RLS 정책
│   ├── supabase_rag_schema.sql             # pgvector + tsvector BM25 RRF RPC
│   ├── app/                                # FastAPI 소스 패키지 (uvicorn app.main:app)
│   │   ├── main.py, providers.py, github_analyzer.py, leaderboard.py
│   │   ├── agents/                         # graph.py, coach.py, director.py, assessor.py, architect.py
│   │   └── rag/                            # indexer.py, retriever.py, eval_rag.py
│   └── training/                           # build_sft_dataset.py, train_qlora_colab_l4.py, benchmark_base_vs_sft.py
└── data-pipeline/                          # 공식 RSS/Greenhouse 수집 & Python ast.parse() 3중 검증
```

---

## ⚡ 빠른 실행 & 실험 가이드

### 1. 프론트엔드 단독 실행 (백엔드 없이 100% 체험 가능)
```bash
cd app
npm install
npm run validate:chapters
npm run dev
```

### 2. 백엔드 & Hybrid RAG 벤치마크 실행
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -e .
uvicorn app.main:app --reload --port 8000

# Hybrid RAG 3종 정량 비교 (Ollama 임베딩 연동 시)
ollama pull nomic-embed-text
OLLAMA_EMBED_MODEL=nomic-embed-text python -m app.rag.eval_rag
```

### 3. Colab L4 QLoRA 파인튜닝 & Base vs SFT 벤치마크
```bash
python backend/training/build_sft_dataset.py
python backend/training/train_qlora_colab_l4.py --dataset backend/training/sft_coach_dataset.jsonl --export-gguf
python backend/training/benchmark_base_vs_sft.py --base qwen3:8b --sft hotfix-coach
```

### 4. 배포 (Web · Backend · Android APK)
- **Web (Vercel):** Root `app`, Build `npm run validate:chapters && npm run build`, Output `dist`
- **Backend (Render):** Root `backend`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Android APK (Capacitor):** `cd app && npm run build && npx cap add android && npx cap sync android`
