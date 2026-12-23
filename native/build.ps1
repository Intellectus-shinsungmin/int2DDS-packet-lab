param(
    [Parameter(Mandatory)][string]$BuildRoot,
    [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = 'Stop'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw 'Install Visual Studio 2022 C++ build tools (x64).' }
& "$vs\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
$env:Path = "$vs\Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja;$env:Path"
$root = (New-Item -ItemType Directory -Path $BuildRoot -Force).FullName
$env:TEMP = $env:TMP = (New-Item -ItemType Directory -Path "$root\tmp" -Force).FullName
Set-Location -LiteralPath $root
$sources = [ordered]@{
    cy = @('eclipse-cyclonedds/cyclonedds/11.1.1', 'B0CF798EDAF507C955A1591FCCCA223BAD8044B6EF2FD60EF8C6C68F601FEC0B')
    fd = @('eProsima/Fast-DDS/v3.6.3', '5E1B8B97738EFC6DF712356409DF073AA1A13385D38A62B57AF1953B8082650F')
    cdr = @('eProsima/Fast-CDR/v2.5.0', '6A249C1D3AAD7ECB098EDD118D0F592B1F904363655A4A7FFAFD933DD082317C')
    mem = @('foonathan/memory/v0.7-3', '4203D15DB22A94A3978EEB1AFB59A37D35C57C0F148733F0F1A53A6281CB74DD')
    asio = @('chriskohlhoff/asio/asio-1-32-0', 'F1B94B80EEB00BB63A3C8CEF5047D4E409DF4D8A3FE502305976965827D95672')
    xml = @('leethomason/tinyxml2/10.0.0', '3BDF15128BA16686E69BCE256CC468E76C7B94FF2C7F391CC5EC09E40BFF3839')
}

# The two vendored dependency directories must be populated after extracting Fast DDS.
foreach ($key in $sources.Keys) {
    $ref, $sha = $sources[$key]
    $repo, $tag = $ref -split '/(?=[^/]+$)'
    $archive = "$key.tar.gz"
    if (!(Test-Path $archive) -or (Get-FileHash $archive).Hash -ne $sha) {
        curl.exe --fail --location --retry 3 --output $archive "https://codeload.github.com/$repo/tar.gz/refs/tags/$tag"
        if ($LASTEXITCODE -or (Get-FileHash $archive).Hash -ne $sha) { throw "Download or SHA256 check failed for $ref" }
    }
    $dir = switch ($key) { 'asio' { 'fd/thirdparty/asio' } 'xml' { 'fd/thirdparty/tinyxml2' } default { $key } }
    $stamp = "$dir/.packet-lab-source"
    if (Test-Path $stamp) {
        if ((Get-Content $stamp -Raw).Trim() -ne $sha) { throw "Source changed. Specify a fresh -NativeBuildRoot for $ref." }
        continue
    }
    New-Item -ItemType Directory $dir -Force | Out-Null
    tar.exe -xzf $archive --strip-components=1 -C $dir
    if ($LASTEXITCODE) { throw "Extraction failed for $ref" }
    Set-Content $stamp $sha -Encoding ascii
}
function Build-NativeLibrary([string]$name,[string[]]$flags) {
 $prefix=("$PWD/sdk").Replace('\','/')
 $options=@('-G','Ninja','-DCMAKE_POLICY_VERSION_MINIMUM=3.5','-DCMAKE_BUILD_TYPE=Release','-DCMAKE_TRY_COMPILE_CONFIGURATION=Release','-DCMAKE_MSVC_DEBUG_INFORMATION_FORMAT=Embedded',"-DCMAKE_INSTALL_PREFIX=$prefix","-DCMAKE_PREFIX_PATH=$prefix",'-DBUILD_TESTING=OFF','-DCMAKE_C_COMPILER=cl','-DCMAKE_CXX_COMPILER=cl')
 Write-Host "Building $name (log: $PWD\$name.log)"
 cmake -S $name -B "b-$name" @options @flags > "$name.log"
 if ($LASTEXITCODE) { Get-Content "$name.log" -Tail 38; throw "$name configure error" }
 cmake --build "b-$name" --target install --parallel 8 >> "$name.log"
 if ($LASTEXITCODE) { Get-Content "$name.log" -Tail 32; throw "$name build error" }
 Write-Host "$name installed"
}

$env:_CL_='/Z7 /bigobj'
Build-NativeLibrary mem @('-DBUILD_SHARED_LIBS=OFF','-DFOONATHAN_MEMORY_BUILD_TESTS=OFF','-DFOONATHAN_MEMORY_BUILD_TOOLS=OFF','-DFOONATHAN_MEMORY_BUILD_EXAMPLES=OFF')
Build-NativeLibrary cdr @('-DBUILD_SHARED_LIBS=ON')
Build-NativeLibrary cy @('-DBUILD_SHARED_LIBS=ON','-DBUILD_IDLC=ON','-DBUILD_DDSPERF=OFF','-DENABLE_TCP=ON','-DENABLE_SSL=OFF','-DENABLE_SECURITY=OFF','-DENABLE_ICEORYX=OFF','-DENABLE_ICEORYX2=OFF','-DINSTALL_PDB=OFF')
$env:_CL_='/utf-8 /bigobj /WX-'
Build-NativeLibrary fd @('-DBUILD_SHARED_LIBS=ON','-DTHIRDPARTY_Asio=FORCE','-DTHIRDPARTY_TinyXML2=FORCE','-DTHIRDPARTY_UPDATE=OFF','-DNO_TLS=ON','-DCMAKE_DISABLE_FIND_PACKAGE_OpenSSL=ON','-DSECURITY=OFF','-DCOMPILE_TOOLS=OFF','-DSQLITE3_SUPPORT=OFF','-DFASTDDS_STATISTICS=OFF','-DLOG_NO_INFO=OFF')
$env:PATH="$PWD\sdk\bin;$env:PATH"
$env:_CL_='/utf-8 /bigobj'
$prefix="$PWD/sdk".Replace('\','/')
cmake -S "$PSScriptRoot" -B b-workers -G Ninja '-DCMAKE_POLICY_VERSION_MINIMUM=3.5' -DCMAKE_BUILD_TYPE=Release -DCMAKE_TRY_COMPILE_CONFIGURATION=Release "-DCMAKE_INSTALL_PREFIX=$prefix" "-DCMAKE_PREFIX_PATH=$prefix" -DCMAKE_C_COMPILER=cl -DCMAKE_CXX_COMPILER=cl
if ($LASTEXITCODE) {throw "configure"}
cmake --build b-workers --target install --parallel 4 > workers.log
if ($LASTEXITCODE) {Select-String -Path workers.log -Pattern 'error |fatal|FAILED:' | Select-Object -First 14 | ForEach-Object Line; throw 'worker build failed'}

$notices = @('Packet Lab - Windows DDS components')
foreach ($source in $sources.Values) {
    $notices += 'https://github.com/' + ($source[0] -replace '/([^/]+)$','/tree/$1')
}
$notices += @(
    'Asio - Copyright (c) 2003-2024 Christopher M. Kohlhoff'
    'taocpp/PEGTL - Copyright (c) 2014-2022 Dr. Colin Hirsch and Daniel Frey (Boost Software License 1.0)'
    'TinyXML-2 - Original code by Lee Thomason (www.grinninglizard.com)'
)
foreach ($file in 'cy/LICENSE','cy/NOTICE.md','fd/LICENSE','cdr/LICENSE','mem/LICENSE',
        'fd/thirdparty/asio/asio/LICENSE_1_0.txt','fd/thirdparty/boost/LICENSE.TXT',
        'fd/thirdparty/filewatch/LICENSE','fd/thirdparty/tinyxml2/LICENSE.txt') {
    $notices += "----- $file -----"
    $notices += Get-Content -LiteralPath $file -Raw -Encoding UTF8
}
$notices += 'nlohmann/json'
$notices += (Get-Content 'fd/thirdparty/filewatch/LICENSE' -Raw).Replace('Copyright (c) 2017 Thomas Monkman','Copyright (c) 2013-2023 Niels Lohmann')
$notices += (Get-Content 'fd/thirdparty/optionparser/optionparser/optionparser.h' -TotalCount 28)
$notices | Set-Content 'sdk/bin/DDS-LICENSES.txt' -Encoding UTF8
foreach ($file in (& "$PSScriptRoot\files.ps1")) {
    Copy-Item -LiteralPath "sdk/bin/$file" -Destination $Destination -Force
}
Write-Host 'Windows x64 workers ready: Cyclone DDS 11.1.1, Fast DDS 3.6.3.'
