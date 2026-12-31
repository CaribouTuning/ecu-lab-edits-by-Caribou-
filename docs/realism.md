# Realism: the game's engines and tunes against real ones

A tune the game makes, or helps the player make, should look to a working tuner like a real one:
real spark, real mixture, real shapes. This page records what it is checked against, what the
checks found, and what changed because of them. `node scripts/realism-audit.js` runs every check.

**Rule (as for the physics everywhere):** nothing is fitted to a single file. A real calibration or
a measured map can expose a wrong or missing effect; the effect is fixed from its own sources, and
the data is used afterwards to see whether it helped.

## The evidence

| Source | What it is | Used for |
|---|---|---|
| [BoredTruckOwner/LS_Based_Engine_Repository](https://github.com/BoredTruckOwner/LS_Based_Engine_Repository) (revision `aab180f`) | Stock GM Gen III engine-computer images with TunerPro definitions. 21 distinct stock calibrations match a definition by the operating-system number in the image (never by file name), read with ECU Lab Pro's readers (`claude/ecu-lab-pro-v0.1`, `src/calibration/gm.js`). | Spark at full throttle (high-octane table), power-enrichment λ. No licence is stated, so only summary statistics are kept: `data/realism/gm-stock-spark.json`. |
| EPA ALPHA map packages ([index](https://www.epa.gov/vehicle-and-fuel-emissions-testing/combining-data-complete-engine-alpha-maps)) | Engine-dynamometer fuel maps measured by the US EPA National Vehicle and Fuel Emissions Laboratory: speed, torque, fuel rate, efficiency. US Government work. | Brake efficiency at every speed and load: `data/realism/epa/*.csv` (2014 GM 4.3 L LV3, 2013 GM 2.5 L LCV, 2014 Mazda 2.0 L SKYACTIV-G, 2015 Ford 2.7 L EcoBoost). |
| LS1Tech and LS1GTO forced-induction threads ([8–10 psi timing](https://ls1tech.com/forums/forced-induction/1324912-timing-8-10psi.html), [turbo timing](https://www.ls1gto.com/threads/how-much-timing-are-the-turbo-guys-running.134858/), [stock-bottom-end 5.3](https://ls1tech.com/forums/forced-induction/1755182-stock-bottom-end-turbo-5-3-turbo-timing-table-with-holley-hp-advise-needed.html)) | What LS turbo tuners run on 93 with an intercooler: about 18–19° at 7–8 psi, 16° at 10 psi, 14° at 14 psi. Forum figures, but consistent across threads. | Boosted spark. |
| ECU Lab Pro, `docs/STOCK-TUNE-REFERENCE.md` | A stock 2015 6.4 L Hemi (GPEC2) calibration read from its own code. | It found the physics 5–12° more conservative than the factory below 3000 rpm: the same direction as GM's. |

## What it found (on `207b159`, knock constant 1.3)

**Fuel at full throttle is realistic.** GM commands λ 0.81–0.86 in power enrichment (about 12.1–12.6:1);
the game's factory tables run the same.

**Spark is not.** At full throttle the physics' knock limit sits *below* what GM ships on the fuel GM
calibrated for: the physics says GM's own calibrations knock, by up to 10° on the LS6 (premium) and
5–14° on the LM7 and LR4 trucks. A production calibration does not knock on its own fuel, so the knock
model is too cautious. The factory tables follow it: about 10° short of GM on the LS6 below 4000 rpm,
2–8° past it above (where the physics' best-power timing, not knock, sets them). Boosted, the gap is
the same size: an intercooled LS1 on 93 gets 8–16° at 7 psi where tuners run about 19°.

`KNOCK_TAU_SCALE`, the knock model's one fitted constant, was set to an unsourced anchor (a 10.3:1 engine
on 91 "about 4° knock-limited from 1500 to 4500 rpm"). Scanned against these sources it belongs near 2.5:
there GM's premium calibration sits at its knock limit, the trucks are knock-free on 87 with 1–9° in
hand, and the boosted LS1 lands at 18–21° at 7 psi.

**Efficiency is right.** Compared like with like (both engines near stoichiometric, at the EPA's own
speeds and loads), the game's brake efficiency is within about ±1.7 points of the EPA's at every load
band on all three engines, the two-valve pushrod LV3 included. An earlier reading of +6.6 to +10 points
near full load on the LV3 compared the game's stoichiometric part-throttle points with the EPA's
enriched full-load ones: enrichment costs brake efficiency on fuel burned, so that was fuelling
strategy, not combustion. Retracted.

**The engine model makes 1–3 bar too much at full load below about 3000 rpm** on all three EPA
engines. Their cam timing is not published (the comparison uses a 205° cam for each), and low-speed
breathing turns on it, so this is not yet evidence against the physics.

## What changed

- **Knock constant 2.5** (`KNOCK_TAU_SCALE`), anchored to the sources above: GM's premium LS6
  calibration sits at the physics' knock limit, the trucks run knock-free on 87, and an intercooled
  LS1 on 93 gets 18–21° at 7 psi. The game's factory spark is now within about 1° of GM's on the LS6
  below 4000 rpm.
- **Kalghatgi's K rises with engine speed** (`OCTANE_K_PER_RPM`). The knock limit climbed about 6° per
  1000 rpm (the LS6 on 91 from 19° at 1600 rpm to 44° at 5600), steeper than real engines: a knock
  constant fitted to GM at low speed left high speed lenient, and the one fitted to the 6.4 Hemi at high
  speed (ECU Lab Pro) left low speed cautious. Part of the cause was physical: the model placed K (where a
  fuel's effective octane sits between its RON and MON) from charge temperature alone, where Kalghatgi
  found it rising with speed in every engine he measured (SAE 2005-01-0239; slightly positive at
  6000 rpm), and Mittal and Heywood found speed one of the three things K depends on most (SAE
  2008-01-2414). Added at 0.2 per 1000 rpm, zero at 3500, the modelling convention built on those
  measurements (K −0.5, 0 and +0.5 at 1000, 3500 and 6000 rpm). The GM fit holds at `KNOCK_TAU_SCALE`
  2.5 (the LS6's limit 1.1° above GM's most advanced cell), the slope falls by about a third (LS6 38.5°
  at 5600 rpm, B58 24° at 6400 where it was 28°), and the boosted LS1 reads 18°, 20.5° and 24° at
  7 psi (3200, 4000, 4800 rpm) and 17.6° at 10 psi.
- **87 AKI regular** is offered, and the LM7, LQ4 and LR4 run on it, as GM calibrated them.
- **Engine-computer torque caps** on the factory turbo engines (N54, B58, EA888), at the rated torque
  or the rated power's torque, whichever is less: the flat plateaus BMW and VW enforce. The pull log
  shows the cap as a note, never as a fault.
- **Peak cylinder pressure limits by bottom end**: 105 bar naturally aspirated, 130 bar a factory
  boosted engine, 160 bar forged.
- **EA888**: the IS20 and IS38 surge lines and the 1500 rpm boost set from VW's ratings (the GTI makes
  255 lb-ft at 1500 against 258 rated).
- **Idle-column spark** (`IDLE_SPARK_RESERVE_DEG`). Compared on GM's own spark grid, cell by cell at
  the same air charge, light-load spark needs no cap: GM's trucks run 45–58° at the lightest loads, and
  the LS6's flat 40° is a choice in that performance calibration, not a pattern. What every LS family
  shares is the idle column: GM holds 800 rpm at about 20–24° from the lightest row to about
  0.3 g/cylinder, below best power, for idle spark reserve, where the factory rule had written best
  power (31–41°). Each engine's idle columns are now capped at its own MBT at that speed and 40 kPa less
  6°, the reserve fitted across the four LS families (the game minus GM there: 7, 4, 7 and 4°). The
  game's 800 rpm column now sits within about 2–6° of each engine's own GM table.
- **GM's own full-load spark on the stock GM engines** (`GM_STOCK_WOT_SPARK`). The factory rule wrote best
  power wherever knock allowed, 27–31° at full throttle, where GM ships its trucks 8–14° under that
  (LM7 and LQ4 about 14–17° at 3200–4800 rpm), the LR4 3–6° and the LS6 5–7° above 4000 rpm. LS tuners
  find best power at about 26–28° on 91–93 ([LS1Tech](https://ls1tech.com/forums/dynamometer-results-comparisons/282225-how-much-timing-you-seeing-wot-tuned.html),
  [HP Academy](https://www.hpacademy.com/courses/practical-standalone-tuning/holley-terminator-x-step-8-steady-state-ignition-tuning/)),
  where the game's physics puts it, so GM leaves timing on the table on purpose (towing, heat, poor
  fuel, an ageing engine), which is why adding timing to a stock LS makes power. The LS6, LM7, LQ4 and
  LR4 now run, at full load, the mean of their own calibrations' spark (summary data, by rpm, at their
  own air charge) wherever it is under the physics'. No base-LS1 calibration is in the source, so the
  LS1 runs what owners read from their stock tables and logs, and every other stock engine a plan
  of its own (December 2026, docs/factory-calibrations.md).
- **Plug gap is each engine's own.** The turbo presets leave the factory closed up to 0.8 mm
  (B58 and N54 0.030 in, EJ257 0.032 in, EA888 about 0.8 mm; sources:
  [NGK for the B58](https://www.ecstuning.com/b-ngk-parts/b58-performance-spark-plug-set/94201kt2/),
  [N54 plug guide](https://bmwtuning.co/bmw-n54-spark-plugs-guide/),
  [Subaru 22401AA670](https://www.rallysportdirect.com/products/22401aa670-subaru-oem-ngk-spark-plug)).
  The FA20DIT's was not found and is given the same. The naturally aspirated ones keep 1.0 mm,
  their real gaps not found either; at their cylinder pressure it does not misfire.
- **Truck head flow.** That spark took the trucks' horsepower 5.5% under their ratings: the over-
  advanced spark had been hiding top-end breathing the model gave them too little of. The trucks' heads
  had no bench figure, so the model sized their ports from the valve alone (195 cfm on the 706 / 862,
  218 on the 317). The Sloppy Mechanics LS head wiki benches all four stock castings on one table
  ([LSX head cast numbers / flow](https://sites.google.com/site/sloppywiki/everything-ls/lsx-head-cast-numbers-flow-swap-info)):
  706 / 862 226 cfm, 317 240, against the LS1's 241 at 227 and the LS6's 243 at 257. Carried by that
  ratio onto the bench the LS1's 243 cfm comes from: 243 and 257 cfm. Stock now: LM7 291 hp (rated 295),
  LQ4 314 (325), LR4 288 (285) at the time; docs/accuracy.md has today's.
- **Spool knock split between rows** (`KNOCK_LIMIT_DEG_PER_PSI`). A knock met between two load rows,
  as a turbo spools through 100–150 kPa, came out of both rows to the same number, leaving the
  atmospheric row with a notch (14° at 2500 rpm between 16° and 26° on a turbo LS1). The limit is now
  carried to each row's own pressure at 0.9° per psi, the rate the model's factory turbo tables fall at
  (B58 0.84–0.87, EA888 0.91–0.92, N54 0.65–1.03) and tuners' rule of about a degree per psi; the blend
  at the point that knocked is still held to the measured limit.
- **Full-load rows are monotone**: no full-load row asks for more spark than the row under it, in the
  factory tables and the safe base map; and a boost row a pull crossed too thinly to judge follows the
  row under it, as the rows past the boost already did.
- **Power enrichment from the atmospheric row on turbo builds.** A turbo fitted to a naturally aspirated
  engine, or a turbo engine of the player's, ran λ 1 (14.7:1) in the 100 kPa row, a row it passes
  through at full throttle while the turbo spools. It now enriches there as the naturally aspirated plan
  does (a turbo LS keeps GM's own power enrichment, λ 0.81–0.86) and richer with boost.
- **Altitude** (December 2026). A stock car holds its mixture in Denver. The ECU read its VE and cam
  tables at raw manifold pressure while the engine filled by that pressure over the thinner air
  outside, so at 1600 m the thirteen factory turbo engines ran 1.5–4.1% lean at full throttle and
  tripped their own lean protection. Read at the same load, all thirteen stay within 1.4% at full and
  40% throttle, as at sea level (`tests/altitude.test.js`). The spark table is still read at raw
  pressure: a stock VQ35DE hears about 2° of knock at 1500–2000 rpm up there.

## VVEL: the VQ37VHR's variable valve lift

The VQ37VHR (370Z, G37) meters part of its air with the intake valves. `src/sim/lift.js` turns a
setting into a lobe, the gas exchange breathes through that lobe, and `src/sim/ecu/airPath.js` does
the ECU's part: the pedal asks for air, the VVEL and cam tables answer with lift and phase, and the
throttle blade makes up the rest. No table adds power: a setting only moves valve events.

| Part | Where it comes from |
|---|---|
| Setting to duration, 26.6–77 °cam | EcuTek, [370Z ProECU guide](https://ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/7143430/370Z+ProECU+Tuning+Guide) |
| Setting to lift | EcuTek: 0.75 mm at 25, 11.5 at 70; Nissan's [JSME paper](https://www.jsme.or.jp/jsme/uploads/2016/12/awardn08-03.pdf): 0.7–12.5 mm. Straight lines between are an **estimate** |
| Stock VVEL and intake cam tables | EcuTek's printed Nissan tables. The separate full-throttle pair is not printed, so full throttle reads their 100% column |
| Valve events, valve sizes | Nissan's [G37 service manual, EM](http://pdf.textfiles.com/manuals/AUTOMOBILE/NISSAN/g37/em.pdf) |
| Fail-safe: fixed small lift, fuel cut above 3,500 RPM | [the same manual, EC](http://pdf.textfiles.com/manuals/AUTOMOBILE/NISSAN/g37/ec.pdf). The angle held when the sensor fails is an **estimate** |
| Motor speed, 150 °cam a second | **estimate**: nothing published was found |
| Runner 290 mm, valve springs, 3 in exhaust | **fitted** |

**Load axis.** Every table on this engine is read by calculated load: the air each cylinder takes
against the most it takes at that speed (100 kPa is full load). Manifold pressure cannot do it,
because the same pressure means different air at different lift. EcuTek describes Nissan's the same way.

**Against measurements.** Power is within 1% of Nissan's 332 hp and torque 8% over its 270 lb-ft.
Torque peaks at 3700 RPM where Nissan says 5200, on a curve flat within 3% from 3700 to 5200.
A stock car on a SuperFlow dyno made
[262 whp at 7000 and 210 lb-ft at 4600](http://www.370z.com/MagazineArticles/tabid/57/articleType/ArticleView/articleId/60/x.aspx).
The game shows 282 and 246: its torque falls 14% from 4600 to 7000 where the car's fell about 6%,
so it is too strong in the middle (issue #15 again).

**Fuel.** At the same torque (2000–3000 RPM, 80 lb-ft) the stock tables burn about 3% less than a fixed 60 °cam
lobe on the throttle, with 64 kPa in the manifold instead of 46. Nissan's paper gives VVEL with its
cam phaser 10%. The model has the pumping work only: easier-to-turn valve gear at low lift and
better mixing past a barely open valve are not in it.

## Cylinder deactivation: the Audi 4.0 TFSI on four

`src/sim/deactivation.js` has the shut cylinder, `src/sim/ecu/deac.js` the ECU's part. While four
cylinders are shut the point is solved as the smaller engine that fires, at the manifold pressure
that engine runs at, carrying the whole engine's rubbing friction and the shut cylinders' gas
springs. No number in it multiplies fuel: the saving is what is left when pumping falls and each
firing cylinder loses less heat for its work.

| What | Where it comes from |
|---|---|
| Cylinders 2, 3, 5 and 8 shut; 960 to 3500 RPM; third gear up; coolant 30 °C up; about 300 ms to change; one fresh charge trapped | Audi's own page on the engine (audi-technology-portal.de, "4.0 TFSI engine with cylinder on demand") |
| Torque line: 120 Nm at 1000 RPM rising to 140 | The 120 is Audi's. Audi's line reaches 250 Nm; ours stops where four cylinders leave closed loop in this model, an **estimate** |
| 3 s of steady running first, 10 Nm of room, the spark held back during a change, the ECU's torque model | **Estimates** |
| Gas spring loss, about 4 kPa of mean pressure | Computed: a closed cylinder with the model's own wall heat loss and its leakage settled |

The saving at one steady point is 11% at 147 Nm and 2000 RPM, 16% at 70 Nm, and more below that.
Audi states about 5% over a drive cycle, most of which is spent outside the window, and up to 20%
in moderate driving (its 2013 RS 6 and RS 7 release).

**Still different from the car:** the boosted part of Audi's window is not used; active engine
mounts and noise cancelling are not modelled, so the shake is only described; the stand and the
dyno run in fourth gear, so the gear limit never acts there; the valve springs' share of friction
is not taken off the shut cylinders.

## Sequential turbos and individual throttles: the 2JZ-GTE and the RB26DETT

`turbineInUse` and `compressorInUse` (`src/sim/hardware.js`) say what the exhaust and the air go
through at a speed. Below the changeover it is one turbine and one compressor of the pair, and the
same power balance is solved on them. Nothing adds boost or torque: the step at 4000 RPM is the
back-pressure of one small turbine going away. An engine without `engineConfig.sequential` gets its
own turbos back, unchanged.

| What | Where it comes from |
|---|---|
| Four valves: wastegate, exhaust bypass, exhaust control, intake control | Toyota's 1997 Supra manual (RM502U) |
| Bypass from about 3500 RPM, second turbo at about 4000 | Owners' and tuners' write-ups (mkivsupra.net, clublexus.com), which range from 3500 to 4500. Toyota prints no speeds |
| The bypass adds a quarter of one turbine's area | **Estimate**, from its 26 mm hole against a 48 mm turbine outlet |
| One turbo spins up in half the time | Half the wheels for the same exhaust |
| RB26DETT: six 45 mm throttles | gtrusablog.com |
| Volume between plates and valves, 0.55 of the displacement | **Estimate**: about 150 mm of 45 mm pipe a cylinder |

The six throttles change part throttle and LIVE: `equivalentOpening` (`src/sim/throttle.js`) gives the
opening of one ordinary body with the same area, and the small volume fills faster. At full throttle
the model prices the ducts ahead of the plates, so they change nothing there.

**Still different from the car:** Toyota's ECU also asks for enough throttle before the change; here
speed alone decides. The brief dip in boost while the second wheel catches up is not modelled. Boost
at 1500-2500 RPM is set by the boost curve on both arrangements, so a full-throttle pull shows less
of one turbo's early spool than LIVE does. The RB26's two airflow meters are modelled as one.

## What is open

- **GM truck torque**: with GM's own spark, the bench head flow and the one intake manifold the three
  truck engines share, the LM7 reads 9% over its torque rating, the LQ4 5% and the LR4 15% (9% over on
  power). Stock LM7 trucks measured 253–295 lb-ft at the wheels
  (tests/presets.test.js, `KNOWN_GAPS`). Engine-dyno tests of the same engines, stock inside with
  long-tube headers, an electric water pump and no accessories, say the ratings are the low side:

  | Engine | Measured | Game, same parts |
  |---|---|---|
  | 4.8 LR4 | 335 hp @ 5200, 344 lb-ft @ 4900 ([EngineLabs](https://www.enginelabs.com/news/making-an-easy-500-horsepower-from-a-junkyard-4-8-ls-with-comp-cams/)); 335 and 345 ([Street Muscle](https://www.streetmusclemag.com/?p=8891)) | 352 @ 5700, 360 @ 3700 |
  | 5.3 LM7 | 345 hp @ 5100, 381 lb-ft @ 4300 ([Street Muscle](https://www.streetmusclemag.com/?p=8990)) | 361 @ 5400, 398 @ 3600 |
  | 6.0 | 404 hp ([Street Muscle](https://www.streetmusclemag.com/?p=6159)) | 401 @ 5300 |
  | 4.8, Comp 212/218 cam | 382 hp, 359 lb-ft (the EngineLabs test above) | 389, 361 |
  | 5.3, 11 psi, stock cam | 603 hp @ 5600, 612 lb-ft @ 4600 ([Street Muscle](https://www.streetmusclemag.com/?p=3650)) | 587 @ 5600, 640 @ 3500 |

  Peaks are within 6%. What is still wrong is where torque peaks: 700–1200 rpm too early on
  every one, because the model fills the cylinder too well below 4000 rpm. That is the curve-shape
  problem of #15. `tests/published-dyno.test.js` holds the truck engines to these tests.
- **High-rpm knock limit.** Still above what tuners report: LS tuners on 93 say past about 26–28° at
  full throttle only knocks ([LS1Tech](https://ls1tech.com/forums/dynamometer-results-comparisons/282225-how-much-timing-you-seeing-wot-tuned.html)),
  where the LS6's limit on 91 reads 38.5° at 5600 rpm; a stock B58 logs about 17.5° at 6500 rpm and
  10.5 psi ([Bimmerpost B58 log thread](https://f30.bimmerpost.com/forums/showthread/1648722/b58-log-review-thread)),
  where the B58's limit reads 24°. Neither is a measured knock limit (a tuner stops at best power, BMW's
  stock timing carries its own margin), and the measured knock-limit-against-speed curves are in paywalled
  papers. Best-power timing (about 30–31° up top) caps what a table can usefully hold, so the leniency
  mostly cannot reach a tune.
- **LR4 on 87, one calibration of the three.** The physics' knock limit is 3.5–5.4° under GM's most
  advanced LR4 spark from 1600 to 3200 rpm, but that spark is one image, the 2002 manual-gearbox truck
  (OS 12212156), 12° ahead of the other two at the same air (28° against 16° at 2000 rpm, 0.60 g).
  Against the mean of the three the limit has 1.2–3.3° in hand there and 6–12° above 3600 rpm. The
  manual's figure is also up to 5° past the model's best-power timing, where spark makes no more
  torque, and GM relies on the knock sensor to pull it back to the low-octane table. No knock
  constant was moved for it: raising it enough would loosen the high-rpm limit above further.
- **Low-speed part load.** At 1000–2000 rpm and mid load, GM runs 3–5° under the game's spark on every
  LS family, more toward idle. The burn's speed dependence is not the cause: MIT's
  [2.61 lecture notes](https://web.mit.edu/2.61/www/Lecture%20notes/Lec.%2009%20SI%20engine%20combustion%20I.pdf)
  give burn duration as about rpm^0.2, steeper than the model's line, and putting that in lowers
  low-speed spark 1–4°, but at full load it takes best-power timing on the LR4 to 6–9° *under* GM's
  own spark at 2000–3200 rpm (4–9° before) and the LS6's factory spark to 2° under. It was tried
  and taken out. Whether that is emissions and drivability strategy (retard for NOx, tip-in
  feel) or the physics' best-power timing running early at low speed, the data cannot say; nothing was
  changed for it.
- **Part load on a turbo build** runs 3–6° more spark than the same engine naturally aspirated, from
  the exhaust backpressure the turbine adds (more residual gas, a slower burn). Not checked against data.
- No base LS1 calibration is in the source (its "2004 Corvette" image states 5.7L HO, the Z06's LS6).

## GM's high and low octane spark tables

An option on the five GM Gen III engines (LS1, LS6, LQ4, LM7, LR4), off by default: TUNE → SPARK,
"Low-octane table". Other makers' computers work differently and are not offered it. The code is
`src/sim/ecu/knockLearn.js`; it changes only the spark commanded.

| What the game does | Source |
|---|---|
| The computer looks up both tables and interpolates between them on a learned value: none learned is the high-octane table, and knock moves it toward the low-octane one | HP Tuners help, [spark advance](https://www.hptuners.eu/help/vcm_editor_parameters_gm_eng_spark_advance.htm) |
| Knock control still pulls spark at once; the learned value is the longer-term part, and returns slowly to the high-octane table when no knock is heard | HP Tuners help, [spark retard](https://www.hptuners.eu/help/vcm_editor_parameters_gm_eng_spark_retard.htm) |
| Learning only at 50 kPa and up, 300 to 6200 rpm, coolant 55 °C and up, intake air above -40 °C, and 15° of knock retard or less | Stock calibrations in LS_Based_Engine_Repository (above), B6213 to B6218 |
| Knock retard past 2° moves it 0.488% a step toward the low table; no knock moves it 0.293% a step back | The same images of OS 12212156, B6223 to B6225, by the repository's v6 definition (a community file from its "Need Testing" folder). The commonest value of 11 files, some of them copies of each other: the others are 1°, 0.98 or 0.29% down, 0.15% back |
| The low-octane table starts 0, 3, 6 and 7° under the main one from light load to full | B5913 less B5914 on stock LM7, LR4, LQ4 and LS6 images, rounded. One 2004 LM7 image has the two tables the same |
| The learned value is kept between pulls, and a reset puts it back on the high-octane table | B6219: 1.0 (all high octane) after the computer loses power |

**Not sourced:**

- **How often a step is taken.** No source found says. 0.1 s is assumed (`KNOCK_LEARN_STEP_S`): a
  10 s pull that knocks throughout learns about half way, and full recovery takes about 34 s of
  loaded running. Only the ratio between the two rates is the calibration's own.
- **The load axis.** GM's is grams of air per cylinder; the starting table is put on manifold
  pressure at 0.0075 g per kPa.

**Left out:** the calibration's gains that weight learning by load, speed, coolant and the size of the
retard (how they combine is not described), and the jump to the low-octane table on a MAF fault (the
game has no MAF fault). The low-octane table is kept as degrees under the main one, where a real file
holds whole timing values, so raising the main table here raises both. The game keeps the learned
value until the page is reloaded or another engine is loaded.
