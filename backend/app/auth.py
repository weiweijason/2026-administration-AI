"""管理後台帳號密碼驗證（沿用 NextBit 機制；帳密檔與 NextBit 各自獨立，不共用）。

設計重點（避免帳密外洩）：
- 帳密不寫入程式碼、.env、docker-compose 或 git；由 `python -m app.manage set-admin`
  互動式注入（輸入不回顯、不留在 shell history）。
- 只儲存 PBKDF2-SHA256 雜湊（隨機 salt、600,000 次迭代），不存明碼。
- 存放於 DATA_DIR/admin_auth.json（host volume，權限 600，已 gitignore）。
- 登入成功發給 HMAC 簽章 token（預設 8 小時），簽章密鑰同存於 auth 檔；
  重設密碼會更換密鑰，使所有舊 token 立即失效。
- 登入失敗以 IP 計次限流，降低暴力破解風險。
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from pathlib import Path
from typing import Dict, List, Optional

from . import config

ITERATIONS = 600_000
TOKEN_TTL_SECONDS = int(os.getenv("ADMINAI_ADMIN_SESSION_HOURS", "8")) * 3600
MAX_FAILS = 5
FAIL_WINDOW_SECONDS = 10 * 60
MIN_PASSWORD_LENGTH = 10


def auth_path() -> Path:
    return config.DATA_DIR / "admin_auth.json"


def _hash(password: str, salt: bytes, iterations: int = ITERATIONS) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations).hex()


def load_auth() -> Optional[dict]:
    path = auth_path()
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not all(k in data for k in ("username", "salt", "hash", "secret")):
        return None
    return data


def is_configured() -> bool:
    return load_auth() is not None


def set_credentials(username: str, password: str) -> Path:
    """寫入（或覆寫）管理帳密。重設後所有既有登入 token 失效。"""
    username = username.strip()
    if not username:
        raise ValueError("帳號不可為空")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"密碼至少需 {MIN_PASSWORD_LENGTH} 個字元")
    salt = secrets.token_bytes(16)
    data = {
        "username": username,
        "salt": salt.hex(),
        "iterations": ITERATIONS,
        "hash": _hash(password, salt),
        "secret": secrets.token_hex(32),
        "updated_at": int(time.time()),
    }
    path = auth_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    # 以 600 權限建立，避免其他使用者讀取。
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return path


def verify_password(username: str, password: str) -> bool:
    data = load_auth()
    if not data:
        return False
    salt = bytes.fromhex(data["salt"])
    iterations = int(data.get("iterations", ITERATIONS))
    ok_user = hmac.compare_digest(username.strip().encode("utf-8"), data["username"].encode("utf-8"))
    ok_pass = hmac.compare_digest(_hash(password, salt, iterations), data["hash"])
    return ok_user and ok_pass


# ---------------------------------------------------------------------------
# Token
# ---------------------------------------------------------------------------
def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode("ascii").rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def issue_token(username: str) -> tuple[str, int]:
    data = load_auth()
    if not data:
        raise RuntimeError("尚未設定管理帳號")
    exp = int(time.time()) + TOKEN_TTL_SECONDS
    payload = json.dumps({"u": username, "exp": exp}, separators=(",", ":")).encode("utf-8")
    sig = hmac.new(bytes.fromhex(data["secret"]), payload, hashlib.sha256).digest()
    return f"{_b64(payload)}.{_b64(sig)}", exp


def verify_token(token: str) -> Optional[str]:
    """驗證 token，成功回傳帳號，否則 None。"""
    data = load_auth()
    if not data or not token or "." not in token:
        return None
    try:
        p64, s64 = token.split(".", 1)
        payload = _unb64(p64)
        sig = _unb64(s64)
    except (ValueError, TypeError):
        return None
    expected = hmac.new(bytes.fromhex(data["secret"]), payload, hashlib.sha256).digest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        claims = json.loads(payload)
    except ValueError:
        return None
    if int(claims.get("exp", 0)) < time.time():
        return None
    if claims.get("u") != data["username"]:
        return None
    return claims["u"]


# ---------------------------------------------------------------------------
# 登入失敗限流（記憶體內；單一容器足夠）
# ---------------------------------------------------------------------------
_fails: Dict[str, List[float]] = {}


def _recent(ip: str) -> List[float]:
    now = time.time()
    lst = [t for t in _fails.get(ip, []) if now - t < FAIL_WINDOW_SECONDS]
    _fails[ip] = lst
    return lst


def is_locked_out(ip: str) -> bool:
    return len(_recent(ip)) >= MAX_FAILS


def record_failure(ip: str) -> None:
    _recent(ip).append(time.time())


def clear_failures(ip: str) -> None:
    _fails.pop(ip, None)
