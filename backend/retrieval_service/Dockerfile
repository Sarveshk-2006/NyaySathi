FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    RETRIEVAL_ARTIFACTS_DIR=/app/data/retrieval_v2 \
    RETRIEVAL_JSON_LOGS=true \
    PORT=8000

WORKDIR /app

# Create non-root runtime user and read-only index destination
RUN groupadd --gid 10001 appgroup \
    && useradd --uid 10001 --gid appgroup --shell /usr/sbin/nologin --create-home appuser \
    && mkdir -p /app/data/retrieval_v2 \
    && chown -R appuser:appgroup /app

COPY backend/retrieval_service/requirements.txt /app/backend/retrieval_service/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/retrieval_service/requirements.txt

# Copy only the FastAPI service and retrieval engine package
COPY --chown=appuser:appgroup backend/ml/case_retrieval/__init__.py /app/backend/ml/case_retrieval/__init__.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/config.py /app/backend/ml/case_retrieval/config.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/cleaning.py /app/backend/ml/case_retrieval/cleaning.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/data_loader.py /app/backend/ml/case_retrieval/data_loader.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/explainability.py /app/backend/ml/case_retrieval/explainability.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/filters.py /app/backend/ml/case_retrieval/filters.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/ranking.py /app/backend/ml/case_retrieval/ranking.py
COPY --chown=appuser:appgroup backend/ml/case_retrieval/retriever.py /app/backend/ml/case_retrieval/retriever.py
COPY --chown=appuser:appgroup backend/retrieval_service/__init__.py /app/backend/retrieval_service/__init__.py
COPY --chown=appuser:appgroup backend/retrieval_service/config.py /app/backend/retrieval_service/config.py
COPY --chown=appuser:appgroup backend/retrieval_service/logging_config.py /app/backend/retrieval_service/logging_config.py
COPY --chown=appuser:appgroup backend/retrieval_service/auth.py /app/backend/retrieval_service/auth.py
COPY --chown=appuser:appgroup backend/retrieval_service/schemas.py /app/backend/retrieval_service/schemas.py
COPY --chown=appuser:appgroup backend/retrieval_service/app.py /app/backend/retrieval_service/app.py

# Package only verified compact v2 runtime index & SHA-256 manifest in a single read-only layer
COPY --chown=appuser:appgroup --chmod=0555 backend/ml/case_retrieval/artifacts/v2/ /app/data/retrieval_v2/

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import json, os, urllib.request; r = urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8000\")}/ready', timeout=4); data = json.loads(r.read().decode()); assert r.status == 200 and data.get('index_ready') is True"

CMD ["sh", "-c", "exec uvicorn backend.retrieval_service.app:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --no-access-log --timeout-graceful-shutdown 15"]
