param([int]$Port = 3210, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent $PSScriptRoot
$cachePath = Join-Path $repoPath '.cache'
New-Item -ItemType Directory -Force -Path $cachePath | Out-Null
$nodePath = (Get-Command node -ErrorAction Stop).Source
if (-not (Test-Path -LiteralPath (Join-Path $repoPath 'node_modules/ws/package.json'))) {
  Push-Location $repoPath
  try {
    & npm.cmd ci --cache (Join-Path $cachePath 'npm')
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
  } finally { Pop-Location }
}
$baseUrl = "http://127.0.0.1:$Port"
function Test-SheetServer {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/js/ui/sheetMode.js" -TimeoutSec 2
    return $response.StatusCode -eq 200 -and $response.Content.Contains('sheetMode')
  } catch { return $false }
}
if (-not (Test-SheetServer)) {
  $previousPort = $env:PORT
  $previousHost = $env:HOST
  $previousBrowser = $env:SP_NO_BROWSER
  try {
    $env:PORT = "$Port"
    $env:HOST = '127.0.0.1'
    $env:SP_NO_BROWSER = '1'
    $serverProcess = Start-Process -FilePath $nodePath -ArgumentList 'server/index.js' -WorkingDirectory $repoPath -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $cachePath 'sheet-server.log') -RedirectStandardError (Join-Path $cachePath 'sheet-server-error.log')
  } finally {
    $env:PORT = $previousPort
    $env:HOST = $previousHost
    $env:SP_NO_BROWSER = $previousBrowser
  }
  $started = $false
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    Start-Sleep -Milliseconds 500
    if (Test-SheetServer) { $started = $true; break }
    if ($serverProcess.HasExited) { break }
  }
  if (-not $started) { throw "Server did not start. See $cachePath/sheet-server-error.log" }
  Set-Content -LiteralPath (Join-Path $cachePath 'sheet-server.pid') -Value $serverProcess.Id
}
$sheetUrl = "$baseUrl/?ui=sheet"
if (-not $NoBrowser) { Start-Process $sheetUrl }
Write-Output $sheetUrl
