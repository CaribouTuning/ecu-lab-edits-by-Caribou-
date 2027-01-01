# Where the factory tables come from

Every factory engine loads with tables the app generates (`factoryCalibration` in
`src/sim/presets.js`). This page says where each table's numbers come from, what they were
checked against, and how close they are. It holds only derived figures: no stock
calibration is copied into this repository.

## Fuel (AFR target)

Written from each engine's own fuel strategy, `src/sim/factoryFuel.js`, which cites its
sources engine by engine. The shape is what production ECUs do: lambda 1 in closed loop at
cruise, enrichment ramping in with load from the open-loop threshold (85 kPa, or off
boost on a turbo engine), and a full-load target that changes with rpm.

| Engine | Full load, lambda | Confidence | Source |
|---|---|---|---|
| GM LS1, LS6, LQ4, LM7, LR4 | GM's stock Power Enrichment by rpm (0.75–0.92) | validated | 26 stock P01/P59 calibrations, read through definitions matched by each image's OS number (ECU Lab Pro, `data/calibrations/gm-benchmark.json`) |
| BMW B58 (M0, M1) | 1.0 to 4500 rpm, 0.90 by 7000 | logged | Bimmerpost B58 log threads; HP Academy on the stock B58's closed-loop wideband |
| VW EA888.3 GTI | 1.0 to 4000 rpm, 0.92 by redline | logged | Stratified Auto, MK7 GTI stock fuelling |
| VW EA888.3 Golf R | as the GTI | family | the GTI's sources |
| BMW N54 | 1.0 off boost, 0.78–0.81 under boost | reported | JB4 N54 logging guide; COBB N54 tuning guide |
| Nissan VQ35DE Rev-Up (the VQ35DE runs the same plan) | 0.88 low, 0.785 at 7000 | reported | UpRev Nissan Tuning Guide (table structure); my350z.com owner logs, a 2006 car ending its pull at 11.5:1 |
| Nissan VQ35HR | 0.88 low, 0.835 at 7500 | reported | my350z.com: 12.0–12.5 at full load on stock VQ35s; no HR log with figures |
| Nissan VQ37VHR | 0.88 low, 0.83 at 7500 | reported | EcuTek's 370Z ProECU guide (its 12.2:1 at full load) |
| Chrysler 6.4 HEMI | 0.88 low, 0.82 at 6500 | reported | ZackTuned HEMI guide; CherokeeSRT8 forum |
| Subaru FA20D | 0.88 low, 0.80 at 7450 | reported | hpacademy.com (factory target 12.2–11.9, logged about 11.5); EcuTek BRZ/GT86 guide (as rich as 10.5:1) |
| Mercedes-AMG M156 | 0.90 throughout | family | mbworld.org: three C 63 owners read 13.1–13.5 at full throttle |

"Validated" is read out of stock calibrations; "logged" is stock-car logs from more than
one source agreeing; "reported" is documented structure with owners' and tuners' numbers;
"family" borrows a sibling's. The GM figures match the stock files exactly at full load.
Nothing else has a stock file behind it: a stock calibration export (UpRev, HP Tuners,
MHD, EcuTek) for those engines is what would move them to "validated".

## VE and spark

VE is not copied from any calibration: it is the physics' own breathing (`computeHardwareVE`).
Spark starts from the physics' best (the lower of best-torque spark and the knock limit, less a
2-degree factory margin), and at full load a stock engine then runs its maker's own figure
wherever that is lower: GM's tables on the LS6 and the trucks (`GM_STOCK_WOT_SPARK`), and a plan
for each other engine (`src/sim/factorySparkNa.js`, `factorySparkTurbo.js`, which cite their
sources). A plan only ever lowers spark. Until December 2026 only the GM engines had one: every
other stock engine started as a finished dyno tune, and the best clean spark and mixture gained
it 0–1%, so a player could only make a stock engine slower. A base map for a changed engine is
still the physics', less its start-up retard.

What each naturally aspirated engine has left in it, spark and mixture alone, on its own fuel
(wheel figures; spark is at the power peak, stock against best torque):

| Engine | Stock, before | Stock, now | Best tune, now | Peak gain, before → now | Most torque found | Spark, stock / best | A real tune gains |
|---|---:|---:|---:|---:|---:|---:|---|
| VQ35DE | 241 hp / 243 lb-ft | 235 / 243 | 242 / 244 | 0.4 → 3.0% | 7 lb-ft | 21.6 / 29.1° | +7 whp at the peak and +12 at 5200 on a bone-stock car (my350z.com) |
| VQ35DE Rev-Up | 250 / 236 | 246 / 236 | 252 / 237 | 0.8 → 2.4% | 8 | 26.0 / 30.0° | 5.7%, light bolt-ons (my350z.com) |
| VQ35HR | 251 / 234 | 249 / 234 | 253 / 235 | 0.8 → 1.6% | 5 | 27.2 / 31.1° | 3–4% (my350z.com) |
| VQ37VHR | 283 / 247 | 281 / 247 | 285 / 248 | 1.1 → 1.4% | 6 | 26.8 / 30.5° | 1% (Hypertech), 1% (MotoIQ), 4.4% (EcuTek) |
| LS1 | 311 / 350 | 310 / 350 | 314 / 352 | 1.0 → 1.3% | 7 | 28.0 / 29.7° | 0 to 3% (corvetteforum.com) |
| 6.4 HEMI | 422 / 436 | 415 / 433 | 425 / 438 | 0.7 → 2.4% | 10 | 16.1 / 21.6° | 1.6% and +13 hp at 5200 (Hypertech); 4.5% (a tuner, forum.hptuners.com) |
| FA20D | 174 / 144 | 171 / 143 | 174 / 144 | 0.0 → 1.8% | 3 | 22.7 / 26.8° | 6% past the stock peak (Perrin) |
| AMG M156 | 441 / 428 | 434 / 430 | 447 / 432 | 0.9 → 3.0% | 10 | 24.0 / 32.2° | 4.4%, one E 63 (mbworld.org) |

The last column is a tuner's whole job, cams included, where the model's is spark and mixture:
that, and mixtures richer than any log here pins down, is why the HR, the FA20D and the Rev-Up
read low. The model's torque falls 0.6–0.9% at 4° under best, 2–3% at 8° and 5–6% at 12°, so a few degrees is
worth little on an NA engine, as tuners find (two degrees on a stock C5 gained nothing).

**Stock spark, and where it is from.** VQ35DE: logged, one 350Z, six runs averaged (my350z.com).
Rev-Up: the same log. HR and VQ37VHR: ESTIMATE, that log's distance under the model's best. LS1:
owners' reading of their stock tables and logs (ls1tech.com, corvetteforum.com). HEMI: the most
one tuner's near-stock 6.4 would keep on 93, 15° (forum.hptuners.com). FA20D: ESTIMATE, 4°, from
what adding 4° gained a stock car. M156: the 451 hp C 63's logged 24°, so the E 63's may be higher.

They are checked against GM's stock tables by ECU Lab Pro's benchmark, which fits
each GM engine's cam to its published power and compares cell by cell.

Measured on this code (October 2026), physics alone, against GM's tables:

| | LQ4 | LM7 | LR4 | LS6 | LS1 |
|---|---:|---:|---:|---:|---:|
| VE, mean error, % of GM's value | 4.6 | 4.4 | 4.0 | 4.5 | 10.0 |
| Spark, mean error, degrees | 3.1 | 4.0 | 3.1 | 3.5 | 3.5 |

VE is within 5% on four of the five; the LS1 reads 13% high below 4000 rpm. Part of every
VE difference is definitional: GM's VE is relative to the ECU's own charge-temperature
estimate, which the definitions do not expose. Spark is within 3–4 degrees on average, the
physics running 2.5–4.5 degrees more advance than GM above 4000 rpm and 2–6 less between
2000 and 4000; GM's tables also carry emissions and drivability choices a best-spark
calculation does not.

## Power

With these tables all thirteen factory engines make their published crank power within
5% (mean 1.8%, `node scripts/validate-physics.js`).
