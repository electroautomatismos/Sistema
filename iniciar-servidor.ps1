$ErrorActionPreference = "Stop"

Set-Location $PSScriptRoot

if (-not (Test-Path ".\node_modules")) {
  Write-Host "Instalando dependencias por primera vez..."
  npm install
}

Write-Host "Iniciando electroautomatismos.st local..."
Write-Host "Cuando aparezca la direccion, abra: http://localhost:3000"
npm start
