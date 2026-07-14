$ErrorActionPreference = "Stop"
$port = 4173
$url = "http://127.0.0.1:$port"
Write-Host ""
Write-Host "  electroautomatismos.st - Gestión biomédica" -ForegroundColor Cyan
Write-Host "  Abriendo $url" -ForegroundColor DarkGray
Write-Host "  Para detener el servidor, cierre esta ventana o presione Ctrl+C." -ForegroundColor DarkGray
Write-Host ""
Start-Process $url
& "C:\Users\elbeb\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" -m http.server $port --bind 127.0.0.1 --directory $PSScriptRoot
