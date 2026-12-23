"""
1단계 안전한 최소판 자동 회귀 테스트.
- 비공개 레포 차단
- 주요 비밀 키 패턴(sk-proj-, sk-ant-, github_pat_, ghp_, AIza) 완전 마스킹
- 클래스 전용 파일의 메서드 추출
- 오탐 방지(httpx, requests.get(..., timeout=5).json().get('k'), except FileNotFoundError: pass)
"""

import unittest
from unittest.mock import patch

from app import repo_scanner


class TestRepoScannerStage1(unittest.TestCase):
    def setUp(self) -> None:
        repo_scanner._REPO_CACHE.clear()

    def test_private_repo_is_rejected(self) -> None:
        """비공개(private=True) 레포는 즉시 예외를 발생시켜야 한다."""
        with patch.object(repo_scanner, "_gh_get_json", return_value={"private": True, "default_branch": "main"}):
            with self.assertRaises(ValueError) as ctx:
                repo_scanner.scan_public_github_repo("owner/secret-repo")
        self.assertIn("비공개", str(ctx.exception))

    def test_secrets_are_redacted_and_warned(self) -> None:
        """주요 API 키/토큰 원문은 절대 남지 않고 마스킹 + 폐기 안내가 반환돼야 한다."""
        raw_secrets = [
            "sk-proj-1234567890abcdef1234567890",
            "sk-ant-api03-abcdef1234567890abcd",
            "github_pat_11ABCDEF0123456789012345",
            "ghp_1234567890abcdefghij1234",
            "AIzaSyD1234567890abcdefghijk",
        ]
        src = "\n".join(f'KEY_{i} = "{val}"' for i, val in enumerate(raw_secrets))
        safe_src, warnings = repo_scanner.find_and_redact_secrets(src, "app/config.py")

        self.assertEqual(len(warnings), len(raw_secrets))
        for secret in raw_secrets:
            self.assertNotIn(secret, safe_src)
        self.assertIn("***REDACTED***", safe_src)

    def test_class_only_file_extracts_methods_skipping_dunder(self) -> None:
        """클래스만 있는 파일에서도 __init__은 건너뛰고 핵심 메서드를 선별해야 한다."""
        src = """
class PipelineService:
    def __init__(self, client):
        self.client = client

    def run_batch(self, items):
        results = []
        for item in items:
            if item:
                results.append(self.client.process(item))
        return results
"""
        funcs = repo_scanner.extract_candidate_functions(src, "app/service.py")
        self.assertEqual(len(funcs), 1)
        self.assertEqual(funcs[0]["function_name"], "PipelineService.run_batch")

    def test_no_false_positive_for_httpx_chained_get_or_specific_except(self) -> None:
        """httpx, timeout 있는 체이닝 .get(), 구체적 FileNotFoundError pass는 오탐이 없어야 한다."""
        src = """
import httpx
import requests

def fetch_safe(url, path):
    r1 = httpx.get(url)
    val = requests.get(url, timeout=5).json().get("k")
    try:
        open(path).read()
    except FileNotFoundError:
        pass
    return val or r1.status_code
"""
        funcs = repo_scanner.extract_candidate_functions(src, "app/safe.py")
        self.assertEqual(len(funcs), 1)
        self.assertIsNone(funcs[0]["watchpoint"])

    def test_detects_real_requests_missing_timeout_and_bare_except(self) -> None:
        """실제 requests.post timeout 누락과 bare except는 면접 확인 지점으로 잡혀야 한다."""
        src = """
import requests

def call_api(url, payload):
    if not url:
        return None
    resp = requests.post(url, json=payload)
    return resp.json()

def risky_parse(raw):
    try:
        return int(raw)
    except:
        return 0
"""
        funcs = repo_scanner.extract_candidate_functions(src, "app/risky.py")
        by_name = {f["function_name"]: f for f in funcs}
        self.assertIsNotNone(by_name["call_api"]["watchpoint"])
        self.assertIn("timeout", by_name["call_api"]["watchpoint"]["topic"])
        self.assertIsNotNone(by_name["risky_parse"]["watchpoint"])
        self.assertIn("bare except", by_name["risky_parse"]["watchpoint"]["topic"])


if __name__ == "__main__":
    unittest.main()
