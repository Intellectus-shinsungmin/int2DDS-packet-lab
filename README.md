# int2DDS Packet Lab

RTPS 메시지를 조립하고 실제 int2DDS, Cyclone DDS, Fast DDS Pub/Sub에서 수신 로그와 샘플을 확인하는 데스크톱 시뮬레이터다. 이 저장소는 시뮬레이터 소스만 관리한다. int2DDS 소스는 별도 체크아웃을 사용한다.

| 경로         | 역할                                                                  |
| ------------ | --------------------------------------------------------------------- |
| `app/`       | Windows 앱, 빌드 설정, 프로세스 및 로그 관리                          |
| `ui/`        | IDL 및 RTPS 패킷 편집기                                               |
| `rust/`      | 정적 타입 Pub/Sub과 int2DDS 전송 어댑터                               |
| `native/`    | Windows 내장 DDS 소스 버전, HelloWorld 타입, 빌드 및 패키지 파일 목록 |
| `packaging/` | 기본 Pub/Sub 빌드 도구와 MSI 생성 스크립트                            |

## 라이선스와 프로젝트 관계

Packet Lab의 자체 코드는 [Apache-2.0](LICENSE)을 따른다. 이 프로젝트는 RTPS 패킷 실험을 위한 독립 도구다. Eclipse Foundation과 eProsima가 제작하거나 인증한 제품이 아니다. Eclipse Cyclone DDS와 eProsima Fast DDS의 명칭 및 상표는 각각의 권리자에게 속한다.

Packet Lab은 Eclipse Cyclone DDS를 **EDL 1.0 (BSD-3-Clause)** 조건으로, eProsima Fast DDS와 Fast CDR을 **Apache-2.0** 조건으로 배포한다. [구성 요소별 고지](THIRD_PARTY_NOTICES.md)와 [원문](licenses/)을 확인할 수 있다. Windows 설치 폴더와 Portable ZIP에도 라이선스와 저작권 고지를 동봉한다.

## 설치

업데이트할 때 열린 Packet Lab 창을 먼저 닫는다. 설치 완료 화면에서 **Open Packet Lab**을 누르면 실행된다. 창 제목의 버전과 릴리스에 표시된 Packet Lab 버전이 일치하는지 확인한다. 설치 실패 또는 취소 화면에는 Windows Installer 로그 경로가 표시된다.

Windows x64용 오프라인 앱이다. [Releases](https://github.com/Intellectus-shinsungmin/int2DDS-packet-lab/releases)에서 MSI를 내려받아 설치하고 시작 메뉴에서 **int2DDS Packet Lab**을 실행한다. 설치 없이 실행하려면 Portable ZIP 전체를 Windows 로컬 드라이브에 풀고 `portable` 폴더에서 `PacketLab.exe`를 연다. Windows의 .NET Framework 4.8, WebView2 런타임, Visual C++ x64 런타임이 필요하다. [int2DDS 1.0.2](https://github.com/IntellectusCorp/int2DDS/releases/tag/v1.0.2), [Cyclone DDS 11.1.1](https://github.com/eclipse-cyclonedds/cyclonedds/releases/tag/11.1.1), [Fast DDS 3.6.3](https://github.com/eProsima/Fast-DDS/releases/tag/v3.6.3) 실행 파일과 DDS 라이브러리가 포함된다. 내장 모드는 WSL2, 소스 체크아웃, 컴파일러, 웹 서버, 인터넷 연결이 필요 없다.

## MSI 업데이트

실행 중인 Pub/Sub과 앱을 닫고 기존에 설치한 Windows 사용자 계정에서 새 MSI를 실행한다. 같은 제품군의 이전 버전 또는 같은 버전의 별도 빌드를 발견하면 Windows Installer가 설치 트랜잭션 안에서 교체한다. 롤백이 비활성화된 상태에서의 교체와 더 낮은 버전으로의 설치를 차단한다. 설치 완료 후 **Open Packet Lab**은 설치 폴더의 실행 파일을 연다. Portable ZIP과 사용자 소스 폴더는 MSI 관리 대상이 아니다.

사용자 설정은 설치 경로와 분리된 `%LOCALAPPDATA%\int2DDS\PacketLab`에 유지한다. 처음 실행할 때 구 버전에서 Cyclone DDS 또는 Fast DDS의 WSL2 모드가 선택되어 있었다면 원본 설정과 타입을 `settings.<구현체>.<고유값>.bak`에 보존하고 해당 구현체의 내장 `HelloWorld`로 전환한다. 기존 int2DDS 경로와 WSL 배포판은 유지한다. 백업에 실패하면 원본을 유지하고 전환 결과를 로그에 표시한다.

## 빌드 설정

오른쪽 위 **빌드 설정**에서 실행 환경을 고른다. int2DDS 소스 루트에는 `Cargo.toml`, `dds`, `derive`, `idl`이 있어야 한다. 빌드 과정에서 선택한 저장소의 코드가 실행되므로 신뢰하는 경로를 사용한다.

| 환경                      | 입력 예시                                    | 실행 위치         |
| ------------------------- | -------------------------------------------- | ----------------- |
| int2DDS · 내장            | 경로 불필요                                  | Windows · UDP/TCP |
| Cyclone DDS 11.1.1 · 내장 | 경로 불필요                                  | Windows · UDP/TCP |
| Fast DDS 3.6.3 · 내장     | 경로 불필요                                  | Windows · UDP/TCP |
| Windows 소스 빌드         | `C:\src\int2DDS`                             | Windows           |
| int2DDS WSL2 소스 빌드    | 배포판 `Ubuntu`, 경로 `/home/ubuntu/int2DDS` | 해당 배포판       |

### 이전 빌드 사용

1. **빌드 설정**에서 **int2DDS · WSL2 소스 빌드** 또는 **int2DDS · Windows 소스 빌드**를 선택한다. WSL2에서는 이전과 같은 배포판과 소스 경로를 사용한다.
2. 해당 경로에 저장된 빌드가 있으면 타입 이름, 빌드 시각과 필드 목록이 나타난다. **이전 빌드 사용**을 누르면 Cargo를 실행하지 않고 실행 파일과 IDL을 함께 적용한다. 실행 중인 세션은 적용에 성공한 뒤 종료된다.
3. **닫기 → 실행**을 누른다. Fast DDS나 Cyclone DDS로 전환하거나 앱을 재시작해도 이전 소스 빌드를 다시 선택할 수 있다. 다른 소스 경로에서 만든 빌드는 해당 경로를 입력해 조회한다.

같은 IDL은 가장 최근의 유효한 빌드를 표시한다. 이전 버전에서 만든 실행 파일도 생성된 IDL과 관련 소스가 남아 있고 호환되는 경우 재사용할 수 있다. 실행 파일이나 생성 파일을 지우면 재사용할 수 없다. **이전 빌드 사용**은 소스 변경을 반영하지 않는다. 새 소스나 변경한 타입을 적용하려면 **빌드 후 적용** 또는 **타입 재생성 및 Pub/Sub 배포**를 사용한다.

### int2DDS 빌드

**빌드 후 적용**을 누르면 선택한 환경의 Cargo가 필요한 의존성을 인터넷에서 내려받고 IDL 생성기와 Pub/Sub을 빌드한다. 해당 환경에 Rust 툴체인과 링커가 필요하다. WSL2는 Windows에서 접근 가능한 배포판과 기본 사용자 계정의 Cargo를 사용한다. 두 모드 모두 앱은 Windows에서 실행되고 Pub과 Sub은 선택한 환경에서 함께 실행된다.

빌드 출력은 `target/packet-lab-windows` 또는 `target/packet-lab-wsl`에 저장한다. `packet-lab` 기능이 없는 호환 소스는 출력 디렉터리에 dds와 derive 복사본을 만들고 어댑터를 적용한다. 내부 전송 API나 IDL 생성기가 다른 버전은 호환되지 않을 수 있다. 각 IDL의 해시로 빌드 디렉터리와 실행 파일을 구분하고, 같은 타입을 다시 빌드할 때 두 슬롯을 번갈아 사용해 직전 성공 빌드를 보존한다. 여러 타입을 빌드하면 디스크 사용량이 늘어난다. 빌드가 성공하면 선택한 경로와 타입을 `%LOCALAPPDATA%\int2DDS\PacketLab\settings.json`에 저장한다. 이전 빌드 형식이 호환되지 않으면 한 번 다시 빌드해야 한다.

### Cyclone DDS와 Fast DDS

**빌드 설정 → 내장 · Windows x64**에서 구현체를 선택하고 **내장 버전 적용**을 누른다. **닫기** 후 UDP 또는 TCP를 선택해 **실행**한다. **매칭 완료**가 표시되면 기본 INFO_TS + DATA에 메시지를 입력해 전송한다. Pub과 Sub은 선택한 구현체로 함께 실행된다. 세 내장 버전 모두 컴파일된 `HelloWorld` 타입을 사용하며 `message` 기본값은 `Hello world!`이다. 기존 내장 `LabText`와 옛 Windows·WSL2 소스 빌드의 기본 `LabText { string message; }` 설정은 원본을 백업한 뒤 내장 `HelloWorld`로 전환한다. 소스 경로와 배포판은 유지한다. 다른 사용자 타입과 이번 버전에서 직접 다시 빌드한 `LabText`는 바꾸지 않는다.

Wire preview는 줄마다 16바이트를 8바이트씩 구분해 표시한다. 왼쪽 오프셋은 16진수이며 직접 편집하는 HEX 데이터에는 포함되지 않는다.

로그 수준은 Debug, Info, Warn, Error 중 선택한 뒤 **실행**한다. Fast DDS에서는 Debug와 Info 모두 라이브러리의 최고 상세 수준인 Info로 동작한다. 매칭, 전송, Sub take 결과와 Packet Lab 자체 오류는 모든 수준에 표시된다. Windows 내장 버전의 오픈 소스 고지는 `DDS-LICENSES.txt`에 있다.

Cyclone DDS와 Fast DDS는 Windows 내장 모드에서만 실행한다. 사용자 지정 IDL을 컴파일하려면 int2DDS의 Windows 또는 WSL2 소스 빌드를 사용한다.

- Cyclone DDS의 UDP는 로컬 데이터 포트로 원본 RTPS 바이트를 전송한다. TCP는 20바이트 RTPS 헤더 다음에 스트림 길이 서브메시지를 추가해 로컬 리스너로 전송한다. TCP의 미리보기에는 이 8바이트가 포함되지 않는다.
- Fast DDS는 데이터 공유를 끄고 동기 Writer가 전송할 사용자 데이터 메시지를 ChainingTransport에서 편집한 바이트로 교체한다. 하위 UDP/TCP 전송 계층이 실제 전송과 TCP 프레이밍을 맡는다.
- Reader의 유효한 `dds_take` 또는 `take_next_sample` 결과만 **Sub take 성공**으로 표시한다. 전송 성공과 매칭은 수신 성공을 보장하지 않는다. 로그 세부 수준은 구현체마다 다르다.
- 두 프로세스의 로컬 포트 기준값은 `7410 + 250 × Domain`이다. Sub은 기준값, Pub은 기준값 + 2를 사용한다. UDP 사용자 포트는 각각 1을 더하고 TCP는 기준 포트에 연결한다. Windows 내장 버전의 TCP에서는 Sub만 수신 대기하고 Pub은 클라이언트로 연결한다. 기존 패킷의 사용자 지정 GUID 및 전체 HEX를 유지할 때는 새 세션의 GUID에 맞게 바꾼다.

## IDL 타입 재생성

내장 실행 파일은 `HelloWorld` 구조체의 `string message` 필드를 사용한다. int2DDS의 사용자 정의 타입은 필드 편집기에서 구성하거나 **IDL 직접 편집**에 다음과 같이 입력한다.

```idl
@final
struct Telemetry {
    unsigned long count;
    double temperature;
    string message;
};
```

**타입 재생성 및 Pub/Sub 배포**를 누른다. 내장 버전을 사용 중이면 int2DDS의 Windows 또는 WSL2 소스 빌드를 선택한다. 이미 소스를 지정했다면 즉시 빌드한다. 앱은 `Packet.idl`을 저장하고 저장소의 `int2dds-idl`로 `sample.rs`를 만든다. 생성한 Rust 구조체로 DataWriter와 DataReader를 컴파일한다. 성공하면 **빌드 완료** 문구를 표시하고 기존 세션을 종료한 뒤 새 실행 파일로 두 프로세스를 시작한다. 빌드 실패 시 기존 실행 파일과 세션은 유지된다. DATA 값만 변경할 때는 다시 컴파일할 필요가 없다.

단일 최종형 구조체와 1~32개 필드를 지원한다. 이름은 영문자로 시작하고 영문자, 숫자, 밑줄을 합쳐 63자까지 사용할 수 있다. IDL 타입은 `string`, `boolean`, `long`, `unsigned long`, `float`, `double`이다. 중첩 타입, 배열, 키는 지원하지 않는다.

## 사용 순서

1. UDP 또는 TCP를 고르고 사용하지 않는 도메인을 지정한다. 기본 도메인은 42다. **실행**을 누르면 로컬 Pub과 Sub이 별도 프로세스에서 시작된다. 두 프로세스는 같은 `PacketLab` 토픽과 Best Effort QoS를 사용한다.
2. **매칭 완료**가 뜨면 기본 INFO_TS + DATA의 message를 수정하고 **패킷 전송**을 누른다. GUID prefix와 Reader ID, Writer ID를 비우면 실행 중인 엔티티의 값을 사용한다. DATA와 자동 분할 DATA_FRAG의 Writer SN은 전송 요청 후 증가한다.
3. **Sub take 성공**과 수신한 필드값을 확인한다. 수신기의 `RTPS RX`는 사용자 데이터 경로에 도착했다는 뜻이고 `RTPS handler returned OK`는 처리 함수가 오류 없이 반환했다는 뜻이다. 대상 ID가 다르거나 SN이 중복되면 샘플이 전달되지 않을 수 있다. 3초 안내는 관측 시간 기준이다. 늦게 도착한 샘플도 표시하며, 빠르게 연속 전송한 경우에는 로그의 시간 순서를 확인한다.
4. **IDL 타입**에서 위 예제처럼 타입을 배포한 뒤 DATA의 CDR 편집란에서 각 필드 값을 입력한다.
5. TCP로 변경하고 **다시 실행**하면 같은 편집 내용을 새 세션에서 사용할 수 있다. 직접 입력한 ID와 전체 HEX는 자동 교체되지 않는다.

## 실시간 로그

**일시정지**를 누르면 로그 목록과 스크롤 위치가 고정된다. 패킷 송수신, 로그 수집, Sub take 상태 표시는 계속된다. 멈춘 목록에서 스크롤하거나 Sub, Pub, 경고·오류 필터로 확인할 수 있다.

**재생** 버튼에는 일시정지 후 수집한 전체 로그 수가 표시된다. 재생하면 최근 600건을 기준으로 목록을 갱신한다. 자동 스크롤이 켜져 있으면 최신 줄로 이동한다. **지우기**는 현재 목록과 대기 중인 로그를 모두 비우고 일시정지 여부는 유지한다.

## Pub 서브메시지

**＋ 서브메시지**로 추가하면 종류에 관계없이 목록 맨 아래에 붙는다. ↑, ↓로 순서를 바꾼다. [DDSI-RTPS 2.5 §9.4.5](https://www.omg.org/spec/DDSI-RTPS/2.5/PDF)의 Writer와 공통 서브메시지를 지원한다. Reader가 응답으로 보내는 ACKNACK과 NACK_FRAG는 메뉴에서 제외했다.

| 종류                        | 편집 방법                                                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INFO_SRC, INFO_TS, INFO_DST | INFO_SRC의 빈 값은 헤더를 따른다. 송신자 정보를 먼저 지정한 뒤 시각과 목적지를 넣는다.                                                                                                                                                   |
| DATA, DATA_FRAG             | **→ DATA_FRAG** 버튼으로 입력한 값과 SN을 유지하면서 분할한다. 반대로 전환할 수도 있다. 전환 시 ID, Flags, Length, Inline offset은 대상 형식의 기본값으로 바뀐다.                                                                        |
| HEARTBEAT, HEARTBEAT_FRAG   | HEARTBEAT의 08 비트로 그룹 정보를 추가한다. HEARTBEAT_FRAG의 Writer SN, 마지막 조각 번호와 Count를 전송한 데이터에 맞춘다.                                                                                                               |
| GAP                         | Gap start부터 Bitmap base 직전까지와 그 이후 비트가 1인 SN을 지정한다. 예를 들어 base 5와 101은 5와 7을 추가한다. 02 비트는 그룹 정보, 04는 필터 개수다.                                                                                 |
| INFO_REPLY, INFO_REPLY_IP4  | 회신 주소를 지정한다. 일반 형식은 한 줄에 kind, port, IPv4 또는 16바이트 HEX 주소를 공백으로 구분한다. IP4 형식은 UDPv4 전용이다. 02 비트로 멀티캐스트 주소를 추가한다. 실제 패킷 전송 대상은 로컬 Sub이다.                              |
| PAD                         | 4바이트 단위로 0을 채운다. 기본값은 본문 없는 PAD다.                                                                                                                                                                                     |
| RTPS_HE                     | RTPS 2.5 헤더 확장이다. 추가한 뒤 ↑로 맨 앞에 한 번만 배치한다. 기본 Flags 03에서 헤더를 포함한 편집기 패킷 길이를 계산한다. 체크섬과 파라미터는 직접 HEX로 입력한다. 구현체의 지원 여부와 TCP 전송 계층에서 추가하는 바이트에 유의한다. |

**조각 전송 예제** — 기본 HelloWorld에서 DATA를 DATA_FRAG로 전환하면 CDR 캡슐화를 포함한 21바이트를 16바이트와 5바이트로 나눈다. 자동 분할은 한 번에 한 RTPS 패킷을 보내며 마지막 조각의 패딩은 Sample size에 포함하지 않는다. **지정 범위**는 전체 payload에서 시작 번호(1부터)와 조각 수에 해당하는 부분만 전송한다. 첫 조각을 보낸 뒤 같은 Writer SN으로 시작 번호만 2로 바꾸면 나머지를 보낼 수 있다. 다음 샘플로 넘어갈 때 직접 SN을 올린다. Sample size를 직접 지정해도 분할 위치는 실제 payload를 기준으로 계산한다.

제어 서브메시지만 보내면 일반적으로 Sub take가 발생하지 않는다. 전송 로그와 수신 샘플을 구분해서 확인한다. 개발자는 저장소 루트에서 `node tests/rtps.js`로 바이트 인코딩을 검사할 수 있다.

## 바이트 편집

- CDR은 리틀 엔디언 CDR1 캡슐화 헤더와 타입 순서대로 정렬한 값을 포함한다. UTF-8과 HEX는 캡슐화 없이 원하는 payload 바이트를 넣는다. DATA 끝은 4바이트 경계에 맞춘다.
- ID와 Flags는 HEX, 길이와 SN 등 수치는 10진수다. Flags의 하위 비트가 서브메시지의 엔디언을 제어한다. INFO_TS의 무효화 비트가 켜지면 본문을 생략한다. Inline QoS는 종료 파라미터까지 직접 넣고 Flags의 Q 비트를 맞춘다.
- 길이를 비우면 본문 크기를 넣는다. 임의의 서브메시지는 RAW로 추가한다. 전체 HEX 모드에서는 미리보기 시점의 바이트를 그대로 편집하며 자동 정렬이나 SN 증가가 적용되지 않는다. 최대 크기는 60,000바이트다.
- int2DDS 모드에서 Pub의 DataWriter는 매칭에 사용한다. 직접 구성한 RTPS 바이트는 Pub의 int2DDS 전송 플러그인으로 Sub의 로컬 유니캐스트 포트에 보낸다. 일반 DataWriter의 히스토리나 재전송 절차는 사용하지 않는다. TCP의 프레이밍은 플러그인이 처리한다.
- 앱은 자식 프로세스와 표준 입출력으로 통신한다. 패킷 목적지는 IPv4 루프백을 사용한다. DDS 리스너의 바인딩은 int2DDS 설정을 따른다. UDP 탐색 포트는 `7410 + 250 × domain`과 그 값에 2를 더한 값이며 각 사용자 포트는 탐색 포트보다 1 크다. TCP는 같은 두 탐색 포트를 사용한다. 포트가 사용 중이면 다른 도메인을 선택한다.

## GitHub Actions에서 Windows 릴리스 만들기

1. [int2DDS Releases](https://github.com/IntellectusCorp/int2DDS/releases)에서 배포할 태그를 고른다.
2. [Actions → Release Packet Lab](https://github.com/Intellectus-shinsungmin/int2DDS-packet-lab/actions/workflows/release.yml)에서 **Run workflow**를 누르고 `main`을 선택한다.
3. **int2DDS 릴리스 태그**에 `v1.0.2` 또는 `1.0.2`처럼 입력한다. **GitHub Releases에 게시**를 선택한 채 실행하면 [Releases](https://github.com/Intellectus-shinsungmin/int2DDS-packet-lab/releases)에 Windows x64 MSI, Portable ZIP, `SHA256SUMS.txt`가 올라간다. 체크를 해제하면 빌드만 하고 Actions 실행 화면에서 결과를 7일간 보관한다.

저장소 루트에서 GitHub CLI로도 실행할 수 있다.

```powershell
gh workflow run release.yml --ref main -f int2dds_version=v1.0.2 -f publish=true
```

공개·비공개 모두 `main`에서 수동으로 실행한다. 공개 저장소에서는 공개된 int2DDS 릴리스와 기본 `GITHUB_TOKEN`만 사용한다. 비공개 저장소에서 비공개 int2DDS가 필요할 때만 **Contents 읽기** 권한의 `INT2DDS_READ_TOKEN`을 등록한다. 일반 릴리스와 사전 릴리스를 구분하며 빌드 도중 저장소 공개 상태가 바뀌면 게시를 중단한다. 배포 전후에는 [릴리스 검증 절차](PUBLIC_RELEASE.md)를 따른다.

Packet Lab 배포 버전은 앱 매니페스트의 앞 세 자리다. GitHub Actions 실행 번호는 파일 버전의 네 번째 자리에만 반영한다. 예를 들어 Packet Lab `1.0.1`에서 int2DDS `v1.0.2`를 선택하면 태그는 `v1.0.1-int2dds-1.0.2`이다. 이미 게시한 태그는 덮어쓰지 않는다. 같은 int2DDS 릴리스를 새 버전으로 게시하려면 앱 매니페스트의 버전을 먼저 올린다. 릴리스 설명에는 두 저장소의 커밋이 기록된다.

### 네이티브 DDS 빌드 캐시

- 첫 실행은 Cyclone DDS, Fast DDS, Fast CDR과 의존성을 컴파일한다. SDK 설치가 끝나면 헤더, 라이브러리, IDL 컴파일러를 GitHub Actions 캐시에 저장한다. 라이선스 고지는 패키징할 때 현재 소스와 SDK에서 수집한다. 화면과 `target/native`의 로그 파일에 Ninja 진행률과 소요 시간이 표시된다.
- 다음 실행은 Windows 러너와 MSVC 도구 버전, 네이티브 빌드 스크립트, CMake 설정 및 파일 목록이 일치하면 SDK를 복원하고 파일별 SHA-256을 대조한다. SDK 캐시가 없거나 검증에 실패하면 다시 빌드한다. 손상된 기존 캐시가 반복해서 복원되면 **Actions → Caches**에서 해당 `dds-sdk-v1-` 항목만 삭제한다.
- int2DDS 릴리스 태그, UI 또는 Pub/Sub 소스만 변경해도 SDK는 재사용한다. int2DDS와 두 네이티브 Pub/Sub 실행 파일은 매번 현재 소스로 빌드한다. 캐시 저장은 게시 여부와 무관하므로 **GitHub Releases에 게시**를 해제하고 두 번 실행해 캐시 동작을 확인할 수 있다.
- 라이브러리 컴파일은 러너 논리 CPU 수를 따르며 최대 8개, Pub/Sub 컴파일은 최대 4개까지 병렬로 실행한다. Windows 작업 제한 시간은 60분이다.

## Windows 패키지 만들기

Windows 로컬 드라이브에서 이 저장소의 루트를 열고 PowerShell로 실행한다. Windows용 Rust와 Visual Studio 2022 C++ x64 빌드 도구(Windows SDK 및 Ninja 포함), CMake 3.22 이상, .NET Framework 4.8, WebView2 SDK가 필요하다. SDK는 LICENSE.txt와 NOTICE.txt가 포함된 NuGet 패키지 루트를 지정하거나 로컬 NuGet 캐시를 사용한다. 소스 패키징은 처음에 cargo-about 0.9.3을 내려받아 SHA-256을 검증한다. [패키지 고지 생성 방식](Third_Party_Licenses.md)을 참고한다.

```powershell
.\package.ps1 -Int2DDSRoot C:\src\int2DDS -WebViewSdk C:\SDK\Microsoft.Web.WebView2
```

로컬 패키징과 GitHub Actions 모두 `native/build.ps1`을 실행한다. 최초 빌드 시 공개 GitHub 태그의 소스를 내려받고 SHA-256을 확인한 뒤 Cyclone DDS, Fast DDS, Fast CDR 2.5.0과 의존성을 Release x64로 빌드한다. 다시 실행하면 `target/native`의 캐시를 사용한다. 버전을 변경할 때는 태그와 체크섬, CMake 요구 버전, DLL 목록 및 앱의 버전 표기를 함께 갱신하고 `-NativeBuildRoot C:\build\dds-new`와 같이 새 경로를 지정한다.

소스 빌드 시 Cargo 메타데이터에서 int2dds 패키지 버전을 읽어 **DDS 구현체 및 빌드 설정**에 표시한다. 외부 int2DDS의 IDL 생성기로 기본 HelloWorld 타입을 생성하고 `target/packet-lab-package` 아래에 Windows용 실행 파일을 빌드한다. HelloWorld와 네 로그 수준을 지원하는 Windows 실행 파일을 재사용할 때는 해당 바이너리의 버전을 `-Int2DDSVersion`으로 지정한다. 버전을 생략하면 버전 표시는 제외된다. 미리 만든 워커에는 동일한 빌드에서 생성한 `LICENSE-THIRD-PARTY.md`가 필요하다. 기본적으로 워커와 같은 폴더에서 읽으며 다른 위치라면 `-WorkerLicenses`로 지정한다. 해시가 일치하지 않거나 파일이 없으면 소스에서 다시 패키징한다.

```powershell
.\package.ps1 -WorkerPath C:\artifacts\packet_lab.exe -Int2DDSVersion 1.0.2 -WebViewSdk C:\SDK\Microsoft.Web.WebView2
```

결과물은 이 저장소의 `dist/packet-lab/`에 생성된다. 패키지를 만든 뒤에는 앱에서 별도의 Windows 또는 WSL2 int2DDS 소스를 선택할 수 있다.
