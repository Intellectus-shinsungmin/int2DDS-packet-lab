# int2DDS Packet Lab

RTPS 메시지를 조립하고 실제 int2DDS Pub/Sub에서 수신 로그와 샘플을 확인하는 데스크톱 시뮬레이터다. 이 저장소는 시뮬레이터 소스만 관리한다. int2DDS 소스는 별도 체크아웃을 사용한다.

| 경로 | 역할 |
|---|---|
| `app/` | Windows 앱, 빌드 설정, 프로세스 및 로그 관리 |
| `ui/` | IDL 및 RTPS 패킷 편집기 |
| `rust/` | 정적 타입 Pub/Sub과 int2DDS 전송 어댑터 |
| `packaging/` | 기본 Pub/Sub 빌드 도구와 MSI 생성 스크립트 |

## 설치

업데이트할 때 열린 Packet Lab 창을 먼저 닫는다. 설치 완료 화면에서 **Open Packet Lab**을 누르면 실행된다. 창 제목의 버전과 릴리스에 표시된 Packet Lab 버전이 일치하는지 확인한다. 설치 실패 또는 취소 화면에는 Windows Installer 로그 경로가 표시된다.

Windows x64용 오프라인 앱이다. [Releases](https://github.com/Intellectus-shinsungmin/int2DDS-packet-lab/releases)에서 MSI를 내려받아 설치하고 시작 메뉴에서 **int2DDS Packet Lab**을 실행한다. 설치 없이 실행하려면 Portable ZIP 전체를 Windows 로컬 드라이브에 풀고 `portable` 폴더에서 `PacketLab.exe`를 연다. Windows의 .NET Framework 4.8, WebView2 런타임, Visual C++ x64 런타임이 필요하다. 내장 버전에는 int2DDS 실행 파일이 포함되어 있다. 웹 서버, 인터넷 연결, Python, Rust는 필요하지 않다.

## 빌드 설정

오른쪽 위 **빌드 설정**에서 실행 환경을 고른다. 소스 루트에는 `Cargo.toml`, `dds`, `derive`, `idl`이 있어야 한다. 빌드 과정에서 선택한 저장소의 코드가 실행되므로 신뢰하는 경로를 사용한다.

| 환경 | 입력 예시 | 실행 위치 |
|---|---|---|
| 내장 실행 파일 | 경로 불필요 | Windows |
| Windows 소스 빌드 | `C:\src\int2DDS` | Windows |
| WSL2 소스 빌드 | 배포판 `Ubuntu`, 경로 `/home/conda/conda/int2DDS-examples/int2DDS` | 해당 배포판 |

**빌드 후 적용**을 누르면 선택한 환경의 Cargo가 필요한 의존성을 인터넷에서 내려받고 IDL 생성기와 Pub/Sub을 빌드한다. 해당 환경에 Rust 툴체인과 링커가 필요하다. WSL2는 Windows에서 접근 가능한 배포판과 기본 사용자 계정의 Cargo를 사용한다. 두 모드 모두 앱은 Windows에서 실행되고 Pub과 Sub은 선택한 환경에서 함께 실행된다.

빌드 출력은 `target/packet-lab-windows` 또는 `target/packet-lab-wsl`에 저장한다. `packet-lab` 기능이 없는 호환 소스는 출력 디렉터리에 dds와 derive 복사본을 만들고 어댑터를 적용한다. 내부 전송 API나 IDL 생성기가 다른 버전은 호환되지 않을 수 있다. 활성 실행 파일을 덮어쓰지 않도록 `typed-a`와 `typed-b`에 번갈아 소스를 생성한다. 빌드가 성공하면 선택한 경로와 타입을 `%LOCALAPPDATA%\int2DDS\PacketLab\settings.json`에 저장한다. 1.0.3 이하에서 사용한 소스 빌드는 첫 실행 시 한 번 다시 빌드해야 한다.

## IDL 타입 재생성

내장 실행 파일은 `LabText` 구조체의 `string message` 필드를 사용한다. 사용자 정의 타입은 필드 편집기에서 구성하거나 **IDL 직접 편집**에 다음과 같이 입력한다.

```idl
@final
struct Telemetry {
    unsigned long count;
    double temperature;
    string message;
};
```

**타입 재생성 및 Pub/Sub 배포**를 누른다. 내장 버전을 사용 중이면 Windows 또는 WSL2 소스를 선택한다. 이미 소스를 지정했다면 즉시 빌드한다. 앱은 `Packet.idl`을 저장하고 저장소의 `int2dds-idl`로 `sample.rs`를 만든다. 생성한 Rust 구조체로 DataWriter와 DataReader를 컴파일한다. 성공하면 **빌드 완료** 문구를 표시하고 기존 세션을 종료한 뒤 새 실행 파일로 두 프로세스를 시작한다. 빌드 실패 시 기존 실행 파일과 세션은 유지된다. DATA 값만 변경할 때는 다시 컴파일할 필요가 없다.

단일 최종형 구조체와 1~32개 필드를 지원한다. 이름은 영문자로 시작하고 영문자, 숫자, 밑줄을 합쳐 63자까지 사용할 수 있다. IDL 타입은 `string`, `boolean`, `long`, `unsigned long`, `float`, `double`이다. 중첩 타입, 배열, 키는 지원하지 않는다.

## 사용 순서

1. UDP 또는 TCP를 고르고 사용하지 않는 도메인을 지정한다. 기본 도메인은 42다. **실행**을 누르면 로컬 Pub과 Sub이 별도 프로세스에서 시작된다. 두 프로세스는 같은 `PacketLab` 토픽과 Best Effort QoS를 사용한다.
2. **매칭 완료**가 뜨면 기본 INFO_TS + DATA의 message를 수정하고 **패킷 전송**을 누른다. GUID prefix와 Reader ID, Writer ID를 비우면 실행 중인 엔티티의 값을 사용한다. Writer SN은 전송 요청 후 증가한다.
3. **Sub take 성공**과 수신한 필드값을 확인한다. 수신기의 `RTPS RX`는 사용자 데이터 경로에 도착했다는 뜻이고 `RTPS handler returned OK`는 처리 함수가 오류 없이 반환했다는 뜻이다. 대상 ID가 다르거나 SN이 중복되면 샘플이 전달되지 않을 수 있다. 3초 안내는 관측 시간 기준이다. 늦게 도착한 샘플도 표시하며, 빠르게 연속 전송한 경우에는 로그의 시간 순서를 확인한다.
4. **IDL 타입**에서 위 예제처럼 타입을 배포한 뒤 DATA의 CDR 편집란에서 각 필드 값을 입력한다.
5. TCP로 변경하고 **다시 실행**하면 같은 편집 내용을 새 세션에서 사용할 수 있다. 직접 입력한 ID와 전체 HEX는 자동 교체되지 않는다.

## 바이트 편집

- CDR은 리틀 엔디언 CDR1 캡슐화 헤더와 타입 순서대로 정렬한 값을 포함한다. UTF-8과 HEX는 캡슐화 없이 원하는 payload 바이트를 넣는다. DATA 끝은 4바이트 경계에 맞춘다.
- ID와 Flags는 HEX, 길이와 SN 등 수치는 10진수다. Flags의 하위 비트가 서브메시지의 엔디언을 제어한다. INFO_TS의 무효화 비트가 켜지면 본문을 생략한다. Inline QoS는 종료 파라미터까지 직접 넣고 Flags의 Q 비트를 맞춘다.
- 길이를 비우면 본문 크기를 넣는다. 임의의 서브메시지는 RAW로 추가한다. 전체 HEX 모드에서는 미리보기 시점의 바이트를 그대로 편집하며 자동 정렬이나 SN 증가가 적용되지 않는다. 최대 크기는 60,000바이트다.
- Pub의 DataWriter는 매칭에 사용한다. 직접 구성한 RTPS 바이트는 Pub의 int2DDS 전송 플러그인으로 Sub의 로컬 유니캐스트 포트에 보낸다. 일반 DataWriter의 히스토리나 재전송 절차는 사용하지 않는다. TCP의 프레이밍은 플러그인이 처리한다.
- 앱은 자식 프로세스와 표준 입출력으로 통신한다. 패킷 목적지는 IPv4 루프백을 사용한다. DDS 리스너의 바인딩은 int2DDS 설정을 따른다. UDP 탐색 포트는 `7410 + 250 × domain`과 그 값에 2를 더한 값이며 각 사용자 포트는 탐색 포트보다 1 크다. TCP는 같은 두 탐색 포트를 사용한다. 포트가 사용 중이면 다른 도메인을 선택한다.

## GitHub Actions에서 Windows 릴리스 만들기

1. [int2DDS Releases](https://github.com/IntellectusCorp/int2DDS/releases)에서 배포할 태그를 고른다.
2. [Actions → Release Packet Lab](https://github.com/Intellectus-shinsungmin/int2DDS-packet-lab/actions/workflows/release.yml)에서 **Run workflow**를 누르고 `main`을 선택한다.
3. **int2DDS 릴리스 태그**에 `v1.0.1` 또는 `1.0.1`처럼 입력한다. **GitHub Releases에 게시**를 선택한 채 실행하면 [Releases](https://github.com/Intellectus-shinsungmin/int2DDS-packet-lab/releases)에 Windows x64 MSI, Portable ZIP, `SHA256SUMS.txt`가 올라간다. 체크를 해제하면 빌드만 하고 Actions 실행 화면에서 결과를 7일간 보관한다.

저장소 루트에서 GitHub CLI로도 실행할 수 있다.

```powershell
gh workflow run release.yml --ref main -f int2dds_version=v1.0.1 -f publish=true
```

비공개 Packet Lab 저장소의 `main`에서만 실행한다. int2DDS의 게시된 릴리스만 선택할 수 있다. 사전 릴리스를 지정하면 Packet Lab도 사전 릴리스로 배포한다. int2DDS가 비공개라면 **Settings → Secrets and variables → Actions**에 해당 소스 저장소의 **Contents 읽기** 권한만 가진 토큰을 `INT2DDS_READ_TOKEN`으로 등록한다. Packet Lab 게시에는 워크플로의 `GITHUB_TOKEN`을 사용한다.

Packet Lab 버전은 앱 매니페스트의 기본 버전 `1.0.4`에 워크플로 실행 번호를 더한다. 예를 들어 실행 번호 1에서 int2DDS `v1.0.1`을 선택하면 태그는 `v1.0.5-int2dds-1.0.1`이다. 실패하거나 빌드만 한 실행도 번호를 사용한다. 이미 게시한 태그는 덮어쓰지 않는다. 같은 int2DDS 버전으로 다시 배포하려면 **Run workflow**로 새 실행을 시작한다. 릴리스 설명에는 두 저장소의 커밋이 기록된다.

## Windows 패키지 만들기

Windows 로컬 드라이브에서 이 저장소의 루트를 열고 PowerShell로 실행한다. Windows용 Rust와 C++ 빌드 도구, .NET Framework 4.8, WebView2 SDK가 필요하다. SDK는 압축 해제한 NuGet 패키지 루트를 지정하거나 로컬 NuGet 캐시를 사용한다.

```powershell
.\package.ps1 -Int2DDSRoot C:\src\int2DDS -WebViewSdk C:\SDK\Microsoft.Web.WebView2
```

외부 int2DDS의 IDL 생성기로 기본 LabText 타입을 생성하고 `target/packet-lab-package` 아래에 Windows용 실행 파일을 빌드한다. 기존 Packet Lab의 LabText용 Windows 실행 파일이 있으면 다음 명령으로 재사용할 수 있다.

```powershell
.\package.ps1 -WorkerPath C:\artifacts\packet_lab.exe -WebViewSdk C:\SDK\Microsoft.Web.WebView2
```

결과물은 이 저장소의 `dist/packet-lab/`에 생성된다. 패키지를 만든 뒤에는 앱에서 별도의 Windows 또는 WSL2 int2DDS 소스를 선택할 수 있다.
