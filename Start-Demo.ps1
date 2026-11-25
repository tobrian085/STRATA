[CmdletBinding()]
param([string]$PythonPath)
$ErrorActionPreference = 'Stop'
if (-not $PythonPath) {
    $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
    if ($pythonCommand -and $pythonCommand.Source -notlike '*\Microsoft\WindowsApps\*') {
        $PythonPath = $pythonCommand.Source
    }
}
if (-not $PythonPath) {
    $runtimePackage = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' |
        Sort-Object Version -Descending | Select-Object -First 1
    if ($runtimePackage) {
        $PythonPath = Join-Path $runtimePackage.InstallLocation 'dependencies\python\python.exe'
    }
}
if (-not $PythonPath) {
    $runtimeFolders = Get-ChildItem -LiteralPath (Join-Path $env:ProgramFiles 'WindowsApps') -Directory -Filter 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue | Sort-Object Name -Descending
    foreach ($runtimeFolder in $runtimeFolders) {
        $candidate = Join-Path $runtimeFolder.FullName 'dependencies\python\python.exe'
        if (Test-Path -LiteralPath $candidate) {
            $PythonPath = $candidate
            break
        }
    }
}
if (-not $PythonPath -or -not (Test-Path -LiteralPath $PythonPath)) {
    throw 'Python 3.11+ is needed. Run this launcher with -PythonPath pointing to python.exe.'
}
Push-Location $PSScriptRoot
try {
    & $PythonPath -m spacecad demo --output work/demo
    if ($LASTEXITCODE -ne 0) { throw 'Demo analysis failed.' }
    Start-Process -FilePath (Join-Path $PSScriptRoot 'work\demo\report.html')
} finally {
    Pop-Location
}
