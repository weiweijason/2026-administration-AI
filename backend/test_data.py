"""後端資料與 API 測試：cd backend && python test_data.py

涵蓋：正式資料檢查通過、重複 ID / 展架 / 報告編號偵測、時間矛盾、
報告編號交換後作品-展架-海報關聯不變、公開 API 回應。
"""
import copy
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp())
for n in ("event.json", "booths.json", "projects.json"):
    shutil.copyfile(ROOT / "data" / n, TMP / n)
os.environ["ADMINAI_DATA_DIR"] = str(TMP)
os.environ["ADMINAI_SEED_DIR"] = str(TMP)
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.data_store import validate  # noqa: E402


def load():
    ev = json.loads((TMP / "event.json").read_text(encoding="utf-8"))
    bo = json.loads((TMP / "booths.json").read_text(encoding="utf-8"))["booths"]
    pr = json.loads((TMP / "projects.json").read_text(encoding="utf-8"))["projects"]
    return ev, bo, pr


class DataTests(unittest.TestCase):
    def setUp(self):
        self.ev, self.bo, self.pr = load()

    def test_official_data_valid(self):
        errors, _ = validate(self.ev, self.bo, self.pr)
        self.assertEqual(errors, [])
        self.assertEqual(len(self.pr), 15)
        self.assertEqual(len(self.bo), 15)
        self.assertEqual(sum(1 for b in self.bo if b["side"] == "left"), 8)

    def test_duplicate_booth(self):
        pr = copy.deepcopy(self.pr)
        pr[1]["booth_id"] = pr[0]["booth_id"]
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertTrue(any("展架重複" in e for e in errors))

    def test_duplicate_ids(self):
        pr = copy.deepcopy(self.pr)
        pr[1]["project_id"] = pr[0]["project_id"]
        pr[3]["report_number"] = pr[2]["report_number"]
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertTrue(any("作品 ID重複" in e for e in errors))
        self.assertTrue(any("報告編號重複" in e for e in errors))

    def test_unknown_booth_and_group_mismatch(self):
        pr = copy.deepcopy(self.pr)
        pr[0]["booth_id"] = "Z99"
        pr[1]["report_number"] = "B09"  # 組別 A 卻用 B 編號
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertTrue(any("不存在於 booths.json" in e for e in errors))
        self.assertTrue(any("與組別" in e for e in errors))

    def test_time_conflicts(self):
        pr = copy.deepcopy(self.pr)
        pr[0]["end_time"] = pr[0]["start_time"]
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertTrue(any("不早於" in e for e in errors))
        pr = copy.deepcopy(self.pr)
        pr[1]["start_time"] = "13:20"  # 與 A01 13:15–13:24 重疊
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertTrue(any("重疊" in e for e in errors))

    def test_missing_time_is_warning(self):
        pr = copy.deepcopy(self.pr)
        pr[0]["start_time"] = pr[0]["end_time"] = ""
        errors, warnings = validate(self.ev, self.bo, pr)
        self.assertEqual(errors, [])
        self.assertTrue(any("發表時段待確認" in w for w in warnings))

    def test_bad_url(self):
        pr = copy.deepcopy(self.pr)
        pr[0]["poster_url"] = "javascript:alert(1)"
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertTrue(any("海報連結" in e for e in errors))

    def test_report_number_swap_keeps_links(self):
        """A02 與 A05 交換報告順序：作品、展架、海報關聯以 project_id 為準，不得錯亂。"""
        pr = copy.deepcopy(self.pr)
        a = next(p for p in pr if p["report_number"] == "A02")
        b = next(p for p in pr if p["report_number"] == "A05")
        a["poster_url"] = "https://example.org/a.pdf"
        b["poster_url"] = "https://example.org/b.pdf"
        before = {p["project_id"]: (p["booth_id"], p["poster_url"], p["project_name"]) for p in pr}
        for k in ("report_number", "presentation_order", "start_time", "end_time"):
            a[k], b[k] = b[k], a[k]
        errors, _ = validate(self.ev, self.bo, pr)
        self.assertEqual(errors, [])
        after = {p["project_id"]: (p["booth_id"], p["poster_url"], p["project_name"]) for p in pr}
        self.assertEqual(before, after)
        self.assertEqual(a["report_number"], "A05")
        self.assertEqual(a["start_time"], "13:51")


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        from app.main import app

        cls.c = TestClient(app)

    def test_health(self):
        r = self.c.get("/api/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

    def test_public(self):
        self.assertEqual(len(self.c.get("/api/public/projects").json()), 15)
        self.assertEqual(len(self.c.get("/api/public/booths").json()), 15)
        ev = self.c.get("/api/public/event").json()
        self.assertEqual(ev["final"]["date"], "2026-12-18")

    def test_hot_reload(self):
        """更新 projects.json 後不需重啟即生效。"""
        doc = json.loads((TMP / "projects.json").read_text(encoding="utf-8"))
        doc["projects"][0]["poster_url"] = "https://example.org/new.pdf"
        (TMP / "projects.json").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        st = (TMP / "projects.json").stat()
        os.utime(TMP / "projects.json", (st.st_atime, st.st_mtime + 5))
        first = self.c.get("/api/public/projects").json()[0]
        self.assertEqual(first["poster_url"], "https://example.org/new.pdf")

    def test_path_traversal_blocked(self):
        r = self.c.get("/..%2f..%2fdata%2fprojects.json")
        self.assertNotIn('"projects"', r.text)


if __name__ == "__main__":
    unittest.main(verbosity=2)
