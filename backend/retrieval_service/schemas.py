"""Strict Pydantic request and response contracts for historical case search."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class HistoricalSearchFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    case_category: Optional[Literal["civil", "criminal"]] = None
    case_type: Optional[str] = Field(default=None, max_length=80)
    ipc_section: Optional[str] = Field(default=None, max_length=32)
    article: Optional[str] = Field(default=None, max_length=32)
    act_name: Optional[str] = Field(default=None, max_length=100)
    court_provenance: Optional[
        Literal[
            "Verified Supreme Court",
            "Verified other court",
            "Court unclear",
            "Insufficient source evidence",
        ]
    ] = None
    court_only_verified: bool = False
    year_from: Optional[int] = Field(default=None, ge=1900, le=2100)
    year_to: Optional[int] = Field(default=None, ge=1900, le=2100)
    historical_outcome: Optional[Literal["Accepted", "Rejected", "Other"]] = None

    @model_validator(mode="after")
    def _validate_years(self) -> "HistoricalSearchFilters":
        if self.year_from is not None and self.year_to is not None and self.year_from > self.year_to:
            raise ValueError("year_from cannot exceed year_to")
        return self


class HistoricalSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., min_length=2, max_length=1500)
    top_k: int = Field(default=10, ge=1, le=25)
    offset: int = Field(default=0, ge=0, le=200)
    mode: Optional[Literal["bm25_prov", "bm25"]] = None
    filters: Optional[HistoricalSearchFilters] = None


class MatchingExcerpt(BaseModel):
    excerpt: str
    source_field: Literal["case_info", "judgement"]
    char_start: int
    char_end: int


class LegalProvisions(BaseModel):
    ipc_sections: list[str]
    crpc_sections: list[str]
    articles: list[str]
    sections: list[str]
    acts: list[str]


class RankingSignals(BaseModel):
    mode: str
    bm25_component: float
    tfidf_component: float
    provision_component: float
    semantic_component: float


class MatchExplanation(BaseModel):
    reasons: list[str]
    shared_terms: list[str]
    shared_provisions: list[str]
    matched_case_category: bool
    ranking_signals: RankingSignals


class SourceAttribution(BaseModel):
    dataset: str
    case_identifier: str
    source_url_status: str


class HistoricalCaseResult(BaseModel):
    rank: int
    doc_id: int
    case_id: str
    title: str
    title_source: str
    court: str
    court_verified: bool
    court_provenance: str
    judgment_date: Optional[str] = None
    judgment_year: Optional[int] = None
    case_category: str
    case_type: str
    legal_provisions: LegalProvisions
    citations: list[str]
    historical_outcome: str
    historical_outcome_note: str
    relevance_score: float
    score_type: str
    matching_excerpts: list[MatchingExcerpt]
    explanation: MatchExplanation
    source_url: Optional[str] = None
    source_attribution: SourceAttribution


class HistoricalSearchResponse(BaseModel):
    query: str
    parsed_terms: list[str]
    detected_provisions: dict[str, list[str]]
    ranking_mode: str
    total_indexed_docs: int
    filtered_candidate_count: int
    total_matches: int
    offset: int
    top_k: int
    has_more: bool
    returned_count: int
    latency_ms: float
    disclaimer: str
    results: list[HistoricalCaseResult]


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    index_ready: bool
    compact_mode: bool
    default_ranking_mode: str
    total_indexed_docs: int
    court_provenance_counts: dict[str, int]

