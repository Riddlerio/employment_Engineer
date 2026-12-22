"""
Official public source collector (No unauthorized scraping).
Collects title, official source_url, and clean text excerpts from:
  1) Official Engineering Blog RSS/Atom feeds
  2) Public Greenhouse Read-Only Job Board JSON APIs (AI/ML/LLM roles)
"""

import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

OUT_PATH = Path(__file__).resolve().parent / "sources_snapshot.json"

RSS_FEEDS = [
    ("toss_tech", "https://toss.tech/rss.xml"),
    ("kakao_tech", "https://tech.kakao.com/feed/"),
    ("woowahan_tech", "https://techblog.woowahan.com/feed/"),
    ("langchain_blog", "https://blog.langchain.dev/rss/"),
    ("huggingface_blog", "https://huggingface.co/blog/feed.xml"),
]

GREENHOUSE_BOARDS = [
    ("anthropic", "https://boards-api.greenhouse.io/v1/boards/anthropic/jobs?content=true"),
    ("datadog", "https://boards-api.greenhouse.io/v1/boards/datadog/jobs?content=true"),
]

AI_TITLE_RE = re.compile(r"(ai|llm|ml|machine learning|data scientist|research|agent|rag|inference)", re.I)


def strip_html(raw: str, max_len: int = 1200) -> str:
    text = html.unescape(raw or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:max_len]


def fetch_rss(name: str, url: str, limit: int = 6) -> list[dict]:
    items: list[dict] = []
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "hotfix-tycoon-batch/1.0"})
        with urllib.request.urlopen(req, timeout=12) as resp:
            root = ET.fromstring(resp.read())

        # Support both RSS <item> and Atom <entry>
        entries = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
        for elem in entries[:limit]:
            title = (
                elem.findtext("title")
                or elem.findtext("{http://www.w3.org/2005/Atom}title")
                or ""
            ).strip()
            link = (elem.findtext("link") or "").strip()
            if not link:
                link_el = elem.find("{http://www.w3.org/2005/Atom}link")
                if link_el is not None:
                    link = (link_el.attrib.get("href") or "").strip()
            desc = (
                elem.findtext("description")
                or elem.findtext("{http://www.w3.org/2005/Atom}summary")
                or elem.findtext("{http://www.w3.org/2005/Atom}content")
                or ""
            )
            pub_date = (
                elem.findtext("pubDate")
                or elem.findtext("{http://www.w3.org/2005/Atom}published")
                or ""
            ).strip()
            if title and link:
                items.append(
                    {
                        "source": name,
                        "type": "tech_blog_rss",
                        "title": title,
                        "url": link,
                        "published_at": pub_date,
                        "content": strip_html(desc, 1000) or title,
                    }
                )
    except Exception as exc:
        print(f"[warn] RSS {name} skipped: {exc}")
    return items


def fetch_greenhouse(name: str, url: str, limit: int = 8) -> list[dict]:
    items: list[dict] = []
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "hotfix-tycoon-batch/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        jobs = data.get("jobs", [])
        ai_jobs = [j for j in jobs if AI_TITLE_RE.search(j.get("title", ""))] or jobs
        for job in ai_jobs[:limit]:
            title = (job.get("title") or "").strip()
            link = (job.get("absolute_url") or "").strip()
            content = strip_html(job.get("content", ""), 1400) or title
            if title and link:
                items.append(
                    {
                        "source": name,
                        "type": "greenhouse_jd",
                        "title": f"[{name.upper()} JD] {title}",
                        "url": link,
                        "published_at": str(job.get("updated_at") or ""),
                        "content": content,
                    }
                )
    except Exception as exc:
        print(f"[warn] Greenhouse {name} skipped: {exc}")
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
    print(f"Collected {len(collected)} official records -> {OUT_PATH}")


if __name__ == "__main__":
    main()
