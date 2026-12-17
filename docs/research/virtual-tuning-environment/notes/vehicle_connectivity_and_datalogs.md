# Vehicle connectivity (OBD-II/CAN) and datalog ingestion for a browser-based digital twin

Research date: 2026-12-17. Scope: how ECU Lab (React/Vite, no backend) can "plug the car in" read-only, which hardware and browser APIs make that possible, what the protocols allow, which pro-tool log formats can be imported, and what a digital twin can identify from passive data.

Note on sourcing: 19 searches and fetches were done for this pass. Every item under "Cited Findings" has a link. Items flagged **[unverified background]** under "Inferences" are widely known in the tuning trade but were NOT confirmed against a source in this pass. The report writer should treat them as hypotheses or verify them before stating them as fact.

---

## 1. Protocols: which paths give fast logging, and which are needed to read a ROM

### Takeaway
Generic OBD-II (SAE J1979 Mode $01) is universal but slow: one PID is fetched per request/response round trip, and real-world rates are single-digit to low tens of PIDs per second. Fast logging and ROM reads both need manufacturer-specific UDS (ISO 14229) services. From MY2027, OBD itself moves onto UDS (J1979-2 "OBDonUDS"), so any new connectivity layer has to speak UDS over ISO-TP regardless.

### Cited Findings
- SAE J1979-2 (OBDonUDS) was published in April 2021. CARB allows it from the 2023 model year and makes it mandatory by MY2027 — [Softing / SAE International article, 2023](https://automotive.softing.com/fileadmin/sof-files/pdf/ae/articles/2023/SAE_International_Softing_Automotive_OBD_evolves_for_ICE_and_zero-emission_propulsion_Systems_23TOHE08.pdf); [CARB SAE J1979-2 Guidance](https://ww2.arb.ca.gov/sae-j1979-2-guidance)
- Heavy-duty manufacturers that use J1979 will move to J1979-2 from the 2027 engine model year. Some Volvo and Mack models moved early, from 2024. CARB's Clean Truck Check supports J1979-2 vehicles, and from October 2026 J1979-2 vehicles with deadlines of 1 January 2027 or later must pass OBD testing with certified tools — [CARB SAE J1979-2 Guidance](https://ww2.arb.ca.gov/sae-j1979-2-guidance)
- The current revision is J1979-2_202604 (April 2026), "E/E Diagnostic Test Modes: OBDonUDS" — [SAE Mobilus](https://saemobilus.sae.org/standards/j1979-2_202604-e-e-diagnostic-test-modes-obdonuds)
- Zero-emission vehicles use a sibling standard, SAE J1979-3 (ZEVonUDS) — [Softing blog: OBD in zero-emission vehicles](https://automotive.softing.com/service/automotive-blog/obd-in-zero-emission-vehicles.html)
- UDS service map (ISO 14229): ReadDataByIdentifier 0x22, ReadMemoryByAddress 0x23, SecurityAccess 0x27, ReadDataByPeriodicIdentifier 0x2A, DynamicallyDefineDataIdentifier 0x2C, RequestDownload 0x34 / RequestUpload 0x35 / TransferData 0x36 / RequestTransferExit 0x37 — [Wikipedia: Unified Diagnostic Services](https://www.wikipedia.org/wiki/Unified_Diagnostic_Services)
- 0x2C subfunctions: defineByIdentifier (0x01), defineByMemoryAddress (0x02), clearDynamicallyDefinedDataIdentifier (0x03). Periodic identifiers read with 0x2A have to be defined with 0x2C first — [pyudskit docs: Data Transmission Services](https://pyudskit.readthedocs.io/en/latest/services/data-transmission/); [Wikipedia UDS](https://www.wikipedia.org/wiki/Unified_Diagnostic_Services); [udsoncan source for DynamicallyDefineDataIdentifier](https://udsoncan.readthedocs.io/en/latest/_modules/udsoncan/services/DynamicallyDefineDataIdentifier.html)
- 0x2A's transmission mode byte selects slow, medium or fast (0x01–0x03) or stop (0x04). The standard sets no Hz values; the actual timing is ECU-specific — [pyudskit](https://pyudskit.readthedocs.io/en/latest/services/data-transmission/); [RF Wireless World UDS SID table](https://www.rfwireless-world.com/terminology/uds-sid-table)
- Vector's AUTOSAR DCM reference shows periodic reads and dynamic DIDs being cleared on a session or security state change. A logger built on 0x2C/0x2A therefore has to re-establish its definitions after any session drop — [Vector TechnicalReference Dcm](https://k155m1a55.github.io/website_Vector_BSW_RH850_FORD/docs/documentation/doc/TechnicalReferences/TechnicalReference_Dcm.pdf)
- HP Tuners VCM Scanner prefers **broadcast** channels (data the ECU already puts on the bus) because they add minimal processing load. Polled channels each have a configurable polling interval. One user reports that polled channels set to 5 Hz update roughly once a second in practice, while an unpolled channel runs at 5 Hz — [HP Tuners VCM Scanner User Guide](https://files.hptuners.com/help/VCMScannerUserGuide.pdf); [HP Tuners forum](https://forum.hptuners.com/showthread.php?p=507009)

### Inferences
- **Fastest to slowest logging paths [unverified background]:** (1) passive sniffing of broadcast CAN frames, which can be 10–100 Hz per signal on many cars and needs no requests at all, but needs a DBC (signal decode) per platform; (2) manufacturer DDLI/DMA logging via 0x2C defineByMemoryAddress plus 0x2A periodic, or vendor equivalents such as GM Mode $2C/$AA and the Subaru SSM and Mitsubishi MUT "direct memory" read-by-address used by RomRaider and EvoScan; (3) Mode $22 single DIDs; (4) generic Mode $01 PIDs. Hz figures for (1) and (2) were not sourced in this pass.
- **Reading a ROM needs** a programming or extended session (0x10), SecurityAccess seed-key (0x27), then either ReadMemoryByAddress 0x23 or RequestUpload 0x35 with TransferData 0x36. Many ECUs disable 0x23 and 0x35 on flash regions, which is why commercial tools use bootloader exploits or bench/boot modes (section 4).
- **Coverage gaps by bus [unverified background]:** KWP2000 (ISO 14230, K-line, 10.4 kbaud) on older European cars, DoIP (ISO 13400, UDS over Ethernet) on BMW F/G-series and newer VAG/GM, and CAN FD on newer GM (Global B / VIP) and Stellantis platforms. A CAN-only adapter cannot reach K-line or DoIP cars, and a classic-CAN adapter cannot reach CAN FD-only ECUs.

### Gaps
- No primary source with measured Hz for DDLI/DMA logging (for example HP Tuners on GM E38/E92, or MHD on BMW DME) was found. Vendors quote figures in forums and marketing, not in documents.
- ISO-TP (ISO 15765-2) throughput figures were not sourced: STmin, block size, and kB/s at 500 kbps. These set the ROM-read time, typically minutes for 1–4 MB.
- DoIP, KWP2000 and CAN FD specifics were not sourced in this pass.

---

## 2. Hardware: adapters, capabilities, prices, openness

### Takeaway
There are three tiers. (a) ELM327-type serial adapters are cheap and universal but slow: clones are poor, and STN-based OBDLink units are about 3x faster. (b) Raw CAN adapters such as CANable/candleLight and comma panda are cheap, open source and fast, but CAN-only. (c) SAE J2534 pass-through devices are the flash and pro-tool standard, but they are a Windows DLL API with no browser path. The long-standing low-cost J2534 device, the Tactrix OpenPort 2.0, is out of production as of 2026.

### Cited Findings
- **OBDLink MX+ (STN chip):** advertised at about 100 PIDs/s on PC and Android. OBDLink says it is up to 10x faster than competing wireless adapters on Android — [ScanTool OBDLink MX+](https://scantool.net/obdlink-mxp); [OBDLink MX+ vs BlueDriver (vendor test: BlueDriver at 5–10 samples/s)](https://www.obdlink.com/mxp/vs-bluedriver)
- OBDLink markets a 40 MIPS processor against the ELM327's 4 MIPS (vendor claim) — [OBDLink MX Wi-Fi page](https://www.obdlink.com/mxwf)
- Independent review: the MX+ was about 3x faster than a good Vgate adapter. The Vgate vLinker MS is said to give about 90% of the MX+'s performance at half the price — [iamcarhacker MX+ review](https://iamcarhacker.com/obdlink-mx-review/); [iamcarhacker vLinker MS review](https://iamcarhacker.com/vgate-vlinker-ms-owners-review/)
- Real-world OEM-PID rates on Bluetooth hosts: "lucky to get 30 OEM PIDs/sec" from an MX+, and 7–12 OEM PIDs/s is more common. USB is faster and BLE typically slower. Search attributes this to a RaceChrono forum discussion; the exact page was not confirmed — [RaceChrono forum](https://racechrono.com/forum/discussion/2531/possible-mistake-in-the-support-guide-for-obd-ii-adapters-obdlink-mx-and-obdlink-cx)
- Clone benchmark on the HP Tuners forum: a Vgate Bluetooth clone ran at about 4.8 Hz and a Wi-Fi "Clone ELM327" at about 2.3 Hz — [HP Tuners forum](https://www.hptuners.com/forum/showthread.php?p=430285)
- **Tactrix OpenPort 2.0 (J2534):** about $160 USD in 2025 before it was discontinued. It is no longer in production as of 2026, and a promised 3.0 has been "promised for over 12 months". It is used with EcuFlash and EvoScan. AliExpress clones cost about $30, and buyers are warned about clone quality. "Professional diagnostic interface tools" are put at $3,000+ — [HP Academy: Tactrix OpenPort 2.0 alternatives (2026)](https://www.hpacademy.com/technical-articles/tactrix-openport-2-0-alternatives/)
- OpenPort 2.0 J2534 support ships as a Windows DLL — [PV Tech ECU research listing](https://www.pvtech-ecu-research.com/tactrix-openport2-0/)
- **CANable 2.0 (Openlight Labs):** "An Open-Source USB to CAN Adapter". CAN 2.0A/B up to 1 Mbaud. CAN FD is beta, 2M/5M data rate, and only on slcan firmware. The **candleLight** (gs_usb) firmware enumerates as native SocketCAN on Linux and does not support FD on this board. Works with python-can and Cangaroo. The CANable Pro (2.5 kV isolation) is archived — [canable.io](https://canable.io/index.html)
- CANable clone pricing: about £18 for a Makerbase CANable 2.0 and $46–$80 for various CANable 2.0 / FD-capable clones (marketplace snapshots) — [OnBuy Makerbase CANable 2.0](https://www.onbuy.com/gb/p/makerbase-canable-20-usb-to-can-module-adapter-analyzer-canfd-slcan-socketcan-candlelight-klipper-v20-s~p222569392/); [Newegg listing](https://www.newegg.com/p/0J2-0788-00995)
- **comma.ai panda:** works as a CAN-to-USB adapter and with cabana. A *red panda* is needed for CAN FD cars — [panda.comma.ai](https://panda.comma.ai); [comma shop: panda](https://comma.ai/shop/panda)
- The panda firmware is open source (GitHub commaai/panda, with many community forks) — [RetroPilot/panda fork](https://github.com/RetroPilot/panda)
- ESP32-based open ELM327-compatible dongle firmware exists, with a web UI and Wi-Fi/BLE (EQM_OBDWEB on ESP32-WROVER) — [GitHub EQMOD/EQM_OBDWEB](https://github.com/EQMOD/EQM_OBDWEB)

### Inferences
- **[unverified background] OBDLink line-up:** MX+ (Bluetooth Classic, iOS MFi), CX (BLE), EX (USB, Ford-focused), SX (USB, entry-level). STN11xx/STN21xx/STN22xx chips add a large command set (STPX and others) and raw-CAN monitoring beyond the ELM327. Prices were roughly $80–$140 in 2024–2025 but were not checked in this pass.
- **[unverified background] Other J2534 devices:** Drew Tech / Opus IVS Mongoose Pro (GM/Ford/Toyota variants), Scanmatik 2 Pro, VXDIAG VCX Nano/SE, Bosch/Actia OEM VCIs. Kvaser Leaf and PEAK PCAN-USB are high-quality CAN interfaces, $250–$400+, with proprietary drivers but SocketCAN support on Linux. Macchina M2 (Arduino Due-based, open hardware, CAN/LIN/K-line/J1850) and A0 (ESP32-based, CAN, Wi-Fi/BLE, ships with RaceChrono-friendly firmware) are open-source projects. Prices not sourced.
- **Product implication:** recommend at most two "blessed" hardware tiers. (1) An STN-based OBDLink, or a good Vgate, for generic OBD/UDS reads over Web Serial or Web Bluetooth. (2) A gs_usb/slcan CAN adapter (CANable 2.0, Macchina A0) or a panda for raw CAN sniffing and fast UDS. Treat J2534 as "import files from your existing pro tool" rather than a live link.

### Gaps
- Verified 2026 prices for OBDLink MX+/EX/CX/SX, Mongoose Pro, Scanmatik, VCX, Kvaser, PEAK, Macchina M2/A0 and the panda were not obtained.
- The Macchina M2/A0 and Panda's current CAN FD capabilities were not verified.

---

## 3. Browser connectivity: Web Serial, WebUSB, WebHID, Web Bluetooth, and bridging J2534

### Takeaway
As of December 2026, a Chromium desktop browser (Chrome or Edge) can reach every adapter class except J2534. ELM/STN adapters work over Web Serial (USB or OS-paired Bluetooth Classic) or Web Bluetooth (BLE). CAN adapters work over Web Serial (slcan) or WebUSB (gs_usb or panda). Firefox desktop gained Web Serial in v151 (May 2026) but has no WebUSB or Web Bluetooth. Safari, and so every iOS browser, supports none of these APIs. J2534 is a Windows DLL with no official Linux API, so it needs a native companion process.

### Cited Findings
- **Web Serial:** Chrome, Edge and Opera since version 89. Chrome for Android reportedly began supporting it in Chrome 148 beta — [caniuse: Web Serial](https://caniuse.com/web-serial); [TestMu Web Serial page (vendor)](https://www.testmuai.com/web-technologies/web-serial/)
- **Firefox 151 for desktop ships Web Serial** (Mozilla Hacks, 21 May 2026). Sites see no ports until the user grants one through `navigator.serial.requestPort()`. Access is per-site and per-port, and sites cannot enumerate devices. Add-on gating, borrowed from Web MIDI, shows an explanation first. Enterprise policy `DefaultSerialGuardSetting` controls it, with Web Serial disabled by default in enterprise. The spec is still in the WICG, and Mozilla is proposing a WHATWG workstream. Mobile Firefox is not covered — [Mozilla Hacks: Web Serial support in Firefox](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/); [Mozilla blog with Adafruit](https://blog.mozilla.org/en/firefox/firefox-web-serial-adafruit/); [Hackster](https://www.hackster.io/news/mozilla-finally-adds-web-serial-support-to-firefox-starting-in-firefox-151-74ea75fdb9c6); [The Register on the Nightly phase, April 2026](https://theregister.com/2026/04/14/firefox_nightly_web_serial)
- Conflict: one third-party review claims stable Firefox 153 has no Web Serial, which contradicts Mozilla's own announcement. The Mozilla primary source is preferred. Caniuse's Firefox data had not been updated past 150 when checked — [caniuse: Web Serial](https://caniuse.com/web-serial)
- **WebUSB:** Chrome, Edge and Samsung Internet only. Firefox (through 152) and Safari (through iOS 26.5) are unsupported, and Mozilla and Apple hold negative or opposed standards positions. Listed as "limited availability", unlikely to become Baseline — [caniuse: WebUSB](https://caniuse.com/webusb); [Web Platform DX features explorer](https://web-platform-dx.github.io/web-features-explorer/features/webusb); [MDN WebUSB API](https://developer.mozilla.org/docs/Web/API/WebUSB_API)
- **WebHID:** desktop Chrome and Edge (since 89) and Opera 76+. Not in Firefox, Safari, or Chrome for Android 142 — [caniuse: WebHID](https://caniuse.com/webhid)
- **Web Bluetooth:** Chromium only. The WHATWG implementation status says Firefox and Safari have no plans to support it. Safari on iOS is unsupported through iOS 26.5 — [WHATWG Web Bluetooth implementation status](https://raw.githubusercontent.com/whatwg/bluetooth/main/implementation-status.md); [caniuse: Web Bluetooth](https://caniuse.com/web-bluetooth)
- Apple's WebKit position on Web Serial is opposed, citing fingerprinting — [summary of caniuse and press, via search](https://caniuse.com/wf-serial)
- **Existing browser OBD tools:** kierandrewett/obd is a Rust/egui OBD-II dashboard compiled to WASM that uses Web Serial to an ELM327 in Chrome/Edge — [GitHub kierandrewett/obd](https://github.com/kierandrewett/obd). Gnoke-OBD2 uses Web Serial and Web Bluetooth, and names request/response queueing as the main difficulty — [dev.to write-up](https://dev.to/edmundsparrow/bridging-the-gap-building-a-universal-web-interface-for-obd-ii-h9o). The OBD-II Diagnostic Suite offers Web Serial plus a no-hardware simulator — [shuvabratadey OBD-II suite](https://shuvabratadey.github.io/OBD-II/obd2_launcher.html). A Web Bluetooth BLE-dongle RPM gauge proof of concept also exists — [Medium: "You wouldn't download a car?"](https://medium.com/@witomir/you-wouldnt-download-a-car-dd95fbd47644). The `elm327` npm package supports serial, BLE and TCP in Node — [unpkg elm327 README](https://unpkg.com/elm327@1.0.5/README.md)
- **comma pandajs:** a JavaScript library for the panda. In browser mode it uses WebUSB with the browser's device picker; its Wi-Fi mode throws errors in the browser — [GitHub commaai/pandajs](https://github.com/commaai/pandajs); [npm @commaai/pandajs](https://npmjs.com/package/@commaai/pandajs)
- **Cabana:** the web version is deprecated in favour of the new native (Qt) cabana — [GitHub commaai/cabana](https://github.com/commaai/cabana); [openpilot wiki: Cabana](https://github.com/commaai/openpilot/wiki/Cabana)
- CANviz, a 2026 browser-based CAN visualizer for cheap USB CAN modules, reportedly does *not* use WebUSB: the browser talks to a local Python backend over HTTP/WebSocket. This comes from an author comment and is unverified — [Hackaday, 21 April 2026](https://hackaday.com/2026/04/21/can-bus-an/)
- **J2534 from a browser:** there is no official J2534 API on Linux. It is a Windows API: 32-bit, plus 64-bit since J2534-5 (2022). A J2534 façade over SocketCAN would differ significantly — [linux-can/can-utils issue #355](https://github.com/linux-can/can-utils/issues/355). The nearest existing bridges are `j2534-tcp` (virtual J2534 driver over TCP/IP), `cannelloni` (SocketCAN over Ethernet) and `canny` (CAN-over-IP gateway) — [awesome-canbus](https://github.com/iDoka/awesome-canbus)
- SocketCAN is designed to look like TCP/IP sockets, so a bridge opens a CAN_RAW (or ISO-TP) socket and forwards frames — [Linux kernel SocketCAN docs](https://docs.kernel.org/networking/can.html)

### Inferences
- **Recommended architecture (tiered):**
  1. **Zero-install path (Chromium desktop and Android):** Web Serial for ELM/STN over USB and OS-paired Bluetooth Classic, Web Bluetooth for BLE ELM adapters, and WebUSB for gs_usb/candleLight CAN adapters and the panda (pandajs is prior art). Feature-detect `navigator.serial`, `navigator.usb` and `navigator.bluetooth`.
  2. **Companion app path (J2534, PEAK/Kvaser, iOS, Safari, Firefox USB):** a small Tauri (Rust) or Go service bound to `localhost` that exposes a WebSocket API: open channel, ISO-TP request, subscribe to frames. On Windows it loads the vendor J2534 DLL. On Linux/macOS it uses SocketCAN or vendor SDKs. Pair it with an origin allowlist and a per-session token, so arbitrary websites cannot reach it.
  3. **File import path (always available):** import logs from HP Tuners, EFILive, Cobb and others (section 5). This is the path most pros will use first.
- iOS users can only connect through a native wrapper, or through Wi-Fi ELM adapters reached via a companion. **[unverified background]** Browsers cannot open raw TCP sockets, so Wi-Fi ELM327 (TCP port 35000) is unreachable from a pure web page.
- The ELM327 text protocol (AT commands, `ATSP`, `ATCAF`, `ATSH`) needs a strict single-in-flight command queue. Gnoke's write-up confirms this is the main pitfall.

### Gaps
- Whether Firefox 151's Web Serial exposes Bluetooth RFCOMM (SPP) ports the same way Chrome does was not confirmed.
- Chrome-for-Android Web Serial status (beta vs stable in 2026) rests on a single vendor page.
- There is no measured comparison of Web Serial vs native-driver latency for ELM adapters.

---

## 4. Reading ROMs via the port, and why ECU Lab should import rather than read or flash

### Takeaway
ROM reading is ECU-specific, security-gated (seed-key), sometimes possible only in boot or bench mode, and carries bricking and legal risk. A mature commercial ecosystem already handles it. ECU Lab should not read or flash. It should import the binaries and definition files those tools produce, and stay strictly read-only on the bus (identification plus logging).

### Cited Findings
- UDS read and transfer primitives used by flash tools: SecurityAccess 0x27, ReadMemoryByAddress 0x23, RequestUpload 0x35, TransferData 0x36 — [Wikipedia UDS](https://www.wikipedia.org/wiki/Unified_Diagnostic_Services)
- The open-source and low-cost ecosystem for OBD reads and flashes (Subaru, Mitsubishi and others) centres on the Tactrix OpenPort 2.0 with EcuFlash and EvoScan, plus RomRaider, EcuEdit, PCMFlash and HP Tuners. The OpenPort 2.0 is discontinued, and clones are a known risk for tuning interfaces — [HP Academy (2026)](https://www.hpacademy.com/technical-articles/tactrix-openport-2-0-alternatives/)
- **Legal and regulatory:** EPA states that aftermarket defeat devices and tampering are illegal under the Clean Air Act — [EPA: Aftermarket defeat devices and tampering](https://www.epa.gov/enforcement/aftermarket-defeat-devices-and-tampering-are-illegal-and-undermine-vehicle-emissions). The 2024 COBB settlement lets COBB sell tunes that CARB has determined do not raise emissions above allowed levels — [EPA: COBB Tuning Clean Air Act settlement](https://epa.gov/enforcement/cobb-tuning-products-llc-clean-air-act-settlement). EPA's National Enforcement and Compliance Initiatives no longer prioritise aftermarket defeat devices — [Yahoo Autos](https://autos.yahoo.com/emissions-defeat-devices-no-longer-230000961.html). DOJ said in January 2026 it will no longer pursue criminal charges for vehicle emission tampering — [DieselNet, 23 January 2026](https://dieselnet.com/news/2026/01doj.php). Civil settlements continued in early 2026 — [EPA enforcement](https://www.epa.gov/enforcement/epa-fact-sheet-re-aftermarket-defeat-devices-and-tampering). A House hearing on EPA enforcement against tuners was held on 16 September 2025 — [Congress.gov hearing document](https://www.congress.gov/119/meeting/house/118610/documents/HHRG-119-GO33-20250916-SD007.pdf)

### Inferences
- **[unverified background] How commercial tools read ECUs:** (a) OBD read via 0x27 plus 0x23/0x35, or via a custom bootloader uploaded to RAM (common on Bosch MED17 and older Denso, often through a vendor exploit); (b) bench mode, with direct power to the ECU and boot pins or debug interfaces such as Tricore BSL, BDM, JTAG or Nexus (KTAG, Flex, Autotuner, bFlash); (c) tool-locked tunes (HP Tuners credits and licensing, EFILive, Cobb "marrying" the Accessport to the car). Flash formats differ per tool: HPT `.hpt`, EFILive `.ctz`/`.coz`, raw `.bin` plus XDF/ECUFlash XML definitions.
- **Bricking risk** comes from interrupted writes, low voltage, wrong checksums and wrong calibration-to-hardware matches. A read-only product avoids nearly all of it. The remaining risk is bus load and diagnostic-session side effects (next item and section 7).
- Even a "read-only" diagnostic session can change ECU behaviour. Some ECUs disable features, or raise idle, in extended sessions, and DDLI definitions persist until cleared. A strict policy is needed: default session only, OBD services $01/$09/$03 plus 0x22 and periodic reads, and no 0x27, 0x2E, 0x31, 0x34–0x37, 0x3D or 0x11.
- **Legal positioning:** a simulator that never writes to the ECU sits outside "manufacture, sell or install a defeat device". The product should still avoid presenting emissions-system deletes (EGR, DPF, cat monitors) as features of the virtual tune.

### Gaps
- No primary technical sources were gathered on specific bootloader or seed-key schemes, or on Bosch/Continental boot modes. This was deliberately out of scope for a read-only product.
- The import formats of HP Tuners `.hpt`, EFILive, Cobb and others are proprietary and largely undocumented. Their openness was not verified here.

---

## 5. Datalog formats from pro tools

### Takeaway
Almost every pro tool has a proprietary native log format but can export CSV. Pro users already rely on CSV export and on MegaLogViewer HD as the de facto cross-tool viewer. MoTeC `.ld` is binary and undocumented, but well reverse-engineered, with open parsers including a Node one. ECU Lab should ship a CSV importer driven by a channel-name and unit mapping table, plus dedicated parsers for `.ld` and MegaLogViewer formats.

### Cited Findings
- **HP Tuners VCM Scanner:** native logs are `.hpl`. Export to CSV via Scan > Open Log File, then Scan > Export, which appends `.csv`. VCM Scanner can also open `.csv` files — [LS1Tech: converting .hpl to .csv](https://ls1tech.com/forums/pcm-diagnostics-tuning/765815-help-converting-files-hpl-csv.html); [HP Tuners help: Generating a Log File](https://www.hptuners.com/help/VCM-Scanner/Content/vcm_scanner/saving_a_log.htm)
- HPT CSV pitfalls: regional settings can write commas as decimal separators, and HPT's workaround is to switch the system to "." and re-export. There was an alignment bug, since fixed, when a channel had no data points. Each channel has its own polling interval, so channels are sampled at different rates — [HP Tuners VCM Scanner changelog](https://docs.hptuners.com/VCM_Scanner/01_Introduction/Vcm_Scanner_Changelog/); [HP Tuners VCM Scanner User Guide](https://files.hptuners.com/help/VCMScannerUserGuide.pdf)
- HPT MPVI2, 2+ and 3 interfaces support standalone (laptop-free) data logging — [HP Tuners help: standalone logging](https://www.hptuners.com/help/VCM-Scanner/Content/vcm_scanner/stand_alone_data_logging_mpvi2.htm)
- Pros import VCM Scanner logs into MegaLogViewer HD (MLVHD) for analysis — [HP Academy forum: VCM Scanner import into MLVHD](https://www.hpacademy.com/forum/general-tuning-discussion/show/vcm-scanner-import-into-mlvhd)
- **MoTeC `.ld`:** MoTeC does not publish the format ("we do not give out our ld file format", MoTeC forum, 2009) — [MoTeC forum](https://forum.motec.com.au/viewtopic.php?p=2241). Open reverse-engineered parsers exist in Python ([gotzl/ldparser](https://github.com/gotzl/ldparser), [j-antunes/ldparser](https://github.com/j-antunes/ldparser)), Go (ld-cli), Node/JS ([@rflafla/motec-ld-reader](https://app.unpkg.com/@rflafla/motec-ld-reader@1.0.1/files/README.md)) and Rust ([motec-i2 crate](https://lib.rs/crates/motec-i2)). Some M1-series ECU logs (`.ld` plus `.ldx`) break the gotzl parser — [ldparser issue #19](https://github.com/gotzl/ldparser/issues/19). A writer exists too: sim-telemetry-to-MoTeC conversion — [GeekyDeaks/sim-to-motec](https://github.com/GeekyDeaks/sim-to-motec)
- A general multi-format track-data analysis tool (racer-coder/TrackDataAnalysis) also reads several logger formats — [GitHub racer-coder/TrackDataAnalysis](https://github.com/racer-coder/TrackDataAnalysis)

### Inferences
- **[unverified background] Formats to support, and their openness:**
  - MegaLogViewer: `.msl` (tab-delimited text, open) and `.mlg` (binary, documented by EFI Analytics).
  - EFILive: `.efi` native, CSV export.
  - Cobb Accessport: CSV directly on the device, with columns like "Engine Speed (RPM)" and "Boost (psi)".
  - EcuTek: CSV and `.etl`.
  - Hondata: `.kal`/`.kdl` for KPro and FlashPro, CSV export.
  - BMW MHD and bootmod3: CSV.
  - VCDS: CSV (measuring blocks).
  - ME7Logger: CSV.
  - Haltech NSP: `.hlgzip`, CSV export.
  - Link G4X/G5 PCLink: `.llg`, CSV export.
  - AEM Infinity: `.dlv` (AEMdata), CSV export.
  - Dynojet WinPEP / Power Core: `.drf` run files, CSV export.
  - Mustang Dynamometer: PowerDyne logs, CSV.
  - Dragy: CSV/GPX export.
- **[unverified background] Canonical channel set and units for a digital twin:** RPM; MAP (kPa abs); boost (kPa or psi gauge, with a baro reference); MAF (g/s); IAT and ECT (°C); TPS / pedal (%); commanded vs measured lambda or AFR, with the stoich basis declared; STFT/LTFT per bank (%); spark advance (° BTDC); knock retard per cylinder (°); injector pulse width (ms) and duty (%); fuel rail pressure; wastegate duty (%) and target vs actual boost; intake and exhaust cam angle (VVT, °); vehicle speed; gear; calculated load; ethanol content.
- The importer should store a per-tool header-alias table (for example "Engine RPM", "RPM", "Engine Speed" mapped to `rpm`), detect units from header suffixes, handle comma decimals, and resample to a common timebase, because channels are asynchronously polled as the HPT polling-interval finding shows.

### Gaps
- No primary documentation was retrieved for MegaLogViewer's `.msl`/`.mlg` specs, EFILive `.efi`, Cobb CSV, EcuTek, Hondata, MHD/bootmod3, ME7Logger, Haltech, Link, AEM, Dynojet or Mustang file formats, or Dragy exports. The search for MegaLogViewer formats returned nothing useful. A second pass on EFI Analytics docs and each vendor's help pages is advisable.
- HPT CSV header layout and sample timing could not be confirmed from documentation.

---

## 6. What a digital twin can identify from passive data, and test procedures

### Takeaway
The data identify the airflow and VE surface (MAF/MAP/RPM/IAT), fuelling errors and injector scaling (trims vs commanded lambda), and road-load and torque (acceleration in one gear, with mass and gearing). Road-load identification has a strong literature: SAE J2263 coast-down, NREL Bayesian estimation from in-use data, and RLS/EKF mass and grade estimation. A key caveat is identifiability: mass cannot be separated from grade unless the vehicle accelerates in ways that differ from pure gravitational acceleration.

### Cited Findings
- Road-load parameters are most commonly estimated by coast-down (SAE J2263). NREL instead estimates mass, CdA and rolling resistance from data logged in normal operation, using a Bayesian method — [NREL report 67699](https://nrel.gov/docs/fy17osti/67699.pdf); [SAE 2017-01-0528](https://saemobilus.sae.org/content/2017-01-0528); [OSTI record](https://www.osti.gov/biblio/1351941-bayesian-parameter-estimation-heavy-duty-vehicles)
- An SAE 2025 paper (2025-24-0114) estimates vehicle mass from a longitudinal dynamics model. It was validated first on known-mass vehicles **using OBD data**, then extended to heavy-duty vehicles via J1939 — [SAE 2025-24-0114](https://saemobilus.sae.org/papers/identification-vehicle-mass-via-experimental-data-analysis-real-driving-conditions-board-advanced-mobility-technologies-applications-2025-24-0114)
- Kidambi et al. (SAE 2014-01-0111) compare recursive least squares with multiple forgetting factors, an EKF, and a dynamic grade observer for mass and grade estimation — [Penn State LSVR PDF](https://lsvr.psu.edu/files/2020/08/Kidambi_methods_vehicle_mass_road_grade_estimation.pdf)
- Fisher identifiability analysis: mass is "almost impossible to estimate" unless the control input makes the vehicle accelerate differently from pure gravitational acceleration — [arXiv 2011.01918](https://arxiv.org/pdf/2011.01918)
- "Twin-in-the-loop" observers estimate vehicle state and parameters jointly using a simulator as the twin — [arXiv 2309.01461](https://arxiv.org/pdf/2309.01461)
- In coast-down practice, 40 CFR 1066.310 adds 56.7 kg to the measured vehicle mass for each tyre in road contact, to account for rotational inertia — [40 CFR 1066.310 (Cornell LII)](https://www.law.cornell.edu/cfr/text/40/1066.310)
- MathWorks has a worked example fitting drag coefficients to coast-down data — [MathWorks: Estimate vehicle drag coefficients by coast-down testing](https://de.mathworks.com/help/sldo/ug/estimate-vehicle-drag-coefficients-by-coast-down-testing.html)

### Inferences
- **Identification modules for ECU Lab, from what each log can support:**
  1. **Airflow / VE map:** VE(RPM, MAP) = ṁ_air·R·T_IAT·2 / (ρ-term · V_d · RPM/60 · MAP). This needs MAF (g/s), or a speed-density estimate corrected by trims plus wideband lambda. Fitting steady cells needs a load-bearing dyno (steady-state cell sweep), or many transient cells filtered by dMAP/dt ≈ 0.
  2. **Fuelling and injectors:** fuel error = (λ_meas/λ_cmd)·(1+STFT+LTFT). Residuals vs pulse width expose injector offset (dead time) against battery voltage and slope errors. The ECT/IAT dependence of trims flags thermal compensation errors.
  3. **Torque and power from a WOT pull in one gear (usually 3rd or 4th, to keep wheelspin and aero terms modest):** F = m_eff·a + F_roll + ½ρC_dA·v². T_engine = F·r_tyre / (gear·final·η). m_eff includes rotating inertia (the 56.7 kg per tyre convention is a starting point). C_dA and C_rr come from a coast-down in neutral (two directions, flat road, per J2263) or a fitted prior. Speed from wheel speed or GPS (Dragy) should be cross-checked against RPM/gear to get the tyre radius.
  4. **Knock behaviour:** distribution of knock retard vs RPM/load/IAT/ethanol shows where the tune is knock-limited (MBT vs borderline). It can calibrate a knock-margin model, as a probabilistic threshold rather than a deterministic one.
  5. **Boost control dynamics:** step responses of WGDC → boost give a first- or second-order plant plus delay. Target-vs-actual error identifies the PID gains in use.
  6. **Thermal:** IAT rise per pull (intercooler effectiveness and heat soak), and ECT/oil temperature dynamics.
- **Recommended tuner procedures for the "capture" wizard:** (a) idle and steady cruise baseline (trims); (b) 2–3 WOT pulls in the same gear from about 2000 rpm to redline, with cool-down between them; (c) a coast-down from about 110 to 30 km/h in neutral, both directions; (d) on a load-bearing dyno, a steady-state RPM×load cell sweep; (e) boost step tests at a fixed RPM on the dyno. Record ambient pressure and temperature. Mass comes from a scale or a user entry, not estimated freely, given the identifiability result.

### Gaps
- No paper was found that specifically identifies engine VE or injector characteristics from OBD-II logs; the literature found covers road load and mass. Tuner-practice sources (HP Academy, EFI Analytics VE Analyze) were not retrieved in this pass.
- Achievable accuracy of OBD-based torque estimates vs a chassis dyno was not quantified by any source found.

---

## 7. Safety, read-only guarantees, and privacy

### Takeaway
Read-only safety has to be enforced in software: a service allowlist at the transport layer, the default diagnostic session, and rate limits on bus load. The product also needs to discourage logging while driving on public roads (dyno or track workflows, passenger operation, or standalone loggers), and to treat VIN and GPS as personal data.

### Cited Findings
- Browser device APIs are permission-gated per site and per device, and Firefox adds an explanatory gate and enterprise policy control — [Mozilla Hacks](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/). Apple and Mozilla's opposition to WebUSB and Web Bluetooth rests on security and fingerprinting concerns — [Web Platform DX](https://web-platform-dx.github.io/web-features-explorer/features/webusb); [caniuse Web Serial](https://caniuse.com/wf-serial)
- Pro tools support standalone logging (HPT MPVI2/2+/3), which allows capture without a laptop or phone in the driver's view — [HP Tuners help](https://www.hptuners.com/help/VCM-Scanner/Content/vcm_scanner/stand_alone_data_logging_mpvi2.htm)
- Broadcast or passive channels impose minimal load, as opposed to polled requests — [HP Tuners VCM Scanner guide](https://files.hptuners.com/help/VCMScannerUserGuide.pdf)
- Diagnostic-session or state changes clear dynamic DIDs and periodic schedules on AUTOSAR stacks, so session handling has side effects on the ECU — [Vector DCM reference](https://k155m1a55.github.io/website_Vector_BSW_RH850_FORD/docs/documentation/doc/TechnicalReferences/TechnicalReference_Dcm.pdf)

### Inferences
- **Read-only design:**
  - A hard-coded allowlist in the transport layer that refuses any frame whose first payload byte is not an allowed service. Allowed: OBD $01, $02, $03, $07, $09 and $0A (and the J1979-2 0x22/0x19 equivalents), plus UDS 0x22, 0x2A, 0x3E (tester present) and 0x10 default-session only. 0x2C would be optional and off by default.
  - Adapter "monitor" or listen-only modes for passive sniffing; for ELM/STN that means `ATMA`/`STMA`.
  - A maximum request rate, and no TX at all in "sniff" mode.
  - A visible "no write capability" statement, plus an auditable open-source transport module.
- **Driving safety:** an in-app warning and acknowledgement; encourage dyno, track or passenger-operated capture; recommend standalone loggers; a "pull wizard" that arms on a throttle trigger, so there is no screen interaction while driving.
- **Privacy:** VIN, CALID/CVN and GPS traces are identifying. Keep them local-first (IndexedDB or the File System Access API), offer VIN hashing or redaction when sharing logs, and strip GPS by default on export.

### Gaps
- No regulatory guidance was found on the use of diagnostic tools while driving, or on privacy law covering VIN and GPS for this use (GDPR/CCPA treatment of VIN). A legal review is recommended.
- No data was found on bus-load or interference incidents caused by aggressive OBD polling. This is commonly discussed anecdotally, but no source was retrieved.
