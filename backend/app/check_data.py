"""檢查 data/*.json：python -m app.check_data（有錯誤時結束碼 1）。"""
import sys

from .data_store import store


def main() -> int:
    d = store.get()
    print(f"作品 {len(d.projects)} 件、展架 {len(d.booths)} 個")
    used = {p["booth_id"] for p in d.projects}
    empty = [b["id"] for b in d.booths if b["id"] not in used]
    if empty:
        print(f"  空展架：{', '.join(empty)}")
    if not d.event.get("booth_mapping_confirmed"):
        print("  注意：展架配置尚未經主辦確認（event.json booth_mapping_confirmed=false）")
    for w in d.warnings:
        print(f"  注意：{w}")
    for e in d.errors:
        print(f"  錯誤：{e}")
    print("檢查通過" if not d.errors else "檢查未通過")
    return 1 if d.errors else 0


if __name__ == "__main__":
    sys.exit(main())
