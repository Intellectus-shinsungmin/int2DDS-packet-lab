# Third-party license packaging

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the component inventory. The root Apache license covers Packet Lab's own code. Each dependency retains its own terms.

## Release inputs

- Native versions and source archive digests are pinned in `native/sdk.ps1`. When changing a dependency, update the corresponding upstream texts under `licenses/` and the inventory. OptionParser's notice comes from the license block in optionparser.h. Packaging assembles DDS-LICENSES.txt from these texts independently of the compiled SDK cache.
- The repository includes the WebView2 1.0.2365.46 license and notice for reference. The installer and ZIP use the exact LICENSE.txt and NOTICE.txt from the selected WebView2 SDK.
- The Windows source packaging path runs cargo-about with `--locked --fail` on the generated worker Cargo.toml before the temporary int2DDS source tree is released. See `packaging/about.toml` and `packaging/about.hbs` for the target, license selection and template. The report includes build dependencies and procedural macros, and may include standard license text where the crate omits a license file. Review upstream notices when adding or updating dependencies.
- Packaging records the SHA-256 of packet_lab.exe in LICENSE-THIRD-PARTY.md. Keep that report with the worker for prebuilt packaging. The digest checks the pairing, not the provenance of an untrusted file. A user compiling a custom local worker must regenerate notices for that worker before redistribution.
- `packaging/payload.ps1` is the shared file list for both MSI and ZIP. The release workflow checks the notices and worker digest before publication.
