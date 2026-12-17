# Browser and Thin-Companion ECU Flashing: Feasibility for a DIY "Plug a Cheap OBD-II Cable into a Laptop" Workflow (as of December 2026)

Scope: the WRITE side only — putting a modified calibration or firmware onto a vehicle ECU. Live-data reading, the browser hardware APIs in general and datalog formats are covered in `vehicle_connectivity_and_datalogs.md`. Research budget was about 20 tool calls, so several platforms (ME7, Honda, BMW, Ford, Mazda, Toyota) are under-sourced and flagged in Gaps rather than asserted.

Bottom line, stated up front: **"one standard OBD-II cable + a web page + any car" is not achievable.** Writing is feasible today only on (1) open standalone ECUs (Speeduino, rusEFI, MegaSquirt), which are trivially reachable over USB serial, and (2) a set of older or well-reverse-engineered OEM platforms, each needing a *specific* interface (rarely a plain ELM327), a platform-specific open flasher, and usually a security-access algorithm, a checksum fix and sometimes an RSA bypass exploit. Most 2020+ OEM ECUs need a commercial send-in or bench unlock, or are not tunable at all by a small independent tool.

## 1. What "a standard OBD-II cable" means, and which hardware can actually write

### Takeaway
A generic ELM327 is a diagnostic translator, not a flash tool. Reliable flashing uses a J2534 pass-through (Tactrix OpenPort 2.0, Macchina A0 with BridgeLEG, OBDX/AllPro class devices for GM VPW), a raw CAN interface (SocketCAN/slcan), or a "dumb" K-line FTDI cable for old K-line ECUs. The cheapest *reliable* hardware is platform-specific: a K-line cable for 1990s–mid-2000s Nissan/Subaru/ME7, a Macchina A0 or genuine OpenPort for VW Simos, an OBDX/AllPro-class device for GM P01/P59.

### Cited Findings
- The ELM327 is "designed to act as a bridge between these On-Board Diagnostics (OBD) ports and a standard RS232 interface" — a protocol translator — [ELM327 datasheet (scantool.net)](https://www.scantool.net/scantool/downloads/103/elm327dsh.pdf); [ELM327DS (elektroda mirror)](https://files.elektroda.pl/326237,elm327ds.html).
- UDS reprogramming uses SecurityAccess $27, RequestDownload $34, TransferData $36, RequestTransferExit $37; ISO-TP Flow Control frames (Block Size, STmin) govern transfer speed, so the adapter must handle flow control correctly for sustained block transfers — [RAMN UDS tutorial](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html); [RAMN ISO-TP tutorial](https://ramn.readthedocs.io/en/latest/userguide/isotp_tutorial.html).
- The STN11xx family (OBDLink's ELM327-compatible chip) is "based on a 16-bit processor core" and offers "more features and better performance than any other ELM327 compatible IC"; its "secure bootloader" updates the adapter's own firmware, not the vehicle's — [STN11xx datasheet (Parallax mirror)](https://forums.parallax.com/uploads/attachments/47054/82051.pdf).
- VW_Flash (Simos18) officially supports: Macchina A0 running BridgeLEG firmware (J2534), Tactrix OpenPort 2.0 (genuine), and SocketCAN on Linux (including MCP2517 Raspberry Pi HATs and slcan adapters). Other J2534 devices must support the STMIN_TX IOCTL and "clones have mixed results". ELM adapters are not listed — [bri3d/VW_Flash README](https://github.com/bri3d/VW_Flash); [VW_Flash Windows doc](https://github.com/bri3d/VW_Flash/blob/master/docs/windows.md) (Macchina A0 clone build instructions: AMAleg).
- PCM Hammer (GM) supports ELM-based, AVT and J2534 devices. Speed differs hugely: OBDLink devices can take about 30 minutes to read a 512 KB P01, OBDX devices are much faster, and AllPro devices are reported faster than OBDLink — [PCM Hammer GitHub](https://github.com/PcmHammer/PcmHammer); [PCM Hammer FAQ](https://pcmhammer.github.io/users/faq); [LS1Tech PCM Hammer thread](https://ls1tech.com/forums/pcm-diagnostics-tuning/1892142-inexpensive-opensource-flashing-read-100-working-20.html?nojs=1) (anecdotal forum speed reports).
- nisprog (Nissan) examples use a "dumb" K-line interface on a serial port (`dumbopts 0x48`), ISO 14230 fast init; kernel comms default to 62500 bps — [nisprog USING.txt](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt).
- The Tactrix OpenPort 2.0 has been discontinued; a "Washinglee" clone is documented working with EcuFlash/RomRaider on 32-bit ECUs but does not support older 16-bit K-line ECUs — [HP Academy, EcuFlash download](https://www.hpacademy.com/blog/download-ecuflash/); [HP Academy, What cars work with EcuFlash](https://www.hpacademy.com/blog/what-cars-work-with-ecuflash/).
- Community index of open and closed J2534 resources for diagnostics/reprogramming — [jakka351/OpenJ2534](https://GitHub.com/jakka351/OpenJ2534).

### Inferences
- "Standard OBD2 cable" in the owners' sense (a $10–30 ELM327 USB/Bluetooth dongle) is the wrong hardware for flashing on almost every OEM platform. PCM Hammer is the one mature open flasher that tolerates ELM-family devices, and even there OBDLink/ELM-class speeds (~30 min for a 512 KB read) make writes long and fragile.
- The product should define a short "certified interface" list per platform rather than promise "any cable". Candidate list from the sources: Macchina A0 (Simos/VW, CAN), genuine OpenPort 2.0 or tested clones (Subaru/Mitsubishi/VW), OBDX/AllPro (GM VPW), FTDI dumb K-line cable (Nissan/Subaru pre-CAN, ME7-era), any USB-serial for standalone ECUs.
- For a browser, the reachable classes are: USB-CDC/serial devices (Web Serial: ELM/STN, FTDI K-line, slcan CANable, Macchina A0 in serial mode, standalone ECUs) and vendor-class USB (WebUSB: candleLight/gs_usb, panda). J2534 DLL devices (OpenPort, most pro pass-throughs) are not reachable without a native companion — consistent with the other researcher's finding.

### Gaps
- Current street prices (Dec 2026) for Macchina A0, OBDX Pro, OBDLink EX/SX/MX+, CANable 2.0, comma panda were not retrieved. Background knowledge (unverified this session): CANable ~US$35–60, Macchina A0 ~US$60–100, OBDLink EX ~US$60, OpenPort 2.0 ~US$170 when it was sold.
- Whether OBDLink EX/MX+ STN firmware exposes enough raw-CAN control (STPX / STN raw ISO-TP) to run a UDS $34/$36 flash at acceptable speed was not confirmed by a source; no open flasher found that relies on it except PCM Hammer (VPW).
- comma panda and candleLight are not listed as supported by any OEM flasher found except via SocketCAN on Linux (VW_Flash); no source on panda-based flashing in a browser.

## 2. Open-source and community flashers, platform by platform

### Takeaway
Mature, working open flashers exist for: VW/Audi Simos18.1/6/10 + DQ250/DQ381 DSG + Haldex Gen5 (VW_Flash), GM P01/P59/P04/P05/P08/P10/P11/P12 (PCM Hammer), Nissan SH7055/SH7058 K-line (nisprog/npkern), Subaru/Mitsubishi Denso and Mitsubishi H8/SH/M32R (EcuFlash, closed-source freeware tied to OpenPort), pre-CAN Subaru SH705x (FastECU on nisprog kernels), ME7 (NefMoto, open source), and all open standalones. None of the OEM flashers runs in a browser today; all are desktop (Python, C, C#/.NET, wxPython).

### Cited Findings

**VW/Audi (Continental Simos) — bri3d VW_Flash**
- Supports Simos18.1/6 and Simos18.10 (MQB) with full custom reflashing; Temic DQ250-MQB and Bosch DQ381-MQB DSG; Gen 5 Haldex4Motion; other Simos ECUs only "if RSA validation has already been disabled"; Simos12 ODX extraction — [VW_Flash README](https://github.com/bri3d/VW_Flash).
- Protocol: ISO-TP/UDS (ISO 15765), also KWP2000 tagged. The tool fixes Application Software and Calibration checksums, corrects ECM2→ECM3 monitoring checksums for CAL, and handles "AUDI LZSS" compression and "AUDI AES" encryption (DSG has its own scheme). SecurityAccess uses the SA2 algorithm, which executes bytecode from the ODX flash container (separate sa2-seed-key project) — [VW_Flash README](https://github.com/bri3d/VW_Flash).
- RSA bypass: an ASW patch moves execution into an in-RAM CBOOT with signature checks disabled ("Sample Mode"); that CBOOT writes security keys/OK flags for another CBOOT, which SBOOT promotes, yielding a persistent trust-chain bypass on Simos18.1. Unlock patches exist for project IDs SC8 (Simos18.1/6) and SCG (Simos18.10) — [VW_Flash README / docs](https://github.com/bri3d/VW_Flash).
- Hardwear.io USA 2024 "Secrets of Simos18": two chains, one in CBOOT ("Write Without Erase" RSA bypass) and one in SBOOT; RSA-2048 block signatures are "still not defeated" for the block format itself (the bypass avoids rather than breaks RSA); 18.4 uses FlexRay — [Hardwear.io slides](https://hardwear.io/usa-2024/presentation/secrets-of-simos18.pdf).
- Bench/recovery tooling: Simos18_SBOOT (interrupt boot into the SBOOT command processor, seed/key + PWM access, arbitrary flash read; SBOOT checks a CRC before RSA) and TC1791_CAN_BSL (HWCFG straps put the Tricore boot ROM into CAN bootstrap-loader mode; "twister" extracts boot passwords) — [bri3d/simos18_sboot](https://github.com/bri3d/simos18_sboot); [bri3d/TC1791_CAN_BSL](https://redirect.github.com/bri3d/TC1791_CAN_BSL); TC1796/Simos 8.5 fork — [fastboatster/TC1796_CAN_BSL](https://github.com/fastboatster/TC1796_CAN_BSL).
- Front-end: wxPython desktop GUI with prebuilt Windows releases; no web or Android front-end in the README — [VW_Flash README](https://github.com/bri3d/VW_Flash). A Rust port (mqb-flash-rs) reports Simos18 reflashing tested and calls itself incomplete — [mqb-flash-rs (ecosyste.ms)](https://awesome.ecosyste.ms/projects/github.com%2Fbri3d%2Fmqb-flash-rs).
- Commercial analogue: EcuTek "PhoneFlash" for VW AG carries its own programming warnings — [EcuTek VW AG PhoneFlash warnings](https://ecutek.atlassian.net/wiki/x/E4A6Y).

**GM — PCM Hammer**
- Free, open-source GM flash tool (read, write, datalog) for P01, P04, P05 (VPW), P08, P10, P11, P12, P59; it is a flasher, not a calibration editor. P01 is 512 KB, P59 1 MB; core vehicles roughly 1999–2007 V8 — [PCM Hammer GitHub](https://github.com/PcmHammer/PcmHammer); [HP Academy, What is PCM Hammer](https://www.hpacademy.com/blog/what-is-pcm-hammer/).
- Method: uploads a small kernel to RAM and reads/writes through it (project docs on adding PCMs) — [PCM Hammer, Supporting new PCMs](https://pcmhammer.github.io/devs/supporting-new-pcms); [PCM Hammer dev notes](https://pcmhammer.github.io/misc/notes).
- Historic caveat: early P59 writes required checking for an AMD vs Intel flash chip (later fixed) — [Corvette Forum PCM Hammer thread](https://www.corvetteforum.com/forums/c5-scan-and-tune/4205357-pcm-hammer-2.html) (older forum info). P10/P12 support added later — [GMTNation](https://gmtnation.com/forums/threads/newest-version-of-pcm-hammer-free-p10-p12-and-the-p12-2mb-pcms-now-supported.22898/).

**Nissan — nisprog / npkern (fenugrec)**
- GPL-3.0 "Nissan ECU reflashing tool" — [fenugrec/nisprog](https://github.com/fenugrec/nisprog).
- Targets SH7055 (512 KB) and SH7058 (1 MB); K-line ISO 14230 fast init, tester 0xFC → ECU 0x10; `gk` guesses SecurityAccess keys; `runkernel` uploads npkern to RAM; `flrom` reflashes selectively per erase block; `flverif` compares. Warnings: "If you don't pay attention you can brick your ECU!" and "DO NOT POWER OFF THE ECU if you suspect there were flash errors"; recovery is reconnecting to the still-running kernel at 62500 bps. Checksum fixing not covered — [nisprog USING.txt](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt).

**Subaru / Mitsubishi — EcuFlash, RomRaider, FastECU**
- EcuFlash is Tactrix's free software used with OpenPort 2.0; covers "basically any Mitsubishi ECU based on a H8, SH-2, or M32r processor" and many Subaru Denso ECUs — [HP Academy, What cars work with EcuFlash](https://www.hpacademy.com/blog/what-cars-work-with-ecuflash/); [Tactrix](https://tactrix.com/); [HP Academy EcuFlash webinar](https://www.hpacademy.com/previous-webinars/247-introduction-to-ecuflash?vvst=1160).
- RomRaider is an open-source editor/logger used alongside EcuFlash — [HP Academy, What is RomRaider](https://www.hpacademy.com/blog/what-is-romraider/).
- FastECU (MiikaS) is a GUI built on nisprog kernels; for Subaru it supports only SH7055S/SH7058 ECUs that don't use CAN; "will not work for CAN-only vehicles (~2007 onwards)" — [RomRaider forum](https://mailserver.romraider.com/forum/viewtopic.php?p=165956); [LegacyGT FastECU thread](https://www.legacygt.com/topic/137536-fastecu-for-oem-new-tuningloggingflashing-software-in-development/).

**Bosch ME7 (VAG 1998–2006-ish) — NefMoto**
- NefMoto's flasher is open-source on GitHub — [NefMoto/NefMotoOpenSource](https://github.com/NefMoto/NefMotoOpenSource); [wiki](https://github.com/NefMoto/NefMotoOpenSource/wiki).

**BMW (MSD80/81)**
- Community SBOOT work exists for MSD80/81 (N54), with the caveat that SBOOT alone does not read/write flash — the bootloader must provide that — [SpoolStreet MSD80/81 SBOOT](https://www.spoolstreet.com/threads/msd80-81-sboot.9260).

**Open standalone ECUs (Speeduino, rusEFI)**
- Speeduino: SpeedyLoader is the recommended cross-platform firmware loader (Arduino Mega 2560 / Teensy); downloads precompiled firmware, the INI and optionally a base tune for TunerStudio; latest release found v1.7.0 (2025-04-10) — [SpeedyLoader (Gitea mirror)](https://gitea.interbiznw.com/speeduino/SpeedyLoader/src/tag/v1.7.0); [Speeduino Installing Firmware](https://gitea.interbiznw.com/speeduino/wiki.js/src/branch/master/Installing_Firmware.md). Community tunes under CC BY-NC 4.0 — [noisymime/Tunes](https://github.com/noisymime/Tunes).
- rusEFI tune upload exists via its console GUI/CLI (2020-era post) — [rusEFI forum](https://rusefi.com/forum/viewtopic.php?p=37058); connectivity overview — [rusEFI wiki Connectivity](https://github.com/rusefi/rusefi/wiki/Connectivity).

### Inferences
- Portability to the browser, per tool:
  - **Speeduino/rusEFI/MegaSquirt**: tune writes use the TunerStudio serial protocol over USB-CDC → directly reachable with Web Serial; firmware upload to an ATmega2560 (STK500v2/avrdude) or STM32 (DFU) is also browser-reachable (Web Serial / WebUSB DFU), as general browser avrdude/ST-Link tools prove — [ESP32-Bit-Pirate web tools](https://geo-tp.github.io/ESP32-Bit-Pirate/web-tools/); [Hackaday: browser hardware tools](https://hackaday.io/page/399938-web-browser-hardware-tools-alternative-putty-pulseview-flashrom-avrdude-esptool-st-link-and-more). Highest feasibility, lowest risk.
  - **PCM Hammer**: C#/.NET, ELM/serial-capable → protocol logic could be reimplemented in TypeScript over Web Serial for ELM/OBDX/AllPro; J2534 path stays native. Licence of PCM Hammer should be checked before porting (not retrieved).
  - **nisprog/npkern**: C, GPL-3.0, dumb K-line over FTDI → portable to Web Serial in principle, but K-line 5-baud/fast-init needs precise break timing that the Web Serial `setSignals`/`break` API may not deliver reliably; npkern kernel blobs are GPL (any shipped port must be GPL-compatible).
  - **VW_Flash**: Python (udsoncan, python-can); Macchina A0/BridgeLEG is serial-over-USB so a Web Serial transport is conceivable; SocketCAN and J2534 paths are native. Could plausibly run via Pyodide/WASM plus a JS transport, but that is unproven. Licence not confirmed in this session.
  - **EcuFlash**: closed-source Windows freeware bound to OpenPort J2534 → must stay native; ECU Lab should export a bin + XML definition for it, not reimplement.

### Gaps
- Ford/Mazda open flashers, Hondata alternatives (e.g., open Honda K-series/Keihin tools), BMW "bmw-flash"/MSD80 open flashers, Toyota: not researched in this session for budget reasons. Background knowledge (unverified): Honda OBD1 chipping and OBD2 Keihin K-series via open tools exist; MSD80/81 N54 has community flash tools; Ford's open ecosystem is thin.
- Licences of VW_Flash, PCM Hammer, NefMoto open source and FastECU were not confirmed.
- DQ250 support appears in the bri3d README fetched directly but not in one search summary of a fork; treated as supported per primary source.

## 3. Security barriers on modern ECUs

### Takeaway
From roughly 2017–2020 onward, most OEM ECUs combine SecurityAccess seed/key with RSA-signed flash blocks, secure boot and hardware security modules; by 2020+ many are only tunable after a commercial bench/boot-mode or send-in unlock (HP Tuners Global B, Bosch MG1/MD1 boot-glitch tools), and VW's SFD/SFD2 adds a server-token gate. Realistically, a small independent tool can only flash new cars that are already unlocked by someone else, or the few platforms with public exploits (Simos18).

### Cited Findings
- GM Global B: HP Tuners' E99 service (2020+ GM incl. C8 Corvette) is a one-time send-in upgrade, US$1,499.99 plus 8 credits; the owner must physically remove the ECM and ship it; each controller is unlocked and licensed individually — [HP Tuners E99 ECM Service](https://www.hptuners.com/product/gm-e99-ecm-service-global-b/); [Autoevolution](https://www.autoevolution.com/news/c8-corvette-ecu-cracked-hp-tuners-gm-e99-ecm-service-costs-149999-216824.html). The E90 truck/SUV ECM (support added Aug 2023) likewise requires send-in for all controllers — [HP Tuners E90 announcement](https://www.hptuners.com/?p=979138).
- Bosch MG1/MD1: post-2020 units have "a heavily locked bootloader that closes the traditional Bench Mode exploit" and use CSM and Secure Boot (vendor blog); later Aurix TC298/TC299 units need boot-mode unlocking that bypasses seed-key verification — [Abrites: Bosch MG1/MD1 myths and legends](https://abrites.com/blog/bosch-mg1-md1-ecus-mysteries-myths-and-legends); [ameblo vendor page](https://ameblo.jp/car-method/entry-12974724781.html) (vendor claim).
- Magic Motorsport FLEX "Boot Glitch" unlocking for MDG1 units, support for MG1CS049 and MD1CS089 added mid-2026, "after that you can bench work"; AutoTuner MG1CS202/203 workflow is mail-in then bench — [OBDII365 MMS Flex update (June 2026)](https://blog.obdii365.com/2026/06/29/mms-flex-update-bosch-mdg1-ecu-boot-unlocking/); [Viezu](https://viezu.com/blog/magic-motorsport-flex-boot-glitch-free-mdg1-ecu-unlock-video-guide/); [AutoTuner MG1CS202/203](https://www.autotuner.com/blogs/news/bosch-mg1cs202-mg1cs203); [AutoTuner MD1CS004](https://www.autotuner.com/blogs/news/vag-bosch-md1cs004-md1cs104). Mercedes/BMW MG1 unlock by Weistec — [Weistec](https://www.weistec.com/media-events-press/weistec-engineering-now-unlocks-and-tunes-mercedes-and-bmw-bosch-mg1-ecus/).
- VW SFD (Protection of Vehicle Diagnostics) replaces Login/SecurityAccess for protected functions and is tied to UNECE R155/R156 cybersecurity — [Ross-Tech wiki: SFD](https://wiki.ross-tech.com/wiki/index.php/SFD). Forum claim that SFD2 units cannot be unlocked by third parties without VW database access — [SeatCupra forum](https://www.seatcupra.net/forums/threads/how-to-identify-if-your-car-is-impacted-by-sfd2.476035/post-5097258) (forum, unverified).
- Simos18 RSA-2048 block signatures are not broken; the open bypass relies on a CBOOT logic flaw and a persistent SBOOT trust-chain patch — [Hardwear.io Simos18 slides](https://hardwear.io/usa-2024/presentation/secrets-of-simos18.pdf); [VW_Flash](https://github.com/bri3d/VW_Flash).
- Euro 7 (Reg. (EU) 2024/1257) makes anti-tampering, security and cybersecurity a type-approval subject; Implementing Reg. (EU) 2025/1706 sets test requirements and prohibits manipulation devices/strategies; manufacturers must prevent emissions-critical functions being bypassed through software — [EUR-Lex 2024/1257](https://eur-lex.europa.eu/eli/reg/2024/1257); [EUR-Lex 2025/1706](https://eur-lex.europa.eu/eli/reg_impl/2025/1706/oj); [NCC Group commentary](https://www.nccgroup.com/media/h1xako3k/euro-7-antitampering-and-the-expanding-cybe_.pdf).

### Inferences
- The industry trend (UN R155/R156, Euro 7 anti-tampering, GM VIP/Global B, Bosch Aurix HSM) means OBD-only flashing by a new independent tool will cover a shrinking share of new cars. ECU Lab should not plan its business on flashing 2020+ cars itself.
- Where a commercial unlock exists (HP Tuners, EcuTek, bFlash, AutoTuner, MMS), the realistic ECU Lab role is: build and validate the calibration in simulation, then export a bin (or tool-specific format) for the commercial tool to write.

### Gaps
- Ford (2020+ "secure" PCMs), Toyota/Denso 2018+, BMW F/G (MG1/MEVD17 bench unlock), Stellantis (SGW, send-in PCM swaps): no primary sources retrieved. The HP Tuners locked-module help page now redirects to docs.hptuners.com and could not be read.
- Specific SecurityAccess algorithm details for each platform not retrieved (intentionally; not needed for feasibility).

## 4. Flash process risks, bricking and recovery

### Takeaway
Flash failures are recoverable only if the ECU's bootloader survives (most UDS ECUs keep a protected boot block and reboot into programming mode) or a bench/boot-mode path exists. Open tools document the risk loudly; the product must enforce backup, voltage checks and no-interrupt rules.

### Cited Findings
- nisprog: "If you don't pay attention you can brick your ECU!"; do not power off the ECU after suspected flash errors; recovery is re-attaching to the running RAM kernel; `flverif` verifies after write; stopping the kernel resets the ECU and can clear learned values — [nisprog USING.txt](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt).
- VW_Flash asks for `flash.log`, `flash_details.log`, `udsoncan.log` for troubleshooting; its bench toolchain (TC1791 CAN BSL, SBOOT) provides an out-of-band recovery path on Simos18 — [VW_Flash](https://github.com/bri3d/VW_Flash); [TC1791_CAN_BSL](https://redirect.github.com/bri3d/TC1791_CAN_BSL).
- Dealer reflash routinely overwrites a tune (NHTSA TSB language that flashing "may automatically overwrite the 'tuned' program") — [NHTSA TSB MC-10169135](https://static.nhtsa.gov/odi/tsbs/2019/MC-10169135-0001.pdf).
- Slow interfaces lengthen exposure: ~30 min to read a 512 KB GM P01 with OBDLink-class devices — [PCM Hammer FAQ](https://pcmhammer.github.io/users/faq).

### Inferences
- Mandatory guardrails for any write path: full read-back backup stored off-device before any write; verify-after-write (CRC/compare); battery voltage gate (read via adapter `ATRV`/STN voltage, require a charger/maintainer; commonly >12.5 V is used as a floor — unverified number); ignition-on/engine-off check (RPM = 0, vehicle speed = 0); disable sleep/USB power-saving; never-close-tab warning (browser tab throttling and accidental navigation are new failure modes a native tool doesn't have); resumable flash via the ECU's bootloader where the platform allows it.
- A bricked ECU's cost ranges from a bench recovery (if boot mode reachable) to a replacement ECU plus immobiliser/VIN coding at a dealer — which a DIY user may not be able to do. This is a product-liability exposure, not only a UX issue.

### Gaps
- Exact voltage specs, OEM programming-time budgets and published bricking statistics for each platform were not found.
- How commercial tools (HP Tuners, COBB AccessPort, EcuTek) implement recovery flashing was not sourced.

## 5. Is a fully browser-based flasher realistic?

### Takeaway
Yes for open standalone ECUs and plausibly for a small set of serial-reachable OEM paths (ELM/OBDX GM VPW, Macchina A0 CAN, FTDI K-line), but no browser-based OEM ECU flasher was found in production. J2534 hardware needs a native companion. Chromium-only (and Firefox 151 for Web Serial only) limits reach.

### Cited Findings
- Firefox shipped Web Serial in version 151 (2026); Safari has none — [Mozilla Hacks: Web Serial in Firefox](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/).
- Browser-based hardware programmers (avrdude, esptool, ST-Link, flashrom equivalents) already exist and run over Web Serial/WebUSB — [ESP32-Bit-Pirate web tools](https://geo-tp.github.io/ESP32-Bit-Pirate/web-tools/); [Hackaday](https://hackaday.io/page/399938-web-browser-hardware-tools-alternative-putty-pulseview-flashrom-avrdude-esptool-st-link-and-more).
- A vendor ECU-adjacent browser firmware updater uses Web Serial, with port selection through the browser picker — [ZAutomotive field notes](https://zpu.zautomotive.com/blogs/post.php?id=1).
- No source found showing rusEFI's or Speeduino's own tools as browser apps; both are desktop (rusEFI console, SpeedyLoader) — [rusEFI forum](https://rusefi.com/forum/viewtopic.php?p=37058); [SpeedyLoader](https://gitea.interbiznw.com/speeduino/SpeedyLoader/src/tag/v1.7.0).
- No web or Android front-end exists in VW_Flash — [VW_Flash](https://github.com/bri3d/VW_Flash).

### Inferences
- Timing: UDS over ISO-TP is tolerant if the *adapter* handles flow control and STmin in its own firmware (Macchina A0/BridgeLEG, OBDX, STN). It is fragile if the browser must pace individual CAN frames (slcan/CANable over Web Serial), because JavaScript event-loop jitter and background-tab throttling can break STmin/N_Cr timeouts. Design rule: always push ISO-TP segmentation into adapter firmware; keep the browser at the UDS-message level; send TesterPresent ($3E) from the adapter if possible.
- K-line kernels at 62500 bps need non-standard baud rates and exact inter-byte timing; FTDI chips support custom baud, but Web Serial's support for arbitrary baud rates is driver-dependent — needs testing.
- Practical architecture: browser app does all editing, simulation, checksum computation and file preparation (pure TypeScript/WASM); writes go through either (a) Web Serial directly for a short allowlist of serial-capable adapters, or (b) a small signed native companion (localhost WebSocket bridge) for J2534/SocketCAN devices. Option (b) also solves Safari/iOS and the tab-throttling risk.

### Gaps
- No measured data found on Web Serial latency/jitter for CAN/ISO-TP flashing.
- Did not verify whether any web front-end wraps VW_Flash (e.g., community projects) as of Dec 2026.

## 6. Legal and regulatory: writing to emissions-certified road vehicles (US/EU, 2025–2026)

### Takeaway
In the US, writing a tune that alters emissions controls on a road vehicle remains a civil Clean Air Act violation even though DOJ stopped criminal prosecution in January 2026; EPA's 2024 COBB decree shows the template: only CARB-EO-covered products may be sold for street use, delete features must be removed. In the EU, Euro 7 and 2018/858 make anti-tampering a type-approval obligation. A tool that writes arbitrary maps to road cars is a regulatory target; guardrails are mandatory.

### Cited Findings
- EPA/DOJ COBB settlement (announced 16 Sept 2024, W.D. Texas): $2,914,000 civil penalty; COBB must stop making/selling defeat devices, remove delete features from software, destroy violating inventory, end support/warranty on violating products, notify buyers, revise marketing, run CAA training; it may continue selling products covered by a CARB Executive Order showing they do not raise emissions; >81,000 tuners plus 8,400 exhaust parts (EPA figures vary, one release says 90,000+ devices since 2015) — [EPA COBB settlement page](https://epa.gov/enforcement/cobb-tuning-products-llc-clean-air-act-settlement); [EPA press release](https://epa.gov/newsreleases/united-states-reaches-agreement-cobb-tuning-products-clean-air-act-violations); [DOJ archive release](https://www.justice.gov/archives/opa/pr/united-states-reaches-agreement-cobb-tuning-products-clean-air-act-violations); [consent decree PDF](https://www.justice.gov/enrd/media/1368286/dl).
- January 2026 DOJ policy (Deputy AG Todd Blanche memo) halted criminal investigations/prosecutions of emissions tampering; civil enforcement by EPA and states continues; civil penalties cited at $45,268 per tampered engine and $4,527 per defeat-device sale/event — [E&E News](https://www.eenews.net/articles/doj-ends-criminal-prosecutions-of-vehicle-emissions-defeat-devices); [Heavy Duty Trucking](https://www.truckinginfo.com/news/justice-department-pulls-back-on-criminal-prosecution-of-diesel-emissions-delete); [Fleet Maintenance](https://www.fleetmaintenance.com/equipment/emissions-and-efficiency/news/55352642/doj-wont-pursue-jail-time-for-diesel-deleting-civil-penalty-risk-to-remain); [Carscoops](https://www.carscoops.com/2026/01/justice-department-drops-criminal-cases-targeting-diesel-emissions-tampering/).
- EU: Regulation (EU) 2018/858 is the type-approval framework; Euro 7 (2024/1257) and Implementing Reg. 2025/1706 add anti-tampering/cybersecurity requirements and prohibit manipulation devices — [EUR-Lex 2018/858](https://eur-lex.europa.eu/eli/reg/2018/858); [EUR-Lex 2024/1257](https://eur-lex.europa.eu/eli/reg/2024/1257); [EUR-Lex 2025/1706](https://eur-lex.europa.eu/eli/reg_impl/2025/1706/oj). TNO notes an internet market of tampering devices/services including ECU flashing — [TNO tampering report 2023](https://publications.tno.nl/publication/34642141/1OSE7o/vermeulen-2023-tampering.pdf).

### Inferences
- Product guardrails ECU Lab should adopt for any write feature, mirroring the COBB decree: (1) never offer DPF/EGR/SCR/cat/O2-monitor "delete" or disable functions, and lock emissions-related tables/monitor flags from editing on road-vehicle profiles; (2) separate "competition/off-road only" mode with explicit attestation, and do not market it for street use; (3) a platform allowlist (only ECUs with validated definitions, checksums and recovery path); (4) pursue CARB EO only for specific fixed street maps if ever selling street tunes; (5) keep audit logs; (6) standalone ECUs on race cars are the lowest-risk write target.
- Because DOJ's change is a policy, not a statute change, and civil penalties per sale apply to the *tool seller*, the company's exposure is primarily civil liability for distributing a tool/tune that defeats emissions controls.

### Gaps
- CARB EO database entries for specific tuning tools not retrieved; process/cost of obtaining an EO not sourced.
- Exact article numbers for EU anti-tampering in 2018/858 not confirmed; national remapping laws (e.g., Germany TÜV/Eintragung) not covered.

## 7. Recommendation: ranked first platforms and where to hand off

### Takeaway
Ship flashing in tiers: (1) open standalone ECUs over Web Serial now; (2) GM P01/P59-era via a PCM-Hammer-style serial path and Nissan/Subaru K-line via FTDI, behind an allowlist and a native-companion fallback; (3) VW Simos18 via Macchina A0, only for already-supported box codes and with the bench recovery documented; everything 2017+ Bosch MG1/MD1, GM Global B, SFD2 VW, and other locked ECUs: export a bin/definition for commercial tools rather than flash.

### Cited Findings
- Standalone ECUs are serial-loader based (SpeedyLoader, rusEFI console) — [SpeedyLoader](https://gitea.interbiznw.com/speeduino/SpeedyLoader/src/tag/v1.7.0); [rusEFI wiki](https://github.com/rusefi/rusefi/wiki/Connectivity).
- PCM Hammer works with ELM-family/OBDX/AllPro devices on 1999–2007-era GM — [PCM Hammer](https://github.com/PcmHammer/PcmHammer); [PCM Hammer FAQ](https://pcmhammer.github.io/users/faq).
- nisprog/FastECU cover pre-CAN SH7055/SH7058 Nissan/Subaru via dumb K-line — [nisprog USING.txt](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt); [RomRaider forum](https://mailserver.romraider.com/forum/viewtopic.php?p=165956).
- VW_Flash covers Simos18.1/6/10 + DQ250/DQ381 with Macchina A0 / OpenPort / SocketCAN — [VW_Flash](https://github.com/bri3d/VW_Flash).
- Newer platforms require commercial send-in/bench unlocks — [HP Tuners E99](https://www.hptuners.com/product/gm-e99-ecm-service-global-b/); [OBDII365 MMS Flex](https://blog.obdii365.com/2026/06/29/mms-flex-update-bosch-mdg1-ecu-boot-unlocking/).

### Inferences
Feasibility matrix (synthesis of the cited findings above; "browser" = Chromium Web Serial/WebUSB):

| Rank | Platform | Typical years | Interface (min. reliable) | Protocol / write method | Checksum / signature | Open tool | Browser-direct? | Brick recovery |
|---|---|---|---|---|---|---|---|---|
| 1 | Speeduino / rusEFI / MegaSquirt | any (aftermarket) | USB cable to ECU | TunerStudio serial protocol; firmware via bootloader (STK500/DFU) | none / CRC in protocol | SpeedyLoader, rusEFI console, TunerStudio | Yes (Web Serial / WebUSB DFU) | Trivial: re-upload firmware |
| 2 | GM P01/P59 (+P04/P05/P08/P10/P11/P12) | ~1999–2007 (P12 later) | OBDX/AllPro best; ELM/OBDLink slow (~30 min/512 KB read) | VPW Class 2, RAM kernel | GM segment checksums | PCM Hammer | Plausible over Web Serial for serial-class adapters; J2534 needs companion | Kernel re-entry; boot block usually survives (verify) |
| 3 | Nissan SH7055/SH7058 (K-line) | ~2000s pre-CAN | FTDI "dumb" K-line cable | KWP2000 ISO 14230, $27 keys, npkern RAM kernel @62500 bps | not handled by nisprog (editor must fix) | nisprog/npkern (GPL-3.0) | Possible but K-line init/baud timing risky; companion safer | Re-attach to running kernel; don't power off |
| 3 | Subaru SH7055S/SH7058 non-CAN | ~pre-2007 | K-line cable / OpenPort | npkern-based | editor fixes | FastECU; EcuFlash (closed) | As above; EcuFlash export | As above |
| 4 | Mitsubishi H8/SH-2/M32R, Subaru Denso CAN | Evo/EVO-era, 2007+ Subaru | OpenPort 2.0 (genuine/tested clone) | Mitsubishi/Denso proprietary over J2534 | EcuFlash handles | EcuFlash (closed freeware) | No — export bin + XML for EcuFlash | Per EcuFlash |
| 5 | VW/Audi Simos18.1/6/10, DQ250/DQ381, Haldex Gen5 | MQB ~2015–2020 | Macchina A0 (BridgeLEG) or genuine OpenPort; SocketCAN | UDS $27 (SA2) / $34 / $36 / $37, LZSS+AES | ASW/CAL checksums + ECM3; RSA bypassed by CBOOT/SBOOT patch | VW_Flash | Conceivable via A0 serial; companion realistic | Bench: TC1791 CAN BSL / SBOOT |
| 6 | Bosch ME7 | ~1998–2006 VAG | K-line cable | KWP2000 | ME7 checksums | NefMoto open source | Possible (K-line caveats) | Boot mode (bench) |
| — | Bosch MG1/MD1 (2017+), esp. post-2020 Aurix | 2017+ | Commercial (MMS Flex, AutoTuner) bench/boot-glitch | proprietary unlock | RSA + secure boot | none | No — hand off | Commercial bench |
| — | GM Global B (E99/E90 etc.) | 2020+ | HP Tuners send-in | proprietary | encrypted/signed | none | No — hand off | Vendor |
| — | VW SFD/SFD2-protected ECUs | ~2020+ | needs OEM token | UDS + SFD | signed | none | No | Dealer |

- Hand-off strategy: for any locked/unsupported platform, ECU Lab exports (a) a modified bin with checksums corrected where the definition is known, (b) a diff/change report, and (c) the simulation evidence, for the user's commercial tool (HP Tuners, EcuTek, COBB, bFlash, AutoTuner) or professional tuner to write. Never claim "flash any car".
- Do not let an AI-generated map go straight to a write: require it to pass simulation limits (knock margin, AFR/lambda floors, EGT, injector duty, boost limits) and a human confirmation step before any flash, and require a stored stock backup.

### Gaps
- Platform market share (how many DIY users own each platform) not researched — needed to prioritise between tiers 2–6.
- Licence compatibility for embedding/porting each open flasher into a commercial web product was not verified (nisprog is GPL-3.0; others unconfirmed).
- Ford, Honda, Mazda, Toyota, Hyundai/Kia, BMW N54/N55 open flash paths not researched in this pass.
