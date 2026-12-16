"""主辦單位固定欄位 Excel ↔ data/projects.json 轉檔工具（開發人員使用，非網站功能）。

用法（於 backend/ 目錄）：
  python -m app.excel_import export ../data/行政AI_作品資料.xlsx    # 以目前資料產生固定欄位 Excel，交給主辦填寫
  python -m app.excel_import import ../data/行政AI_作品資料.xlsx --dry-run   # 只檢查不寫入
  python -m app.excel_import import ../data/行政AI_作品資料.xlsx             # 檢查通過才寫入 projects.json（舊檔備份為 .bak）

Docker 內：docker compose exec admin-ai python -m app.excel_import import /app/data/xxx.xlsx

表頭可用英文欄位名或中文名稱（見 COLUMNS）。以 project_id 為唯一索引；檢查失敗時不寫入。
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import date, datetime, time
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill

from . import config
from .data_store import validate

# (欄位, 中文表頭, 欄寬)
COLUMNS = [
    ("project_id", "固定作品ID", 12),
    ("report_number", "報告編號", 10),
    ("presentation_order", "發表順序", 10),
    ("booth_id", "展架位置ID", 12),
    ("group", "組別", 8),
    ("organization", "參賽單位", 22),
    ("short_name", "提案簡稱", 30),
    ("project_name", "作品名稱", 40),
    ("short_description", "簡短介紹", 50),
    ("poster_url", "海報PDF連結", 40),
    ("final_date", "決賽日期", 12),
    ("start_time", "開始時間", 10),
    ("end_time", "結束時間", 10),
    ("session_name", "分站／區段", 22),
    ("venue", "決賽地點", 24),
    ("demo_url", "Demo連結（選填）", 30),
]
HEADER_TO_FIELD = {}
for f, zh, _ in COLUMNS:
    HEADER_TO_FIELD[f.lower()] = f
    HEADER_TO_FIELD[zh] = f


def _cell(v) -> str:
    if v is None:
        return ""
    if isinstance(v, datetime):
        return v.date().isoformat() if v.time() == time(0) else v.strftime("%H:%M")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, time):
        return v.strftime("%H:%M")
    if isinstance(v, float) and 0 <= v < 1:  # Excel 時間序列值
        mins = round(v * 24 * 60)
        return f"{mins // 60:02d}:{mins % 60:02d}"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def read_excel(path: Path, sheet: str | None = None) -> list[dict]:
    wb = load_workbook(path, data_only=True)
    ws = wb[sheet] if sheet else wb.worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        raise ValueError("工作表是空的")
    header = [HEADER_TO_FIELD.get(_cell(h).lower(), HEADER_TO_FIELD.get(_cell(h))) for h in rows[0]]
    missing = [f for f, _, _ in COLUMNS if f not in header and f not in ("demo_url", "short_name")]
    if missing:
        raise ValueError(f"缺少欄位：{', '.join(missing)}")
    out = []
    for r in rows[1:]:
        rec = {f: _cell(v) for f, v in zip(header, r) if f}
        if not any(rec.values()):
            continue
        for f, _, _ in COLUMNS:
            rec.setdefault(f, "")
        rec["report_number"] = rec["report_number"].upper()
        rec["group"] = rec["group"].upper()[:1]
        rec["booth_id"] = rec["booth_id"].upper()
        try:
            rec["presentation_order"] = int(rec["presentation_order"])
        except ValueError:
            rec["presentation_order"] = 0
        out.append({f: rec[f] for f, _, _ in COLUMNS})
    return out


def export_excel(path: Path) -> None:
    data = json.loads((config.DATA_DIR / "projects.json").read_text(encoding="utf-8"))
    wb = Workbook()
    ws = wb.active
    ws.title = "作品資料"
    ws.append([zh for _, zh, _ in COLUMNS])
    for i, (_, _, w) in enumerate(COLUMNS, 1):
        c = ws.cell(row=1, column=i)
        c.font = Font(bold=True)
        c.fill = PatternFill("solid", fgColor="EDE4D6")
        ws.column_dimensions[c.column_letter].width = w
    for p in data.get("projects", []):
        ws.append([p.get(f, "") for f, _, _ in COLUMNS])
    ws.freeze_panes = "B2"
    note = wb.create_sheet("填寫說明")
    for line in (
        "固定作品ID（P001…）一經發布不可變更；報告編號、發表順序、時段可隨議程調整。",
        "展架位置ID 對應實體展架：左側 L01–L08（由上而下），右側 R01–R07（由上而下）。",
        "組別：A＝實作／應用組，B＝績效組；報告編號開頭須與組別一致。",
        "決賽日期 YYYY-MM-DD；開始／結束時間 HH:MM（台灣時間）。未確認請留空，網站顯示「發表時段待確認」。",
        "海報 PDF 連結、Demo 連結需以 https:// 開頭；未提供請留空，網站顯示「海報待補」。",
    ):
        note.append([line])
    note.column_dimensions["A"].width = 110
    wb.save(path)


def import_excel(path: Path, sheet: str | None, dry_run: bool) -> int:
    projects = read_excel(path, sheet)
    event = json.loads((config.DATA_DIR / "event.json").read_text(encoding="utf-8"))
    booths = json.loads((config.DATA_DIR / "booths.json").read_text(encoding="utf-8")).get("booths", [])
    errors, warnings = validate(event, booths, projects)
    print(f"讀取 {len(projects)} 件作品")
    for w in warnings:
        print(f"  注意：{w}")
    for e in errors:
        print(f"  錯誤：{e}")
    if errors:
        print("檢查未通過，未寫入。")
        return 1
    if dry_run:
        print("檢查通過（dry-run，未寫入）。")
        return 0
    target = config.DATA_DIR / "projects.json"
    old = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    if target.exists():
        shutil.copyfile(target, target.with_suffix(".json.bak"))
    doc = {"_comment": old.get("_comment", ""), "projects": projects}
    tmp = target.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(target)
    print(f"已寫入 {target}（舊檔備份為 projects.json.bak）")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export", help="以目前資料產生固定欄位 Excel")
    e.add_argument("xlsx", type=Path)
    i = sub.add_parser("import", help="由固定欄位 Excel 更新 projects.json")
    i.add_argument("xlsx", type=Path)
    i.add_argument("--sheet")
    i.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    if a.cmd == "export":
        export_excel(a.xlsx)
        print(f"已產生 {a.xlsx}")
        return 0
    return import_excel(a.xlsx, a.sheet, a.dry_run)


if __name__ == "__main__":
    sys.exit(main())
