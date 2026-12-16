"""活動資料讀取與檢查。

資料來源為 DATA_DIR 下的三個 JSON 檔：
- event.json     活動資訊、組別、決賽議程（含休息時段）
- booths.json    實體展架座標（依主辦提供之平面圖）
- projects.json  作品資料（以固定 project_id 關聯展架、海報、時段）

讀取時依檔案修改時間快取：主辦更新 JSON 後不需重啟服務，下一次請求即生效。
"""
from __future__ import annotations

import json
import re
import shutil
import threading
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

from . import config

FILES = ("event.json", "booths.json", "projects.json")

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_REPORT = re.compile(r"^[AB]\d{2}$")
_PID = re.compile(r"^P\d{3}$")


@dataclass
class Dataset:
    event: dict[str, Any]
    booths: list[dict[str, Any]]
    projects: list[dict[str, Any]]
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def ensure_data_files(data_dir: Path | None = None, seed_dir: Path | None = None) -> None:
    """掛載目錄缺檔時，從映像內附的預設資料補上（不覆蓋既有檔案）。"""
    data_dir = data_dir or config.DATA_DIR
    seed_dir = seed_dir or config.SEED_DIR
    data_dir.mkdir(parents=True, exist_ok=True)
    if seed_dir.resolve() == data_dir.resolve():
        return
    for name in FILES:
        src, dst = seed_dir / name, data_dir / name
        if not dst.exists() and src.exists():
            shutil.copyfile(src, dst)


def _minutes(t: str) -> int:
    h, m = t.split(":")
    return int(h) * 60 + int(m)


def _valid_url(u: str) -> bool:
    return u.startswith("https://") or u.startswith("http://")


def validate(event: dict, booths: list[dict], projects: list[dict]) -> tuple[list[str], list[str]]:
    """檢查重複 ID、報告編號、展架對應與時間矛盾。回傳 (errors, warnings)。

    errors：資料錯誤，網站不應上線（例如兩件作品同一展架）。
    warnings：缺件或待確認（例如海報未提供），網站以「待補」顯示。
    """
    errors: list[str] = []
    warnings: list[str] = []

    booth_ids = [b.get("id") for b in booths]
    dup_booths = {b for b in booth_ids if booth_ids.count(b) > 1}
    if dup_booths:
        errors.append(f"booths.json 展架 ID 重複：{', '.join(sorted(dup_booths))}")
    booth_set = set(booth_ids)

    def dups(key: str) -> dict[Any, list[str]]:
        seen: dict[Any, list[str]] = {}
        for p in projects:
            v = p.get(key)
            if v in (None, ""):
                continue
            seen.setdefault(v, []).append(p.get("project_id", "?"))
        return {k: v for k, v in seen.items() if len(v) > 1}

    for key, label in (
        ("project_id", "作品 ID"),
        ("report_number", "報告編號"),
        ("booth_id", "展架"),
        ("presentation_order", "發表順序"),
    ):
        for v, pids in dups(key).items():
            errors.append(f"{label}重複：{v}（{', '.join(pids)}）")

    groups = set((event.get("groups") or {}).keys())
    slots: list[tuple[str, int, int, str]] = []
    for p in projects:
        pid = p.get("project_id") or "?"
        if not _PID.match(str(pid)):
            errors.append(f"{pid}：project_id 格式應為 P001")
        rn = str(p.get("report_number") or "")
        if not _REPORT.match(rn):
            errors.append(f"{pid}：報告編號「{rn}」格式應為 A01 / B01")
        g = p.get("group")
        if g not in groups:
            errors.append(f"{pid}：組別「{g}」不存在於 event.json")
        elif rn[:1] and rn[:1] != g:
            errors.append(f"{pid}：報告編號 {rn} 與組別 {g} 不一致")
        bid = p.get("booth_id")
        if not bid:
            errors.append(f"{pid}：未指定展架 booth_id")
        elif bid not in booth_set:
            errors.append(f"{pid}：展架 {bid} 不存在於 booths.json")
        for k in ("organization", "project_name"):
            if not str(p.get(k) or "").strip():
                errors.append(f"{pid}：缺少必填欄位 {k}")

        st, et = str(p.get("start_time") or ""), str(p.get("end_time") or "")
        if st or et:
            if not (_TIME.match(st) and _TIME.match(et)):
                errors.append(f"{pid}：時間格式應為 HH:MM（{st}–{et}）")
            elif _minutes(st) >= _minutes(et):
                errors.append(f"{pid}：開始時間 {st} 不早於結束時間 {et}")
            else:
                slots.append((str(p.get("final_date") or ""), _minutes(st), _minutes(et), pid))
        else:
            warnings.append(f"{pid}：發表時段待確認")
        fd = str(p.get("final_date") or "")
        if fd:
            try:
                date.fromisoformat(fd)
            except ValueError:
                errors.append(f"{pid}：決賽日期「{fd}」格式應為 YYYY-MM-DD")

        for k, label in (("poster_url", "海報"), ("demo_url", "Demo")):
            u = str(p.get(k) or "").strip()
            if u and not _valid_url(u):
                errors.append(f"{pid}：{label}連結需以 http:// 或 https:// 開頭")
        if not str(p.get("poster_url") or "").strip():
            warnings.append(f"{pid}：海報待補")
        if not str(p.get("short_description") or "").strip():
            warnings.append(f"{pid}：簡介待補")

    # 活動與議程。
    for key in ("name",):
        if not str(event.get(key) or "").strip():
            errors.append(f"活動資訊缺少 {key}")
    for k1, k2 in (("exhibition", "start_date"), ("exhibition", "end_date"), ("final", "date")):
        v = str((event.get(k1) or {}).get(k2) or "")
        try:
            date.fromisoformat(v)
        except ValueError:
            errors.append(f"活動資訊 {k1}.{k2}「{v}」格式應為 YYYY-MM-DD")
    sessions = set()
    for i, a in enumerate(event.get("agenda") or [], 1):
        st, et = str(a.get("start_time") or ""), str(a.get("end_time") or "")
        if not (_TIME.match(st) and _TIME.match(et)):
            errors.append(f"議程第 {i} 列：時間格式應為 HH:MM（{st}–{et}）")
        elif _minutes(st) >= _minutes(et):
            errors.append(f"議程第 {i} 列：開始時間 {st} 不早於結束時間 {et}")
        if not str(a.get("title") or "").strip():
            errors.append(f"議程第 {i} 列：缺少標題")
        if a.get("session_name"):
            sessions.add(a["session_name"])
    for p in projects:
        sn = p.get("session_name")
        if sn and sessions and sn not in sessions:
            warnings.append(f"{p.get('project_id')}：分站／區段「{sn}」不在決賽議程中")

    # 同日發表時段不可重疊。
    slots.sort()
    for a, b in zip(slots, slots[1:]):
        if a[0] == b[0] and b[1] < a[2]:
            errors.append(f"發表時段重疊：{a[3]} 與 {b[3]}")

    # 發表順序應與時段先後一致（報告編號交換後易出錯）。
    timed = sorted(
        (p for p in projects if p.get("start_time") and _TIME.match(str(p.get("start_time")))),
        key=lambda p: (str(p.get("final_date") or ""), _minutes(p["start_time"])),
    )
    orders = [p.get("presentation_order") for p in timed]
    if orders != sorted(orders):
        warnings.append("發表順序（presentation_order）與時段先後不一致，請確認")

    return errors, warnings


class _Store:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._mtimes: tuple[float, ...] | None = None
        self._data: Dataset | None = None

    def _read(self, data_dir: Path) -> Dataset:
        def load(name: str) -> Any:
            with open(data_dir / name, encoding="utf-8") as f:
                return json.load(f)

        event = load("event.json")
        booths = load("booths.json").get("booths", [])
        projects = load("projects.json").get("projects", [])
        projects = sorted(projects, key=lambda p: (p.get("presentation_order") or 0, p.get("project_id")))
        errors, warnings = validate(event, booths, projects)
        return Dataset(event=event, booths=booths, projects=projects, errors=errors, warnings=warnings)

    def get(self) -> Dataset:
        data_dir = config.DATA_DIR
        mtimes = tuple((data_dir / n).stat().st_mtime for n in FILES)
        with self._lock:
            if self._data is None or mtimes != self._mtimes:
                self._data = self._read(data_dir)
                self._mtimes = mtimes
                for e in self._data.errors:
                    print(f"[data] ERROR {e}", flush=True)
            return self._data


store = _Store()
