<#
Prototype exporter. Run with Windows PowerShell 5.1 and a saved part active.
Reads the CAD document without modifying or saving it.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$OutputPath
)
$ErrorActionPreference = 'Stop'
$destination = [System.IO.Path]::GetFullPath($OutputPath)
if (Test-Path -LiteralPath $destination) {
    throw "Output already exists. Choose a new filename to preserve your reviewed assignments."
}
try {
    $sw = [Runtime.InteropServices.Marshal]::GetActiveObject('SldWorks.Application')
} catch {
    throw "Open SolidWorks and a saved part, then retry in Windows PowerShell 5.1. No CAD session was found."
}
$model = $sw.ActiveDoc
if ($null -eq $model) { throw 'Open a saved SolidWorks part first.' }
$sourcePath = $model.GetPathName()
if ([System.IO.Path]::GetExtension($sourcePath) -ine '.sldprt') {
    throw 'This prototype supports saved SLDPRT documents only. Assembly import is pending.'
}
$sheetBodies = @($model.GetBodies2(1, $false) | Where-Object { $null -ne $_ })
if ($sheetBodies.Count -gt 0) {
    throw 'Surface bodies are not supported yet. Export refused to avoid silently omitting geometry.'
}
$bodies = @($model.GetBodies2(0, $false) | Where-Object { $null -ne $_ })
if ($bodies.Count -eq 0) { throw 'The active part has no solid bodies to export.' }
$configuration = $model.ConfigurationManager.ActiveConfiguration.Name
$partDatabase = ''
$partMaterial = $model.GetMaterialPropertyName2($configuration, [ref]$partDatabase)
$components = [System.Collections.Generic.List[object]]::new()
$exportWarnings = [System.Collections.Generic.List[string]]::new()
$bodyIndex = 0
foreach ($body in $bodies) {
    $bodyIndex++
    $database = ''
    $materialName = $null
    $materialSource = 'unassigned'
    try {
        $materialName = $body.GetMaterialPropertyName($configuration, [ref]$database)
        if ([string]::IsNullOrWhiteSpace($materialName)) {
            $materialName = $partMaterial
            $database = $partDatabase
            $materialSource = 'SolidWorks part assignment'
        } else {
            $materialSource = 'SolidWorks body assignment'
        }
    } catch {
        $exportWarnings.Add("Body $bodyIndex material could not be read; review manually. $($_.Exception.Message)")
    }
    if ([string]::IsNullOrWhiteSpace($materialName)) {
        $materialName = $null
        $materialSource = 'unassigned or unreadable'
    }
    $triangles = [System.Collections.Generic.List[object]]::new()
    $face = $body.GetFirstFace()
    while ($null -ne $face) {
        $coords = @($face.GetTessTriangles($true))
        $normals = @($face.GetTessNorms())
        if ($coords.Count -eq 0 -or $null -eq $coords[0] -or $coords.Count % 9 -ne 0) {
            throw "Body $bodyIndex contains an untessellated face. Open the part in a shaded display and retry."
        }
        if ($normals.Count -ne $coords.Count) {
            throw "Body $bodyIndex normal data is missing. Export refused to avoid uncertain triangle orientation."
        }
        for ($i = 0; $i -lt $coords.Count; $i += 9) {
            $a = @([double]$coords[$i], [double]$coords[$i+1], [double]$coords[$i+2])
            $b = @([double]$coords[$i+3], [double]$coords[$i+4], [double]$coords[$i+5])
            $c = @([double]$coords[$i+6], [double]$coords[$i+7], [double]$coords[$i+8])
            $ab = @(($b[0]-$a[0]), ($b[1]-$a[1]), ($b[2]-$a[2]))
            $ac = @(($c[0]-$a[0]), ($c[1]-$a[1]), ($c[2]-$a[2]))
            $cross = @(
                $ab[1]*$ac[2]-$ab[2]*$ac[1]
                $ab[2]*$ac[0]-$ab[0]*$ac[2]
                $ab[0]*$ac[1]-$ab[1]*$ac[0]
            )
            $normalDot = $cross[0]*$normals[$i] + $cross[1]*$normals[$i+1] + $cross[2]*$normals[$i+2]
            if ($normalDot -lt 0) {
                $triangles.Add(@($a, $c, $b))
            } else {
                $triangles.Add(@($a, $b, $c))
            }
        }
        $face = $face.GetNextFace()
    }
    if ($triangles.Count -eq 0) { throw "Body $bodyIndex has no exported triangles." }
    $components.Add([ordered]@{
        id = "body-$bodyIndex"
        name = [string]$body.Name
        material = [ordered]@{ name=$materialName; database=$database; source=$materialSource }
        surface = [ordered]@{
            name='Unassigned'; solar_absorptance=$null; infrared_emittance=$null; source=$null
        }
        triangles = $triangles.ToArray()
    })
}
$package = [ordered]@{
    schema_version=1
    units='m'
    source=[ordered]@{
        type='solidworks-part'
        name=[System.IO.Path]::GetFileName($sourcePath)
        configuration=$configuration
        solidworks_revision=$sw.RevisionNumber()
        exporter_status='prototype; live CAD validation pending'
        geometry='Graphics tessellation; depends on document image quality'
    }
    import_warnings=$exportWarnings.ToArray()
    components=$components.ToArray()
}
$parent = [System.IO.Path]::GetDirectoryName($destination)
[System.IO.Directory]::CreateDirectory($parent) | Out-Null
$json = $package | ConvertTo-Json -Depth 20
# CreateNew prevents an accidental overwrite if another process creates the file.
$stream = [System.IO.File]::Open($destination, [System.IO.FileMode]::CreateNew)
try {
    $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($json)
    $stream.Write($bytes, 0, $bytes.Length)
} finally {
    $stream.Dispose()
}
Write-Output "Exported $($components.Count) solid bodies to $destination"
Write-Output 'Review materials and surface properties before analysis. CAD document was not saved or changed.'
