#include "lab.hpp"
#include <winsock2.h>
#include <ws2tcpip.h>
#include <dds/dds.h>
#include "Packet.h"
#include "schema.hpp"
#include <cerrno>
#include <system_error>

static int check(int result, const char* op) {
    if (result < 0) throw std::runtime_error(std::string(op) + ": " + dds_strretcode(result));
    return result;
}

struct Socket {
    using Handle = SOCKET;
    static constexpr Handle invalid = INVALID_SOCKET;
    Handle fd = invalid;
    ~Socket() { close_fd(); }
    void close_fd() {
        if (fd == invalid) return;
        closesocket(fd);
        fd = invalid;
    }
    void fail(const char* op) {
        int code = WSAGetLastError();
        close_fd();
        throw std::system_error(code, std::system_category(), op);
    }
    void send_packet(const Session& s, const Bytes& data) {
        Bytes frame;
        if (s.tcp) {
            if (data.size() < 20) throw std::runtime_error("TCP requires a 20-byte RTPS header");
            uint32_t length = static_cast<uint32_t>(data.size()) + 8;
            frame.assign(data.begin(), data.begin()+20);
            frame.insert(frame.end(), {0x81, 1, 4, 0, uint8_t(length), uint8_t(length >> 8), 0, 0});
            frame.insert(frame.end(), data.begin()+20, data.end());
        }
        if (fd == invalid) {
            fd = socket(AF_INET, s.tcp ? SOCK_STREAM : SOCK_DGRAM, 0);
            if (fd == invalid) fail("socket");
            DWORD timeout = 2000;
            if (setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<const char*>(&timeout), sizeof(timeout)))
                fail("setsockopt");
            sockaddr_in to{};
            to.sin_family = AF_INET;
            to.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
            to.sin_port = htons(s.peer + (s.tcp ? 0 : 1));
            if (connect(fd, reinterpret_cast<sockaddr*>(&to), sizeof(to))) fail("connect");
        }
        const auto& bytes = s.tcp ? frame : data;
        size_t sent = 0;
        while (sent < bytes.size()) {
            int n = send(fd, reinterpret_cast<const char*>(bytes.data()+sent), int(bytes.size()-sent), 0);
            if (n <= 0) fail("send");
            sent += n;
        }
    }
};

void run(const Session& s) {
    const char* verbosity = s.level == "debug" ? "fine" : s.level == "info" ? "info" :
                            s.level == "warn" ? "warning" : "severe";
    std::ostringstream xml;
    xml << "<CycloneDDS><Domain Id=\"any\"><General><Transport>" << (s.tcp ? "tcp" : "udp")
        << "</Transport><Interfaces><NetworkInterface address=\"127.0.0.1\"/></Interfaces>"
        << "<AllowMulticast>false</AllowMulticast></General>";
    if (s.tcp) xml << "<TCP><Port>" << (s.tcp_client() ? -1 : s.port) << "</Port></TCP>";
    xml << "<Discovery><ParticipantIndex>" << (s.tcp ? "none" : s.tx ? "1" : "0")
        << "</ParticipantIndex><Peers AddLocalhost=\"false\">";
    if (!s.tcp_server()) xml << "<Peer Address=\"127.0.0.1:" << s.peer << "\"/>";
    xml << "</Peers></Discovery>"
        << "<Tracing><Verbosity>" << verbosity
        << "</Verbosity><OutputFile>stderr</OutputFile></Tracing></Domain></CycloneDDS>";
    WSADATA wsa{};
    if (WSAStartup(MAKEWORD(2,2), &wsa)) throw std::runtime_error("WSAStartup failed");
    struct WinsockCleanup { ~WinsockCleanup() { WSACleanup(); } } winsock;
    auto domain = check(dds_create_domain(s.domain, xml.str().c_str()), "domain");
    struct DomainCleanup { dds_entity_t d; ~DomainCleanup() { dds_delete(d); } } domain_cleanup{domain};
    auto participant = check(dds_create_participant(s.domain, nullptr, nullptr), "participant");
    struct Cleanup { dds_entity_t p; ~Cleanup() { dds_delete(p); } } cleanup{participant};
    auto topic = check(dds_create_topic(participant, lab_descriptor, "PacketLab", nullptr, nullptr), "topic");
    auto qos = dds_create_qos();
    dds_qset_reliability(qos, DDS_RELIABILITY_BEST_EFFORT, DDS_MSECS(100));
    dds_qset_history(qos, DDS_HISTORY_KEEP_LAST, 64);
    auto ep = s.tx ? dds_create_writer(participant, topic, qos, nullptr)
                   : dds_create_reader(participant, topic, qos, nullptr);
    dds_delete_qos(qos);
    check(ep, "endpoint");
    dds_guid_t guid{};
    check(dds_get_guid(ep, &guid), "guid");
    ready(s, guid.v);
    Socket socket;
    commands(s, [&]() {
        int matches = check(dds_get_matched_publications(ep, nullptr, 0), "match");
        report("LAB MATCH " + std::to_string(matches));
        for (int i=0; i<64; ++i) {
            void* sample = nullptr;
            dds_sample_info_t info{};
            if (!check(dds_take(ep, &sample, &info, 1, 1), "dds_take")) break;
            if (info.valid_data) report("LAB SAMPLE " + describe_sample(*static_cast<LabSample*>(sample)));
            check(dds_return_loan(ep, &sample, 1), "return loan");
        }
    }, [&](const Bytes& bytes) { socket.send_packet(s, bytes); });
}
