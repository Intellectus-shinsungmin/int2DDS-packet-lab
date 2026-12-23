$payload = @('PacketLab.exe','packet_lab.exe','Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','LICENSE','NOTICE',
    'Third_Party_Licenses.md','ui\index.html','ui\style.css','ui\app.js','PacketLab.exe.config')
$payload += & "$PSScriptRoot\..\native\files.ps1"
$payload += 'DDS-LICENSES.txt','ui\rtps.js','THIRD_PARTY_NOTICES.md','LICENSE-THIRD-PARTY.md',
    'WebView2-LICENSE.txt','WebView2-NOTICE.txt'
$payload
