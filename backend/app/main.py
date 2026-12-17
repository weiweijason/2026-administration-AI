"""2026 行政 AI 應用競賽互動海報展 - FastAPI 主程式。

沿用 NextBit 架構：公開 API（/api/public/*）+ 託管前端靜態檔（npm run build 產出）。
管理後台（/api/admin/*）：帳號密碼登入後以 Bearer token 存取；帳密由 `python -m app.manage set-admin` 注入。
後台與 NextBit 各自獨立（帳密檔、資料檔皆不共用）。資料存於 data/*.json。
"""
from __future__ import annotations

import os
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import admin_store, auth, config
from .data_store import ensure_data_files, store
from .schemas import Booth, Event, LoginRequest, Project, SwapRequest

ensure_data_files()

# 正式環境不公開 API 文件（/docs、/redoc、/openapi.json）；本機開發可設 ADMINAI_API_DOCS=1 開啟。
_docs = os.getenv("ADMINAI_API_DOCS") == "1"
app = FastAPI(
    title="2026 行政 AI 應用競賽互動海報展 API",
    version="1.0.0",
    docs_url="/docs" if _docs else None,
    redoc_url="/redoc" if _docs else None,
    openapi_url="/openapi.json" if _docs else None,
)


@app.middleware("http")
async def _security_headers(request: Request, call_next):
    response = await call_next(request)
    h = response.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    path = request.url.path
    if path.startswith("/api/admin"):
        h["Cache-Control"] = "no-store"
    elif path.startswith("/assets/") and response.status_code == 200:
        # Vite 產出的檔名含內容雜湊，可長期快取（Cloudflare 邊緣與瀏覽器都會快取）。
        h["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path.startswith("/api/public/"):
        # 活動資料可能隨議程更新：短暫快取即可。
        h.setdefault("Cache-Control", "public, max-age=60")
    elif not path.startswith("/api/"):
        # index.html 等入口檔：每次確認是否有新版，部署後使用者立即拿到新前端。
        h.setdefault("Cache-Control", "no-cache")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)


# ===========================================================================
# 公開 API
# ===========================================================================
@app.get("/api/health")
def health():
    data = store.get()
    return {
        "status": "ok" if not data.errors else "data_error",
        "service": "2026 行政 AI 應用競賽",
        "projects": len(data.projects),
        "booths": len(data.booths),
        "data_errors": len(data.errors),
    }


@app.get("/api/public/event", response_model=Event)
def public_event():
    return store.get().event


@app.get("/api/public/booths", response_model=list[Booth])
def public_booths():
    return store.get().booths


@app.get("/api/public/projects", response_model=list[Project])
def public_projects():
    return store.get().projects


# ===========================================================================
# 管理後台 API（需登入）
# ===========================================================================
_NOT_CONFIGURED = "尚未設定管理帳號，請於伺服器執行 scripts/set-admin.sh（Windows：scripts\\set-admin.ps1）"


def require_admin(authorization: Optional[str] = Header(default=None)) -> str:
    """驗證登入 token。未設定帳號時一律拒絕（預設安全）。"""
    if not auth.is_configured():
        raise HTTPException(status_code=503, detail=_NOT_CONFIGURED)
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    user = auth.verify_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="請重新登入")
    return user


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _data_error(e: admin_store.DataError) -> HTTPException:
    return HTTPException(status_code=422, detail={"message": "資料檢查未通過，未儲存", "errors": e.errors})


def _clean(body: Project) -> dict:
    """去除前後空白、編號轉大寫（避免 a01 與 A01 被視為不同）。"""
    data = {k: (v.strip() if isinstance(v, str) else v) for k, v in body.model_dump().items()}
    for k in ("project_id", "report_number", "booth_id", "group"):
        data[k] = data[k].upper()
    return data


def _projects() -> list[dict]:
    return admin_store.read("projects.json").get("projects", [])


@app.post("/api/admin/login")
def admin_login(body: LoginRequest, request: Request):
    if not auth.is_configured():
        raise HTTPException(status_code=503, detail=_NOT_CONFIGURED)
    ip = _client_ip(request)
    if auth.is_locked_out(ip):
        raise HTTPException(status_code=429, detail="登入失敗次數過多，請 10 分鐘後再試")
    if not auth.verify_password(body.username, body.password):
        auth.record_failure(ip)
        raise HTTPException(status_code=401, detail="帳號或密碼錯誤")
    auth.clear_failures(ip)
    token, exp = auth.issue_token(body.username.strip())
    return {"token": token, "expires_at": exp, "username": body.username.strip()}


@app.get("/api/admin/me")
def admin_me(user: str = Depends(require_admin)):
    return {"username": user}


@app.get("/api/admin/status")
def admin_status(_: str = Depends(require_admin)):
    """資料檢查結果（錯誤／待補）與統計。"""
    d = store.get()
    used = {p["booth_id"] for p in d.projects}
    return {
        "projects": len(d.projects),
        "booths": len(d.booths),
        "empty_booths": [b["id"] for b in d.booths if b["id"] not in used],
        "booth_mapping_confirmed": bool(d.event.get("booth_mapping_confirmed")),
        "errors": d.errors,
        "warnings": d.warnings,
    }


@app.get("/api/admin/projects", response_model=list[Project])
def admin_list_projects(_: str = Depends(require_admin)):
    return store.get().projects


@app.post("/api/admin/projects", response_model=Project)
def admin_create_project(body: Project, user: str = Depends(require_admin)):
    projects = _projects()
    data = _clean(body)
    if any(p["project_id"] == data["project_id"] for p in projects):
        raise HTTPException(status_code=409, detail=f"作品 ID {data['project_id']} 已存在")
    try:
        admin_store.save_projects(projects + [data], user, f"新增作品 {data['project_id']}")
    except admin_store.DataError as e:
        raise _data_error(e)
    return data


@app.put("/api/admin/projects/{pid}", response_model=Project)
def admin_update_project(pid: str, body: Project, swap_booth: bool = False, user: str = Depends(require_admin)):
    """編輯作品。swap_booth=true 時，若新展架已被其他作品使用，該作品改用本作品原本的展架（兩者交換）。"""
    data = _clean(body)
    if data["project_id"] != pid.upper():
        raise HTTPException(status_code=400, detail="固定作品 ID 不可變更")
    pid = data["project_id"]
    projects = _projects()
    idx = next((i for i, p in enumerate(projects) if p["project_id"] == pid), None)
    if idx is None:
        raise HTTPException(status_code=404, detail=f"找不到作品 {pid}")
    old_booth = projects[idx].get("booth_id", "")
    note = f"編輯 {pid}（{data['report_number']}）"
    if swap_booth and data["booth_id"] != old_booth:
        other = next((p for p in projects if p["project_id"] != pid and p.get("booth_id") == data["booth_id"]), None)
        if other:
            other["booth_id"] = old_booth
            note += f"，與 {other['report_number']} 交換展架 {data['booth_id']} ⇄ {old_booth}"
    projects[idx] = data
    try:
        admin_store.save_projects(projects, user, note)
    except admin_store.DataError as e:
        raise _data_error(e)
    return data


@app.delete("/api/admin/projects/{pid}")
def admin_delete_project(pid: str, user: str = Depends(require_admin)):
    projects = _projects()
    rest = [p for p in projects if p["project_id"] != pid]
    if len(rest) == len(projects):
        raise HTTPException(status_code=404, detail=f"找不到作品 {pid}")
    try:
        admin_store.save_projects(rest, user, f"刪除作品 {pid}")
    except admin_store.DataError as e:
        raise _data_error(e)
    return {"deleted": pid}


SWAP_FIELDS = ("report_number", "presentation_order", "final_date", "start_time", "end_time", "session_name")


@app.post("/api/admin/projects/swap")
def admin_swap(body: SwapRequest, user: str = Depends(require_admin)):
    """交換兩件作品的報告順序（kind=order：報告編號、順序、時段、區段；限同組），
    或交換展架位置（kind=booth：只交換 booth_id，可跨組）。其餘欄位不動。"""
    projects = _projects()
    a = next((p for p in projects if p["project_id"] == body.project_a), None)
    b = next((p for p in projects if p["project_id"] == body.project_b), None)
    if not a or not b or a is b:
        raise HTTPException(status_code=400, detail="請選擇兩件不同的作品")
    if body.kind == "booth":
        a["booth_id"], b["booth_id"] = b.get("booth_id", ""), a.get("booth_id", "")
        note = f"交換展架 {a['report_number']}→{a['booth_id']}、{b['report_number']}→{b['booth_id']}"
    else:
        if a["group"] != b["group"]:
            raise HTTPException(status_code=400, detail="只能交換同組作品的報告順序")
        for k in SWAP_FIELDS:
            a[k], b[k] = b.get(k, ""), a.get(k, "")
        note = f"交換報告順序 {b['report_number']} ⇄ {a['report_number']}"
    try:
        admin_store.save_projects(projects, user, note)
    except admin_store.DataError as e:
        raise _data_error(e)
    return {"ok": True}


@app.get("/api/admin/event", response_model=Event)
def admin_get_event(_: str = Depends(require_admin)):
    return store.get().event


@app.put("/api/admin/event", response_model=Event)
def admin_update_event(body: Event, user: str = Depends(require_admin)):
    data = body.model_dump(exclude_none=True)
    try:
        admin_store.save_event(data, user, "編輯活動資訊與議程")
    except admin_store.DataError as e:
        raise _data_error(e)
    return data


@app.get("/api/admin/history")
def admin_history(_: str = Depends(require_admin)):
    return admin_store.list_history()


@app.post("/api/admin/history/{hid}/restore")
def admin_restore(hid: str, user: str = Depends(require_admin)):
    try:
        name = admin_store.restore(hid, user)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="找不到此版本")
    except admin_store.DataError as e:
        raise _data_error(e)
    return {"restored": name}


# ===========================================================================
# 靜態前端託管（npm run build 產出）
# ===========================================================================
@app.get("/admin", include_in_schema=False)
def admin_redirect():
    # 管理後台為 SPA hash 路由；/admin 轉址到 /#/admin。
    return RedirectResponse(url="/#/admin")

def _mount_static() -> None:
    static_dir = config.STATIC_DIR
    if static_dir.exists():
        if (static_dir / "assets").exists():
            app.mount("/assets", StaticFiles(directory=static_dir / "assets"), name="assets")

        root = static_dir.resolve()

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            # 非 API 路由皆回傳 index.html（SPA fallback）。
            # 只提供 static 目錄內的檔案：路徑解析後必須仍在 root 之下（防止 ../ 讀到資料目錄）。
            if full_path.startswith("api/"):
                return JSONResponse(status_code=404, content={"detail": "Not Found"})
            if full_path:
                try:
                    target = (root / full_path).resolve()
                except (OSError, ValueError):
                    target = None
                if target is not None and _is_within(target, root) and target.is_file():
                    return FileResponse(target)
            index = static_dir / "index.html"
            if index.exists():
                return FileResponse(index)
            return JSONResponse(
                status_code=404,
                content={"detail": "前端尚未建置。請執行 npm run build 後重試。"},
            )


def _is_within(target, root) -> bool:
    try:
        target.relative_to(root)
        return True
    except ValueError:
        return False


_mount_static()
