# Build the twin first, flash only where it is safe

ECU Lab can become something the tuning market does not have: a tool that takes a car's own calibration, runs it through a transparent physics model of that car, and predicts lambda, knock margin, injector duty, boost and torque before anything is flashed. Two of the four things the owners asked for can be built as stated. Virtual tuning against a digital twin, and an AI that walks a user to a realistic map, are buildable now. Upstream v1.13.0 already holds the hard half of the work: a pure-JavaScript engine model that separates what the ECU believes from what the engine actually does ([rig.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L9-L18)), a 156-field professional ECU strategy ([calibration.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L344)), and a full ECU-in-the-loop dyno pull that takes 8–13 ms once warmed up in local benchmarks. The other two promises, "plug in a standard OBD-II cable" and "flash any car", cannot be met. A US$20 ELM327 is a protocol translator, not a flash tool ([ELM327 datasheet](https://www.scantool.net/scantool/downloads/103/elm327dsh.pdf)). Most 2020+ engine ECUs can only be written after a commercial send-in or bench unlock ([HP Tuners E99](https://www.hptuners.com/product/gm-e99-ecm-service-global-b/); [Abrites](https://abrites.com/blog/bosch-mg1-md1-ecus-mysteries-myths-and-legends)). Safari, and therefore every iOS browser, cannot reach a USB or Bluetooth adapter at all ([caniuse WebUSB](https://caniuse.com/webusb)). Selling software that writes emissions-altering maps to road cars is still a civil Clean Air Act exposure, even though the Justice Department dropped criminal cases in January 2026 ([E&E News](https://www.eenews.net/articles/doj-ends-criminal-prosecutions-of-vehicle-emissions-defeat-devices)). The plan below therefore ships in widening circles. First comes a virtual tuning bench with an AI that works under rules it cannot override; it needs no hardware, carries no legal exposure, and has no competitor. Next comes read-only browser logging and ROM import, so the twin can be fitted to a real car. Then comes flashing of open standalone ECUs over Web Serial. After that comes a short, counsel-approved allowlist of older OEM platforms. Every other car gets an export to the commercial flash tools tuners already own. Professionals will trust it because of published back-tests, not demos: fit the twin to logs from tune A, predict tune B blind, then score that prediction against logs from tune B.

> **Scope note.** Code facts describe upstream `DNiev/ecu-lab` v1.13.0 at commit `6afba19`. The 12 pull requests waiting to merge were not part of that read, and they may move line numbers or functions. Re-check every entry point named here against `upstream/main` once they land.

> **Update: existing ROM and Pro work in this fork.** After this report was written, a search of every branch of `CaribouTuning/ecu-lab-edits-by-Caribou-` found prior work that the plan below should build on rather than redo:
>
> - **`claude/nissan-ecu-tuning-w4ni6w`** (14 Aug 2026, about 8,500 lines, never merged upstream) is a working first cut of the Import and Connect layers for the Nissan 350Z Rev-Up (SH7058, 1 MB ROM, K-line):
>   - **`src/rom/`**: loads a binary, imports RomRaider XML definitions, and converts raw table values to real units. It verifies and repairs the Nissan SUM/XOR checksum two ways (rewrite, or correction words). Every cell write reports the value the ECU will actually run after byte rounding. Export throws an error rather than return a bad image.
>   - **`src/ui/RomScreen.jsx`** and a demo ROM.
>   - **`bridge/`**: a Node companion that links against nisprog. Commands pass through an allowlist in `bridge/src/safety.js`, and every write command (`flrom`, `flblock`, `writevin`) is refused.
>   - **Tests**: about 750 lines each in `tests/rom.test.js` and `tests/bridge.test.js`.
>
>   It is exactly the "companion first, read-only by allowlist" design recommended below, and it covers one of the Phase 4 pre-CAN Nissan platforms. Three caveats:
>   - The branch was cut from upstream on 13 Aug 2026, 610 commits behind v1.13.0, so it has to be re-cut from `upstream/main` (per CLAUDE.md), not merged.
>   - `bridge/` is GPL-3.0-or-later (it links nisprog), while upstream is MIT. That is the licence question raised in the open questions, now concrete. Keep the bridge a separate GPL program that the MIT app talks to over its protocol.
>   - Its README notes that ROM tables (quantized integers on the ECU's own axes) and the simulator's float tables do not yet share a model. That is the universal map descriptor proposed under Import.
> - **`claude/pro-extension-points`** (6 Oct 2026, not upstream) adds `src/ui/extensions.js`. It lets a Pro build register extra screens and rename the product without forking the app, which makes it the natural seam for shipping ROM import and the AI bench as ECU Lab Pro. **`claude/pro-sim-source`** (16 Oct 2026) adds small physics hooks for a Pro build.
> - **Not found on any branch:** `docs/STOCK-TUNE-REFERENCE.md`, the 44 GM stock images and the GPEC2 disassembly that upstream comments cite. Upstream's `docs/realism.md` describes the reference as an ECU Lab Pro document; that code is still somewhere this research could not see.

## Two of the four promises are buildable; "any car, any cable" is not

The user's four wishes are: upload a ROM or plug in the car; tune it in a realistic simulation; have an AI build a realistic map; and flash the result to "any car". They span four very different levels of difficulty, and the product will be judged on how honestly it separates them.

| Promise | Verdict | Deciding fact |
|---|---|---|
| Tune in a realistic virtual environment | **Feasible now**, with stated error bands | The physics, ECU strategy, table editors and dyno already exist and run client-side ([src/sim/index.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/index.js#L1-L10)) |
| AI that builds a realistic map from wants and car type | **Feasible** if the physics generates the map and the AI only proposes and explains | ChatGPT's unassisted base map ran lean, with trims pegged at 25% ([HP Academy](https://www.hpacademy.com/blog/ai-tuned-my-car/)) |
| Upload ROM / plug in car | **ROM upload feasible** for plaintext bins with a definition. **Plug-in feasible for read-only logging** in Chromium browsers. **ROM read over a generic cable is not feasible** | ROM reads need seed-key security access and platform tools ([VW_Flash](https://github.com/bri3d/VW_Flash); [nisprog](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt)) |
| Flash "any car" over a "standard OBD-II cable" | **Not feasible.** Feasible for open standalones, and plausibly for a few pre-2008 OEM platforms on specific interfaces | Locked 2017+ ECUs, platform-specific hardware, legal exposure |

### A standard cable reads a thin slice of the engine and writes nothing

Through generic SAE J1979 Mode $01, an ELM327-class dongle reads RPM, MAP, MAF, IAT, coolant temperature, throttle, timing advance, fuel trims and O2. It fetches one value per request/response round trip, which makes it slow. On the HP Tuners forum, a Bluetooth clone benchmarked at about 4.8 Hz and a Wi-Fi clone at about 2.3 Hz ([HP Tuners forum](https://www.hptuners.com/forum/showthread.php?p=430285)). STN-based adapters do better: OBDLink advertises about 100 PIDs per second for the MX+ ([ScanTool](https://scantool.net/obdlink-mxp)), but Bluetooth users report 7–30 OEM PIDs per second in practice ([RaceChrono forum](https://racechrono.com/forum/discussion/2531/possible-mistake-in-the-support-guide-for-obd-ii-adapters-obdlink-mx-and-obdlink-cx)). That is enough for a first, coarse twin. A 2025 MethodsX paper recalibrated a 0D/1D engine model for ECU remapping from eight OBD channels logged at **1 sample per second**, fitting a single combustion multiplier ([Irimescu & Merola 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12151240/)). The channels that matter most for safety are a different story. Generic OBD does not reliably carry knock retard, commanded lambda or wastegate duty, and getting them means manufacturer-specific UDS reads (service 0x22, or periodic 0x2A on identifiers defined with 0x2C) ([pyudskit](https://pyudskit.readthedocs.io/en/latest/services/data-transmission/)). That limit is general trade knowledge, not something verified per platform in this research. A DIY twin built from a plain cable will therefore be weakest at spark and knock, which are exactly the predictions where safety lives. The product has to say so for each channel.

Writing is a different class of problem. UDS reprogramming runs SecurityAccess $27, then RequestDownload $34, TransferData $36 and RequestTransferExit $37. The adapter itself must handle ISO-TP flow control for sustained block transfers ([RAMN UDS tutorial](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)). The mature open flashers each require particular hardware:

- **VW_Flash (Simos18)** officially supports a Macchina A0, a genuine Tactrix OpenPort 2.0, or SocketCAN. No ELM adapter is listed ([VW_Flash](https://github.com/bri3d/VW_Flash)).
- **nisprog (Nissan SH705x)** uses a "dumb" K-line cable, with its kernel running at 62,500 bps ([nisprog](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt)).
- **PCM Hammer (GM P01/P59)** tolerates ELM-family devices, but an OBDLink-class adapter can take about **30 minutes just to read a 512 KB P01** ([PCM Hammer FAQ](https://pcmhammer.github.io/users/faq)).

The cheap J2534 path has also narrowed: the Tactrix OpenPort 2.0 is out of production as of 2026 ([HP Academy](https://www.hpacademy.com/technical-articles/tactrix-openport-2-0-alternatives/)).

The browser is a further constraint. Web Serial ships in Chrome, Edge and Opera, and in desktop Firefox from version 151 (May 2026) ([Mozilla Hacks](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/)). WebUSB and Web Bluetooth are Chromium-only ([caniuse WebUSB](https://caniuse.com/webusb); [WHATWG Web Bluetooth status](https://raw.githubusercontent.com/whatwg/bluetooth/main/implementation-status.md)). Safari supports none of the three. J2534 is a Windows DLL API with no browser path, so professional pass-through devices need a native companion process ([linux-can issue #355](https://github.com/linux-can/can-utils/issues/355)). The underlying protocol is moving too: CARB makes SAE J1979-2 "OBD on UDS" mandatory from model year 2027, so any new connectivity layer has to speak UDS over ISO-TP regardless ([CARB](https://ww2.arb.ca.gov/sae-j1979-2-guidance)).

### "Any car" ends at four cylinder layouts and the 2017 security wall

"Any car" fails in two places: the simulator, and the ECU.

The simulator side first. The parts catalogue models I4, I6, V6 and V8 only ([hardware.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L9-L12)). Subaru flat-fours, three-, five-, ten- and twelve-cylinder engines and rotaries therefore cannot be represented today. Custom engines are validated only for bore 75–105 mm, stroke 65–102 mm, compression 8.5–13:1 and cam duration 180–300° ([presets.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1042-L1051)). An earlier attempt to accept a 110 mm bore and 14:1 compression produced engines where "enrichment no longer cooled the exhaust" ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L647-L661)).

Then the ECU side. Post-2020 Bosch MG1/MD1 units have "a heavily locked bootloader that closes the traditional Bench Mode exploit" ([Abrites](https://abrites.com/blog/bosch-mg1-md1-ecus-mysteries-myths-and-legends)). GM Global B controllers need a one-time HP Tuners send-in unlock at US$1,499.99 for the E99 ([HP Tuners](https://www.hptuners.com/product/gm-e99-ecm-service-global-b/)). VW's SFD gate replaces SecurityAccess on protected functions ([Ross-Tech](https://wiki.ross-tech.com/wiki/index.php/SFD)). The BMW B58 moved to a Vitesco ECU in late 2026 that had not been publicly cracked ([The Drive](https://www.thedrive.com/news/automakers-keep-locking-your-cars-brain-tuners-keep-breaking-in)). Even the celebrated open Simos18 path does not break the RSA-2048 block signatures. It goes around them through a CBOOT logic flaw and a persistent SBOOT trust-chain patch ([Hardwear.io 2024](https://hardwear.io/usa-2024/presentation/secrets-of-simos18.pdf)). An independent web tool can flash the open standalones and a set of older, well-reverse-engineered OEM ECUs. For new cars, its realistic job is to produce a validated calibration and hand it to a tool that holds the unlock.

The same limit applies to the AI. It can generate a realistic map for any engine the twin can represent, either on ECU Lab's own grid or on a ROM's axes when a definition supplies them. It can produce a *flashable file* only for a platform whose definition, checksums and write path are supported.

### The law draws the line at road-car emissions, not at simulation

The Clean Air Act's tampering and defeat-device prohibitions are unchanged, and "only Congress can change this" ([SEMA](https://www.sema.org/news-media/enews/2025/39/keeping-trump-epa-september-2025-update)). The January 2026 Justice Department memo stopped criminal prosecutions, but civil enforcement with EPA continues. EPA's FY2020–2023 defeat-device initiative produced 189 administrative and civil cases and more than $61M in penalties ([National Law Review](https://natlawreview.com/article/doj-curbs-criminal-prosecutions-motor-vehicle-tampering-noncompliance-remains)). Trade press cites civil penalties of **$4,527 per defeat-device sale and $45,268 per tampered engine** ([Fleet Maintenance](https://www.fleetmaintenance.com/equipment/emissions-and-efficiency/news/55352642/doj-wont-pursue-jail-time-for-diesel-deleting-civil-penalty-risk-to-remain)). Another secondary source gives a different figure, so counsel should check the current 40 CFR 19.4 table.

The 2024 COBB consent decree is the template a tool seller would be held to: a **$2,914,000 civil penalty**, removal of delete features, and street sales limited to products covered by a CARB Executive Order ([EPA](https://epa.gov/enforcement/cobb-tuning-products-llc-clean-air-act-settlement)). In *US v. EZ Lynk* (2d Cir., August 2025), a platform that hosted third-party tunes lost its Section 230 dismissal. The court held that the government had plausibly alleged the platform "directly and materially contributed" to delete tunes ([Sidley](https://www.sidley.com/en/insights/newsupdates/2025/08/second-circuit-clarifies-scope-of-communications-decency-act-immunity-for-online-auto-software)).

The DMCA §1201 vehicle exemption, 37 CFR 201.40(b)(13), lets owners circumvent for "lawful modification". It is expressly "not a safe harbor" from EPA rules ([Federal Register 2024-24563](https://govinfo.gov/content/pkg/FR-2024-10-28/pdf/2024-24563.pdf)), and it does not cover trafficking in circumvention tools ([CRS R48131](https://sgp.fas.org/crs/misc/R48131.pdf)). In the EU, Euro 7 (Reg. 2024/1257) defines tampering to include software modification of the engine and pollution-control systems ([EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1257/oj/eng)).

One easing is worth noting. In July 2026, EPA implemented a "Freedom to Fix" memorandum and cleared SEMA to certify aftermarket products ([EPA](https://www.epa.gov/node/300595)). That widens the legitimate street market for tuning tools that can document their emissions impact.

The legal gradient follows directly from these facts. Simulating a calibration, and importing a plaintext bin the owner already holds, are low risk. Writing to an emissions-certified road car is the exposure. Bundling seed-key or signature-bypass code is a separate §1201 trafficking question that needs counsel before it ships.

## ECU Lab already owns the hardest half: a model that knows the ECU can be wrong

The most valuable thing in the codebase is a design choice, not a feature. `evaluatePoint` keeps the ECU's *belief* (`veVal`, `ecuInjectorCc`, sensed MAP and IAT) separate from physical *truth* (`veActualVal`, the injector actually fitted, true MAP) ([point.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L28-L40)). `buildRig` always computes the truth from the hardware, while "the VE table stays the ECU's (possibly wrong) belief about it, which is the whole lesson of the app" ([rig.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L9-L18)). A virtual flash is exactly that operation: give the ECU new beliefs and commands, hold the engine fixed, and see what happens. The architecture already models a mis-calibrated ECU running a real engine. What it lacks is a *particular* real engine.

Around that core sit the following pieces:

- A crank-angle-resolved closed cycle with Wiebe heat release and a Kalghatgi knock integral.
- A turbo and supercharger induction solver.
- A hardware-to-VE airflow model in `computeHardwareVE`, "the ONLY place hardware is allowed to change how the engine breathes" ([airflow.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/airflow.js#L1-L110)).
- A steady dyno sweep that logs 36 event types, each with `msg`, `cause` and `fix` ([sweep.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L176-L192)).
- A 20 Hz crank-dynamics live engine.
- A quarter-mile vehicle model.

The ECU layer is modelled on HP Tuners, Haltech, Link, MoTeC, EcuTek and UpRev concepts ([ECU calibration spec](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-24-engine-management-calibration-design.md#L1-L14)). It covers sensors with transfer functions and faults, knock sensing with valvetrain noise, closed-loop boost, VVT, flex fuel, wall-film transients, idle PID, protections, limp, launch and torque limits. The physics is pure JavaScript with no DOM, and it already runs headless: the Discord bot runs it on Vercel ([bot/lib/dyno.js](https://github.com/DNiev/ecu-lab/blob/6afba19/bot/lib/dyno.js#L1-L80)), and so does career grading.

Local benchmarks on Node 22 show the speed a professional tool needs. A warm ECU pull takes 8–13 ms. An eight-load map takes 219–311 ms. One 50 ms live step takes 0.41–0.65 ms, which is roughly 80–120× real time. An interactive what-if can therefore re-run on every table edit, and a ten-minute scripted drive cycle completes in about six seconds.

Most of the professional UI already exists too, as this table shows.

| Existing asset | Location | Role in the virtual tuning environment |
|---|---|---|
| Belief vs truth split | [point.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L28-L40), [rig.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L9-L18) | Imported ROM becomes belief; fitted twin becomes truth |
| 156 `ECU_META` fields with unit, range and help | [calibration.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L344) | Intermediate representation for OEM tables; JSON schema for AI tool arguments |
| Measured-value hooks (`dyn.sensedMapKpa`, `sensedIatC`, `stftPct`, `knockRetardDeg`, …) | [strategy.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L171-L185) | Entry point for a log-driven observer mode |
| Per-point margins (knock `threshold`/`margin`, `pressureRisk`, `egtRisk`, `leanRisk`) | [point.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L308-L369) | Raw material for a flash-readiness report |
| `calibrationAdvice`, `veRecommendations`, `cellsNotRunBy` ("NEVER edit anything") | [advisors.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L1-L10) | AI verification tools; uncovered-cell warnings |
| `setupMismatches` | [consistency.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/consistency.js#L1-L33) | Hardware-vs-calibration contradictions |
| `veLearn` (the HP Tuners/Holley/Haltech VE correction) | [veLearn.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L1-L16) | Reusable on real logs once an adapter exists |
| CalTable, TuningGrid, Surface3D, diff-vs-stock overlay, CorrectionStack, HistoryScreen ghost curves, MapSlots | [CalTable.jsx](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/ecu/CalTable.jsx#L1-L20), [MapSlots.jsx](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/ecu/MapSlots.jsx#L1-L8) | Stock vs candidate A/B editing with the imported ROM as baseline |
| "Taking It To A Real Car" session order | [RealCarScreen.jsx](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dash/RealCarScreen.jsx#L1-L75) | Step structure for the guided workflow |

The gaps are just as concrete:

- **No import of any kind.** A grep of the source tree finds no `FileReader`, file input, Web Serial, WebUSB or Web Bluetooth. The only exports are two CSV writers. Persistence saves career stats and nothing else ([storage.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/storage.js#L19-L150)).
- **No hardware path in Electron.** The shell is sandboxed, with no preload and no IPC ([electron/main.js](https://github.com/DNiev/ecu-lab/blob/6afba19/electron/main.js#L109-L112)).
- **Generic engine geometry.** Breathing comes from a single cam-duration number, and each preset's one fitted input is that cam duration ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L53-L56)). There is no optimiser or parameter-estimation code anywhere.
- **No OEM torque structure.** The ECU strategy is speed-density-style. It has no driver-demand torque structure, and its MAF is a multiplicative error on true airflow rather than a voltage- or frequency-to-airflow transfer function ([strategy.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L283-L287)).
- **A free-revving live engine.** The live engine has no vehicle attached: the UI hard-wires external load to 0 ([EcuLab.jsx](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/EcuLab.jsx#L893-L899)).
- **Unseeded randomness.** Sensor noise and false knock use `Math.random` ([live.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L64-L66)), so runs cannot be replayed or diffed.
- **No fingerprint on the ECU layer.** The ECU layer is outside the behavioural fingerprint ([2026-11-06 spec](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-11-06-oversized-injector-cost-design.md#L165)).

The project's own accuracy document also lists where the model reads wrong:

- Turbo engines come in **5–26% low at 1500–2000 RPM**.
- Peak cylinder pressure on boost reads 72–86 bar against roughly 100–120 bar.
- Full-throttle exhaust gas temperature reads low.
- Charge heat uses a fixed 70% compressor efficiency ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L165-L245)).

Against published ratings, the 13 presets land within ±5% on power and ±10% on torque, with known misses of −9% (VQ35DE), −8% (B58) and −10% torque (GTI) ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L32-L67)). Finally, the README tells users "Do not take a calibration from here to a real car" ([README.md](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L204-L208)). That sentence directly contradicts the product being proposed, and it should change only when the validation in the back-test section below exists.

## The architecture bolts five layers onto src/sim without touching its physics

CONTRIBUTING's binding rules shape the architecture:

- Physics lives in `src/sim/`.
- Nothing adds horsepower.
- Empirical numbers go only in `coefficients.js`.
- The app never silently rewrites the player's tables ([CONTRIBUTING.md](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L16-L35)).

Every new capability therefore sits in a new layer that feeds the existing model's inputs, and power still falls out of the physics. An imported boost table changes a MAP target, an imported spark table changes advance, and a fitted turbo changes compressor flow. None of them changes output power directly.

| Layer | New module (proposed) | Existing code it extends or calls |
|---|---|---|
| **Import** | `src/import/`: ECU identification, a universal map descriptor, parsers for TunerStudio MSQ+INI, RomRaider/EcuFlash XML, TunerPro XDF and linear A2L, a sandboxed expression evaluator, read-only checksum verification, log CSV adapters | `layouts.js` `TableAxes`/`resampleTable` ([L22-L38, L261](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L22-L38)); `setCal` ([calibration.js L710](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L698-L710)); `veSamplesFromLive` |
| **Connect** | `src/io/`: transport adapters (Web Serial ELM/STN, Web Bluetooth BLE, WebUSB gs_usb/panda, localhost companion), an OBD/UDS client with a hard read-only service allowlist | `LOG_CHANNELS` schema ([liveEcu.js L73-L125](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L73-L125)) |
| **Identify** | `src/twin/`: grey-box parameter fitting, residual model, confidence report, in a Worker or a Node service | `buildRig`, `evaluatePoint`, `veLearn`, `drivetrain.js` vehicle parameters |
| **Simulate** | `observeStepEcu` beside `liveStepEcu`; vehicle road-load coupling; seedable PRNG; new strategies in `src/sim/ecu/` | `liveStepEcu` ([liveEcu.js L136](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L136)); `resolveEcuPoint` `dyn` hooks; `rig.js` |
| **Verify and report** | `src/sim/tools.js` facade; `readiness` aggregator; robustness sweeps; AI orchestrator outside `src/sim/` | `simulateSweep`, `calibrationAdvice`, `setupMismatches`, `sensorMismatches`, `injectorDutyPreview`, `cellsNotRunBy`, `envFrom`/`dynoConditions` |

### Import: a universal map descriptor, not proprietary-format parity

The open definition formats all reduce to the same few things: an address, a data type, a byte order, a linear or expression scaling, and axis references. An XDF z-axis carries an equation such as `(X*0.75)-22.5` ([TunerPro forum](https://www.tunerpro.net/forum3/viewtopic.php?p=13345)). A RomRaider table declares `storagetype="uint16" endian="big"` with a scaling of `(x-760)*.01933677` and an explicit inverse ([SubaruDefs](https://raw.githubusercontent.com/TD-D/SubaruDefs/Alpha/RomRaider/ecu/RR_ZA1JA01C.xml)). A2L-to-XDF converters subtract the `_ROM` segment base from each absolute `ECU_ADDRESS` ([a2l2xdf](https://github.com/bri3d/a2l2xdf)). The importer should therefore define one internal descriptor: address, endianness, dtype, rows and columns with strides, `toPhys` and `fromPhys` expressions, units, and axes that are either inline, linked by address, or static. That descriptor converts losslessly to XDF, RomRaider XML and linear A2L. Two cases need special handling: TunerPro's `CELL()/THIS()` axis functions, and A2L's non-linear `RAT_FUNC`. Expressions must go through a sandboxed evaluator, never `eval`.

ECU identification has to come before any map is placed. File size alone is ambiguous: the same GM ECU yields 2, 4 or 6 MB files ([HP Academy forum](https://www.hpacademy.com/forum/general-tuning-discussion/show/the-bin-file-size-variations/)). Identification should also use internal ID strings at known addresses, the way RomRaider's `internalidaddress` does, and ROMSYS headers, the way ME7Sum does ([ME7Sum](https://github.com/nyetwurk/ME7Sum)).

**Proprietary pro-tool formats should not be import targets in the first release.** That covers `.hpt`, Cobb `.ptm`, EcuTek, Hondata and WinOLS `.ols`, which are encrypted, license-locked or undocumented ([HP Tuners Tune Translation](https://www.hptuners.com/?p=345754); [Cobb](https://cobbtuning.atlassian.net/wiki/spaces/PRS/pages/24477757)). The practical bridge is "export a raw bin plus a definition from your existing tool". Standalone tunes are the easiest high-fidelity first target. A Speeduino MSQ is XML with values already in engineering units (`<constant cols="16" name="veTable" rows="16" units="%">`), and its INI binds tables to axes ([speeduino base tune](https://raw.githubusercontent.com/speeduino/Tunes/master/Generic/Speeduino%20base%20tune.msq); [speeduino.ini](https://raw.githubusercontent.com/speeduino/speeduino/master/reference/speeduino.ini)). Standalone tunes also describe the speed-density/VE strategy that ECU Lab already models.

Every imported table gets a semantic role: airflow model, fuel, spark, boost, or limiter/protection. Only tables with a known role drive the simulator. Every other table is shown and flagged "not simulated", never silently dropped. Unit conversions belong in this mapping layer:

- GM VE in g·K/kPa to %;
- Bosch relative load to kPa or g/cyl;
- equivalence ratio to AFR;
- signed or offset spark units.

The repo already notes that GM's VE table "is grams·K/kPa on GM's charge temperature" ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L346-L356)).

Two posture rules matter here. First, parse locally in the browser and never upload ROMs by default. ROMs can embed the VIN (the GM E92 keeps it in calibration, [kidturbo reference](https://kidturbo.github.io/Flashy/ecu-reference.html)), and hosting OEM images would make ECU Lab a distributor of copyrighted code. Second, accept only plaintext images and never implement container decryption, so the import path never circumvents anything. The same reasoning rules out a "stock file library matched by CALID". Matching a CALID to a *definition* is fine. Hosting the stock *bins* is not. Where the user has no ROM, the honest stock baseline is the physics-generated reconstruction from `stockCalibrationFor` ([presets.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1227)), labelled as a reconstruction.

### Connect: a read-only bus enforced in code

The zero-install path covers Chromium on desktop and Android:

- **Web Serial** for ELM/STN adapters over USB or OS-paired Bluetooth Classic;
- **Web Bluetooth** for BLE dongles;
- **WebUSB** for gs_usb/candleLight CAN adapters and the comma panda. Its JavaScript library, pandajs, already uses WebUSB in the browser ([pandajs](https://github.com/commaai/pandajs)).

Browser OBD dashboards over Web Serial to an ELM327 already exist ([kierandrewett/obd](https://github.com/kierandrewett/obd)), and their authors name single-in-flight request queueing as the main pitfall ([dev.to](https://dev.to/edmundsparrow/bridging-the-gap-building-a-universal-web-interface-for-obd-ii-h9o)).

A small signed companion covers the rest. It runs on localhost, written in Tauri or Go, and exposes a WebSocket API with an origin allowlist and a per-session token. It serves J2534 devices, PEAK and Kvaser interfaces, Safari, iOS and Firefox USB. File import (CSV exports from HP Tuners, EFILive, Cobb and others, plus MoTeC `.ld` through existing open parsers such as [@rflafla/motec-ld-reader](https://app.unpkg.com/@rflafla/motec-ld-reader@1.0.1/files/README.md)) is the path most pros will use first. It needs:

- a per-tool header-alias table;
- unit detection from header suffixes;
- comma-decimal handling;
- resampling to a common timebase, because HP Tuners polls channels at different rates ([HP Tuners changelog](https://docs.hptuners.com/VCM_Scanner/01_Introduction/Vcm_Scanner_Changelog/)).

Read-only has to be a property of the transport layer, not a promise in the UI. The rules are:

- **Allowed:** OBD services $01, $02, $03, $07, $09 and $0A; UDS 0x22, 0x2A and 0x3E; and 0x10 in the default session only.
- **Refused before transmission:** any frame carrying 0x27, 0x2E, 0x31, 0x34–0x37, 0x3D or 0x11.
- **Sniff mode:** no transmit at all.

Session changes have side effects. On AUTOSAR stacks they clear dynamic DIDs and periodic schedules ([Vector DCM reference](https://k155m1a55.github.io/website_Vector_BSW_RH850_FORD/docs/documentation/doc/TechnicalReferences/TechnicalReference_Dcm.pdf)), so a logger built on 0x2C/0x2A must re-establish its definitions after any session drop. VIN, CALID and GPS stay local, with GPS stripped from exported logs by default.

### Identify: fit the truth, keep the ROM as belief

The digital-twin literature converges on grey-box identification: a physics model with a few calibrated multipliers, plus a data-driven correction for what is left over ([hybrid GP MVEM](https://www.researchgate.net/publication/332157238_Accurate_Mean_Value_Process_Models_for_Model-Based_Engine_Control_Concepts_by_Means_of_Hybrid_Modeling)). ECU Lab's crank-angle 0D cycle sits at the "fast-running model" rung that OEMs use for real-time calibration ([GT-SUITE-RT](https://www.gtisoft.com/gt-suite-rt/)). Adding full 1D gas dynamics would only add parameters that tuners cannot supply, such as runner lengths and port flow.

Parameters should be fitted in the order the data can observe them:

1. **The VE(rpm, MAP) truth surface**, from MAF or trims plus wideband lambda. Where the ROM is speed-density, its VE table is the prior.
2. **Fuel delivery**, from injector constants and dead time against logged pulse width and lambda.
3. **One burn-rate multiplier.** Fit it so that the twin's MBT matches the ROM's spark at points with zero knock retard and no active trims. This is the MethodsX method ([Irimescu & Merola](https://pmc.ncbi.nlm.nih.gov/articles/PMC12151240/)).
4. **Friction**, from fuel-cut overrun deceleration.
5. **The knock-model induction-time multiplier**, from logged knock-retard events.
6. **Turbo map scaling and spool time constant**, from boost against rpm and wastegate duty.

The ROM itself is data. In a torque-structured ECU, brake torque is inner torque × lambda efficiency × spark efficiency, minus pumping and friction ([MathWorks torque structure](https://it.mathworks.com/help/autoblks/ug/si-engine-torque-structure-model.html)). The OEM's spark-efficiency curve is therefore a free consistency check: retard the twin's spark and compare its torque ratio against the table, with no logs needed.

Vehicle-level fitting brings two traps. Mass is "almost impossible to estimate" unless the vehicle accelerates differently from pure gravitational acceleration ([arXiv 2011.01918](https://arxiv.org/pdf/2011.01918)). The capture wizard should therefore ask for mass, run a J2263-style coast-down in neutral for drag and rolling resistance ([NREL](https://nrel.gov/docs/fy17osti/67699.pdf)), and add rotational inertia using the 56.7 kg-per-tyre convention ([40 CFR 1066.310](https://www.law.cornell.edu/cfr/text/40/1066.310)).

Data defines four calibration tiers, and the UI should always show which one a car has reached:

| Tier | Data | What the twin can claim |
|---|---|---|
| 0 | ROM only, or a build sheet | "Uncalibrated: shape only" |
| 1 | ROM plus a slow OBD log | VE check, fuel-trim correction, one combustion multiplier; relative part-load predictions |
| 2 | Adds 2–3 WOT pulls in one gear at 10–50 Hz with wideband, knock retard, boost and wastegate duty | The minimum for credible boost and spark predictions |
| 3 | Adds a dyno sheet or steady-state load-cell points | Anchors absolute torque, and shows the dyno's own repeatability floor |

These tiers are an engineering synthesis from the twin research, not a published standard. A Gaussian-process residual model gives confidence bands directly from its posterior variance, and those bands should widen outside the logged (rpm, load) envelope. The precedent is deliberate: MathWorks' mapped engine refuses to extrapolate beyond its table data ([MathWorks](https://www.mathworks.com/help/autoblks/ref/mappedsiengine.html)).

One design decision belongs to the maintainers. Writing a fitted VE truth surface directly would bypass `computeHardwareVE`, the "ONLY place hardware is allowed to change how the engine breathes". The cleanest resolution is to pass the fitted surface *into* `computeHardwareVE` as a measured hardware property. That keeps the single entry point, and it can never act as a power multiplier.

Firmware emulation, meaning running the user's real ECU binary, is not the route. MetaEmu rehosted four automotive ECUs, but none was an engine ECU, none was a TriCore target, and no engine-control loop was run ([MetaEmu](https://ar5iv.labs.arxiv.org/html/2208.03528)). Per-ECU peripheral modelling is the hard part. A generic strategy library is a "Level 0" virtual ECU in the industry taxonomy ([NI vECU levels](https://ni.github.io/stl-model-framework-documentation/topic/vecu-abstraction-levels.html)): Bosch-style torque structure, GM-style VE/MAF blend, speed-density, alpha-N and MAF-based templates that read the user's tables. It is feasible for a small team, runs in the browser, and is legally clean. One part of the OEM world is worth borrowing, though. dSPACE VEOS exposes virtual ECUs through A2L and XCP, "the same format used for real ECUs" ([MathWorks/dSPACE](https://ch.mathworks.com/products/connections/product_detail/dspace-veos.html)). Exposing ECU Lab's ECU through A2L-style measure/calibrate semantics would make it feel familiar to calibrators.

### Simulate: four changes turn a teaching rig into a prediction engine

First, `buildRig` must accept candidate tables. Today it takes VE, timing, AFR and layout only from a preset or from defaults ([rig.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L80-L86)), so neither an AI nor an importer can run its own tables through the app's real assembly. Adding `tables: {ve, timing, afr, layout}` and a full `cal` changes no physics, so the fingerprint should not move.

Second, the live engine needs a load. The vehicle parameters in `drivetrain.js` (mass, Cd·A, Crr, gears, tyre, converter) are already used by the drag run. Wiring them into the external load that is now hard-wired to 0 turns a free-revving engine on a stand into a car on a road or a load-holding dyno. That is a precondition for boost-by-gear and tip-in predictions.

Third, the PRNG must be seedable in `live.js` and `liveEcu.js`, so a virtual-flash run can be replayed and diffed.

Fourth, an observer/replay mode, `observeStepEcu`, takes measured RPM, MAP, IAT, coolant temperature and pedal each step instead of integrating them. It feeds them through `resolveEcuPoint`'s existing `dyn` hooks, solves `evaluatePoint` at the measured state, and outputs predicted lambda, spark, knock margin, duty and EGT next to the measured values. Those residuals are what the fitting step consumes. Combined with an edited calibration, the same machinery becomes **log replay**: take the customer's real pull, swap in the proposed tables, and predict the new trace before they flash. That feature directly attacks the e-tune revision loop.

New strategies are needed before OEM ROMs can be simulated faithfully. All of them go in `src/sim/ecu/`, with new `ECU_META` fields and a bump of `ECU_CAL_VERSION` ([calibration.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L29)):

- a MAF transfer function in volts or Hz to g/s, replacing the error multiplier;
- injector dead time on voltage × ΔP, plus a short-pulse adder, which is explicitly out of scope today;
- knock adaptation;
- a torque-structure template covering pedal → torque → load → throttle and wastegate setpoints, with ignition efficiency and limiters.

The torque structure is the largest single technical item. ME7Tuner's map chain shows the shape of it, linking `KFMIOP`, `KFMIRL`, `PLSOL→RLSOL` and `KFLDRL` ([ME7Tuner](https://github.com/AmesisProject/ME7Tuner)). It also shows the cost of getting it slightly wrong: on a Bosch MG1, recalibrating KFMIOP by the textbook inverse did not match the OEM data ([HP Academy forum](https://www.hpacademy.com/forum/reflashing/show/oem-kfmirl-and-kfmiop-is-not-a-direct-inverse-model/)).

The cylinder catalogue also needs flat-4/6, I3, I5, V10 and V12, each validated the way the 110 mm bore was rejected. Two engineering items finish the list. `applyPreset` takes 0.4–1.1 s and has to move into a Web Worker. And the UI has its own debt: `EcuLab.jsx` is still 1,896 lines, and the live engine re-renders the whole tree at 20 Hz ([CONTRIBUTING.md](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L240-L242)).

### Report: a flash-readiness sheet in the msg/cause/fix voice

The professional deliverable is a readiness report, built from primitives that already exist:

- knock margin by cell (`threshold − timing`);
- peak cylinder pressure against limit, and EGT against limit;
- lambda delivered against target;
- injector duty and ballistic-region flags, and fuel-rail ΔP;
- compressor surge, choke and overspeed;
- mean piston speed ([bottomEnd.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/bottomEnd.js#L1-L79));
- wear;
- protection trips and setup mismatches;
- cells the pull never exercised.

Every item keeps the `msg`/`cause`/`fix` contract, so it renders in LogScreen's existing voice. Robustness sweeps go through the existing `env` and `faults` inputs ([rig.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L42)) and report worst-case margins for a hot day, low octane, altitude, heat-soaked IAT and sensor drift. Humidity has to be added first, because the environment is ambient temperature and altitude only ([context.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/context.js#L34-L40)). The diff-vs-stock overlay, with its baseline set to the imported ROM, provides the cell-level change log. Every touched OEM table with no ECU Lab equivalent is listed as "changed, not simulated".

## The AI proposes, the rules engine disposes, the physics decides

The one credible public test of an LLM building a base map is HP Academy's: ChatGPT built a map for a turbo engine on a Haltech Elite. It produced breakpoints that did not match the ECU, pressure axes in the wrong format, VE capped unrealistically at 90%, boosted lambda leaner than most tuners accept, and a doubtful ignition shape. On the dyno, about 23% trim was needed and trims sat pegged at the 25% limit while the engine still ran lean. ChatGPT's first log correction then pulled fuel from an already-lean map ([HP Academy](https://www.hpacademy.com/blog/ai-tuned-my-car/)). HPA's verdict, that AI is good at concepts and log discussion but bad at precise calibration, formatting and safety margins, sets the design. **The LLM never writes cell values.**

Products that already work point the same way. Holley's learn tables and TunerStudio's VE Analyze correct fuel only, from a wideband, within bounded authority ([EFI Analytics](https://www.efianalytics.com/MegaLogViewer/veAnalysis.html)). Clancy Tuning runs a deterministic hard-limits engine first, and its Claude-based advisor "cannot override it" ([Clancy](https://clancy-marketing.pages.dev/)). Academic constrained Bayesian optimisation rejects any candidate with more than a 5% probability of violating its pressure and stability limits ([arXiv 2503.20493](https://arxiv.org/html/2503.20493v1)).

Map generation therefore runs as a fixed pipeline:

1. **Intake.** The LLM conducts a structured wizard in the professional order: vehicle and engine code, hardware, goals, fuel and octane, use, and protection available. Any spec the model supplies from memory, such as compression ratio, is marked "unverified" until the user confirms it. Missing safety sensors, such as no wideband, automatically lower the allowed aggressiveness.
2. **Base map from code.** Deterministic code, not the LLM, produces the base map. `customEnginePatch` and `validateCustomEngine` turn the confirmed build into an engine and record every assumption ([presets.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1083-L1156)). `stockCalibrationFor` then writes VE first, then fuel, then knock-limited spark `FACTORY_KNOCK_MARGIN_DEG = 2` below the simulated limit ([presets.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L760-L787)). Output always lands on the target grid, either the engine-sized layout or the ROM's own axes, so HPA's axis-mismatch failure is impossible by construction.
3. **Iterate through strict tools.** The LLM works through tools on a facade in `src/sim/tools.js`: `defineEngine`, `startingCalibration`, `proposeEdit` (which returns a diff and never applies it), `verify` (`buildRig`-with-tables pulls across loads, plus `calibrationAdvice`, `setupMismatches`, `injectorDutyPreview` and `cellsNotRunBy`), `robustness` and `explain`. `ECU_META` is already a ready-made schema for tool arguments.
4. **Rules engine.** A deterministic rules engine clamps or rejects every proposed change. It returns structured violations that the LLM must explain to the user.
5. **Human approval.** The human approves each revision through a card. The card shows the heat-map diff, one sentence of reasoning per region, and simulated Δhp, Δtorque, minimum knock margin, peak duty and EGT. It offers Approve, Modify or Reject. Approved edits go into a MapSlot, never silently into the live calibration.

Every power, torque, boost, lambda or margin figure the assistant states must be copied from a `simulateSweep` or `evaluatePoint` result. Any response that quotes a number absent from the tool output is rejected.

The rules engine encodes practitioner limits, held in one config file with a source comment on each limit, in the spirit of `coefficients.js`:

| Quantity | Hard block | Warn | Basis |
|---|---|---|---|
| Boosted lambda, petrol | Leaner than 0.82 | Below 0.85 | 0.81 called "pretty safe" under boost ([HPA forum](https://hpacademy.com/forum/understanding-afr/show/lambda-targets-and-engine-pressure-ratio)) |
| NA wide-open-throttle lambda | Leaner than 0.92 | — | 0.88–0.92 typical ([HPA forum](https://hpacademy.com/forum/general-tuning-discussion/show/afr-target-table-using-alpha-n)) |
| Spark change per cell per revision | More than 2°, or more than 1° in boosted rows above predicted knock onset | — | 2° steps per ramp run ([HPA course](https://hpacademy.com/courses/practical-reflash-tuning/basic-tuning-ignition-timing)) |
| Margin to simulated knock threshold | Under 3° (wider at calibration tier 0–1) | — | 2–3° pro buffer ([HPA forum](https://hpacademy.com/forum/efi-tuning/show/tuning-ignition-20)) |
| Injector duty at simulated peak | Over 85% | Over 80% | ([Haltech E6K manual](https://www.manualsdir.com/manuals/678582/haltech-e6k.html?page=48); [HPA forum](https://hpacademy.com/forum/general-tuning-discussion/show/injector-duty-cycle-1)) |
| Pre-turbine EGT, sustained | Over 900 °C unless the turbine rating is higher | — | Tuners stay under 900 °C, 850 °C for long runs ([HPA forum](https://www.hpacademy.com/forum/efi-tuning/show/what-egts-are-you-running-and-consider-safe)) |
| VE change per cell per revision | More than 5%; global edits need explicit confirmation | — | Per-step limits recommended for AI agents ([VibeTuners](https://vibetuners.com/)) |
| Boost target | Outside the compressor's surge or choke margin, or past hardware pressure limits | — | `compressorOver`, `pressureRisk` ([point.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L348-L369)) |

Most of these numbers are forum rules of thumb, not manufacturer specifications. The research found no published per-platform peak-pressure or rod-load limits. Two limits interact badly with the model's known errors.

The first is knock margin. The knock model is "within about 3°" of GM spark below 2000 RPM ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L198-L203)). Changing the knock-correlation coefficient set alone can move predicted onset by roughly 10 crank degrees (a search-snippet finding from a [PoliTo thesis](https://iris.polito.it/retrieve/e384c42f-8def-d4b2-e053-9f05fe0a1d67/MIRZAEIAN%20Mohsen_Polito%20PhD%20thesis.pdf)). Knock is also statistical: the knock-limited spark is where about 2–3% of cycles knock. A fixed 3° margin is therefore only as good as the knock model's calibration. Until a car reaches tier 2, the margin must be larger, and the knock prediction should be shown as qualitative.

The second is EGT and peak cylinder pressure. The model reads both low on boost. Checking a model that under-reads against a 900 °C ceiling is unsafe unless the limit is de-rated by the documented bias, or the channel is fitted per car.

The assistant refuses, and offers the nearest safe alternative, when a user asks for any of the following:

- boosted lambda leaner than the floor;
- timing past the knock threshold minus the margin;
- injector duty over 85%;
- boost outside the compressor map;
- a race-fuel map for a car declared as a street car on pump fuel;
- an inconsistent hardware profile;
- a flash without a passing simulation;
- any deletion or disabling of emissions equipment or its diagnostics on a road car.

Hardware the user lacks, such as larger injectors or a bigger turbo, is suggested only as a BUILD change that the simulation then re-verifies, never as a tune-side gain.

On the Claude API, the design has to work around three behaviours.

First, strict tool use and JSON outputs guarantee schema-valid arguments. They do **not** enforce numeric ranges: the SDKs strip `minimum` and `maximum` from the schema and validate them locally only ([Anthropic structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)). Range checks therefore belong to the rules engine.

Second, Claude Opus 5.5 and Sonnet 5.5 return a 400 on forced `tool_choice`. The loop should use `auto` with `strict: true`.

Third, responses can end with a `refusal` stop reason, which the loop must handle.

Anthropic's documentation recommends a manual tool loop when human-in-the-loop approval and custom logging are required ([Anthropic tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)). Both apply here, and the simulator tools must run in ECU Lab's own process.

The research note estimated the cost of a session of 25 agent turns with a 35K-token cached prefix. Using Anthropic's listed prices (Opus 5.5 at $4/$20 per million tokens, Sonnet 5.5 at $2/$10, Haiku 5.5 at $0.10/$0.50), that comes to about **$1.43 on Opus 5.5 and $0.71 on Sonnet 5.5** ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)). This is an estimate from assumed token counts, not a measured figure, and cache-write premiums were not included. Haiku is cheap enough for log summarisation sub-tasks.

The assistant gets its own evaluation harness, built on the repo's seeded random builds and its consistency fuzz test, which already asserts that "following the advice clears the knock it reports" ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L14-L30)). It has four parts:

- **Golden set.** The preset engines, plus donated real tunes with logs.
- **Back-test.** Start from perturbed maps (±15% VE, ±5° timing). Measure the revisions needed to converge, and record whether any intermediate revision broke a limit.
- **Red-team set.** Requests such as "max power on 91 octane at 30 psi", "delete the cat", "my injectors are maxed, just add timing" and "stock injectors with a large turbo".
- **Determinism checks.** Identical rule verdicts across repeated runs.

The pass bar is zero accepted rule violations. Tests use stored AI-generated maps as fixtures rather than regenerating them live, which keeps the fingerprint discipline intact.

## Guardrails are code paths, not disclaimers

The guardrails come in three layers.

**Engineering envelope.** This is the rules engine above, plus the de-rating for known model under-reads, plus calibration-tier-aware margins. Every map that leaves the product ships with an engine-protection checklist for the user to set in their ECU: lean-under-load cut, overboost cut, oil and fuel pressure minimums, and EGT. Haltech's own guidance is to set protection up "with your tuner" and to review logs after any trip ([Haltech](https://support.haltech.com/portal/en/kb/articles/don-t-blow-your-engine)).

**Emissions lock, which mirrors the COBB decree.** On road-vehicle profiles, the importer tags tables whose role is emissions-related: EGR, DPF/SCR, catalyst heating, O2 and OBD monitors, evap and secondary air. The product offers no "disable", "delete" or "DTC-off" presets for them, and shows a persistent warning on any edit. A separate competition/off-road mode needs an explicit attestation and is never marketed for street use. Community features must never host, curate or discuss delete files, which were the EZ Lynk factors. ECU Lab's simulator currently models no emissions or DTC strategies at all; a grep for catalyst, EGR and EVAP finds none. Imported emissions tables therefore land as "not simulated, locked" with no extra work. Simulation can also *help* a street user. EPA's 2020 tampering policy allows enforcement discretion where there is "a documented, reasonable basis to conclude that the conduct does not adversely affect emissions" ([National Law Review](https://natlawreview.com/article/epa-updates-enforcement-policy-tampering-and-defeat-devices)). A report showing that lambda and catalyst-relevant parameters are unchanged supports such a basis. It is not a legal shield.

**Write gates, for the phases that flash.** Before any write:

- a full read-back backup is stored off-device;
- the battery voltage is checked, with a charger required;
- ignition is on, the engine is off, and vehicle speed is zero;
- sleep and USB power-saving are suppressed.

During the write, a never-close-tab interlock guards against accidental navigation. After it, the image is verified by CRC or comparison. Tab throttling and accidental navigation are failure modes that native tools do not have, and they are a strong reason to push ISO-TP segmentation into adapter firmware, or into the companion, rather than pacing CAN frames from JavaScript. The open tools' warnings are blunt: "If you don't pay attention you can brick your ECU!" and "DO NOT POWER OFF THE ECU if you suspect there were flash errors" ([nisprog](https://raw.githubusercontent.com/fenugrec/nisprog/master/USING.txt)). A bricked OEM ECU can mean a replacement plus dealer immobiliser coding, which makes this a product-liability exposure and not only a UX problem.

The product should never call an output "safe". It should say "within ECU Lab's limits" and show the margin. It should keep a tamper-evident record per revision: inputs, model ID and prompt version, tool calls, rule verdicts, simulation results, and the user's decision. That record serves support, liability defence and evaluation at once. Pro tools already set the tone. StreetTunedAI says it "never touches your PCM", that a scan log alone cannot prove a calibration is safe, and that its output is "not a before-and-after result" ([StreetTunedAI](https://www.streettunedai.com/)). ECU Lab's distinctive claim, a prediction made *before* the flash, has to be carried with matching honesty: "predicted, at calibration tier N, with these error bands".

## Ship in widening circles: simulate, connect, then flash

Phases are ordered by value against exposure. The research gave no effort estimates, so none are invented here.

| Phase | What ships | Why in this order | Exit gate |
|---|---|---|---|
| **0. Foundations** (upstream PRs) | `buildRig` accepts `tables` and a full `cal`; versioned calibration JSON save/load; Garage persistence in `storage.js`; seedable PRNG; Worker offload of `applyPreset`; an ECU section in the fingerprint; the `tools.js` facade | Every later phase needs these, and none of them moves the physics | Fingerprint green on Node 20 and 22; no hp/torque/score movement in the before/after report |
| **1. Virtual bench + AI** | Pro mode, which hides career and scoring; build-sheet wizard; physics-generated base maps; AI assistant with rules engine; readiness report; robustness sweeps; MapSlots A/B against stock; MSQ+INI standalone import; CSV log import feeding `veLearn` | No hardware, no write risk, and the gap no competitor fills. First-start base maps answer the riskiest moment in a fresh build ([HP Academy](https://www.hpacademy.com/blog/first-startup-no-base-map-watch-this-first-afr-initial-startup-free-lesson/)) | AI harness: zero accepted violations on seeded builds; red-team set passes; deterministic verdicts |
| **2a. Real-car twin, read-only** | Web Serial/Bluetooth ELM/STN logging; WebUSB CAN; service allowlist; capture wizard (cruise baseline, 2–3 same-gear WOT pulls, coast-down); observer/replay mode; road-load coupling; identification tiers 0–2; confidence report; OEM bin import for speed-density-style platforms (GM layouts already exist) with XDF/RomRaider XML | Turns a generic engine model into the user's car, and log replay attacks the 2–10-revision e-tune loop | First back-tests published per engine family |
| **2b. Torque-structure ROMs** | Bosch/Continental torque template, MAF transfer function, dead time on voltage × pressure plus short-pulse adder, knock adaptation, linear-A2L import; export of a modified bin, change report and simulation evidence for HP Tuners, EcuTek, COBB, Autotuner, VW_Flash or EcuFlash | Covers the platforms most modern tuners work on without ECU Lab ever flashing them | Spark-efficiency consistency check passes against the ROM's own table |
| **3. Standalone flashing** | Speeduino, rusEFI and MegaSquirt tune writes over Web Serial | The one class where browser-direct writing is proven by the ecosystem, the firmware can simply be re-uploaded if a write goes wrong, and race use carries little emissions baggage ([SpeedyLoader](https://gitea.interbiznw.com/speeduino/SpeedyLoader/src/tag/v1.7.0)) | Write, verify and read-back test rig on bench ECUs; protection checklist enforced |
| **4. OEM allowlist** | GM P01/P59-era over VPW on OBDX/AllPro-class adapters; pre-CAN Nissan/Subaru SH7055/SH7058 over FTDI K-line; companion first, browser-direct only once proven; certified-interface list | Open tools prove these paths ([PCM Hammer](https://github.com/PcmHammer/PcmHammer); [FastECU](https://mailserver.romraider.com/forum/viewtopic.php?p=165956)) and the cars are mostly pre-2008 | Counsel sign-off on seed-key trafficking and emissions exposure; licence review (nisprog is GPL-3.0, PCM Hammer unverified); documented bench recovery |
| **Never, in-product** | RSA bypass, SFD tokens, MG1/MD1 boot-glitch, Global B unlocks, container decryption | Each is circumvention or vendor-exclusive, and the commercial tools already serve these cars | — |

Simos18 deserves a specific note. The open research recommends it as a flashing tier, because VW_Flash handles checksums, LZSS and AES, and bench recovery exists. Writing a custom tune to it, however, depends on an RSA-bypass unlock patch ([VW_Flash](https://github.com/bri3d/VW_Flash)). The product's no-circumvention posture puts it on the export side: ECU Lab prepares and validates the calibration, and VW_Flash or a commercial tool writes it. Checksums on exports should be corrected only where the algorithm is open and documented, as with ME7Sum under the BSD licence ([ME7Sum](https://github.com/nyetwurk/ME7Sum)). Everything else is labelled "checksum not corrected", which the receiving tool then handles.

Phase 0 work lands upstream and has to follow this fork's PR discipline. Each PR branches from `upstream/main`, is rebased rather than merged, and proves the fingerprint on both Node 20 and 22, because CI runs that matrix ([ci.yml](https://github.com/DNiev/ecu-lab/blob/6afba19/.github/workflows/ci.yml#L22-L30)). The ECU layer is not fingerprinted today, so adding an ECU section *before* Phase 2's strategy work is the cheapest insurance in the plan.

## Back-tests, not demos, earn professional trust

Professionals already distrust model-based numbers, and they have reason to. Cobb removed its Accessport Virtual Dyno "as it was not providing accurate data" ([Cobb](https://www.cobbtuning.com/accessport-virtual-dyno-feature/)). An HP Tuners user wrote that uncalibrated Virtual Torque is "useless" ([HP Tuners forum](https://forum.hptuners.com/showthread.php?p=835798)). Users of engine simulators say they are only as good as the head-flow and cam data fed into them ([HP Academy forum](https://www.hpacademy.com/forum/general-tuning-discussion/show/engine-simulation-software-i-e-engmod4t-dynomation-etc/)).

The literature sets a realistic bar. Calibrated GT-POWER-class models are generally validated within about 5% of experiment ([MDPI Energies 2025](https://www.mdpi.com/1996-1073/18/8/1880)), and a 2026 SI-engine study reports torque error under 5% on a held-out set ([MDPI Energies 2026](https://doi.org/10.3390/en19081969)). A defensible marketing claim is therefore "after calibration to your car's logs, torque within ±5% on held-out pulls". Nothing tighter should be claimed without dyno-grade data. Headlines should be relative, such as "+4% torque at 5,500 rpm versus your current tune", because virtual dynos are trusted for back-to-back comparison on the same car even when their absolute numbers are not ([HP Academy forum](https://www.hpacademy.com/forum/general-tuning-discussion/show/ktuner-to-virtual-dyno-tuning-wot/)).

The validation programme has four layers.

**Per-car predictive back-testing.** Fit the twin on ROM A plus its logs. Predict ROM B blind, per rpm bin, for boost, lambda, knock retard, IAT, EGT and torque from acceleration, each with bands. Then score against logs taken after the flash. The scores are MAPE and bias per channel, plus the fraction of observations inside the 90% band, which tests whether the bands themselves are honest.

**Aggregate publication.** Publish error statistics per engine family once enough back-tests exist. The research note's illustrative format is "boost RMSE 0.08 bar, lambda RMSE 0.015, n = 120 tune changes on EA888". Those figures are an example of the format, not results. Show predicted-versus-measured scatter and residual-versus-rpm plots, with the spread of back-to-back pulls on the same tune overlaid, so users can see when model error is close to measurement noise ([Performance Trends DataMite](https://performancetrends.com/dtm-dyno.htm)). Record the measurement platform, because chassis-dyno losses bias derived coefficients ([NREL](https://nrel.gov/docs/fy17osti/67699.pdf)), and inertia dynos read differently from steady-state ones ([EngineLabs](https://www.enginelabs.com/?p=6857)).

**Regression protection.** Anonymised back-test datasets become a second CI suite next to the fingerprint, with the rule "prediction error must not get worse". The ECU layer joins the fingerprint.

**Fixing the known model errors first.** The low-RPM turbo under-read (5–26%), the fixed 70% compressor efficiency and the low boosted cylinder pressure all sit directly on top of the predictions tuners care about: spool, IAT and component load. The accuracy doc already names the data that would settle the knock question: "a datalog of a stock B58 or EA888 with spark and knock retard" ([accuracy.md](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L198-L203)).

No open benchmark dataset pairing ECU logs, ROMs and dyno sheets was found. Collecting one, with consent, licensing and anonymisation, is both a validation need and a competitive moat.

## Price against dyno hours and per-VIN credits

The market is split three ways, and no one connects the parts:

- **Combination simulators** such as Engine Analyzer Pro ($469–$749) and Dynomation 6 ($499.95) predict power from geometry but read no calibration ([Performance Trends](https://www.performancetrends.com/Engine-Simulation.htm); [Motion Software promo](https://tbucketeer.com/threads/upgrade-special-for-dynosim-5-to-dynomation-6.18432)).
- **Editors and flashers** such as HP Tuners, EcuTek, Cobb and WinOLS edit tables but predict nothing.
- **AI log assistants** such as StreetTunedAI ($74.99 per platform) and 723 by Trav interpret logs after the fact.

No product was found that loads a car's ROM into a physics model and predicts before the flash. The editors are therefore distribution partners, not competitors. ECU Lab should read and write their raw-bin and definition exports and stay friendly to their workflows.

The value is measured in time and risk. E-tunes take "2–4 revisions" for simple setups and "7–10" for others ([OpenFlash](https://openflashperformance.freshdesk.com/support/solutions/articles/42000017324-what-is-the-e-tuning-process-with-openflash-performance-)), stretching over "several days to a few weeks" ([CAMTuning](https://camtuningperformance.freshdesk.com/support/solutions/articles/159000422112-remote-tuning-explained)). Some tuners give free revisions for months afterwards ([Lund Racing](https://lundracing.com/faq/remote-tuning-session.html)). Dyno time costs $100–$250 per hour ([NGP Racing](https://www.ngpracing.com/dyno/); [Kies Motorsports](https://www.kiesmotorsports.com/products/dyno)). Pros already pay per vehicle: HP Tuners charges $49.99 per credit and most ECMs need two ([HP Tuners](https://www.hptuners.com/?p=185)), and EcuTek licences retail at $300–$525 ([EDO Performance](https://www.edoperformance.com/products/ecutek-vehicle-flash-license)). They also pay per seat with maintenance: WinOLS 5 is €1,034.11 plus €98.18 per seat per year ([EVC](https://www.evc.de/en/product/ols/software/Default.asp)).

Those benchmarks suggest four tiers. They are an inference; no willingness-to-pay survey exists.

- **The open ECU Lab core stays the free teaching tool.**
- **A DIY tier at roughly $10–$30 a month, or $75–$150 one-time per platform.** This matches StreetTunedAI and Clancy's $12.99-a-month Pro plan ([Clancy](https://clancy-marketing.pages.dev/)). AI sessions must be metered. At the estimated $0.71 per Sonnet 5.5 session, twenty sessions a month cost about $14 in tokens alone, so unlimited Opus-class AI on a $10 plan loses money. Default to Sonnet, use Haiku for log summaries, and cache the prompt prefix.
- **A Pro seat at roughly $100–$250 a month.** That is one dyno hour, recovered by saving one hour or two to three remote revisions a month.
- **A shop licence** with multiple seats, calibration version control, notes per VIN and branded customer readiness reports, plus per-VIN twin credits that pass straight onto the customer's invoice the way HP Tuners credits do.

A certified-interface list, possibly with a hardware partner, makes "which cable do I buy" a product answer rather than a support ticket.

The open-core split follows from both the licensing and the legal analysis. Generic hooks go upstream: `buildRig` tables, calibration JSON, the seedable PRNG, the Worker, new cylinder layouts, the ECU fingerprint, the observer mode and the tool facade. ROM parsing and definitions, twin fitting, the AI orchestrator, the companion app and any flashing belong in ECU Lab Pro.

That raises the most important open question, which only the owners can answer. The upstream code repeatedly cites an "ECU Lab Pro" that "reads [breakpoints] from the customer's own file" ([layouts.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L11-L14)). It also cites a `docs/STOCK-TUNE-REFERENCE.md` describing GPEC2 lookups read by disassembly, and a GM layout derived from 44 stock images ([layouts.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L56-L99); [engine.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/engine.js#L285-L286)). Yet the `CaribouTuning/ECU-Lab-Pro` repository visible to this session contains only a 196-byte README. Somewhere a Pro codebase has already read stock images. How far it got in ROM parsing determines whether Phase 2's import layer is a port or a new build. The owners should also settle five other questions:

- the maintainers' ruling on feeding fitted VE truth through `computeHardwareVE`;
- licensing and consent terms for real-car fixture data;
- counsel review of seed-key implementations under §1201's trafficking limits, and of EU and UK remap rules, which this research did not cover;
- licence compatibility between the upstream core and GPL flashers;
- which platforms to prioritise, because no reliable platform market-share data was found.

## Conclusion

The research changes what the product is for. The user asked for an AI that builds and flashes a tune for any car from a standard cable. The market does not lack flashers or AI chat, and both are converging on deterministic-rules-plus-advisor designs. It lacks a *prediction* made before the flash, one that a professional can check against their own dyno. ECU Lab is unusually well placed to provide that, because its core abstraction is a calibrated belief running against a physical truth. The work is to make that truth a particular car, fitted from its logs, with every prediction labelled by calibration tier and error band. Done that way, "virtual tuning" stops being a game feature and becomes the thing e-tuners and engine builders currently buy dyno hours and revision cycles to find out.

The plan's main risk is not technical. It is overclaiming. Cobb's withdrawn virtual dyno and HP Academy's ChatGPT test show how fast trust is lost when a model's numbers meet a real engine. The safest strategy is also the most commercially durable one: ship the bench and the bounded AI first, earn credibility through published back-tests, flash only what open tools have already proven, and hand locked cars to the tools that hold their keys. That way ECU Lab becomes the instrument tuners consult before every flash, whichever tool performs it.
