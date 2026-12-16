# 2026 行政 AI 應用競賽 - 後端映像（沿用 NextBit 架構）（多階段：先 build 前端，再套進 FastAPI）
# 階段 1：建置前端靜態檔
FROM node:20-alpine AS frontend-build
WORKDIR /build
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# 階段 2：Python FastAPI
FROM python:3.12-slim AS runtime
WORKDIR /app

# 避免緩衝 stdout，並使用非 root 使用者。
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ADMINAI_DATA_DIR=/app/data \
    ADMINAI_SEED_DIR=/app/seed_data \
    ADMINAI_STATIC_DIR=/app/static

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/app ./app

# 從前端建置階段複製靜態檔。
COPY --from=frontend-build /build/dist ./static

# 預設活動資料：掛載的 data/ 缺檔時自動補上（不覆蓋既有檔案）。
COPY data/event.json data/booths.json data/projects.json ./seed_data/

# 資料目錄（event / booths / projects JSON）。此目錄會被掛載到 host。
# 注意：bind mount 會以 host 權限覆蓋此目錄，故不在此 chown /app/data，
# 改由 entrypoint.sh 於啟動時以 root 修正權限後再降級到 appuser。
RUN mkdir -p /app/data && \
    useradd -m appuser && \
    chown -R appuser:appuser /app

COPY backend/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health')" || exit 1

# 以 root 啟動以修正 bind mount 權限，entrypoint 內再降級到 appuser。
ENTRYPOINT ["/entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
