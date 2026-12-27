[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

$repoRoot = "D:\Antigravity\汽車保養費用"
$envFile = Join-Path $repoRoot ".env.line.local"
$dataFile = Join-Path $repoRoot "web\data\caddy-data.json"

function Mask-Secret([string]$val) {
    if ([string]::IsNullOrWhiteSpace($val)) { return "（尚未設定）" }
    if ($val.Length -le 10) { return "****" }
    return $val.Substring(0, 4) + "..." + $val.Substring($val.Length - 4)
}

function Clean-Input([string]$val) {
    if ($null -eq $val) { return "" }
    return $val.Trim().Trim('"').Trim("'")
}

$cfg = @{
    LINE_CHANNEL_ACCESS_TOKEN = ""
    LINE_USER_ID              = ""
}

if (Test-Path $envFile) {
    Get-Content $envFile -Encoding UTF8 | ForEach-Object {
        if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') {
            $k = $Matches[1].Trim()
            $v = Clean-Input $Matches[2]
            if ($cfg.ContainsKey($k)) { $cfg[$k] = $v }
        }
    }
}

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  MY AI HELPER - LINE 機油保養推播設定與連線測試工具" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "（直接按 Enter 保留原值；設定僅存於本機並自動限制存取權限）`n" -ForegroundColor Gray

Write-Host ("1. LINE_CHANNEL_ACCESS_TOKEN 目前狀態：" + (Mask-Secret $cfg.LINE_CHANNEL_ACCESS_TOKEN)) -ForegroundColor Yellow
$inToken = Clean-Input (Read-Host "   請輸入 MY AI HELPER 的 Channel Access Token")
if ($inToken) { $cfg.LINE_CHANNEL_ACCESS_TOKEN = $inToken }

Write-Host ("2. LINE_USER_ID 目前狀態：" + (Mask-Secret $cfg.LINE_USER_ID)) -ForegroundColor Yellow
$inUid = Clean-Input (Read-Host "   請輸入接收通知的 LINE User ID（U 開頭）")
if ($inUid) { $cfg.LINE_USER_ID = $inUid }

if (-not $cfg.LINE_CHANNEL_ACCESS_TOKEN -or -not $cfg.LINE_USER_ID) {
    Write-Host "`nToken 或 User ID 尚未填寫完整，已取消儲存與測試。" -ForegroundColor Red
    exit 1
}

# 寫入本機設定並以 NTFS icacls 收緊權限為僅目前使用者可讀寫
$parentDir = Split-Path $envFile -Parent
if (-not (Test-Path $parentDir)) { New-Item -ItemType Directory -Force -Path $parentDir | Out-Null }

$content = @(
    "LINE_CHANNEL_ACCESS_TOKEN=$($cfg.LINE_CHANNEL_ACCESS_TOKEN)"
    "LINE_USER_ID=$($cfg.LINE_USER_ID)"
) -join "`r`n"
[System.IO.File]::WriteAllText($envFile, $content, (New-Object System.Text.UTF8Encoding($false)))

& icacls $envFile /inheritance:r /grant:r "${env:USERNAME}:(R,W)" | Out-Null
Write-Host "`n已儲存本機設定並套用僅限目前使用者可讀寫權限：$envFile" -ForegroundColor Green

# 讀取最新機油保養日並計算 +1 年通知日
$jsonData = Get-Content $dataFile -Raw -Encoding UTF8 | ConvertFrom-Json
$oilSch = $jsonData.schedules | Where-Object { $_.id -eq "sch-oil" } | Select-Object -First 1
$lastDateStr = $oilSch.lastDate
$lastKm = $oilSch.lastKm
$shop = $oilSch.shop
$notifyDateStr = ([datetime]::ParseExact($lastDateStr, "yyyy-MM-dd", $null)).AddYears(1).ToString("yyyy-MM-dd")

$msgText = @(
    "【測試推播】🚗 $($jsonData.vehicle.name) 機油保養通知（MY AI HELPER）"
    ""
    "上次機油保養日期：$lastDateStr"
    "上次保養里程：$("{0:N0} km" -f $lastKm)"
    "滿一年通知日期：$notifyDateStr"
    "常用保養廠：$shop"
    ""
    "距離上次機油保養已滿 1 年，建議安排進廠更換機油與機油芯。"
    "📊 保養看板：https://lin550family-stack.github.io/caddy-care/"
) -join "`n"

Write-Host "`n正在呼叫 LINE Messaging API 發送測試推播..." -ForegroundColor Cyan
$bodyObj = @{
    to       = $cfg.LINE_USER_ID
    messages = @(@{ type = "text"; text = $msgText })
}
$bodyBytes = [System.Text.Encoding]::UTF8.GetBytes(($bodyObj | ConvertTo-Json -Depth 5 -Compress))

try {
    $resp = Invoke-RestMethod -Uri "https://api.line.me/v2/bot/message/push" `
        -Method Post `
        -Headers @{ Authorization = "Bearer $($cfg.LINE_CHANNEL_ACCESS_TOKEN)" } `
        -ContentType "application/json; charset=utf-8" `
        -Body $bodyBytes
    Write-Host "✅ 測試推播發送成功！請檢查手機 LINE 的「MY AI HELPER」是否收到通知。" -ForegroundColor Green
    Write-Host "`n若要啟用 GitHub Actions 每日自動排程推播，請將上述兩個值填入：" -ForegroundColor Yellow
    Write-Host "https://github.com/lin550family-stack/caddy-care/settings/secrets/actions" -ForegroundColor White
    Write-Host "  - Secret 名稱 1：LINE_CHANNEL_ACCESS_TOKEN" -ForegroundColor Gray
    Write-Host "  - Secret 名稱 2：LINE_USER_ID" -ForegroundColor Gray
} catch {
    Write-Host "❌ 推播失敗：$($_.Exception.Message)" -ForegroundColor Red
    if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
        Write-Host "LINE API 詳細回應：$($_.ErrorDetails.Message)" -ForegroundColor Red
    }
    exit 1
}
