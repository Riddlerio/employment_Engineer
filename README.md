# 《AI 취준생 키우기: HOTFIX TYCOON》

> 실제 채용 공고(JD)와 AI 프로덕션 장애 사례를 기반으로 **4대 인터랙티브 디버깅 엔진 · LangGraph 4-에이전트 · Hybrid RAG · Unsloth QLoRA 파인튜닝**을 결합한 모바일(`9:16`) AI/LLM 엔지니어링 실무 시뮬레이터 & 커리어 에이전트.

---

## 1. 핵심 특징

- **No 4지선다 퀴즈 — 4대 실무 디버깅 엔진:**
  1. `CodeSniper`: 버그 라인 탭 → 패치 블록 선택 (`Senior AI` 힌트 라인 연동)
  2. `TuningConsole`: 하이퍼파라미터 슬라이더 조작 + `350ms` 안전 구간 유지 (`RTX 4090` +20%, `프로덕션 DS` +10%)
  3. `GraphWiring`: 노드 탭 연결 / 엣지 탭 절단 + 규칙 기반 BFS(`START → END`) & 사이클 감지 (`Backend` 자동 절단)
  4. `TrafficDefense`: 틴더 스타일 좌/우/하 스와이프 + 3버튼 폴백 라우팅 (`Data` 태그 경고, `A100` 감속)
- **실제 채용 JD 기반 3대 직무 × 5대 기업 맞춤 추천:**
  - **직무 3종:** `LLM 엔지니어` *(토스·업스테이지·네이버 JD)* · `AX 자동화 빌더` *(카카오페이증권·뤼튼·삼성SDS/LG CNS JD)* · `프로덕션 DS` *(쿠팡·토스증권·네이버 JD)*
  - **5대 기업 아키타입:** 핀테크 / AI 스타트업 / 대규모 플랫폼 / 커머스·데이터 / 엔터프라이즈 AX — 각 기업별 필수 스테이지 및 5축 의사결정 벡터(`reliability`, `latency`, `cost`, `accuracy`, `velocity`) 내적 적합도(%) 산출
- **Study-as-Code (OTA 파이프라인):** `app/chapters/*.json` 추가 → CI 3중 검증(`Zod` + Python `ast.parse()` + 교차 참조) → `manifest.json` 자동 갱신 → 앱 무중단 OTA 동기화
- **프론트엔드 단독 백본 재현:** 백엔드/Supabase 미연동 환경에서도 온보딩, 4종 엔진, 소크라테스 O/X 코칭(수익 50% 복구), 브라우저 직접 GitHub 커밋 재검증, `GitHub_Action_Plan.md` 생성, 로컬 시뮬레이션 랭킹까지 100% 동작

---

## 2. 전체 시스템 아키텍처

```mermaid
flowchart TB
  subgraph FE["Frontend (React 18 + TS + Vite + Tailwind + Capacitor 9:16)"]
    ONB["4-Step Onboarding\n(Login -> Role -> Company -> Matched Stage)"]
    STAGE["TycoonStage (55%/45% Beggar Life Layout)\nCharacterRig SVG + 5-Tab Drawer"]
    FSM["Zustand FSM (IDLE / ERROR / BOSS / RESULT)\n+ Guards (rAF Timer, Mutex, SafeSave)"]
    ENG["4 Minigame Engines\nCodeSniper | Tuning | GraphWiring | TrafficDefense"]
    OTA["otaLoader.ts\nmanifest.json + Zod Cache"]
    ONB --> STAGE --> FSM --> ENG
    OTA --> FSM
  end

  subgraph BE["Backend (Python 3.12 + FastAPI + LangGraph + slowapi)"]
    API["FastAPI Gateway\n/health | /api/coach | /api/assess | /api/github/verify | /api/leaderboard/submit"]
    PROV["LLMProvider Adapter\nLocalOllamaProvider (QLoRA GGUF) / Mock / Cloud"]
    AGENTS["LangGraph 4-Agents\nDirector | Socratic Coach | Assessor | Career Architect"]
    RAG["Hybrid RAG Engine\nBM25 + Dense Vector + RRF"]
    GH["GitHub REST Analyzer\nSnapshot & Commit Re-verification"]
    API --> AGENTS --> PROV
    API --> RAG
    API --> GH
  end

  subgraph DATA["Data, CI & Training"]
    DB[("Supabase PostgreSQL\nRLS Leaderboard + pgvector Hybrid RPC")]
    BATCH["data-pipeline (GitHub Actions)\nRSS/Greenhouse -> ast.parse() -> Zod -> manifest.json"]
    TRAIN["backend/training\nSFT Dataset -> Colab L4 Unsloth QLoRA -> GGUF -> Base vs SFT Eval"]
  end

  FE <-->|"REST (with Frontend-only Fallback)"| API
  FE -->|"Public SELECT (RLS)"| DB
  API -->|"service_role Upsert / RPC"| DB
  BATCH -->|"OTA JSON"| OTA
  TRAIN -->|"Ollama Modelfile"| PROV
```

---

## 3. 디렉터리 구조

```text
employment_Engineer/
├── .github/workflows/
│   ├── validate-chapters.yml        # Push/PR Zod + 교차 참조 CI
│   ├── keep-alive.yml               # Supabase/Render 무료 티어 일일 핑
│   └── monthly-data-pipeline.yml    # 매월 1일 RSS/Greenhouse 수집 + AST/Zod 검증
├── app/                             # React + TS + Vite + Tailwind v4 + Capacitor
│   ├── chapters/                    # Study-as-Code OTA 챕터 (ch01~ch04 + manifest.json)
│   ├── scripts/validateChapters.ts  # CLI/CI 중복·경계·보스 참조 검증 & manifest 빌더
│   └── src/
│       ├── core/                    # timingConfig, schema, guards, otaLoader, gameStore, economy, rubric, apiClient, haptics, sound
│       ├── engines/                 # CodeSniper, TuningConsole, GraphWiring, TrafficDefense
│       └── components/              # OnboardingScreen, CharacterRig, TycoonStage, ErrorArena, BossArena, TraceTerminal, SeniorReview, Leaderboard, ErrorBoundary
├── backend/                         # Python 3.12 + FastAPI + LangGraph
│   ├── supabase_schema.sql          # public.leaderboard + RLS 정책
│   ├── supabase_rag_schema.sql      # pgvector + tsvector BM25 RRF RPC
│   ├── app/
│   │   ├── main.py                  # CORS, /health, slowapi rate limiter, API 라우터
│   │   ├── providers.py             # LocalOllamaProvider / MockLLMProvider 어댑터
│   │   ├── agents/                  # graph.py, coach.py, director.py, assessor.py, architect.py
│   │   ├── rag/                     # indexer.py, retriever.py, eval_rag.py
│   │   ├── github_analyzer.py       # GitHub REST 스냅샷 & 커밋 변화 재검증
│   │   └── leaderboard.py           # Sanity Check + Supabase service_role Upsert
│   └── training/                    # build_sft_dataset.py, train_qlora_colab_l4.py, benchmark_base_vs_sft.py
└── data-pipeline/
    ├── chapters/rubric.json         # 5대 기업 아키타입 가중치 & 실제 채용 JD 근거
    ├── fetch_sources.py             # 공식 RSS & Greenhouse 공개 API 수집
    └── build_chapters.py            # CODE_SNIPER 패치 코드 Python ast.parse() 검증
```

---

## 4. 정량 벤치마크 파이프라인

### A. Hybrid RAG 3종 비교 (`backend/app/rag/eval_rag.py`)
- 24개 시드 문서(19개 장애 회고 + 5대 기업 루브릭) × 20개 질의(키워드 12 + 의미 패러프레이즈 8)
- `local-ngram-fallback` 기준 오프라인 하네스 검증 완료 (`BM25` 95.0% / `DENSE` 90.0% / `HYBRID` 95.0%)
- 로컬 Ollama 임베딩 실측 실행:
  ```bash
  cd backend
  ollama pull nomic-embed-text
  OLLAMA_EMBED_MODEL=nomic-embed-text python -m app.rag.eval_rag
  ```

### B. QLoRA 파인튜닝 & Base vs SFT 비교 (`backend/training/`)
- `build_sft_dataset.py`로 스포일러 금지 + 엄격 JSON 소크라테스 코치 데이터셋(`sft_coach_dataset.jsonl`) 생성
- Google Colab L4(24GB VRAM) 기준 `unsloth/Qwen3-8B-unsloth-bnb-4bit` 학습 및 GGUF 변환:
  ```bash
  python backend/training/train_qlora_colab_l4.py --dataset sft_coach_dataset.jsonl --export-gguf
  python backend/training/benchmark_base_vs_sft.py --base qwen3:8b --sft hotfix-coach
  ```

---

## 5. 로컬 실행 & 배포 가이드

### Frontend (`app/`)
```bash
cd app
cp .env.example .env
npm install
npm run validate:chapters
npm run dev
```

### Backend (`backend/`)
```bash
cd backend
cp .env.example .env
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -e .
uvicorn app.main:app --reload --port 8000
```

### 배포
- **Web (Vercel):** Root Directory `app`, Build `npm run validate:chapters && npm run build`, Output `dist`
- **Backend (Render):** Root Directory `backend`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Android APK (Capacitor):** `cd app && npm run build && npx cap add android && npx cap sync android`
