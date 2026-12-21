# SPEC_MVP.md — 《AI 취준생 키우기: HOTFIX TYCOON》 (v0.5 MVP)

> **Agent Instructions:** Build a lean, production-grade **v0.5 Vertical Slice** of HOTFIX TYCOON inspired by the iconic **《거지키우기 (Beggar Life)》** mobile tycoon layout. Keep all core architectural foundations (FSM, Zod schemas, defensive guards, chapter auto-loader, mobile 9:16 UX, FastAPI/Supabase integration) intact so Phase 4–5 features can be plugged in later without refactoring. **For MVP visuals, DO NOT wait for image assets: render the protagonist, colleagues, and boss using a modular animated SVG Mannequin/Skeleton Rig (`CharacterRig.tsx`) with swappable props.**

## 1. MVP Scope (v0.5 Vertical Slice)

* **Target:** Playable end-to-end loop from **Tier 1 (취준생)** → **Tier 2 (스타트업)** via 1 Boss Rush.
* **Included Engines (2):** `CodeSniper` (tap bug line → fix block), `TuningConsole` (touch sliders → 350ms safe-range hold).
* **Included Chapters (2):** `ch01_langchain.json`, `ch02_rag.json` (5–10 scenarios each + 1 Startup CTO Boss).
* **Included Progression (Beggar Life Style Management):**
  * **장비 (Gear/Power):** 보급형 노트북 (×1) → RTX 4090 (×2.5, `TuningConsole` `safe_range` +20%)
  * **동료 (Alba/Colleagues):** 시니어 AI 개발자 (`CodeSniper` `hint_lines` highlight), MLOps 엔지니어 (1x Auto-Rollback + offline income)
  * **부동산/집 (Housing):** 고시원 (HP 3) → 원룸 (Boss HP +15%)
* **Deferred to v1.0:** `GraphWiring`, `TrafficDefense`, Cascading Boss modifiers, Tiers 3–4, Web ZIP uploader, final WebP character illustrations.

## 2. 《거지키우기》 Style Mobile Portrait Layout (`9:16`)

* **Zone A (Top ~55%):** Main Character Stage (`CharacterRig.tsx` protagonist + hired colleagues + floating `+₩` + room theme + Mini Alert Strip)
* **Zone B (Bottom ~45%):** 5-Tab Management Drawer (`💻 장비`, `👥 동료`, `🏠 부동산`, `💼 이직`, `🏆 랭킹`)
