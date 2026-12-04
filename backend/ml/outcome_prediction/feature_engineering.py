"""Feature engineering builders for Phase 3C.2 (plus preserved legacy transformer for v1 unpickling)."""

from __future__ import annotations

import re
from typing import Sequence

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder

from .config import PREPROCESSED_FEATURE_COLUMNS


_RE_SECTION = re.compile(r"\b(?:section|sec\.?|s\.|u/s)\s*\d+", re.IGNORECASE)
_RE_ARTICLE = re.compile(r"\b(?:article|art\.?)\s*\d+", re.IGNORECASE)
_RE_ACT = re.compile(r"\bact\b", re.IGNORECASE)
_RE_VERSUS = re.compile(r"\b(?:vs\.?|versus|v\.)\b", re.IGNORECASE)
_RE_HIGH_COURT = re.compile(r"\bhigh\s+court\b", re.IGNORECASE)
_RE_APPEAL = re.compile(r"\bappeal\b", re.IGNORECASE)
_RE_WRIT = re.compile(r"\bwrit\b", re.IGNORECASE)
_RE_SLP = re.compile(r"\bspecial\s+leave\s+petition\b|\bs\.l\.p\.?\b|\bslp\b", re.IGNORECASE)
_RE_STATE_PARTY = re.compile(r"\b(?:state\s+of|union\s+of\s+india|commissioner\s+of)\b", re.IGNORECASE)
_RE_CONSTITUTION = re.compile(r"\bconstitution\b", re.IGNORECASE)


class PrejudgmentTextStatsExtractor(BaseEstimator, TransformerMixin):
    """Legacy Phase 3C v1 transformer preserved solely so v1 artifacts remain inspectable.

    Not used in the Phase 3C.2 v2 primary structured pipeline.
    """

    FEATURE_NAMES = (
        "log_chars",
        "log_words",
        "digit_ratio",
        "has_section",
        "has_article",
        "has_act",
        "has_vs",
        "has_hc",
        "has_appeal",
        "has_writ",
        "has_slp",
        "has_state_const",
    )

    def fit(self, X, y=None):  # noqa: N803
        return self

    def get_feature_names_out(self, input_features=None):
        return np.asarray(self.FEATURE_NAMES, dtype=object)

    def transform(self, X):  # noqa: N803
        if isinstance(X, pd.DataFrame):
            texts = X.iloc[:, 0].fillna("").astype(str).tolist()
        elif isinstance(X, pd.Series):
            texts = X.fillna("").astype(str).tolist()
        else:
            texts = ["" if v is None else str(v) for v in np.asarray(X).ravel().tolist()]

        rows = np.empty((len(texts), 12), dtype=np.float32)
        for idx, text in enumerate(texts):
            char_len = len(text)
            words = text.split()
            word_count = len(words)
            digit_count = sum(ch.isdigit() for ch in text)
            rows[idx, 0] = np.log1p(char_len)
            rows[idx, 1] = np.log1p(word_count)
            rows[idx, 2] = (digit_count / char_len) if char_len > 0 else 0.0
            rows[idx, 3] = 1.0 if _RE_SECTION.search(text) else 0.0
            rows[idx, 4] = 1.0 if _RE_ARTICLE.search(text) else 0.0
            rows[idx, 5] = 1.0 if _RE_ACT.search(text) else 0.0
            rows[idx, 6] = 1.0 if _RE_VERSUS.search(text) else 0.0
            rows[idx, 7] = 1.0 if _RE_HIGH_COURT.search(text) else 0.0
            rows[idx, 8] = 1.0 if _RE_APPEAL.search(text) else 0.0
            rows[idx, 9] = 1.0 if _RE_WRIT.search(text) else 0.0
            rows[idx, 10] = 1.0 if _RE_SLP.search(text) else 0.0
            rows[idx, 11] = 1.0 if (_RE_STATE_PARTY.search(text) or _RE_CONSTITUTION.search(text)) else 0.0
        return rows


def build_v2_structured_preprocessor(
    allowed_categories: Sequence[str] | None = None,
    allowed_case_types: Sequence[str] | None = None,
    sparse_output: bool = False,
) -> ColumnTransformer:
    """Build Phase 3C.2 strictly pre-judgment structured ColumnTransformer.

    Excludes `case_info` and encodes only verified known `case_category` and `case_type`
    values with `handle_unknown="ignore"`, ensuring missing/unknown values map safely to
    an all-zero baseline vector rather than a leaked `"unknown"` shortcut column.
    """
    categories_arg: str | list[list[str]] = "auto"
    if allowed_categories is not None and allowed_case_types is not None:
        categories_arg = [list(allowed_categories), list(allowed_case_types)]

    encoder = OneHotEncoder(
        categories=categories_arg,
        handle_unknown="ignore",
        sparse_output=sparse_output,
        dtype=np.float32,
    )
    return ColumnTransformer(
        transformers=[
            ("structured_ohe", encoder, list(PREPROCESSED_FEATURE_COLUMNS)),
        ],
        remainder="drop",
        sparse_threshold=0.8 if sparse_output else 0.0,
    )
