#!/bin/sh
set -e

# 以 root 啟動時，讓容器內的 appuser 改用「host 上 data/ 目錄擁有者」的 UID/GID 再降級執行。
# 不再 chown 掛載目錄：data/ 同時是 git 工作目錄的一部分（data/*.json 受 git 管理），
# 若改成容器使用者所有，host 上的使用者就無法 git pull 更新 data/booths.json（Permission denied）。
if [ "$(id -u)" = "0" ]; then
    mkdir -p /app/data
    uid=$(stat -c %u /app/data)
    gid=$(stat -c %g /app/data)
    if [ "$uid" != "0" ]; then
        [ "$(id -g appuser)" = "$gid" ] || groupmod -o -g "$gid" appuser
        [ "$(id -u appuser)" = "$uid" ] || usermod -o -u "$uid" appuser
    else
        # data/ 屬於 root（例如由 docker 自動建立）時，才把它交給 appuser。
        chown -R appuser:appuser /app/data
    fi
    exec su -s /bin/sh appuser -c "exec $*"
fi

exec "$@"
