"""Deterministic legal text normalization, query parsing & verified metadata extraction."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from .config import MAX_QUERY_LEN, MIN_QUERY_LEN


class InvalidQueryError(ValueError):
    """Raised when a search query is empty, whitespace-only, non-string, or too short."""


_WHITESPACE = re.compile(r"\s+")
_TOKEN_RE = re.compile(r"[a-z0-9]+(?:\.[a-z0-9]+)*", re.IGNORECASE)

_STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "he",
        "in", "is", "it", "its", "of", "on", "or", "that", "the", "to", "was", "were",
        "will", "with", "this", "these", "those", "under", "involving", "against",
        "about", "case", "cases", "law", "indian", "supreme", "court", "high",
    }
)

# Verified metadata regexes (never fabricate values when absent)
_DATE_OF_JUDGMENT_RE = re.compile(
    r"\bdate\s+of\s+judgment\s*[:\-]?\s*(\d{1,2}[/\-.]\d{1,2}[/\-.]((?:19|20)\d{2}))\b",
    re.IGNORECASE,
)
_SUPREME_COURT_EXPLICIT_RE = re.compile(
    r"\bin\s+the\s+supreme\s+court\s+of\s+india\b|\bsupreme\s+court\s+of\s+india\b|"
    r"\b(?:civil|criminal)\s+appellate\s+jurisdiction\b|\bspecial\s+leave\s+petition\b|"
    r"\bcivil\s+appeal\s+(?:no|number)\b|\bcriminal\s+appeal\s+(?:no|number)\b|"
    r"\b(?:19\d\d|20[012]\d)\s+(?:\d+\s+)?(?:scc|scr|air\s+sc|jt|scale)\b|\bair\s+\d{4}\s+sc\b|\brf\s+\d{4}\s+sc\b",
    re.IGNORECASE,
)
_OTHER_COURT_HEADER_RE = re.compile(
    r"^(?:reportable\s+)?in\s+the\s+(?:high\s+court|district\s+court|sessions\s+court|tribunal|central\s+administrative|national\s+consumer)",
    re.IGNORECASE,
)
_ANY_COURT_RE = re.compile(r"\b(?:supreme\s+court|high\s+court|tribunal|sessions\s+court)\b", re.IGNORECASE)
_TITLE_PET_RESP_RE = re.compile(
    r"(?:petitioner|appellant|appellants)\s*[:\-]?\s*([a-z0-9.,&\s/'()\-]{2,110}?)\s+"
    r"(?:versus|vs\.?|v\.)\s+(?:respondent|respondents)?\s*[:\-]?\s*([a-z0-9.,&\s/'()\-]{2,110}?)"
    r"(?=\s+(?:date\s+of\s+judgment|bench|citation|citator|judgment|j\s+u\s+d\s+g\s+m\s+e\s+n\s+t|o\s+r\s+d\s+e\s+r|with\b|civil\b|criminal\b|\d+\.))",
    re.IGNORECASE,
)
_TITLE_VERSUS_FALLBACK_RE = re.compile(
    r"\b([a-z][a-z0-9.,&\s'\-]{2,70}?)\s+(?:appellant|petitioner)s?\s+(?:versus|vs\.?)\s+"
    r"([a-z][a-z0-9.,&\s'\-]{2,70}?)\s+(?:respondent)s?\b",
    re.IGNORECASE,
)

# Statutory & citation extractors
_CITATION_RE = re.compile(
    r"\b((?:19\d\d|20[012]\d)\s+(?:\d+\s+)?(?:air|scc|scr|scale|jt)\s+(?:supl\.?\s+)?\d+(?:\s+\d+)?)\b",
    re.IGNORECASE,
)
_IPC_BEFORE_NUM = re.compile(
    r"\b(?:i\.?p\.?c\.?|indian\s+penal\s+code)\s*(?:,?\s*(?:1860))?\s*(?:section|sec\.?|s\.|ss\.|u/s)?\s*(\d{1,3}[a-z]?)\b",
    re.IGNORECASE,
)
_NUM_BEFORE_IPC = re.compile(
    r"\b(?:section|sec\.?|s\.|ss\.|u/s)\s*(\d{1,3}[a-z]?(?:\s*(?:,|/|and)\s*\d{1,3}[a-z]?)*)\s*(?:of\s+(?:the\s+)?)?(?:i\.?p\.?c\.?|indian\s+penal\s+code)\b",
    re.IGNORECASE,
)
_CRPC_SECTION_RE = re.compile(
    r"\b(?:section|sec\.?|s\.|u/s)\s*(\d{1,3}[a-z]?)\s*(?:of\s+(?:the\s+)?)?(?:cr\.?p\.?c\.?|code\s+of\s+criminal\s+procedure)\b"
    r"|\b(?:cr\.?p\.?c\.?)\s*(?:section|sec\.?|s\.|u/s)?\s*(\d{1,3}[a-z]?)\b",
    re.IGNORECASE,
)
_ARTICLE_RE = re.compile(r"\b(?:article|art\.?)\s*(\d{1,3}[a-z]?)\b", re.IGNORECASE)
_SECTION_RE = re.compile(r"\b(?:section|sec\.?|u/s)\s*(\d{1,3}[a-z]?)\b", re.IGNORECASE)
_ACT_RE = re.compile(
    r"\b([a-z][a-z\s,&\-]{3,55}?\bact,?\s*(?:18|19|20)\d{2})\b",
    re.IGNORECASE,
)
_PENAL_NUM_LIST_SPLIT = re.compile(r"[,/\s]+|and", re.IGNORECASE)


def normalize_whitespace(text: Any) -> str:
    """Collapse arbitrary whitespace into single spaces cleanly."""
    if text is None:
        return ""
    s = str(text)
    if s.lower() == "nan":
        return ""
    return _WHITESPACE.sub(" ", s).strip()


def normalize_case_category(value: Any) -> str:
    cleaned = normalize_whitespace(value).lower()
    return cleaned if cleaned in ("civil", "criminal") else "unknown"


def normalize_case_type(value: Any) -> str:
    cleaned = normalize_whitespace(value).lower()
    return cleaned if cleaned else "unknown"


def classify_court_provenance(head_text: str) -> tuple[str, str, bool]:
    """Classify deciding court strictly from source header evidence without dataset-level assumptions.

    Returns (court_display, provenance_category, court_verified).
    """
    stripped = head_text.strip()
    if _OTHER_COURT_HEADER_RE.search(stripped):
        return "Non-Supreme Court header detected", "Verified other court", True
    if _SUPREME_COURT_EXPLICIT_RE.search(stripped):
        return "Supreme Court of India", "Verified Supreme Court", True
    if _ANY_COURT_RE.search(stripped):
        return "Court unclear from header (Jud-IPL record)", "Court unclear", False
    return "Insufficient court evidence in header (Jud-IPL record)", "Insufficient source evidence", False


def extract_verified_court(head_text: str) -> tuple[str, bool]:
    """Return verified court label strictly from explicit header/citation markers."""
    court_label, _, court_verified = classify_court_provenance(head_text)
    return court_label, court_verified


def extract_verified_date(head_text: str) -> tuple[str | None, int | None]:
    """Extract explicit judgment date & year when present cleanly."""
    m = _DATE_OF_JUDGMENT_RE.search(head_text)
    if not m:
        return None, None
    date_str = m.group(1)
    year = int(m.group(2))
    if 1950 <= year <= 2026:
        return date_str, year
    return date_str, None


def extract_verified_title(head_text: str, case_id: str, case_type: str) -> tuple[str, str]:
    """Extract party-vs-party case title when clearly parseable, else honest case-ID fallback."""
    snippet = normalize_whitespace(head_text[:900])
    # Trim leading Supreme Court docket/jurisdiction/case-number preamble before party names.
    docket_end = re.search(
        r"\b(?:civil|criminal|original|appellate)\s+jurisdiction\b.*?"
        r"(?:appeal|petition|reference|case)\s+(?:\(?[a-z.]+\)?\s+)?no\.?s?|number\s*[\w\-/]+\s+of\s+(?:19|20)\d{2}\s+",
        snippet,
        re.IGNORECASE,
    )
    if docket_end:
        snippet = snippet[docket_end.end():]
    else:
        slp_end = re.search(
            r"\b(?:arising\s+out\s+of\s+)?(?:s\.?l\.?p\.?|special\s+leave\s+petition)\b.*?\bof\s+(?:19|20)\d{2}\s+",
            snippet,
            re.IGNORECASE,
        )
        if slp_end:
            snippet = snippet[slp_end.end():]

    m = _TITLE_VERSUS_FALLBACK_RE.search(snippet) or _TITLE_PET_RESP_RE.search(snippet)
    if m:
        left = re.sub(r"\s+", " ", m.group(1)).strip(" .,:;-")
        right = re.sub(r"\s+", " ", m.group(2)).strip(" .,:;-")
        # Reject noise fragments or excessively long preamble sweeps.
        if 2 <= len(left) <= 75 and 2 <= len(right) <= 75:
            # Strip trailing 'petitioner'/'appellant' markers if present inside captured span.
            left = re.sub(r"\b(?:petitioner|appellant)s?$", "", left, flags=re.I).strip(" .")
            right = re.sub(r"\b(?:respondent)s?$", "", right, flags=re.I).strip(" .")
            if left and right:
                return f"{left.title()} vs. {right.title()}", "extracted_from_header"

    kind = case_type.title() if case_type != "unknown" else "Historical Case"
    return f"{kind} ({case_id})", "case_id_fallback"


def extract_citations(head_text: str, max_items: int = 5) -> list[str]:
    """Extract verified reporter citation strings present in the case header."""
    seen: list[str] = []
    for m in _CITATION_RE.finditer(head_text[:2500]):
        cit = normalize_whitespace(m.group(1)).upper()
        if cit not in seen:
            seen.append(cit)
        if len(seen) >= max_items:
            break
    return seen


def extract_legal_provisions(text: str) -> dict[str, list[str]]:
    """Extract normalized Indian legal provisions (IPC, CrPC, Articles, Acts, canonical keys)."""
    ipc_nums: list[str] = []
    for m in _IPC_BEFORE_NUM.finditer(text):
        num = m.group(1).upper()
        if num not in ipc_nums:
            ipc_nums.append(num)
    for m in _NUM_BEFORE_IPC.finditer(text):
        for tok in _PENAL_NUM_LIST_SPLIT.split(m.group(1)):
            t = tok.strip().upper()
            if t and re.fullmatch(r"\d{1,3}[A-Z]?", t) and t not in ipc_nums:
                ipc_nums.append(t)

    crpc_nums: list[str] = []
    for m in _CRPC_SECTION_RE.finditer(text):
        num = (m.group(1) or m.group(2) or "").upper()
        if num and num not in crpc_nums:
            crpc_nums.append(num)

    art_nums: list[str] = []
    for m in _ARTICLE_RE.finditer(text):
        num = m.group(1).upper()
        if num not in art_nums:
            art_nums.append(num)

    sec_nums: list[str] = []
    for m in _SECTION_RE.finditer(text):
        num = m.group(1).upper()
        if num not in sec_nums:
            sec_nums.append(num)

    acts: list[str] = []
    for m in _ACT_RE.finditer(text):
        act = normalize_whitespace(m.group(1)).strip(" ,.-").title()
        # Reject absurdly clipped fragments or generic words like "the act 1995".
        if len(act) >= 10 and not act.lower().startswith(("the act", "an act", "this act", "said act")):
            if act not in acts:
                acts.append(act)
        if len(acts) >= 8:
            break

    canonical_tokens: list[str] = []
    canonical_tokens.extend(f"ipc_{n.lower()}" for n in ipc_nums[:12])
    canonical_tokens.extend(f"crpc_{n.lower()}" for n in crpc_nums[:8])
    canonical_tokens.extend(f"art_{n.lower()}" for n in art_nums[:10])
    canonical_tokens.extend(f"sec_{n.lower()}" for n in sec_nums[:12])
    for act in acts[:6]:
        slug = re.sub(r"[^a-z0-9]+", "_", act.lower()).strip("_")
        if slug:
            canonical_tokens.append(f"act_{slug}")

    return {
        "ipc_sections": [f"IPC Section {n}" for n in ipc_nums[:10]],
        "crpc_sections": [f"CrPC Section {n}" for n in crpc_nums[:8]],
        "articles": [f"Article {n}" for n in art_nums[:8]],
        "sections": [f"Section {n}" for n in sec_nums[:10]],
        "acts": acts,
        "canonical_tokens": sorted(set(canonical_tokens)),
    }


@dataclass(frozen=True)
class ParsedQuery:
    """Validated query representation for multi-signal retrieval & explainability."""

    raw_query: str
    normalized_query: str
    content_terms: tuple[str, ...]
    provisions: dict[str, list[str]]
    inferred_category: str | None


def parse_query(raw_query: Any) -> ParsedQuery:
    """Validate and decompose user search input into lexical terms and statutory provisions."""
    if raw_query is None or not isinstance(raw_query, str):
        raise InvalidQueryError("Query must be a non-empty string.")
    normalized = normalize_whitespace(raw_query)
    if len(normalized) < MIN_QUERY_LEN:
        raise InvalidQueryError(f"Query must contain at least {MIN_QUERY_LEN} non-whitespace characters.")
    if len(normalized) > MAX_QUERY_LEN:
        normalized = normalized[:MAX_QUERY_LEN]

    lower = normalized.lower()
    raw_tokens = [t for t in _TOKEN_RE.findall(lower) if len(t) >= 2 and t not in _STOPWORDS]
    dedup_terms: list[str] = []
    for tok in raw_tokens:
        if tok not in dedup_terms:
            dedup_terms.append(tok)

    if not dedup_terms:
        raise InvalidQueryError("Query must include meaningful search keywords or statutory terms.")

    provisions = extract_legal_provisions(normalized)

    inferred_cat: str | None = None
    if any(k in lower for k in ("ipc", "crpc", "bail", "murder", "conviction", "accused", "criminal", "fraud")):
        inferred_cat = "criminal"
    elif any(k in lower for k in ("contract", "property", "inheritance", "succession", "suit", "decree", "civil", "writ")):
        inferred_cat = "civil"

    return ParsedQuery(
        raw_query=raw_query,
        normalized_query=normalized,
        content_terms=tuple(dedup_terms),
        provisions=provisions,
        inferred_category=inferred_cat,
    )

