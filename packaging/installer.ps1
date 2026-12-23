param([string]$App,[string]$Output,[Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
$work = Join-Path $env:TEMP ('PacketLab-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$payload = @('PacketLab.exe','packet_lab.exe','Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','LICENSE','NOTICE',
    'Third_Party_Licenses.md','ui\index.html','ui\style.css','ui\app.js','PacketLab.exe.config')
$payload += & "$PSScriptRoot\..\native\files.ps1"
$ddf = @('.OPTION EXPLICIT','.Set CabinetNameTemplate=lab.cab','.Set DiskDirectoryTemplate=.',
    '.Set Cabinet=on','.Set Compress=on','.Set CompressionType=MSZIP','.Set MaxDiskSize=0')
for ($i=0;$i -lt $payload.Count;$i++) {
    $id = "F$i"
    Copy-Item -LiteralPath (Join-Path $App $payload[$i]) -Destination (Join-Path $work $id)
    $ddf += "$id $id"
}
Set-Content -Path "$work\files.ddf" -Value $ddf -Encoding ascii
Push-Location $work
try {
    makecab.exe /F files.ddf | Out-Null
    if ($LASTEXITCODE) { throw 'Cabinet creation failed.' }
} finally { Pop-Location }

$installer = New-Object -ComObject WindowsInstaller.Installer
function Invoke-MsiMember($obj,$name,[object[]]$values,$kind='InvokeMethod') {
    $obj.GetType().InvokeMember($name,$kind,$null,$obj,$values)
}
$db = Invoke-MsiMember $installer OpenDatabase @("$work\PacketLab.msi",3)
function Invoke-LabSql([string]$sql,$record=$null) {
    try {
        $view = Invoke-MsiMember $db OpenView @($sql)
        if ($record) { Invoke-MsiMember $view Execute @($record) }
        else { Invoke-MsiMember $view Execute @() }
        Invoke-MsiMember $view Close @()
    } catch { throw "$sql $_" }
}
function New-LabTable($name,$columns,$keys) {
    $defs = $columns.Split(',') | ForEach-Object {
        $field,$type = $_.Trim().Split(' ',2)
        [char]96 + $field + [char]96 + ' ' + $type
    }
    $quoted = $keys.Split(',') | ForEach-Object { [char]96 + $_ + [char]96 }
    $sql = 'CREATE TABLE '+[char]96+$name+[char]96+' ('+($defs -join ',')+' PRIMARY KEY '+($quoted -join ',')+')'
    Invoke-LabSql $sql
}
function Add-LabRow($table,[hashtable]$row) {
    $keys = @($row.Keys)
    $fields = $keys | ForEach-Object { [char]96 + $_ + [char]96 }
    $vals = $keys | ForEach-Object {
        if ($row[$_] -is [string]) { "'" + $row[$_].Replace("'","''") + "'" }
        else { [string]$row[$_] }
    }
    Invoke-LabSql ('INSERT INTO '+[char]96+$table+[char]96+' ('+($fields -join ',')+') VALUES ('+($vals -join ',')+')')
}
New-LabTable Property 'Property CHAR(72) NOT NULL,Value CHAR(0) NOT NULL LOCALIZABLE' Property
New-LabTable Directory 'Directory CHAR(72) NOT NULL,Directory_Parent CHAR(72),DefaultDir CHAR(255) NOT NULL LOCALIZABLE' Directory
New-LabTable Component 'Component CHAR(72) NOT NULL,ComponentId CHAR(38),Directory_ CHAR(72) NOT NULL,Attributes SHORT NOT NULL,Condition CHAR(255),KeyPath CHAR(72)' Component
New-LabTable Registry 'Registry CHAR(72) NOT NULL,Root SHORT NOT NULL,Key CHAR(255) NOT NULL LOCALIZABLE,Name CHAR(255) LOCALIZABLE,Value CHAR(0) LOCALIZABLE,Component_ CHAR(72) NOT NULL' Registry
New-LabTable Feature 'Feature CHAR(38) NOT NULL,Feature_Parent CHAR(38),Title CHAR(64) LOCALIZABLE,Description CHAR(255) LOCALIZABLE,Display SHORT,Level SHORT NOT NULL,Directory_ CHAR(72),Attributes SHORT NOT NULL' Feature
New-LabTable FeatureComponents 'Feature_ CHAR(38) NOT NULL,Component_ CHAR(72) NOT NULL' 'Feature_,Component_'
New-LabTable File 'File CHAR(72) NOT NULL,Component_ CHAR(72) NOT NULL,FileName CHAR(255) NOT NULL LOCALIZABLE,FileSize LONG NOT NULL,Version CHAR(72),Language CHAR(20),Attributes SHORT,Sequence SHORT NOT NULL' File
New-LabTable Media 'DiskId SHORT NOT NULL,LastSequence SHORT NOT NULL,DiskPrompt CHAR(64) LOCALIZABLE,Cabinet CHAR(255),VolumeLabel CHAR(32),Source CHAR(72)' DiskId
New-LabTable Shortcut 'Shortcut CHAR(72) NOT NULL,Directory_ CHAR(72) NOT NULL,Name CHAR(128) NOT NULL LOCALIZABLE,Component_ CHAR(72) NOT NULL,Target CHAR(72) NOT NULL,Arguments CHAR(255),Description CHAR(255) LOCALIZABLE,Hotkey SHORT,Icon_ CHAR(72),IconIndex SHORT,ShowCmd SHORT,WkDir CHAR(72)' Shortcut
New-LabTable InstallExecuteSequence 'Action CHAR(72) NOT NULL,Condition CHAR(255),Sequence SHORT' Action
New-LabTable InstallUISequence 'Action CHAR(72) NOT NULL,Condition CHAR(255),Sequence SHORT' Action
New-LabTable LaunchCondition 'Condition CHAR(255) NOT NULL,Description CHAR(255) NOT NULL LOCALIZABLE' Condition
New-LabTable Upgrade 'UpgradeCode CHAR(38) NOT NULL,VersionMin CHAR(20),VersionMax CHAR(20),Language CHAR(255),Attributes LONG NOT NULL,Remove CHAR(255),ActionProperty CHAR(72) NOT NULL' 'UpgradeCode,VersionMin,VersionMax,Language,Attributes'
New-LabTable Dialog 'Dialog CHAR(72) NOT NULL,HCentering SHORT NOT NULL,VCentering SHORT NOT NULL,Width SHORT NOT NULL,Height SHORT NOT NULL,Attributes LONG,Title CHAR(128) LOCALIZABLE,Control_First CHAR(50) NOT NULL,Control_Default CHAR(50),Control_Cancel CHAR(50)' Dialog
New-LabTable Control 'Dialog_ CHAR(72) NOT NULL,Control CHAR(50) NOT NULL,Type CHAR(20) NOT NULL,X SHORT NOT NULL,Y SHORT NOT NULL,Width SHORT NOT NULL,Height SHORT NOT NULL,Attributes LONG,Property CHAR(50),Text CHAR(0) LOCALIZABLE,Control_Next CHAR(50),Help CHAR(50) LOCALIZABLE' 'Dialog_,Control'
New-LabTable ControlEvent 'Dialog_ CHAR(72) NOT NULL,Control_ CHAR(50) NOT NULL,Event CHAR(50) NOT NULL,Argument CHAR(255) NOT NULL,Condition CHAR(255),Ordering SHORT' 'Dialog_,Control_,Event,Argument,Condition'
New-LabTable TextStyle 'TextStyle CHAR(72) NOT NULL,FaceName CHAR(32) NOT NULL LOCALIZABLE,Size SHORT NOT NULL,Color LONG,StyleBits SHORT' TextStyle
New-LabTable CustomAction 'Action CHAR(72) NOT NULL,Type SHORT NOT NULL,Source CHAR(72),Target CHAR(255)' Action
$props = @{ProductName='int2DDS Packet Lab';Manufacturer='Intellectus Corp';ProductVersion=$Version;
    ProductCode=([guid]::NewGuid().ToString('B').ToUpperInvariant());UpgradeCode='{82AB6647-715F-4531-B716-D97E7FE3CB28}';
    ProductLanguage='1033';INSTALLLEVEL='1';ARPNOMODIFY='1';SecureCustomProperties='LAB_PREVIOUS;LAB_NEWER;LAB_PREVIEW';
    MSIRESTARTMANAGERCONTROL='DisableShutdown';
    DefaultUIFont='LabFont';MsiLogging='voicewarmup'}
foreach ($entry in $props.GetEnumerator()) { Add-LabRow Property @{Property=$entry.Key;Value=$entry.Value} }
Add-LabRow Upgrade @{UpgradeCode=$props.UpgradeCode;VersionMax=$props.ProductVersion;Attributes=512;ActionProperty='LAB_PREVIOUS'}
$newerThan = $Version
if ($Version -eq '1.0.5') {
    $newerThan = '1.0.6'
    Add-LabRow Upgrade @{UpgradeCode=$props.UpgradeCode;VersionMin='1.0.6';VersionMax='1.0.6';Attributes=768;ActionProperty='LAB_PREVIEW'}
    $allowed = 'Installed OR NOT LAB_PREVIEW OR LAB_PREVIEW = "{74FE2F33-225C-455B-A2AA-76BD25FF7DFA}" OR LAB_PREVIEW = "{22FCEF2B-1FDC-4D81-811B-15F7F6769BF4}"'
    Add-LabRow LaunchCondition @{Condition=$allowed;Description='A newer version of int2DDS Packet Lab is already installed.'}
}
Add-LabRow Upgrade @{UpgradeCode=$props.UpgradeCode;VersionMin=$newerThan;Attributes=2;ActionProperty='LAB_NEWER'}
Add-LabRow LaunchCondition @{Condition='Installed OR NOT LAB_NEWER';Description='A newer version of int2DDS Packet Lab is already installed. Close this setup and use the newer version.'}
Add-LabRow LaunchCondition @{Condition='Installed OR NOT (LAB_PREVIOUS OR LAB_PREVIEW) OR (NOT RollbackDisabled AND NOT DISABLEROLLBACK)';Description='Packet Lab requires Windows Installer rollback for an upgrade. Enable rollback before replacing the existing version.'}
Add-LabRow TextStyle @{TextStyle='LabFont';FaceName='Segoe UI';Size=9}
Add-LabRow CustomAction @{Action='LaunchLab';Type=226;Source='INSTALLDIR';Target='"[INSTALLDIR]PacketLab.exe"'}
foreach ($name in 'Complete','Failed','Canceled') {
    $success = $name -eq 'Complete'
    $message = switch ($name) {
        'Complete' { 'Installation complete. Open int2DDS Packet Lab now or find it in the Start menu.' }
        'Failed' { 'Installation failed. Windows Installer log: [MsiLogFileLocation]' }
        'Canceled' { 'Installation canceled. Windows Installer log: [MsiLogFileLocation]' }
    }
    $next = if ($success) { 'Launch' } else { 'Close' }
    Add-LabRow Dialog @{Dialog=$name;HCentering=50;VCentering=50;Width=330;Height=130;Attributes=3;
        Title='[ProductName] [ProductVersion]';Control_First=$next;Control_Default=$next;Control_Cancel='Close'}
    Add-LabRow Control @{Dialog_=$name;Control='Message';Type='Text';X=15;Y=16;Width=300;Height=70;Attributes=3;Text=$message}
    Add-LabRow Control @{Dialog_=$name;Control='Close';Type='PushButton';X=245;Y=94;Width=70;Height=22;Attributes=3;Text='Close';Control_Next=$next}
    Add-LabRow ControlEvent @{Dialog_=$name;Control_='Close';Event='EndDialog';Argument='Return';Condition='1';Ordering=1}
}
Add-LabRow Control @{Dialog_='Complete';Control='Launch';Type='PushButton';X=116;Y=94;Width=122;Height=22;Attributes=3;Text='Open Packet Lab';Control_Next='Close'}
Add-LabRow ControlEvent @{Dialog_='Complete';Control_='Launch';Event='DoAction';Argument='LaunchLab';Condition='1';Ordering=1}
Add-LabRow ControlEvent @{Dialog_='Complete';Control_='Launch';Event='EndDialog';Argument='Return';Condition='1';Ordering=2}
$uiSequence = @{FindRelatedProducts=25;LaunchConditions=100;CostInitialize=800;FileCost=900;CostFinalize=1000;ExecuteAction=1300;Canceled=-2;Failed=-3}
foreach ($step in $uiSequence.GetEnumerator()) { Add-LabRow InstallUISequence @{Action=$step.Key;Sequence=$step.Value} }
Add-LabRow InstallUISequence @{Action='Complete';Sequence=-1;Condition='NOT (REMOVE~="ALL")'}
Add-LabRow Directory @{Directory='TARGETDIR';DefaultDir='SourceDir'}
foreach ($dir in 'ProgramMenuFolder','LocalAppDataFolder') {
    Add-LabRow Directory @{Directory=$dir;Directory_Parent='TARGETDIR';DefaultDir='.'}
}
Add-LabRow Directory @{Directory='Programs';Directory_Parent='LocalAppDataFolder';DefaultDir='Programs'}
Add-LabRow Directory @{Directory='INSTALLDIR';Directory_Parent='Programs';DefaultDir='INT2LAB|int2DDS Packet Lab'}
Add-LabRow Directory @{Directory='Assets';Directory_Parent='INSTALLDIR';DefaultDir='ui'}
Add-LabRow Feature @{Feature='Main';Title='Packet Lab';Display=1;Level=1;Attributes=0}
Add-LabRow Component @{Component='Desktop';ComponentId='{E9FC3174-380B-477B-BF08-792E0495BF85}';Directory_='INSTALLDIR';Attributes=260;KeyPath='DesktopMarker'}
Add-LabRow Component @{Component='UI';ComponentId='{28B1FB26-4C59-42A9-BDB2-CE43A5D63F3C}';Directory_='Assets';Attributes=260;KeyPath='UIMarker'}
foreach ($component in 'Desktop','UI') {
    Add-LabRow FeatureComponents @{Feature_='Main';Component_=$component}
    Add-LabRow Registry @{Registry=$component+'Marker';Root=1;Key='Software\Intellectus\int2DDS Packet Lab\Installer';Name=$component;Value='[ProductCode]';Component_=$component}
}
for ($i=0;$i -lt $payload.Count;$i++) {
    $file = Get-Item -LiteralPath (Join-Path $App $payload[$i])
    $component = if ($payload[$i].StartsWith('ui\')) {'UI'} else {'Desktop'}
    $row = @{File="F$i";Component_=$component;FileName="LAB$i|$($file.Name)";FileSize=$file.Length;Attributes=512;Sequence=($i+1)}
    if ($file.Extension -in '.exe','.dll') {
        $fileVersion = Invoke-MsiMember $installer FileVersion @($file.FullName,$false)
        if ($fileVersion) { $row.Version = $fileVersion }
        if ($i -eq 0 -and (!$fileVersion -or ([version]$fileVersion).ToString(3) -ne $Version)) {
            throw 'The PacketLab.exe file version does not match ProductVersion.'
        }
    }
    Add-LabRow File $row
}
Add-LabRow Shortcut @{Shortcut='Launch';Directory_='ProgramMenuFolder';Name='INT2LAB|int2DDS Packet Lab';Component_='Desktop';Target='[#F0]';WkDir='INSTALLDIR'}
Add-LabRow Media @{DiskId=1;LastSequence=$payload.Count;Cabinet='#lab.cab'}
$sequence = @{FindRelatedProducts=25;LaunchConditions=100;CostInitialize=800;FileCost=900;CostFinalize=1000;InstallValidate=1400;InstallInitialize=1500;
    ProcessComponents=1600;UnpublishFeatures=1800;RemoveRegistryValues=2600;RemoveShortcuts=3200;RemoveFiles=3500;InstallFiles=4000;
    CreateShortcuts=4500;WriteRegistryValues=5000;RegisterUser=6000;RegisterProduct=6100;PublishFeatures=6300;PublishProduct=6400;InstallFinalize=6600}
foreach ($step in $sequence.GetEnumerator()) { Add-LabRow InstallExecuteSequence @{Action=$step.Key;Sequence=$step.Value} }
Add-LabRow InstallExecuteSequence @{Action='RemoveExistingProducts';Condition='NOT Installed AND (LAB_PREVIOUS OR LAB_PREVIEW)';Sequence=1501}
$record = Invoke-MsiMember $installer CreateRecord @(1)
Invoke-MsiMember $record SetStream @(1,"$work\lab.cab")
Invoke-LabSql "INSERT INTO _Streams (Name,Data) VALUES ('lab.cab', ?)" $record
$summary = Invoke-MsiMember $db SummaryInformation @(10) GetProperty
$meta = @{2='Installation Database';3='int2DDS Packet Lab';4='Intellectus Corp';7='x64;1033';
    9=([guid]::NewGuid().ToString('B').ToUpperInvariant());14=500;15=10}
foreach ($field in $meta.GetEnumerator()) { Invoke-MsiMember $summary Property @($field.Key,$field.Value) SetProperty }
Invoke-MsiMember $summary Persist @()
Invoke-MsiMember $db Commit @()
[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($summary)
[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($db)
Copy-Item -LiteralPath "$work\PacketLab.msi" -Destination $Output -Force
Get-Item -LiteralPath $Output
