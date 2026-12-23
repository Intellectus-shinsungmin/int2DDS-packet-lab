use super::{Packet, TYPE_NAME};
use int2dds::{
    common::{
        env::{set_console_log_level, set_log_type},
        log::{LogLevel, LogType},
    },
    domain::{domain_participant_factory::DomainParticipantFactory, qos::DomainParticipantQos},
    infrastructure::{qos_policy::ReliabilityQosPolicyKind, status::StatusMask},
    packet_lab::Endpoint,
    publication::qos::{DataWriterQos, PUBLISHER_QOS_DEFAULT},
    subscription::{
        data_reader::DataReader,
        data_reader_listener::DataReaderListener,
        qos::{DataReaderQos, SUBSCRIBER_QOS_DEFAULT},
        sample_info::{InstanceStateKind, SampleStateKind, ViewStateKind},
    },
    topic::qos::TOPIC_QOS_DEFAULT,
};
use std::{
    io::{self, BufRead},
    sync::Arc,
};

struct Listener;
impl DataReaderListener for Listener {
    type Foo = Packet;
    fn on_data_available(&self, reader: &DataReader<Packet>) {
        match reader.take(
            1,
            &[SampleStateKind::ANY_SAMPLE_STATE],
            &[ViewStateKind::ANY_VIEW_STATE],
            &[InstanceStateKind::ANY_INSTANCE_STATE],
        ) {
            Ok(samples) => {
                for sample in samples.iter() {
                    match sample.data() {
                        Ok(value) => {
                            println!("LAB SAMPLE {value:?}")
                        }
                        Err(error) => println!("LAB ERROR {error:?}"),
                    }
                }
            }
            Err(error) => println!("LAB ERROR {error:?}"),
        }
    }
}

pub fn run() {
    let args: Vec<_> = std::env::args().collect();
    let tx = args[1] == "tx";
    let mode = &args[2];
    let domain: i32 = args[3].parse().unwrap();
    assert!(matches!(mode.as_str(), "udp" | "tcp") && (0..=99).contains(&domain));
    set_log_type(LogType::Console);
    set_console_log_level(match args[4].as_str() {
        "debug" => LogLevel::Debug,
        "info" => LogLevel::Info,
        "warn" => LogLevel::Warn,
        "error" => LogLevel::Error,
        _ => panic!("invalid log level"),
    });
    let mut qos = DomainParticipantQos::default();
    let id = i32::from(tx);
    let base = 7410 + 250 * domain;
    qos.property.add_property("int2dds.transport", mode.as_str(), false);
    qos.property.add_property("int2dds.participant_id", id.to_string(), false);
    qos.property.add_property(
        "int2dds.initial_peers",
        format!("127.0.0.1:{}", base + 2 * (1 - id)),
        false,
    );
    if mode == "tcp" {
        qos.property.add_property(
            "int2dds.transport.TCPv4.bind_port",
            (base + 2 * id).to_string(),
            false,
        );
    } else {
        qos.property.add_property("int2dds.initial_peers.multicast", "false", false);
    }
    let factory = DomainParticipantFactory::get_instance();
    let participant = factory.create_participant(domain, qos, None, StatusMask::default()).unwrap();
    {
        let endpoint = Endpoint::new(&participant).unwrap();
        let topic = participant
            .create_topic::<Packet>(
                "PacketLab",
                TYPE_NAME,
                TOPIC_QOS_DEFAULT,
                None,
                StatusMask::default(),
            )
            .unwrap();
        let (kind, port) = endpoint.destination().unwrap();
        let ready = |guid: [u8; 16]| {
            let hex: String = guid.iter().map(|b| format!("{b:02x}")).collect();
            println!("LAB READY {hex} {kind} {port}");
        };
        if tx {
            let publisher = participant
                .create_publisher(PUBLISHER_QOS_DEFAULT, None, StatusMask::default())
                .unwrap();
            let mut writer_qos = DataWriterQos::default();
            writer_qos.reliability.kind = ReliabilityQosPolicyKind::BestEffort;
            let writer = publisher
                .create_datawriter::<Packet>(&topic, writer_qos, None, StatusMask::default())
                .unwrap();
            ready(writer.guid().to_bytes());
            for line in io::stdin().lock().lines().map_while(Result::ok) {
                let Ok((port, bytes)) = serde_json::from_str::<(u16, Vec<u8>)>(&line) else {
                    continue;
                };
                match endpoint.send_local(port, &bytes) {
                    Ok(()) => println!("LAB SENT {} bytes", bytes.len()),
                    Err(e) => println!("LAB ERROR {e}"),
                }
            }
        } else {
            let subscriber = participant
                .create_subscriber(SUBSCRIBER_QOS_DEFAULT, None, StatusMask::default())
                .unwrap();
            let reader = subscriber
                .create_datareader::<Packet>(
                    &topic,
                    DataReaderQos::default(),
                    Some(Arc::new(Listener)),
                    StatusMask::default(),
                )
                .unwrap();
            ready(reader.guid().to_bytes());
            for _ in io::stdin().lock().lines().map_while(Result::ok) {
                println!(
                    "LAB MATCH {}",
                    reader.get_subscription_matched_status().unwrap().current_count()
                );
            }
        }
    }
    participant.delete_contained_entities().unwrap();
    factory.delete_participant(participant).unwrap();
}
