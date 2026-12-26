\xef\xbb\xbf$ErrorActionPreference = "Stop"

$repoUrl = "https://github.com/remaalthobeti-dev/MAYDAN.git"

if (-not (Test-Path "package.json") -or -not (Test-Path "app.json")) {
    throw "Open the terminal in the MAYDAN project root (the folder containing package.json and app.json)."
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw "Git was not found. Install Git for Windows, then try again."
}

$gitignore = @'
node_modules/
.expo/
dist/
web-build/
.env
.env.*
!.env.example
*.log
npm-debug.log*
yarn-debug.log*
pnpm-debug.log*
.DS_Store
Thumbs.db
.vs/
.claude/
.idea/
.vscode/*
!.vscode/extensions.json
coverage/
android/.gradle/
android/app/build/
ios/Pods/
ios/build/
*.jks
*.p8
*.p12
*.key
*.mobileprovision
*.pem
*.tsbuildinfo
'@
Set-Content -Path ".gitignore" -Value $gitignore -Encoding utf8

if (-not (Test-Path ".git")) {
    git init
    if ($LASTEXITCODE -ne 0) { throw "git init failed." }
}

$remoteNames = @(git remote)
if ($remoteNames -contains "origin") {
    git remote set-url origin $repoUrl
} else {
    git remote add origin $repoUrl
}
if ($LASTEXITCODE -ne 0) { throw "Could not configure the GitHub remote." }

git add -A
if ($LASTEXITCODE -ne 0) { throw "git add failed." }

$staged = git diff --cached --name-only
$unsafe = $staged | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '(^|/)\.env\.example$' }
if ($unsafe) {
    git reset
    throw "Upload stopped: environment file(s) are staged: $($unsafe -join ', '). Remove them before continuing."
}

# Also stop if a secret environment file is already tracked, even if unchanged.
$trackedEnv = git ls-files | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '(^|/)\.env\.example$' }
if ($trackedEnv) {
    throw "Upload stopped: environment file(s) are already tracked: $($trackedEnv -join ', '). Remove them from Git tracking before continuing."
}

git branch -M main
if ($LASTEXITCODE -ne 0) { throw "Could not set branch name to main." }

git rev-parse --verify HEAD *> $null
$hasHead = ($LASTEXITCODE -eq 0)

if (-not $hasHead) {
    git commit -m "feat: initial MAYDAN application"
    if ($LASTEXITCODE -ne 0) { throw "Initial commit failed." }
} else {
    git diff --cached --quiet
    $hasStagedChanges = ($LASTEXITCODE -ne 0)
    if ($hasStagedChanges) {
        git commit -m "feat: upload MAYDAN application"
        if ($LASTEXITCODE -ne 0) { throw "Commit failed." }
    } else {
        Write-Host "No new changes to commit."
    }
}

git fetch origin
if ($LASTEXITCODE -ne 0) { throw "Could not connect to GitHub. Check your sign-in and network connection." }

git show-ref --verify --quiet refs/remotes/origin/main
if ($LASTEXITCODE -eq 0) {
    git merge origin/main --allow-unrelated-histories --no-edit -s ours
    if ($LASTEXITCODE -ne 0) { throw "Could not merge the starter repository history. No push was performed." }
}

git push -u origin main
if ($LASTEXITCODE -ne 0) { throw "Push failed. Review the Git message above; upload is not confirmed." }

Write-Host ""
Write-Host "MAYDAN was uploaded to GitHub successfully." -ForegroundColor Green
Write-Host "https://github.com/remaalthobeti-dev/MAYDAN"
