# data/

活動資料（Docker Compose 掛載到容器 `/app/data`；修改後不需重建映像，下一次請求即生效）：

| 檔案 | 內容 |
|---|---|
| `event.json` | 活動名稱、展覽日期與地點、決賽日期與地點、A/B 組名稱、決賽議程（含休息時段）、展架配置是否已確認 |
| `booths.json` | 實體展架座標（依主辦提供平面圖量測；左側 L01–L08、右側 R01–R07，皆由上而下） |
| `projects.json` | 作品資料（固定 `project_id` 關聯展架、海報、發表時段） |

更新方式見根目錄 README「資料更新」。修改後請執行 `python -m app.check_data` 檢查。

> 備份：直接複製此目錄即可。`projects.json.bak` 為 Excel 匯入前的自動備份。
