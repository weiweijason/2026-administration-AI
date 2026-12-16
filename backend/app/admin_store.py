"""管理後台的資料寫入：檢查 → 快照 → 原子寫入。

- 每次寫入前先以 data_store.validate 檢查，有錯誤即拒絕（不寫入）。
- 寫入前把目前檔案快照到 DATA_DIR/history/，可於後台「版本紀錄」還原。
- 以暫存檔＋os.replace 原子寫入，避免讀到寫一半的檔案。
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path
from typing import Any

from . import config
from .data_store import validate

_lock = threading.Lock()
HISTORY_KEEP = 300
EDITABLE_FILES = ("projects.json", "event.json")
_HIST_NAME = re.compile(r"^(\d{8}-\d{6}-\d{3})_(projects|event)\.json$")


class DataError(Exception):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors))
        self.errors = errors


def _path(name: str) -> Path:
    return config.DATA_DIR / name


def _history_dir() -> Path:
    d = config.DATA_DIR / "history"
    d.mkdir(parents=True, exist_ok=True)
    return d


def read(name: str) -> dict:
    return json.loads(_path(name).read_text(encoding="utf-8"))


def _write_json(path: Path, doc: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    # 確保 mtime 改變（同一秒內連續寫入時，讀取端依 mtime 判斷是否重新載入）。
    st = path.stat()
    os.utime(path, ns=(st.st_atime_ns, max(st.st_mtime_ns, time.time_ns())))


def _snapshot(name: str, user: str, note: str) -> None:
    src = _path(name)
    if not src.exists():
        return
    stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{int(time.time() * 1000) % 1000:03d}"
    doc = {"saved_at": int(time.time()), "user": user, "note": note, "data": read(name)}
    (_history_dir() / f"{stamp}_{name}").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    files = sorted(p for p in _history_dir().iterdir() if _HIST_NAME.match(p.name))
    for old in files[:-HISTORY_KEEP]:
        old.unlink(missing_ok=True)


def _check(event: dict, projects: list[dict]) -> list[str]:
    booths = read("booths.json").get("booths", [])
    errors, _ = validate(event, booths, projects)
    return errors


def save_projects(projects: list[dict], user: str, note: str) -> None:
    with _lock:
        event = read("event.json")
        errors = _check(event, projects)
        if errors:
            raise DataError(errors)
        old = read("projects.json")
        _snapshot("projects.json", user, note)
        projects = sorted(projects, key=lambda p: (p.get("presentation_order") or 0, p.get("project_id")))
        _write_json(_path("projects.json"), {"_comment": old.get("_comment", ""), "projects": projects})


def save_event(event: dict, user: str, note: str) -> None:
    with _lock:
        projects = read("projects.json").get("projects", [])
        errors = _check(event, projects)
        if errors:
            raise DataError(errors)
        _snapshot("event.json", user, note)
        _write_json(_path("event.json"), event)


def list_history() -> list[dict[str, Any]]:
    out = []
    for p in sorted(_history_dir().iterdir(), reverse=True):
        m = _HIST_NAME.match(p.name)
        if not m:
            continue
        try:
            doc = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        out.append({
            "id": p.name,
            "file": f"{m.group(2)}.json",
            "saved_at": doc.get("saved_at"),
            "user": doc.get("user", ""),
            "note": doc.get("note", ""),
        })
    return out


def restore(history_id: str, user: str) -> str:
    m = _HIST_NAME.match(history_id)
    if not m:
        raise FileNotFoundError(history_id)
    path = _history_dir() / history_id
    if not path.exists():
        raise FileNotFoundError(history_id)
    doc = json.loads(path.read_text(encoding="utf-8"))
    data = doc["data"]
    name = f"{m.group(2)}.json"
    note = f"還原至 {history_id[:15]} 之前的版本"
    if name == "projects.json":
        save_projects(data.get("projects", []), user, note)
    else:
        save_event(data, user, note)
    return name
