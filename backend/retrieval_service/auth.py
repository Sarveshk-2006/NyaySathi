"""Firebase ID token verification for the standalone retrieval service."""

from __future__ import annotations

from dataclasses import dataclass
import time
from typing import Any, Callable

from fastapi import Depends, Header, HTTPException, Request, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from starlette.concurrency import run_in_threadpool

_GOOGLE_REQUEST = google_requests.Request()


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    uid: str
    email: str | None = None
    email_verified: bool = False


def verify_firebase_id_token(token: str, project_id: str, check_revoked: bool = False) -> dict[str, Any]:
    """Cryptographically verify a Firebase Auth ID token using trusted Google/Firebase verification."""
    if len(token) > 8192 or token.count(".") != 2:
        raise ValueError("Malformed JWT structure.")
    if check_revoked:
        import firebase_admin
        from firebase_admin import auth as firebase_auth

        if not firebase_admin._apps:
            firebase_admin.initialize_app(options={"projectId": project_id})
        return firebase_auth.verify_id_token(token, check_revoked=True)
    return id_token.verify_firebase_token(token, _GOOGLE_REQUEST, audience=project_id)


def get_token_verifier() -> Callable[..., dict[str, Any]]:
    return verify_firebase_id_token


async def require_authenticated_user(
    request: Request,
    authorization: str | None = Header(default=None),
    verifier: Callable[..., dict[str, Any]] = Depends(get_token_verifier),
) -> AuthenticatedPrincipal:
    """Validate Authorization Bearer token strictly; never trust frontend-supplied user IDs."""
    settings = request.app.state.settings
    if not settings.require_auth:
        return AuthenticatedPrincipal(uid="dev-unauthenticated", email=None, email_verified=False)

    if not settings.firebase_project_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication verifier is not configured on the retrieval service.",
        )

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer Firebase ID token.",
        )

    raw_token = authorization.removeprefix("Bearer ").strip()
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Bearer token.",
        )

    try:
        if settings.check_revoked:
            claims = await run_in_threadpool(verifier, raw_token, settings.firebase_project_id, True)
        else:
            claims = await run_in_threadpool(verifier, raw_token, settings.firebase_project_id)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked authentication token.",
        )

    expected_iss = f"https://securetoken.google.com/{settings.firebase_project_id}"
    if claims.get("iss") != expected_iss:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token issuer.",
        )

    auth_time = claims.get("auth_time")
    if auth_time is not None and (not isinstance(auth_time, (int, float)) or auth_time > time.time() + 300):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication timestamp claim.",
        )

    uid = claims.get("sub") or claims.get("user_id")
    if not uid or not isinstance(uid, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing verified user subject.",
        )

    return AuthenticatedPrincipal(
        uid=uid,
        email=claims.get("email"),
        email_verified=bool(claims.get("email_verified", False)),
    )

