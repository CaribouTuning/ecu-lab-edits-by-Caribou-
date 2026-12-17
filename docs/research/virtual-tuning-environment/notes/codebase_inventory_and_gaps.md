# ECU Lab codebase inventory and gap analysis for a "virtual tuning environment" (upstream v1.13.0)

Scope: what ECU Lab already provides toward a "virtual tuning environment" (upload a real ROM or plug in the car, tune it in a simulated twin, predict behaviour before flashing), and what would have to be built.

Everything below describes upstream `DNiev/ecu-lab` at v1.13.0, commit `6afba19b1f9d9456023fd20cee60f3c443ffec5d` (worktree `/tmp/claude-0/s/782203948841/scratchpad/upstream`, read only). Citations are permalinks to that commit: `https://github.com/DNiev/ecu-lab/blob/6afba19/<path>#L<line>`. Timings marked "local benchmark" come from scripts I ran in Node 22.23.5 against that worktree (`/tmp/claude-0/s/782203948841/scratchpad/bench/bench.mjs`, `bench2.mjs`). They were not taken from any document.

The sibling repo `/home/user/ECU-Lab-Pro` (`origin` = `github.com/CaribouTuning/ECU-Lab-Pro`) holds one commit, "Initial commit". Both its branches (`main`, `claude/loving-knuth-8cud5v`) contain only a 196-byte README: "A paid version of Caribou ECU Lab that allows engineers, tuners, and engine builders to get their hands on a complex physics simulator without needing to spend thousands of dollars!" (local `git ls-tree`, 2026-12-17).

---

## 1. What is the simulation architecture (src/sim/*.js), and what does each module take in and give out?

### Takeaway
The physics is a pure-function JS library with no React and no DOM. Its core is `evaluatePoint`, one steady-state operating point solved from a crank-angle-resolved closed cycle. Around it sit a turbo/supercharger induction solver, a hardware-to-VE airflow model, a steady dyno sweep, a 20 Hz crank-dynamics "live" engine and a quarter-mile vehicle model. It works in SI units throughout and is already reused headless, by a Discord bot and by career grading. That makes it a credible engine "plant" for a digital twin, but its geometry is generic (one cam-duration number, catalogue turbos), not a twin of any one engine.

### Cited Findings
- **Design rule.** "Nothing adds horsepower". Every part has to change airflow, pressure, temperature or fuel delivery, and power falls out of the physics — [README.md:31-39](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L31-L39); [CONTRIBUTING.md:16-35](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L16-L35).
- **Units are SI**: kPa, K, grams, ms, J, Nm, Pa, g/s, W — [README.md:82](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L82); [constants.js header](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/constants.js#L1-L15).
- **No React anywhere in `src/sim/`**, "which is what makes the physics testable in plain Node and reusable outside this UI" — [src/sim/index.js:1-10](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/index.js#L1-L10). The public API has 379 named exports (local count via `Object.keys(await import('src/sim/index.js'))`).
- **Module map** (README's own, [README.md:96-133](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L96-L133)), plus what I read in each file:
  - `point.js` — `evaluatePoint(input)` ([L134](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L134)). Inputs ([`PointInput`, L28-L72](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L28-L72)): rpm, mapKpa, boostPsi, `veVal` (what the ECU believes), `veActualVal` (true filling), `timingVal`, `afrCommanded`, fuel `{stoich,density,lhv,octane}`, mods, mafScalar/mafErrorBase, injectorCc vs ecuInjectorCc, `derived` engine, compressor/turbine, optional `empKpa`, nitrous, blower, and an optional `ecu` context (`EcuPointContext`, L74-L130). Output is a full datalog record ([return at L410-L470](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L410-L470)): hp, torque, maf, map, iat, airCharge, trimPct, knock `threshold`/`margin`/`knockPull`, MBT, EGT, IMEP/BMEP/FMEP/PMEP, EMP, BSFC, peak pressure and its angle, MFB50, burn duration, residual fraction, effective CR, knock integral, end-gas K, and risk flags (`fuelLimited`, `leanRisk`, `richRisk`, `valveRisk`, `egtRisk`, `pressureRisk`, `mafFlag`, `compressorOver`, `injMismatch`).
  - `cycle.js` — closed cycle on a crank-angle grid from IVC to EVO: Wiebe heat release, slider-crank volume, `∮p dV`. The knock autoignition integral uses Kalghatgi's octane index (`runCycle` L188, `knockLimitedSpark` L517, `octaneIndex` L499, `mbtForCell` L803) — [src/sim/cycle.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/cycle.js#L1-L60); [README.md:47-58](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L47-L58). Integration step: "two crank degrees at a time" — [README.md:49](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L49).
  - `engine.js` — `deriveEngine(cfg)` turns bore, stroke, CR, configuration, materials, cam, springs, valvetrain and journals into `DerivedEngine` (displacement, flame factor, overlap, float RPM, friction geometry…) — [L263-L346](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/engine.js#L263-L346).
  - `airflow.js` — `computeHardwareVE(cfg, mods, hw, axes)` is "the ONLY place hardware is allowed to change how the engine breathes" (L51). `partLoadVeFactor` (L87) is a gas-exchange law, not a fitted one — [src/sim/airflow.js:1-110](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/airflow.js#L1-L110).
  - `manifold.js` — `bestPowerAfr`, `peakMapKpaOf`, `reachableKpa` ([L29-L66](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/manifold.js#L29-L66)).
  - `turbo.js` — `solveInduction` (L163) balances turbine against compressor power, with the wastegate target as a ceiling. Also `turbineBackPressureKpa` (fixed-area nozzle, L53), blowdown pulse recovery (`exhaustPulsePressureKpa`, L68), and `inductionAtMap` for part throttle (L332) — [src/sim/turbo.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/turbo.js#L1-L60).
  - `compressorMap.js` — "parametric island rather than a digitised one": peak efficiency at a design flow/PR, an elliptical fall-off, a surge line and a choke line — [L1-L27](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/compressorMap.js#L1-L27).
  - `blower.js` / `blowerPreview.js` — Roots, twin-screw and centrifugal superchargers, with drive power charged to the crank ([blower.js:173 `solveBlower`](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/blower.js#L173)).
  - `nitrous.js` — N₂O chemistry, bottle vapour pressure and thermal state (`stepBottle` L183), jet flow — [src/sim/nitrous.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/nitrous.js#L1-L64).
  - `thermo.js` — charge temperature with a fixed 70% compressor efficiency, residual fraction, evaporative cooling, fuel dew point, rich-flame products, dissociation, exhaust temperature — [src/sim/thermo.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/thermo.js#L33-L448).
  - `friction.js` — Sandoval–Heywood component friction (SAE 2003-01-0725) and pumping FMEP from exhaust minus intake pressure — [L1-L32](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/friction.js#L1-L32).
  - `knock.js` — only `chargeIndexOf`. The knock limit itself lives in cycle.js — [L1-L22](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/knock.js#L1-L22).
  - `bottomEnd.js` — piston/rod rating by mean piston speed (21 / 25 / 27 m/s) — [L1-L79](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/bottomEnd.js#L1-L79).
  - `sweep.js` — `simulateSweep` (L190) is a steady-state pull at a fixed `loadKpa` from 1500 RPM to redline in 100 RPM steps (L24-L28). It returns `{points, events, wear, peakHp, peakTq, loadKpa, needsMafRecal}` ([L176-L190, L692](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L176-L192)). The event log carries 36 event types, each with `msg`/`cause`/`fix` (`ballistic, bearing, blower, boostctl, bottle, cam, compressor, dutyprot, egtprot, falseknock, float, fuel, fueltype, iatprot, injscale, knock, knockprot, lean, leanprot, limiter, maf, mapsensor, misfire, nitrousknock, nitrouslean, nitrouswindow, oilprot, overboost, pressure, rail, rich, torquelimit, underboost, unheardknock, valve, wideband`; local grep of sweep.js and ecu/ecuEvents.js).
  - `rig.js` — `buildRig({preset, build, cal, env, faults})` assembles a whole engine on the dyno "exactly the way the app assembles it", so code outside the UI (tests, the Discord bot) runs the same pull. It exposes `.pull(loadKpa)`, `.dutyPreview()` and `.liveCfg()` — [src/sim/rig.js:1-118](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L1-L118).
  - `live.js` — `liveStep(st, dt, input, cfg)` integrates crank dynamics. With an ECU context it hands off to `liveStepEcu` — [L158-L164](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L158-L164).
  - `drivetrain.js` — `simulateDragRun` (L328): Newton's second law with grip, weight transfer, aero, gearing and rotating inertia. It is fed by `torqueCurveFromSweep` (L247), so it uses a steady WOT torque curve, not the live engine — [src/sim/drivetrain.js](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/drivetrain.js#L1-L60).
  - `advisors.js` — `veRecommendations` (L63) and `calibrationAdvice` (L206) report, cell by cell, what the hardware tolerates for spark and mixture. "These NEVER edit anything" — [L1-L10, L163-L210](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L163-L210).
  - `scoring.js` — Tuning, Engineer and Pull scores (game-facing) — [L1-L20](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/scoring.js#L1-L20).
  - `presets.js` — 13 factory engines ([ENGINE_PRESETS L79](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L79)) and `factoryCalibration`, which generates "factory" tables from the physics ([L760-L830](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L760-L830)).
  - `hardware.js` — the parts catalogue: cylinder layouts I4/I6/V6/V8 only ([L9-L12](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L9-L12)), injectors 315–1300 cc ([L174](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L174)), 3 turbines ([L202](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L202)), 3 compressors ([L296](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L296)), blowers (L334), exhaust diameters, and bolt-on `MOD_BONUS` VE (L410).
  - `layouts.js`, `tables.js`, `veLearn.js` — see sections 3 and 5.
  - `coefficients.js` — "every empirically-tuned number… in one place". Key ORDER is hashed by the fingerprint — [L1-L28](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/coefficients.js#L1-L28). The ECU layer's numbers live separately in `ecu/ecuCoefficients.js` and are not fingerprinted — [ecuCoefficients.js:1-18](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/ecuCoefficients.js#L1-L18).
  - `acoustics.js` — engine sound derived from the cycle ("NOTHING ADDS SOUND") — [L1-L15](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/acoustics.js#L1-L15).
- **Steady state versus truth.** `evaluatePoint` separates the ECU's belief (`veVal`, `ecuInjectorCc`, sensed MAP/IAT) from physical truth (`veActualVal`, fitted injector, true MAP) — [point.js:28-40](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L28-L40). The rig always computes `veTruth` from the hardware fitted, while "the VE table stays the ECU's (possibly wrong) belief about it, which is the whole lesson of the app" — [rig.js:9-18](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L9-L18).

### Inferences
- The belief-versus-truth split is the single most valuable asset for a virtual tuning environment. A "virtual flash" is exactly "give the ECU new beliefs/commands and keep the truth fixed". The architecture already models a mis-calibrated ECU running a real engine.
- The plant is generic in its geometry. Breathing comes from one cam duration plus a reference breathing curve (`DEFAULT_VE` shape), and turbos are one of three parametric housings. A twin of a specific car therefore needs a parameter-identification layer that fits these parameters (and probably new, richer ones) to the car's data. See section 6.
- Configurations stop at I4/I6/V6/V8. Common tuner platforms such as the Subaru flat-4 (EJ/FA), I3, I5, V10/V12 and rotaries cannot be represented today.

### Gaps
- I did not re-derive the physics or audit numerical correctness. These notes describe structure and interfaces only.
- I did not check how far `cycle.js` resolves per-cylinder geometry (for example firing order or individual runner effects) beyond the opt-in `cylinderModel` (section 2).

---

## 2. What does the ECU subsystem (src/sim/ecu/) do, and what does each file take in and give out?

### Takeaway
`src/sim/ecu/` is a substantial generic "professional ECU": 156 calibration fields with metadata, sensors with transfer functions and faults, knock sensing with valvetrain noise, closed-loop boost, VVT, flex fuel, a wall-film transient, idle PID, protections and limp, torque limits, launch, map slots and a datalog. It is modelled on UpRev, HP Tuners, Haltech, Link, MoTeC and EcuTek concepts. It is a "standalone-style" strategy and does not emulate any OEM strategy.

### Cited Findings
- **Design goal.** "Take ECU Lab's calibration from three base tables to the depth of professional ECU software — HP Tuners, Haltech, Link, MoTeC, EcuTek, UpRev". The references were UpRev's Nissan Tuning Guide and HP Tuners' Switch-on-the-Fly guide — [2026-09-24 ECU calibration design:1-14](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-24-engine-management-calibration-design.md#L1-L14).
- **Contract: "No ECU context, no change."** `evaluatePoint`, `simulateSweep` and `liveStep` run the original path when no ECU context is given, and the default calibration reproduces the original model — [same spec:16-29](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-24-engine-management-calibration-design.md#L16-L29); checked by `tests/ecu.test.js` "the default calibration is the original model" ([L24](https://github.com/DNiev/ecu-lab/blob/6afba19/tests/ecu.test.js#L24)).
- **Per-file roles** (spec architecture list, [L31-L60](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-24-engine-management-calibration-design.md#L31-L60), and the file headers):
  - `calibration.js` — `defaultEcuCalibration({derived, gate, axes})` ([L110](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L110)) returns the calibration object with sections `config, fuel, injector, ignition, airflow, boost, vvt, idle, limiter, arc, nitrous, protect, sensors, torque` ([L110-L322](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L110-L322)). `ECU_META` ([L344](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L344)) describes every field (path, kind, unit, axes, range, help, `pro` flag), and the UI is generated from it. A local count gives 156 fields: 22 curves, 7 maps, 90 numbers, 21 bools, 13 enums, 3 per-cylinder.
  - `ecuTables.js` — table shapes: 1D `{x, z}` and 2D `{x, y, z}`. Reads clamp at the ends and interpolate linearly — [L1-L56](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/ecuTables.js#L1-L56).
  - `strategy.js` — `resolveEcuPoint` ([L164](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L164)) reads sensors, looks up tables at the believed load, stacks corrections and returns `{input, sensed, breakdown}`. The breakdown records each correction in order for the UI. `ecuSteadyPoint` ([L478](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L478)) iterates boost control, cams, knock and protections to a settled dyno point. `solveOperatingPoint` is at [L683](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L683) and opt-in `cylinderDistribution` at [L125](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L125).
  - `sensors.js` — the chain is physical value → part's voltage → ECU scaling. Mis-scaled MAP, wideband or thermistor, plausibility limits (0.08–4.92 V) and fault substitution "fall out of the voltage in the middle" — [L1-L30, L138-L182](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/sensors.js#L1-L30).
  - `knockSensor.js` — valvetrain noise rises with RPM² and with cam/springs. Knock signal scales with cylinder pressure. The factory threshold sits just above noise; there is a deadband and a false-knock rate — [L1-L96](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/knockSensor.js#L1-L96).
  - `boost.js` — target stack (`boostTarget` L64), gate hold versus duty for electronic or pneumatic actuators, steady gate — [L1-L123](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/boost.js#L1-L123).
  - `vvt.js` — cam targets, and VE solved at six intake phases and interpolated (`VE_PHASE_SAMPLES` 0–50°) — [L21-L69](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/vvt.js#L21-L69).
  - `fuelBlend.js` — flex blends: stoich, LHV and latent heat mix by mass, density by volume, octane on a concave curve — [L1-L46](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/fuelBlend.js#L1-L46).
  - `ecuHardware.js` — pumps (L/h at 3 bar, 13.5 V), regulators, wastegates, coils, generic injector dead time versus volts and ΔP (`injectorDeadTimeMs` L82), orifice flow versus ΔP, `fuelRail` (L112), coil energy versus dwell, oil pressure, barometer versus altitude — [L1-L181](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/ecuHardware.js#L1-L181).
  - `consistency.js` — `setupMismatches(hw, cal)` names places where the ECU settings contradict fitted hardware. It never changes a setting — [L1-L33](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/consistency.js#L1-L33).
  - `context.js` — assembles hardware (`ecuHardwareOf` L80), environment (`envFrom` L40, ambient °C and altitude only), dyno conditions (L106) and the VE truth by phase (L133) — [L1-L204](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/context.js#L1-L60).
  - `ecuEvents.js` — pull-log events for ECU actions, with the same msg/cause/fix contract — [L1-L42](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/ecuEvents.js#L1-L42).
  - `liveEcu.js` — the controllers in time (section 4).
  - `nitrousControl.js` — window, ramp and dose — [L1-L64](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/nitrousControl.js#L1-L64).
- **Spark correction stack, in order** — base table, IAT, ECT, oil, baro, ethanol, cylinder trim, IAT protection, high-det map, idle spark, overrun retard, limiter/torque retard, nitrous retard, with cranking/launch overrides. Knock control acts on top — [strategy.js:217-243](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L217-L243).
- **Fuel stack** — target from the AFR table, then multipliers for compensation map, warm-up, after-start, cranking, acceleration, cylinder and bank trims, component protection, STFT and LTFT. Closed loop runs below `openLoopKpa` above min ECT, and stands down while nitrous flows — [strategy.js:245-280](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L245-L280).

### Inferences
- The ECU layer is a reasonable "universal intermediate representation" of an ECU. Many OEM ROM maps have a recognisable home here: spark comps, warm-up, dead-time, boost duty, VVT targets, idle targets, protections. Some OEM concepts have no home at all; see section 3.
- Because ECU constants are not fingerprinted, extending this layer (OEM-style strategies) carries less CI risk than changing `COEFF`. Correspondingly it carries less regression protection.

### Gaps
- I did not trace every one of the 156 `ECU_META` entries into the physics, so I cannot confirm that every field has a physical consequence. The design doc claims they do.

---

## 3. How are calibration tables represented, how close is that to real OEM/aftermarket structures, and could a real ROM's maps be mapped onto it?

### Takeaway
The three base tables (VE %, spark °BTDC, target AFR) are plain `number[][]` on a `Layout` of RPM × load breakpoints. Load is in kPa, g/cyl or mg/cyl, and reads are bilinear with clamping. The ECU tables own their axes. The control strategy is speed-density (optionally "blend" with a MAF error, or pure MAF from the true airflow). There is no torque-based ECU structure: no driver-demand torque, no torque model, no MAF transfer function in Hz or V, no airmass-to-throttle inversion. Only two OEM breakpoint sets exist (GM P01/P59 and Chrysler GPEC2 spark), read from public stock images. The code comments say the BMW/VW computers' breakpoints "ECU Lab Pro reads … from the customer's own file", but no such reader exists in either repo.

### Cited Findings
- **Default game grid.** `RPM = [800,1500,2500,3500,4500,5500,6500,7500]`. `LOAD = [200,150,100,70,40,20]` kPa, documented as "the axis real speed-density ECUs actually use — HP Tuners indexes VE by RPM × MAP" — [tables.js:8-19](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L8-L19). Spark range −5…50° ([L69-L70](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L69-L70)). AFR is "gasoline-equivalent" ([L108-L116](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L108-L116)). The boost target is a per-RPM curve on BUILD (`DEFAULT_BOOST`, [L118-L124](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L118-L124)), not a calibration map. Open loop starts at `OPEN_LOOP_KPA = 85` ([L177](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L177)).
- **Layouts.** A `TableAxes` is `{rpm[], load[] (descending), loadUnit: 'kPa'|'g/cyl'|'mg/cyl'}`. A `Layout` holds axes for `ve`, `timing` and `afr` — [layouts.js:22-38](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L22-L38). `engineAxes` produces a 16 × 16 grid sized to the engine ([L147](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L147)). `loadFor` reads g/cyl or mg/cyl from "the air per cylinder its own VE table works out" ([L229](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L229)). `readTable` is bilinear, "held flat past the ends" ([L244](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L244)). `resampleTable` moves a table between layouts ([L261](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L261)).
- **OEM layouts present.** GM P01/P59: VE 19 × 20 on kPa, spark 29 × 25 on g/cyl, "Read from 44 stock images of six operating systems in the LS_Based_Engine_Repository through their own TunerPro definitions". Chrysler GPEC2 (2015 SRT 6.4): spark 17 × 17 on mg/cyl, "read from a stock image by disassembling the controller's own lookup code (ECU Lab Pro docs/STOCK-TUNE-REFERENCE.md)" — [layouts.js:56-99](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L56-L99). GM has "no 2-D target-mixture table", so mixture sits on the VE axes ([L84](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L84)).
- **Explicit gap for other ECUs.** "Definitions for other computers (BMW MSD80 and MG1, VW Simos18) give each table's size and units but keep the breakpoints in the car's flash, so without a stock image of that car they are not here; ECU Lab Pro reads them from the customer's own file" — [layouts.js:11-14](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L11-L14). Also "The values stay in ECU Lab's units (VE %, degrees, AFR); GM's VE table itself is grams·K/kPa on GM's charge temperature" — [docs/accuracy.md:346-356](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L346-L356).
- **Presets are reconstructions, not OEM data.** "Real OEM binaries (BMW MSD80, Siemens Simos 18.1) are not publicly available in a form this project can source or ship. These calibrations are RECONSTRUCTIONS" — [presets.js:1-14](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1-L14). The factory tables "are not checked against any maker's own calibration file here" — [docs/accuracy.md:668-669](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L668-L669).
- **Air-mass strategy.** `config.airModel` is one of `blend` ("Speed-density + MAF trim"), `sd` or `maf` — [calibration.js:458-459](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L458-L459). The MAF is a multiplicative error on the TRUE airflow: `mafNetFactor = mafErrorBase × mafScalar × (1 + mafTrim(g/s)/100)` — [strategy.js:283-287](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L283-L287). `mafErrorFactor(mods, turboOn)` is a hardware-derived error ([sweep.js:68](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L68)). `mafTrim` is a 1D % correction on g/s (`MAF_AXIS = [2..320]`, [calibration.js:41](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L41)).
- **Full list of ECU curves and maps with axes** (local dump of `ECU_META`):
  - Fuel: warmup, afterStart, cranking (all vs ECT); accel (vs TPS rate); accelColdMult (vs ECT); comp (RPM × MAP).
  - Injector: deadTime (vs battery V only); portShare (RPM × MAP).
  - Ignition: iatCorr, ectCorr, baroCorr, oilCorr (all 1D); flexAdd (RPM × MAP); dwell (vs V); knockThreshold (vs RPM).
  - Airflow: mafTrim (vs g/s); camVeCorr (RPM × cam°); pedalMap (pedal → throttle, 1D).
  - Boost: throttleScale; gearLimit; iatComp; baseDuty (RPM × target psi).
  - VVT: intakeTarget and exhaustTarget (RPM × MAP).
  - Idle: target and baseAir (vs ECT).
  - Protect: oilMinKpa (vs RPM).
  - Torque: limitByGear, limitByRpm.
  - Source for the axis constants: [calibration.js:31-43](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L31-L43).
- **Injector model.** Dead time is generic, from `injectorDeadTimeMs(volts, dpKpa)` ([ecuHardware.js:82](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/ecuHardware.js#L82)), and the catalogue injectors are only a flow rating in cc ([hardware.js:174-182](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L174-L182)). A "short-pulse adder table" is explicitly out of scope — [2026-11-06 spec:30](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-11-06-oversized-injector-cost-design.md#L30). The ballistic region is fitted, not measured (approximation 16) — [docs/accuracy.md:285-291](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L285-L291).
- **Torque control.** `torque.method` reduces torque by spark, throttle, boost or cut against `limitByGear`/`limitByRpm` ([strategy.js:563, L734](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L563)). There is no driver-demand or requested-torque structure. A grep of `src/sim` for "driver demand", "torque request", "requested torque" and "torque model" returns nothing (local grep).
- **Knock strategy.** Per-cylinder retard with step, max retard, recovery rate and delay, a min RPM/kPa window, a high-det map, and knock protection that cuts boost ([calibration.js:167-180, 258-260](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L167-L180)). A grep for "adapt", "IAM" and "octane learn" finds no adaptive learning such as Subaru IAM/DAM or BMW/VAG knock adaptation (local grep).
- **Limp and diagnostics.** `protect.sensorLimp`, `limpRpm`, `limpThrottlePct` ([calibration.js:283-285](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L283-L285)). Sensor plausibility faults exist ([sensors.js:138-182](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/sensors.js#L138-L182)). A grep for DTC/P-code/MIL/catalyst/EGR/EVAP/rear O2 finds no emissions or diagnostic strategies (local grep).

### Inferences
- **Closeness to real ECUs.** The structure is closest to a GM-style speed-density PCM (VE on RPM × kPa, spark on airmass) and to aftermarket standalones (Haltech, Link). It is far from torque-based OEM ECUs: Bosch ME7/MED17/MG1/MD1, Siemens/Continental Simos and MSD80/MSD81, Denso. Those run pedal → driver-demand torque → torque-to-airmass (load) → throttle/wastegate setpoints, with relative load (`rl`/`rlsol`) axes and MAF linearisation in V or Hz.
- **What a ROM importer needs before a real map can drive this sim:**
  - (i) Unit conversion. Examples: GM VE in g·K/kPa → %; Bosch `rl` %, Ford load or Denso load → kPa or g/cyl; lambda or EQ ratio → AFR; spark in signed units or offset bytes; deadtime vs V × kPa; IAT spark comps that are 2D vs load on GM.
  - (ii) New strategies with no home today: a MAF transfer function in V or Hz → g/s, a torque/load model, driver-demand pedal maps, an airmass → throttle model, a boost/load PID per Bosch, knock adaptation, multiple spark tables (high/low octane blending), cat protection and component-protection lambda, and DTC/limp maps.
  - (iii) Breakpoints read from the file. That last item is the thing `layouts.js` defers to "ECU Lab Pro".
- The base three tables "keep the app-wide RPM × MAP axes the whole model reads them on" for axis editing ([ECU spec:76-78](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-24-engine-management-calibration-design.md#L70-L80)). Layouts do allow per-engine breakpoints, so arbitrary OEM axis sizes are already partially supported for VE, spark and AFR.

### Gaps
- The "ECU Lab Pro docs/STOCK-TUNE-REFERENCE.md" and "Pro's GM benchmark" cited in comments ([engine.js:285-286](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/engine.js#L285-L286), [coefficients.js:45-46](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/coefficients.js#L45-L46), [airflow.js:241](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/airflow.js#L241)) are not in `/home/user/ECU-Lab-Pro`, which is README-only. There is a private or other Pro codebase that has already read stock GM and Chrysler images and disassembled GPEC2 lookups. I could not inspect it, so I cannot say how far ROM parsing has already gone.
- I did not check real OEM table definitions (XDF, A2L, EFILive or HPT) in this pass. The OEM-strategy descriptions above are general domain knowledge and should be verified by the web-research track.

---

## 4. What does the live engine (live.js, liveEcu.js) simulate in time, at what timestep and fidelity?

### Takeaway
LIVE is a 20 Hz (dt = 0.05 s) lumped crank-inertia integrator. Each step solves one quasi-steady `evaluatePoint` and runs discrete ECU loops: idle PID, boost PI, knock retard and recovery, VVT phaser dynamics, X-τ wall film with accel enrichment, trims on the sensed wideband, cranking and after-start, protections, limp and launch. It also carries a first-order manifold fill lag and turbo spool lag, and a crude coolant/oil warm-up model. It logs 51 channels for 60 s. It drives no vehicle: the external load input is hard-wired to 0, so it is a free-revving engine on a stand, not a car on a road or a load-holding dyno.

### Cited Findings
- **Timestep.** The UI dispatches `LIVE_STEP` with `dt: 0.05` every 50 ms and `input: { throttle, load: 0 }` — [EcuLab.jsx:893-899](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/EcuLab.jsx#L893-L899). The ECU loop runs once per step: "Every controller is a real discrete-time loop running at the step rate" — [liveEcu.js:1-14](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L1-L14).
- **Rotational dynamics.** `ENGINE_INERTIA = 0.18 kg·m²` ([live.js:27](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L27)). Net torque = crank − starter − cranking drag − alternator − A/C − external load, and ω integrates by explicit Euler. The limiter is averaged over the step because "This model steps twenty times a second, and a free-revving engine can gain several hundred RPM in one step" — [liveEcu.js:554-580](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L554-L580).
- **Manifold filling lag.** `fillTau = PLENUM_TO_DISPLACEMENT × 120 / rpm` — [liveEcu.js:339-340](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L339-L340).
- **Turbo spool.** First order: τ = `TURBO_SPOOL_TAU_S / flowFrac × inertiaScale`, toward the steady `solveInduction` boost. A blower is instantaneous — [liveEcu.js:384-406](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L384-L406).
- **Phasers.** Rate-limited by oil-pressure authority and locked below min oil temperature — [liveEcu.js:368-381](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L368-L381).
- **Thermal.** Coolant heats at `0.9 + crankNm/200 × 3.2` °C/s, capped by the fan setpoint, and oil follows at 0.7×. This is a heuristic, not a heat-balance model — [liveEcu.js:586-595](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L586-L595).
- **Closed-loop trims.** Run on the wideband as the ECU reads it, only when warm, not in DFCO, AE or cut — [liveEcu.js:598-610](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L598-L610).
- **Datalog.** `LOG_CHANNELS` has 51 channels: t, rpm, pedal, throttle, tps, map, sMap, boost, boostTarget, wgDuty, lambda, sLambda, lambdaTarget, stft, ltft, ae, filmFactor, pw, injOpen, duty, portPw, portDuty, deadTime, railDp, timing, knockRetard, knockV, camIn, camInTarget, camEx, idleTarget, idleAir, torque, egt, iat, ect, oil, volts, misfire, bfs, knockCount, highDet, launch, cut, nitrous, bottle, blowerRpm, veTable, and others. `LOG_LENGTH = 1200` steps, "60 s at 20 Hz" — [liveEcu.js:73-125](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L73-L125).
- **Nondeterminism.** `sensorRead` uses `Math.random()` for sensor noise ([live.js:9-10, L66](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L64-L66)), and so does false-knock detection ([liveEcu.js:494](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L494)).
- **Fixed accessory torques.** Cranking, A/C and alternator loads are coefficients (`STARTER_STALL_NM`, `AC_NM`) — [liveEcu.js:554-560](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L554-L560).
- **Steady dyno.** The dyno is a separate, steady path: `ecuSteadyPoint` at each 100 RPM step. The sweep rate used for the nitrous bottle is `DYNO_SWEEP_RPM_PER_S: 500` — [sweep.js:213-226](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L213-L226); [ecuCoefficients.js:122](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/ecuCoefficients.js#L122).
- **Speed (local benchmark, Node 22).** 1200 live steps (60 s simulated, idle, then a WOT blip, then idle) took 0.49–0.78 s on 5 engines, about 0.4–0.65 ms per step, roughly 80–120× real time.

### Inferences
- **What a "drive it before you flash it" feature needs from LIVE:**
  - (a) A vehicle/road-load or load-holding dyno coupling. `drivetrain.js` already has mass, Cd·A, Crr, gears, tyre and converter, but only the steady WOT drag run uses it.
  - (b) A deterministic, seedable RNG so a "virtual flash" run can be replayed and diffed.
  - (c) Faster-than-real-time headless scenarios. 0.5 ms per step makes a 10-minute scripted drive cycle about 6 s.
  - (d) Better transient physics if transient predictions (tip-in lambda, boost overshoot, knock on transients) are to be claimed. Euler at 20 Hz with first-order lags is coarse next to the 10 ms raster of real ECU loops.
- The DYNO's steady-state map is the strongest "predict before flashing" tool today. LIVE adds controller behaviour but has no vehicle.

### Gaps
- I did not measure integration error versus dt, or whether the model is stable at smaller or larger dt.
- I found no validation of LIVE transients against real logs in `docs/accuracy.md`. Only steady-state presets and part-load VE are compared to real data.

---

## 5. What does veLearn.js do, what log format is ingested, and is there any file import/export?

### Takeaway
`veLearn.js` implements the standard speed-density VE correction from logs, `VE_new = VE × (λmeas/λtarget) × (1+trims) × MAF factor`, with steady-state filters and weighted cell binning. It only ingests the app's own in-memory pull points and LIVE log rows. Export exists (dyno CSV and LIVE CSV). There is no import of any kind: no CSV or log import, no tune or calibration import or export, no ROM or bin handling, and no save of sandbox tunes (only career and shop saves). Hardware connection APIs (Web Serial, WebUSB, WebBluetooth) are absent, and the Electron shell is sandboxed with no IPC.

### Cited Findings
- **Formula.** `VE_new = VE × (λ measured ÷ λ target) × (1 + fuel trims) × (MAF factor)`, "HP Tuners' VE histograms, Holley's learn and Haltech's quick-tune all run on this" — [veLearn.js:1-16](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L1-L16).
- **Filters.** Steady state only (MAP step ≤ 3 kPa), ECT ≥ 75 °C, and no AE, cut, nitrous, misfire or protection. A cell needs weight ≥ 2, and a sample's share must be ≥ 0.2 — [veLearn.js:27-37, 95-118](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L27-L37). Entry points: `veSamplesFromPull` (L70), `veSamplesFromLive(rows, ve, axes)` (L95), `veCorrections` (L150), `mafErrorPct` (L191), `applyVeCorrections` (L205). The UI applies "all" or "half" — [EcuLab.jsx:1329-1331](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/EcuLab.jsx#L1329-L1331).
- **Input schema.** The LIVE row fields it reads (`sMap, rpm, running, ect, ae, cut, nitrous, misfire, protect, veTable, lambdaTarget, sLambda, stft, ltft, mafPct`) are the app's own log objects, not an external log format — [veLearn.js:95-118](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L95-L118).
- **Exports.** Dyno CSV, RFC 4180, with 37+ columns (rpm, hp, torque, map, boost, VE table vs actual, timing commanded vs actual, AFR commanded vs actual, knock, MBT, duty, PW, MAF, trims, IAT, EGT, EMP, peak pressure and angle, MFB50, burn, residual, effective CR, end gas, IMEP/BMEP/PMEP/FMEP, BSFC) — [dynoCsv.js:1-60, L122-L137](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/dynoCsv.js#L1-L60). LIVE CSV of all `LOG_CHANNELS` — [LiveEcuPanel.jsx:58-69](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dash/LiveEcuPanel.jsx#L58-L69).
- **No import.** A grep of `src` and `electron` for `FileReader`, `type="file"`, `showOpenFilePicker`, `navigator.serial|usb|bluetooth`, `WebSocket` and `Worker` finds nothing. The only `Blob`/`createObjectURL` uses are the two CSV exports (local grep).
- **Persistence.** `storage.js` saves and loads career stats and the career shop only (`loadCareer`/`saveCareer`/`loadShop`/`saveShop`), on the artifact, localStorage or memory backends — [storage.js:1-150](https://github.com/DNiev/ecu-lab/blob/6afba19/src/storage.js#L19-L150). CONTRIBUTING still lists "Save/load/share a calibration as JSON" and "CSV datalog export" as wanted features — [CONTRIBUTING.md:249-255](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L249-L255). The UI-overhaul roadmap's PR 6 "Garage — Multiple saved builds, shareable build links" notes "`storage.js` persists only `{best, total, pulls}`. Saved builds in PR 6 are new plumbing" — [2026-08-19 UI overhaul spec:139-163](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-08-19-ui-overhaul-design.md#L139-L163).
- **Electron.** `contextIsolation: true, nodeIntegration: false, sandbox: true`, with no preload or IPC — [electron/main.js:109-112](https://github.com/DNiev/ecu-lab/blob/6afba19/electron/main.js#L109-L112).
- **Map slots.** Four complete calibrations in memory, switchable live ("UpRev calls map switching and HP Tuners calls Switch on the Fly") — [MapSlots.jsx:1-8](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/ecu/MapSlots.jsx#L1-L8).

### Inferences
- `veLearn` is directly reusable for real logs once an adapter maps external log columns onto `VeSample`. It needs RPM, MAP (as the ECU read it), measured λ, commanded λ, STFT/LTFT, a MAF correction, and the VE the row was logged against. Real logs vary (narrowband vs wideband, EQ ratio vs λ, logged versus non-logged commanded λ), so the adapter also needs channel mapping and unit inference.
- `veLearn` corrects only the VE table. A digital twin needs the inverse problem: fitting the TRUE engine (plant parameters) to logs, not just correcting the ECU's belief. See section 6.
- The ECU calibration object is plain JSON-serialisable data (nested objects and arrays), so a calibration JSON format is cheap to add. The hard part is versioning: `ECU_CAL_VERSION = 1`, [calibration.js:29](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L29).

### Gaps
- I did not check whether the HP Tuners, EFILive, COBB, MHD, bootmod3 or Haltech log CSV formats have stable column naming. That belongs to the external research track.

---

## 6. How is an engine build parameterised, and what would have to be identified from a real car's ROM and datalogs to build a digital twin?

### Takeaway
A build is `EngineConfig` (layout, bore, stroke, CR, materials, a single cam duration, spring rate, redline, VVT kind, port/DI, bottom end, plugs, valvetrain, valves, follower, intake valve size, journals, friction level) plus BUILD state (mods, turbo on/off + boost curve + catalogue turbine/compressor indices × count, blower, nitrous, fuel, injector index, ECU injector cc, MAF scalar, exhaust diameter, fuel system, sensors, wastegate, coil, plug gap, ethanol). The model's own preset method fits one parameter, cam duration, to published peak power. A real-car twin needs a systematic system-identification step that fits several plant parameters to logs and dyno data.

### Cited Findings
- **`EngineConfig` fields** — [engine.js:177-215](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/engine.js#L177-L215). **BuildState fields** — [initialState.js:24-66](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/state/initialState.js#L24-L66).
- **Custom-engine validated ranges.** Bore 75–105 mm, stroke 65–102, CR 8.5–13, redline 4000–11000, cam 180–300°. Outside these, "the simulator's physics has not been checked" — [presets.js:1042-1051](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1042-L1051). An early version that accepted a 110 mm bore and 14:1 "found engines where enrichment no longer cooled the exhaust and the ECU path no longer matched the open-loop model" — [docs/accuracy.md:647-661](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L647-L661).
- **One fitted input per preset.** "Each engine's one fitted input is its cam duration, set where peak power lands on the rating; torque and the peak speeds are predictions" — [docs/accuracy.md:53-56](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L53-L56). Single-duration cams cannot reproduce VVT, intake tuning or lift profiles on high-output engines (S65, 458 peak 800 RPM early) — [docs/accuracy.md:134-143](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L134-L143).
- **Turbo hardware is parametric but catalogue-bound.** Turbine `{effectiveAreaM2, turbineEff, inertiaScale}`. Compressor `{etaMax, pkFlowKgS, pkPr, surgeSlope, chokeFlowKgS, boostCeiling}`. Three sizes each, scaled by count — [hardware.js:202-335](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L202-L335). Blowdown pulse recovery is "the one fitted number, set on the N54" — [docs/accuracy.md:192-197](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L192-L197).
- **Charge heat.** Uses a fixed 70% compressor efficiency regardless of map position, "The next model improvement worth making" — [docs/accuracy.md:241-245](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L241-L245).
- **Environment.** Ambient °C and altitude only (`DEFAULT_ENV`) — [context.js:34-40](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/context.js#L34-L40). A grep for "humid" in src/sim returns nothing.
- **Driveline.** Wheel power is crank × 0.85 for every car (approximation 9) — [docs/accuracy.md:246](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L246). `DRIVETRAIN_EFF = 0.85` — [constants.js:69](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/constants.js#L69).
- **Vehicle parameters available.** Mass, Cd, frontal area, CG height, wheelbase, weight split, Crr, tyre diameter, final drive, gears, grip, drive type and gearbox — [drivetrain.js:76-198](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/drivetrain.js#L156-L198).
- **Known residual errors in the model's own validation.** Turbos come in 5–26% low at 1500–2000 RPM; full-throttle EGT reads low; peak cylinder pressure reads low on boost (72–86 bar vs ~100–120); best power sits slightly lean — [docs/accuracy.md:165-245](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L165-L245). The doc also names the missing data: "a datalog of a stock B58 or EA888 with spark and knock retard would settle it" — [docs/accuracy.md:198-203](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L198-L203).

### Inferences
- **Parameters for a twin, and where each would come from:**
  - **From the ROM, or from the user/VIN:** engine family, hence layout, bore, stroke, CR, injection type, VVT kind, stock injector flow and deadtime, MAF/MAP sensor scaling, wastegate type, rev limit, and the stock calibration itself (the ECU's belief).
  - **Fitted from logs and dyno sheets:**
    - True VE surface. Better as a fitted table than a cam-duration proxy, because a real engine's VE is not one-parameter.
    - VE versus cam phase.
    - Turbo map parameters (pkFlow, pkPr, η, choke, surge, turbine area, spool inertia) and wastegate response.
    - Intercooler effectiveness (currently the constant `IC_EFFECTIVENESS`, [constants.js:65](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/constants.js#L65)).
    - Knock-limit offset per cylinder or cell, from logged knock retard (the knock model is "within about 3°" of GM spark below 2000 RPM, [accuracy.md:198-201](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L198-L201)).
    - Friction/drivetrain loss, from a dyno sheet versus predicted crank torque.
    - Fuel-system capacity, from rail pressure under load.
    - Thermal time constants (IAT heat soak, coolant).
  - **The architecture already separates "truth" from "belief"**, so a twin can hold the fitted plant as `veTruth`, turbo parameters and so on. The imported ROM becomes the ECU's `tables` and `cal`.
- Fitting a VE truth table directly would bypass `computeHardwareVE`, the "ONLY place hardware is allowed to change how the engine breathes" ([airflow.js:1-7](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/airflow.js#L1-L7)). The project rules allow it only if the data-derived surface is treated as a measured physical property, not a power multiplier. This is a design decision for the maintainers and must not become a bonus factor.

### Gaps
- No identification or fitting code exists beyond `veLearn` and the hand-fitting of cam duration in presets. I found no optimiser, no parameter-estimation module and no uncertainty quantification.

---

## 7. What test and validation infrastructure exists, and what accuracy is claimed against real data?

### Takeaway
The test suite is strong for regression and internal consistency: 44 test files, about 1,456 `it()` blocks, a 7-significant-figure behavioural fingerprint over the non-ECU physics, seeded random-build invariants, and docs-claims tests. External validation covers published ratings for 13 presets (±5% power, ±10% torque), 5 high-revving engines, and GM Gen III stock VE and spark tables. There is no validation against any individual car's datalog or dyno sheet. The ECU layer is not in the fingerprint.

### Cited Findings
- **Fingerprint size.** "Hashes the entire simulation across 9,720 operating points, 756 full sweeps, 252 VE tables and 72 drag runs" — [README.md:150-152](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L150-L152). Quantised to 7 significant figures and immune to 16-ULP perturbations — [CONTRIBUTING.md:205-216](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L205-L216); [tests/fingerprint.js:25-60](https://github.com/DNiev/ecu-lab/blob/6afba19/tests/fingerprint.js#L25-L60). CI runs Node 20 and 22 — [.github/workflows/ci.yml](https://github.com/DNiev/ecu-lab/blob/6afba19/.github/workflows/ci.yml#L22-L30).
- **ECU not fingerprinted.** "Adding an ECU section to the fingerprint is out of scope here, and it will be proposed as its own issue" — [2026-11-06 spec:165](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-11-06-oversized-injector-cost-design.md#L165). ECU behaviour is held by intent tests in `tests/ecu.test.js`: 12 describe blocks covering default equivalence, sensors, wideband, fuel, knock, boost, cams, protections, duty preview, environment and live — [tests/ecu.test.js:24-391](https://github.com/DNiev/ecu-lab/blob/6afba19/tests/ecu.test.js#L24).
- **Validation matrix** (presets, benchmark ranges, physics invariants on 1,500 points and 120 builds, consistency fuzz on 40 builds, VE-learn, accuracy-claims, blower, nitrous) — [docs/accuracy.md:14-30](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L14-L30).
- **Preset results versus ratings.** For example, LS1 rated 350 hp / 375 lb-ft against 346 / 366 simulated. Known misses: VQ35DE −9%, B58B30M1 −8%, GTI torque −10% — [docs/accuracy.md:32-67](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L32-L67).
- **Real stock dyno sheets** are used only as an indicative band ("owner and tuner posts… indicative, not authoritative") — [docs/accuracy.md:159-163](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L159-L163).
- **GM table comparisons.** Part-load VE against GM LM7 tables (0.71/0.82/0.88/0.92/0.96 vs GM 0.73/0.81/0.86/0.90/0.95), and part-load VE within ±4 points at 30 kPa — [docs/accuracy.md:316-344](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L316-L344).
- **The project's own disclaimer.** "Do not take a calibration from here to a real car" — [README.md:204-208](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L204-L208). "Custom engines are checked against the five published high-revving engines above, not against any engine's own dyno sheet" — [docs/accuracy.md:670-671](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L670-L671).

### Inferences
- Selling a virtual-flash prediction to professionals needs a new validation tier: per-car back-testing. Fit the twin on logs from tune A, predict tune B, then compare against logs and dyno from tune B. It also needs published error bands per channel (torque, boost, λ, knock retard, IAT, EGT). Nothing like this exists.
- The README's own "Do not take a calibration from here to a real car" directly contradicts the Pro value proposition. Product, legal and safety positioning, and messaging, must change if a Pro feature claims predictive accuracy.
- A Pro feature that changes ECU-layer behaviour has no fingerprint protection. Adding an ECU fingerprint section first, as already proposed, would de-risk the work.

### Gaps
- I did not run the full test suite, so I did not measure its run time.

---

## 8. What in docs/ (specs, plans) relates to real-car data, ROM import, hardware connection or a Pro version? Are there roadmap items?

### Takeaway
Nothing in `docs/` plans ROM import, OBD/CAN connection or a virtual-flash workflow. The only Pro references are code comments citing an external "ECU Lab Pro" codebase as the source of OEM breakpoints and stock-tune benchmarks, and the note that Pro "reads [breakpoints] from the customer's own file". The roadmap items that remain open and are relevant are saved and shareable builds or calibrations (JSON) and an ECU fingerprint section.

### Cited Findings
- **Spec inventory.** 20 specs and 26 plans dated 2026-08-11 to 2026-11-06, on presets, compression penalty, B58, MBT, peak pressure, crank-angle cycle, UI overhaul, undo, ghost curve, event markers, scrubber, range selection, ECU calibration, diff-vs-stock, command palette, contrast, screen reader, Discord bot, caltable touch range, oversized injector — [docs/superpowers/](https://github.com/DNiev/ecu-lab/tree/6afba19/docs/superpowers) (local `ls`).
- **UI roadmap.** "6 | Garage | Multiple saved builds, shareable build links" and "7 | Extras | Command palette, challenges/scenarios" — [2026-08-19 UI overhaul spec:139-150](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-08-19-ui-overhaul-design.md#L139-L150). Garage appears not to be implemented: it exists only as a BUILD section label and command keyword, and storage holds no builds (local grep; [EcuLab.jsx:1549](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/EcuLab.jsx#L1549)).
- **Pro references in code:**
  - [layouts.js:13-14, 67-68](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L11-L14)
  - [engine.js:285-286](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/engine.js#L285-L286) (6.4 Hemi stock calibration checked "Pro's docs/STOCK-TUNE-REFERENCE.md")
  - [coefficients.js:45-46](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/coefficients.js#L45-L46) and [L722](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/coefficients.js#L722) ("Pro's GM benchmark")
  - [tables.js:36-37](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L34-L44) ("read on the intake-air basis as Pro's benchmark does")
  - [presets.js:561](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L561) ("Pro's envelope")
  - [docs/accuracy.md:334](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L334)
- **In-app "Taking It To A Real Car" page.** Explains real-software table names (HP Tuners, EFILive, COBB, EcuTek, UpRev) and the professional session order: verify hardware, save the stock file, scaling constants first, idle and drive, airflow from logs, fuel targets, spark last, verify across conditions — [RealCarScreen.jsx:1-75](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dash/RealCarScreen.jsx#L1-L75).
- **Career.** "Tuning laptop and cable — Reads and flashes the ECU" exists only as a career shop catalogue item, with no implementation — [catalog.js:146](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/career/catalog.js#L146).
- **Datalog wish.** The accuracy doc wants real datalogs: "a datalog of a stock B58 or EA888 with spark and knock retard would settle it" — [docs/accuracy.md:198-203](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L198-L203).

### Inferences
- The upstream team has already been working with real stock images (44 GM, 1 GPEC2) in a Pro context. The Pro repo is the natural home for ROM parsing, which may involve proprietary definitions and licensing concerns. The open-source core would gain generic hooks: layouts from data, calibration import and export, log adapters.
- The professional session order on RealCarScreen is effectively the workflow spec for the virtual tuning environment, and can be reused as its step structure.

### Gaps
- The Pro codebase referenced by these comments is not available locally, so I cannot inventory what it already implements.

---

## 9. Which UI screens exist, and which could be reused for a virtual tuning workflow?

### Takeaway
Most of the tuner-facing UI a virtual tuning environment needs already exists:
- table editors with professional bulk operations, axis editing, a 3D surface, compare-to-factory, diff-vs-baseline overlay and a live operating-point marker;
- a correction-stack explainer;
- the dyno result, datalog scrubber, pull log with cause and fix, and run history with ghost curves;
- a LIVE dashboard with a 20 Hz logger;
- map slots.

The missing UI is import (ROM, log, vehicle), the twin-fitting workflow, a vehicle-connection panel and a flash-readiness report.

### Cited Findings
- **Routes.** `dash: stats, health, learn, realcar`. `build: engine, induction, fuel, exhaust`. `tune: airflow, spark, fuel, injectors, sensors, boost, vvt, idle, protect, torque, nitrous`. `live: engine`. `dyno: result, data, log, score, history`. `drag: body, gearing, tyres` — [routing.js:22-29](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/routing.js#L22-L29).
- **`TuningGrid.jsx`** — RPM × MAP grid with heat colouring, range select, keyboard navigation and nudge — [L1-L30](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/TuningGrid.jsx#L1-L30). Bulk ops (add, scale, set, interpolate, smooth, diff, revert) live in `tables.js` ([L256-L385](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L256-L385)).
- **`CalTable.jsx`** — "edited the way a tuner edits a table in professional software": step, scale, set, interpolate, smooth, copy and paste (spreadsheet-compatible), axis editing, compare with factory, live operating-point outline — [L1-L20](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/ecu/CalTable.jsx#L1-L20).
- **`Surface3D.jsx`** — 3D table surface with the live or replayed point placed by the ECU's interpolation — [L1-L10](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/surface/Surface3D.jsx#L1-L10).
- **Diff-vs-stock overlay.** The baseline is "the last loaded calibration", with VALUES/CHANGES toggle and REVERT — [2026-09-25 diff-vs-stock spec](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-25-diff-vs-stock-overlay-design.md#L37-L112); `TuneState.baseline`/`diffView` — [initialState.js:91-99](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/state/initialState.js#L68-L100).
- **`CorrectionStack.jsx`** — "Where a number came from", read from `resolveEcuPoint`'s breakdown — [L1-L12](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/ecu/CorrectionStack.jsx#L1-L12).
- **DYNO screens.** `DataScreen` (RPM scrubber, per-point readout, fuel-trim histogram), `LogScreen` (events, plus cells flagged at loads not run), `HistoryScreen` (banked runs, what changed, pin a ghost) — [DataScreen.jsx:1-8](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dyno/DataScreen.jsx#L1-L8), [LogScreen.jsx:1-12](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dyno/LogScreen.jsx#L1-L12), [HistoryScreen.jsx:1-10](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dyno/HistoryScreen.jsx#L1-L10).
- **`AirflowScreen` + `VeLogCorrection`** — VE corrected only from measured data — [AirflowScreen.jsx:1-6](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/tune/AirflowScreen.jsx#L1-L6), [VeLogCorrection.jsx:1-9](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/VeLogCorrection.jsx#L1-L9).
- **`LiveScreen` / `LiveEcuPanel`** — tach, gauges, trims, ECU tiles, small-multiple charts, CSV export, fault injection. It is "the 20 Hz screen" — [LiveScreen.jsx:1-15](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/screens/dash/LiveScreen.jsx#L1-L15).
- **`EcuLab.jsx` is still 1,896 lines** ("the original single component", decomposition listed as a top improvement) — [CONTRIBUTING.md:240-242](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L240-L242); local `wc -l`.
- **The live engine re-renders the whole tree at 20 Hz**, "Isolate it" — [CONTRIBUTING.md:242](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L242).
- **Career/game elements** (scores, shop, missions) are pervasive — [README.md:20-29](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L20-L29).

### Inferences
- **Reuse directly:** CalTable and TuningGrid (with the GM- and OEM-sized layouts), Surface3D, the diff overlay (baseline = the imported stock ROM), CorrectionStack, the DataScreen scrubber, LogScreen's msg/cause/fix pattern (as a "flash readiness" report), HistoryScreen ghost curves (stock vs modified), MapSlots (stock / candidate A / candidate B), and the LIVE logger.
- **A professional mode would hide or strip** scoring, career and tutorial framing, and replace the default 8 × 6 grid with the ROM's own axes.

### Gaps
- I did not open every screen file in full. The claims above rest on the file headers and specs.

---

## 10. How fast is a full dyno sweep, and could the code run in a Web Worker or on a Node server?

### Takeaway
A full ECU-in-the-loop dyno pull takes about 10–50 ms warm. A full per-cell map (eight load sweeps) takes about 0.2–0.3 s. Loading a preset (generating its factory calibration) takes 0.4–1.1 s on the main thread. The sim is pure ESM JS with no DOM dependency, and it already runs server-side: the Discord bot on Vercel runs it, and so does career grading. It is therefore Worker- and Node-ready, but nothing uses a Worker today.

### Cited Findings
- **Local benchmark (Node 22.23.5) — single pulls.** `buildRig(...).pull()` with the ECU:

  | Engine | Points | First call | Warm |
  |---|---|---|---|
  | default | 61 | 125 ms | 13 ms |
  | vq35de-revup | 56 | 41 ms | 9 ms |
  | n54 | 56 | 47 ms | 12 ms |
  | ls1 | 46 | 44 ms | 8 ms |

  A legacy (no-ECU) pull took 6–44 ms.
- **Local benchmark — multi-load and preset load.** Eight ECU sweeps at 30–100 kPa took 219–311 ms (about 0.55–0.70 ms per point). `applyPreset` took 410–1,140 ms (b58-m1 the slowest). `factoryCalibration` took 14–472 ms. Every preset loads on a 16 × 16 engine-sized layout by default.
- **Local benchmark — LIVE.** 0.41–0.65 ms per 50 ms step (section 4).
- **Headless use.** The bot imports `buildRig` from `src/sim/index.js` and runs two pulls per `/dyno` command, caching stock pulls per warm instance — [bot/lib/dyno.js:1-80](https://github.com/DNiev/ecu-lab/blob/6afba19/bot/lib/dyno.js#L1-L80). "bot/lib/ imports nothing from bot/node_modules: only Node built-ins, src/sim, …" — [2026-10-28 discord bot spec:81](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-10-28-discord-dyno-bot-design.md#L81). Career grading runs "a headless LIVE idle" — [docs/accuracy.md:547-552](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L547-L552).
- **Determinism.** Tests run the sim in the Node environment ("The simulation is pure JS with no DOM dependency") — [vite.config.js:13-18](https://github.com/DNiev/ecu-lab/blob/6afba19/vite.config.js#L13-L18). No `Worker` is used anywhere in `src` (local grep). The only nondeterminism is `Math.random` in LIVE sensor noise and false knock (section 4).
- **Per-cylinder cost.** Per-cylinder modelling "multiplies solve time by the cylinder count" — [ECU spec:72-73](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-09-24-engine-management-calibration-design.md#L70-L75).

### Inferences
- Interactive "what-if" is feasible today in a Worker: re-run the affected sweeps on every table edit (tens of ms), or a full 16 × 16 safety map in about 0.3 s.
- Server-side batch work is feasible in Node: twin fitting (thousands of evaluations), or Monte-Carlo robustness (hot day, bad fuel, sensor drift). This fits a paid Pro tier with heavy compute.
- The 0.4–1.1 s `applyPreset` and any fitting loops must move off the UI thread.

### Gaps
- I took browser timings in neither Chrome nor Safari, and did not measure Worker message overhead.
- I did not profile hotspots. `runCycle`'s crank-angle integration is the likely cost centre, but that is unverified.

---

## 11. Gap analysis: what must be built for (a) ROM import, (b) vehicle connection and datalog import, (c) a digital twin calibrated to the real car, and (d) a "what-if" virtual flash with predicted behaviour, safety margins and a diff against stock?

### Takeaway
ECU Lab supplies the plant physics, a generic ECU strategy, table editing, steady-state and live simulation, log-based VE correction, msg/cause/fix diagnostics, per-cell knock and MBT margins, and stock-versus-modified comparison UI. Everything that touches real data is missing: binary parsing and definitions, unit and strategy mapping, OBD/CAN and log ingestion, parameter identification, validation, and a "flash readiness" report. The largest technical gap is OEM torque-based strategy emulation. The largest product gap is the project's own "do not take a calibration to a real car" stance.

### Cited Findings (what exists that each part can build on)
- **Safety-margin primitives per point:**
  - knock `threshold` and `margin = threshold − timingVal`, `knockPull` — [point.js:308-310](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L308-L310)
  - `pressureRisk` (> `PEAK_PRESSURE_LIMIT_BAR`, 105 on the model's own scale), `egtRisk`, `leanRisk`, `valveRisk` — [point.js:348-369](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L348-L369); [docs/accuracy.md:237-240](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L237-L240)
  - wear accumulation (piston, bearing, valve) — [sweep.js:288](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L288)
  - bottom-end mean piston speed — [bottomEnd.js:56](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/bottomEnd.js#L56)
  - injector duty and the ballistic region; compressor surge and choke (`compressorOver`)
- **Per-cell advice over the whole table**, judged only at reachable cells, at the cam phase and fuel split the ECU runs — [advisors.js:163-210](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L163-L210).
- **Factory-margin convention.** `FACTORY_KNOCK_MARGIN_DEG = 2` — [presets.js:45-56](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L45-L56).
- **Setup mismatches between ECU and hardware** (consistency.js) — [L1-L33](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/consistency.js#L1-L33).
- **Stock-vs-modified diff.** Table diff and revert ([tables.js:366-385](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L366-L385)); ghost curves and run history (section 9); the bot already computes "the engine as it ships, and the engine with whatever was changed" ([bot/lib/dyno.js:1-9](https://github.com/DNiev/ecu-lab/blob/6afba19/bot/lib/dyno.js#L1-L9)).

### Inferences — concrete build list

**(a) ROM import**
1. A binary/ROM container layer:
   - read `.bin`/`.hex`/`.srec`;
   - checksum identification and recomputation (needed for any write-back);
   - OS and calibration ID detection;
   - segment maps.
   None exists.
2. A definition system:
   - ingest community or proprietary definitions (TunerPro XDF, WinOLS map packs, A2L where licensed);
   - table address, dimensions, data type, endianness, scaling (`x·a + b`), axis addresses and units.
   The only OEM knowledge in-repo is hard-coded GM and GPEC2 breakpoints ([layouts.js:56-99](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L56-L99)). Comments say Pro "reads them from the customer's own file", but there is no code for it.
3. A mapping layer from OEM tables to ECU Lab's calibration:
   - unit conversions (g·K/kPa → VE%, relative load → kPa or g/cyl, EQ ratio → AFR, signed spark units);
   - picking which of several spark tables or blends applies;
   - flagging every OEM table with no ECU Lab equivalent as "not simulated" instead of silently dropping it.
4. New ECU strategies in `src/sim/ecu/` where OEM ROMs depend on them:
   - MAF transfer function (V or Hz → g/s), replacing the current error multiplier ([strategy.js:283-287](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L283-L287));
   - a torque-based structure (driver demand, torque ↔ load model, load → throttle and wastegate);
   - injector deadtime vs voltage × pressure and short-pulse adders (explicitly out of scope today);
   - load-dependent IAT and ECT spark comps;
   - knock adaptation and octane learning; multiple-octane spark blending;
   - component-protection enrichment based on modelled EGT;
   - DTC and limp maps.
5. Extending the configuration catalogue to flat-4/6, I3, I5, V10 and V12 ([hardware.js:9-12](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L9-L12)). Widening the validated bore, stroke and CR envelope needs the same physics validation that refused 110 mm and 14:1 before ([docs/accuracy.md:647-661](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L647-L661)).
6. A calibration JSON save and load format with versioning (`ECU_CAL_VERSION`), plus a sandbox "garage" persistence. Both are on the roadmap but not built ([CONTRIBUTING.md:252](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L252); [UI spec:150](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-08-19-ui-overhaul-design.md#L150)).
7. Any write-back or export to a flashable binary: re-encode the edited tables, fix checksums, and run safety interlocks. This is the riskiest item legally and in safety terms. Today it is entirely absent and arguably belongs in Pro or should be deliberately omitted (export only a diff or report).

**(b) Vehicle connection and datalog import**
1. Transport. The browser needs Web Serial (ELM327 or STN USB), WebUSB or WebHID (some J2534-style adapters) or Web Bluetooth (BLE OBD dongles). Electron needs native modules, but the current shell is sandboxed with no preload or IPC ([electron/main.js:109-112](https://github.com/DNiev/ecu-lab/blob/6afba19/electron/main.js#L109-L112)). Nothing exists.
2. Protocols. Read-only first: OBD-II Mode 01 PIDs (RPM, MAP, MAF, IAT, ECT, STFT/LTFT, timing advance, O2/λ, TPS, baro), Mode 09 VIN and calibration IDs, Mode 03 DTCs. Then manufacturer extended PIDs over UDS/KWP2000 (knock retard, commanded λ, boost target, wastegate duty, VVT), ISO-TP over CAN. ROM read over the vehicle bus is manufacturer- and security-access-specific, so it is a separate, much larger item.
3. Log-file import adapters (HP Tuners, EFILive, COBB AP, MHD, bootmod3, Haltech/Link and others). They need channel-name mapping onto `LOG_CHANNELS` ([liveEcu.js:73-123](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L73-L123)) and onto `VeSample` ([veLearn.js:39-52](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L39-L52)), plus unit and sample-rate normalisation and time alignment. A dyno-sheet import (CSV of RPM, whp, AFR, boost) is also needed for the fitting step.
4. Log QA: steady-state segmentation, transient flags, sensor plausibility, wideband lag compensation. The `veSamplesFromLive` filters are a starting point ([veLearn.js:95-118](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L95-L118)).

**(c) Digital twin calibrated to the real car**
1. Initialisation:
   - from the ROM: engine family → a geometry preset or custom spec; injector, MAF and MAP scaling;
   - from the user or VIN: mods and hardware;
   - from ambient data: temperature, baro, humidity. Humidity is not modelled today ([context.js:34-40](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/context.js#L34-L40)).
2. A parameter-identification engine that fits the "truth" to logs and dyno:
   - true VE surface and VE vs cam phase (beyond one cam-duration parameter, [docs/accuracy.md:53-56, 134-143](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L53-L56));
   - turbo map and turbine parameters and spool inertia (the catalogue holds three sizes, [hardware.js:202-335](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L202-L335));
   - compressor efficiency's effect on charge heat (currently a fixed 70%, [docs/accuracy.md:241-245](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L241-L245));
   - intercooler effectiveness (a constant 0.70);
   - knock-limit offset from logged knock retard;
   - friction and driveline loss (a flat 15%);
   - fuel-system capacity;
   - thermal time constants.
   There is no optimiser in the codebase. Speed (about 0.6 ms per point) makes batch fitting in Node or a Worker practical (section 10).
3. A twin-confidence report: residuals per channel and region (which cells have data), the extrapolation boundary, and a "these cells are predicted, not measured" display, analogous to veLearn's "the software cannot know what it has not measured" ([VeLogCorrection.jsx:6-8](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/VeLogCorrection.jsx#L6-L8)).
4. A validation harness and fixtures: real-car log/dyno pairs as test fixtures. That needs a data-licensing decision; the accuracy doc already wants a stock B58/EA888 log ([docs/accuracy.md:198-203](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L198-L203)). The fixtures should feed back-tests (fit on tune A, predict tune B).

**(d) What-if virtual flash: predicted behaviour, safety margins, diff vs stock**
1. Prediction runs on the twin: a full-load sweep plus all reachable loads (an 8–16-load map in about 0.2–0.3 s), plus scripted LIVE scenarios.
2. LIVE needs a vehicle/road-load or load-holding dyno coupling; external load is hard-coded 0 ([EcuLab.jsx:897](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/EcuLab.jsx#L893-L899)). It also needs a seedable RNG ([live.js:66](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L64-L66)).
3. A "flash readiness" report aggregated from existing primitives:
   - knock margin map (°, from `threshold − timing`);
   - peak cylinder pressure vs limit; EGT vs limit;
   - λ delivered vs target; injector duty and ballistic flags; fuel-rail ΔP;
   - compressor surge and choke and turbo overspeed; mean piston speed;
   - protection trips; setup mismatches.
   Each item keeps the msg/cause/fix contract. Margins must be stated with the twin's uncertainty, especially where the model is known to under-read: peak cylinder pressure on boost, full-throttle EGT ([docs/accuracy.md:204-245](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L204-L245)).
4. Robustness sweeps (hot day, low octane, high altitude, heat-soaked IAT, sensor drift) through the existing `env`/`faults` inputs ([rig.js:42](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L42)), reported as worst-case margins.
5. Diff vs stock:
   - cell-level table diff (exists, with the baseline set to the imported ROM);
   - curve-level overlay of stock twin vs candidate twin (ghost curves exist);
   - a change log of every OEM table touched, including tables ECU Lab does not simulate (flagged "not simulated").
6. Bringing the ECU path under the fingerprint, or a twin-level golden test, before shipping, since ECU behaviour is not hashed today ([2026-11-06 spec:165](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/superpowers/specs/2026-11-06-oversized-injector-cost-design.md#L165)).
7. Product and legal: reconcile with "Do not take a calibration from here to a real car" ([README.md:204-208](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L204-L208)) and the "teaching tool" positioning ([README.md:18](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L18)). Scope Pro claims to "predicted, with stated error bands". Emissions-tampering rules (ROM write-back) are a separate legal research item, not covered here.

### Gaps
- I could not assess the external Pro codebase (STOCK-TUNE-REFERENCE.md, the GM benchmark), which may already contain ROM-reading and benchmark code. Someone with access should check it before any of (a) is planned.
- The protocol, ECU-family, definition-format and legal details in (a), (b) and (d)7 are general domain knowledge, not sourced in this pass. They need confirmation by the web-research track.
- Effort estimates were not requested and are not given.

---

## 12. (Added scope) What would it take for a DIY user to tune their own car from a web browser over a standard OBD-II cable: live data into the existing live engine/ECU model, plus a virtual flash of their edited tune?

### Takeaway
The browser app can already host the whole simulator client-side, and the ECU strategy has override hooks a real data stream can feed: sensed MAP/IAT/ECT, trims, knock retard and target lag all enter `resolveEcuPoint` through its `dyn` argument. What it lacks:
- any hardware transport, OBD-II protocol stack or log ingestion;
- an "observer/replay" mode that runs on measured data instead of integrating its own crank;
- calibration import and export.

A standard OBD-II cable over generic Mode 01 delivers only a thin slice of what the twin needs (no commanded λ, no knock retard, no wastegate duty on most cars), at a low sample rate. Reading the ROM, and flashing it ("virtual flash" turning into a real flash), are not possible through generic OBD-II. Both need manufacturer-specific diagnostic sessions and security access per ECU family, which is a separate, much larger and legally sensitive programme. That last point is domain knowledge and needs confirmation by the web-research track.

### Cited Findings
- **Client-side capable.** The sim is pure JS with no DOM. The whole public API is re-exported from one module (`src/sim/index.js`, 29 `export *` lines covering every sim and ecu file) — [src/sim/index.js:10-40](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/index.js#L10-L40). A full ECU pull takes 8–13 ms warm, and a LIVE step takes about 0.5 ms (section 10, local benchmark).
- **No transport today.** A grep finds no `navigator.serial`, `navigator.usb`, `navigator.bluetooth` or WebSocket in `src`. Electron is sandboxed with no preload or IPC — [electron/main.js:109-112](https://github.com/DNiev/ecu-lab/blob/6afba19/electron/main.js#L109-L112).
- **Injection points where measured values can replace simulated sensor values.** In `resolveEcuPoint`, `dyn.sensedMapKpa`, `dyn.sensedIatC` and `dyn.sensedEctC` override the sensor model when present — [strategy.js:171-185](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L171-L185). These also feed the stacks:
  - `dyn.stftPct` / `dyn.ltftPct` (fuel trims) — [L276-L277](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L276-L277)
  - `dyn.knockRetardDeg` (a live knock controller's retard) — [L327-L328](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L327-L328)
  - `dyn.afrTarget` (target lookup lag) — [L253-L256](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L253-L256)
  - `dyn.oilC`, `dyn.aePct`, `dyn.cutFrac` — [L224, L270, L370](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L224-L270)
- **LIVE integrates its own state.** `liveStep` → `liveStepEcu` integrates crank speed, manifold, boost, temperatures and trims itself ([live.js:158-164](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L158-L164); [liveEcu.js:136](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L136)). The UI drives it with `dt: 0.05` and `load: 0` ([EcuLab.jsx:893-899](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/EcuLab.jsx#L893-L899)). No mode takes RPM or pedal from a real car.
- **The datalog schema a stream would map onto.** `LOG_CHANNELS` (51 channels with units) — [liveEcu.js:73-123](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/liveEcu.js#L73-L123). VE learning from LIVE rows is `veSamplesFromLive(rows, ve, axes)` — [veLearn.js:95](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L95).
- **The "virtual flash" substrate exists in memory.** Four map slots switch live ("the LIVE engine picks up the new calibration on its next step") — [MapSlots.jsx:1-8](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/components/ecu/MapSlots.jsx#L1-L8). The diff baseline is the last loaded calibration ([initialState.js:91-99](https://github.com/DNiev/ecu-lab/blob/6afba19/src/ui/state/initialState.js#L68-L100)).
- **No calibration persistence or import exists** (section 5). The project's own stance is "Do not take a calibration from here to a real car" — [README.md:204-208](https://github.com/DNiev/ecu-lab/blob/6afba19/README.md#L204-L208).

### Inferences
1. **Transport layer** (new, `src/io/` or a Pro package; not `src/sim/`, per CONTRIBUTING's "physics lives in src/sim" rule):
   - a browser path on Web Serial (ELM327/STN-class USB adapters) and Web Bluetooth (BLE dongles), with an adapter-abstraction interface so a J2534 or vendor cable can be added later (desktop/Electron with a native bridge);
   - Chromium-only availability of Web Serial and WebUSB in the browser is a constraint to confirm externally.
2. **Protocol layer.**
   - Generic OBD-II: Mode 01 PIDs (RPM, MAP, MAF, IAT, ECT, TPS, timing advance, STFT/LTFT, O2/λ, baro, commanded EQ ratio where supported), Mode 09 (VIN, CALID/CVN, which identify the stock calibration), Mode 03/07 DTCs.
   - Platform-specific extended PIDs over UDS/KWP for knock retard, commanded λ, boost target and wastegate duty, VVT.
   - Each logged channel must carry its source and sample time so the twin knows what was measured and what was inferred.
3. **Observer/replay mode for the existing model.** A new function beside `liveStepEcu` that takes measured RPM, MAP, IAT, ECT, pedal or TPS each step instead of integrating them:
   - pass the sensed values through `resolveEcuPoint`'s `dyn` hooks (above);
   - solve `evaluatePoint` ([point.js:134](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L134)) at the measured state;
   - output *predicted* λ, spark, knock margin, duty and EGT next to *measured* ones. That gives the residuals needed to fit the twin (section 11c) and to show "model vs car" live.
   - Needs a seedable RNG in place of `Math.random` ([live.js:66](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/live.js#L64-L66)).
4. **Virtual flash for a DIY user.**
   - Import the stock calibration: ideally the ROM, but a ROM read is not available over generic OBD-II, so the DIY path probably starts from (i) a ROM the user already has, (ii) a known stock file matched by CALID/VIN, or (iii) a generated `stockCalibrationFor(build)` reconstruction ([presets.js:1227](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1227)).
   - Edit the tables, run the twin (`buildRig(...).pull()` across loads plus scripted LIVE), and present the readiness report (section 11d).
   - The physical flash needs checksum handling, the manufacturer's programming session and security access, and recovery and brick protection. Treat it as a gated, per-platform Pro feature. Emissions-tampering law must be researched before any write-back ships.
5. **Realistic data ceiling over a plain OBD-II cable.** No commanded λ or knock retard on many cars, narrowband O2 only on stock cars, and a slow round-robin PID rate. A DIY twin from generic OBD-II alone will be weak on spark and knock, the exact channels where safety matters. The UI must say so per channel (section 11c, twin-confidence report). Sample-rate figures for ELM327-class adapters were not checked here and need external confirmation.

### Gaps
- I did not research per-platform UDS/flash protocols, the ECUs that allow bench or OBD flashing, or the legal limits (EPA and CARB anti-tampering, EU rules). These are for the web-research track.
- I did not test Web Serial or WebUSB browser support, or ELM327 throughput.

---

## 13. (Added scope) Where could an AI tune-building assistant plug in, calling the existing sim as a tool to check its proposed tables, never inventing horsepower, and respecting CONTRIBUTING's rules?

### Takeaway
The sim already exposes a clean, deterministic tool surface (the steady-state path has no randomness), and an assistant can call it: build the engine, generate a physics-based starting calibration, run pulls with the ECU in the loop, get cell-by-cell knock/MBT/mixture advice, get setup mismatches, apply edits through the same table operations and `setCal` the UI uses, then re-verify. Every pull returns events with `msg`/`cause`/`fix`, which is ideal grounding for an LLM explanation.

The assistant must sit outside `src/sim/` (CONTRIBUTING: physics lives there, and the app never silently rewrites the player's tables), propose edits for the user to accept, and report only power that a `simulateSweep` result produced.

One code change is needed first: `buildRig` cannot take arbitrary tables, and calibration advice needs a pull from the same tables.

### Cited Findings — the tool surface, with entry points

**Engine and hardware definition (the user's "wants and type of car" turned into a build)**
- `presetById(id)` — [presets.js:1249](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1249)
- `applyPreset(preset, layout)` — [presets.js:990](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L990)
- `validateCustomEngine(spec)` — rejects specs outside `CUSTOM_ENGINE_LIMITS` ([presets.js:1083](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1083); limits at [L1042-L1051](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1042-L1051))
- `customEnginePatch(engine, assumed)` — fills blanks with typical values and records them as assumptions ([presets.js:1156](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1156))
- `deriveEngine(cfg)` — [engine.js:263](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/engine.js#L263)
- Part catalogues: `INJECTOR_OPTS`, `TURBINE_OPTS`, `COMPRESSOR_OPTS`, `BLOWER_OPTS`, `FUEL_CHOICES` — [hardware.js:158-335](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L158-L335)

**A physics-generated, realistic starting map (rather than an LLM-invented one)**
- `stockCalibrationFor(build, layout)` — "the factory-style calibration the physics generates for the hardware on the bench" ([presets.js:1227](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L1227); [docs/accuracy.md:634-642](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L634-L642))
- `factoryCalibration(preset, layout, opts)` — writes VE first, then fuel, then knock-limited spark, `FACTORY_KNOCK_MARGIN_DEG = 2` below the knock limit ([presets.js:760-787](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L760-L787), [L45-L56](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/presets.js#L45-L56))
- `defaultEcuCalibration({derived, gate, axes})` — [ecu/calibration.js:110](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L110)
- `engineLayout(spec)` / `oemLayout(id, engine)` / `resampleTable(...)` — [layouts.js:184, 205, 261](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/layouts.js#L184-L284)

**Calibration schema and constrained editing (the assistant's write API)**
- `ECU_META` — 156 fields, each with path, kind, unit, axes, min, max, step and a `help` line "what it physically does — never a promise of power" ([ecu/calibration.js:326-344](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L326-L344)). This is a ready-made JSON schema for LLM tool arguments.
- `getCal(cal, path)` / `setCal(cal, path, value)` — [ecu/calibration.js:698, 710](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/calibration.js#L698-L710)
- Base-table operations, all bounded:
  - `addRect`, `scaleRect`, `setRect`, `interpolateRect`, `smoothRect`, `revertRect`, `diffTable`, `changedIn` — [tables.js:256-385](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L256-L385)
  - spark bounds `SPARK_MIN_DEG`/`SPARK_MAX_DEG` — [tables.js:69-70](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L69-L70)
  - `interpolationRoomDeg`, the advance a row may carry so values between rows still clear the knock ceiling — [tables.js:219](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/tables.js#L219)

**Verification (the assistant's check tools)**
- `buildRig({preset, build, cal, env, faults})` → `.pull(loadKpa)`, `.dutyPreview()`, `.liveCfg()` — the app's own assembly ([rig.js:42-118](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L42-L118))
- `simulateSweep({... , ecu: {cal, hw, cond}})` → `{points, events, wear, peakHp, peakTq}` — [sweep.js:190](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L190). Each event carries `msg`/`cause`/`fix` ([sweep.js:1-7](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L1-L7)); `isLocatable` is at [sweep.js:694](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L694).
- `ecuSteadyPoint` / `solveOperatingPoint` / `resolveEcuPoint` — single settled points and the correction breakdown ([ecu/strategy.js:478, 683, 164](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/strategy.js#L164))
- `evaluatePoint(input)` — knock `threshold`, `margin`, MBT, peak pressure, EGT, risk flags ([point.js:134, 308-369](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/point.js#L308-L369))
- `calibrationAdvice({...})` → `{spark, fuelAdv, overAdvanced, underAdvanced, pastMbt, wrongMix}`, cell by cell and only at reachable cells ([advisors.js:206](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L206))
- `veRecommendations(currentVe, cfg, mods, hw, axes)` — [advisors.js:63](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L63)
- `cellsNotRunBy(cells, pull, axes)` — flagged cells a pull never exercised ([advisors.js:586](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L586))
- `setupMismatches(hw, cal)` — ECU settings that contradict the hardware, each with a `fix` applied only on request ([ecu/consistency.js:33](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/consistency.js#L33)); `sensorMismatches(fitted, cal)` — [ecu/sensors.js:240](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/sensors.js#L240)
- `injectorDutyPreview(input)` / `dutyPreviewRpm(derived)` — [sweep.js:153, 172](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/sweep.js#L153-L172)
- `computeTuningScore(result, unrunKnockCells)` / `computeEngineerScore({...})` — a usable "cleanliness" objective, 0–100 ([scoring.js:69, 158](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/scoring.js#L69-L158))
- Robustness through `envFrom(env)`, `dynoConditions(env, faults, nitrous)` and `ecuHardwareOf(build)` — [ecu/context.js:40, 106, 80](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/ecu/context.js#L40-L106)
- From logs: `veSamplesFromPull` / `veSamplesFromLive` / `veCorrections` / `applyVeCorrections` / `mafErrorPct` — [veLearn.js:70, 95, 150, 205, 191](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/veLearn.js#L70-L211)
- Vehicle-level outcome: `torqueCurveFromSweep(result)` → `simulateDragRun({...})` — [drivetrain.js:247, 328](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/drivetrain.js#L247-L328)

**Rules the assistant must respect**
- "Nothing adds horsepower… A pull request that adds `power *= 1.05` for a part will be sent back"; physics only in `src/sim/`; empirical numbers only in `coefficients.js`; "The app never silently rewrites the player's spark or fuel tables… the advisors exist to report the gap, not close it"; every pull-log event needs `msg`, `cause` and `fix` — [CONTRIBUTING.md:16-35](https://github.com/DNiev/ecu-lab/blob/6afba19/CONTRIBUTING.md#L16-L35).
- Advisors "NEVER edit anything" — [advisors.js:1-8](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L1-L8).

**Current limitation in the tool surface**
- `buildRig` takes tables only from a preset or the defaults (`ve: p?.ve ?? computeHardwareVE(...)`, `timing: p?.timing ?? clone2D(DEFAULT_TIMING)`, `afr: p?.afr ?? …`, `layout: p?.layout ?? null`). There is no parameter for candidate tables or a custom `layout` — [rig.js:80-86](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L80-L86). Its `cal` override goes through `setCal` paths only ([rig.js:75-76](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/rig.js#L75-L76)).
- `calibrationAdvice` needs about 18 arguments (ve, veTruth, timing, afr, layout, derived, fuel, mods, turboOn, boostCurve, compressor, turbine, injector sizes, MAF terms, pull, camAt, portKit) that the UI assembles in `EcuLab.jsx` — [advisors.js:206-210](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/advisors.js#L206-L210).

### Inferences
1. **Plug-in point.** A thin, pure "tool facade" module (proposed `src/sim/tools.js`, or in Pro). It re-exports a small, JSON-in/JSON-out set built on the functions above:
   - `defineEngine` (validateCustomEngine / customEnginePatch / applyPreset)
   - `startingCalibration` (stockCalibrationFor)
   - `proposeEdit` (setCal / table rect ops; returns a diff, never applies it)
   - `verify` (buildRig-with-tables → pull at several loads + calibrationAdvice + setupMismatches + injectorDutyPreview + cellsNotRunBy)
   - `robustness` (verify across envFrom/dynoConditions variants)
   - `explain` (events' msg/cause/fix plus the resolveEcuPoint breakdown)

   The one required core change is extending `buildRig` to accept `tables: {ve, timing, afr, layout}` and a full `cal`. That also helps tests and the bot. It touches no physics, so the fingerprint should not move; the fingerprint test would confirm that.
2. **Where the LLM runs.** Outside `src/sim/`, as an orchestrator: a server or Pro service that calls the facade in a Node Worker or server process. Section 10's timings allow dozens of verify loops per user turn (one verify ≈ 8 loads × ~30 ms ≈ 0.25 s).
3. **Hard guardrails, enforced in code rather than by prompt:**
   - (i) The assistant may only emit edits typed against `ECU_META` paths, table cells, or ranges, inside their min/max and spark bounds.
   - (ii) Every power, torque, boost, λ or margin number it states must be copied from a `simulateSweep` or `evaluatePoint` result object. Reject responses quoting numbers not present in tool output.
   - (iii) A proposal is "accepted as a candidate" only when the pull logs no `knock`/`lean`/`pressure`/`egtprot`/`dutyprot`/`compressor`/`underboost` events at the target loads, `calibrationAdvice` returns no `overAdvanced`/`pastMbt`/`wrongMix` cells in reachable cells, `setupMismatches` is empty, and robustness variants keep knock margin ≥ the factory 2°.
   - (iv) Edits are proposed into a map slot for the user to accept (the "never silently rewrites" rule). They are diffed against the stock baseline and labelled in the undo history.
   - (v) Hardware the user lacks (bigger turbo, injectors) is suggested as a BUILD change that the sim re-verifies, never as a tune-side gain.
4. **Realism caveat for "any car".** The assistant is only as realistic as the twin:
   - Layouts I4/I6/V6/V8 only ([hardware.js:9-12](https://github.com/DNiev/ecu-lab/blob/6afba19/src/sim/hardware.js#L9-L12)).
   - Speed-density-style strategy, not OEM torque-based (section 3).
   - Known under-reads of boosted peak pressure and full-throttle EGT ([docs/accuracy.md:204-245](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L204-L245)).
   - So output tables must be presented as "simulated against a model of your car with these stated assumptions (`assumed` list from `customEnginePatch`)", not as a flash-ready file for any car. Emitting a flashable binary for "any car" additionally needs everything in section 11a.
5. **Evaluation harness for the assistant.** Reuse `tests/randomBuilds.js` (seeded random engines, [docs/accuracy.md:29-30](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L29-L30)) and `tests/consistency-fuzz.test.js`, which already asserts "following the advice clears the knock it reports" ([docs/accuracy.md:21](https://github.com/DNiev/ecu-lab/blob/6afba19/docs/accuracy.md#L21)). Run the assistant on hundreds of seeded builds and assert the guardrails in (3) hold.

### Gaps
- I did not inspect `EcuLab.jsx`'s full assembly of `calibrationAdvice` inputs, so the facade signature above is a proposal, not verified against every argument's provenance.
- No LLM/provider, cost or latency research was done here.
- The legality of an AI that produces flashable tunes is out of scope for this codebase pass.
