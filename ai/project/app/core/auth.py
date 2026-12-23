import base64
import binascii
import hashlib
import hmac
import json
import os
import time
from pathlib import Path
from app.core.paths import ENV_FILE
from typing import Any

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

load_dotenv(ENV_FILE)

bearer_scheme = HTTPBearer(auto_error=False)


def _decode_segment(segment: str) -> bytes:
    return base64.urlsafe_b64decode(segment + "=" * (-len(segment) % 4))


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="A valid access token is required",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _decode_access_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if credentials is None:
        raise _unauthorized()
    token = credentials.credentials

    secret = os.getenv("JWT_SECRET")
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI authentication is not configured",
        )

    try:
        encoded_header, encoded_payload, encoded_signature = token.split(".")
        header = json.loads(_decode_segment(encoded_header))
        claims = json.loads(_decode_segment(encoded_payload))
        key = base64.b64decode(secret, validate=True)
        if len(key) < 32 or header.get("alg") != "HS256":
            raise ValueError("Invalid signing configuration")

        signed_content = f"{encoded_header}.{encoded_payload}".encode("ascii")
        expected_signature = hmac.new(
            key,
            signed_content,
            hashlib.sha256,
        ).digest()
        provided_signature = _decode_segment(encoded_signature)
        if not hmac.compare_digest(expected_signature, provided_signature):
            raise ValueError("Invalid token signature")

        expires_at = claims.get("exp")
        roles = claims.get("roles")
        if (
            not isinstance(expires_at, (int, float))
            or expires_at <= time.time()
            or not isinstance(claims.get("sid"), str)
            or not claims["sid"]
            or not isinstance(roles, list)
        ):
            raise ValueError("Invalid token claims")
    except (
        ValueError,
        TypeError,
        KeyError,
        binascii.Error,
        UnicodeDecodeError,
    ) as exc:
        raise _unauthorized() from exc

    return claims


def require_admin(
    claims: dict[str, Any] = Depends(_decode_access_token),
) -> dict[str, Any]:
    roles = claims["roles"]
    if "ADMIN" not in roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin role is required",
        )
    return claims


def require_user(
    claims: dict[str, Any] = Depends(_decode_access_token),
) -> dict[str, Any]:
    roles = claims["roles"]
    if (
        not any(role in roles for role in ("USER", "STUDENT"))
        or not isinstance(claims.get("sub"), str)
        or not claims["sub"]
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User role is required",
        )
    return claims


def require_teacher_or_admin(
    claims: dict[str, Any] = Depends(_decode_access_token),
) -> dict[str, Any]:
    """Giáo viên hoặc admin (quản lý cấu trúc câu theo khóa học/bài học)."""
    roles = claims["roles"]
    if (
        not any(role in roles for role in ("TEACHER", "ADMIN"))
        or not isinstance(claims.get("sub"), str)
        or not claims["sub"]
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Teacher or admin role is required",
        )
    return claims
