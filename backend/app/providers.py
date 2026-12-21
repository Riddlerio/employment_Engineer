import json
import os
from typing import Protocol, TypeVar
import httpx
from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class LLMProvider(Protocol):
    name: str

    def generate_json(self, system_prompt: str, user_prompt: str, schema: type[T]) -> T | None: ...


class LocalOllamaProvider:
    """Calls local Ollama (/api/chat) with strict JSON format & Pydantic validation."""

    def __init__(self) -> None:
        self.base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
        self.model = os.getenv("OLLAMA_MODEL", "qwen3-coder:8b")
        self.name = f"ollama:{self.model}"

    def generate_json(self, system_prompt: str, user_prompt: str, schema: type[T]) -> T | None:
        payload = {
            "model": self.model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.2, "num_predict": 380},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        # 2 attempts max to recover occasional malformed JSON from local 8B models
        for _ in range(2):
            try:
                res = httpx.post(f"{self.base_url}/api/chat", json=payload, timeout=25.0)
                res.raise_for_status()
                content = res.json()["message"]["content"]
                return schema.model_validate(json.loads(content))
            except Exception:
                continue
        return None


class MockLLMProvider:
    """Deterministic zero-cost fallback when LLM_PROVIDER=mock or Ollama is offline."""

    name = "mock"

    def generate_json(self, system_prompt: str, user_prompt: str, schema: type[T]) -> T | None:
        _ = (system_prompt, user_prompt, schema)
        return None


def get_llm_provider() -> LLMProvider:
    mode = os.getenv("LLM_PROVIDER", "mock").strip().lower()
    if mode == "ollama":
        return LocalOllamaProvider()
    # shortcut: cloud provider stubbed until user supplies API key, add Gemini/OpenAI adapter here
    return MockLLMProvider()
