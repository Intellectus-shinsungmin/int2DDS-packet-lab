#pragma once
using LabSample = ::HelloWorld;
#ifdef LAB_CYCLONE
static const auto lab_descriptor = &HelloWorld_desc;
#endif
static std::string describe_sample(const LabSample& value) {
    return "{\"message\": " + field(value.message) + "}";
}
