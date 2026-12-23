param([Parameter(Mandatory)][string]$Directory)
$ErrorActionPreference = 'Stop'
$tool = Join-Path $Directory 'cargo-about.exe'
$sha = '1D865E2CD72823B466A64831462046E6C9F7B6FB5D2984ABFC186CCBA1DF9D89'
if ((Test-Path $tool -PathType Leaf) -and (Get-FileHash $tool).Hash -eq $sha) { return $tool }
$package = 'cargo-about-0.9.3-x86_64-pc-windows-msvc'
$archive = Join-Path $Directory "$package.tar.gz"
& curl.exe --fail --location --retry 3 --max-time 180 --output $archive "https://github.com/EmbarkStudios/cargo-about/releases/download/0.9.3/$package.tar.gz"
if ($LASTEXITCODE -or (Get-FileHash $archive).Hash -ne '9e2942533ef1c592c4a70bdb384cae1550a3f5fc9ae40379b6662e3d2f16fe02') {
    throw 'cargo-about download or SHA-256 check failed.'
}
& tar.exe -xzf $archive -C $Directory --strip-components 1 "$package/cargo-about.exe"
if ($LASTEXITCODE -or (Get-FileHash $tool).Hash -ne $sha) { throw 'Invalid cargo-about executable.' }
return $tool
