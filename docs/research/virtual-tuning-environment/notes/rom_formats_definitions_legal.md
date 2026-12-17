# ECU ROM / Binary and Calibration-Definition Ecosystem, Map Discovery, Checksums, Platform Coverage, and Legal Constraints (for ECU Lab "upload your ROM and tune it virtually")

Research date: 2026-12-17. Items dated before 2025 are marked "(older)". Throughout, "sourced" facts carry an inline link; anything from general domain knowledge that I could not confirm in a source is explicitly labelled as unverified and kept in Inferences or Gaps.

---

## 1. What is in an ECU flash image (layout, sizes, CPU families), and full read vs calibration-only read

### Takeaway
An OEM flash image is a monolithic memory dump made of a bootloader, an operating-system/application code area and one or more calibration (map) areas, each with its own integrity data. Sizes run from 128 KB on old Motronic to 4 to 6 MB on current GM PowerPC ECUs, and byte order depends on the CPU family. Calibration-only reads produce smaller files that do not match the full flash size, so an importer must identify both the ECU family and the read type before it can place any map.

### Cited Findings
**Bosch ME7 (C167, 16-bit) (older platform, ~1997–2006)**
- ME7.1 uses Infineon SAK-C167CR-4RM 16-bit CPUs. Code and data sit on a single 16-bit Am29F800BB flash, and "512kB and 1mB variations exist" across hardware revisions — [s4wiki ME7](https://s4wiki.com/wiki/ME7)
- ME7Sum lists the ME7 family's image sizes. ME7.1/ME7.5 (VAG) come in 512 KB and 1 MB, ME7.2 (Porsche) is 512 KB, ME7.4 (PSA) is 512 KB and ME7.8 (Porsche) is 1 MB. The older M3.8/M5.9 images are 128 or 256 KB. ME7Sum auto-detects the family from the ROMSYS header — [ME7Sum README](https://github.com/nyetwurk/ME7Sum)
- When cross-flashing ME7, the "beginning of the files should match" (a shared boot area), and versions must be compared with me7check — [s4wiki ME7](https://s4wiki.com/wiki/ME7)

**Bosch EDC16/EDC17/MED17 (Infineon TriCore, ~2006–2020) and MG1/MD1 (Aurix, 2015/16+)**
- EDC16/17 flash is divided into blocks (operating system, user program, map data) linked by a data structure, which includes a "compatibility test checksum" that not all ECUs test — [EVC WinOLS FAQ q1303](https://evc.de/en/service/q1303.asp)
- MED17/EDC17 dates from about 2006. MG1/MD1 arrived around 2015/2016 for Euro 6d and runs mostly on Infineon AURIX TC2xx/TC3xx multi-core CPUs, with some OEMs using NXP or ST SPC parts instead — [Abrites, May 2026](https://abrites.com/blog/bosch-mg1-md1-ecus-mysteries-myths-and-legends)
- Some MEDC17 variants (TC1796) use external S29CD016G/S29CD032G flash alongside the CPU. An OTP area holds the processor access password, and overwriting it can make the ECU unrecoverable — [ChipSoft MEDC17 bench module doc](https://chipsoft.com.ua/download/docs/EN_Module_%5B51%5D_Bosch_MEDC17_-_Bench.pdf)
- A real EDC17 A2L entry places the calibration array `AirCtl_numInjChar_CA` at ECU address `0x801C5A34` with record layout `Map_Xu8Yu8Wu8`, showing TriCore's flash mapped at 0x8000_0000 — [Contag et al., "How They Did It", IEEE S&P 2017 (older), Listing 1](https://par.nsf.gov/servlets/purl/10029049)
- A2L-to-XDF tools subtract the A2L `MEMORY_SEGMENT _ROM` base address from every `ECU_ADDRESS` to get a file offset (`BASE_OFFSET = MemorySegment "_ROM".address`; `return address - BASE_OFFSET`) — [bri3d/a2l2xdf source](https://github.com/bri3d/a2l2xdf)
- Analysing EDC17 needs the TriCore small-data (register a0), literal-data (a1) and function-vector-table (a9) regions resolved first — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)

**Continental/Vitesco Simos (VAG MQB, TriCore)**
- Simos 18 flash has CBOOT, ASW (application software) and CAL blocks. OEM update containers are FRF/ODX, and the blocks inside are "AUDI AES" encrypted and "AUDI LZSS" compressed. VW_Flash can extract FRF/ODX to decrypted, decompressed blocks and handles full BINs as well — [bri3d/VW_Flash](https://github.com/bri3d/VW_Flash)
- Since late 2026 the BMW B58 has moved from Bosch MG1 to a Vitesco (ex-Continental) ECU, and that one had not yet been cracked publicly — [The Drive, Oct 7 2026](https://www.thedrive.com/news/automakers-keep-locking-your-cars-brain-tuners-keep-breaking-in)

**GM (PowerPC / 68K)** — from a J2534 reference compiled by a community flashing project:

| ECU | CPU | Flash and layout | Security |
|---|---|---|---|
| E40 | MC68376 CPU32 | 1 MB | — |
| E38 | MPC561 | 2 MB external AM29BDD160GB; Boot 64 KB, OS ~1.94 MB | seed-key 2-byte |
| E67 | MPC565 | 2 MB external S29CD016 | — |
| E39/E78 | MPC5566 | 3 MB | — |
| E92 | MPC5674F | 4 MB; VIN stored in calibration | 2-byte early, then 5-byte AES-128 seed-key |
| E80/E82/E84 | MPC5676R | 6 MB | — |
| T87A (trans) | SPC564A80 | 4 MB | "signed and encrypted calibrations; secure boot" |

  Source: [kidturbo Flashy ECU reference](https://kidturbo.github.io/Flashy/ecu-reference.html)
- For the same ECU, some source files are 2 MB while others are 4 or 6 MB, so file size alone does not identify the ECU — [HP Academy forum](https://www.hpacademy.com/forum/general-tuning-discussion/show/the-bin-file-size-variations/)

**Subaru/Mitsubishi Denso (SH-2/SH-2A, older and current)**
- Early Subaru ECUs used the Motorola 68HC16Y5 (192 KB ROM). Later ones moved to Renesas SH7055 32-bit, which is big-endian — [RomRaider forum, via search summary](https://mailserver.romraider.com/forum/viewtopic.php?p=65358)
- SH7058 is a 1 MB part and SH72531 a 1.25 MB part ("memmodel it only reads 1280k"). EcuFlash supports 2007+ CAN SH7058 Denso units, and 2013+ units are Hitachi — [RomRaider forum](https://mailserver.romraider.com/forum/viewtopic.php?p=165326)
- A real 2013 BRZ FA20 definition `ZA1JA01C` declares `internalidaddress 8000`, `internalidstring ZA1JA01C`, `ecuid 8614387107`, `memmodel SH7058`, `flashmethod subarucan` and `filesize 1280kb`. The memmodel and filesize disagree, which itself shows how messy community metadata is — [TD-D/SubaruDefs RR_ZA1JA01C.xml](https://raw.githubusercontent.com/TD-D/SubaruDefs/Alpha/RomRaider/ecu/RR_ZA1JA01C.xml)

**Full read vs calibration-only read**
- Some reader tools read only the calibration portion of memory rather than the whole chip, so dump size can differ from flash size — [search summary of tuning forum thread on Kess clones](https://www.hpacademy.com/forum/general-tuning-discussion/show/the-bin-file-size-variations/)
- MG1/MD1 "locked" units (post mid-2020) need a one-time unlock before any bench or OBD read/write. Coverage is per part number, and chip families include TC298, TC299 and TC399 — [Checksumm DB via search summary](http://www.checksumm.com/ecu-database/bosch-mg1-md1/); [OBDSTAR, Jul 2026](https://obdstarscanner.com/blog/obdstar-major-update-20260715.html)
- Tool vendors read and write in three ways: over OBD, on the bench through the harness pins, or in boot mode with the case opened and a boot pin used. A successful full dump is how they verify read access — [The Drive, Oct 2026](https://www.thedrive.com/news/automakers-keep-locking-your-cars-brain-tuners-keep-breaking-in)

### Inferences
- ROM import needs an ECU-identification stage before any map placement. Inputs: file size, internal ID string at a known address (as RomRaider's `internalidaddress`/`internalidstring` does), ROMSYS/EPK-style headers (as ME7Sum does), and OEM software part number. Size alone is ambiguous (GM 2/4/6 MB cases).
- Byte order is a per-platform property: C167 and TriCore are little-endian, while SH-2 and PowerPC are big-endian (the SH and PPC points are consistent with the SubaruDefs `endian="big"` tables). The importer should carry endianness at the definition level. RomRaider does this with a global `<memmodel endian>` override.
- Calibration-only reads (common with OBD tools and for locked MG1) must map to a full-image offset space. Definitions from A2L use absolute ECU addresses (e.g. 0x801C5A34), so an importer needs a "base address / segment" model, not a single file offset.
- The E92 keeps the VIN in calibration, and other ECUs do too (kidturbo, plus the RomRaider `ecuid`). An uploaded ROM therefore carries personal data, which bears on privacy (section 8).

### Gaps
- No authoritative public memory map was found for MED17/EDC17 calibration start addresses, ME7 calibration offsets, Ford EEC-V/PCM layouts, Mopar (GPEC2/2A), Hondata-era Honda (Keihin/Denso), Toyota/Denso V850 or Simos block sizes. They exist in community knowledge (Nefmoto, mhhauto) but I could not verify them from accessible sources.
- Mitsubishi 4B11 (Evo X Renesas SH7058/7059) specifics were not confirmed.

---

## 2. Map definition formats and parsers

### Takeaway
Two kinds of format matter. The open community formats (TunerPro XDF, RomRaider/EcuFlash XML, TunerStudio INI+MSQ) are all address + data type + linear/expression scaling + axis references, and are straightforward to parse in a browser. The OEM-grade ASAM MCD-2 MC (A2L) is far richer, and parsers exist (pyA2L, py-a2lfile, PyA2lModel), but leaked A2Ls are legally fraught. WinOLS .ols, HP Tuners .hpt, EFILive, Cobb .ptm, EcuTek and Hondata files are proprietary, often encrypted or license-locked, and are not realistic import targets.

### Cited Findings
**TunerPro XDF (XML; free, Windows-only editor; definitions community-made)**
- In an XDF, an `XDFTABLE` contains `XDFAXIS` blocks (id x, y, z), each with a `MATH equation="…"` element and `VAR` variables (e.g. X). A z-axis example is `(X*0.75)-22.5` — [TunerPro forum p=13345](https://www.tunerpro.net/forum3/viewtopic.php?p=13345)
- An equation can apply table-wide or per cell, and a 255-character equation length guideline applies — [TunerPro forum p=13488](https://tunerpro.net/forum3/viewtopic.php?p=13488)
- Motronic-style axes in XDF use `CELL()` / `THIS()` functions to derive labels from neighbouring cells, a recurring source of definition bugs — [TunerPro forum p=19977](https://www.tunerpro.net/forum3/viewtopic.php?p=19977); [p=23191](https://www.tunerpro.net/forum3/viewtopic.php?p=23191)
- Concrete XDF attribute set, as emitted by a2l2xdf:
  - Header: `XDFHEADER` with `flags 0x1` and `BASEOFFSET offset/subtract`, plus a `REGION` with `regionflags`.
  - Table: `XDFTABLE flags="0x30"`.
  - Data location: `EMBEDDEDDATA` with `mmedtypeflags` (0x02 for axes, 0x06 for z; +0x10000 for float32), `mmedaddress`, `mmedelementsizebits` (8/16/32), `mmedrowcount`, `mmedcolcount`, `mmedmajorstridebits` and `mmedminorstridebits`.
  - Axis: `indexcount`, `units`, `embedinfo linkobjid` (axis linked to another object) and `MATH equation`.

  Source: [bri3d/a2l2xdf a2l2xdf.py](https://github.com/bri3d/a2l2xdf)
- TunerPro is free, Windows-based and not commercial, and it "relies on community-created definition files". It was originally for OBD1 GM — [HP Academy, Reflash Tuning Solutions](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/). TunerPro hosts a public bin/definition download page — [tunerpro.net downloadBinDefs](https://tunerpro.net/downloadBinDefs.htm)

**RomRaider / EcuFlash XML (open; RomRaider is free and open source)**
- Structure of a real definition: `<roms><rom base="32BITBASE"><romid>…</romid>`. Each per-ROM file mostly lists `<table name="…" storageaddress="11E560"/>` and inherits types, scaling and axes from a base file (here `32BITBASE`) — [RR_ZA1JA01C.xml](https://raw.githubusercontent.com/TD-D/SubaruDefs/Alpha/RomRaider/ecu/RR_ZA1JA01C.xml)
- Full table example:
  - Table: `<table type="3D" name="Target Boost" category="Boost Control - Target" storagetype="uint16" endian="big" sizex="8" sizey="12" userlevel="1" logparam="E52">`
  - Scaling: `<scaling units="Boost Target (psi relative sea level)" expression="(x-760)*.01933677" to_byte="(x/.01933677)+760" …/>`
  - X axis: `type="X Axis" name="Throttle Plate Opening Angle" storagetype="float" endian="little"`, with scaling `x/.84`. A float axis is declared little-endian on a big-endian table, which shows that mixed attributes occur.

  Source: [same file](https://raw.githubusercontent.com/TD-D/SubaruDefs/Alpha/RomRaider/ecu/RR_ZA1JA01C.xml)
- The newer syntax uses `toexpr`/`frexpr` (e.g. `toexpr="x*.00229800533137237" frexpr="x/.00229800533137237"`). The older syntax uses `expression`/`to_byte`. Other features are `<memmodel endian>` as a global override, `x-include` for splitting files, and a known bug where declaring `storagetype`/`endian` on static axes corrupts the binary — [RomRaider forum posts, via search](https://mailserver.romraider.com/forum/viewtopic.php?p=65387); [RomRaider release notes](https://www.scribd.com/document/752336080/release-notes)
- Definition repos: [RomRaider/SubaruDefs](https://github.com/RomRaider/SubaruDefs) (use-at-own-risk banner); [Pytrex/NissanDefinitions](https://github.com/Pytrex/NissanDefinitions); [TD-D/MerpMod](https://github.com/TD-D/MerpMod) (ROM patches, which require EcuFlash checksum correction). The SubaruDefs XML carries a long liability disclaimer that also warns modifications "may also be in violation of local, state and federal laws" — [RR_ZA1JA01C.xml header](https://raw.githubusercontent.com/TD-D/SubaruDefs/Alpha/RomRaider/ecu/RR_ZA1JA01C.xml)
- EcuFlash covers Mitsubishi and Subaru. It is not commercial software but needs a Tactrix interface — [HP Academy](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/)

**ASAM MCD-2 MC (A2L / ASAP2) and Damos (OEM; standard licensed by ASAM; files confidential)**
- A2L is to calibration roughly what .map/.pdb is to debugging. It maps symbols to addresses and adds axis descriptions, byte order and unit-conversion formulas. A2Ls are normally restricted to people in development and calibration, but "car tuning enthusiasts also regularly get hold of these files and trade them at online forums" — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)
- An example `CHARACTERISTIC` from that paper: name `AirCtl_numInjChar_CA`, type `MAP`, address `0x801C5A34`, record layout `Map_Xu8Yu8Wu8`, max-diff `255.0`, conversion `OneToOne`, limits `0.00`/`255.0`, `FORMAT "%5.1"`, `EXTENDED_LIMITS`, then `/begin AXIS_DESCR STD_AXIS InjCrv_stNsCharCor OneToOne …` — [Contag et al. 2017, Listing 1](https://par.nsf.gov/servlets/purl/10029049)
- Bosch naming convention (from the Funktionsrahmen): scalar calibration constants end `_C`, 1-D arrays `_CA`, higher-dimensional maps `_MAP`, curves `_CUR` — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)
- COMPU_METHOD `RAT_FUNC` coefficients a–f convert to an XDF equation only when the function is linear (a = d = 0): physical = `((f*X) - c) / (b - (e*X))`. Otherwise a2l2xdf emits "Cannot handle polynomial ratfunc". Data types handled are UBYTE/SBYTE (1), UWORD/SWORD (2), ULONG/SLONG/FLOAT32_IEEE (4) — [a2l2xdf.py](https://github.com/bri3d/a2l2xdf)
- a2l2xdf is tested only on A2Ls that use `AXIS_PTS_REF`. It needs the A2L re-saved as UTF-8 (many are LATIN-1) and "//=" replaced in descriptions because of pyA2L parse issues — [a2l2xdf README](https://github.com/bri3d/a2l2xdf)
- Parsers:
  - **pyA2L** (PyPI package `pya2ldb`): supports ASAP2 1.7.1; parses into an SQLite `.a2ldb` with SQLAlchemy models (MEASUREMENT, CHARACTERISTIC, COMPU_METHOD…); has creator and validator APIs and a CLI `a2ldb-imex`; LGPLv3+; Python 3.11–3.15; default encoding latin-1 — [pyA2L docs](https://pya2l.readthedocs.io/en/latest/README.html)
  - **py-a2lfile**: a wrapper around a Rust A2L parser exposing COMPU_METHOD/COMPU_TAB/COMPU_VTAB — [PyPI py-a2lfile](https://pypi.org/project/py-a2lfile/)
  - **PyA2lModel**: parses to Python objects and can write A2L back — [PyPI pya2lmodel](https://pypi.org/project/pya2lmodel/)
  - **mrom1/a2lparser** — [GitHub](https://github.com/mrom1/a2lparser)
- Bosch function sheets (Funktionsrahmen, "FR") describe each functional unit as formal block diagrams and name its variables and calibration constants. They are "generally not available to the public" but circulate in tuning communities, bear "Robert Bosch GmbH" copyright, and in the 2017 study matched firmware behaviour — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)

**WinOLS .ols / .kp (proprietary, EVC)**
- An OLS project contains the firmware image plus A2L-like annotations of calibration constants — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)
- WinOLS works directly on factory binaries with no pre-made definitions: maps are found and defined manually or by its search — [HP Academy](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/)
- A community reverse-engineering effort (py-ols) documents the .ols structure, but its repo URL returned 404 at research time — [search result: github.com/AntoniMQ/py-ols](https://github.com/AntoniMQ/py-ols). Other projects: LinOLS (a Python app) — [GitHub](https://github.com/2CRPerformance/LinOLS); OpenRemap, a byte-level tool that defers map finding to WinOLS/ECM Titanium — [PyPI](https://pypi.org/project/openremap/)

**HP Tuners, EFILive, Cobb, EcuTek, Hondata (proprietary, licence-locked)**
- HP Tuners stores tunes in a proprietary `.hpt` format. Its "Tune Translation" converts OEM `.bin` into `.hpt`. Licensing is per-VIN through credits stored on the MPVI interface, and credits cannot be moved between interfaces — [HP Tuners Tune Translation](https://www.hptuners.com/?p=345754); [Credits docs](https://docs.hptuners.com/VCM_Editor/Introduction/Credits/)
- A forum user reports that Ford encrypts some tune files at the OEM level, so HPT cannot read them (a user claim, not official) — [HP Tuners forum](https://forum.hptuners.com/showthread.php?p=835323)
- EFILive is commercial and licensed per VIN, covering GM petrol and diesel plus Cummins. The `.ctz` and `.coz` extensions are only documented by generic file-extension sites (low confidence) — [HP Academy](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/); [file-extensions.org .ctz](https://www.file-extensions.org/extension/ctz)
- Cobb Accesstuner supports Professional and Race maps, both `.ptm`. A Professional map can be locked to an Accessport serial number — [Cobb Accesstuner docs](https://cobbtuning.atlassian.net/wiki/spaces/PRS/pages/24477757)
- Cobb and EcuTek are now dealer/pro-tuner-only for custom tuning — [HP Academy](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/). EcuTek uses a "RaceROM Feature File" for Honda ROMs "to ensure security for both the tuner and EcuTek" — [EcuTek wiki](https://ecutek.atlassian.net/wiki/x/eIBK)
- Hondata's datalog format is custom and optionally compressed, and the developer declined to publish its structure. No public calibration-file spec was found — [Hondata forum](https://www.hondata.mobi/forum/viewtopic.php?p=51877)
- MG Flasher (BMW/MINI/Supra MG1) has no map editor. It flashes a tune prepared in WinOLS or RomRaider, and its licence starts at $299, VIN-locked — [HP Academy](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/)

### Inferences
- A browser importer can define a common internal "map descriptor" covering:
  - `address`, `endianness`, `dtype` (u8/s8/u16/s16/u32/s32/f32)
  - `rows`/`cols` and major/minor stride
  - `toPhys` and `fromPhys` expressions
  - `units`
  - axis descriptors that are either inline arrays, pointers to another address (`linkobjid` / `AXIS_PTS_REF`) or static labels
  - `category`

  XDF, RomRaider XML and linear A2L all reduce to this losslessly. TunerPro's `CELL()/THIS()` and A2L's non-linear RAT_FUNC/COMPU_TAB need special handling.
- Expressions in XDF and RomRaider (e.g. `(x-760)*.01933677`) need a sandboxed expression evaluator (no `eval`), plus an inverse for writing. RomRaider provides the inverse explicitly. XDF does not, so it must be derived numerically or symbolically.
- RomRaider's base/child inheritance (`rom base=`) means "one definition file" is really a resolution chain, and the importer must load the base too.
- Proprietary pro-tool formats (.hpt, .ptm, EcuTek, Hondata, .ols) should not be MVP targets. The practical bridge is "export a raw .bin from your tool, plus an XDF/XML/A2L", which every pro tool supports in some form.

### Gaps
- The official TunerPro XDF schema document was not reachable (the help page lacked it), so the attribute list above is from a real generator rather than a spec.
- The RomRaider Editor XML Reference Guide returned HTTP 503.
- No public spec was found for Haltech, Link, FuelTech or AEM tune files (see section 7). The licensing terms of the ASAM MCD-2 MC spec itself were not checked.

---

## 3. Map auto-discovery in an undefined binary

### Takeaway
Commercial map finding (WinOLS "potential maps") is pattern recognition over the raw binary. It is useful but neither complete nor precise: pros re-run it and define maps by hand. No published open-source equivalent or peer-reviewed accuracy figure was found. Academic firmware analysis instead uses disassembly (IDA + TriCore) and leaked A2L/FR, so a heuristic finder is a realistic ECU Lab feature only as an assistive "candidate tables" view, never as an authoritative definition.

### Cited Findings
- WinOLS starts searching for maps automatically a few seconds after a project is created, and the background search is configurable from the Search menu. Results land in a "potential maps" folder, and double-clicking one converts it to a normal map — [EVC WinOLS FAQ q1601](https://www.evc.de/en/service/q1601.asp); [q1603](https://evc.de/en/service/q1603.asp)
- WinOLS's own manual is at [WinOLS HelpEn.pdf](https://evc.de/ftp/Winols/WinOLS%20HelpEn.pdf)
- An HP Academy instructor says OLS pattern recognition "will ignore or miss out maps that we need to define and likewise, it may define maps or find maps that aren't needed". Manual finding starts from column count and value format (16-bit, HiLo/LoHi) and skips areas that look like program code — [HP Academy WinOLS course, step 4](https://hpacademy.com/courses/winols-mastery-map-identification-and-editing/the-winols-map-definition-process-step-4-find-and-define-maps); [2D maps lesson](https://hpacademy.com/courses/winols-mastery-map-identification-and-editing/winols-practical-skills-finding-and-defining-maps-2d-maps); [shared/remote axis lesson](https://hpacademy.com/courses/winols-mastery-map-identification-and-editing/winols-practical-skills-finding-and-defining-maps-shared-and-remote-axis)
- Tuning academies advise not relying fully on auto-detection — [HP Academy blog, WinOLS Map Identification Basics](https://www.hpacademy.com/blog/winols-map-identification-basics/)
- Academic work (older):
  - Contag et al. analysed 926 firmware images, flagging potential defeat devices in more than 400 across eight years. Their CURVEDIFF tool is built on IDA Pro 6.9 with TriCore support. It finds calls to the OS interpolation routine `SrvX_IpoCurveS16` (which returns y for x on a curve, linearly interpolated) and matches curve contents to known test cycles. The authors note that A2L files "would significantly simplify the analysis" but are hard to obtain — [Contag et al., IEEE S&P 2017](https://par.nsf.gov/servlets/purl/10029049)
  - A Wright State thesis builds feature vectors per function in an ECU binary to match known control functions — [CORE Scholar etd 2155](https://corescholar.libraries.wright.edu/etd_all/2155)
  - SAE 2017-01-1616 (CalDef) proposes XML calibration definitions because older calibrations were opaque binary blocks — [SAE](https://saemobilus.sae.org/papers/caldef-system-automotive-electronic-control-unit-calibrations-2017-01-1616)
  - The Quarkslab car-hacking training lists `binbloom` for finding endianness and base address in firmware — [Quarkslab deck](https://training-car-hacking.quarkslab.com/files/76477941b8b955ce5dd9830dfd61edbf/Connected_Car_Hacking_05_Reverse_engineering.pdf)

### Inferences
- A practical heuristic finder for ECU Lab, inferred from the above plus WinOLS behaviour:
  1. Slide over the image at 8- and 16-bit widths in both byte orders.
  2. Look for Bosch-style inline axis headers: a count byte or word followed by a strictly monotonic run. The A2L listing's `Map_Xu8Yu8Wu8` layout and a2l2xdf's comment "the first value is another length" indicate length-prefixed axes.
  3. Look for a smooth 2-D region of size nx×ny immediately after the headers (low second-difference energy).
  4. Score candidates by smoothness, monotone axis plausibility (RPM-like 500–8000 after a plausible scale, load-like 0–300%) and repetition across known reference ROMs.
- ML is plausible as a ranking layer. The labelled data would be public XDF/RomRaider definitions paired with their bins (SubaruDefs, TunerPro bin-def library, ME7 XDFs), but no published accuracy exists. Treat any finder output as "unnamed candidate tables" requiring a human to name and scale them.
- Naming and semantics (is this KFZW or KFZWOP?) cannot come from shape heuristics alone. They need a definition or FR/A2L (see section 5).

### Gaps
- No public description of WinOLS's matching rules or accuracy.
- No peer-reviewed benchmark of automatic calibration-table detection was found.
- No mature open-source map finder was verified (LinOLS capabilities unknown).

---

## 4. Checksums, signatures, tune-locking, and implications for an offline-only editor

### Takeaway
Every OEM image carries checksums or CRCs over boot, code and calibration regions, and modern ECUs add RSA or HSM-backed signature verification, encryption and locked bootloaders. A tool that only edits files offline and never flashes does not need to defeat any of this. It should leave checksums alone, or recompute them only when the user explicitly exports for a third-party flasher, and should clearly mark exported files as "checksum not corrected".

### Cited Findings
- ME7 checksums (ME7Sum, BSD licence):
  - ME7.2 (512 KB): word-pair sums, calibration CRC32 and multipoint word sums.
  - ME7.8 (1 MB): word-pair sums, calibration CRC32 and multipoint word-sum block 2.
  - ME7.4: CRC32 over boot, calibration and program.
  - M3.8/M5.9: one big-endian byte sum at `0xBF00` over 16 KB windows.
  - VAG ME7.1/7.5: a separate path that includes an RSA-corrected case.

  Source: [ME7Sum](https://github.com/nyetwurk/ME7Sum)
- "Editing calibration data will invalidate the internal checksum values… or your car will not start." Tools for this include a €10 TunerPro checksum plugin (MTX) and ECUFix ($150) — [s4wiki Tuning](https://s4wiki.com/wiki/Tuning). An open Motronic checksum library is [matiss/motronic-checksum](https://github.com/matiss/motronic-checksum)
- On Subaru, patched ROMs show a checksum error in EcuFlash, and the user is told to accept the correction — [MerpMod](https://github.com/TD-D/MerpMod)
- EDC17 bootmode tools offer "Hash+CRC" and "Hash+CRC+RSA" auto-checksum, the latter "much slower" but recalculating the "security zone" fully — [VCP bootmode doc](https://www.scribd.com/document/698525403/Vcp-Bootmode-Tools)
- Simos 18: VW_Flash fixes ASW and CAL block checksums and ECM2→ECM3 monitoring checksums. It needs RSA-bypass "unlock" patches (SC8/SCG project IDs), built on an exploit chain in which an ASW patch loads an in-memory CBOOT with signature checking disabled. Other Simos ECUs can be reflashed only "if RSA validation is already disabled" — [VW_Flash](https://github.com/bri3d/VW_Flash)
- Bosch signs software updates. At installation the signature is checked against a root certificate stored in the ECU's HSM — [Bosch Mobility cybersecurity](https://bosch-mobility.com/en/mobility-topics/cybersecurity/)
- MED17/EDC17 had "TPROT (Tuning Protection)". MG1/MD1 units after mid-2020 have "a heavily locked bootloader" that closes the bench-mode route, and need unlock procedures or official diagnostic platforms — [Abrites, May 2026](https://abrites.com/blog/bosch-mg1-md1-ecus-mysteries-myths-and-legends)
- 2026 unlock tooling:
  - OBDSTAR added bench read/write and unlock for MG1/MD1 in July 2026 (BMW B58/B48, Ford, FCA) — [OBDSTAR](https://obdstarscanner.com/blog/obdstar-major-update-20260715.html)
  - Alientech KESS3 boot unlock was announced for Nov 6 2026 (Upgrade 3.72) — [Checksumm DB, via search summary](http://www.checksumm.com/ecu-database/bosch-mg1-md1/)

  These are vendor claims.
- GM Global B: HP Tuners offers a one-time send-in unlock (MPVI3/4 only), $1,499.99 for the E99 and $499.99 for the E90/E93. 2026 Escalade-V (E99/T93) and 2026 trucks (E90) were added in 2025 — [HP Tuners E99](https://www.hptuners.com/product/gm-e99-ecm-service-global-b/); [E90](https://www.hptuners.com/product/gm-e90-ecm-service-global-b/); [2026 trucks](https://www.hptuners.com/articles/hp-tuners-adds-2026-model-year-support-for-gm-trucks-suvs/)
- The GM T87A transmission controller has signed and encrypted calibrations plus secure boot, unlike the T87 — [kidturbo](https://kidturbo.github.io/Flashy/ecu-reference.html)
- Autotuner's mail-in unlock ships the ECU to Auburn, AL, quotes "48 hours door-to-door" and returns it without calibration changes. A write is verified by checksumming, flashing and checking for a clean boot — [The Drive, Oct 2026](https://www.thedrive.com/news/automakers-keep-locking-your-cars-brain-tuners-keep-breaking-in)

### Inferences
- For a never-flash product, signature and encryption schemes matter only at import. An encrypted FRF/ODX container or an encrypted .hpt cannot be read unless the user supplies a decrypted .bin from their licensed tool. ECU Lab should accept only plaintext images and never implement decryption or RSA bypass. That keeps it out of DMCA §1201 circumvention territory (section 8) and away from defeat-device "contribution" theories.
- Checksum handling options:
  - (a) Read-only verification: report "checksums valid/invalid" as an integrity check that the upload isn't corrupted.
  - (b) No correction on export, with a clear label.
  - (c) Correction only for open, well-documented legacy algorithms such as ME7Sum (BSD) and Subaru, and only if the product decides to support export to a flasher.

  Option (b) is the safest posture and matches "simulate before you flash".
- A signed or locked ECU does not prevent offline simulation. A user can upload a read obtained by their licensed tool (HPT, Autotuner and the like), so ECU Lab's value persists on locked platforms.

### Gaps
- Exact RSA key sizes and HSM verification flows for MG1/MD1, Global B and Ford were not available in public, reliable sources (vendor pages avoid it). This does not matter for an offline editor.

---

## 5. Semantics: why maps cannot be interpreted without the strategy, and which maps tuners edit

### Takeaway
Modern ECUs are torque-based. The pedal produces a torque request, which is converted to a relative-load (fill) request, then to boost and throttle targets, with ignition and lambda maps indexed by load and RPM. Editing one map in isolation (e.g. boost) is overridden or limited by others (load limits, torque models). A faithful simulator therefore needs the strategy model (FR/A2L knowledge), not just the numbers.

### Cited Findings
- ME7 (Bosch M-box) chain, as implemented in ME7Tuner (Apache-2.0):
  - Pedal → torque request (effectively a normalised load request) → load request → the boost needed to reach that load. The logged load variable is `rl_w`.
  - Maps it computes:
    - `KRKTE`: primary fuelling constant, from injector size and fuel density. Stock uses 0.71 g/cc versus about 0.75 for gasoline.
    - `MLHFM`: MAF linearisation, corrected from STFT/LTFT or wideband logs.
    - `PLSOL→RLSOL`: pressure to load.
    - `KFMIOP`: load/fill to optimal torque.
    - `KFMIRL`: torque to load, the inverse of KFMIOP, so the ECU does not search KFMIOP at runtime.
    - `KFZWOP`, `KFZW/KFZW2`: ignition.
    - `KFVPDKSD`: throttle transition, versus boost reachable per RPM.
    - `WDKUGDN`: throttle choke point for alpha-N.
    - `KFMSNWDK` inverted into `KFWDKMSN`.
    - `KFLDRL`: linearised wastegate duty.
    - `KFLDIMX`: LDRPID feed-forward.

  Source: [AmesisProject/ME7Tuner](https://github.com/AmesisProject/ME7Tuner)
- On a Bosch MG1, recalibrating KFMIOP by the usual inverse method did not match OEM data ("not a direct inverse model"). The advice was to log load requests on stock before editing — [HP Academy forum](https://www.hpacademy.com/forum/reflashing/show/oem-kfmirl-and-kfmiop-is-not-a-direct-inverse-model/)
- ME7 concepts: fuelling uses MAF-derived "engine load" for injector on-time in open loop; timing maps set ignition per cycle per cylinder; a "specified corrected load" limit is a function of RPM, IAT, knock control and so on — [s4wiki ME7](https://s4wiki.com/wiki/ME7)
- BMW ME7.2 uses torque modelling to control output versus pedal position — [BMW training doc (archive.org)](https://ia801005.us.archive.org/11/items/BMWTechnicalTrainingDocuments/ST055%20Engine%20Electronics%20%28Archive%201%29/10%20OBD%2011.pdf)
- Function sheets (FR) document each function in block-diagram form and name its calibration constants. They are the reference for meaning and circulate only unofficially — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)
- Subaru example of a tunable map: "Target Boost" (3D 8×12, uint16 BE, psi relative to sea level) indexed by throttle-plate angle and RPM, with a `logparam` link to the logger parameter — [RR_ZA1JA01C.xml](https://raw.githubusercontent.com/TD-D/SubaruDefs/Alpha/RomRaider/ecu/RR_ZA1JA01C.xml)
- Speeduino/MegaSquirt (speed-density): `veTable` 16×16 U08 % at page 2 offset 0, `rpmBins` 16×U08 scaled ×100 at offset 256, `fuelLoadBins` at offset 272, and `reqFuel` a U08 scalar scaled ×0.1 ms — [speeduino.ini](https://raw.githubusercontent.com/speeduino/speeduino/master/reference/speeduino.ini)

### Inferences (domain knowledge, not verified against a source in this session; mark as such in any report)
- Commonly edited ME7 maps beyond the sourced list include LAMFA (driver-requested lambda), LDRXN (maximum specified load), KFLDHBN (pressure-ratio limit), KFKHFM/KFTVSA and the KFPED pedal map. Treat these names as unverified here.
- Typical "tunable map" sets to support per platform family:
  - Torque-based Bosch/Continental: pedal → torque, torque ↔ load, load limits, boost/pressure targets and PID feed-forward, ignition base/optimal, lambda targets/enrichment, injector constants, MAF/speed-density models, rev and speed limiters.
  - GM E38/E92: VE, MAF, spark tables, PE (power enrichment), torque management, injector data. Section 1 sources confirm the ECUs but not these table names.
  - Speed-density standalone ECUs: VE, ignition, AFR target, boost target and duty, plus enrichments.
- For ECU Lab's physics, the importer should classify each map into a semantic role: airflow model (VE/MAF/KFMIRL), fuel (KRKTE/injector/lambda), spark (KFZW), boost (LDRXN/KFLDRL/Target Boost) or limiter/protection. Only maps whose role is known can drive the simulator. Unknown maps should be displayed but flagged "not simulated".
- ECU Lab's own CONTRIBUTING rule ("nothing adds horsepower; power falls out of airflow, pressure, temperature, fuel") maps naturally onto this. An imported VE/boost/spark/lambda table should change simulator inputs (airflow, MAP target, spark advance, AFR), never output power directly.

### Gaps
- No accessible source documented GM E38 table names or Ford torque-based strategy structure, and the Nefmoto wiki could not be fetched in this session.
- The Ford EcoBoost "torque-based" structure (driver demand tables, load/torque conversions) is unverified here.

---

## 6. Platform popularity and coverage priority for an MVP

### Takeaway
No reliable data on platform-level market share was found. Coverage should therefore follow where open definitions and readable plaintext bins exist: Subaru/Mitsubishi Denso (RomRaider/EcuFlash), VAG ME7 and Simos 18 (XDF/A2L-derived community work), GM E38/E40/E67 (TunerPro/XDF community), and standalone ECUs (open INI/MSQ). These are the most feasible first targets. Locked modern platforms (MG1 post-2020, Global B, Vitesco B58) can be supported only as "upload a decrypted bin + your own definition".

### Cited Findings
- Commercial coverage (HP Academy list):
  - BMW: bootmod3, MHD (N54/N55/S55) and MG Flasher (MG1 BMW/MINI/Supra).
  - GM, Ford, Dodge, Toyota, VW/Audi and powersports: HP Tuners, with some late models needing PCM unlock.
  - GM petrol and diesel plus Cummins: EFILive.
  - Hondata and HTS: Honda B/D/F/H/K.
  - Mitsubishi/Subaru: EcuFlash. Subaru: RomRaider.
  - Mazda: MazdaEdit and VersaTuner. Nissan: NISTune and UpRev.
  - Selected VAG: Eurodyne. Saab Trionic 5/7/8 and Motronic 9.6: TxSuite.
  - '90–'99 DSM and Evo 1–3: DSMLink/ECMLink.
  - Not model-specific: WinOLS and ECM Titanium.

  Source: [HP Academy, Reflash Tuning Solutions](https://www.hpacademy.com/technical-articles/reflash-tuning-solutions/)
- Open-source and community definition ecosystems:
  - Subaru: [RomRaider/SubaruDefs](https://github.com/RomRaider/SubaruDefs). Nissan: [Pytrex/NissanDefinitions](https://github.com/Pytrex/NissanDefinitions).
  - VAG Simos 18 (VW_Flash with a2l2xdf): [VW_Flash](https://github.com/bri3d/VW_Flash).
  - ME7: [ME7Tuner](https://github.com/AmesisProject/ME7Tuner), [ME7Sum](https://github.com/nyetwurk/ME7Sum).
  - GM/TunerPro bin-defs: [tunerpro.net](https://tunerpro.net/downloadBinDefs.htm).
  - Speeduino tunes: [speeduino/Tunes](https://github.com/speeduino/Tunes), 14 tunes in index.json at research time, each with make, firmware and .msq filename.
- Locked-platform status, late 2026:
  - GM Global B unlocked by send-in service — [HP Tuners](https://www.hptuners.com/product/gm-e99-ecm-service-global-b/).
  - MG1/MD1 post-2020 unlockable per part number — [Abrites](https://abrites.com/blog/bosch-mg1-md1-ecus-mysteries-myths-and-legends).
  - B58 moving to a Vitesco ECU not yet cracked — [The Drive](https://www.thedrive.com/news/automakers-keep-locking-your-cars-brain-tuners-keep-breaking-in).
  - Ford Performance sells dealer-installed, warrantied 2.3 EcoBoost remaps through a partnership with Summit — [The Drive](https://www.thedrive.com/news/automakers-keep-locking-your-cars-brain-tuners-keep-breaking-in).
- Market size claims, e.g. "$8.4B engine tuning market 2025", come from low-quality market-research pages with no platform breakdown — [Dataintelo](https://dataintelo.com/report/global-engine-tuning-market). Treat them as unreliable.

### Inferences
- Suggested MVP ordering, by feasibility × pro value:
  1. Standalone: Speeduino/rusEFI/MegaSquirt MSQ+INI, MaxxECU XML (section 7).
  2. Subaru EJ/FA Denso via RomRaider XML.
  3. VAG ME7 (1.8T) via XDF, plus EA888 Gen3 Simos 18 via user-supplied bin with an XDF from a2l2xdf.
  4. GM LS/E38/E67/E40 via XDF.
  5. Generic "any bin + any XDF/XML/A2L" mode for everything else, including B58/N55, EcoBoost and Hemi, where users bring their own definitions.
- Pro tuners already own WinOLS/HPT/EFILive. ECU Lab's differentiation is "predict the outcome" (simulation), not "edit the map". So a universal bin+definition path is worth more than proprietary-format parity.

### Gaps
- No reliable public data on which platforms are most tuned (EA888 vs EcoBoost vs LS vs B58 and so on).
- Mopar Hemi (GPEC) and Toyota/Denso community-definition coverage were not checked.

---

## 7. Standalone / aftermarket ECU tune formats

### Takeaway
Open standalone ecosystems (Speeduino and MegaSquirt via TunerStudio INI+MSQ, MaxxECU XML) store tunes as human-readable XML in already-scaled engineering units, with a separate INI giving types, offsets and scales. They are the easiest, lowest-legal-risk, highest-fidelity first import target. Haltech, Link, Holley, MoTeC, FuelTech and AEM use vendor-specific files with no public spec found.

### Cited Findings
- TunerStudio MSQ (real Speeduino base tune):
  - The root is `<msq xmlns="http://www.msefi.com/:msq">`, followed by `<bibliography author="TunerStudio MS Dev(Beta) 3.2.05.01 …" writeDate=…/>` and `<versionInfo fileFormat="5.0" firmwareInfo="Speeduino+2025.01.1" nPages="15" signature="speeduino 202501"/>`.
  - Each `<page>` contains `<constant>` and `<pcVariable>` entries such as `<constant cols="16" digits="0" name="veTable" rows="16" units="%">40.0 40.0 …</constant>`. Values are whitespace-separated engineering values.

  Source: [speeduino/Tunes base tune](https://raw.githubusercontent.com/speeduino/Tunes/master/Generic/Speeduino%20base%20tune.msq)
- The INI (speeduino.ini, ~477 KB):
  - Global settings: `signature = "speeduino 202504-dev"`, `endianness = little`, `nPages = 15` and per-page `pageSize` values.
  - Each constant line is `name = array|scalar|bits, type, offset, [shape], units, scale, translate, lo, hi, digits`. Example: `veTable = array, U08, 0, [16x16], "%", 1.0, 0.0, 0.0, 255.0, 0`.
  - Scale can be an expression (`{fuelLoadRes}`).
  - `[TableEditor]` binds a table to its axes: `table = veTable1Tbl, veTable1Map, "VE Table", 2` with `xBins = rpmBins, rpm`, `yBins = fuelLoadBins, fuelLoad` and `zBins = veTable`.

  Source: [speeduino.ini](https://raw.githubusercontent.com/speeduino/speeduino/master/reference/speeduino.ini)
- Speeduino firmware is GPLv2 (LICENSE file header) — [speeduino LICENSE](https://raw.githubusercontent.com/speeduino/speeduino/master/LICENSE). The INI and firmware generation must match (signature check), and SpeedyLoader fetches the INI and an optional base tune — [esp32.co.uk Speeduino setup](https://esp32.co.uk/speeduino-tunerstudio-setup-bench-checks/)
- The open-source MSQ viewer [nearwood/msqur](https://www.github.com/nearwood/msqur) parses MSQ together with its INI. EFI Analytics publishes an ECU-definition (INI) document — [EFI Analytics ECU Definition files PDF](https://www.efianalytics.com/TunerStudio/docs/EFI%20Analytics%20ECU%20Definition%20files.pdf)
- MaxxECU: the tune file `.MaxxECU-save` is XML. Logs `.MaxxECU-log` / `.maxxlog` are tab-delimited text. `.MaxxECU-Zip-log` is a ZIP of a log plus its tune, and CSV log export is available from MTune 1.122 — [MaxxECU file formats](https://maxxecu.com/webhelp/mtune-file_formats.html)
- Link: calibrations are stored in the tune/.pclr, and individual tables can be imported and exported as files from PCLink's right-click menu. PCLink is free — [Link forum](https://forums.linkecu.com/topic/9733-sensor-calibration-location/)
- Haltech: NSP/ESP open and upload "device files", and ESP has an Import Map dialog for offline maps. Firmware comes as `.HFMP` with definitions as `.HDEF` — [Haltech support: File](https://support.haltech.com/portal/en/kb/articles/file); [ESP firmware files](https://support.haltech.com/portal/en/kb/articles/esp-manually-adding-firmware-files)
- Holley V4 replaced folder calibrations with a single "Global File", and V3 files are not directly compatible — [Holley V4 overview](https://www.scribd.com/document/454738008/V4-Software-Overview)
- MoTeC M1 Tune 1.5 exports telemetry to LD for i2 and imports logged i2 data for offline tuning — [MoTeC M1 Tune help](https://help.motec.com.au/m1/tune/1.5/Topics/Logged_Data_Importing_Exporting_1.5.html)

### Inferences
- MSQ import is close to trivial. Parse the XML, map `veTable`/`advTable`/`afrTable`/`boostTable` and the like to ECU Lab tables, and take axes from the `[TableEditor]` xBins/yBins in the matching INI. The INI is required for axis bindings and units. Ship pinned INIs for Speeduino and rusEFI and the MS2/MS3 families, or ask the user to upload theirs.
- Standalone tunes describe the speed-density/VE strategy directly. They map onto ECU Lab's physics (airflow, fuel and spark) far more cleanly than OEM torque structures, and carry no OEM copyright or emissions-certification baggage, since standalones are mostly competition-use.
- For Haltech, Link, Holley, MoTeC and FuelTech, the realistic path is CSV table export/import (Link's per-table export, MaxxECU CSV) rather than parsing their native files.

### Gaps
- Internal formats of Haltech (.htl was not confirmed as an extension), Link .pclr, Holley Global File, FuelTech FTManager and AEM Infinity were not found.
- MoTeC M1 package locking and encryption were not confirmed. Whether rusEFI uses the same MSQ+INI model was not verified in-session, though it is likely given TunerStudio compatibility.

---

## 8. Legal and regulatory constraints (US EPA/CARB/DOJ, DMCA §1201, EU) and product posture

### Takeaway
The Clean Air Act tampering and defeat-device prohibitions are unchanged. DOJ stopped criminal prosecution in January 2026, but civil enforcement continues, and the Second Circuit's 2025 EZ Lynk ruling shows that a software platform hosting third-party tunes can lose Section 230 protection if it "directly and materially contributes" to delete tunes. DMCA §1201(b)(13) (renewed 2024) permits circumvention for lawful modification of one's own vehicle, but is "not a safe harbor" from EPA/DOT rules. An offline, simulate-only tool that never flashes, never decrypts and never assists emissions-control removal sits in the lowest-risk position.

### Cited Findings
**US federal tampering law and enforcement**
- The CAA "explicitly prohibits tampering with or disabling emission control systems", including making or selling defeat devices. Only Congress can change this, and EPA deregulation does not — [SEMA, Sept 2025](https://www.sema.org/news-media/enews/2025/39/keeping-trump-epa-september-2025-update)
- DOJ memo, signed by Deputy AG Todd Blanche and announced Jan 21 2026: prosecutors are to stop criminal charges and drop pending cases over defeat devices, on the theory that software tampering may not meet the CAA criminal threshold. Civil enforcement continues — [E&E News](https://www.eenews.net/articles/doj-ends-criminal-prosecutions-of-vehicle-emissions-defeat-devices); [Carscoops Jan 2026](https://www.carscoops.com/2026/01/justice-department-drops-criminal-cases-targeting-diesel-emissions-tampering/); [CBS](https://www.cbsnews.com/news/justice-department-auto-emissions-cheating-cases)
- Hunton Andrews Kurth analysis, Feb 19 2026:
  - DOJ is dismissing more than a dozen criminal tampering cases, which may affect 20+ investigations, and will "continue to pursue civil enforcement… in partnership with EPA".
  - EPA's FY2020–2023 defeat-device initiative produced 189 administrative and civil cases (more than $61M in penalties) and 17 criminal cases (about $5.6M, plus 54 months of incarceration).
  - The CAA has a 5-year statute of limitations.
  - EPA announced a "Compliance First" approach in December 2025.

  Source: [National Law Review](https://natlawreview.com/article/doj-curbs-criminal-prosecutions-motor-vehicle-tampering-noncompliance-remains)
- Civil penalties of up to $5,911 per vehicle or device are reported (an inflation-adjusted figure from a secondary source; verify against the current 40 CFR 19.4 table) — [Lexology summary via search](https://www.lexology.com/library/detail.aspx?g=f195c3f4-8ba9-4d0a-a8b4-9fde97606814)
- EPA's November 2020 tampering policy (older; still referenced in 2025) grants enforcement discretion where there is "a documented, reasonable basis to conclude that the conduct does not adversely affect emissions". Its examples include: the part is identical to the certified configuration; emissions testing shows no adverse effect; the part is EPA-certified; the part holds a CARB EO — [National Law Review, Dec 2020](https://natlawreview.com/article/epa-updates-enforcement-policy-tampering-and-defeat-devices). Aftermarket defeat devices were on EPA's National Enforcement and Compliance Initiatives from 2019 and removed in 2023 — [SEMA Sept 2025](https://www.sema.org/news-media/enews/2025/39/keeping-trump-epa-september-2025-update)
- Enforcement precedents (older):
  - Derive Systems (Bully Dog/SCT, 2018): about 363,000 products, a $300,000 civil penalty and about $6.25M in compliance spending, with a requirement to retrofit tuners — [DOJ press release](https://www.justice.gov/opa/pr/department-justice-epa-settle-derive-systems-over-aftermarket-emissions-defeat-devices)
  - Sinister Diesel: a $1M total ($500K criminal plus $500K civil). Its delete tunes were software made by another company — [EPA](https://epa.gov/newsreleases/california-truck-parts-manufacturer-sinister-diesel-agrees-pay-1-million-after)
  - CARB–COBB settlement: $1,000,000 for selling parts without exemptions — [CARB](https://ww2.arb.ca.gov/cobb-tuning-products-llc-settlement)
- US v. EZ Lynk (2d Cir., decided Aug 20 2025, No. 24-2386):
  - EZ Lynk consisted of a device, a cloud platform hosting third-party "tunes", and an app.
  - The district court had found §230 immunity. The Second Circuit vacated that, holding the government plausibly alleged EZ Lynk "directly and materially contributed" to delete tunes through pre-launch work with tune creators, a co-run forum discussing defeating emissions controls, and staff engaging with delete-tune posts.
  - The ruling is at the pleading stage.

  Sources: [Sidley](https://www.sidley.com/en/insights/newsupdates/2025/08/second-circuit-clarifies-scope-of-communications-decency-act-immunity-for-online-auto-software); [opinion PDF](https://epic.org/wp-content/uploads/2025/08/USvEZLynk_2dCir_Op.pdf)
- States: Nevada SB80 increases consumer penalties, and New York reportedly ran emissions checkpoints in 2025 — [SEMA Sept 2025](https://www.sema.org/news-media/enews/2025/39/keeping-trump-epa-september-2025-update)

**CARB**
- An EO exempts a modification for specific emission-controlled vehicles, and EPA recognises it as legal in all 50 states. Tune EOs are based on submitted emissions test data (e.g. a Cobb Stage 2 EO; EOs listing 87/91/93-octane levels) and restrict installation. "49-state legal" claims without an EO are essentially meaningless. Parts without an EO may be sold for racing vehicles — [CARB aftermarket parts](https://ww2.arb.ca.gov/our-work/programs/aftermarket-performance-and-add-parts); [SEMA emissions guidelines](https://www.sema.org/get-involved/councils-networks/mpmc/stay-top-your-emissions-guidelines); [CARB EO D-660-348](https://ww2.arb.ca.gov/sites/default/files/aftermarket/devices/eo/d-660-348.pdf)

**RPM Act and related bills**
- The RPM Act (to protect converting street vehicles into dedicated race cars) has been introduced in multiple Congresses since 2016 (e.g. H.R. 3281 / S. 2736 in 2021) and has not become law (older) — [SEMA](https://www.sema.org/news-media/press-release/rpm-act-reintroduced-us-senate); [Aftermarket News](https://www.aftermarketnews.com/rpm-act-reintroduced-in-us-house-of-representatives/)
- SEMA backed the REPAIR Act (H.R. 906) and the ADAS Functionality & Integrity Act, introduced December 2025, in the 119th Congress — [SEMA Dec 2025](https://www.sema.org/news-media/press-release/landmark-adas-bill-introduced-congress-first-major-step-protect-right); [Gluesenkamp Perez release](https://gluesenkampperez.house.gov/posts/gluesenkamp-perez-dunn-introduce-bipartisan-bill-to-defend-americans-right-to-fix-their-own-vehicles-keep-repair-costs-down). A 2026 House committee advanced right-to-repair provisions — [SEMA eNews 2026/22](https://www.sema.org/news-media/enews/2026/22/us-house-committee-advances-legislation-enact-right-repair-provisions)

**DMCA §1201 (Library of Congress, Ninth Triennial, final rule Oct 25 2024, effective Oct 28 2024)**
- 37 CFR 201.40(b)(13) (renewed with no opposition) covers computer programs controlling "a lawfully acquired motorized land vehicle… except for programs accessed through a separate subscription service, when circumvention is a necessary step to allow the diagnosis, repair, or lawful modification of a vehicle or vessel function, where such circumvention is not accomplished for the purpose of gaining unauthorized access to other copyrighted works. Eligibility for this exemption is not a safe harbor from, or defense to, liability under other applicable laws, including… regulations promulgated by the Department of Transportation or the Environmental Protection Agency." — [Federal Register 89 FR, Oct 28 2024 (2024-24563)](https://govinfo.gov/content/pkg/FR-2024-10-28/pdf/2024-24563.pdf)
- New in 2024, (b)(14) lets owners and lessees, "or those acting on their behalf", "access, store, and share operational data, including diagnostic and telematics data", with the same not-a-safe-harbor clause. Auto Innovators and others opposed it on safety, privacy and trade-secret grounds — [same FR notice](https://govinfo.gov/content/pkg/FR-2024-10-28/pdf/2024-24563.pdf)
- The 2027 (tenth triennial) cycle is under way. Renewal petitions (MEMA, Auto Care) and an Auto Innovators opposition to the vehicle-data class are posted — [copyright.gov 2027 Auto Innovators opp.](https://www.copyright.gov/1201/2027/petitions/renewal/Opp-Vehicle-Data-Auto-Innovators.pdf); [MEMA repair renewal](https://www.copyright.gov/1201/2027/petitions/renewal/Renewal-Pet-Vehicle-Repair-MEMA.pdf)

**EU**
- Euro 7, Regulation (EU) 2024/1257 (in force; consolidated with 2026 amendments), defines tampering as "the inactivation, or modification of the engine…, vehicle pollution control devices and system, propulsion system, traction battery, odometer, OBFCM device, OBD or OBM system, including any software…". Implementing Regulation (EU) 2025/1706 includes anti-tampering, security and cybersecurity test requirements and prohibits manipulation devices and strategies — [EUR-Lex 2024/1257](https://eur-lex.europa.eu/eli/reg/2024/1257/oj/eng); [EUR-Lex 2025/1706](https://eur-lex.europa.eu/eli/reg/2025/1706/oj). NCC Group reads Euro 7 as obliging manufacturers to ensure emissions-critical functions "cannot be bypassed, suppressed, or falsified through software" — [NCC Group](https://www.nccgroup.com/media/h1xako3k/euro-7-antitampering-and-the-expanding-cybe_.pdf)

**Copyright and confidentiality of OEM material**
- Function sheets carry "Robert Bosch GmbH" copyright and A2Ls are restricted. Both circulate through tuner forums of uncertain provenance. The firmware images in the 2017 study came partly from VW's erWin portal and partly from "various online sources" — [Contag et al. 2017](https://par.nsf.gov/servlets/purl/10029049)

### Inferences (product posture; not legal advice — counsel should review)
1. **Simulate-only, never flash, never decrypt.** ECU Lab should not include any flashing, seed-key, RSA-bypass, unlock or container-decryption code. Users upload a plaintext bin they obtained with their own licensed tool. This stays clear of §1201 circumvention (no TPM is circumvented by ECU Lab), of CAA defeat-device "manufacture/sale", and of the EZ Lynk "material contribution" theory.
2. **Local-first file handling.** Parse ROMs in the browser (File API / WASM) and do not upload them to servers by default. ROMs can embed VINs and ECU IDs (E92 VIN in calibration; RomRaider `ecuid`), and an OEM image is copyrighted code. Hosting user ROMs or definitions publicly would make ECU Lab a distributor of OEM code and of possibly leaked A2L/FR, and, per EZ Lynk, curating or engaging with delete content risks losing §230 protection.
3. **Emissions-table guardrails.** Tag maps whose role is emissions-related (EGR, DPF/SCR/AdBlue, catalyst heating, O2/OBD monitors, evap, secondary air), and do not offer "disable", "delete" or "DTC-off" presets or simulation shortcuts for them. Show a persistent warning when a user edits them. Never publish or curate delete files or encourage delete discussion in community features (EZ Lynk factors).
4. **Competition-use and liability disclaimers** like the RomRaider definition header: outcomes are simulated estimates, the user bears all risk, modifications may violate federal, state or EU law, and on-road use of non-EO calibrations is illegal in California.
5. **Positioning that aligns with the EPA "reasonable basis" policy.** Simulation that shows whether a change affects emissions-relevant parameters (lambda, catalyst temperature) could support a user's documented-basis claim. That is a value-add, not a legal shield.
6. **Prefer open, owner-generated sources.** Standalone tunes (GPL Speeduino, user-owned MSQ) and community-made XDF/XML carry far less IP risk than leaked A2L/Damos/FR. If users upload their own A2L, process it locally and never redistribute it.

### Gaps
- The exact current CAA civil penalty per tampering violation (the 40 CFR 19.4 inflation table) was not verified from a primary source.
- The outcome of EZ Lynk on remand or any rehearing or certiorari after August 2025 is not confirmed.
- I found no 2025–2026 EPA civil settlement against a gasoline performance-tune company specifically.
- RPM Act status in the 119th Congress was not confirmed (no bill number found).
- The DMCA 2015/2018/2021 vehicle exemption history was not separately verified; only the 2024 text was read.
- EU type-approval Regulation 2018/858 and UK rules on aftermarket remaps were not researched.
- GDPR treatment of VIN-bearing ROMs was not researched. A VIN is generally considered personal data in the EU (unverified here).
