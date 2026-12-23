param([string]$App,[string]$WebViewSdk)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
foreach ($name in 'LICENSE','NOTICE','Third_Party_Licenses.md','THIRD_PARTY_NOTICES.md') {
    Copy-Item -LiteralPath (Join-Path $root $name) -Destination $App -Force
}
foreach ($name in 'LICENSE','NOTICE') {
    $file = Get-Item -LiteralPath (Join-Path $WebViewSdk "$name.txt")
    if (!$file.Length) { throw "Empty WebView2 $name" }
    Copy-Item -LiteralPath $file.FullName -Destination "$App\WebView2-$name.txt" -Force
}
$notices = @('Packet Lab - Windows DDS components',
    'Eclipse Cyclone DDS is distributed under the Eclipse Distribution License 1.0 (BSD-3-Clause).',
    'The upstream dual-license text and notices are reproduced below.',
    'Asio - Copyright (c) 2003-2024 Christopher M. Kohlhoff',
    'taocpp/PEGTL - Copyright (c) 2014-2022 Dr. Colin Hirsch and Daniel Frey (Boost Software License 1.0)',
    'TinyXML-2 - Original code by Lee Thomason (www.grinninglizard.com)',
    'nlohmann/json 3.11.3 header - SPDX-FileCopyrightText: 2013-2023 Niels Lohmann <https://nlohmann.me>')
foreach ($name in 'CycloneDDS-LICENSE.txt','CycloneDDS-NOTICE.md','FastDDS-LICENSE.txt',
    'FastCDR-LICENSE.txt','foonathan-memory-LICENSE.txt','Asio-LICENSE.txt','Boost-LICENSE.txt',
    'FileWatch-LICENSE.txt','TinyXML2-LICENSE.txt','nlohmann-json-LICENSE.txt','OptionParser-LICENSE.txt') {
    $text = [IO.File]::ReadAllText("$root\licenses\$name")
    if (!$text.Trim()) { throw "Empty license: $name" }
    $notices += "----- $name -----"
    $notices += $text
}
$notices | Set-Content -LiteralPath "$App\DDS-LICENSES.txt" -Encoding UTF8
