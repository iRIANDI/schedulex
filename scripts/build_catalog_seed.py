#!/usr/bin/env python3
"""
build_catalog_seed.py — Mirror of app/scripts/parse-skills.ts for environments without Node/tsx.
Generates app/src/lib/skills-data.ts, app/src/lib/schedule-catalog-seed.ts,
and app/public/data/schedule-catalog-seed.json directly from app/content/skills/*/SKILL.md
with deterministic 26-char Crockford Base32 ULID primary keys and 5-band Age Progression.
"""

import json
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = ROOT / "app" / "content" / "skills"
OUT_SKILLS_TS = ROOT / "app" / "src" / "lib" / "skills-data.ts"
OUT_SEED_TS = ROOT / "app" / "src" / "lib" / "schedule-catalog-seed.ts"
OUT_SEED_JSON = ROOT / "app" / "public" / "data" / "schedule-catalog-seed.json"

CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

STOP_WORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "your", "you",
    "are", "how", "what", "when", "who", "use", "using", "dan", "yang", "untuk",
    "dengan", "dari", "pada", "atau", "akan", "bisa", "dalam", "cara",
}

BAND_BOUNDS = {
    "6-9": (6, 9),
    "10-12": (10, 12),
    "13-15": (13, 15),
    "16-18": (16, 18),
    "19+": (19, 99),
}

BAND_PATTERNS = [
    ("6-9", re.compile(r"\b6\s*[-–]\s*9\b")),
    ("10-12", re.compile(r"\b10\s*[-–]\s*12\b")),
    ("13-15", re.compile(r"\b13\s*[-–]\s*15\b")),
    ("16-18", re.compile(r"\b16\s*[-–]\s*18\b")),
    ("19+", re.compile(r"\b19\s*(?:[-–]\s*25)?\+")),
]

SKILL_SYNONYMS: dict[str, list[str]] = {
    "00-learning-how-to-learn": ["cara belajar cepat", "meta-skill", "active recall", "spaced repetition", "feynman", "leitner"],
    "01-k12-mathematics": ["matematika", "logika kuantitatif", "pecahan", "aljabar", "probabilitas"],
    "01-k12-languages": ["bahasa inggris", "english", "storytelling", "presentasi", "bilingual"],
    "02-ai-ml-learning": ["literasi ai", "3 layers of ai literacy", "socratic tutor", "scratch", "python", "produk digital"],
    "02-music-arts": ["piano", "musik", "pola", "tangga nada", "deliberate practice"],
    "02-business-economics-tutor": ["bisnis", "ekonomi", "kewirausahaan", "eksperimen bisnis mini", "modal", "untung"],
    "04-tech-career": ["coding", "scratch", "python", "produk digital", "leverage"],
    "04-fullstack-webapp": ["pembuatan produk digital", "aplikasi web", "fullstack", "software", "leverage"],
    "05-communication-skills": ["komunikasi", "storytelling", "presentasi 5 menit", "public speaking"],
    "05-negotiation-persuasion": ["negosiasi", "persuasi", "win-win", "batna"],
    "05-emotional-intelligence": ["empati", "kecerdasan emosi", "resilience"],
    "05-social-intelligence": ["kecerdasan sosial", "kerja tim", "kolaborasi"],
    "06-athletics-sports": ["olahraga", "badminton", "berenang", "renang", "stamina"],
    "06-creativity-innovation": ["inovasi", "kreativitas", "scamper", "1 masalah per minggu"],
    "06-critical-thinking": ["berpikir kritis", "logika", "verifikasi fakta"],
    "06-financial-literacy": ["literasi keuangan", "compound interest", "persepuluhan", "berbagi", "tabungan", "investasi", "belanja", "aset vs liabilitas"],
    "06-entrepreneurship-leverage": ["kewirausahaan", "miliarder", "leverage", "compound interest", "eksperimen bisnis mini"],
    "06-health-wellness": ["manajemen energi", "kesehatan", "tidur 9 jam", "istirahat", "sabat"],
}


def deterministic_ulid(canonical_key: str, order_bucket_ms: int = 1700000000000) -> str:
    seeds = (0x811C9DC5, 0x9E3779B1, 0x85EBCA77)
    hashes = []
    for idx, seed in enumerate(seeds):
        h = seed & 0xFFFFFFFF
        for ch in f"{idx}:{canonical_key}":
            h ^= ord(ch)
            h = (h * 0x01000193) & 0xFFFFFFFF
        h ^= h >> 16
        h = (h * 0x85EBCA6B) & 0xFFFFFFFF
        h ^= h >> 13
        h = (h * 0xC2B2AE35) & 0xFFFFFFFF
        h ^= h >> 16
        hashes.append(h & 0xFFFFFFFF)

    b = [
        (hashes[0] >> 24) & 0xFF, (hashes[0] >> 16) & 0xFF, (hashes[0] >> 8) & 0xFF, hashes[0] & 0xFF,
        (hashes[1] >> 24) & 0xFF, (hashes[1] >> 16) & 0xFF, (hashes[1] >> 8) & 0xFF, hashes[1] & 0xFF,
        (hashes[2] >> 24) & 0xFF, (hashes[2] >> 16) & 0xFF,
    ]
    t = max(0, int(order_bucket_ms))
    t_out = ""
    for _ in range(10):
        t_out = CROCKFORD[t % 32] + t_out
        t //= 32

    r_out = ""
    buf = 0
    bits = 0
    for byte in b:
        buf = (buf << 8) | byte
        bits += 8
        while bits >= 5:
            bits -= 5
            r_out += CROCKFORD[(buf >> bits) & 31]
    return t_out + r_out


def tokenize_search_text(text: str) -> list[str]:
    cleaned = re.sub(r"[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+", " ", text.lower())
    words = [w for w in cleaned.split() if len(w) >= 2 and w not in STOP_WORDS]
    tokens: list[str] = []
    seen: set[str] = set()
    for word in words:
        if word not in seen:
            seen.add(word)
            tokens.append(word)
        max_pref = min(len(word), 6)
        for length in range(2, max_pref):
            pref = word[:length]
            if pref not in seen:
                seen.add(pref)
                tokens.append(pref)
        if len(tokens) >= 80:
            break
    return tokens


def infer_category(slug: str, text: str) -> str:
    low = slug.lower()
    if any(k in low for k in ("learning-how-to-learn", "tutor-persona", "critical", "creativity")):
        return "learning_meta"
    if any(k in low for k in ("math", "stem", "data-analysis-stats")):
        return "math"
    if any(k in low for k in ("music", "arts-design")):
        return "music"
    if any(k in low for k in ("athletics", "sports")):
        return "sports"
    if any(k in low for k in ("ai-ml", "fullstack", "tech-career")):
        return "ai_tech"
    if any(k in low for k in ("financial", "entrepreneur", "business", "finance", "consulting")):
        return "finance_biz"
    if any(k in low for k in ("communication", "languages", "negotiation", "social", "emotional", "cross-cultural", "interview")):
        return "communication"
    if any(k in low for k in ("health", "wellness", "medical")):
        return "wellness"
    if any(k in low for k in ("k12", "exam", "university", "academic", "research", "literature", "civil-service", "humanities")):
        return "school"
    return "learning_meta"


def parse_skill_md(content: str) -> dict[str, str]:
    text = content.replace("\r\n", "\n")
    section_names = ["Description", "Triggers", "Methodology", "Instructions", "Age Progression", "Examples", "References"]
    pattern = re.compile(rf"^(?:#{{1,2}}\s+)?({'|'.join(section_names)})\s*$", re.IGNORECASE | re.MULTILINE)
    first_line = re.sub(r"^#\s+", "", text.split("\n")[0]).strip()
    matches = [(m.group(1).lower(), m.start()) for m in pattern.finditer(text)]
    sections: dict[str, str] = {}
    for i, (name, idx) in enumerate(matches):
        start = text.find("\n", idx) + 1
        end = matches[i + 1][1] if i + 1 < len(matches) else len(text)
        sections[name] = text[start:end].strip()
    return {
        "title": first_line,
        "description": sections.get("description", ""),
        "triggers": sections.get("triggers", ""),
        "methodology": sections.get("methodology", ""),
        "instructions": sections.get("instructions", ""),
        "ageProgression": sections.get("age progression", ""),
        "examples": sections.get("examples", ""),
        "references": sections.get("references", ""),
    }


def parse_bullets(section: str) -> list[tuple[str, str]]:
    items = []
    for raw in section.splitlines():
        line = raw.strip()
        if not line.startswith("- "):
            continue
        body = line[2:].strip()
        m = re.match(r"^\*\*([^*]+)\*\*\s*(?:(?:[—–:]|\s-\s)\s*)?(.*)$", body)
        if m:
            items.append((m.group(1).strip(), (m.group(2) or m.group(1)).strip()))
        elif len(body) > 6:
            parts = re.split(r"(?:\s+[—–-]\s+|:\s+)", body, maxsplit=1)
            clean_title = parts[0].strip()
            items.append((clean_title if len(clean_title) <= 84 else clean_title[:81].strip() + "…", body))
    return items


def parse_instruction_modules(section: str) -> list[tuple[str, str]]:
    results = []
    lines = section.splitlines()
    for i, raw in enumerate(lines):
        m = re.match(r"^#{3,4}\s+(.+)$", raw.strip())
        if not m:
            continue
        title = m.group(1).replace("**", "").strip()
        low = title.lower()
        if any(skip in low for skip in ("core behavior", "core principles", "progress tracking", "what not to do")):
            continue
        snippets = []
        for j in range(i + 1, min(len(lines), i + 6)):
            nxt = lines[j].strip()
            if nxt.startswith("#"):
                break
            if nxt:
                snippets.append(nxt.replace("**", ""))
        results.append((title, " ".join(snippets)[:220] or title))
    return results


def parse_age_progression(section: str) -> dict[str, str]:
    guidance: dict[str, str] = {}
    if not section:
        return guidance
    for raw in section.splitlines():
        line = raw.strip()
        if not line.startswith("- "):
            continue
        for key, pat in BAND_PATTERNS:
            if pat.search(line):
                clean = re.sub(r"^-\s*\*\*[^*]+\*\*\s*:?\s*", "", line)
                clean = re.sub(r"^-\s*", "", clean).strip()
                guidance[key] = clean
    return guidance


def build_catalog_objects(skill: dict, now_iso: str) -> list[dict]:
    objs = []
    slug = skill["slug"]
    phase = skill["phase"]
    title = skill["title"]
    desc = skill["description"]
    category = infer_category(slug, f"{title} {desc}")
    min_age, max_age, band_key = (6, 18, "all") if phase == 1 else (6, 99, "all")
    age_guidance = parse_age_progression(skill.get("ageProgression", ""))
    synonyms = SKILL_SYNONYMS.get(slug, [])
    kw_blob = " ".join(synonyms)
    sabbath_allowed = category == "wellness" or "music" in slug or "emotional" in slug or "health" in slug

    def make_entry(cat_key: str, tier: int, base: dict) -> dict:
        bucket = 1700000000000 + tier * 10000000 + phase * 100000
        search_kw = " ".join(x for x in [kw_blob, *base["tags"]] if x)
        tokens = tokenize_search_text(f"{base['title']} {base['summary']} {base['parentSkillSlug']} {search_kw}")
        return {"id": deterministic_ulid(cat_key, bucket), "catalogKey": cat_key, **base, "searchKeywords": search_kw, "tokens": tokens}

    extra_ag = {"ageGuidance": age_guidance} if age_guidance else {}

    objs.append(make_entry(f"skill:{slug}", 0, {
        "slug": slug, "parentSkillSlug": slug, "phase": phase, "objectKind": "skill",
        "title": title, "summary": desc[:280], "category": category,
        "minAge": min_age, "maxAge": max_age, "ageBandKey": band_key,
        "defaultDurationMin": 30, "sabbathAllowed": sabbath_allowed,
        "tags": list(dict.fromkeys([slug, f"phase-{phase}", category, *synonyms[:6]])),
        **extra_ag, "version": 1, "updatedAt": now_iso,
    }))

    for b_key, b_desc in age_guidance.items():
        b_min, b_max = BAND_BOUNDS[b_key]
        objs.append(make_entry(f"age:{slug}:{b_key}", 1, {
            "slug": f"{slug}-age-{b_key}", "parentSkillSlug": slug, "phase": phase, "objectKind": "age_milestone",
            "title": f"{title} [{b_key} thn]", "summary": b_desc, "category": category,
            "minAge": b_min, "maxAge": b_max, "ageBandKey": b_key,
            "defaultDurationMin": 30, "sabbathAllowed": sabbath_allowed,
            "tags": [slug, f"age-{b_key}", category, *synonyms[:3]],
            "ageGuidance": {b_key: b_desc}, "version": 1, "updatedAt": now_iso,
        }))

    for idx, (mod_title, mod_sum) in enumerate(parse_instruction_modules(skill["instructions"])):
        objs.append(make_entry(f"mod:{slug}:{idx}", 2, {
            "slug": f"{slug}-mod-{idx}", "parentSkillSlug": slug, "phase": phase, "objectKind": "module",
            "title": f"{mod_title} — {title}", "summary": mod_sum, "category": category,
            "minAge": min_age, "maxAge": max_age, "ageBandKey": band_key,
            "defaultDurationMin": 30, "sabbathAllowed": sabbath_allowed,
            "tags": [slug, "module", category, *synonyms[:3]],
            **extra_ag, "version": 1, "updatedAt": now_iso,
        }))

    for idx, (m_title, m_sum) in enumerate(parse_bullets(skill["methodology"])):
        objs.append(make_entry(f"meth:{slug}:{idx}", 3, {
            "slug": f"{slug}-meth-{idx}", "parentSkillSlug": slug, "phase": phase, "objectKind": "methodology",
            "title": f"{m_title} ({title})", "summary": m_sum[:240], "category": category,
            "minAge": min_age, "maxAge": max_age, "ageBandKey": band_key,
            "defaultDurationMin": 25, "sabbathAllowed": sabbath_allowed,
            "tags": [slug, "methodology", category, *synonyms[:3]],
            **extra_ag, "version": 1, "updatedAt": now_iso,
        }))

    return objs


def main() -> None:
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    skills, catalog_objects = [], []
    for entry in sorted(CONTENT_DIR.iterdir()):
        if not entry.is_dir():
            continue
        skill_md = entry / "SKILL.md"
        if not skill_md.is_file():
            continue
        parsed = parse_skill_md(skill_md.read_text(encoding="utf-8"))
        phase_m = re.match(r"^(\d{2})-", entry.name)
        phase = int(phase_m.group(1)) if phase_m else 0
        skill = {"slug": entry.name, "phase": phase, **parsed}
        skills.append(skill)
        catalog_objects.extend(build_catalog_objects(skill, now_iso))

    OUT_SKILLS_TS.write_text(
        "// Auto-generated by scripts/parse-skills.ts — DO NOT EDIT\n"
        'import { Skill } from "@/types/skill";\n\n'
        f"export const skills: Skill[] = {json.dumps(skills, indent=2, ensure_ascii=False)};\n",
        encoding="utf-8",
    )
    OUT_SEED_TS.write_text(
        "// Auto-generated by scripts/parse-skills.ts — DO NOT EDIT\n"
        'import type { ScheduleCatalogObject } from "@/types/schedule";\n\n'
        f"export const scheduleCatalogSeed: ScheduleCatalogObject[] = {json.dumps(catalog_objects, indent=2, ensure_ascii=False)};\n",
        encoding="utf-8",
    )
    OUT_SEED_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_SEED_JSON.write_text(
        json.dumps({"version": 2, "generatedAt": now_iso, "count": len(catalog_objects), "items": catalog_objects}, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"Generated {len(skills)} skills and {len(catalog_objects)} ULID schedule catalog objects.")


if __name__ == "__main__":
    main()
