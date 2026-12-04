[CmdletBinding()]
param([string]$PythonPath)
& (Join-Path $PSScriptRoot 'Start-STRATA-Demo.ps1') @PSBoundParameters
