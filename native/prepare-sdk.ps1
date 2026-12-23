param(
    [Parameter(Mandatory)][string]$BuildRoot,
    [switch]$CacheHit
)
$ErrorActionPreference = 'Stop'
$BuildRoot = (New-Item -ItemType Directory -Path $BuildRoot -Force).FullName
$sdk = Join-Path $BuildRoot 'sdk'
$manifest = Join-Path $sdk 'packet-lab.sha256'

function Get-SdkChecksums {
    Get-ChildItem -LiteralPath $sdk -File -Recurse -Force |
        Where-Object { $_.FullName -ne $manifest } |
        Sort-Object FullName |
        ForEach-Object {
            $relative = $_.FullName.Substring($sdk.Length + 1)
            (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash + '  ' + $relative
        }
}

if ($CacheHit -and (Test-Path -LiteralPath $manifest -PathType Leaf)) {
    $expected = @(Get-Content -LiteralPath $manifest -Encoding UTF8)
    if ($expected.Count -and !(Compare-Object $expected @(Get-SdkChecksums))) {
        Write-Host "DDS SDK cache hit. Verified $($expected.Count) files."
        return
    }
}

if (Test-Path -LiteralPath $sdk) {
    Write-Warning 'Incomplete or mismatched DDS SDK cache. Rebuilding from source.'
    Rename-Item -LiteralPath $sdk -NewName ('rejected-sdk-' + [guid]::NewGuid().ToString('N'))
}
Write-Host 'Building Cyclone DDS and Fast DDS SDK from source.'
Push-Location
try {
    & "$PSScriptRoot\build.ps1" -BuildRoot $BuildRoot -SdkOnly
} finally {
    Pop-Location
}
Get-SdkChecksums | Set-Content -LiteralPath $manifest -Encoding UTF8
