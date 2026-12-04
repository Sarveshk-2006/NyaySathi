"""Standalone persistent FastAPI server exposing verified Phase 3D/3E historical retrieval."""

from __future__ import annotations

import logging
import time
from collections import deque
from contextlib import asynccontextmanager
from threading import Lock

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from backend.ml.case_retrieval.cleaning import InvalidQueryError
from backend.ml.case_retrieval.filters import InvalidFilterError, RetrievalFilters
from backend.ml.case_retrieval.retriever import CaseRetriever

from .auth import AuthenticatedPrincipal, require_authenticated_user
from .config import RetrievalServiceSettings, load_settings
from .logging_config import configure_retrieval_logging
from .schemas import HealthResponse, HistoricalSearchRequest, HistoricalSearchResponse

logger = logging.getLogger("nyaysathi.retrieval_service")


class _SlidingWindowLimiter:
    """Thread-safe in-memory sliding window rate limiter per client key with stale-bucket pruning."""

    def __init__(self, max_per_minute: int, window_seconds: float = 60.0, max_buckets: int = 2048) -> None:
        self.max_per_minute = max_per_minute
        self.window_seconds = window_seconds
        self.max_buckets = max_buckets
        self._buckets: dict[str, deque[float]] = {}
        self._lock = Lock()

    def allow(self, key: str, now: float | None = None) -> bool:
        ts = time.monotonic() if now is None else now
        cutoff = ts - self.window_seconds
        with self._lock:
            if len(self._buckets) >= self.max_buckets and key not in self._buckets:
                self._prune_stale_locked(cutoff)
            q = self._buckets.setdefault(key, deque())
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_per_minute:
                return False
            q.append(ts)
            return True

    def _prune_stale_locked(self, cutoff: float) -> None:
        stale_keys = [k for k, dq in self._buckets.items() if not dq or dq[-1] < cutoff]
        for k in stale_keys:
            del self._buckets[k]

    def bucket_count(self) -> int:
        with self._lock:
            return len(self._buckets)


def create_app(custom_settings: RetrievalServiceSettings | None = None) -> FastAPI:
    cfg = custom_settings or load_settings()
    configure_retrieval_logging(json_logs=cfg.json_logs)

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        try:
            application.state.retriever = CaseRetriever(artifacts_dir=cfg.artifacts_dir)
            logger.info(
                "Retrieval index loaded successfully",
                extra={
                    "event": "startup_ready",
                    "indexed_docs": int(application.state.retriever.bm25_mat.shape[0]),
                    "compact_mode": bool(application.state.retriever.compact_mode),
                },
            )
        except Exception as exc:
            logger.error(
                "Retrieval index failed to load at startup: %s",
                type(exc).__name__,
                extra={"event": "startup_degraded", "error_type": type(exc).__name__},
            )
            application.state.retriever = None
        yield
        application.state.retriever = None
        logger.info("Retrieval service shutdown complete", extra={"event": "shutdown"})

    app = FastAPI(
        title="NyaySathi Historical Judgment Retrieval Service",
        version="3f.1.0",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.settings = cfg
    app.state.retriever = None
    app.state.rate_limiter = _SlidingWindowLimiter(cfg.rate_limit_per_minute)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def _safe_request_logging_middleware(request: Request, call_next):
        t0 = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        logger.info(
            "HTTP request processed",
            extra={
                "event": "http_request",
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "latency_ms": elapsed_ms,
            },
        )
        return response

    @app.exception_handler(Exception)
    async def _unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.error(
            "Unhandled retrieval service error: %s",
            type(exc).__name__,
            extra={"event": "unhandled_error", "error_type": type(exc).__name__},
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal retrieval service error."},
        )

    @app.get("/ready")
    async def ready() -> JSONResponse:
        retriever: CaseRetriever | None = app.state.retriever
        if retriever is None:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={"status": "unavailable", "index_ready": False},
            )
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ready",
                "index_ready": True,
                "total_indexed_docs": int(retriever.bm25_mat.shape[0]),
            },
        )

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        retriever: CaseRetriever | None = app.state.retriever
        if retriever is None:
            return HealthResponse(
                status="degraded",
                service="nyaysathi-historical-retrieval",
                index_ready=False,
                compact_mode=False,
                default_ranking_mode="unavailable",
                total_indexed_docs=0,
                court_provenance_counts={},
            )

        corpus_stats = retriever.metadata.get("corpus_stats", {})
        return HealthResponse(
            status="ok",
            service="nyaysathi-historical-retrieval",
            index_ready=True,
            compact_mode=bool(retriever.compact_mode),
            default_ranking_mode=retriever.default_mode,
            total_indexed_docs=int(retriever.bm25_mat.shape[0]),
            court_provenance_counts=dict(corpus_stats.get("court_provenance_counts", {})),
        )

    @app.post("/api/historical-cases/search", response_model=HistoricalSearchResponse)
    async def search_historical_cases(
        payload: HistoricalSearchRequest,
        request: Request,
        principal: AuthenticatedPrincipal = Depends(require_authenticated_user),
    ) -> HistoricalSearchResponse:
        client_key = principal.uid or (request.client.host if request.client else "anonymous")
        if not app.state.rate_limiter.allow(client_key):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please wait before submitting more searches.",
            )

        retriever: CaseRetriever | None = app.state.retriever
        if retriever is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Historical retrieval index is not ready.",
            )

        domain_filters = None
        if payload.filters is not None:
            f = payload.filters
            domain_filters = RetrievalFilters(
                case_category=f.case_category,
                case_type=f.case_type,
                ipc_section=f.ipc_section,
                article=f.article,
                act_name=f.act_name,
                court_provenance=f.court_provenance,
                court_only_verified=f.court_only_verified,
                year_from=f.year_from,
                year_to=f.year_to,
                historical_outcome=f.historical_outcome,
            )

        try:
            raw_result = await run_in_threadpool(
                retriever.search,
                query=payload.query,
                top_k=payload.top_k,
                offset=payload.offset,
                filters=domain_filters,
                mode=payload.mode,
            )
        except (InvalidQueryError, InvalidFilterError, ValueError) as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

        logger.info(
            "Historical search completed",
            extra={
                "event": "historical_search",
                "returned_count": raw_result["returned_count"],
                "total_matches": raw_result["total_matches"],
                "latency_ms": raw_result["latency_ms"],
            },
        )
        return HistoricalSearchResponse(**raw_result)

    return app


app = create_app()

