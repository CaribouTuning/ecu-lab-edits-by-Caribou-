# inj: injector data (branch wip/inj)

**What a player sees.** Fit 1050s and set only the flow rate: full throttle looks right, idle and cruise do not. TUNE → INJECTORS now shows the fitted set's data sheet beside what the ECU holds, mismatches marked, with "Enter this data sheet" (RESCALE now enters all of it too). Numbers can also be typed into two tables. The log, TUNE's mismatch list, the guide and the engine stand name the wrong table and the ms to set.

**Recovered, reviewed:** `ecu/injectorData.js` (sheets, dead time by volts x pressure, adder, shot scatter, error in %), ECU tables, metering in point.js, fuelCauses `short`, InjectorSheet.jsx.

**Finished here:** `ecu/combustionStability.js` (a too-lean idle now wanders); saves upgrade voltage by voltage, keeping typed numbers; the stand's note moved into the sim; injscale log fix gives the sheet; career jobs count `deadtime`/`shortpulse`; live operating-point marker on both tables (it was missing its data); 20 new tests.

**Proof, VQ35DE Rev-Up, 1050 cc, size set, idling 800 rpm**

| ECU data | λ at 20 s | trims at 60 s (ST/LT) | 7,000 rpm light load trim | peak hp |
|---|---|---|---|---|
| right | 1.00 | 0 / -1 | -7.5 | 250 |
| old 315 cc | 0.82 | -24 / -25 | -50 (both stops) | 250 |
| 850 cc's | 1.06 | +5 / +25 | +22 | 253 |

Undoing the hardware half of the change made the two main tests fail, as they should.

**Idle hunt: weaker than asked.** Rich idles pin the trims but stay steady (5 rpm). Only a lean one wanders: 12 rpm on right data, 50 on a B58 told 850 data, about 70 on a VQ with 1300s told 850 (trims off). Never the 150 rpm the stand calls hunting. I did not force it.

## Sources
Opened by the earlier agent (figures read in its transcript): Ford M-9593-M39/LU47/MU52/LU80/MU32 PDFs, performanceparts.ford.com/parts/ics/ (slopes, breakpoint, offsets, minimum pulse); ID1050x table, mpsracing.com/images/products/InjectorDynamics/id1050.pdf (925 µs at 14 V, 43.5 psi); ID1300-XDS Link sheet, Google Sheets 1qcl_LsiW6PSIa3r7CmHsCzucuLU6RMB4 (0.970 ms, adder, 0.32 ms minimum).
By me: abstract and part of the text, eprints.nottingham.ac.uk/10821 (stable below gas-fuel ratio 24, AFR above 9; about 10% variation felt). Its AFR-at-idle chapter was not read.

**ESTIMATES:** VQ35DE 315 cc dead time (1.0 ms; Nissan publishes none) and its adder (Ford MU32's); 1050 cc adder and minimum (the ID1300's); 16 V on Ford parts; shot scatter size (one published AFR trace); how fast combustion variation grows; ballistic exponent 0.15.

## Still not like a real car
- Direct-injected engines borrow port-injector sheets; a port kit shares the direct set's data.
- One generic sheet per size. Real 1000s from two makers differ by more than some faults here.
- Adder does not change with pressure or volts (Ford's and ID's do). No set-to-set mismatch between cylinders.
- Scatter hits the whole engine at once, not one cylinder. One long-term trim cell, so idle error bleeds into cruise.
- Rich idles do not smoke, foul or hunt.

## Numbers that moved
Stock peak hp/lb-ft and 30% pulls unchanged on Rev-Up 250/236, VQ37VHR 283/247, N54 257/250, B58 M1 326/313. Pulse width changes off 315 cc: B58 M1 6.49 → 6.09 ms, idle 1.55 → 1.30; VQ37 idle 2.21 → 2.00. 1300 cc now idles a six cleanly once its data is in (it was at least 4% lean before): sizing T1–T4 and port-kit T7 rewritten. Fingerprint will move.

## Tests
(Cut off before the results were written. Treat as not verified: run the tests again.)

Not run: eslint, tsc, any .jsx test. Lead must run ui/tune-screens, button-call-sites, ecu-guidance, live-status, state/reducer, idle-hunt-status, then theme, accuracy-claims, guided-workflow, consistency-fuzz.

## Merge notes
- point.js `meterBank` clashes with hpfp: keep both its `maxOpenMs` and my `adderAt`/`openingOf`/`askedMs`; hpfp's `wantedG` needs the same two calls or it sizes the pump wrong at short pulses.
- liveEcu.js: `cylinderFuelFactor` gains `shotFactor(...)`, `crankNm` gains `unevenTorqueNm(...)` (clashes with live), two `injOpenCmd` log fields.
- calibration.js: imports, `injectorCc` argument, ECU_META, `upgradeEcuCalibration(cal, injectorCc)`. `injectorDeadTimeMs` moved from ecuHardware.js to injectorData.js: live's import must follow.
- Small edits: strategy.js, sweep.js, ecuEvents.js, presets.js, EcuLab.jsx (2 lines), LearnScreen article 9, jobs.js, generate.js.
- docs/accuracy.md 16 is out of date: say 1050/1300 use their maker's 0.32 ms limit, smaller sizes the fitted curve, and shots now scatter below the shortest repeatable pulse.
