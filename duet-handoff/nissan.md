# Nissan slice (wip/nissan)

**1. Pedal request table: finished.** `src/sim/ecu/pedalRequest.js` holds an rpm × pedal table (`torque.pedalRequest`, TUNE → TORQUE). LIVE and pulls obey it, and the existing Pedal to throttle curve too. The datalog, TORQUE page and CSV show pedal beside throttle. The log says "The pedal table is closing the throttle: 100% pedal, 40% throttle…" with the rows, speeds and value to set. Only the VQ37VHR has a factory cap (a note, not a fault). Every other engine is neutral.

**2. Nissan BFS layout: finished, opt-in.** `src/sim/ecu/loadAxis.js`. The Rev-Up, DE, HR and VHR get "Nissan BFS" in TUNE's table layout switch: spark and mixture on 16 × 16 ms rows. K fuel multiplier is on TUNE → INJECTORS.
- The lesson, VQ35DE at 5,000 RPM: 550 cc injectors scaled correctly take BFS 12.06 → 6.91 ms, spark 27.7 → 32°, target 12.7 → 14.7. It knocks, 241 → 233 hp. On kPa rows nothing changes.
- The log names "The load axis has moved" first. **Rescale the load axis** puts it back (241 hp); no cell changes, undoable.
- K raised for E85 with the ECU left on petrol is not called a mistake.
- Conversion there and back holds an edited tune within 1° and 0.4 AFR.
- Default unchanged. Guided play works on it (turbo DE, HR, VHR; the base map guide gained a rescale step), but the safe base map still loads kPa rows, so I left it opt-in.

## Definitions
Opened by the interrupted agent (I read its extracts; EcuTek and NIStune refused me): EcuTek 370Z guide V1.43 and VR30 V1.3, NIStune Tuning Basics V1.6, FX35 2007 manual, two HP Academy threads. Opened by both of us: github.com/Pytrex/NissanDefinitions.
- **BFS** = K × airflow ÷ rpm, ms: confirmed.
- **K**: 26,806 on HR/VHR (EcuTek, HP Academy). None found for the DE, so none is shown.
- **Axis**: 350Z spark and target AFR maps are really indexed by "cylinder filling up efficiency" % = BFS ÷ a constant. Knock limit and trim maps use ms. Mine writes that % in ms: same cells.
- **QH0 is not the pedal.** It is throttle airflow, % ("not strictly related to accel pedal"). Pedal → QH0 → a QH0 × rpm torque map → blade. The tuner's effect is right, the name loose.
- **Disputed**: NIStune says raising K moves you to lower-load columns, against its own formula and every other source. EcuTek's 100% load = "39.8 BFS" cannot be ms.
- **VHR cap**: throttle-sensor volts read off EcuTek's log (1.865 V at 1,300, about 1.6 V by 2,075, open by about 2,170).

## ESTIMATES
Volts to 35%/28% opening (assumes 0.62 V closed). All BFS breakpoint values (the car's are in flash). Axis top at 105% filling. Boost rows two steps apart.

## Still NOT like a real car
- No torque model: the QH0/torque chain is one table in % opening. No drive modes, vehicle-speed blend or check maps.
- No low-rpm cap for the 350Z: forum snippets (unopened) say about 86-87% maximum throttle; not used.
- A real Nissan has no VE table and its spark map is a trim on calculated MBT; ours keeps VE on kPa and absolute degrees.
- Cam targets do not move with K (they should). Knock-listening, fuel compensation and flex do.
- Mixture lookup keeps the game's altitude correction. LIVE's mixture lookup uses BFS one step old.
- Unreached BFS cells are not greyed.

## Numbers moved
VQ37VHR below 2,200 RPM only: 235 → 210 lb-ft at 2,000; peak 283 hp/247 lb-ft unchanged. Rev-Up, DE, HR, LS1 identical. Fingerprint not run; from reading it I expect no move. Pulls now obey a player's edited pedal curve; before they ignored it.

## Tests
(Cut off before the results were written. Treat as not verified: run the tests again.)

## Merge
Shared: strategy.js (load reads, ecuSteadyPoint head, typedef), sweep.js (signature `ecuInjectorCc: setCc`, injscale entry, `judgedCc`), advisors.js (`ecuAirReader`), liveEcu.js (pedal line, hw, AFR read), point.js (`bfs`), presets.js (kpaOf/loadOf, pedal table), context.js, calibration.js, ecuEvents.js, InjectorsScreen, LayoutSwitch, EcuLab.jsx (reset, liveVars), tests/guidedPlayer.js. The maf slice: sweep.js, advisors.js and layoutSwitch.js multiply `mafErrorBase * mafScalar` for BFS; follow whatever replaces it. The inj slice: `hw.ecuInjectorCc` now has K folded in.

docs/accuracy.md: "Nissan VQs can read spark and mixture by base fuel schedule. The arithmetic and table size are Nissan's; the breakpoints are generated."
