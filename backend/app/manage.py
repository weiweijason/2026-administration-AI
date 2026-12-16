"""管理指令。

設定 / 重設管理端帳密（互動式，輸入不回顯）：
    python -m app.manage set-admin
    python -m app.manage set-admin --username admin

自動化（從 stdin 讀密碼，避免出現在指令列或 history）：
    printf '%s' "$PASS" | python -m app.manage set-admin --username admin --password-stdin

查看狀態（不顯示任何雜湊或密鑰）：
    python -m app.manage status
"""
from __future__ import annotations

import argparse
import getpass
import sys

from . import auth


def cmd_set_admin(args: argparse.Namespace) -> int:
    username = args.username or input("管理帳號: ").strip()
    if args.password_stdin:
        password = sys.stdin.readline().rstrip("\r\n")
    else:
        password = getpass.getpass("管理密碼（不會顯示）: ")
        confirm = getpass.getpass("再次輸入密碼: ")
        if password != confirm:
            print("錯誤：兩次輸入的密碼不一致，未變更。", file=sys.stderr)
            return 1
    try:
        path = auth.set_credentials(username, password)
    except ValueError as e:
        print(f"錯誤：{e}", file=sys.stderr)
        return 1
    print(f"完成：已設定管理帳號「{username}」（雜湊儲存於 {path}）。既有登入已全部失效。")
    return 0


def cmd_status(_: argparse.Namespace) -> int:
    data = auth.load_auth()
    if not data:
        print("尚未設定管理帳號。請執行：python -m app.manage set-admin")
        return 1
    print(f"已設定管理帳號：{data['username']}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.manage", description="2026 行政 AI 應用競賽 管理指令")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("set-admin", help="設定 / 重設管理端帳號密碼")
    p.add_argument("--username", help="管理帳號（省略則互動輸入）")
    p.add_argument("--password-stdin", action="store_true", help="從 stdin 讀取密碼（自動化用）")
    p.set_defaults(func=cmd_set_admin)
    s = sub.add_parser("status", help="查看是否已設定管理帳號")
    s.set_defaults(func=cmd_status)
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
