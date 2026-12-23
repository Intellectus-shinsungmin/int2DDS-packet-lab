#include "lab.hpp"
#include <fastdds/dds/domain/DomainParticipantFactory.hpp>
#include <fastdds/dds/domain/DomainParticipant.hpp>
#include <fastdds/dds/publisher/Publisher.hpp>
#include <fastdds/dds/publisher/DataWriter.hpp>
#include <fastdds/dds/subscriber/Subscriber.hpp>
#include <fastdds/dds/subscriber/DataReader.hpp>
#include <fastdds/dds/topic/TypeSupport.hpp>
#include <fastdds/dds/log/Log.hpp>
#include <fastdds/rtps/transport/ChainingTransport.hpp>
#include <fastdds/rtps/transport/TransportReceiverInterface.hpp>
#include <fastdds/rtps/transport/SenderResource.hpp>
#include <fastdds/rtps/transport/UDPv4TransportDescriptor.hpp>
#include <fastdds/rtps/transport/TCPv4TransportDescriptor.hpp>
#include <fastdds/utils/IPLocator.hpp>
#include "HelloWorld.hpp"
#include "schema.hpp"

using namespace eprosima::fastdds::dds;
using namespace eprosima::fastdds::rtps;

struct Transmission {
    std::mutex mutex;
    Bytes pending;
    bool sent = false;
    int peer;
    bool log_rx;
};

static bool user_data(const uint8_t* bytes, size_t size) {
    if (size < 20 || std::memcmp(bytes, "RTPS", 4)) return false;
    for (size_t pos = 20; pos + 4 <= size;) {
        auto p = bytes + pos;
        size_t length = (p[1] & 1) ? p[2] + 256*p[3] : p[3] + 256*p[2];
        if ((p[0] == 0x15 || p[0] == 0x16) && pos + 16 <= size)
            return (p[15] & 0xc0) == 0;
        if (!length && p[0] != 9 && p[0] != 1) break;
        pos += 4 + length;
    }
    return false;
}

struct LabTransport : ChainingTransport {
    Transmission& tx;
    explicit LabTransport(const ChainingTransportDescriptor& desc, Transmission& state)
        : ChainingTransport(desc), tx(state) {}

    TransportDescriptorInterface* get_configuration() override {
        return low_level_transport_->get_configuration();
    }

    bool send(SenderResource* sender, const std::vector<NetworkBuffer>& buffers, uint32_t total,
              LocatorsIterator* first, LocatorsIterator* last,
              const std::chrono::steady_clock::time_point& timeout) override {
        Bytes message;
        message.reserve(total);
        for (const auto& buffer : buffers) {
            auto p = static_cast<const uint8_t*>(buffer.buffer);
            if (buffer.size) message.insert(message.end(), p, p + buffer.size);
        }
        if (!user_data(message.data(), message.size()))
            return sender->send(buffers, total, first, last, timeout);
        std::lock_guard<std::mutex> guard(tx.mutex);
        if (tx.pending.empty() || tx.sent || *first == *last) return false;
        const auto& remote = **first;
        if (IPLocator::toIPv4string(remote) != "127.0.0.1") return false;
        if (remote.kind == LOCATOR_KIND_TCPv4 ? IPLocator::getPhysicalPort(remote) != tx.peer
                                             : remote.port != uint32_t(tx.peer + 1)) return false;
        std::vector<Locator> target{remote};
        Locators begin(target.cbegin()), end(target.cend());
        const auto size = static_cast<uint32_t>(tx.pending.size());
        tx.sent = sender->send({NetworkBuffer(tx.pending.data(), size)}, size, &begin, &end, timeout);
        return tx.sent;
    }

    void receive(TransportReceiverInterface* next, const octet* data, uint32_t size,
                 const Locator_t& local, const Locator_t& remote) override {
        if (tx.log_rx && user_data(data, size)) report("RTPS RX " + std::to_string(size) + " bytes");
        next->OnDataReceived(data, size, local, remote);
    }
};

struct LabDescriptor : ChainingTransportDescriptor {
    Transmission& tx;
    LabDescriptor(std::shared_ptr<TransportDescriptorInterface> transport, Transmission& state)
        : ChainingTransportDescriptor(transport), tx(state) {}
    TransportInterface* create_transport() const override { return new LabTransport(*this, tx); }
};

static Locator_t locator(bool tcp, int port, int logical) {
    Locator_t loc;
    loc.kind = tcp ? LOCATOR_KIND_TCPv4 : LOCATOR_KIND_UDPv4;
    IPLocator::setIPv4(loc, "127.0.0.1");
    if (tcp) {
        IPLocator::setPhysicalPort(loc, port);
        IPLocator::setLogicalPort(loc, logical);
    } else loc.port = logical;
    return loc;
}

template<class T> static T* required(T* p, const char* name) {
    if (!p) throw std::runtime_error(std::string("create ") + name + " failed");
    return p;
}

void run(const Session& s) {
    Log::SetVerbosity(s.level == "error" ? Log::Kind::Error :
                      s.level == "warn" ? Log::Kind::Warning : Log::Kind::Info);
    Transmission tx;
    tx.peer = s.peer;
    tx.log_rx = s.level == "info" || s.level == "debug";
    DomainParticipantQos q;
    q.transport().use_builtin_transports = false;
    std::shared_ptr<SocketTransportDescriptor> transport;
    if (s.tcp) {
        auto tcp = std::make_shared<TCPv4TransportDescriptor>();
        if (!s.tcp_client()) tcp->add_listener_port(s.meta);
        transport = tcp;
    } else transport = std::make_shared<UDPv4TransportDescriptor>();
    transport->interface_allowlist.emplace_back("127.0.0.1");
    q.transport().user_transports.push_back(std::make_shared<LabDescriptor>(transport, tx));
    auto& wire = q.wire_protocol();
    wire.builtin.metatrafficUnicastLocatorList.push_back(locator(s.tcp, s.tcp_client() ? 0 : s.meta, s.meta));
    wire.default_unicast_locator_list.push_back(locator(s.tcp, s.tcp_client() ? 0 : s.meta, s.meta + 1));
    if (!s.tcp_server()) wire.builtin.initialPeersList.push_back(locator(s.tcp, s.peer, s.peer));

    auto factory = DomainParticipantFactory::get_instance();
    TypeSupport type(new LabPubSubType());
    auto participant = required(factory->create_participant(s.domain, q), "participant");
    struct Cleanup {
        DomainParticipant* p;
        ~Cleanup() {
            p->delete_contained_entities();
            DomainParticipantFactory::get_instance()->delete_participant(p);
        }
    } cleanup{participant};
    if (type.register_type(participant) != RETCODE_OK) throw std::runtime_error("register type failed");
    auto topic = required(participant->create_topic("PacketLab", type.get_type_name(), TOPIC_QOS_DEFAULT), "topic");
    DataWriter* writer = nullptr;
    DataReader* reader = nullptr;
    if (s.tx) {
        auto pub = required(participant->create_publisher(PUBLISHER_QOS_DEFAULT), "publisher");
        DataWriterQos w;
        w.reliability().kind = BEST_EFFORT_RELIABILITY_QOS;
        w.durability().kind = VOLATILE_DURABILITY_QOS;
        w.publish_mode().kind = SYNCHRONOUS_PUBLISH_MODE;
        w.data_sharing().off();
        writer = required(pub->create_datawriter(topic, w), "writer");
    } else {
        auto sub = required(participant->create_subscriber(SUBSCRIBER_QOS_DEFAULT), "subscriber");
        DataReaderQos r;
        r.reliability().kind = BEST_EFFORT_RELIABILITY_QOS;
        r.history().depth = 64;
        r.data_sharing().off();
        reader = required(sub->create_datareader(topic, r), "reader");
    }
    const auto& id = s.tx ? writer->guid() : reader->guid();
    uint8_t guid[16];
    std::memcpy(guid, id.guidPrefix.value, 12);
    std::memcpy(guid+12, id.entityId.value, 4);
    ready(s, guid);
    commands(s, [&]() {
        SubscriptionMatchedStatus status;
        if (reader->get_subscription_matched_status(status) != RETCODE_OK)
            throw std::runtime_error("get_subscription_matched_status failed");
        report("LAB MATCH " + std::to_string(status.current_count));
        LabSample value;
        SampleInfo info;
        for (int i=0; i<64; ++i) {
            auto rc = reader->take_next_sample(&value, &info);
            if (rc == RETCODE_NO_DATA) break;
            if (rc != RETCODE_OK) throw std::runtime_error("take_next_sample " + std::to_string(rc));
            if (info.valid_data) report("LAB SAMPLE " + describe_sample(value));
        }
    }, [&](const Bytes& data) {
        {
            std::lock_guard<std::mutex> guard(tx.mutex);
            tx.pending = data;
            tx.sent = false;
        }
        LabSample trigger{};
        auto rc = writer->write(&trigger);
        std::lock_guard<std::mutex> guard(tx.mutex);
        tx.pending.clear();
        if (rc != RETCODE_OK || !tx.sent)
            throw std::runtime_error("transport send failed; check matching and loopback channel");
    });
}
