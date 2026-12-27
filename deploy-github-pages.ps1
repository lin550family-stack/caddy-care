[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

Set-Location "D:\Antigravity\汽車保養費用"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  VW Caddy 保養看板 -> GitHub Pages 部署" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

$currentOrigin = ""
try {
    $currentOrigin = (git remote get-url origin 2>$null).Trim()
} catch {}

if ($currentOrigin) {
    Write-Host "目前遠端 origin: $currentOrigin" -ForegroundColor Yellow
} else {
    Write-Host "目前尚未設定遠端 origin。" -ForegroundColor Yellow
    Write-Host "請先到 https://github.com/new 建立一個 Public Repository（例如命名為 caddy-care，不要勾選 README）。" -ForegroundColor Gray
}

$promptText = if ($currentOrigin) {
    "請貼上 GitHub Repo 網址（直接按 Enter 沿用原網址）"
} else {
    "請貼上 GitHub Repo 網址（例如 https://github.com/lin550family-stack/caddy-care.git）"
}

$inputUrl = Read-Host $promptText
$repoUrl = $inputUrl.Trim().Trim('"').Trim("'")

if ([string]::IsNullOrWhiteSpace($repoUrl)) {
    if ($currentOrigin) {
        $repoUrl = $currentOrigin
    } else {
        Write-Host "未輸入網址，已取消。" -ForegroundColor Red
        exit 1
    }
}

if ($repoUrl -notmatch '^https://github\.com/[^/]+/[^/]+(\.git)?$' -and $repoUrl -notmatch '^git@github\.com:[^/]+/[^/]+(\.git)?$') {
    Write-Host "網址格式看起來不是標準 GitHub Repository 網址：$repoUrl" -ForegroundColor Red
    exit 1
}

if ($currentOrigin) {
    git remote set-url origin $repoUrl
} else {
    git remote add origin $repoUrl
}

# 若有未提交改動先提示並自動提交
$status = git status --porcelain
if ($status) {
    Write-Host "偵測到本機有未提交更新，正在自動提交..." -ForegroundColor Yellow
    git add .
    git commit -m "Update Caddy Care PWA dashboard"
}

Write-Host "正在推送 main 分支至 GitHub..." -ForegroundColor Cyan
git push -u origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n推送成功！" -ForegroundColor Green
    if ($repoUrl -match 'github\.com[:/]([^/]+)/([^/.]+)') {
        $owner = $Matches[1]
        $repo = $Matches[2]
        Write-Host "`n接下來只要最後一步（首次啟用需要）：" -ForegroundColor Yellow
        Write-Host "1. 開啟設定頁：https://github.com/$owner/$repo/settings/pages" -ForegroundColor White
        Write-Host "2. 在 Build and deployment -> Source 下拉選擇「GitHub Actions」" -ForegroundColor White
        Write-Host "3. 等約 1 分鐘部署完成後，手機開啟：" -ForegroundColor White
        Write-Host "   https://$owner.github.io/$repo/" -ForegroundColor Green
        Write-Host "4. iPhone Safari 點「分享 -> 加入主畫面」；Android Chrome 點「選單 -> 安裝應用程式」。" -ForegroundColor Gray
    }
} else {
    Write-Host "`n推送失敗，請確認 GitHub 登入權限或 Repo 是否已建立。" -ForegroundColor Red
    exit 1
}
