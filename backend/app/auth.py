import logging
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Request, Response, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel

from .config import Settings, get_settings

logger = logging.getLogger(__name__)


class UserProfile(BaseModel):
    sub: str
    email: str
    name: str
    picture: Optional[str] = None
    remember_me: bool = False
    expires_at: str
    is_dev_user: bool = False


class GoogleLoginRequest(BaseModel):
    credential: str
    remember_me: bool = True


class DevLoginRequest(BaseModel):
    remember_me: bool = True


class AuthConfigResponse(BaseModel):
    google_client_id: str
    dev_bypass_enabled: bool
    remember_days: int


class AuthSessionResponse(BaseModel):
    user: UserProfile
    token: str


@lru_cache
def _get_ephemeral_secret() -> str:
    logger.warning(
        "AUTH_SECRET_KEY is not set; using an ephemeral in-memory secret. "
        "Sessions will reset when the backend restarts."
    )
    return secrets.token_urlsafe(48)


def _signing_key(settings: Settings) -> str:
    configured = settings.auth_secret_key.strip()
    if configured:
        return configured
    settings.data_root.mkdir(parents=True, exist_ok=True)
    secret_path = settings.data_root / "auth_secret.key"
    try:
        secret = secret_path.read_text(encoding="utf-8").strip()
        if secret:
            return secret
    except FileNotFoundError:
        pass
    secret = secrets.token_urlsafe(48)
    secret_path.write_text(secret, encoding="utf-8")
    try:
        secret_path.chmod(0o600)
    except OSError:
        pass
    return secret


def verify_google_credential(credential: str, client_id: str) -> dict:
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on the server (missing GOOGLE_CLIENT_ID).",
        )
    try:
        payload = id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            client_id,
        )
    except Exception as exc:
        logger.warning("Google ID token verification failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google Sign-In credential.",
        ) from exc

    if payload.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google token issuer.",
        )

    return {
        "sub": str(payload.get("sub", "")),
        "email": str(payload.get("email", "")),
        "name": str(payload.get("name") or payload.get("email") or "Google User"),
        "picture": payload.get("picture"),
        "is_dev_user": False,
    }


def create_session(
    user_info: dict,
    remember_me: bool,
    settings: Settings,
) -> tuple[str, UserProfile, Optional[int]]:
    now = datetime.now(timezone.utc)
    if remember_me:
        ttl_seconds = settings.auth_remember_days * 86400
        cookie_max_age: Optional[int] = ttl_seconds
    else:
        ttl_seconds = settings.auth_session_hours * 3600
        cookie_max_age = None

    exp = now + timedelta(seconds=ttl_seconds)
    claims = {
        "sub": user_info["sub"],
        "email": user_info["email"],
        "name": user_info["name"],
        "picture": user_info.get("picture"),
        "remember_me": remember_me,
        "is_dev_user": bool(user_info.get("is_dev_user", False)),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(claims, _signing_key(settings), algorithm="HS256")
    profile = UserProfile(
        sub=claims["sub"],
        email=claims["email"],
        name=claims["name"],
        picture=claims["picture"],
        remember_me=remember_me,
        expires_at=exp.isoformat(),
        is_dev_user=claims["is_dev_user"],
    )
    return token, profile, cookie_max_age


def set_session_cookie(
    response: Response,
    token: str,
    cookie_max_age: Optional[int],
    settings: Settings,
) -> None:
    samesite = "none" if settings.auth_cookie_secure else "lax"
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=token,
        max_age=cookie_max_age,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=samesite,
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    samesite = "none" if settings.auth_cookie_secure else "lax"
    response.delete_cookie(
        key=settings.auth_cookie_name,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=samesite,
        path="/",
    )


def _extract_token(request: Request, settings: Settings) -> Optional[str]:
    cookie_token = request.cookies.get(settings.auth_cookie_name)
    if cookie_token:
        return cookie_token

    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()

    return None


def get_current_user(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> UserProfile:
    token = _extract_token(request, settings)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in with Google.",
        )

    try:
        payload = jwt.decode(token, _signing_key(settings), algorithms=["HS256"])
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session token. Please sign in again.",
        ) from exc

    exp_ts = payload.get("exp")
    expires_at = (
        datetime.fromtimestamp(exp_ts, tz=timezone.utc).isoformat()
        if exp_ts
        else datetime.now(timezone.utc).isoformat()
    )

    return UserProfile(
        sub=str(payload.get("sub", "")),
        email=str(payload.get("email", "")),
        name=str(payload.get("name", "")),
        picture=payload.get("picture"),
        remember_me=bool(payload.get("remember_me", False)),
        expires_at=expires_at,
        is_dev_user=bool(payload.get("is_dev_user", False)),
    )
