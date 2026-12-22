pub mod packet_lab {
    use crate::domain::domain_participant::DomainParticipant;
    use crate::rtps::common::locator::Locator;
    use crate::rtps::transport::plugin::{SendTarget, TransportPlugin};
    use std::{io, sync::Arc};

    pub struct Endpoint(Arc<dyn TransportPlugin>);

    impl Endpoint {
        pub fn new(participant: &DomainParticipant) -> io::Result<Self> {
            let bridge =
                participant.get_dcps_bridge().map_err(|e| io::Error::other(format!("{e:?}")))?;
            Ok(Self(
                bridge
                    .as_ref()
                    .ok_or_else(|| io::Error::other("participant closed"))?
                    .lab_transport(),
            ))
        }

        pub fn destination(&self) -> io::Result<(i32, u32)> {
            self.0
                .advertised_default_unicast_locators()
                .first()
                .map(|loc| (loc.kind(), loc.port()))
                .ok_or_else(|| io::Error::other("no advertised user locator"))
        }

        pub fn send_local(&self, port: u16, bytes: &[u8]) -> io::Result<()> {
            let (kind, _) = self.destination()?;
            let mut address = [0; 16];
            address[12..].copy_from_slice(&[127, 0, 0, 1]);
            self.0.send(bytes, &SendTarget::UserData(&Locator::new(kind, port.into(), address)))
        }
    }
}
