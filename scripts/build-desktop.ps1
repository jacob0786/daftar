# Build Daftar for desktop (Windows installer, or the Microsoft Store package).
# 1. Export the app's web build  2. Copy it into the Electron wrapper  3. Package it.
# Usage: .\scripts\build-desktop.ps1          Output: desktop\release\Daftar Setup <version>.exe
#        .\scripts\build-desktop.ps1 -Store   Output: desktop\release\Daftar <version>.appx (for the Microsoft Store)
# -Store reads the app's Store identity from desktop\store-identity.json (kept out of git; copy
# desktop\store-identity.example.json and fill it in from Partner Center > Product identity).
param([switch]$Store)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
    $env:CI = '1'
    npx expo export --platform web --output-dir dist-web
    if ($LASTEXITCODE -ne 0) { throw 'Web export failed' }

    $app = Join-Path $root 'desktop\app'
    if (Test-Path $app) { Remove-Item $app -Recurse -Force }
    Copy-Item dist-web $app -Recurse
    Copy-Item assets\images\icon.png desktop\icon.png -Force

    Push-Location desktop
    if (-not (Test-Path node_modules)) { npm install }
    if ($Store) {
        # The Store signs the package itself, so no certificate is needed here
        $idFile = 'store-identity.json'
        if (-not (Test-Path $idFile)) { throw "Missing desktop\$idFile. Copy store-identity.example.json and fill it in." }
        $id = Get-Content $idFile -Raw | ConvertFrom-Json
        # Use the Windows SDK's own packaging tools; the copies electron-builder downloads won't start here
        $kits = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1
        if (-not $kits) { throw 'Install the Windows SDK (it provides makeappx.exe) first.' }
        $env:ELECTRON_BUILDER_WINDOWS_KITS_PATH = $kits.DirectoryName
        npx electron-builder --win appx "-c.appx.identityName=$($id.identityName)" "-c.appx.publisher=$($id.publisher)" "-c.appx.publisherDisplayName=$($id.publisherDisplayName)"
    } else {
        npx electron-builder --win nsis
    }
    if ($LASTEXITCODE -ne 0) { throw 'Packaging failed' }
    Pop-Location
    Write-Host "Ready in $(Join-Path $root 'desktop\release')"
} finally { Pop-Location }
