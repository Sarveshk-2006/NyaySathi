"""Clean internal prediction interface for Phase 3C.2 leakage-corrected outcome priors."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Mapping, Sequence

import joblib
import numpy as np
import pandas as pd

from .config import DEFAULT_METADATA_PATH, DEFAULT_MODEL_PATH
from .validation import validate_inference_payload


@dataclass(frozen=True)
class OutcomePredictionResult:
    """Structured inference response returned by `OutcomePredictor`."""

    predicted_outcome: str
    confidence: float
    margin: float
    confidence_tier: str
    probabilities: dict[str, float]
    classes_order: list[str]
    warnings: list[str]
    model_version: str
    schema_version: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _confidence_tier(confidence: float, margin: float) -> str:
    # Statistical spread only — NEVER indicates guaranteed legal accuracy.
    if confidence >= 0.65 and margin >= 0.20:
        return "high"
    if confidence >= 0.48 and margin >= 0.08:
        return "moderate"
    return "low"


class OutcomePredictor:
    """Thread-safe loader and predictor wrapping the Phase 3C.2 structured pipeline."""

    def __init__(
        self,
        model_path: Path | str = DEFAULT_MODEL_PATH,
        metadata_path: Path | str = DEFAULT_METADATA_PATH,
    ) -> None:
        self.model_path = Path(model_path)
        self.metadata_path = Path(metadata_path)
        if not self.model_path.exists():
            raise FileNotFoundError(f"Outcome model artifact not found: {self.model_path}")

        self.pipeline = joblib.load(self.model_path)
        self.classes: list[str] = [str(c) for c in self.pipeline.classes_]

        self.metadata: dict[str, Any] = {}
        if self.metadata_path.exists():
            self.metadata = json.loads(self.metadata_path.read_text(encoding="utf-8"))

        self.model_version = str(self.metadata.get("model_version", "phase3c2-unknown"))
        self.schema_version = str(self.metadata.get("schema_version", "3c2.2.0"))

    def predict(
        self,
        case_category: str | None = None,
        case_type: str | None = None,
        case_info: str | None = None,
    ) -> OutcomePredictionResult:
        """Predict historical category/type prior probabilities (never reads `case_info` text)."""
        validated = validate_inference_payload(
            case_category=case_category,
            case_type=case_type,
            case_info=case_info,
        )
        frame = pd.DataFrame(
            [
                {
                    "case_category_clean": validated.case_category,
                    "case_type_clean": validated.case_type,
                }
            ]
        )
        proba_row = np.asarray(self.pipeline.predict_proba(frame)[0], dtype=np.float64)
        total = float(proba_row.sum())
        if total > 0:
            proba_row = proba_row / total

        probs = {cls_name: round(float(prob), 6) for cls_name, prob in zip(self.classes, proba_row)}
        sorted_probs = sorted(probs.items(), key=lambda kv: kv[1], reverse=True)
        top_label, top_conf = sorted_probs[0]
        second_conf = sorted_probs[1][1] if len(sorted_probs) > 1 else 0.0
        margin = round(float(top_conf - second_conf), 6)

        warnings = list(validated.warnings)
        tier = _confidence_tier(top_conf, margin)
        warnings.append(
            "Estimate reflects coarse historical disposition base rates by category/type only, not case merits or a guarantee."
        )

        return OutcomePredictionResult(
            predicted_outcome=top_label,
            confidence=round(float(top_conf), 6),
            margin=margin,
            confidence_tier=tier,
            probabilities=probs,
            classes_order=list(self.classes),
            warnings=warnings,
            model_version=self.model_version,
            schema_version=self.schema_version,
        )

    def predict_batch(self, records: Sequence[Mapping[str, Any]]) -> list[OutcomePredictionResult]:
        """Validate and score a batch of structured case dictionaries."""
        return [
            self.predict(
                case_category=rec.get("case_category"),
                case_type=rec.get("case_type"),
                case_info=rec.get("case_info"),
            )
            for rec in records
        ]


@lru_cache(maxsize=1)
def get_default_predictor() -> OutcomePredictor:
    """Return cached singleton predictor pointing to active Phase 3C.2 v2 artifacts."""
    return OutcomePredictor()


def predict_outcome(
    case_category: str | None = None,
    case_type: str | None = None,
    case_info: str | None = None,
) -> dict[str, Any]:
    """Convenience function returning serializable dictionary prediction."""
    return get_default_predictor().predict(
        case_category=case_category,
        case_type=case_type,
        case_info=case_info,
    ).to_dict()


def predict_batch(records: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Convenience batch predictor returning list of dictionaries."""
    return [res.to_dict() for res in get_default_predictor().predict_batch(records)]
