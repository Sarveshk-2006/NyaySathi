"""Intelligent historical judgment retrieval engine for NyaySathi (Phase 3D).

Strict separation notice: this package indexes historical Supreme Court judgments for legal
research and precedent discovery ONLY. It never feeds post-judgment text into outcome
prediction models and never converts retrieval similarity scores into win probabilities.
"""

from .filters import RetrievalFilters
from .retriever import CaseRetriever, search_historical_cases

__all__ = ["CaseRetriever", "RetrievalFilters", "search_historical_cases"]

