# Architecture Decision Records (ADR) — 왜 이 기술을 선택했는가?

이 문서는 《AI 취준생 키우기: HOTFIX TYCOON》의 각 컴포넌트가 **왜 필요한지**, **어떤 대안을 비교했는지**, 그리고 **어떤 현실적·정량적 근거로 최종 선택했는지**를 정리한 포트폴리오 기술 의사결정 기록입니다.

---

## ADR-01. 소크라테스 코치 베이스 모델: `Qwen2.5-Coder-7B-Instruct` (4-bit QLoRA)

- **왜 LLM 파인튜닝이 필요한가?**
  - 이 프로젝트에서 LLM이 개입하는 구간은 미니게임 플레이 중(0ms)이 아니라 **유저가 오답을 냈을 때(오답 원인 분석 + 정답 스포일러 없는 힌트 + O/X 복구 문제 JSON 생성)**로 명확히 한정되어 있습니다.
  - 범용 베이스 모델에 프롬프트만 주면 ① 정답 코드를 그대로 스포일러하거나 ② Markdown 코드블록이 섞여 JSON 파싱이 깨지거나 ③ 10줄 이상 장황하게 답하는 문제가 반복됩니다.
  - 따라서 **300토큰 내외의 엄격한 JSON 출력 + 노스포일러 코칭**에 특화된 QLoRA SFT가 필요합니다.
- **검토한 대안 vs 최종 선택 근거:**
  - *30B~70B 대형 모델 / `Qwen4-35B-A3B` MoE:* 추론 품질은 높지만, 본 프로젝트처럼 **단일 오답 Traceback 분석 + 300토큰 JSON** 작업에는 과스펙이며, 로컬 GPU(`RTX 5060 8GB`) 및 무료/저비용 환경에서 실시간 서빙이 불가능합니다.
  - *`Kanana-1.5-8B` / `EXAONE-3.5-7.8B`:* 한국어 문체는 매우 자연스럽지만, Unsloth 공식 사전 양자화 및 `save_pretrained_gguf` 변환 파이프라인에서 토크나이저/RAM 리스크가 더 큽니다.
  - **최종 선택 (`unsloth/Qwen2.5-Coder-7B-Instruct-bnb-4bit` + `bigcode/commitpackft` MIT 500쌍):**
    1. **저작권 클린 외부 데이터셋:** 자체 템플릿 65쌍의 과적합·저작권 우려를 없애기 위해, HuggingFace 공식 MIT 라이선스 실제 Python 버그 수정 커밋 데이터셋(`bigcode/commitpackft`, python) 500건을 스트리밍 정제해 노스포일러 JSON SFT 학습에 사용했습니다.
    2. **작업 특화성:** Python Traceback·코드 버그 원인 파악에 최적화된 7B 코드 전용 Instruct 모델입니다(`Qwen3` 계열에는 7~8B Coder 전용 모델이 부재).
    3. **경량성 & 즉시 응답:** GGUF(`Q4_K_M`) 양자화 시 ~4.7GB로 **로컬 8GB VRAM GPU(Ollama)에서도 1~2초대 추론**이 가능합니다.
    4. **JSON 안정성 & 변환 신뢰성:** `<think>` 태그 간섭 없이 엄격한 JSON 출력에 유리하며, Unsloth 공식 4-bit + GGUF 변환이 검증되어 학습→서빙 파이프라인 리스크가 가장 낮습니다.

---

## ADR-02. 임베딩 모델(`bge-m3` 1024차원) & Hybrid RAG (`pgvector` + BM25 RRF)

- **왜 Hybrid RAG가 필요한가?**
  - 지식 DB(`public.rag_documents`)에는 **한국어 기술 블로그(토스·카카오·우아한형제들)**, **영문 채용 JD(Anthropic·Datadog)**, 그리고 **`ERR_4091`, `GraphRecursionError` 같은 정확한 에러 코드**가 혼재되어 있습니다.
  - Dense 벡터 단독은 정확한 에러코드·식별자 매칭에 약하고, BM25 키워드 단독은 *"다른 회사 고객 문서가 섞여 나옴"* 같은 한국어 패러프레이즈 질의를 놓칩니다.
- **검토한 대안 vs 최종 선택 근거:**
  - *`nomic-embed-text` (768차원):* 가볍지만 영어 중심 모델이라 한국어 기술 문서 의미 검색 성능이 아쉽습니다.
  - **최종 선택 (`ollama:bge-m3` 1024차원 + Supabase `pgvector` HNSW + `tsvector` BM25 RRF):**
    - 한·영 혼합 및 8192 긴 컨텍스트에 최강인 `bge-m3`를 채택하고, `match_rag_hybrid()` SQL RPC로 RRF 결합을 구현했습니다.
    - **20-쿼리(키워드 12 + 한국어 패러프레이즈 8) 실측 결과:** BM25 단독 `Hit@5 95.0%` → `bge-m3` 도입 후 **`Hit@5 100.0%`, `MRR@5 0.9625`, 평균 지연 `27.75ms`**를 달성했습니다.

---

## ADR-03. 월간 채용 트렌드 기반 데이터 파이프라인 (무단 크롤링 배제)

- **왜 월간 트렌드 분석 파이프라인이 필요한가?**
  - AI/LLM 채용 시장의 핵심 스택은 분기마다 바뀝니다. 과거 고정 문제집만 제공하면 실무 시뮬레이터로서의 설득력이 떨어집니다.
  - 동시에 원티드·잡코리아 등의 무단 크롤링은 약관·법적 리스크가 크므로 배제했습니다.
- **최종 선택 (`fetch_sources.py` → `monthly_trend_analyzer.py` → `build_chapters.py`):**
  - **공식 공개 소스만 수집:** 기업 공식 엔지니어링 블로그 RSS + Greenhouse 공개 Read-Only JSON API만 수집하며, 모든 문서에 `metadata.source_url`과 `trend_month (YYYY-MM)`를 기록합니다.
  - **실측 기반 출제 근거:** `2026-12` 수집 40건 분석 결과 `AI Agent & Orchestration (32%)`, `Fine-tuning (20%)`, `MLOps (20%)`, `Security/Guardrails (16%)` 순으로 수요가 집계되어, 이를 챕터 우선순위와 RAG `filter_month` 검색에 직접 반영했습니다.
  - **3중 자동 검증 CI:** GitHub Actions에서 `Zod` 스키마 + `Python ast.parse()` 패치 문법 검사 + 보스 교차 참조 검증을 통과한 챕터만 `manifest.json` OTA로 배포됩니다.

---

## ADR-04. `LLMProvider` 듀얼 어댑터 & 게임 템포 0ms 분리

- **왜 필요한가?**
  - 1인 개발 포트폴리오에서 GPU 서버를 24시간 띄워두는 것은 비용상 비현실적이며, 미니게임 도중 LLM 응답을 기다리면 15~25초 하이퍼 템포가 완전히 망가집니다.
- **최종 선택:**
  - **플레이 중 LLM 호출 0회:** 4대 미니게임과 FSM은 100% 클라이언트 로컬(`rAF` 드리프트 없는 타이머 + `isSubmitting` 뮤텍스 락)로 0ms 구동합니다.
  - **듀얼 어댑터 (`providers.py`):** 로컬 개발·정량 벤치마크는 `LocalOllamaProvider`(₩0), 백엔드 미실행 데모 환경은 프론트엔드 단독 폴백, 라이브 배포는 클라우드 경량 API로 환경변수(`LLM_PROVIDER`) 1줄 전환이 가능하게 설계했습니다.

---

## ADR-05. Supabase RLS + FastAPI `service_role` 치트 방지 구조

- **왜 필요한가?**
  - 브라우저에서 Supabase `anon` 키로 직접 리더보드 `INSERT/UPDATE`를 열어두면 개발자 도구에서 1초 만에 점수를 조작할 수 있습니다.
- **최종 선택:**
  - `public.leaderboard`와 `public.rag_documents`에 RLS를 활성화하고, 클라이언트(`publishable`/`anon`)에는 **`SELECT` 권한만 허용**했습니다.
  - 쓰기는 오직 FastAPI `/api/leaderboard/submit`에서 **Sanity Check**(`solved_count >= MIN_SOLVED`, `play_time_sec >= solved_count * 3`, `4000 <= boss_clear_ms <= 65000`)와 `slowapi` 레이트 리밋을 통과한 요청만 `SUPABASE_SERVICE_ROLE_KEY`로 Upsert합니다. (Supabase Security Advisor 경고 **0건** 검증 완료)

---

## ADR-06. 관절형 SVG 마네킹(`CharacterRig`) + 4단계 JD 기반 온보딩

- **왜 필요한가?**
  - 이미지 에셋 제작에 시간을 빼앗겨 핵심 AI 파이프라인이 미완성되는 함정을 피하면서도, 《거지키우기》 특유의 시각적 성장 쾌감(파리 날리는 고시원 → 네온 원룸 · 동료 합류 · 컷인)을 전달해야 했습니다.
- **최종 선택:**
  - `CharacterRig.tsx`를 props 기반 관절형 SVG 마네킹으로 분리해 추후 `.webp` 아트워크로 내부만 무중단 교체 가능하게 설계했습니다.
  - 온보딩 4단계에서 **3대 직무 × 5대 기업 아키타입**을 실제 채용 JD 근거와 함께 매핑해, 직무별 인게임 특화 버프와 기업별 필수 스테이지 추천이 유기적으로 연동되도록 구현했습니다.
