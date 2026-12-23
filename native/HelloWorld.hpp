#pragma once
#include <fastcdr/Cdr.h>
#include <fastcdr/FastBuffer.h>
#include <fastdds/dds/topic/TopicDataType.hpp>

struct HelloWorld {
    std::string message;
};

class LabPubSubType final : public eprosima::fastdds::dds::TopicDataType {
    using Payload = eprosima::fastdds::rtps::SerializedPayload_t;
    using Handle = eprosima::fastdds::rtps::InstanceHandle_t;
    using Representation = eprosima::fastdds::dds::DataRepresentationId_t;
public:
    LabPubSubType() {
        set_name("HelloWorld");
        max_serialized_type_size = 60000;
        is_compute_key_provided = false;
    }
    void* create_data() override { return new HelloWorld(); }
    void delete_data(void* data) override { delete static_cast<HelloWorld*>(data); }
    bool compute_key(Payload&, Handle&, bool) override { return false; }
    bool compute_key(const void*, Handle&, bool) override { return false; }
    uint32_t calculate_serialized_size(const void* data, Representation) override {
        return uint32_t(static_cast<const HelloWorld*>(data)->message.size() + 9);
    }
    bool serialize(const void* data, Payload& payload, Representation representation) override {
        using namespace eprosima::fastcdr;
        try {
            FastBuffer bytes(reinterpret_cast<char*>(payload.data), payload.max_size);
            Cdr stream(bytes, Cdr::LITTLE_ENDIANNESS, representation == Representation::XCDR_DATA_REPRESENTATION
                ? CdrVersion::XCDRv1 : CdrVersion::XCDRv2);
            stream.serialize_encapsulation();
            stream << static_cast<const HelloWorld*>(data)->message;
            payload.length = uint32_t(stream.get_serialized_data_length());
            payload.encapsulation = CDR_LE;
            return true;
        } catch (const std::exception& e) {
            report(std::string("LAB ERROR serialize: ") + e.what());
            return false;
        }
    }
    bool deserialize(Payload& payload, void* data) override {
        using namespace eprosima::fastcdr;
        try {
            FastBuffer bytes(reinterpret_cast<char*>(payload.data), payload.length);
            Cdr stream(bytes);
            stream.read_encapsulation();
            stream >> static_cast<HelloWorld*>(data)->message;
            payload.encapsulation = stream.endianness() == Cdr::LITTLE_ENDIANNESS ? CDR_LE : CDR_BE;
            return true;
        } catch (const std::exception& e) {
            report(std::string("LAB ERROR deserialize: ") + e.what());
            return false;
        }
    }
};
