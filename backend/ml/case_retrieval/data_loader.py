"""Retrieval corpus loader: deduplication and verified metadata extraction from Jud-IPL."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from .cleaning import (
    classify_court_provenance,
    extract_citations,
    extract_legal_provisions,
    extract_verified_date,
    extract_verified_title,
    normalize_case_category,
    normalize_case_type,
    normalize_whitespace,
)
from .config import DEFAULT_DATASET_PATH, MIN_DEDUP_TEXT_LEN


@dataclass(frozen=True)
class RetrievalDocument:
    """Verified historical case document ready for retrieval indexing."""

    doc_id: int
    case_id: str
    title: str
    title_source: str
    court: str
    court_provenance: str
    court_verified: bool
    judgment_date: str | None
    judgment_year: int | None
    case_category: str
    case_type: str
    historical_outcome: str
    citations: list[str]
    provisions: dict[str, list[str]]
    source_url: str | None
    text_hash: str
    case_info_text: str
    judgement_text: str
    full_text: str


@dataclass(frozen=True)
class CorpusLoadStats:
    """Exact provenance accounting of raw CSV -> deduplicated retrieval index."""

    dataset_path: str
    file_size_bytes: int
    raw_rows: int
    missing_name_rows_removed: int
    duplicate_name_rows_removed: int
    empty_text_rows_removed: int
    duplicate_fulltext_rows_removed: int
    final_indexed_docs: int
    docs_with_explicit_title: int
    docs_with_verified_court: int
    court_provenance_counts: dict[str, int]
    docs_with_explicit_date: int
    docs_with_citations: int
    docs_with_verified_url: int


def compute_file_sha256(path: Path, chunk_size: int = 8 * 1024 * 1024) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(chunk_size):
            digest.update(chunk)
    return digest.hexdigest()


def load_deduplicated_corpus(
    dataset_path: Path | str = DEFAULT_DATASET_PATH,
    limit: int | None = None,
) -> tuple[list[RetrievalDocument], CorpusLoadStats]:
    """Load, deduplicate, and structure unique historical judgments from CSV (never modifying CSV)."""
    path = Path(dataset_path)
    if not path.exists():
        raise FileNotFoundError(f"Retrieval source dataset not found: {path}")

    file_size_bytes = int(path.stat().st_size)
    load_cols = ["name", "case_category", "case_type", "case_info", "judgement", "label"]
    raw_df = pd.read_csv(path, encoding="utf-8", usecols=load_cols, nrows=limit)
    raw_rows = int(len(raw_df))

    valid_name_df = raw_df[raw_df["name"].notna()].copy()
    missing_name_rows = raw_rows - int(len(valid_name_df))

    dedup_name_df = valid_name_df.drop_duplicates(subset=["name"], keep="first").reset_index(drop=True)
    duplicate_name_rows = int(len(valid_name_df)) - int(len(dedup_name_df))

    docs: list[RetrievalDocument] = []
    seen_hashes: set[str] = set()
    empty_text_rows = 0
    duplicate_fulltext_rows = 0

    titles_verified = 0
    courts_verified = 0
    dates_verified = 0
    citations_present = 0
    provenance_counts: dict[str, int] = {
        "Verified Supreme Court": 0,
        "Verified other court": 0,
        "Court unclear": 0,
        "Insufficient source evidence": 0,
    }

    for row in dedup_name_df.itertuples(index=False):
        case_id = str(row.name).strip()
        ci_text = normalize_whitespace(row.case_info)
        jd_text = normalize_whitespace(row.judgement)

        if not ci_text and not jd_text:
            empty_text_rows += 1
            continue

        full_text = f"{ci_text} {jd_text}".strip() if (ci_text and jd_text) else (ci_text or jd_text)
        norm_key = full_text.lower()
        text_hash = hashlib.sha1(norm_key.encode("utf-8")).hexdigest()
        if len(norm_key) >= MIN_DEDUP_TEXT_LEN:
            if text_hash in seen_hashes:
                duplicate_fulltext_rows += 1
                continue
            seen_hashes.add(text_hash)

        head_text = full_text[:2500]
        cat = normalize_case_category(row.case_category)
        ctype = normalize_case_type(row.case_type)
        outcome = normalize_whitespace(row.label) or "Unspecified"

        title, title_source = extract_verified_title(head_text, case_id, ctype)
        if title_source == "extracted_from_header":
            titles_verified += 1

        court, court_prov, court_verified = classify_court_provenance(head_text)
        provenance_counts[court_prov] = provenance_counts.get(court_prov, 0) + 1
        if court_verified:
            courts_verified += 1

        j_date, j_year = extract_verified_date(head_text)
        if j_date is not None:
            dates_verified += 1

        citations = extract_citations(head_text)
        if citations:
            citations_present += 1

        provisions = extract_legal_provisions(full_text[:35000])

        docs.append(
            RetrievalDocument(
                doc_id=len(docs),
                case_id=case_id,
                title=title,
                title_source=title_source,
                court=court,
                court_provenance=court_prov,
                court_verified=court_verified,
                judgment_date=j_date,
                judgment_year=j_year,
                case_category=cat,
                case_type=ctype,
                historical_outcome=outcome,
                citations=citations,
                provisions=provisions,
                source_url=None,
                text_hash=text_hash,
                case_info_text=ci_text,
                judgement_text=jd_text,
                full_text=full_text,
            )
        )

    stats = CorpusLoadStats(
        dataset_path=str(path),
        file_size_bytes=file_size_bytes,
        raw_rows=raw_rows,
        missing_name_rows_removed=missing_name_rows,
        duplicate_name_rows_removed=duplicate_name_rows,
        empty_text_rows_removed=empty_text_rows,
        duplicate_fulltext_rows_removed=duplicate_fulltext_rows,
        final_indexed_docs=len(docs),
        docs_with_explicit_title=titles_verified,
        docs_with_verified_court=courts_verified,
        court_provenance_counts=provenance_counts,
        docs_with_explicit_date=dates_verified,
        docs_with_citations=citations_present,
        docs_with_verified_url=0,
    )
    return docs, stats
