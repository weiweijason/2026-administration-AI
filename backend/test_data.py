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


class AdminTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient

        from app import auth
        from app.main import app

        cls.auth = auth
        cls.c = TestClient(app)

    def setUp(self):
        for n in ("event.json", "booths.json", "projects.json"):
            shutil.copyfile(ROOT / "data" / n, TMP / n)
        self.auth._fails.clear()

    def login(self):
        self.auth.set_credentials("admin", "correct-horse-1")
        r = self.c.post("/api/admin/login", json={"username": "admin", "password": "correct-horse-1"})
        self.assertEqual(r.status_code, 200)
        return {"Authorization": f"Bearer {r.json()['token']}"}

    def test_not_configured_and_unauthorized(self):
        (TMP / "admin_auth.json").unlink(missing_ok=True)
        self.assertEqual(self.c.get("/api/admin/projects").status_code, 503)
        self.auth.set_credentials("admin", "correct-horse-1")
        self.assertEqual(self.c.get("/api/admin/projects").status_code, 401)
        self.assertEqual(self.c.get("/api/admin/projects", headers={"Authorization": "Bearer x.y"}).status_code, 401)

    def test_login_lockout(self):
        self.auth.set_credentials("admin", "correct-horse-1")
        for _ in range(5):
            self.assertEqual(self.c.post("/api/admin/login", json={"username": "admin", "password": "bad"}).status_code, 401)
        r = self.c.post("/api/admin/login", json={"username": "admin", "password": "correct-horse-1"})
        self.assertEqual(r.status_code, 429)

    def test_edit_project_and_public_reflects(self):
        h = self.login()
        p = self.c.get("/api/admin/projects", headers=h).json()[0]
        p["poster_url"] = "https://example.org/p001.pdf"
        p["short_description"] = "  測試簡介  "
        r = self.c.put(f"/api/admin/projects/{p['project_id']}", json=p, headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        pub = self.c.get("/api/public/projects").json()[0]
        self.assertEqual(pub["poster_url"], "https://example.org/p001.pdf")
        self.assertEqual(pub["short_description"], "測試簡介")
        self.assertTrue(any(x["note"].startswith("編輯 P001") for x in self.c.get("/api/admin/history", headers=h).json()))

    def test_invalid_edit_rejected(self):
        h = self.login()
        ps = self.c.get("/api/admin/projects", headers=h).json()
        p = ps[1]
        p["booth_id"] = ps[0]["booth_id"]
        r = self.c.put(f"/api/admin/projects/{p['project_id']}", json=p, headers=h)
        self.assertEqual(r.status_code, 422)
        self.assertTrue(any("展架重複" in e for e in r.json()["detail"]["errors"]))
        self.assertEqual(self.c.get("/api/public/projects").json()[1]["booth_id"], "L02")  # 未寫入

    def test_project_id_immutable(self):
        h = self.login()
        p = self.c.get("/api/admin/projects", headers=h).json()[0]
        p["project_id"] = "P099"
        self.assertEqual(self.c.put("/api/admin/projects/P001", json=p, headers=h).status_code, 400)

    def test_swap_keeps_booth_and_poster(self):
        h = self.login()
        r = self.c.post("/api/admin/projects/swap", json={"project_a": "P002", "project_b": "P005"}, headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        by = {p["project_id"]: p for p in self.c.get("/api/public/projects").json()}
        self.assertEqual((by["P002"]["report_number"], by["P002"]["booth_id"], by["P002"]["start_time"]), ("A05", "L02", "13:51"))
        self.assertEqual((by["P005"]["report_number"], by["P005"]["booth_id"]), ("A02", "L05"))
        bad = self.c.post("/api/admin/projects/swap", json={"project_a": "P001", "project_b": "P012"}, headers=h)
        self.assertEqual(bad.status_code, 400)  # 跨組

    def test_swap_booth_when_all_full(self):
        """展架全滿時：編輯選用已占用展架 + swap_booth，兩件作品互換展架。"""
        h = self.login()
        p = self.c.get("/api/admin/projects", headers=h).json()[0]  # P001 @ L01
        p["booth_id"] = "L03"
        r = self.c.put("/api/admin/projects/P001?swap_booth=true", json=p, headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        by = {x["project_id"]: x for x in self.c.get("/api/public/projects").json()}
        self.assertEqual((by["P001"]["booth_id"], by["P003"]["booth_id"]), ("L03", "L01"))
        self.assertEqual(by["P003"]["report_number"], "A03")  # 其他欄位不動
        # 交換區：跨組交換展架
        r = self.c.post("/api/admin/projects/swap", json={"project_a": "P001", "project_b": "P012", "kind": "booth"}, headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        by = {x["project_id"]: x for x in self.c.get("/api/public/projects").json()}
        self.assertEqual(by["P001"]["booth_id"], "R04")
        self.assertEqual(by["P012"]["booth_id"], "L03")
        self.assertEqual(by["P012"]["report_number"], "B01")

    def test_create_delete_restore(self):
        h = self.login()
        new = dict(self.c.get("/api/admin/projects", headers=h).json()[0])
        new.update(project_id="P016", report_number="A12", presentation_order=16, booth_id="L01")
        self.assertEqual(self.c.post("/api/admin/projects", json=new, headers=h).status_code, 422)  # 展架已占用
        self.assertEqual(self.c.delete("/api/admin/projects/P015", headers=h).status_code, 200)
        self.assertEqual(len(self.c.get("/api/public/projects").json()), 14)
        hist = self.c.get("/api/admin/history", headers=h).json()
        r = self.c.post(f"/api/admin/history/{hist[0]['id']}/restore", headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(len(self.c.get("/api/public/projects").json()), 15)
        self.assertEqual(self.c.post("/api/admin/history/..%2fadmin_auth.json/restore", headers=h).status_code, 404)

    def test_event_update(self):
        h = self.login()
        ev = self.c.get("/api/admin/event", headers=h).json()
        ev["booth_mapping_confirmed"] = True
        self.assertEqual(self.c.put("/api/admin/event", json=ev, headers=h).status_code, 200)
        self.assertTrue(self.c.get("/api/public/event").json()["booth_mapping_confirmed"])
        ev["agenda"][0]["end_time"] = "12:00"
        self.assertEqual(self.c.put("/api/admin/event", json=ev, headers=h).status_code, 422)


if __name__ == "__main__":
    unittest.main(verbosity=2)
