# PowerShell Script to Setup GitHub Repository
# سكريبت PowerShell لإعداد مستودع GitHub

Write-Host "=== GitHub Repository Setup ===" -ForegroundColor Cyan
Write-Host ""

# Check if Git is initialized
if (Test-Path .git) {
    Write-Host "Git is already initialized" -ForegroundColor Green
} else {
    Write-Host "Initializing Git..." -ForegroundColor Yellow
    git init
}

# Check if .gitignore exists
if (Test-Path .gitignore) {
    Write-Host ".gitignore file exists" -ForegroundColor Green
} else {
    Write-Host "Warning: .gitignore file not found!" -ForegroundColor Red
}

# Check if .env exists (should not be committed)
if (Test-Path .env) {
    Write-Host "Warning: .env file exists. Make sure it's in .gitignore!" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Create a new repository on GitHub" -ForegroundColor White
Write-Host "2. Run the following commands:" -ForegroundColor White
Write-Host ""
Write-Host "   git add ." -ForegroundColor Yellow
Write-Host "   git commit -m 'Initial commit: Financial Tracker project'" -ForegroundColor Yellow
Write-Host "   git remote add origin https://github.com/YOUR_USERNAME/REPOSITORY_NAME.git" -ForegroundColor Yellow
Write-Host "   git branch -M main" -ForegroundColor Yellow
Write-Host "   git push -u origin main" -ForegroundColor Yellow
Write-Host ""
Write-Host "Or use GitHub CLI (easier):" -ForegroundColor Cyan
Write-Host "   gh auth login" -ForegroundColor Yellow
Write-Host "   gh repo create financial-tracker --public --source=. --remote=origin --push" -ForegroundColor Yellow
Write-Host ""

