"""Free PowerShell RSS-to-Editorial Synthesizer for VIGIL Global.
Usage:
  pip install feedparser google-genai
  $env:GEMINI_API_KEY="YOUR_FREE_GOOGLE_AI_STUDIO_KEY"
  python generate_news.py
"""
import datetime, json, os, re, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path

FEEDS = [
    ("BBC Africa", "Africa", "https://bbci.co.uk"),
    ("Al Jazeera World", "Global", "https://aljazeera.com"),
    ("Premium Times Nigeria", "Nigeria", "https://premiumtimesng.com"),
    ("Channels TV", "Nigeria", "https://channelstv.com")
]

PROMPT_TEMPLATE = """ROLE:
You are the Lead Editorial Guide for VIGIL Global, a global and community news platform dedicated to education, human unity, and future world security. Transform raw verified news facts into original, constructive journalism that heals news fatigue and keeps readers engaged on our site.

STRICT RULES:
1. NO COPYRIGHT INFRINGEMENT: Never copy sentences or phrasing from the source. Write 100% original prose.
2. UNIVERSAL & INCLUSIVE TONE: Never use religious dogma, divisive political labels, or the word "metaphysical". Blend behavioral science, psychology, systems thinking, and universal human values (empathy, shared stewardship, interconnectedness).
3. KEEP READERS ON-SITE: Credit the original news agency naturally in the text without telling readers to leave the site.

Return ONLY valid JSON with keys:
"column" ("The Global Ripple" or "Root Cause"),
"title" (inspiring, solution-focused headline),
"grounded_facts" (objective 1-2 paragraph summary + 2 background context sentences),
"deeper_pattern" (psychology, mindset & global ripple effect analysis),
"unifying_action" (practical science-backed community steps),
"reflection_question" (one open-ended question for readers).

RAW FACTS:
"""

def fetch_rss_items(url, limit=2):
    req = urllib.request.Request(url, headers={"User-Agent": "VIGIL-Global-Editorial/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        xml_bytes = resp.read()
    root = ET.fromstring(xml_bytes)
    items = []
    for item in root.findall(".//item")[:limit]:
        title = (item.findtext("title") or "").strip()
        desc = re.sub(r"<[^>]+>", " ", (item.findtext("description") or "")).strip()
        if title:
            items.append((title, desc[:900]))
    return items

def main():
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("Set $env:GEMINI_API_KEY='your_free_google_ai_studio_key' first, then run python generate_news.py")
        return
    from google import genai
    client = genai.Client(api_key=api_key)
    out_file = Path("data/synthesized_news.json")
    existing = json.loads(out_file.read_text(encoding="utf-8")) if out_file.exists() else []
    existing_ids = {a["id"] for a in existing}

    for source_name, region, feed_url in FEEDS:
        try:
            for raw_title, raw_desc in fetch_rss_items(feed_url, limit=1):
                slug = re.sub(r"[^a-z0-9]+", "-", raw_title.lower()).strip("-")[:50]
                if slug in existing_ids:
                    continue
                print(f"Synthesizing [{source_name}]: {raw_title}")
                raw_facts = f"Source: {source_name}\nHeadline: {raw_title}\nSummary: {raw_desc}"
                resp = client.models.generate_content(model="gemini-2.5-flash", contents=PROMPT_TEMPLATE + raw_facts)
                text = resp.text.strip().removeprefix("```json").removesuffix("```").strip()
                parsed = json.loads(text)
                existing.insert(0, {
                    "id": slug,
                    "column": parsed.get("column", "Root Cause"),
                    "region": region,
                    "title": parsed["title"],
                    "published_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                    "credit": f"Synthesized from reporting by {source_name}",
                    "grounded_facts": parsed["grounded_facts"],
                    "deeper_pattern": parsed["deeper_pattern"],
                    "unifying_action": parsed["unifying_action"],
                    "reflection_question": parsed["reflection_question"]
                })
                existing_ids.add(slug)
        except Exception as exc:
            print(f"Skipped {source_name}: {exc}")

    out_file.write_text(json.dumps(existing[:40], indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Updated {out_file} ({len(existing[:40])} total articles). Review and run: git add data/synthesized_news.json; git commit -m 'Publish editorial synthesis'; git push")

if __name__ == "__main__":
    main()
