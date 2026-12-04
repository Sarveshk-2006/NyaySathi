"""Automated regression & leakage-prevention tests for Phase 3C.2 v2 pipeline."""

from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

from backend.ml.outcome_prediction.config import (
    DEFAULT_FEATURE_SCHEMA_PATH,
    DEFAULT_METADATA_PATH,
    DEFAULT_MODEL_PATH,
    LEAKAGE_COLUMNS,
    PREPROCESSED_FEATURE_COLUMNS,
    UNSEEN_CATEGORY_TOKEN,
    V1_METADATA_PATH,
    V1_MODEL_PATH,
    VALID_LABELS,
)
from backend.ml.outcome_prediction.feature_engineering import build_v2_structured_preprocessor
from backend.ml.outcome_prediction.predict import OutcomePredictor
from backend.ml.outcome_prediction.preprocessing import (
    build_feature_frame,
    contains_verdict_leakage,
)
from backend.ml.outcome_prediction.validation import (
    InputValidationError,
    SchemaValidationError,
    assert_disjoint_splits,
    assert_no_leakage_columns,
    validate_feature_columns,
)


REPO_ROOT = Path(__file__).resolve().parents[3]


class Phase3C2LeakageAndSchemaTests(unittest.TestCase):
    def test_verdict_phrases_are_detected_and_excluded_from_features(self) -> None:
        samples = [
            "6. the appeal is allowed. no costs.",
            "accordingly, we allow the appeals and quash the order.",
            "we dismiss this petition on the short ground.",
            "7. the appeal is disposed of accordingly.",
        ]
        for txt in samples:
            self.assertTrue(contains_verdict_leakage(txt), msg=f"Failed to flag: {txt}")

        df = pd.DataFrame(
            [
                {
                    "name": "case_leak.txt",
                    "case_category": "Civil",
                    "case_type": "Appeal",
                    "case_info": "6. the appeal is allowed. no costs.",
                    "judgement": "Appeal allowed.",
                    "proof_sentence": "The appeal is allowed.",
                    "tokens": 500.0,
                    "sentences": 18.0,
                    "label": "Accepted",
                }
            ]
        )
        feats = build_feature_frame(df)
        self.assertEqual(list(feats.columns), list(PREPROCESSED_FEATURE_COLUMNS))
        self.assertNotIn("case_info", feats.columns)
        self.assertNotIn("case_info_clean", feats.columns)

    def test_excluded_and_unsafe_text_columns_are_strictly_rejected(self) -> None:
        for col in (*LEAKAGE_COLUMNS, "label", "name", "group_id", "judgment_year"):
            df = pd.DataFrame(
                {
                    "case_category_clean": ["civil"],
                    "case_type_clean": ["appeal"],
                    col: ["unsafe_val"],
                }
            )
            with self.assertRaises(SchemaValidationError):
                assert_no_leakage_columns(df, context="unit_test")
            with self.assertRaises(SchemaValidationError):
                validate_feature_columns(df.columns)

    def test_missing_case_type_cannot_become_target_shortcut(self) -> None:
        df_tr = pd.DataFrame(
            {
                "case_category_clean": ["civil", "criminal", "civil"],
                "case_type_clean": ["appeal", "writ petition", "appeal"],
            }
        )
        pre = build_v2_structured_preprocessor(
            allowed_categories=["civil", "criminal"],
            allowed_case_types=["appeal", "writ petition"],
        )
        pre.fit(df_tr)
        ohe = pre.named_transformers_["structured_ohe"]
        all_cats = [c for cat_list in ohe.categories_ for c in cat_list]
        for bad_tok in ("unknown", "", "nan", UNSEEN_CATEGORY_TOKEN.lower()):
            self.assertNotIn(bad_tok, [c.lower() for c in all_cats])

        # Missing / "unknown" inputs must encode cleanly to all-zero columns (zero weight shift).
        missing_row = pd.DataFrame(
            {
                "case_category_clean": [UNSEEN_CATEGORY_TOKEN],
                "case_type_clean": [UNSEEN_CATEGORY_TOKEN],
            }
        )
        encoded = pre.transform(missing_row)
        self.assertTrue(np.all(encoded == 0.0))

    def test_disjoint_split_assertion_enforces_group_and_text_isolation(self) -> None:
        long_text = "this is a long duplicated case judgment text exceeding forty characters in length"
        train_df = pd.DataFrame({"name": ["a.txt"], "group_id": ["g1"], "audit_text_clean": [long_text]})
        val_df = pd.DataFrame({"name": ["b.txt"], "group_id": ["g2"], "audit_text_clean": ["unique val text long enough to check overlap"]})
        test_dup = pd.DataFrame({"name": ["c.txt"], "group_id": ["g3"], "audit_text_clean": [long_text]})
        with self.assertRaises(SchemaValidationError):
            assert_disjoint_splits(train_df, val_df, test_dup)

        test_clean = pd.DataFrame({"name": ["c.txt"], "group_id": ["g3"], "audit_text_clean": ["unique test text long enough to check overlap"]})
        stats = assert_disjoint_splits(train_df, val_df, test_clean)
        self.assertEqual(stats["train_test_id_overlap"], 0)
        self.assertEqual(stats["train_test_group_overlap"], 0)
        self.assertEqual(stats["train_test_text_overlap"], 0)


class Phase3C2V2ArtifactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not DEFAULT_MODEL_PATH.exists():
            raise unittest.SkipTest(f"v2 artifact not trained yet at {DEFAULT_MODEL_PATH}")
        cls.predictor = OutcomePredictor(DEFAULT_MODEL_PATH, DEFAULT_METADATA_PATH)

    def test_v1_artifacts_preserved_alongside_v2(self) -> None:
        self.assertTrue(V1_MODEL_PATH.exists(), "Original Phase 3C v1 artifact must remain intact.")
        self.assertTrue(V1_METADATA_PATH.exists(), "Original Phase 3C v1 metadata must remain intact.")
        v1_meta = json.loads(V1_METADATA_PATH.read_text(encoding="utf-8"))
        v2_meta = json.loads(DEFAULT_METADATA_PATH.read_text(encoding="utf-8"))
        self.assertEqual(v1_meta["schema_version"], "3c.1.0")
        self.assertEqual(v2_meta["schema_version"], "3c2.2.0")
        self.assertTrue(DEFAULT_FEATURE_SCHEMA_PATH.exists())

    def test_preprocessor_fit_only_on_train_without_unknown_token(self) -> None:
        pre = self.predictor.pipeline.named_steps["preprocessor"]
        ohe = pre.named_transformers_["structured_ohe"]
        cats = [str(c).lower() for arr in ohe.categories_ for c in arr]
        self.assertNotIn("unknown", cats)
        self.assertNotIn(UNSEEN_CATEGORY_TOKEN.lower(), cats)
        self.assertEqual(
            list(pre.transformers_[0][2]),
            ["case_category_clean", "case_type_clean"],
        )

    def test_verdict_text_cannot_influence_v2_predictions(self) -> None:
        base = self.predictor.predict(case_category="civil", case_type="appeal", case_info=None)
        leaked_allow = self.predictor.predict(
            case_category="civil",
            case_type="appeal",
            case_info="6. the appeal is allowed. no costs.",
        )
        leaked_dispose = self.predictor.predict(
            case_category="civil",
            case_type="appeal",
            case_info="7. the appeal is disposed of accordingly.",
        )
        self.assertEqual(base.probabilities, leaked_allow.probabilities)
        self.assertEqual(base.probabilities, leaked_dispose.probabilities)
        self.assertEqual(base.predicted_outcome, leaked_allow.predicted_outcome)

    def test_missing_unknown_empty_short_unseen_and_invalid_inputs(self) -> None:
        # Missing case_type
        r_miss_type = self.predictor.predict(case_category="civil", case_type=None)
        self.assertAlmostEqual(sum(r_miss_type.probabilities.values()), 1.0, places=4)
        self.assertTrue(any("case_type" in w for w in r_miss_type.warnings))

        # Unknown case_type equals missing case_type (zero shortcut!)
        r_unk_type = self.predictor.predict(case_category="civil", case_type="unknown")
        self.assertEqual(r_miss_type.probabilities, r_unk_type.probabilities)

        # Missing optional case_category
        r_miss_cat = self.predictor.predict(case_category=None, case_type="writ petition")
        self.assertAlmostEqual(sum(r_miss_cat.probabilities.values()), 1.0, places=4)
        self.assertTrue(any("case_category" in w for w in r_miss_cat.warnings))

        # Empty & short case_info descriptions handled safely with explicit warnings
        r_empty = self.predictor.predict(case_category="criminal", case_type="appeal", case_info="")
        self.assertTrue(any("Empty `case_info`" in w for w in r_empty.warnings))

        r_short = self.predictor.predict(case_category="criminal", case_type="appeal", case_info="short text")
        self.assertTrue(any("Short `case_info`" in w for w in r_short.warnings))

        # Unseen category + unseen case type fall back cleanly without crashing
        r_unseen = self.predictor.predict(case_category="taxation", case_type="custom_tribunal_motion")
        self.assertIn(r_unseen.predicted_outcome, VALID_LABELS)
        self.assertAlmostEqual(sum(r_unseen.probabilities.values()), 1.0, places=4)

        # Dynamic class mapping check
        meta = json.loads(DEFAULT_METADATA_PATH.read_text(encoding="utf-8"))
        self.assertEqual(r_unseen.classes_order, list(self.predictor.pipeline.classes_))
        self.assertEqual(r_unseen.classes_order, meta["classes"])

        # Invalid inputs raise InputValidationError
        for bad_kwargs in (
            {"case_category": None, "case_type": None},
            {"case_category": "unknown", "case_type": "unknown", "case_info": ""},
            {"case_category": 123, "case_type": "appeal"},
            {"case_category": "civil", "case_type": ["appeal"]},
            {"case_category": "civil", "case_type": "appeal", "case_info": 999},
        ):
            with self.assertRaises(InputValidationError):
                self.predictor.predict(**bad_kwargs)  # type: ignore[arg-type]

    def test_fresh_subprocess_deserialization(self) -> None:
        code = (
            "from backend.ml.outcome_prediction.predict import predict_outcome; "
            "out = predict_outcome(case_category='civil', case_type='writ petition'); "
            "assert abs(sum(out['probabilities'].values()) - 1.0) < 1e-4; "
            "assert out['schema_version'] == '3c2.2.0'; "
            "print(out['predicted_outcome'], out['confidence'], out['confidence_tier'])"
        )
        proc = subprocess.run(
            [sys.executable, "-c", code],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn(proc.stdout.strip().split()[0], VALID_LABELS)


if __name__ == "__main__":
    unittest.main()
