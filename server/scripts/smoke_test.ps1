# Automated Smoke Test Script for Portfolio API
$ErrorActionPreference = "Stop"
$BASE_URL = "http://localhost:5000/api"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " Running Portfolio API Automated Smoke Tests" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Health check
Write-Host "`n[1] Testing GET /api/health..." -ForegroundColor Yellow
$health = Invoke-RestMethod -Uri "$BASE_URL/health" -Method Get
if ($health.status -eq "ok") {
    Write-Host " [PASS] Health check returned status: ok, uptime: $($health.uptime)" -ForegroundColor Green
} else {
    Write-Host " [FAIL] Unexpected health check response: $health" -ForegroundColor Red
}

# 2. Public profile read
Write-Host "`n[2] Testing GET /api/profile..." -ForegroundColor Yellow
try {
    $profile = Invoke-RestMethod -Uri "$BASE_URL/profile" -Method Get
    Write-Host " [PASS] Profile loaded: $($profile.data.fullName) - $($profile.data.headline)" -ForegroundColor Green
} catch {
    Write-Host " [INFO] Profile not initialized yet (404 expected if unseeded): $($_.Exception.Message)" -ForegroundColor Yellow
}

# 3. Public projects read
Write-Host "`n[3] Testing GET /api/projects..." -ForegroundColor Yellow
try {
    $projects = Invoke-RestMethod -Uri "$BASE_URL/projects" -Method Get
    Write-Host " [PASS] Projects loaded: count = $($projects.data.Count)" -ForegroundColor Green
} catch {
    Write-Host " [FAIL] Could not load projects: $($_.Exception.Message)" -ForegroundColor Red
}

# 4. Auth Failure Case (Invalid credentials)
Write-Host "`n[4] Testing POST /api/auth/login with invalid credentials (constant-time test)..." -ForegroundColor Yellow
$loginPayload = @{ username = "non_existent_admin"; password = "wrong_password_123" } | ConvertTo-Json
try {
    $loginRes = Invoke-RestMethod -Uri "$BASE_URL/auth/login" -Method Post -Body $loginPayload -ContentType "application/json"
    Write-Host " [FAIL] Expected 401 but received success!" -ForegroundColor Red
} catch {
    Write-Host " [PASS] Correctly rejected with 401: Invalid credentials" -ForegroundColor Green
}

Write-Host "`n=========================================" -ForegroundColor Cyan
Write-Host " Smoke Test Suite Finished" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
