# spark-turbo: factory spark, boost and torque limit on the 13 turbo engines

**What was there:** the hook and an empty plan. **Finished:**
- `src/sim/factorySparkTurbo.js`: a plan for all 13. Logged: N54, B58 M0 (one point). Reported or family: M177, RB26, EJ257. ESTIMATE: the other eight, 3° more than the usual 2° under the knock limit.
- `src/sim/presets.js`: N54 and B58 M0 boost targets now hold the logged top end (8.5 psi flat; 10.5 psi at 6500). The old steep tapers were a fudge the torque limit now does honestly.
- **What really held the turbo cars was the torque limit, not only the knock limit.** It was already raisable by a player (not `pro`), but TUNE → TORQUE's help said the factory limits "never act", which was false on 11 engines. Fixed there, in the field help and in the log note (more boost *or timing* changes nothing). TUNE's timing advice now says so when the last pull was held (`torqueHeldOn` in advisors.js).

**What a player sees:** a stock turbo car pulls clean at its rating with timing left. Timing alone still makes about nothing on a limited engine, as on a real torque-modelled ECU; raise the limit and it comes, then boost.

## Table (whp/wtq; tune is the model's own table, 2° under knock)
| Engine | Stock | Spark only | + limit raised | Stage 1, 91 | Stage 1, 93 | Real, power |
|---|---|---|---|---|---|---|
| N54 | 257/250 | 257/250 | 330/317 | 362/382 +41% | 365/386 +42% | 22-31% (COBB 240→313 whp) **too high** |
| B58 M0 | 273/280 | 273/280 | 353/348 | 375/386 +37% | 379/391 +39% | 15-31%; 360-380 whp (bmwtuning.co) |
| B58 M1 | 326/313 | 326/313 | 341/391 | 373/404 +14% | 378/409 +16% | 10-19% |
| GTI | 188/220 | 189/219 | 196/243 | 251/285 +34% | 254/289 +35% | COBB +24% (95 RON), +30% (98) |
| Golf R | 250/238 | 250/238 | 253/267 | 272/295 +9% | 274/298 +10% | COBB +13%, +19% |
| FA20DIT | 229/219 | 229/219 | 233/267 | 255/278 +11% | 257/282 +12% | +3 to +17% |
| EJ257 | 250/246 | 250/247 | 250/283 | 262/292 +5% | 265/295 +6% | +3 to +12% |
| 991.2 | 315/281 | 315/281 | 376/355 | 390/411 +24% | 393/414 +25% | COBB +17%, +19%; high |
| RS 3 | 336/302 | 336/302 | 349/326 | 370/344 +10% | 373/349 +11% | APR 420→459, 476 crank |
| S6 | 357/344 | 358/344 | 409/461 | 419/525 +17% | 424/530 +19% | APR +15%, +17%; torque high |
| M177 | 428/438 | 428/438 | 477/525 | 495/574 +16% | 502/581 +17% | 470→538 whp on 93, +14% |
| RB26 (no limit) | 265/253 | 267/253 | same | 338/291 +28% | 340/292 +28% | 9-18%; 20-26% unrestricted; **high** |
| 2JZ (no limit) | 283/279 | 285/283 | same | 345/333 +22% | 347/336 +23% | about +30 whp for 3.5 psi; high |

Before (0f640d2) stock power was the same within 1%; what moved is the spark (N54 at 5500: 25.5° → 11°, B58 M0 at 6300: 24.8° → 17.5°) and the boost needed to hold the rating (N54 4.5 → 6.1 psi).

## Sources opened
- official.bankspower.com/?p=1687: 335i, 12° at 3129, 10.875° at 5597, 8.75 psi
- f30.bimmerpost.com/forums/showthread.php?p=25202063: B58 stock 17.5°, 10.5 psi at 6500
- mbworld.org/forums/w212-amg/630801: M157 about 13.5° at the top
- sau.com.au/forums/topic/440251: RB26 about 24° at 0.9 bar (one owner's word)
- perrin.com, 2015 STI: little left above 5000 RPM, no degrees
- gains: cobbtuning.com (N54, 991.2), COBB map notes (GTI, Golf R), goapr.com (RS 3, S6), bmwtuning.co, preracing.com, mbworld 873511, streetdirectory Supra FAQ. EJ257, DSPORT and the ranges are from the data agent's gains.md/json, not re-opened.

**ESTIMATES:** the 3° (this model's limit falls 3.0-4.3° at 45 °C); the shapes between logged points; EJ257's 1°; M177 below 6000; every Stage 1 boost curve without a COBB target.

## Still NOT like a real car
- **N54 Stage 1 is about 35-50 whp too strong.** Likely cause: every intercooler is 70% effective. Banks logged 70-100 °C manifold air at Stage 1; here 50. Fix: a per-engine intercooler figure through every `chargeTempK` call. Not done: it crosses strategy.js and liveEcu.js.
- The model makes more torque per psi than real engines: stock N54 needs 6 psi, not 8.75; B58 5.6, not 10.5. The logged spark is held from the pressure the model runs at.
- Eight plans are one flat estimate.
- RB26 and 2JZ gain about 1% from timing alone; near best torque a few degrees are worth little.
- Stock N54 and others now score lower for timing left, as the GM trucks already do.

## Tests
(Cut off before the results were written. Treat as not verified: run the tests again.)
**Merge:** presets.js (three boost blocks/comments), advisors.js (return line, new function), ecuEvents.js (one sentence), calibration.js (one help), guides.js (torque), advisorReports.js, TuneAdvisory.jsx. Fingerprint and docs/accuracy.md rows (spark, bsfc, EGT) move for all 13.
