"""
Monthly batch source collector (No unauthorized scraping).
Fetches only official RSS feeds and public Greenhouse/Lever JSON APIs.
"""

import json
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

OUT_PATH = Path(__file__).resolve().parent / "sources_snapshot.json"

RSS_FEEDS = [
    ("langchain_blog", "https://blog.langchain.dev/rss/"),
    ("huggingface_blog", "https://huggingface.co/blog/feed.xml"),
    ("toss_tech", "https://toss.tech/rss.xml"),
]

# Public Greenhouse job boards (read-only public JSON API)
GREENHOUSE_BOARDS = [
    ("anthropic", "https://boards-api.greenhouse.io/v1/boards/anthropic/jobs"),
]


def fetch_rss(name: str, url: str, limit: int = 5) -> list[dict]:
    items: list[dict] = []
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "hotfix-tycoon-batch/1.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            root = ET.fromstring(resp.read())
        for elem in root.findall(".//item")[:limit]:
            title = (elem.findtext("title") or "").strip()
            link = (elem.findtext("link") or "").strip()
            if title:
                items.append({"source": name, "type": "rss", "title": title, "url": link})
    except Exception as exc:
        items.append({"source": name, "type": "rss_error", "error": str(exc)})
    return items


def fetch_greenhouse(name: str, url: str, limit: int = 5) -> list[dict]:
    items: list[dict] = []
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "hotfix-tycoon-batch/1.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        for job in data.get("jobs", [])[:limit]:
            items.append(
                {
                    "source": name,
                    "type": "greenhouse_jd",
                    "title": job.get("title", ""),
                    "url": job.get("absolute_url", ""),
                }
            )
    except Exception as exc:
        items.append({"source": name, "type": "jd_error", "error": str(exc)})
    return items


def main() -> None:
    collected: list[dict] = []
    for name, url in RSS_FEEDS:
        collected.extend(fetch_rss(name, url))
    for name, url in GREENHOUSE_BOARDS:
        collected.extend(fetch_greenhouse(name, url))

    payload = {
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "count": len(collected),
        "items": collected,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved {len(collected)} source records -> {OUT_PATH}")


if __name__ == "__main__":
    main()
