# 設定 / 重設 2026 行政 AI 應用競賽 管理後台帳號密碼（Windows 部署主機）。
#   .\scripts\set-admin.ps1
#   .\scripts\set-admin.ps1 -Username admin
# 密碼只以雜湊存於 .\data\admin_auth.json，不會出現在指令列或 history。
param([string]$Username = "")
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$service = if ($env:ADMINAI_SERVICE) { $env:ADMINAI_SERVICE } else { "admin-ai" }
if (-not (docker compose ps -q $service)) {
  Write-Error "容器 $service 未啟動，請先執行：docker compose up -d --build"
}
$cmd = @("compose", "exec", "-it", "-u", "appuser", $service, "python", "-m", "app.manage", "set-admin")
if ($Username) { $cmd += @("--username", $Username) }
& docker @cmd
