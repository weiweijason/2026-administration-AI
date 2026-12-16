"""2026 行政 AI 應用競賽互動海報展 - FastAPI 主程式。

沿用 NextBit 架構：公開 API（/api/public/*）+ 託管前端靜態檔（npm run build 產出）。
本活動不需管理後臺：資料由 data/*.json 提供（見 README「資料更新」）。
"""
from __future__ import annotations

import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .data_store import ensure_data_files, store
from .schemas import Booth, Event, Project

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
    if path.startswith("/assets/") and response.status_code == 200:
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
# 靜態前端託管（npm run build 產出）
# ===========================================================================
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
