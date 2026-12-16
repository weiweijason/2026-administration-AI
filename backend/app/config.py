"""應用程式設定（沿用 NextBit 的環境變數管理方式）。

所有可變參數皆以環境變數提供，預設值適合本機開發。
Docker Compose 會透過 .env 注入。
"""
import os
from pathlib import Path

# 專案根目錄（backend/）
BASE_DIR = Path(__file__).resolve().parent.parent

# 活動資料目錄（event.json / booths.json / projects.json）。
# 本機預設為 repo 根目錄的 data/；Docker 中為 /app/data（掛載到 host，更新 JSON 不需重建映像）。
DATA_DIR = Path(os.getenv("ADMINAI_DATA_DIR", str(BASE_DIR.parent / "data")))

# 映像內附的預設資料（Dockerfile 自 repo data/ 複製）。掛載目錄缺檔時自動補上。
SEED_DIR = Path(os.getenv("ADMINAI_SEED_DIR", str(BASE_DIR.parent / "data")))

# 公開前端靜態檔（npm run build 產出）。
# 本機開發可指向 frontend/dist；Docker 中為 /app/static。
STATIC_DIR = Path(os.getenv("ADMINAI_STATIC_DIR", str(BASE_DIR.parent / "frontend" / "dist")))
