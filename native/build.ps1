[CmdletBinding(DefaultParameterSetName='Package')]
param(
    [Parameter(Mandatory)][string]$BuildRoot,
    [Parameter(Mandatory,ParameterSetName='Package')][string]$Destination,
    [Parameter(ParameterSetName='Package')][switch]$UseCachedSdk,
    [Parameter(Mandatory,ParameterSetName='Sdk')][switch]$SdkOnly
)
$ErrorActionPreference = 'Stop'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw 'Install Visual Studio 2022 C++ build tools (x64).' }
& "$vs\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
$env:Path = "$vs\Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja;$env:Path"
$root = (New-Item -ItemType Directory -Path $BuildRoot -Force).FullName
$env:TEMP = $env:TMP = (New-Item -ItemType Directory -Path "$root\tmp" -Force).FullName
if (!$SdkOnly) { $Destination = (New-Item -ItemType Directory -Path $Destination -Force).FullName }
Set-Location -LiteralPath $root
$jobs = [Math]::Min(8, [Environment]::ProcessorCount)
$workerJobs = [Math]::Min(4, $jobs)
Write-Host "Native DDS: $jobs parallel jobs on $([Environment]::ProcessorCount) logical processors"
$env:NINJA_STATUS = '[%f/%t %es] '

if ($UseCachedSdk) {
    if (!(Test-Path -LiteralPath 'sdk\packet-lab.sha256' -PathType Leaf)) {
        throw 'Run native\prepare-sdk.ps1 before using a cached SDK.'
    }
    Write-Host 'Using prepared Cyclone DDS and Fast DDS SDK. Skipping dependency builds.'
} else {
    & "$PSScriptRoot\sdk.ps1" -Jobs $jobs
}
if ($SdkOnly) { return }

$watch = [Diagnostics.Stopwatch]::StartNew()
Write-Host "Building Packet Lab workers ($workerJobs parallel jobs)"
$env:PATH="$PWD\sdk\bin;$env:PATH"
$env:_CL_='/utf-8 /bigobj'
$prefix="$PWD/sdk".Replace('\','/')
cmake -S "$PSScriptRoot" -B b-workers -G Ninja '-DCMAKE_POLICY_VERSION_MINIMUM=3.5' -DCMAKE_BUILD_TYPE=Release -DCMAKE_TRY_COMPILE_CONFIGURATION=Release "-DCMAKE_INSTALL_PREFIX=$prefix" "-DCMAKE_PREFIX_PATH=$prefix" -DCMAKE_C_COMPILER=cl -DCMAKE_CXX_COMPILER=cl
if ($LASTEXITCODE) {throw "configure"}
cmake --build b-workers --target install --parallel $workerJobs | Tee-Object -FilePath workers.log
if ($LASTEXITCODE) {Select-String -Path workers.log -Pattern 'error |fatal|FAILED:' | Select-Object -First 14 | ForEach-Object Line; throw 'worker build failed'}

foreach ($file in (& "$PSScriptRoot\files.ps1")) {
    Copy-Item -LiteralPath "sdk/bin/$file" -Destination $Destination -Force
}
Write-Host "Windows x64 workers ready in $([int]$watch.Elapsed.TotalSeconds)s: Cyclone DDS 11.1.1, Fast DDS 3.6.3."
