# PowerShell script to run alert server in dev mode (no real emails)
$env:ALERT_DEV = 1
if (-not (Test-Path ..\website\.venv\Scripts\python.exe)) {
  Write-Host "Python venv not found at ..\\website\\.venv. Create it first from website folder." -ForegroundColor Yellow
  exit 1
}
Write-Host "Starting FastAPI alert server on http://localhost:8000 (dev mode)" -ForegroundColor Cyan
..\website\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000
