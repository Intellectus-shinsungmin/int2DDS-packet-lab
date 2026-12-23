# Windows 릴리스 검증

## 배포 전

1. [앱 매니페스트](app/PacketLab.manifest)의 `assemblyIdentity` 버전 앞 세 자리와 배포할 int2DDS 태그를 확인한다. Packet Lab 1.0.0과 int2DDS v1.0.1 조합의 릴리스 태그는 `v1.0.0-int2dds-1.0.1`이다. 두 버전은 독립적으로 관리한다.
2. [구성 요소별 고지](THIRD_PARTY_NOTICES.md)의 버전과 [라이선스 원문](licenses/)이 배포 대상과 맞는지 확인한다. Rust 워커의 의존성 고지는 패키징 중에 생성한다.
3. [Release Packet Lab](.github/workflows/release.yml)을 `main`에서 실행한다. 게시 전에 설치를 확인하려면 **GitHub Releases에 게시**를 해제하고 빌드 결과를 내려받는다. 실행 중에는 저장소 공개 범위를 변경하지 않는다.

## Windows x64 확인

- MSI를 설치한 뒤 시작 메뉴에서 앱을 연다. Portable ZIP은 전체를 풀고 `portable/PacketLab.exe`를 실행한다. 두 앱의 상단 버전과 **빌드 설정**의 내장 int2DDS 버전을 각각 확인한다.
- 내장 int2DDS, Cyclone DDS, Fast DDS에서 기본 HelloWorld 샘플을 보내고 UDP와 TCP에서 Sub 수신 로그를 확인한다.
- 설치 폴더와 ZIP의 `portable` 폴더에서 `THIRD_PARTY_NOTICES.md`, `DDS-LICENSES.txt`, `WebView2-LICENSE.txt`, `WebView2-NOTICE.txt`, `LICENSE-THIRD-PARTY.md`를 확인한다.

## 게시 후

릴리스 태그가 빌드한 커밋을 가리키는지 확인한다. 배포된 MSI, Portable ZIP과 `SHA256SUMS.txt`를 같은 폴더에 내려받고 PowerShell에서 다음 명령을 실행한다.

```powershell
$entries = @(Get-Content -LiteralPath .\SHA256SUMS.txt)
if ($entries.Count -ne 2) { throw 'Expected two release files.' }
foreach ($entry in $entries) {
    if ($entry -notmatch '^([0-9a-f]{64})  (int2DDS-Packet-Lab-[\w.+-]+\.(?:msi|zip))$') {
        throw "Invalid checksum entry $entry"
    }
    $expected = $Matches[1]
    $name = $Matches[2]
    if ((Get-FileHash -LiteralPath $name -Algorithm SHA256 -ErrorAction Stop).Hash -ne $expected) {
        throw "SHA-256 mismatch for $name"
    }
    Write-Output "OK $name"
}
```
