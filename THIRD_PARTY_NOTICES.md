# Packet Lab third-party notices

Packet Lab is an independent RTPS simulator. Names and trademarks belong to their respective owners. The Eclipse Foundation and eProsima do not sponsor or endorse this application.

## Windows distribution

| Component | License and attribution | Included notice |
| --- | --- | --- |
| [int2DDS](https://github.com/IntellectusCorp/int2DDS) | Apache-2.0, Intellectus Corp. Packet Lab adds an adapter, generated type and logging for its worker. | LICENSE, NOTICE, LICENSE-THIRD-PARTY.md |
| [Eclipse Cyclone DDS 11.1.1](https://github.com/eclipse-cyclonedds/cyclonedds/tree/11.1.1) | Distributed under EDL 1.0 (BSD-3-Clause), selected from EPL-2.0 OR BSD-3-Clause. Copyright ZettaScale Technology and contributors. | DDS-LICENSES.txt includes both upstream texts and NOTICE.md |
| [eProsima Fast DDS 3.6.3](https://github.com/eProsima/Fast-DDS/tree/v3.6.3) and [Fast CDR 2.5.0](https://github.com/eProsima/Fast-CDR/tree/v2.5.0) | Apache-2.0, Proyectos y Sistemas de Mantenimiento SL (eProsima) and contributors | DDS-LICENSES.txt |
| [Microsoft WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2365.46) | BSD-3-Clause and accompanying third-party terms. The SDK supplies the loader and managed DLLs. The WebView2 Runtime is installed separately. | WebView2-LICENSE.txt, WebView2-NOTICE.txt |
| Rust dependencies of packet_lab.exe | Individual licenses and copyright notices for the worker's locked Cargo graph | LICENSE-THIRD-PARTY.md |

The native distribution also carries notices for [foonathan/memory v0.7-3](https://github.com/foonathan/memory/tree/v0.7-3) (Zlib), [Asio 1.32.0](https://github.com/chriskohlhoff/asio/tree/asio-1-32-0) (BSL-1.0), [TinyXML-2 10.0.0](https://github.com/leethomason/tinyxml2/tree/10.0.0) (Zlib), and [Fast DDS dependencies](https://github.com/eProsima/Fast-DDS/tree/v3.6.3/thirdparty) including Boost and PEGTL (BSL-1.0), FileWatch and OptionParser (MIT-style) and [nlohmann/json 3.11.3](https://github.com/nlohmann/json/blob/v3.11.3/LICENSE.MIT) (MIT). The JSON header's attribution accompanies its original license.

The source repository retains upstream texts under `licenses/`. Packaged binaries carry these notices in the installation or portable directory. Keep these materials together when redistributing the application.
