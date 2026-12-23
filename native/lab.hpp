#pragma once
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <iomanip>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>
#include <mutex>

using Bytes = std::vector<uint8_t>;

struct Session {
    bool tx, tcp;
    std::string level;
    int domain, meta, peer, port;
    // On Windows avoid competing TCP discovery connections. Only Sub listens.
    bool tcp_client() const { return tcp && tx; }
    bool tcp_server() const { return tcp && !tx; }
    Session(char** args) {
        tx = std::string(args[1]) == "tx";
        tcp = std::string(args[2]) == "tcp";
        domain = std::stoi(args[3]);
        level = args[4];
        if (level != "debug" && level != "info" && level != "warn" && level != "error")
            throw std::runtime_error("invalid log level");
        if (domain < 0 || domain > 99) throw std::runtime_error("invalid domain");
        meta = 7410 + 250 * domain + (tx ? 2 : 0);
        peer = meta + (tx ? -2 : 2);
        port = tcp ? meta : meta + 1;
    }
};

inline void report(const std::string& line) {
    static std::mutex lock;
    std::lock_guard<std::mutex> guard(lock);
    std::cout << line << std::endl;
}

inline void ready(const Session& s, const uint8_t* guid) {
    std::ostringstream out;
    out << "LAB READY " << std::hex << std::setfill('0');
    for (int i = 0; i < 16; ++i) out << std::setw(2) << int(guid[i]);
    out << std::dec << ' ' << (s.tcp ? 4 : 1) << ' ' << s.port;
    report(out.str());
}

inline int nibble(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    throw std::runtime_error("invalid HEX input");
}

inline std::string field(const std::string& text) {
    std::ostringstream out;
    out << '"';
    for (unsigned char ch : text) {
        if (ch < 32) out << "\\u00" << std::hex << std::setw(2) << std::setfill('0') << int(ch);
        else {
            if (ch == '"' || ch == '\\') out << '\\';
            out << char(ch);
        }
    }
    return out.str() + '"';
}

inline std::string field(const char* text) { return field(std::string(text ? text : "")); }
inline std::string field(char* text) { return field(static_cast<const char*>(text)); }
template<class T> std::string field(T value) {
    std::ostringstream out;
    out << std::boolalpha << std::setprecision(17) << value;
    return out.str();
}

template<class Poll, class Send> void commands(const Session& s, Poll poll, Send send) {
    std::string line;
    while (std::getline(std::cin, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        try {
            if (!s.tx) {
                if (line == "?") poll();
                continue;
            }
            if (line.empty() || line.size() > 120000 || line.size() % 2)
                throw std::runtime_error("invalid packet size");
            Bytes data(line.size()/2);
            for (size_t i = 0; i < data.size(); ++i)
                data[i] = nibble(line[2*i])*16 + nibble(line[2*i+1]);
            send(data);
            report("LAB SENT " + std::to_string(data.size()) + " bytes");
        } catch (const std::exception& e) {
            report(std::string("LAB ERROR ") + e.what());
        }
    }
}

void run(const Session&);
int main(int argc, char** argv) {
    if (argc != 5) return 2;
    try { run(Session(argv)); }
    catch (const std::exception& e) {
        report(std::string("LAB ERROR ") + e.what());
        return 1;
    }
}
