# spark-na: stock NA engines are no longer finished dyno tunes

**What changed.** Eight naturally aspirated engines now run their maker's full-load spark and mixture. Before, their spark sat at the physics' best and a player could only lose power, as the owner found. No physics, coefficient or hardware moved; a plan only ever lowers spark.

| Engine (own fuel) | Stock whp/wtq before | Stock now | Best spark + mixture now | Peak gain before / now | Most lb-ft found | Spark at peak, stock / best | Real tune |
|---|---|---|---|---|---|---|---|
| VQ35DE (91) | 241/243 | 235/243 | 242/244 | 0.4 / 3.0% | 7 | 21.6 / 29.1 | bone-stock car +7 whp peak, +12 at 5200 (my350z 31098) |
| Rev-Up (91) | 250/236 | 246/236 | 252/237 | 0.8 / 2.4% | 8 | 26.0 / 30.0 | +5.7% light bolt-ons, cams included (my350z 580747) |
| HR (93) | 251/234 | 249/234 | 253/235 | 0.8 / 1.6% | 5 | 27.2 / 31.1 | 3-4% (my350z 426962) |
| VQ37VHR (93) | 283/247 | 281/247 | 285/248 | 1.1 / 1.4% | 6 | 26.8 / 30.5 | 1% Hypertech, 1% MotoIQ, 4.4% EcuTek with cams |
| LS1 (91) | 311/350 | 310/350 | 314/352 | 1.0 / 1.3% | 7 | 28.0 / 29.7 | 0-3% (corvetteforum) |
| Hemi 392 (91) | 422/436 | 415/433 | 425/438 | 0.7 / 2.4% | 10 | 16.1 / 21.6 | 1.6% Hypertech, 4.5% HP Tuners forum |
| FA20D (91) | 174/144 | 171/143 | 174/144 | 0.0 / 1.8% | 3 | 22.7 / 26.8 | 6% Perrin |
| M156 (91) | 441/428 | 434/430 | 447/432 | 0.9 / 3.0% | 10 | 24.0 / 32.2 | 4.4%, one E 63 (mbworld 426261) |

**What a player sees.** The stock pull is clean. TUNE > SPARK says "Timing left on the table" (5+ cells), or, new, "There is a little timing to find" (1-4 cells, the LS1 and Hemi grids). RESET ALL gives the maker's map back. A base map stays the physics'.

**Fuel** (stock map / best tune, % of stock; VQ35DE, FA20D, Hemi, M156 checked): 87 knocks 1500-3700 rpm on the VQ and pulls 2 degrees, no peak loss; 93 gains nothing over 91; E85 with 650 cc injectors +2.6 to 4.9% untuned, +5.6 to 7.6% tuned.

**M156 low-speed torque: NOT fixed.** It still makes 480 lb-ft at 2000 rpm against 369 (AutoSpeed: "500Nm from just 2000 rpm").
- Ruled out: AMG's long runners (they add low-speed air, the wrong way); cam window (Mercedes' own M272 sheet's lobe centres gave 473, so not adopted); port wall heating (my hand estimate, about 0.3%).
- Even with the cam parked VE at 2000 is 86%, about 415 lb-ft.
- Part of it is general (issue #15). Against Hypertech's stock wheel curves, before this change the Hemi read +7% at 1500-2500 rpm and -6 to -9% at 6000+; the VQ37 +11% at 2000 and -5 to -8% at 5500+. On those two that bias is 7-11%, so the M156 has more, cause unknown.

**Sources opened** (through a text summariser; logs in pictures not seen)
- VQ35DE spark by rpm, 6-run average: my350z.com threads 188052, 202377 (year and octane not given; intake filter, spacer, test pipes)
- 28 deg at 6513: my350z 239830. Rev-Up AFR 13, 11, 12.5, 11.5: my350z 159732
- LS1: ls1tech 297725, 1342698; corvetteforum 556883, 850338
- Hemi "no more than about 15 deg" on 93: forum.hptuners.com p=396697. Stock/tuned curves: carid Hypertech 705005 and 62004 PDFs
- FA20D: two hpacademy threads (GT86 NA1; BRZ/GR86 AFR), EcuTek BRZ guide
- M156: mbworld 672998, 698368, 628784 (all C 63)
- Read by the data agent, not by me: my350z 31098, 146869, 580747

**ESTIMATES:** HR and VQ37 spark (the VQ35DE log's distance under best, smoothed); FA20D reserve, 4 deg (from 4 added degrees gaining a car 2 whp). **Borrowed:** Rev-Up spark (same log, car unnamed); M156 spark and AFR (the 451 hp C 63's).

**Still not like a real car**
- HR, FA20D and Rev-Up gain about half what real tunes do. Cam tables were not measured here.
- The HR's and VQ37's stock spark is a guess.
- The Hemi's 15 deg is where one car knocked; our Hemi takes 21 without knock, so our knock limit is probably too high there.
- Low speed: the VQ35DE log runs 23.4 deg at 2500 where our limit is 21.4, so there is still nothing to find below about 3500.
- GM trucks (untouched) now stand out: LM7 7.8% and LQ4 10.5% from a tune against 2-4% and 1-4% real on 87.
- FA20D on E85 gains 6.7%, real 10-18%.
- gains.md's "2012 E63" may be a different engine: check.

**Tests**
(Cut off before the results were written. Treat as not verified: run the tests again.)

**Lead must do:** regenerate the fingerprint (factoryCalibration, simulateSweep and calibrationAdvice move for these 8 engines); run tests/ui and the React-loading files; put the table above into docs/accuracy.md (its per-engine rows and "2-degree margin" text are stale).

**Merge notes:** factorySparkNa.js, factoryFuel.js (4 NA plans changed or added), advisorReports.js (one return), TuneAdvisory.jsx (two cases), comments only in presets.js and coefficients.js, docs/factory-calibrations.md, docs/realism.md. New: tests/factory-spark.test.js. `/home/user/fuels.mjs` is the fuel check.
| Nissan VQ35DE Rev-Up | 300 hp / 260 lb-ft | 289 hp / 278 lb-ft | 6400 / 6500 | 0.812 | 26.0° | 0.485 | 10.4 | 742 | 68 | 13.5 |
| Nissan VQ35DE | 287 hp / 274 lb-ft | 276 hp / 286 lb-ft | 6200 / 5900 | 0.833 | 21.6° | 0.461 | 10.6 | 738 | 69 | 13.9 |
| Nissan VQ35HR | 306 hp / 268 lb-ft | 293 hp / 275 lb-ft | 6800 / 6800 | 0.851 | 27.2° | 0.471 | 10.2 | 765 | 68 | 13.4 |
| Nissan VQ37VHR | 332 hp / 270 lb-ft | 331 hp / 291 lb-ft | 7000 / 7100 | 0.834 | 26.8° | 0.470 | 10.4 | 744 | 69 | 13.4 |
