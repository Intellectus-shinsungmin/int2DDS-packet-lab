[CmdletBinding(DefaultParameterSetName='Source')]
param(
    [Parameter(Mandatory,ParameterSetName='Source')][string]$Int2DDSRoot,
    [Parameter(Mandatory,ParameterSetName='Prebuilt')][string]$WorkerPath,
    [Parameter(ParameterSetName='Prebuilt')][string]$Int2DDSVersion,
    [ValidateRange(1,65529)][int]$BuildNumber = 1,
    [string]$NativeBuildRoot = (Join-Path $PSScriptRoot 'target\native'),
    [switch]$UseCachedNativeSdk,
    [string]$WebViewSdk
)
$ErrorActionPreference = 'Stop'
$dist = Join-Path $PSScriptRoot 'dist\packet-lab'
$work = Join-Path $PSScriptRoot 'target\package'
$app = Join-Path $dist 'portable'
$ui = Join-Path $app 'ui'
New-Item -ItemType Directory -Force $work,$ui | Out-Null
if (!$WebViewSdk) {
    $nuget = Join-Path $env:USERPROFILE '.nuget\packages\microsoft.web.webview2'
    $WebViewSdk = (Get-ChildItem -Path $nuget -Directory -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if (!$WebViewSdk) { throw 'Specify the extracted WebView2 SDK with -WebViewSdk.' }
$managed = $null
foreach ($dir in (Join-Path $WebViewSdk 'lib\net462'), (Join-Path $WebViewSdk 'lib\net45'), $WebViewSdk) {
    if ((Test-Path -LiteralPath (Join-Path $dir 'Microsoft.Web.WebView2.Core.dll') -PathType Leaf) -and
        (Test-Path -LiteralPath (Join-Path $dir 'Microsoft.Web.WebView2.WinForms.dll') -PathType Leaf)) {
        $managed = $dir
        break
    }
}
if (!$managed) { throw "WebView2 Core and WinForms DLLs not found in lib\net462, lib\net45 or '$WebViewSdk'. Check -WebViewSdk." }
$loader = Join-Path $WebViewSdk 'runtimes\win-x64\native\WebView2Loader.dll'
if (!(Test-Path $loader)) { $loader = Join-Path $WebViewSdk 'WebView2Loader.dll' }
Copy-Item -LiteralPath $loader -Destination $app -Force
foreach ($part in 'Core','WinForms') {
    Copy-Item -LiteralPath (Join-Path $managed "Microsoft.Web.WebView2.$part.dll") -Destination $app -Force
}
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$common = @('/nologo','/platform:x64','/optimize+','/codepage:65001','/reference:System.Web.Extensions.dll',
    "/resource:$PSScriptRoot\rust\endpoint.rs,endpoint.rs","/resource:$PSScriptRoot\rust\worker.rs,worker.rs",
    "$PSScriptRoot\app\Engine.cs","$PSScriptRoot\app\BuildTarget.cs")
if ($PSCmdlet.ParameterSetName -eq 'Source') {
    $workerTimer = [Diagnostics.Stopwatch]::StartNew()
    Write-Host 'Building int2DDS worker'
    $metadata = cargo metadata --manifest-path (Join-Path $Int2DDSRoot 'Cargo.toml') --no-deps --format-version 1
    if ($LASTEXITCODE) { throw 'Cannot read int2DDS Cargo metadata.' }
    $dds = @((ConvertFrom-Json -InputObject ($metadata -join " ")).packages | Where-Object { $_.name -eq 'int2dds' })
    if ($dds.Count -ne 1) { throw 'Expected a single int2dds workspace package.' }
    $Int2DDSVersion = $dds[0].version
    & $csc /target:exe "/out:$work\BuildWorker.exe" @common "$PSScriptRoot\packaging\BuildWorker.cs"
    if ($LASTEXITCODE) { throw 'Worker builder compilation failed.' }
    & "$work\BuildWorker.exe" (Get-Item -LiteralPath $Int2DDSRoot).FullName "$app\packet_lab.exe"
    if ($LASTEXITCODE) { throw 'Worker build failed.' }
    Write-Host "int2DDS worker built in $([int]$workerTimer.Elapsed.TotalSeconds)s"
} else {
    Copy-Item -LiteralPath $WorkerPath -Destination "$app\packet_lab.exe" -Force
}
if ($Int2DDSVersion -and $Int2DDSVersion -cnotmatch '\Av?[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\z') {
    throw 'Invalid int2DDS version.'
}
$Int2DDSVersion = $Int2DDSVersion -creplace '^v',''
Copy-Item -LiteralPath "$PSScriptRoot\app\PacketLab.exe.config" -Destination $app -Force
foreach ($name in 'LICENSE','NOTICE','Third_Party_Licenses.md') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $app -Force
}
foreach ($name in 'index.html','style.css','rtps.js','app.js') {
    Copy-Item -LiteralPath (Join-Path "$PSScriptRoot\ui" $name) -Destination $ui -Force
}
[xml]$manifest = Get-Content -LiteralPath "$PSScriptRoot\app\PacketLab.manifest" -Raw
$base = [version]$manifest.assembly.assemblyIdentity.version
$version = [version]::new($base.Major, $base.Minor, $base.Build, ($BuildNumber - 1))
$manifest.assembly.assemblyIdentity.version = $version.ToString()
$manifest.Save("$work\PacketLab.manifest")
@"
[assembly: System.Reflection.AssemblyMetadata("Int2DDSVersion", "$Int2DDSVersion")]
[assembly: System.Reflection.AssemblyVersion("$version")]
[assembly: System.Reflection.AssemblyFileVersion("$version")]
"@ | Set-Content -LiteralPath "$work\Version.cs" -Encoding ascii
$options = @('/target:winexe',"/win32manifest:$work\PacketLab.manifest",
    "/out:$app\PacketLab.exe", "/reference:$app\Microsoft.Web.WebView2.WinForms.dll",
    "/reference:$app\Microsoft.Web.WebView2.Core.dll", "$PSScriptRoot\app\Desktop.cs", "$work\Version.cs")
Write-Host 'Building Packet Lab desktop'
& $csc @options @common
if ($LASTEXITCODE) { throw 'Desktop compilation failed.' }
Write-Host 'Building native DDS workers'
$nativeOptions = @()
if ($UseCachedNativeSdk) { $nativeOptions += '-UseCachedSdk' }
& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PSScriptRoot\native\build.ps1" -BuildRoot $NativeBuildRoot -Destination $app @nativeOptions
if ($LASTEXITCODE) { throw 'Native DDS worker build failed.' }
Write-Host 'Packaging Windows MSI'
& "$PSScriptRoot\packaging\installer.ps1" -App $app -Version $version.ToString(3) -Output "$dist\int2DDS-Packet-Lab-x64.msi"
Write-Host 'Packaging portable ZIP'
Compress-Archive -LiteralPath $app,"$PSScriptRoot\README.md" -DestinationPath "$dist\int2DDS-Packet-Lab-portable.zip" -Force
