"""Traceable excerpt extraction and human-readable match explainability."""

from __future__ import annotations

import re
from typing import Any

from .cleaning import ParsedQuery

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.?!])\s+|\n+")


def extract_matching_excerpts(
    case_info_text: str,
    judgement_text: str,
    query_terms: tuple[str, ...],
    max_excerpts: int = 2,
    window_chars: int = 360,
) -> list[dict[str, Any]]:
    """Select best matching text excerpts strictly from verbatim text with field + offset traceability.

    Never fabricates paragraph numbers or synthetic summaries.
    """
    sources: list[tuple[str, str]] = []
    if judgement_text:
        sources.append(("judgement", judgement_text))
    if case_info_text:
        sources.append(("case_info", case_info_text))

    scored_spans: list[tuple[float, int, str, int, int, str]] = []
    term_patterns = [re.compile(r"\b" + re.escape(t) + r"\b", re.IGNORECASE) for t in query_terms]

    for field_name, full_str in sources:
        # Walk sentence chunks, keeping exact character offsets inside raw stored string.
        cursor = 0
        for part in _SENTENCE_SPLIT_RE.split(full_str):
            idx = full_str.find(part, cursor)
            if idx < 0:
                continue
            cursor = idx + len(part)
            chunk = part.strip()
            if len(chunk) < 40:
                continue
            low = chunk.lower()
            hits = [query_terms[i] for i, pat in enumerate(term_patterns) if pat.search(low)]
            if not hits:
                continue
            unique_hits = len(set(hits))
            # Favor distinct query terms covered, slight tie-break toward earlier substantial context.
            score = unique_hits + min(len(hits), 5) * 0.1
            excerpt = chunk[:window_chars] + ("..." if len(chunk) > window_chars else "")
            scored_spans.append((score, unique_hits, field_name, idx, idx + len(excerpt), excerpt))

    scored_spans.sort(key=lambda item: (-item[0], -item[1], item[3]))
    selected: list[dict[str, Any]] = []
    seen_prefixes: set[str] = set()
    for _, _, field_name, start_off, end_off, excerpt in scored_spans:
        prefix = excerpt[:70].lower()
        if prefix in seen_prefixes:
            continue
        seen_prefixes.add(prefix)
        selected.append(
            {
                "excerpt": excerpt,
                "source_field": field_name,
                "char_start": start_off,
                "char_end": end_off,
            }
        )
        if len(selected) >= max_excerpts:
            break

    # Fallback: verbatim opening of judgement / case_info if terms matched n-grams across sentence splits
    if not selected:
        if judgement_text:
            snippet = judgement_text[:window_chars] + ("..." if len(judgement_text) > window_chars else "")
            selected.append({"excerpt": snippet, "source_field": "judgement", "char_start": 0, "char_end": len(snippet)})
        elif case_info_text:
            snippet = case_info_text[:window_chars] + ("..." if len(case_info_text) > window_chars else "")
            selected.append({"excerpt": snippet, "source_field": "case_info", "char_start": 0, "char_end": len(snippet)})
    return selected


def build_match_explanation(
    parsed_query: ParsedQuery,
    doc_row: dict[str, Any],
    bm25_score: float,
    tfidf_score: float,
    provision_score: float,
    semantic_score: float,
    ranking_mode: str,
    full_text_lower: str,
) -> dict[str, Any]:
    """Construct verified, non-fabricated explanation of why a historical case matched."""
    shared_terms = [
        t for t in parsed_query.content_terms if re.search(r"\b" + re.escape(t) + r"\b", full_text_lower)
    ]

    doc_provs_tokens = set(str(doc_row.get("provisions_tokens", "")).split())
    q_provs = set(parsed_query.provisions["canonical_tokens"])
    shared_prov_tokens = sorted(q_provs & doc_provs_tokens)

    category_matched = (
        parsed_query.inferred_category is not None
        and doc_row.get("case_category") == parsed_query.inferred_category
    )

    reasons: list[str] = []
    if shared_prov_tokens:
        reasons.append(f"Matched statutory provisions: {', '.join(shared_prov_tokens[:6])}")
    if shared_terms:
        reasons.append(f"Shared legal & factual terms: {', '.join(shared_terms[:8])}")
    if category_matched:
        reasons.append(f"Matching jurisdiction category ({doc_row['case_category']})")
    if not reasons and semantic_score > 0:
        reasons.append("Lexical/semantic context similarity across judgment text")

    return {
        "reasons": reasons,
        "shared_terms": shared_terms[:12],
        "shared_provisions": shared_prov_tokens[:10],
        "matched_case_category": category_matched,
        "ranking_signals": {
            "mode": ranking_mode,
            "bm25_component": bm25_score,
            "tfidf_component": tfidf_score,
            "provision_component": provision_score,
            "semantic_component": semantic_score,
        },
    }

