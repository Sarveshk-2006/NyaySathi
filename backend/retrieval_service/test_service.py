"""Automated FastAPI tests for standalone NyaySathi retrieval service (Phase 3E)."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
import zlib
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from backend.ml.case_retrieval.index_builder import build_retrieval_index
from backend.retrieval_service.app import create_app
from backend.retrieval_service.auth import get_token_verifier
from backend.retrieval_service.config import RetrievalServiceSettings


def _build_temp_index(tmp_dir: Path) -> Path:
    csv_path = tmp_dir / "sample.csv"
    idx_dir = tmp_dir / "v2"
    rows = [
        {
            "name": "sc1.txt",
            "case_category": "criminal",
            "case_type": "appeal",
            "case_info": (
                "REPORTABLE IN THE SUPREME COURT OF INDIA CRIMINAL APPELLATE JURISDICTION "
                "CRIMINAL APPEAL NUMBER 101 OF 2004 Ramesh Kumar Appellant versus State of Bihar Respondent "
                "date of judgment 14/05/2005 citation 2005 SCC 4 123"
            ),
            "judgement": (
                "The appellant challenges conviction under Section 302 IPC for murder based on dying declaration "
                "and eyewitness testimony examined before the trial court."
            ),
            "label": "Rejected",
        },
        {
            "name": "sc2.txt",
            "case_category": "civil",
            "case_type": "appeal",
            "case_info": (
                "REPORTABLE IN THE SUPREME COURT OF INDIA CIVIL APPELLATE JURISDICTION "
                "CIVIL APPEAL NUMBER 222 OF 2009 Acme Builders Appellant versus Metro Corp Respondent"
            ),
            "judgement": (
                "Dispute involves breach of construction contract and forfeiture of earnest money under Section 74 "
                "of the Indian Contract Act 1872."
            ),
            "label": "Accepted",
        },
        {
            "name": "unclear1.txt",
            "case_category": "civil",
            "case_type": "writ petition",
            "case_info": "judgment s.b. sinha, j. 1.",
            "judgement": (
                "Petitioner challenges dismissal from public service without inquiry alleging violation of "
                "constitutional protection under Article 311 of the Constitution of India."
            ),
            "label": "Accepted",
        },
        {
            "name": "sc3.txt",
            "case_category": "criminal",
            "case_type": "special leave petition",
            "case_info": (
                "IN THE SUPREME COURT OF INDIA SPECIAL LEAVE PETITION CRL. 555 OF 2011 "
                "Rajesh Sharma Petitioner versus State of Delhi Respondent date of judgment 10/11/2012"
            ),
            "judgement": (
                "Anticipatory bail application under Section 438 CrPC concerning alleged financial fraud and cheating "
                "under Section 420 IPC involving bank loans."
            ),
            "label": "Rejected",
        },
    ]
    pd.DataFrame(rows).to_csv(csv_path, index=False)
    build_retrieval_index(dataset_path=csv_path, artifacts_dir=idx_dir, compute_checksum=False, compact=True)
    return idx_dir


class RetrievalServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp = tempfile.TemporaryDirectory()
        cls.tmp_path = Path(cls._tmp.name)
        cls.idx_dir = _build_temp_index(cls.tmp_path)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def _make_client(
        self,
        *,
        require_auth: bool = True,
        check_revoked: bool = False,
        firebase_project_id: str = "nyaysathi-test-proj",
        rate_limit: int = 40,
        bad_dir: bool = False,
    ) -> TestClient:
        settings = RetrievalServiceSettings(
            artifacts_dir=(self.tmp_path / "missing_idx") if bad_dir else self.idx_dir,
            firebase_project_id=firebase_project_id,
            require_auth=require_auth,
            check_revoked=check_revoked,
            cors_allowed_origins=("http://localhost:8080",),
            rate_limit_per_minute=rate_limit,
        )
        app = create_app(custom_settings=settings)

        def fake_verifier(token: str, project_id: str, revoked_flag: bool = False) -> dict:
            if token == "revoked-token" and revoked_flag:
                raise ValueError("Token revoked")
            if token == "wrong-issuer-token":
                return {
                    "sub": "user-123",
                    "iss": "https://evil.example.com/nyaysathi-test-proj",
                    "aud": project_id,
                }
            if token == "missing-sub-token":
                return {
                    "iss": f"https://securetoken.google.com/{project_id}",
                    "aud": project_id,
                }
            if token in ("valid-firebase-token", "revoked-token") and project_id == "nyaysathi-test-proj":
                return {
                    "sub": "user-123",
                    "iss": f"https://securetoken.google.com/{project_id}",
                    "aud": project_id,
                    "email": "citizen@example.com",
                    "email_verified": True,
                }
            if token == "valid-firebase-token-b" and project_id == "nyaysathi-test-proj":
                return {
                    "sub": "user-456",
                    "iss": f"https://securetoken.google.com/{project_id}",
                    "aud": project_id,
                    "email": "citizen2@example.com",
                    "email_verified": True,
                }
            raise ValueError("Bad token")

        app.dependency_overrides[get_token_verifier] = lambda: fake_verifier
        return TestClient(app)

    def test_health_endpoint_ready_and_degraded(self) -> None:
        with self._make_client() as client:
            res = client.get("/health")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["status"], "ok")
            self.assertTrue(body["index_ready"])
            self.assertTrue(body["compact_mode"])
            self.assertEqual(body["default_ranking_mode"], "bm25_prov")
            self.assertEqual(body["total_indexed_docs"], 4)
            self.assertEqual(sum(body["court_provenance_counts"].values()), 4)

            res_ready = client.get("/ready")
            self.assertEqual(res_ready.status_code, 200)
            self.assertEqual(res_ready.json()["status"], "ready")
            self.assertTrue(res_ready.json()["index_ready"])

        with self._make_client(bad_dir=True) as degraded_client:
            res_deg = degraded_client.get("/health")
            self.assertEqual(res_deg.status_code, 200)
            self.assertEqual(res_deg.json()["status"], "degraded")
            self.assertFalse(res_deg.json()["index_ready"])
            self.assertNotIn("D:\\", res_deg.text)

            res_not_ready = degraded_client.get("/ready")
            self.assertEqual(res_not_ready.status_code, 503)
            self.assertFalse(res_not_ready.json()["index_ready"])

        # Cloud Run packaged-path resolution via RETRIEVAL_ARTIFACTS_DIR
        import os
        from unittest.mock import patch
        from backend.retrieval_service.config import load_settings

        with patch.dict(os.environ, {"RETRIEVAL_ARTIFACTS_DIR": "/app/data/retrieval_v2", "FIREBASE_PROJECT_ID": "cloud-run-proj"}):
            loaded = load_settings()
            self.assertEqual(loaded.artifacts_dir.as_posix(), "/app/data/retrieval_v2")
            self.assertEqual(loaded.firebase_project_id, "cloud-run-proj")

    def test_auth_blocks_unauthenticated_and_forged_tokens(self) -> None:
        with self._make_client() as client:
            res_missing = client.post("/api/historical-cases/search", json={"query": "Section 302 murder"})
            self.assertEqual(res_missing.status_code, 401)

            res_bad = client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer forged-token"},
                json={"query": "Section 302 murder"},
            )
            self.assertEqual(res_bad.status_code, 401)

            # Reject wrong issuer or missing sub claim
            res_iss = client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer wrong-issuer-token"},
                json={"query": "Section 302 murder"},
            )
            self.assertEqual(res_iss.status_code, 401)

            res_sub = client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer missing-sub-token"},
                json={"query": "Section 302 murder"},
            )
            self.assertEqual(res_sub.status_code, 401)

            # Reject unexpected frontend body fields like raw userId
            res_extra = client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer valid-firebase-token"},
                json={"query": "Section 302 murder", "userId": "spoofed"},
            )
            self.assertEqual(res_extra.status_code, 422)

        # Missing FIREBASE_PROJECT_ID must fail closed (503), never bypass auth
        with self._make_client(require_auth=True, firebase_project_id="") as misconfigured_client:
            res_nocfg = misconfigured_client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer valid-firebase-token"},
                json={"query": "Section 302 murder"},
            )
            self.assertEqual(res_nocfg.status_code, 503)

        # Optional revocation check enforcement
        with self._make_client(check_revoked=True) as revoked_client:
            res_rev = revoked_client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer revoked-token"},
                json={"query": "Section 302 murder"},
            )
            self.assertEqual(res_rev.status_code, 401)

    def test_search_provenance_traceability_and_missing_metadata(self) -> None:
        with self._make_client() as client:
            headers = {"Authorization": "Bearer valid-firebase-token"}

            # 1. Verified SC case with citation, date, IPC 302 & exact excerpt char offset
            r_ipc = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={"query": "Appeal against conviction under IPC Section 302.", "top_k": 5},
            )
            self.assertEqual(r_ipc.status_code, 200)
            data = r_ipc.json()
            self.assertGreaterEqual(data["returned_count"], 1)
            hit = data["results"][0]
            self.assertEqual(hit["case_id"], "sc1.txt")
            self.assertEqual(hit["title_source"], "extracted_from_header")
            self.assertFalse(hit["title"].lower().startswith("jurisdiction"))
            self.assertEqual(hit["court_provenance"], "Verified Supreme Court")
            self.assertEqual(hit["judgment_date"], "14/05/2005")
            self.assertIn("2005 SCC 4 123", hit["citations"])
            self.assertIsNone(hit["source_url"])
            self.assertIn("Unavailable", hit["source_attribution"]["source_url_status"])
            self.assertIn("Verify the original judgment", data["disclaimer"])

            # Verify excerpt character offset reproduces SQLite stored field exactly
            conn = sqlite3.connect(str(self.idx_dir / "corpus.sqlite"))
            row = conn.execute("SELECT case_info_zlib, judgement_zlib FROM documents WHERE doc_id=?", (hit["doc_id"],)).fetchone()
            conn.close()
            ex = hit["matching_excerpts"][0]
            raw_field = zlib.decompress(row[0] if ex["source_field"] == "case_info" else row[1]).decode("utf-8")
            plain = ex["excerpt"][:-3] if ex["excerpt"].endswith("...") else ex["excerpt"]
            self.assertTrue(raw_field[ex["char_start"] : ex["char_end"]].startswith(plain[:80]))

            # 2. Missing metadata & unclear court provenance record preserved honestly
            r_unclear = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={
                    "query": "dismissal from public service Article 311",
                    "filters": {"court_provenance": "Insufficient source evidence"},
                },
            )
            self.assertEqual(r_unclear.status_code, 200)
            u_res = r_unclear.json()["results"][0]
            self.assertEqual(u_res["case_id"], "unclear1.txt")
            self.assertEqual(u_res["title_source"], "case_id_fallback")
            self.assertFalse(u_res["court_verified"])
            self.assertIsNone(u_res["judgment_date"])
            self.assertEqual(u_res["citations"], [])
            self.assertIsNone(u_res["source_url"])

    def test_pagination_filters_validation_and_rate_limit(self) -> None:
        with self._make_client(rate_limit=6) as client:
            headers = {"Authorization": "Bearer valid-firebase-token"}

            # Year range filter
            r_yr = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={"query": "financial fraud bail 438", "filters": {"year_from": 2010, "year_to": 2015}},
            )
            self.assertEqual(r_yr.status_code, 200)
            self.assertEqual([x["case_id"] for x in r_yr.json()["results"]], ["sc3.txt"])

            # Pagination offset check (disjoint sequential pages)
            r_all = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={"query": "Section 302 murder contract", "top_k": 4, "offset": 0},
            ).json()
            r_p1 = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={"query": "Section 302 murder contract", "top_k": 1, "offset": 0},
            ).json()
            r_p2 = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={"query": "Section 302 murder contract", "top_k": 1, "offset": 1},
            ).json()
            self.assertEqual(
                [r_p1["results"][0]["doc_id"], r_p2["results"][0]["doc_id"]],
                [r_all["results"][0]["doc_id"], r_all["results"][1]["doc_id"]],
            )

            # Empty / wildcard filter rejected with 400/422
            r_bad_q = client.post("/api/historical-cases/search", headers=headers, json={"query": "   "})
            self.assertEqual(r_bad_q.status_code, 400)

            r_bad_f = client.post(
                "/api/historical-cases/search",
                headers=headers,
                json={"query": "contract breach", "filters": {"act_name": "%%%%"}},
            )
            self.assertEqual(r_bad_f.status_code, 400)

            # Trigger rate limit for user A while user B stays isolated
            statuses = [
                client.post("/api/historical-cases/search", headers=headers, json={"query": "contract breach"}).status_code
                for _ in range(3)
            ]
            self.assertIn(429, statuses)
            r_user_b = client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer valid-firebase-token-b"},
                json={"query": "contract breach"},
            )
            self.assertEqual(r_user_b.status_code, 200)

        # Limiter reset and stale bucket pruning unit verification
        from backend.retrieval_service.app import _SlidingWindowLimiter

        limiter = _SlidingWindowLimiter(max_per_minute=2, window_seconds=10.0, max_buckets=3)
        self.assertTrue(limiter.allow("u1", now=0.0))
        self.assertTrue(limiter.allow("u1", now=1.0))
        self.assertFalse(limiter.allow("u1", now=2.0))
        self.assertTrue(limiter.allow("u1", now=11.0))  # resets after sliding window
        limiter.allow("u2", now=1.0)
        limiter.allow("u3", now=1.0)
        limiter.allow("u4", now=20.0)  # triggers stale pruning of u1/u2/u3? wait u1 at 11.0 stays, u2/u3 pruned!
        self.assertLessEqual(limiter.bucket_count(), 2)

        with self._make_client(bad_dir=True) as unavailable_client:
            r_503 = unavailable_client.post(
                "/api/historical-cases/search",
                headers={"Authorization": "Bearer valid-firebase-token"},
                json={"query": "contract breach"},
            )
            self.assertEqual(r_503.status_code, 503)

    def test_structured_json_logs_never_leak_secrets_or_queries(self) -> None:
        import io
        import json
        import logging

        from backend.retrieval_service.logging_config import SafeJsonFormatter, redact_sensitive_text

        self.assertEqual(
            redact_sensitive_text("Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig user@example.com"),
            "Bearer [REDACTED_TOKEN] [REDACTED_EMAIL]",
        )

        logger = logging.getLogger("nyaysathi.retrieval_service")
        buf = io.StringIO()
        cap_handler = logging.StreamHandler(buf)
        cap_handler.setFormatter(SafeJsonFormatter())
        logger.addHandler(cap_handler)
        secret_query = "CONFIDENTIAL_CLIENT_NAME_XYZ Section 302 murder"
        try:
            with self._make_client() as client:
                res = client.post(
                    "/api/historical-cases/search",
                    headers={"Authorization": "Bearer valid-firebase-token"},
                    json={"query": secret_query},
                )
                self.assertEqual(res.status_code, 200)
        finally:
            logger.removeHandler(cap_handler)

        lines = [json.loads(line) for line in buf.getvalue().strip().splitlines() if line.strip()]
        events = [entry.get("event") for entry in lines]
        self.assertIn("startup_ready", events)
        self.assertIn("http_request", events)
        self.assertIn("historical_search", events)
        self.assertIn("shutdown", events)

        joined = buf.getvalue()
        self.assertNotIn("valid-firebase-token", joined)
        self.assertNotIn("CONFIDENTIAL_CLIENT_NAME_XYZ", joined)
        self.assertNotIn("citizen@example.com", joined)


if __name__ == "__main__":
    unittest.main()

