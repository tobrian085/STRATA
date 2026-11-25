$ErrorActionPreference = 'Stop'
# Exercise the actual script's vector expressions without a live CAD session.
$exporter = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '..\tools\Export-SolidWorksPart.ps1')
$math = [regex]::Match($exporter, '(?s)\$ab = @.*?(?=            if \(\$normalDot)')
if (-not $math.Success) { throw 'Could not find exporter orientation logic.' }
$a = @(0.0, 0.0, 0.0)
$b = @(1.0, 0.0, 0.0)
$c = @(0.0, 1.0, 0.0)
$normals = @(0.0, 0.0, 1.0)
$i = 0
. ([scriptblock]::Create($math.Value))
if ($normalDot -ne 1) { throw 'Forward normal check failed.' }
$normals = @(0.0, 0.0, -1.0)
. ([scriptblock]::Create($math.Value))
if ($normalDot -ne -1) { throw 'Reverse normal check failed.' }
$triangles = [System.Collections.Generic.List[object]]::new()
$triangles.Add(@($a, $b, $c))
$roundTrip = ConvertFrom-Json (ConvertTo-Json -InputObject @{triangles=$triangles.ToArray()} -Depth 10)
if ($roundTrip.triangles.Count -ne 1 -or $roundTrip.triangles[0].Count -ne 3 -or
    $roundTrip.triangles[0][1][0] -ne 1) { throw 'Triangle JSON shape failed.' }
Write-Output 'Exporter orientation arithmetic and triangle JSON shape passed.'
