# 2026 行政 AI 應用競賽｜互動海報展

行政大樓 2 樓海報展的互動導覽網站：展場平面圖（縮放／拖曳／點選展架）、作品資訊卡、決賽議程，
以及本站專屬的管理後台（`/admin`）。
行動優先，米色系「砂岩刊物 Sandstone Editorial」設計系統。

技術架構沿用 2026 NextBit（React 靜態前端＋Python FastAPI＋Docker），方便兩站共同維護；
視覺與 NextBit（Prism Flow 橘色玻璃）刻意區隔。

| 項目 | 內容 |
|---|---|
| 海報展 | 2026/12/17（四）–12/23（三）｜行政大樓 2 樓 |
| 決賽 | 2026/12/18（五）13:00–16:00｜行政大樓 7 樓第一會議室 |
| 作品 | A 組 實作／應用組 11 件、B 組 績效組 4 件 |

> 以上資訊與議程取自主辦提供之《2026行政AI競賽決賽時程.xlsx》（20261213 更新），以主辦單位最終公告為準。

## 架構

```
frontend/  React + Vite + Tailwind v4 + lucide-react → npm run build → 靜態檔
backend/   Python FastAPI → 公開 API + 託管前端靜態檔
data/      活動資料 JSON（Docker 掛載 ./data:/app/data，修改後免重建）
```

- 與 NextBit 相同：Dockerfile 多階段（`node:20-alpine` 建置前端 → `python:3.12-slim` 執行）、
  `entrypoint.sh` 權限處理、安全標頭、SPA fallback（含路徑穿越防護）、Vite `base: './'` 與 `/api` proxy、`.env` 管理。
- 與 NextBit 相同（後台）：帳密由主機指令注入、PBKDF2 雜湊、HMAC token、登入失敗鎖定（`auth.py`／`manage.py`／`scripts/set-admin.*`）。
- 與 NextBit 不同：兩站為子母開發（共用底層架構），**後台與帳密不共用**；本站後台依本次欄位重建。
  不使用 SQLite／排位引擎，資料為 `data/*.json`，後端依檔案修改時間自動重新讀取。

```
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI：公開 API + 靜態託管
│   │   ├── data_store.py    # 讀取 data/*.json（mtime 快取）+ 資料檢查
│   │   ├── schemas.py       # Pydantic 模型（API 回應格式）
│   │   ├── excel_import.py  # 固定欄位 Excel ↔ projects.json 轉檔工具（CLI）
│   │   ├── check_data.py    # 資料檢查 CLI
│   │   ├── admin_store.py   # 後台寫入：檢查 → 快照 → 原子寫入、版本還原
│   │   ├── auth.py          # 後台登入（沿用 NextBit 機制）
│   │   └── manage.py        # 設定管理帳密 CLI
│   │   └── config.py        # 環境變數
│   ├── test_data.py         # 後端測試（資料檢查、報告編號交換、公開 API、後台 API）
│   ├── requirements.txt
│   ├── Dockerfile
│   └── entrypoint.sh
├── frontend/
│   ├── src/
│   │   ├── App.tsx          # 單頁：刊頭、平面圖、作品清單、資訊卡、決賽議程；#/admin 載入後台
│   │   ├── Admin.tsx        # 管理後台（獨立載入，訪客端不下載）
│   │   ├── ExhibitMap.tsx   # 互動 SVG 平面圖（手勢／縮放邏輯沿用 NextBit FloorPlan）
│   │   ├── ProjectCard.tsx  # 作品資訊卡（手機底部卡／桌機右欄）
│   │   ├── venue.ts         # 2 樓場地幾何（柱、大門口、壁插…）
│   │   ├── display.ts       # 顯示規則（時段、待補、連結檢查、標籤換行、搜尋）
│   │   ├── useEventData.ts  # 讀取 API
│   │   ├── api.ts / types.ts
│   │   └── index.css        # 設計系統（tokens + 元件）
│   └── test_display.ts      # 前端顯示規則測試
├── data/
│   ├── event.json           # 活動資訊、組別、決賽議程
│   ├── booths.json          # 15 個展架座標（左 L01–L08、右 R01–R07）
│   └── projects.json        # 15 件作品
├── docker-compose.yml
└── .env.example
```

## API

| Method | Path | 說明 |
|---|---|---|
| GET | `/api/health` | 健康檢查（含作品數、展架數、資料錯誤數；資料有錯時 `status=data_error`） |
| GET | `/api/public/event` | 活動資訊、組別、決賽議程 |
| GET | `/api/public/booths` | 展架座標 |
| GET | `/api/public/projects` | 作品（依發表順序） |

命名與 NextBit 一致（`/api/public/*`）；公開 API 唯讀，不需登入。

### 管理後台 API（需 `Authorization: Bearer <token>`）

| Method | Path | 說明 |
|---|---|---|
| POST | `/api/admin/login` | 帳密登入，回傳 token（8 小時） |
| GET | `/api/admin/me` | 驗證 token |
| GET | `/api/admin/status` | 資料檢查（錯誤／待補）與統計 |
| GET / POST | `/api/admin/projects` | 列出／新增作品 |
| PUT / DELETE | `/api/admin/projects/{project_id}` | 編輯（固定作品 ID 不可改；`?swap_booth=true` 時，選用已占用的展架會與該作品互換）／刪除 |
| POST | `/api/admin/projects/swap` | `kind=order`（預設）：交換兩件同組作品的報告編號、順序、時段、區段；`kind=booth`：只交換展架位置（可跨組） |
| GET / PUT | `/api/admin/event` | 活動資訊、組別、議程、展架配置確認 |
| GET | `/api/admin/history` | 版本紀錄 |
| POST | `/api/admin/history/{id}/restore` | 還原到該次修改之前 |

所有寫入先執行資料檢查，有錯誤回 422 並列出原因、不寫入；寫入前自動快照到 `data/history/`（保留最近 300 筆）。

## 資料格式

### projects.json

| 欄位 | 說明 | 範例 |
|---|---|---|
| `project_id` | **固定作品 ID**，發布後不可變更 | `P001` |
| `report_number` | 最新報告編號（開頭須與組別一致） | `A01` |
| `presentation_order` | 發表順序 | `1` |
| `booth_id` | 實體展架 ID（須存在於 booths.json） | `L01` |
| `group` | `A`（實作／應用組）／`B`（績效組） | `A` |
| `organization` | 參賽單位 | `圖書館研究發展組` |
| `short_name` | 提案簡稱（平面圖、清單用） | `AI 代理人驅動課綱分析與館藏採購` |
| `project_name` | 作品名稱（完整計畫名稱） | |
| `short_description` | 簡短介紹；空白顯示「簡介待補」 | |
| `poster_url` | 海報 PDF（`https://`）；空白顯示「海報待補」並停用按鈕 | |
| `final_date` | 決賽日期 `YYYY-MM-DD` | `2026-12-18` |
| `start_time` / `end_time` | 發表時段 `HH:MM`（台灣時間）；空白顯示「發表時段待確認」 | `13:15` |
| `session_name` | 分站／區段；只有區段時顯示「本組所屬發表區段」 | `實作／應用組 第一場` |
| `venue` | 決賽地點 | `行政大樓 7 樓第一會議室` |
| `demo_url` | Demo 連結（選填，空白則不顯示） | |

**關聯原則**：展架、海報、作品內容皆以 `project_id` 關聯；報告編號、發表順序、時段改變時，
只改這幾個欄位，作品與展架、海報的對應不受影響（`test_data.py` 有交換測試）。
網址分享亦使用 `#/p/P001`。

### booths.json

展架座標量測自主辦提供的《2026行政AI競賽_展場平面圖_左側8攤.png》（1680×2197 px），單位為像素 ÷ 10。
左側 8 攤 `L01–L08`、右側 7 攤 `R01–R07`，皆由上（展場內側）而下（大門口）編號。

### event.json

活動名稱、展覽／決賽日期地點、組別名稱、決賽議程（含開場、休息、評審合議等非作品時段）。
`booth_mapping_confirmed: false` 時網站會顯示「展架配置為暫定，實際位置以現場標示為準」，主辦確認後改為 `true`。

### 資料檢查

`python -m app.check_data`（Docker：`docker compose exec admin-ai python -m app.check_data`）檢查：

- 錯誤（需修正）：作品 ID／報告編號／展架／發表順序重複、展架不存在、報告編號與組別不符、
  時間格式錯誤、開始不早於結束、同日時段重疊、日期格式、連結非 http(s)、必填欄位空白。
- 注意（網站以待補顯示）：海報待補、簡介待補、發表時段待確認、發表順序與時段先後不一致。

## 管理後台

網址：`https://<網站網域>/admin`（自動轉到 `/#/admin`）。

**第一次使用：在部署主機設定帳密**（帳密不放在程式碼、`.env`、compose 或 git；與 NextBit 的帳密各自獨立）：

```bash
docker compose up -d --build
./scripts/set-admin.sh            # 互動輸入帳號與密碼（密碼不回顯，至少 10 字元）；Windows：.\scripts\set-admin.ps1
docker compose exec admin-ai python -m app.manage status   # 查看是否已設定
```

- 只儲存 PBKDF2-SHA256 雜湊於 `data/admin_auth.json`（已 gitignore）。重新執行即為重設密碼，已登入者全部登出。
- 未設定帳密前，後台一律拒絕（顯示「尚未設定管理帳號」）。
- 同一 IP 10 分鐘內登入失敗 5 次即暫停登入；登入有效 8 小時（`ADMINAI_ADMIN_SESSION_HOURS`）。

**功能**

| 分頁 | 功能 |
|---|---|
| 作品資料 | 清單（海報是否提供、時段）、編輯全部欄位、新增、刪除、交換報告順序／展架位置 |
| 活動與議程 | 活動名稱與日期地點、組別名稱、決賽議程（新增／刪除列、休息時段）、「展架配置已經中心確認」 |
| 資料檢查 | 錯誤與待補清單、空展架 |
| 版本紀錄 | 每次儲存前的舊版本，可一鍵還原 |

儲存後網站立即更新，不需重建或重啟。

## 資料更新

> 給中心人員的完整說明（後台操作、資料檔位置、Excel 欄位、補件流程、常見情境、還原）：[docs/資料更新說明.md](docs/資料更新說明.md)

日常補件請用管理後台。大量更新時，也可由主辦提供固定欄位 Excel → 開發人員轉成 JSON → 檢查 → 生效。不需重建映像。

```bash
cd backend
# 1. 以目前資料產生固定欄位 Excel，交給主辦填寫（含「填寫說明」工作表）
python -m app.excel_import export ../data/行政AI_作品資料.xlsx
# 2. 收到回填的 Excel 後，先檢查（不寫入）
python -m app.excel_import import ../data/行政AI_作品資料.xlsx --dry-run
# 3. 檢查通過才寫入 data/projects.json（舊檔自動備份為 projects.json.bak）
python -m app.excel_import import ../data/行政AI_作品資料.xlsx
```

- 正式主機上 `./data` 是掛載目錄：直接更新主機上的 `data/projects.json`（或在容器內執行上述指令，路徑改為 `/app/data/...`），
  後端於下一次請求自動載入新資料（瀏覽器端 API 快取 60 秒）。
- 修改活動資訊或議程：直接編輯 `data/event.json`。
- 修改展架位置：編輯 `data/booths.json`（平面圖變更時）。
- Excel 原始檔已 gitignore，勿提交。

## 本機開發

```bash
# 後端
cd backend
python -m venv .venv && .venv\Scripts\activate   # Windows（macOS/Linux：source .venv/bin/activate）
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000

# 前端（另開終端）
cd frontend
npm install
npm run dev        # http://localhost:5173，/api 自動 proxy 至 :8000
```

> 前端依賴沿用 NextBit 的 `latest`（目前為 Vite 8），需 Node.js **20.19 以上**或 22.12 以上。

## 建置與測試

```bash
cd frontend && npm test && npm run build     # 產出 frontend/dist
cd backend && pip install httpx && python test_data.py   # 後端測試（httpx 供 FastAPI TestClient）
cd backend && python -m app.check_data
```

建置後直接以後端託管：`python -m uvicorn app.main:app --port 8000` → http://localhost:8000

## 正式部署（Docker Compose，流程同 NextBit）

```bash
cp .env.example .env              # 設定 ADMINAI_PORT（預設 8001）
docker compose up -d --build
docker compose exec admin-ai python -m app.check_data
curl http://localhost:8001/api/health
./scripts/set-admin.sh            # 設定管理後台帳密（第一次部署）
```

- 服務名 `admin-ai`、容器 `admin-ai-2026`、映像 `admin-ai-2026:latest`，與 NextBit（`nextbit-2026`）不衝突，可同機並存。
- 對外 Port 預設 **8001**（NextBit 使用 8000）。實際 Port 與網域需依主機配置確認。
- Cloudflare Tunnel／反向代理：本 repo 不含 tunnel 設定（NextBit repo 亦同）。比照 NextBit，在既有 tunnel 新增一筆
  ingress（例如 `hostname: <行政AI網域>` → `service: http://localhost:8001`），**不要修改 NextBit 既有的 ingress**。
- 環境變數：`ADMINAI_PORT`（compose）、`ADMINAI_DATA_DIR`、`ADMINAI_SEED_DIR`、`ADMINAI_STATIC_DIR`、`ADMINAI_API_DOCS=1`（本機開啟 /docs）。
- 掛載的 `./data` 缺檔時，容器會自動從映像內附的預設資料補上，不覆蓋既有檔案。

## 設計系統

依 `.github/skills/spatial-crystal`（適用：行政管理、行程、文件；暖白霧面）實作，詳見 `frontend/src/index.css` 開頭。

| 類別 | 內容 |
|---|---|
| 色彩 | 底 `#F6F1E8`、次底 `#EDE4D6`、卡片 `#FFFCF7`、主色 `#A68B68`（裝飾）、主色深 `#7A6243`（按鈕／連結）、次色 `#B9A58B`、文字 `#40382F`／`#6E6253`、邊框 `#DED4C6`；A 組 `#8A6E4B`、B 組 `#4F5B49` |
| 字體 | 標題襯線（Noto Serif TC／Songti TC／PMingLiU），內文系統無襯線（Noto Sans TC／微軟正黑體）；不載入外部字型 |
| 版面 | 刊物式：編號章節（01 展場／02 作品／03 議程）、細線分隔、襯線數字 |
| 間距 | 4/8/12/16/24/32/48/64 |
| 斷點 | <768 單欄、768–1023 適應、≥1024 地圖＋右欄（資訊卡／清單） |
| 圓角／陰影 | 24（大卡）／16／12（按鈕）；陰影 y 20px 低透明 |
| 互動 | 觸控 ≥44px；hover／focus-visible／pressed／disabled（虛線框＋文字，不只靠透明度）；動態 140–280ms；`prefers-reduced-motion`、`forced-colors` |
| 對比 | WCAG AA：建議色 `#827667` 文字對比僅 3.9:1、`#A68B68` 2.9:1，故文字改用 `#6E6253`／`#7A6243`，原色保留於裝飾 |

## 安全與隱私

- 公開 API 唯讀；正式環境不公開 `/docs`。
- 後台：帳密只存雜湊、token 有效期限、登入失敗鎖定、`/api/admin/*` 不快取；CORS 只開放 GET，跨網域無法呼叫後台寫入 API。
- `data/admin_auth.json`、`data/history/` 不提交 git、不進映像。
- 海報／Demo 連結只接受 `http(s)`（前後端皆檢查），以新視窗 `noopener` 開啟。
- `.env`、Excel 原始檔不提交。
