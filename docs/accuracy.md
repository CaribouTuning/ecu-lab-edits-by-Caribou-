# How accurate is ECU Lab?

ECU Lab is a teaching model. It is meant to get the **direction** of every change right
(what knocks, what leans out, which way a part moves power) and the **size** close. This
page says where it is close, where it is not, and how that is checked.

Two kinds of number appear here. **The model's own figures** — the presets table and the
size of each approximation below — are checked by `tests/accuracy-claims.test.js`: if the
physics moves one, that test fails and names the sentence to update, so this page cannot
quietly go stale. **The real-engine figures** they are compared with come from the
sources cited beside them. No test can measure a car, so those are only as good as their
source, and the weaker sources are marked as such.

## How it is checked

| Test | What it holds the model to |
|---|---|
| `tests/presets.test.js` | Each of the twenty-five factory engines makes its published power (±5%) and torque (±10%), peaks where the maker says (±500 RPM), and does not knock. Two miss and are listed there as known gaps: the LR4 (8% over on power, 15% on torque) and the FA20D (12% over on mid-range torque). |
| `tests/benchmark.test.js` | Everything else a dyno sheet or a textbook would show about those pulls — mixture, timing, fuel per horsepower, air per horsepower, exhaust temperature, cylinder pressure, load per litre, friction — sits inside the range real gasoline engines run in, and boost pays roughly what it does on a real engine. |
| `tests/physics-invariants.test.js` | Laws checked on 1,500 random operating points and 120 random builds: energy (no cycle beats the ideal Otto cycle), units (hp = torque × RPM ÷ 5252, airflow, mixture and mean pressures agree), and every lever pulls the right way (octane, boost, intercooling, compression, MBT, retard, mixture, knock, and boost never falling as more is asked for). |
| `tests/consistency-fuzz.test.js` | On 40 random builds, the TUNE advisor, the dyno pull log and LIVE tell the same story, and following the advice clears the knock it reports. |
| `tests/tuning-consistency.test.js` | The same, pinned on hand-picked engines, including LIVE at idle and on the rev limiter. |
| `tests/ve-learn.test.js` | The VE table is corrected only from what a tuner could log: the wideband against the table's target, the fuel trims, and the MAF's own error kept out (a cold air intake on the stock tune logs its real 0–5% VE gain, not the MAF housing's 10%). Only logged cells move; half-steps converge; nitrous, maxed injectors, protection, cut, warm-up and transients are left out; a log already applied cannot be applied twice. |
| `tests/setup-causes.test.js` | A constant that does not describe the part fitted (MAF scalar, dead time, assumed rail pressure) is named by the pull log as itself, never as a VE error, and typing what it says clears it. In closed loop the dyno holds the target while the trims carry the error, up to their limits. |
| `tests/fault-codes.test.js` | LIVE's fault codes: each sensor circuit's low and high code, pending on one drive and confirmed on the next, none on a healthy engine, and what each dead sensor does to the ECU's protections. |
| `tests/ui/tutorial.test.jsx` | The tutorial stays within five minutes, and the tutorial and the Learn guide quote the game's own numbers: its stock pull is the pull the app makes, every worked scenario does what its article says (over-advanced spark knocks and gains nothing; the intake logs MAF and lean entries; the retune clears both), and every numbered callout still points at something on its live screen. |
| `tests/accuracy-claims.test.js` | Every figure this page and Learn article 34 quote about the model. |
| `tests/blower.test.js` | Superchargers: boost from low down on a Roots or twin-screw and climbing with RPM on a centrifugal; the pulley sets boost; a positive-displacement blower's efficiency falls past its design ratio no faster than isochoric compression, so its boost always settles where the engine swallows it; the crank pays the compression work; efficiency ranks and heats the charge as the makers publish; no lag on LIVE; ~7 psi intercooled adds 35–50%; an over-spun blower is flagged with a pulley that fixes it. |
| `tests/nitrous.test.js` | Nitrous: its oxygen and breakdown heat; bottle pressure against the racing charts; a 100 shot's 5–6 lb/min; gain in step with the shot; the knock limit falling a few degrees per 50 hp (3–4° on pump 93, where tuners start from 2°); a wet kit rich on a cold bottle; a speed-density ECU fuelling for the air the vapour displaced, the pull log's fuel correction clearing it in one step, closed loop standing down while spraying, and a weak pump starving the kit; the controller's window, ramp and lean cut, on the dyno and LIVE. |

Random builds are seeded (`tests/randomBuilds.js`), so any failure names a seed that
rebuilds the exact engine.

## The factory engines against their ratings

Crank figures; the app shows wheel figures, 15% lower. Every simulated cell is checked
against the model by `tests/accuracy-claims.test.js`; the rated figures are the makers'.

| Engine | Rated | Simulated | Peak power RPM (rated / sim) | λ | Timing | BSFC lb/hp·h | hp per lb/min air | EGT °C | Peak cyl. bar | BMEP bar at peak torque |
|---|---|---|---|---|---|---|---|---|---|---|
| Nissan VQ35DE | 287 hp / 274 lb-ft | 276 hp / 286 lb-ft | 6200 / 5900 | 0.833 | 21.6° | 0.461 | 10.6 | 738 | 69 | 13.9 |
| Nissan VQ35DE Rev-Up | 300 hp / 260 lb-ft | 289 hp / 278 lb-ft | 6400 / 6500 | 0.814 | 26.0° | 0.483 | 10.4 | 743 | 68 | 13.5 |
| Nissan VQ35HR | 306 hp / 268 lb-ft | 293 hp / 275 lb-ft | 6800 / 6800 | 0.851 | 27.2° | 0.471 | 10.2 | 765 | 68 | 13.4 |
| Nissan VQ37VHR | 332 hp / 270 lb-ft | 331 hp / 291 lb-ft | 7000 / 7100 | 0.835 | 26.8° | 0.470 | 10.4 | 744 | 69 | 13.4 |
| BMW N54 | 302 hp / 295 lb-ft | 302 hp / 294 lb-ft | 5800 / 5500 | 0.788 | 11.0° | 0.499 | 10.4 | 758 | 64 | 16.8 |
| BMW B58B30M0 | 320 hp / 330 lb-ft | 321 hp / 329 lb-ft | 5500–6500 / 5700 | 0.980 | 16.1° | 0.389 | 10.7 | 784 | 76 | 18.7 |
| BMW B58B30M1 | 382 hp / 369 lb-ft | 384 hp / 368 lb-ft | 5800–6500 / 5600 | 0.959 | 12.8° | 0.390 | 10.9 | 795 | 87 | 20.9 |
| VW EA888.3 (GTI) | 220 hp / 258 lb-ft | 221 hp / 259 lb-ft | 4700–6200 / 4700 | 0.980 | 14.2° | 0.388 | 10.7 | 797 | 86 | 22.3 |
| VW EA888.3 (Golf R) | 292 hp / 280 lb-ft | 293 hp / 280 lb-ft | 5400–6500 / 5600 | 0.947 | 14.8° | 0.390 | 11.1 | 779 | 99 | 24.1 |
| GM LS1 (C5 Corvette) | 350 hp / 375 lb-ft | 365 hp / 412 lb-ft | 5600 / 5500 | 0.840 | 28.0° | 0.499 | 9.7 | 739 | 68 | 12.4 |
| GM LS6 (Cadillac CTS-V) | 400 hp / 395 lb-ft | 392 hp / 412 lb-ft | 6000 / 5700 | 0.847 | 23.4° | 0.498 | 9.7 | 754 | 67 | 12.4 |
| GM LQ4 Vortec 6000 | 325 hp / 370 lb-ft | 314 hp / 389 lb-ft | 5200 / 4700 | 0.835 | 16.7° | 0.540 | 9.1 | 780 | 44 | 11.1 |
| GM LM7 Vortec 5300 | 295 hp / 335 lb-ft | 304 hp / 364 lb-ft | 5200 / 5300 | 0.801 | 18.4° | 0.572 | 8.9 | 755 | 48 | 11.6 |
| GM LR4 Vortec 4800 | 285 hp / 295 lb-ft | 309 hp / 340 lb-ft | 5200 / 5400 | 0.834 | 24.9° | 0.510 | 9.6 | 746 | 59 | 12.0 |
| Chrysler 6.4 HEMI (392) | 485 hp / 475 lb-ft | 488 hp / 509 lb-ft | 6100 / 5700 | 0.859 | 16.1° | 0.442 | 10.7 | 753 | 71 | 13.5 |
| Subaru FA20D (BRZ) | 200 hp / 151 lb-ft | 201 hp / 168 lb-ft | 7000 / 7300 | 0.819 | 22.7° | 0.458 | 10.9 | 696 | 71 | 14.3 |
| Subaru FA20DIT (WRX) | 268 hp / 258 lb-ft | 269 hp / 258 lb-ft | 5600 / 5600 | 0.796 | 11.2° | 0.490 | 10.4 | 773 | 82 | 22.0 |
| Subaru EJ257 (WRX STI) | 305 hp / 290 lb-ft | 292 hp / 289 lb-ft | 6000 / 6000 | 0.770 | 23.5° | 0.541 | 9.8 | 802 | 63 | 20.1 |
| Porsche 9A2 3.0 (991.2 Carrera) | 370 hp / 331 lb-ft | 371 hp / 331 lb-ft | 6500 / 6000 | 0.795 | 20.8° | 0.478 | 10.7 | 741 | 82 | 18.9 |
| Audi 2.5 TFSI (RS 3) | 394 hp / 354 lb-ft | 391 hp / 355 lb-ft | 5850–7000 / 7100 | 0.789 | 12.2° | 0.570 | 9.1 | 837 | 81 | 24.4 |
| Audi 4.0 TFSI (C7 S6) | 420 hp / 406 lb-ft | 421 hp / 405 lb-ft | 5500–6400 / 5600 | 0.799 | 19.7° | 0.486 | 10.5 | 744 | 80 | 17.3 |
| Mercedes-AMG M156 (E 63 AMG) | 507 hp / 465 lb-ft | 511 hp / 506 lb-ft | 6800 / 6800 | 0.907 | 24.0° | 0.441 | 10.2 | 785 | 70 | 13.9 |
| Mercedes-AMG M177 (C 63 S) | 503 hp / 516 lb-ft | 504 hp / 515 lb-ft | 5500–6250 / 5600 | 0.798 | 12.3° | 0.495 | 10.3 | 767 | 84 | 22.0 |
| Nissan RB26DETT (Skyline GT-R) | 316 hp measured (276 printed) / 289 lb-ft | 321 hp / 306 lb-ft | 6800 / 6600 | 0.765 | 24.1° | 0.511 | 10.5 | 748 | 91 | 20.3 |
| Toyota 2JZ-GTE (Supra Turbo) | 320 hp / 315 lb-ft | 329 hp / 332 lb-ft | 5600 / 6000 | 0.771 | 22.0° | 0.521 | 10.2 | 767 | 74 | 18.9 |

Cam durations are published figures where a source was found, with the source beside
each in `src/sim/presets.js` (the LS1, LQ4, LS6, LM7, LR4, 6.4 HEMI and N54; the VQ35DE and
VQ35HR inferred from Nissan's quoted 248° and the early VQ's 238° = 208° at 0.050 in; the
EJ257 from Crower's 0.050 in figures; the VQ37VHR from Nissan's service manual and EcuTek's
VVEL tables, docs/realism.md; the FA20D and FA20DIT from durations quoted at the
valve's opening, converted through the model's own lift curve at 0.1 mm, as the N54's). Only
the B58s and EA888s, with no factory figure found, carry fitted cams, and their comments say
so. The Subarus run their real dual AVCS phasers on the factory schedule, the FA20D on its
published 60° intake and 54° exhaust range, the others on the model's usual range (theirs is
not published). Every pull above is the app's own: the hardware's breathing from the gas-exchange model as
the truth and the ECU in the loop (`src/sim/rig.js`). Every engine is within a few horsepower of its peak
within 500 RPM of its rating's speed (the LQ4's flat top peaks 600 under it). Where the model still misses, measured (KNOWN_GAPS in `tests/presets.test.js`):

- **Rated power is within 5% on 24 of the 25** (the VQ35HR 4.2% under, the LS1 4.3% over). The LR4 4.8
  makes 309 hp against 285, 8% over.
- **Rated torque is within 10% on 23 of the 25.** The LR4 reads 15% over its 295 lb-ft on GM's own
  full-load spark; the 5.3 with the same heads, cam and intake manifold reads 9%. Measured engines
  say it is mostly the ratings that are low: set up like a published engine-dyno test (long tubes,
  no accessories), both trucks are within 6% of it (`tests/published-dyno.test.js`,
  docs/realism.md). The FA20D
  makes 156 lb-ft at Subaru's 6400 RPM against 151, but 169 lower down, where the real engine's
  curve dips and the model's does not.
- **Peak torque on the other naturally aspirated engines comes 300–1100 RPM before the published
  speed.** Their curves are flat there: at the makers' own speed every one but the LR4 is within 8%.
- **The factory turbo engines land on their rated torque** because their engine computers hold
  it, by trimming boost, as BMW's and VW's load-based computers do (presets.js
  `factoryTorqueLimit`; the pull log shows it as a note). The torque is the physics' own up to
  that limit; above it the boost comes out. Without the limit the N54 makes about 11% more,
  inside what stock cars measure on a dyno.
- **The FA20D reads 12% over on torque** (169 lb-ft through the mid-range against 151 at
  6400) while making 205 of its 200 hp: the real engine's curve dips near 4000 RPM and peaks
  at 6400, the model's is flat, the naturally aspirated shape gap of #15 and #19.
- **The turbo Subarus run their own factory turbos and stock boost** (the IHI VF48 and Garrett
  MGT2259S compressors, sized from their published inducers; the boost targets from owners'
  logs), and the factory torque limit holds their ratings, as the drive-by-wire ECUs do. The
  EJ257 runs the rich full-throttle fuel owners report from Subaru's map (about 11.0 at the top).
- **The German engines.** What is published and what is not:

  | Engine | Cam timing | Compressor | Boost |
  |---|---|---|---|
  | Porsche 9A2 3.0 | **estimate** | 49 mm wheel (COBB); inducer estimated | 13 psi peak (COBB), shape fitted |
  | Audi 2.5 TFSI | Audi's lift curves (Self-Study Program 920273) | **estimate** | 1.35 bar peak (Audi), shape fitted |
  | Audi 4.0 TFSI (S6) | **estimate** | **estimate** | not published, fitted |
  | AMG M156 | Web Cam's stock figures, read second-hand (the page would not open) | none | none |
  | AMG M177 | **estimate** | 41.7 mm inducer (VRP Speed) | 1.2 bar peak (Wikipedia), shape fitted |

  The cam estimates are 190° / 198° at 0.050 in, among the published figures of other factory
  direct-injected turbo engines. The factory torque limit holds these ratings, so a match there says
  the engine can make it, not that the cam is right. They hold their torque on about 7 psi (9A2),
  5 (S6) and 11 (M177), less than the real engines are reported to run: the model fills better per
  psi. The RS 3's exhaust cam is held 40° retarded, near the end of its published 42° range, by an
  estimated schedule. It reaches its rated torque by about 2100 RPM, where Audi rates it from 1700. The M156 is the E 63's 507 hp version: on its stock cams the model makes
  that, not the 451 hp Mercedes held the C 63 to.
- **The Japanese straight sixes.** Neither has a factory torque limit: their computers steered boost
  only, so the torque is the physics' own, 6% and 5% over.

  | | RB26DETT (R34, 1999-2002) | 2JZ-GTE (US, 1993-1998, no VVT-i) |
  |---|---|---|
  | Power it is set against | 316 hp, what stock engines are reported to make. Nissan printed 276, the ceiling Japan's makers had agreed | Toyota's US rating. The Japanese engine was printed at 280 PS, on smaller cams and injectors |
  | Cams | Tomei's table of factory cams: durations, lift and centres | Durations and lift published; centres an **estimate** |
  | Duration at 0.050 in | **estimate**: 240° / 236° read at 0.2 mm of lift, the height at which HKS's advertised and 1 mm figures for its RB26 cam agree | **estimate**, the same way, from 233° / 236° |
  | Ports | **estimate**: no bench figure that states its test was found | the middle of six owners' bench tests at 28 inches |
  | Valve springs | **estimate** (the app's usual) | Toyota's manual, open load worked out from it |
  | Compressor | 39.6 mm inducer, read second-hand | 37 mm, measured on the Japanese CT20; the US CT12B taken as the same, an **estimate** |
  | Boost | about 10 psi published; the fall past 5000 RPM **fitted** | 8.8 psi, the bottom of Toyota's 8.8-10.8; the shape below 5600 and the exhaust pipe **fitted** |
  | Full-throttle mixture | owners' logs, held at 11.2:1 | owners' logs, 11.0-11.3:1 |

  Check: *Road & Track* put a stock 1993 Supra Turbo on a chassis dyno at 275 hp at the wheels; the
  app's pull reads 285. The 2JZ's peak is 500 RPM late and the RB26's 400 early: both curves are flat
  there. Their spark at peak power, 27.3° and 26.4°, is about a degree past the 26° the other turbo
  engines are held to; no stock spark map was found to check it against. The 2JZ-GTE's sequential turbos and the RB26's six throttles are in [realism.md](realism.md).
- **Two-step cam lobes** (`src/sim/ecu/lobes.js`): the RS 3's short exhaust lobe and changeover come
  from Audi's programme; at a light cruise the model saves about 5% of fuel on it. The 9A2's small
  intake lobe has Porsche's 3.6 mm lift, timing from the 9A1 read second-hand, and an estimated
  changeover. The model finds almost no saving from it: it does not count the lighter valve spring
  work or the faster burn a small lift gives, which is what Porsche fits it for.
- **Cylinder deactivation** (the S6 engine only): sources, estimates and what is left out are in
  [realism.md](realism.md). The C 63 S's M177 has none: AMG first fitted it to a
  turbocharged engine on the later E 63 ([press release](https://www.mbusa.com/vcm/MB/DigitalAssets/pdfmb/about_us/Mercedes-AMG-E63.pdf)).
  None of the GM truck and LS presets are the later engines that have it.
- **Left out: the Porsche 9A1 3.8.** On its cam card the model makes the rated 385 hp and 310 lb-ft
  within 2%, but peaks at the 7500 limiter where Porsche says 6500, and only an unreal intake runner
  brings that down.
- **The VQ35DE Rev-Up makes 4% under its 300 hp** (289) on its published cams.

The twin-plug HEMI runs about 22° of spark at peak power where one-plug engines run 26–31°:
two flames burn the charge faster (engine.js), so best torque needs less advance.

## The air model (November 2026)

Volumetric efficiency is not a fitted curve. `src/sim/breathing.js` integrates one
cylinder's gas exchange crank angle by crank angle, from the exhaust valve opening (the
blowdown) through the exhaust stroke, the overlap and the intake stroke to the intake valve
closing:

- **Valves** are compressible orifices (Heywood, *Internal Combustion Engine Fundamentals*,
  App. C) on their own open area: the curtain while low, the port throat once high, with one
  discharge coefficient (`BREATH_VALVE_CD` 0.75, the mean of the benched heads in
  `presets.js`). A head measured on a flow bench
  carries its port's flow instead (`intakePortCfm`: the LS1's 241 casting and the LS6's 243).
- **Cams** open on constant-velocity ramps before the flank (Norton, *Cam Design Handbook*),
  so seat duration runs about 50° past the 0.050 in figure as stock lobes do, and each lobe
  has its own duration. The exhaust lobe also sets where the cycle's expansion ends
  (`cycle.js evoAtdcDeg`).
- **The intake runner** is a linear acoustic line: the valve's suction wave reflects at the
  plenum (by the area ratio, the plenum sized at 0.8 of the displacement after Blair) and
  returns as ram; the waves left at intake closing ring on into the next cycle. Its length is
  tuned once, for the cam the engine left the factory with, so the torque peak lands on the
  published speed, and a cam swap keeps it.
- **The exhaust primary** is an acoustic line too: the blowdown launches a pressure wave that
  reflects at the collector as suction, which is what headers are. At a header's collector
  the wave meets every other branch of the merge, the other primaries and the outlet, so it
  reflects as into their summed area (linear junction theory: Kinsler & Frey, branched pipes;
  Blair, *Design and Simulation of Four-Stroke Engines*, ch. 2): about -0.62 on a V6's
  3-into-1, not the -0.38 of a single pipe twice the primary's area.
- **The head and cam card** are parts (`headDefaultsOf` gives the figure each starts from,
  and typing it in changes nothing): lift at each valve, exhaust valve size, exhaust port
  flow on the bench, and the lobe separation with the installed intake centreline, which put
  the exhaust centreline at 2 LSA - ICL (overlap = mean duration - 2 LSA: two degrees of
  overlap for each degree of separation). A head or cam change keeps the intake runner, as
  a cam swap does. A cam phaser moves only its own lobe: until November 2026 an intake
  phaser also moved the exhaust lobe, doubling the overlap it adds.
- **Degreeing the cam reaches the closed cycle** (December 2026). The installed intake
  centreline and the lobe separation set the intake closing and the exhaust opening the
  burn, knock and peak pressure are worked out from (`deriveEngine` `ivcAbdcDeg`,
  `evoAtdcDeg`), not only the breathing. Before, a cam installed 4° advanced breathed 4°
  advanced but trapped the compression of one installed straight up.
- **Lift loads the springs** (December 2026). The spring slider reads in pounds (seat load,
  load at full lift, rate; about a stock GM LS beehive on a pushrod engine, lighter on an
  overhead cam), and a cam card's lift moves the float speed: the valve's acceleration goes
  as lift over (duration / speed)^2 and only the spring holds it on the lobe, so float goes
  as the square root of spring force over lift. A high-lift cam on the same springs floats a
  few hundred RPM sooner, and the pull log's "raise the spring rate to N" is a rate that
  holds the valves with that lift.
- **A pushrod valvetrain floats sooner** (December 2026). Its lifter, pushrod and rocker
  add moving mass an overhead cam does not have, so on the same slider it floats at 0.76 of
  the overhead cam's speed (`FLOAT_VALVETRAIN_SCALE`): a stock LS1 at about 6,600 RPM, where
  owners report stock springs floating from about 5,600-6,000 RPM once tired (it read 8,650
  before). The LS6 and the 6.4 HEMI carry the stiffer springs their factories fitted, sized
  to hold their limiters, and a player's own pushrod engine gets springs sized for its own
  valvetrain. The VE's float collapse and the pull log's float speed are now the same number
  (a cam card's lift moved only the log's).
- **A cam card that gives only the centreline keeps the model's lobe separation**
  (December 2026), so the whole cam moves, exhaust with it. It used to drag the exhaust
  lobe onto the intake's centreline, which tightened the lobe separation instead.
- **A factory torque limit sees only the air it meters** (December 2026). The ECU's torque
  model works from its air mass, as Bosch ME7/MED17's torque structure does, so a nitrous
  kit's oxygen past the air meter is not trimmed back out by boost: a 75-shot on a
  torque-limited turbo engine (B58, EA888, the Subarus) now pays about 60-65 wheel hp, where
  the limiter used to cancel it.
- **Headers and the catalyst** are parts too: header primary length and bore on the
  acoustic primary, and the converter's substrate. Its channels are laminar, so its
  restriction goes as 1 / (open frontal area x hydraulic diameter^2) from the cell density
  and wall thickness: Corning's standard 400-cell, 6.5-thou ceramic is the stock one, and a
  200-cell metallic one on 2-thou foil passes about a third of the drop (0.32). A test pipe
  removes it.
- **Residual gas** and the fresh charge are tracked separately, with Woschni's gas-exchange
  heat transfer. Every cell runs on the stoichiometric full-charge exhaust temperature: the
  burned gas is set by the mixture, not the load.
- **The throttle** is an orifice too (`src/sim/throttle.js`): a pull's load is a throttle
  opening, and the manifold pressure is where the plate's flow meets the engine's draw. The
  inlet duct and filter lose a share of the dynamic pressure, which is where a cold air
  intake gains.
- **The exhaust system** after the ports costs pressure as the square of the gas speed
  through it (`exhaustSystemDropKpa`): an undersized pipe holds back-pressure on the
  cylinders at high flow; an oversized one gains little and costs no low end.

The empirical VE curve, its bolt-on bonuses, the inlet Mach multiplier and the fitted
backpressure and overlap penalties are gone. Sections below that describe them are the
history of how the model got here; where one disagrees with this section, this section is
the model.

Known limits of the air model, measured:

- **Cam swaps, against dyno tests of the same swap.** GM's 196/201 to a 224/228 grind on an LS1
  with the rev limit at 6500 gains 10.5% here, where cam-only swaps on stock LS1s measure about
  9-10%. Jim Wolf's C2 cams on a 2003-05 VQ35DE with headers, high-flow cats and an exhaust, each
  tuned for its cam, gain 5.7% here turned to 7000 RPM and 3.9% at the stock 6600 limit; MotoIQ's
  dyno measured 5.9% (13.3 whp). Both lose a few whp below 4400 RPM
  (`tests/published-dyno.test.js`). Bolted in on the stock file they gain 2.6%: the mixture goes
  lean up top and the intake phaser is parked where the stock cam wants it. The VQ presets run
  their cams from Jim Wolf's measured card, not from Nissan's advertised degrees. This is one test
  of one car, and it leans on the runner length, which is not published and is fitted to Nissan's
  power: 40 mm shorter, the gain is 2.6%; 40 mm longer, 5.2%.
- **Headers** gain about 1% on the stock VQ35DE where dynos measure 3–6%, and their primary
  length moves its torque peak little: its cam has almost no overlap for the suction wave to
  work through. On a cammed LS1 (25° of overlap) long tubes gain 1.5–2 VE points and longer
  primaries build low-end filling, the right direction and short of real headers. One linear
  acoustic line per primary is not a full 1-D gas-dynamic model, and the suction a real
  header pulls at overlap comes from the non-linear blowdown pulse.
- **An exhaust port's restriction is priced in the residual it leaves, not in pumping
  work.** Pumping (`friction.js`) is taken on the manifold's pressure; the cylinder's own
  pressure on the exhaust stroke, which a choked port raises, is not yet integrated into it.
  It cannot simply be swapped in. Measured in November 2026 (the gas exchange's own ∮p dV,
  exhaust BDC to intake BDC, full throttle, 2.5 in pipe), the cylinder's loop is about three
  times the manifold difference: on the VQ35DE Rev-Up 30 kPa at 2500 RPM and 136 kPa at
  6000, against 10 and 41 kPa across the manifolds. Headers take 26 kPa of it off at 6000,
  which would be about 2% of power: the size of the missing header gain. But real full-load
  pumping losses at rated speed are some tens of kPa (Heywood 1988, ch. 13), so the model's
  exhaust stroke holds too much pressure (its blowdown runs late into the stroke). That has
  to be found and fixed first, or the swap would take power off every engine at speed.
- **A catalyst's removal pays less than test-pipe dynos claim** (about 0.4% against 1–3% on
  NA engines): the model prices the converter at about 5 kPa at full flow on a 3 in system,
  in line with measured converter drops, and its saving as pumping work and residual.

## The closed cycle's energy (December 2026): a known error, open

The cycle that makes every power figure does not close its energy. It integrates in 2° steps,
which is not fine enough (halving the step raises torque 2-4%), and it leaves out the gas's
heat capacity rising with temperature as a pressure term. Its indicated efficiency comes out
about 7-9% high, and the ratings above were matched on it, so something else is that much too
low to compensate.

A cycle that closes was built (branch `swarm2/turbo2`: real gas energies, a second-order step,
a solved wastegate) and held back. On it the turbo engines need boost closer to what owners log
(the N54 7.4 psi for its rating against 6.3 here; Banks logged 7.75-8.75), but the naturally
aspirated ones read under their rated power: VQ35HR -13%, VQ35DE and Rev-Up -12%, LQ4 -15%,
LS1 -6%, LR4 -3%. Ruled out as the cause: the gas exchange's step, the exhaust-opening
pressure, the Nissans' runner lengths, and pumping inside GM's friction table (rubbing friction
alone fits it to 5%, with pumping added to 18%). A 14% shorter burn and a combustion loss
counted once instead of twice return 4-6 points together. The rest is not found; a scale
factor would hide it.

## Rich flames, and why enrichment cools the exhaust

Until October 2026 a rich mixture was charged only for the mass of its surplus fuel: the
fuel up to stoichiometric burned completely and the rest did nothing. That is not what a
flame does. Past stoichiometric there is not enough oxygen to take every carbon to CO₂ and
every hydrogen to water, and the oxygen there is does not go only to the products that pay
best: taking a carbon as far as CO releases 283 kJ per mole of O₂ where CO₂ releases 787.
The model now works out the products from the element balance and the water-gas shift
(CO + H₂O ⇌ CO₂ + H₂, equilibrium constant 3.5 as Heywood, *Internal Combustion Engine
Fundamentals*, §4.9, uses for exhaust composition), and charges the heat left in the CO and
H₂ (`combustionProducts`, `richHeatReleased` in thermo.js). For gasoline at 11:1 the flame
releases about two thirds of the fuel's energy, against three quarters under the old cap.
Its CO prediction, about 3% at 13.5:1 and 6–7% at 12:1, is what SI exhaust measures.

A real charge is also not one mixture: fuel films, vaporisation and cylinder-to-cylinder
spread leave pockets richer and leaner than the mean, which is why a stoichiometric engine's
exhaust holds about half a percent each of CO and O₂ at once. The model averages over a
normal spread in equivalence ratio of 0.06 (`MIXTURE_PHI_SPREAD`), the width that reproduces
0.5% O₂ and 0.7% CO at a stoichiometric mean (`heatReleasedShare`). And the burned gas's
ratio of specific heats now follows its composition (JANAF heat capacities,
`burnedGammaShift`): diatomic CO and H₂ rich, or surplus O₂ lean, expand a little more
efficiently than stoichiometric CO₂ and water.

What it changed, measured:

| | Before | After | Real engines |
|---|---|---|---|
| EGT, 13.5:1 → 11:1 at full load (NA / turbo) | −9 to −13 °C | −57 / −69 °C | the turbine-side correlation the model already carried: −71 °C |
| A 6.4 L-class V8 at 11:1 compression on boost, 12.5 → 11:1 | flat, within a few °C | −37 °C | cooler |
| BSFC at peak power, presets | 0.42–0.48 | 0.44–0.50 | 0.45–0.50 NA, 0.50–0.60 turbo |
| Crank hp per lb/min of air | 9.8–11.2 | 9.3–10.7 | about 10–11 |
| Power from λ 0.88 to 0.70 | about the same | −11% | falls away |
| Mixture for best power (MBT, fixed air) | flat from 14:1 to 11:1 | λ ≈ 0.94 (stoichiometric 2% under) | λ 0.86–0.91 (stoichiometric 3–5% under) |
| Exhaust temperature peak | exactly stoichiometric | λ ≈ 0.95–0.97 | near stoichiometric, slightly lean |
| A 100-shot wet nitrous kit | 1.0–1.35 × its rating | 0.99–1.09 × | about its rating |

One of those still disagrees with real engines and is listed below: the exhaust peaks a
little rich of stoichiometric rather than a little lean of it. Best power sat a little lean
too until molar expansion went into the cycle (below).

### Molar expansion and the factory fuel tables (October 2026)

Burning turns the charge into more moles of gas than it started as, and a rich charge into
the most (CO and H₂ in place of some CO₂ and water). At the same temperature that is more
pressure on the piston. The cycle had counted the charge's moles as constant; it now adds
each burned slice's share (thermo.js, `molarExpansion`; Heywood 1988, §4.2: about 1.04 for a
stoichiometric gasoline mixture). The factory fuel tables at the same time stopped being a
flat 12.85:1 above 85 kPa and took each engine's own strategy (src/sim/factoryFuel.js, with
its sources: GM's stock Power Enrichment read from 26 stock calibrations, stock-car logs for
the others).

| | Before | After | Real engines |
|---|---|---|---|
| Mixture for best power (MBT, fixed air) | λ ≈ 0.94 | λ ≈ 0.90, within 0.5% from 0.86 to 0.95 | λ 0.86–0.91 |
| Power at stoichiometric against λ 0.87 | −0.5% | −2.9% | −3 to −5% |
| Power from λ 0.88 to 0.70 | −11% | −7% | falls away |
| Factory engines' power against their ratings | mean 3.7%, worst −9% | mean 1.8%, worst −4.7% | |

## Engines past 7500 RPM

The breathing curve is read at a speed scaled to where the engine's own cam puts its peak,
and carried past the last factory engine's speed on its own slope (airflow.js); valve
springs on a custom engine are sized for its redline; and the pistons and rods are rated by
mean piston speed (bottomEnd.js), from Wikipedia's "Mean piston speed" and its sources:
production assemblies 21 m/s (medium-speed car engines run about 16, this app's factory
engines 18–20.5 at their limiters), forged 25 (the high-speed band, NASCAR and Formula One),
race 27 (the Audi R8 V10's 26.9 is the production record). A catalogue engine's assembly is
rated to its own factory limiter. BUILD and the pull log say when the redline puts the
pistons and rods past their band; the failure itself is not modelled.

Five high-revving production engines built from their published bore, stroke, compression
and redline through the custom-engine path, each with one cam duration fitted to its power
(published figures from the makers' specifications):

| Engine | Bore × stroke, CR, redline | Fitted cam | Power vs rating (peak RPM, sim / rated) | Torque vs rating (peak RPM, sim / rated) |
|---|---|---|---|---|
| Honda F20C (S2000) | 87 × 84, 11.0:1, 9000 | 282° | −0.5% (8500 / 8300) | +6.9% (6800 / 7500) |
| BMW S54 (E46 M3) | 87 × 91, 11.5:1, 8000 | 266° | +0.3% (7700 / 7900) | −3.5% (5700 / 4900) |
| BMW S65 (E92 M3) | 92 × 75.2, 12.0:1, 8400 | 244° | 0.0% (7500 / 8300) | +7.3% (5800 / 3900) |
| Ford Voodoo (GT350) | 94 × 93, 12.0:1, 8250 | 262° | 0.0% (7600 / 7500) | −6.8% (6200 / 4750) |
| Ferrari F136 FB (458) | 94 × 81, 12.5:1, 9000 | 300° (range maximum) | −3.5% (8200 / 9000) | −3.9% (6800 / 6000) |

Power lands on the rating for four of the five with one fitted input, and the speeds of peak
power land within 200 RPM on three. The two engines with the highest specific output peak
800 RPM early: the single-duration cam cannot reproduce the variable-valve-timing, intake
tuning and valve-lift profiles that let an S65 and a 458 breathe at 8000-9000 RPM, and the
F136 reaches the top of the cam range still 3.5% short. Torque is a prediction and lands
within 7%; where the real engine's torque peak comes early (S65, Voodoo), the model's comes
later, because one cam duration trades low-speed filling for top-end flow where variable
cam timing does not have to. These engines run their bottom-end and overlap advisories in
this build, as a forged assembly at 9000 RPM on a 84 mm stroke (25.2 m/s) is past the
forged band; on the real F20C the factory parts are rated to it.

**Reference ranges** (the bands `tests/benchmark.test.js` enforces):

| Quantity | Real engines | Source |
|---|---|---|
| Full-load λ, NA / boosted | 0.84–0.90 / 0.76–0.87 | Heywood, *Internal Combustion Engine Fundamentals* (best-power mixture); the boosted band is wider and richer for charge and turbine cooling — common practice, not separately sourced here |
| BSFC at peak power, NA | 0.45–0.50 typical, 0.41–0.42 for the best modern street engines | EngineLabs, "Dyno Days" (Westech) |
| BSFC at peak power, turbo | 0.50–0.60 | Garrett Motion, Turbo Tech 103 |
| Crank hp per lb/min of air | about 10–11 | Garrett Motion, "How to select a turbo, part 2" |
| 50% burned at MBT | 8–10° after top dead centre | Heywood (the standard MBT phasing criterion) |
| Turbine inlet temperature | held under about 950 °C by enrichment | ASME J. Eng. Gas Turbines Power 132(11) 112801 |
| Peak cylinder pressure, boosted | about 120 bar, 140 for the latest designs | Eng-Tips engineering forum ("Peak Cylinder Pressures") — practitioners, not a primary source |
| BMEP at peak torque, NA / downsized turbo | 10.4–14 / 17–27 bar | computed from the makers' published torque and displacement (BMEP = 4π × torque ÷ displacement) |
| Friction plus pumping at peak power | 0.8–3.0 bar | Heywood (engine friction); a wide band, deliberately |

**Real stock dyno sheets** (wheel figures from owner and tuner posts, which vary by dyno and day — indicative, not authoritative): 350Z Rev-Up
about 215–235 whp (Dynojet / Dyno Dynamics); N54 135i 252–271 whp; B58 M340i about 366
whp; Mk7 GTI 207–243 whp; Mk7 Golf R 260–276 whp (AWD). The app's flat 15% drivetrain
loss sits between these: the Nissan loses more, and BMW's and VW's turbo engines are
rated low, so they read closer to their rating than a 15% loss predicts.

## Known approximations

Each of these is measured, written down in the code where it arises, and taught in
Learn article 34. Most do not change the direction of a lesson; 6 can.

1. **Air per horsepower is close; fuel per horsepower is in the real band except on the
   stoichiometric direct-injection turbo engines.** The presets burn 0.38–0.57 lb/hp·h at peak
   power and make 8.9–11.1 crank hp per lb/min of air, against 0.45–0.60 and about 10–11 for
   real engines of their kind. The GM trucks, on GM's own rich enrichment and retarded spark,
   burn the most with the EJ257 (the LQ4 and LM7 0.52; the EJ257 0.53, on 8.2:1 and the rich
   full-throttle fuel owners report from Subaru's map). The B58 M1, GTI and Golf R, which hold near
   stoichiometric at full load, burn 0.36–0.37: too little. Four production turbo engines the
   EPA measured (Ford 1.6 and 2.7 EcoBoost, Honda 1.5 L15B7, Mazda 2.5 Turbo) reach at best
   33–37% brake efficiency at 16–22 bar below 3600 RPM, where these read 38–39%; their spark
   phasing is the measured one (50% burned 19–27° after TDC), so the excess is in the cycle at
   high load. Open (docs/realism.md; `KNOWN_GAPS` in tests/benchmark.test.js); power is not
   affected, fuel flow, injector duty and exhaust heat are. Learn article 34 used to say the
   model got 10–15% more power from each pound of air than a real engine; most of that was
   the rich flame credited with heat its CO and H₂ never release (see "Rich flames" above),
   and it went with it. Friction before October 2026 was the rest (src/sim/friction.js).
   Generic builds: 0.51–0.59 on a 9:1 turbo build on pump fuel, the upper end without an
   intercooler.
2. **Turbo torque at low speed is close.** At 1500–2000 RPM the turbo presets make from 1%
   more to 24% less torque than the makers' published plateaus (the N54 at 2000 RPM on its
   rating, the B58s 2–12% under, the EA888s 16–24%, the GTI's 24% at 1500 with its spark
   at the table's −5° floor); it was 16–54% before October 2026 and
   5–26% before the gas-exchange air model. Two things carry it:
   - **Low-speed breathing** now comes from the gas exchange itself (above): the valves, the
     cam's events and the tuned runner, with nothing fitted per engine.
   - **Blowdown pulse energy at the turbine.** The pulse each cylinder releases at exhaust
     valve opening, at 3.5–6 x manifold pressure in the cycle, is credited at a recovery of
     0.35 (turbo.js; Watson & Janota put practical pulse systems at a third to a half). It is
     the one fitted number there, set on the N54; the B58s and EA888s were not fitted to.
   What is left is spark: under full boost below 2000 RPM the model's knock limit holds the
   EA888s near TDC. Against GM's own spark tables the knock model is within about 3° below
   2000 RPM, so it was not loosened without data that says it should be (a datalog of a stock
   EA888 with spark and knock retard would settle it). Above the plateau's start, the engine
   computer's torque limit holds each factory turbo engine on its rating (within 0.4%) by
   trimming boost, as the real cars' do; the hardware makes more, and a tuner raises the limit
   on TUNE → TORQUE. Without it the N54 reads about 11% over its rating, and so do real ones:
   a stock 335i measured 300 lb-ft at the wheels on a DynoJet (Automobile, via bimmerfile.com,
   2010-09-14) against 295 rated at the crank.
3. **Exhaust temperature reads low at full throttle.** The gauge reads about 695–785 °C (NA;
   the LQ4, on GM's retarded truck spark, the hottest, the FA20D on 12.5:1 the coolest) and
   740–841 °C (boosted; the RS 3's five, working its one turbo hardest, then the
   direct-injection engines near stoichiometric and the EJ257) at peak power. Production turbo engines run up to about 950 °C
   at the turbine inlet before enrichment holds them there (ASME source above). The
   exhaust-port cooling that sets it is fitted to the cruise and part-throttle bands, and
   one number cannot hit those and full throttle together; the rich-flame chemistry took
   another 30 °C or so off the full-throttle figure, because the presets run rich there.
   Enrichment now cools it as a real engine's does: 57 °C (NA) and 69 °C (turbo) from 13.5:1
   to 11:1, against 71 °C from the turbine-side correlation. It peaks near λ 0.95–0.97, a
   little rich of stoichiometric, where a real engine's exhaust peaks at or a little lean of
   it. At part throttle most of the charge is pushed out slowly past cooler walls and the
   enrichment effect is smaller; the physics-invariant test asserts the cooling from 85 kPa
   up.
4. **Best power: where a real engine's is, since October 2026.** With fixed air and spark at
   MBT, the model makes its most power near λ 0.92, within 0.5% of it from λ 0.88 to 0.95,
   and about 4% less at stoichiometric (the VQ35DE Rev-Up at 5000 RPM, full throttle;
   `tests/accuracy-claims.test.js`). A real engine makes its best power
   at λ 0.86–0.91, and loses 3–5% at stoichiometric. Two things put it there. Molar expansion
   (above): the products of a rich charge hold the most moles. And dissociation: its flame is hot enough to dissociate CO₂ and water, which holds back
   energy until the gas recombines late in expansion, and that costs a stoichiometric mixture
   more than a rich one, whose surplus CO and H₂ hold the equilibria back. Since October 2026
   the cycle computes that (thermo.js, `dissociatedEnergyJPerKg`: the CO₂, water and hydroxyl
   equilibria from the JANAF constants, solved at the burned gas's temperature and pressure
   at every crank step), which moved best power from λ 0.95 and doubled the stoichiometric
   loss from 1% to 2%. Atomic H and O and NO are not carried, so what is left of the gap is
   the lower-bound side of that equilibrium; the rich side's chemistry itself checks against
   measured exhaust (CO 3.7% at λ 0.9 and 7.6% at λ 0.8, against about 3% and 6–7%,
   Heywood §4.9). Before molar expansion was counted, best power sat at λ 0.94 and
   stoichiometric cost only 2%. The factory tables command each engine's own full-load λ
   (src/sim/factoryFuel.js).
5. **Best-torque timing.** The advisors aim for the textbook MBT. The model's own cycle
   makes its best torque a median 3° later than that, within 12° for 95% of operating
   points and up to about 15° at the rare extreme (mostly low RPM); following the advice
   costs under 3% of torque at any of them.
6. **Intercooling at extreme backpressure.** With a turbine so small that a fifth of the
   cylinder is trapped exhaust, the hot residual sets the end-gas temperature and an
   intercooler barely lowers it, so the denser charge can knock slightly sooner. With any
   sensible turbine the intercooler buys margin, as it does on a real engine.
7. **Peak cylinder pressure, close under boost.** The turbo presets peak at 63–97 bar
   (the EJ257 on 8.2:1 the lowest; NA presets 44–71: the LQ4 on GM's retarded truck spark the
   lowest, the FA20D and Hemi the highest) against about 100–120 bar quoted for production turbo engines (the weakest source
   here); they read 69–82 before the knock model was anchored to real calibrations. The model's mechanical limit, `PEAK_PRESSURE_LIMIT_BAR`
   (105), is set on the model's own scale, so its warnings are consistent with each other.
8. **Compressor heat comes from the map, since November 2026.** A turbo's charge used to
   heat at one fixed 70% efficiency (`COMP_ISEN_EFF`) wherever the compressor ran. It now
   heats at the map's efficiency at the operating point. The temperature rise is
   T₁[(PR^((γ−1)/γ) − 1)/η] (Watson & Janota, *Turbocharging the Internal Combustion
   Engine*; Heywood, *Internal Combustion Engine Fundamentals*, eq. 6.33), and the work to
   drive it is priced on the inlet temperature, not the outlet. The solve iterates the
   efficiency with the flow it sets (`COMPRESSOR_EFF_PASSES`). At 2 bar with no
   intercooler, the outlet is about 111 °C at 76% and 134 °C at 60%, so running into surge
   or choke now costs charge density and knock margin, as on a real turbo. The factory
   calibration, the advisor and the pull all read the same efficiency (`chargeHeatEff`).
   For that to mean anything, the turbo presets now carry their own compressors instead of
   a generic size about twice as large:
   - **Mitsubishi TD03-10TK3 (N54):** surge and choke volume flows at 2 bar from the
     Mitsubishi catalogue (as distributed by saito.it).
   - **IS20 (GTI), IS38 (Golf R), BMTS B58:** that compressor scaled by inducer area
     (affinity laws; Dixon & Hall, *Fluid Mechanics and Thermodynamics of
     Turbomachinery*).

   The peak efficiency (76%) and its position on the map are typical of small automotive
   compressor wheels, not published for these four, and remain the weakest input here.
   BUILD › Induction lists each one as `Factory: …`. The fitted Golf R cam was refitted
   under the new heat, from 198° to 190°. BMW rates the B58 M1 over 5800–6500 RPM in its
   own technical data, not at 5800 alone, and the table now says so.
9. **Wheel horsepower** is crank × 0.85 for every car.
10. **E85 starts as easily cold as gasoline.** Charge cooling assumes the fuel evaporates by
   the spark, bounded only by the fuel vapour's dew point at the top of compression
   (`fuelDewPointK`). That stops a flooded engine from firing, but it does not make
   ethanol's low vapour pressure bite on a cold morning: a real E85 engine is hard to
   start in freezing weather (why winter E85 is blended down to around E70), while here
   it starts at −20 °C like gasoline.
11. **Superchargers make what real kits make.** About 7 psi on an intercooled engine (6.6
   psi from the P-1SC-1 on the default V6) adds 44% at the crank here; published kits of that
   boost add 35–50% (ProCharger quotes an LS3 from 430 to ~600 hp at 7 psi and a Coyote from
   435 to ~627 hp at 8 psi, +40–44%). It read 48% while the stock exhaust's backpressure rose
   only in proportion to flow; the exhaust system now costs pressure as the square of the gas
   speed (`exhaustSystemDropKpa`), as a real one does.
12. **Nitrous adds about its rating.** A 50, 100 and 150 shot add 0.99–1.09 times their
   rating at the crank. It read 1.0–1.35 while a rich flame was credited with all the heat its
   oxygen could release; a wet kit sprays at λ 0.75–0.80, and the smallest shot, sprayed
   richest, lands lowest.
13. **Nitrous through a jet is priced as a liquid.** Flow goes as √(ρ·ΔP) from the bottle
   to the manifold. Real nitrous starts to boil in the jet (two-phase, often choked), which
   the kit makers' jetting charts absorb; the bottle-pressure effect here is the
   single-phase one.
14. **Extra oxygen speeds only the flame's start, and by an estimate.** Zhang et al.
   measured spark-to-10%-burned 3-4° shorter with the oxidant at 25% O₂ instead of 21%,
   the 10-90% burn barely moving ([ACS Omega 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9685745/)).
   Nitrous's oxygen now shortens the model's flame development by the same share
   (`FLAME_DEV_SHARE_PER_O2_PT`), but the paper does not print its baseline, so the share
   rests on an assumed ~25° light-load baseline; a 100 shot moves full-load flame
   development under half a degree. The knock limit falls 3–4° per 50 hp of shot on pump
   93 (a 50 shot about 4°), a little more than the 2° tuners start from, and the exhaust
   port reads about 890–940 °C while a 100 shot sprays on the stock VQ35DE. One owner's log shows EGT
   falling on a 100 shot (Lightning Rodder forum, a practitioner source); no controlled
   measurement of EGT under nitrous was found to test that against, so it is recorded.
15. **The bottle is two lumps, liquid and wall.** The liquid's density and heat capacity
   follow the published saturation curves, and only what boils to refill the room the
   spray left cools it. But the heat paths are estimates — about 100 W/K from wall to
   liquid, 3 W/K from wall to still air, a 250 W heater — and the liquid is one
   temperature. A real bottle cools at the liquid's surface first, where the boiling is,
   so its pressure can sag faster in the first seconds than it does here.
16. **How fast a big injector's short-pulse region grows is partly fitted.** The 1050 and 1300 cc
   injectors use their maker's 0.32 ms limit. For the smaller ones no published curve across sizes was
   found: their threshold grows with flow rating as `(cc / 315)^BALLISTIC_FLOW_EXP`, fitted to how large
   injectors idle. Below the shortest repeatable pulse the shots now scatter, as real ones do, and the
   ECU's dead time (volts × fuel pressure) and short pulse adder are the tuner's to enter.
17. **A port injection kit shares the direct engine's fuel model.** The
   kit runs off the tank pump and the direct set off its high-pressure rail, and
   they share one dead-time table. Its share of the fuel blends charge cooling, the filling
   direct injection earns, and the port wall film in proportion; a real port set's
   targeting and spray timing are not modelled. Staging is a hard switch: where the share
   would open the port set for less than its minimum pulse, the ECU hands all of it to the
   direct injectors, with no hysteresis band, so a pull crossing that point steps between
   the two. RESET ALL TO STOCK writes its tables for the kit on factory staging, and TUNE's
   advisor grades them on the share the kit really carries, because a kit carrying half
   the fuel on boost costs E85 enough charge cooling to knock on tables written for direct
   injection alone. Both decide the switch on an estimate of the fuel the ECU commands, so
   a cell sitting exactly on it can be staged differently from the running engine.
18. **Most high-pressure fuel pump sizes are estimates.** The pump on a direct-injected engine is
   modelled, and runs out on E85 or big boost as a real one does, but its size is published for only the
   B58s and EA888s here and worked out from a replacement's figures for the FA20DIT; the other six are
   estimates. The rail responds at once, and low rail pressure costs flow only, not spray quality.
19. **Naturally aspirated engines with cam phasing breathe too well at low speed.** The M156
   keeps 93% of its peak volumetric efficiency at 1500 RPM, the VQ37VHR 90%, and the FA20D 97%
   at 2000, where the GM engines read from their factory maps keep 76-81%. Some of that is what
   phasing is for; how much is not known, and their low-speed torque reads high. Where a maker's
   figure exists it is a long way out: the M156 makes 480 lb-ft at 2000 RPM against the 369
   (500 Nm) Mercedes gave, 30% over, while at 5200 it is 3% over (479 against 465).
20. **What a stock bottom end carries is one figure for almost every factory turbo engine.** They
   share a modern engine's peak-pressure limit (130 bar). The EJ257 has its own, 95 bar, and it is
   an estimate: tuners put its stock ring lands at about 350 whp
   ([Flatirons Tuning](https://wholesale.flatironstuning.com/blog/what-are-the-limits-of-a-stock-ej257),
   a parts seller) and its stock short block at 400-450
   ([DSPORT](https://dsportmag.com/the-tech/test-n-tune/test-tune-2017-subaru-wrx-sti-part3-closer-to-the-ej257s-limits/)),
   and 95 is the pressure this model reads at 350-360 whp on E85. Its stock tune peaks at 66. On
   pump gas the same power peaks lower (87 bar at 364 whp on 93), so there the game still gives no
   warning but knock's. Forged pistons and rods lift the limit to 160 as on any engine. No maker's
   figure was found for the others: the RB26 and 2JZ keep 130.
21. **How fast a lean mixture wears a boosted engine is set by order, not measured.** Wear starts
   0.7 AFR leaner than the mixture boost needs (or than the engine's own factory target) and
   grows with boost. That it hurts, and in which order, is well known; the rate has no source.
22. **Knock control holds the spark right at the knock limit.** A real one hunts: a step back when
   it hears knock, a slow creep forward until it hears it again, so on average it sits a little
   under. Too much timing in the table therefore costs less torque here than on a real car.
23. **The surge line is drawn from one figure for each compressor, not from a measured map.** Boost
   stops there, so an oversized turbo comes on late as it should, but the exact speed is an
   estimate. The bearings are not worn for riding it.
24. **Turbine size moves spool, on housings sized from their flow.** On a 2JZ-GTE asked for 18 psi from one
   Large compressor, boost is up by 3200 RPM on the Small and Medium housings and 3900 on the Large, which
   makes 400 whp against the Small's 313. Owners of single-turbo 2JZs report about 3200 RPM on a 60 mm
   turbo, 3800 on a 6466 and 4000 to 4500 on a T67
   ([mkivsupra.net](https://mkivsupra.net/topic/243469-when-do-you-see-full-boost)). Two factory hot sides
   (the RS 3's and the Supra's) are worked out from the engines' ratings, because no turbine map was found.
25. **The Tuning Score forgives a mixture a little off.** A target within 0.7 AFR of best power on
   average costs nothing, and a boosted engine's rich side is not scored.
26. **Lobe separation is asked for one cam at a time.** Raise it alone on BUILD and the intake lobe
   stays where it is, so the exhaust lobe takes all of it: six degrees more opens an LS1's exhaust
   twelve crank degrees sooner and costs it 7% (288 whp against 311). A cam grinder spreads both
   lobes; with the intake centreline moved six degrees as well it costs 3% (301). On a cam 24° longer
   it costs 1% at the peak and 2% on average, close to a 406 small-block test's 0.7% and 2.2% for
   107° to 113° ([Corvette Forum](https://www.corvetteforum.com/forums/c3-tech-performance/2273819-head-to-head-cam-lsa-comparison.html)).
   On the stock cam the 3% still reads a little high.
27. **Turbo engines here need less boost for their rating than the real ones.** A stock N54 makes its
   302 hp on about 6 psi where Banks logged 8.75, and a B58 on about 6 where owners log 10.5. The
   model fills and burns a little better per psi. The rating, the logged timing and the gain from a tune are
   held; the boost gauge is not.
28. **Only four engines' intercoolers are measured.** The N54's removes 35% of the compressor's heat, from
   Banks' manifold temperatures on a stock 335i; the GTI's and Golf R's 75% (ECS Tuning); the STI's 70%
   (Mishimoto). The others are taken as 70%. None soaks up heat over a pull or costs pressure. That is kind
   to factory top mounts: expect real Stage 1 charge air to be hotter.
29. **Eight of the turbo engines' factory timing is an estimate** (`factorySparkTurbo.js`, marked there):
   3° more than the usual 2° in hand. The N54, B58 M0 and the Nissan V6s follow logged cars.
30. **A tune gains too much on the LM7 and LQ4 and too little on the FA20D, VQ35HR and Rev-Up**, about half
   what real dyno sheets show on those three.
31. **Closed-throttle vacuum is still at the deep end.** Warm idle sits at 25 to 31 kPa: the LS1 at 28 and
   6.0 g/s, where C5 owners log 29–30 kPa at 5.8–6.7 g/s, but others measure 17–20 inHg (34–43 kPa). Overrun
   holds about 15 to 30 kPa. That level, the gearbox drag and some idle speeds are ESTIMATES. A 236/242 cam
   idles at about 45 kPa at 950 RPM where owners report nearer 69 on a similar one.
32. **Nissan's base fuel schedule rows are generated.** The 350Z, G35 and 370Z can read spark and mixture by
   it, and the arithmetic and table size are Nissan's; the breakpoints were not found published.
33. **A knocking tune can read 2-3% over a clean one.** The knock control averages about 1° under the limit;
   TUNE leaves 2-5°. Measured on the turbo 350Z with 8° added: 331 to 337 whp at 8 psi, 356 to 365 asked for 16. It is
   spare timing, not power from knock. The tune score falls from 86 to 29 and the pistons wear.

Sources for the supercharger and nitrous figures: Eaton (TVS R1900: 1.9 L/rev, 18,000 rpm,
pressure ratio ~1.8, up to 75% efficient), Whipple (W175AX 2.9 L: 18,000 rpm, peak
adiabatic efficiency 78%, volumetric 99%, built-in ratio 1.36), ProCharger (P-1SC-1:
4.10:1 step-up, 65,000 rpm, 32 psi, 1,200 cfm); efficiency ranges for Roots (~50%),
twin-screw (70–80%) and centrifugal (60–80%) blowers from supercharger comparisons;
nitrous oxide's 36% oxygen, −82 kJ/mol decomposition, 16.53 kJ/mol heat of vaporisation and
38.6 J/(mol·K) vapour heat capacity (NIST); its saturated liquid and vapour densities and
liquid heat capacity from the ESDU 91022 correlations used in hybrid-rocket tank models; the racing bottle pressure chart (762 psi at 70 °F, 921 at 85 °F) and 900–950 psi
recommendations; 4.8–6 lb/min for a 100 shot, and 2° per 50 hp of retard (tuning forums
and kit makers — practitioner rules, the weakest sources here).

## Part-load airflow and table layouts

**Part-load VE** comes from the ideal gas-exchange process (`partLoadVeFactor`,
src/sim/airflow.js): the residual in the clearance volume expands from exhaust to manifold
pressure before fresh charge enters, so VE / VE(full load) = (rc − (Pe/Pi)^(1/γ)) / (rc − 1).
Nothing in it is fitted. On GM's own LM7 VE tables (2400 rpm, intake-air basis) it gives
0.71/0.82/0.88/0.92/0.96 of full load at 20/30/40/50/70 kPa against GM's 0.73/0.81/0.86/0.90/0.95;
the hand-shaped rows it replaced gave 0.54/0.62/0.70/0.77/0.90.

**Overlap backflow at low speed** (October 2026). The law counts only the residual left in
the clearance volume; with both valves open and the intake below the exhaust, burned gas
also flows back into the intake port, and the slower the engine turns the longer it has to.
Once the breathing curve's low end was corrected to GM's (below), the model read 8–10% high
at 800 RPM and 30–50 kPa against the stock LM7, LQ4 and LR4 tables, 4–6% at 1200 and
2–4% at 1600–2000, and agreed from 2400 up and at full throttle. That loss is now carried
(airflow.js; `OVERLAP_BACKFLOW_LOSS`, fitted to those tables, scaled by the cam's own
overlap so a long cam idles on less vacuum): at 30 kPa the truck engines and the LS6 sit
within ±4 VE points of GM's from 800 to 2400 RPM. The LS1 reads 5–9 high there, on a cam
Pro's benchmark fits longer than its preset's.

**Idle and overrun vacuum** (December 2026). Warm idle read 21–26 kPa. Every engine idled at 800 RPM, where
the makers set 600–700 on most (Nissan's chart for the VQ35DE: 650 ± 50), and the power steering pump and
the gearbox's drag were not carried. With both, less speed and more load, the Rev-Up went from 24 to 27 kPa
(owners read 20 inHg of vacuum or more, 23–33 kPa) and the LS1 from 25 to 28. On the overrun the ECU now
holds air by engine speed, as US patent 7,757,665 describes to keep oil from being drawn past the rings;
the manifold used to fall to 4–9 kPa.

**Two residuals, open** (January 2027). The burned gas left in the cylinder comes from two models: the gas
exchange (breathing.js), which sets the filling, and a closed form with no engine speed in it, which sets the
burn and the knock limit. On the VQ35DE they read 0.21 and 0.32 at 5000 RPM and 17 kPa. Using the gas
exchange's throughout was built and held back (branch `swarm2/na2`): it moves the knock limit of every engine
a little, and the factory spark tables have to be rebuilt on it along with the closed cycle's energy.

**Rev speed and light-load fuel** (December 2026). The free-revving inertia is built from a 350Z's flywheel
weight and estimated clutch, crank and damper: 0.30 kg·m² for 3.5 L, from 0.25. Neutral, 6000 to 2000 RPM
takes 1.9 s. No measured blip was found to check it against. At 2000 RPM and 2 bar the Rev-Up burns
0.61 lb/hp·h and the LM7 0.68; EPA measured 0.53–0.56 on newer engines, so the older truck V8s
still read high. Nothing was changed for that: no light-load figure for these engines was found.

**Best spark at light load** (November 2026). The spark table is written to the MBT rule
(50% of the mass burned 8.5° after TDC, `mbtFromBurn`), which holds across engine types
and dilution on real engines. The cycle's own IMEP disagrees at light load: on the default
engine at the warm idle it then had (800 RPM, 24 kPa, 22% residual, a 73° burn) the rule gives 37° and
the cycle's IMEP peaks at 24°, 50% burned about 20° after TDC, though the curve is flat
(4% between the two). At 2500 RPM and 30 kPa the cycle peaks at 44° where the rule asks
for its 50° ceiling. The likely cause is the Woschni wall-heat term charging an early burn
too much at low load. It is not refitted: no light-load pressure data is in hand, and
the term sets every pull. Idle runs on the idle spark table (15°, `idle.sparkBase`)
instead of the table's 800 RPM cell.

**Exhaust temperature against an engine dyno** (December 2026). High Performance Academy swept a
Toyota 1ZZ-FE with probes 50 mm from the head flange
([webinar 067](https://hpacademy.com/webinars/067-effect-of-afr-and-ignition-timing-on-egt)). The
same bore, stroke and compression here, on assumed ports and cams (theirs were not found), at
3000 RPM:

| | Dyno | Model |
|---|---|---|
| Spark 10° → 45°, about 42 kPa | 745 → 673 °C | 715 → 617 °C |
| Full throttle, λ 0.75 | about 620 °C | 668 °C |
| Full throttle, λ 0.97 | about 720 °C | 728 °C |
| Hottest mixture | 721 °C at λ 1.06 | 728 °C at λ 0.97 |
| Best-torque spark, about 42 kPa | 37° | 26° |

So retard heats the exhaust about as it should, a rich mixture cools it by 60 °C where the dyno
says 100, and the hottest mixture sits a little rich. The spark difference is not acted on: the
curve is flat near its best (5–7° for 1% of torque), the presets' own tables carry 33–36° there, and
GM's stock maps run 3–5° *less* than the model at part load (docs/realism.md).

**Low-speed breathing at full load** (October 2026). Against the full-load VE rows of seven
distinct stock GM Gen III calibrations, a real engine keeps 0.76 of its peak VE at a sixth of
its peak speed, 0.81 at a third and 0.83 at a little over half; the reference curve had
0.57, 0.68 and 0.81 and read 10–20 VE points low below 2000 RPM on every engine. Its low end
is now GM's (tables.js, `DEFAULT_VE`): the truck engines' full-load VE below 2000 RPM is
within −4 to +2 points of GM's. The bottom end a long cam gives away is computed from the
slider-crank volume at its own intake valve close (no fitted number), where the old steep
curve had stood in for it.

**Table layouts** (src/sim/layouts.js). TUNE can put the VE, spark and mixture tables on
the breakpoints an engine's own computer uses, where those were read from real
calibrations: GM P01/P59 (VE 19 × 20 on MAP; spark 29 × 25 on grams of air per cylinder,
44 stock images) for the five GM V8s, and Chrysler GPEC2 (spark 17 × 17 on milligrams of
air per cylinder, from one stock image) for the 6.4 Hemi. Spark on an airmass axis is read
at the air the ECU's own VE table works out, as those computers read it. The values stay
in ECU Lab's units (VE %, degrees, AFR); GM's VE table itself is grams·K/kPa on GM's
charge temperature. The VQ35, N54, B58 and EA888 computers keep their breakpoints in
the car's flash: their definitions give each table's size but not its axis values, so no
layout is offered for them. Cell-by-cell advice is worked out on the ECU Lab grid and says
so; the tutorials, missions and the career always run on it.

## Open for the maintainers

- **Where an engine without a cam card has its cam installed.** The model's own events
  (`IVC_BASE_ABDC` 45° at 210°, half a degree per degree of duration) put every such cam's
  intake centreline at 120° ATDC, whatever its duration. Production cams sit nearer 106-118°
  (an LS1's is ground on 116°), so the model's 0.050 in events read about 5-10° late, and
  the card readout on BUILD shows them as the model has them. The breathing and the presets'
  ratings are fitted on these events, so moving them means refitting every preset: after
  #15, with the presets' published lobe separations entered on their cam cards.
- **Degreeing a cam now behaves like a real one.** Installed 4° advanced, peak power falls 1.4-2.4%
  on the LS, HEMI and FA20D engines (VQ35DE 1%) and low-speed torque rises 1-1.6%; 4° retarded is the
  reverse. Published LS dyno tests put 4° at about 1-3% (Street Muscle's 'Better In Time: LS Cam
  Timing'). This page used to report 4-7%, with 450-530 kPa in the cylinder at gas-exchange TDC;
  re-measured, a stock LS1 has 176 kPa there at 5500 RPM and 225 at 6500, a VQ35DE 123 and 139.
  What is left: closing an LS1's exhaust 8° earlier on its own costs 3.4% of its filling at 5500
  RPM and 5.3% at 6500, so 4° more lobe separation with the intake lobe held costs about 4-5% of
  peak power, more than published separation tests suggest. No test that moves only the exhaust
  lobe was found to fix it against.
- **Not modelled: piston-to-valve clearance, rocker ratio, lifter type, coil bind.** Lift,
  advance and compression can be stacked past what a real engine would clear; nothing hits.
  Each needs head and piston data (valve reliefs, installed height) the engines do not carry.
- **Some coefficient comments quoted measurements from earlier models.** The audit
  re-measured each one that states a model output and corrected it in place, keeping the
  old figure where it explains a past decision.

## Fixed by this audit

- **The blowdown started from the wrong crank angle's pressure.** The closed cycle opens the
  exhaust valve at the lobe's checking height (0.050 in), about 130° ATDC on the VQ35DE
  Rev-Up; the gas exchange opens it at the seat, about 90° ATDC, but started its blowdown
  from the cycle's pressure at the later angle, about a third too low (the cycle gave 8.8 bar
  at the seat at 2500 RPM where the gas exchange started from 5.1). That pressure is now
  carried back to the seat along the burned gas's isentrope, with the model's own γ
  (1.235): 1.53× on the N54 and 1.59× on the VQ, against 1.23–1.79× read off the cycle
  itself. Nothing new was fitted. Full-load VE moves by at most 1.5 points, down at high
  speed; at the lightest loads and high speed it falls by up to 4 (about 40% VE), where the
  stronger blowdown leaves more burned gas behind. Every factory engine stays within its
  bands (the B58 M1 now peaks at 6200, inside BMW's 5800–6500).
  The headers' gain did not move (see the header limit above). The turbine's pulse term
  reads the opening pressure as before, because `TURBINE_PULSE_RECOVERY` is fitted on that
  reading and only their product means anything there.
- **Exhaust blowdown** expanded the exhaust to atmospheric pressure instead of the
  exhaust manifold's, so boosted engines read 150–200 °C cooler than the turbine-side
  correlation for the same point, and cooler than NA engines. It now blows down into the
  manifold (`src/sim/cycle.js`).
- **The turbo solve** did not converge. It started at the boost target and relaxed down
  in three passes, which past the surge line cycled between two or three answers, so the
  result depended on how much boost was asked for even when none of it could be made:
  asking for 16 psi at 1900 RPM gave less than asking for 5. It now spools up from zero and
  stops at the first pressure the turbine cannot hold (`src/sim/turbo.js`).
- **The wastegate** relieved backpressure in proportion to the boost shortfall — exactly
  when a real gate is shut — and not when it was actually bleeding surplus. It now opens
  on surplus; its strength was refitted so every turbo preset stayed within 5% of its rating
  (the B58B30M1 has since fallen 7% under, see the table above).

- **A flooded engine broke the model.** Charge cooling from evaporating fuel had no
  limit, so a grossly over-fuelled charge (λ near 0.15, as a cold start on a VE table far
  too high can deliver on E85) was cooled below absolute zero and LIVE read NaN for RPM.
  Evaporation is now bounded by the fuel vapour's dew point at the top of compression
  (Clausius-Clapeyron through each fuel's Reid vapour pressure). Past it the fuel stays
  liquid: the engine cranks, the wideband reads the flood, and it will not fire. No
  correctly fuelled result moves.

- **Knock the ECU only imagined wore the pistons.** A big cam's valvetrain noise can
  read as knock to the sensor, and the ECU pulls timing for it (`falseknock` in the pull
  log). That retard was also being charged as detonation damage, so a cammed engine with
  no real knock lost pistons on every pull. Only knock beyond the false part now wears
  them (`src/sim/sweep.js`). In the fingerprint this moves `wear.piston` alone, by at
  most 0.003 points, in the 18 cases where real knock sat at the noise level.

- **Bolt-ons were worth about twice what they are.** An intake, cat-back and long-tube
  headers together added 26% on the 3.5 V6 (headers alone 12%, cat-back 7%); a turbo kit
  barely out-made them. Chassis dynos put these parts at about 5-8 whp for an intake,
  5-8 whp for a cat-back, 15-20 whp for long tubes and 30-35 whp together on a VQ35. The
  VE they add (`MOD_BONUS`, `src/sim/hardware.js`) was refitted to that: intake +6,
  cat-back +8, headers +19, all three +37 whp (+14%), each with the MAF and VE retuned.
- **The default engine's factory spark was past MBT.** Its full-load rows ran 2-6° past
  the engine's own best-torque timing from 3500 RPM up (33° at 6500 where MBT is 28°).
  No factory calibration does that: it buys nothing and moves toward knock. With the
  knock model corrected (below) they now sit about 2° under the knock limit where knock
  binds, below about 6000 RPM on 91, and a degree short of MBT above it
  (`DEFAULT_TIMING`, `src/sim/tables.js`). The spark model
  itself was checked against the textbook curve and left alone: 5° from MBT costs about
  1.5%, 10° about 6%, 15° about 10% and 20° about 16%.
- **Factory turbo cars ran 9% lean of their own fuel table.** The presets wrote the turbo
  plumbing's MAF error into the fuel table (commanding ~11.0:1 so ~12.0:1 arrived) and
  left the MAF scalar at 1. The delivered mixture was right, but the datalog showed
  commanded and actual 9% apart on every factory turbo car, and fitting an intake to one
  showed a 17% MAF error where the intake itself is 10%. A factory calibration now cancels
  its own plumbing in the MAF calibration (`factoryCalibration`, `src/sim/presets.js`) and
  commands the mixture it wants.
- **A turbo that could not make its boost said nothing.** Asking a small turbo for 12 psi
  made 5 with no log entry, so more boost on the same hardware looked like it made less
  power. The pull log now reports underboost above 4000 RPM (below it, a shortfall is
  spool) and points at a bigger compressor or turbine (`src/sim/sweep.js`).
- **The MAF entry named a multiplier as if it were a setting.** "About 1.11 cancels this"
  was right only on a car whose scalar was 1.00; it now names the value to set.
- **Factory turbo engines wore out on their own factory tune.** Bearing wear started
  at one average peak pressure for every engine (55 bar), so a stock B58 lost 1.4 points
  of bearing life per pull and every factory turbo car logged bottom-end stress. A
  bottom end is designed for its own service pressure: naturally aspirated ones are now
  free to 60 bar (stock pulls average 49-51) and factory turbo engines to 80 (their
  factory tunes average 60-70), with the advisory at 66 and 86. A turbo bolted onto a
  naturally aspirated engine keeps its NA bottom end and pays for it
  (`BEARING_PRESSURE_FREE_BAR`, `src/sim/coefficients.js`). Only bearing wear moves in
  the fingerprint.
- **The VQ35HR preset had 550 cc injectors**, leaving the stock engine at 44% duty.
  It now has the 315 cc option (the real part is about 290 cc) and runs 72% at peak,
  where a factory injector sits.
- **A warm restart fell through its own idle.** On the step the engine caught it was still
  just under the idle target, and the idle controller's damping read the starter's
  pull-up as a flare and shut the idle valve; the start hold then held it shut. The
  engine flared, fell to about 400 RPM and, on the stock VQ35DE, stalled. The idle air
  now never drops below its base value while starting (`src/sim/ecu/liveEcu.js`). A cold
  start hid it: the cold idle air and fuel carried the dip. LIVE only (the fingerprint
  covers the dyno pull), so no fingerprint change.

- **The knock model gave a stock pump-fuel engine far too much margin.** A 10.3:1 V6 on
  91 did not knock until about 7° past its best-torque timing at full throttle, and above
  6000 RPM could not be made to knock at all. Real 10-11:1 engines on pump fuel are
  knock-limited at full load through the low and middle revs and reach MBT only near
  peak power. The one fitted number, `KNOCK_TAU_SCALE`, had grown to 2.0 because two real
  effects were missing; with both modelled it fell to 1.1. It is 2.5 now, set again on GM's own spark
  tables (coefficients.js), so it is a fitted number and not the published Douaud & Eyzat one:
  - *Where the injectors spray.* Every engine carries its real injection system
    (`injection` on the engine: the VQ35DE and VQ35HR sequential multi-port; the N54
    piezo direct; the B58s solenoid direct; the North American EA888.3 GTI and Golf R
    direct only, where the European engine is dual). Port-injected fuel boils off the
    hot intake valve "with minimal impact on the charge temperature" (Bromberg, Cohn &
    Heywood, MIT LFEE 2006-01); direct injection cooled the charge 14 K more than port on
    gasoline and 49 K more on E85, about 70% of the adiabatic maximum (Kasseris &
    Heywood, SAE 2012-01-1275), and fills the cylinder 6% better (6% more power at
    low-speed full throttle, reviewed in InTech's *Gasoline Direct Injection*; 9% more VE
    on a research engine, Wyszynski, Stone & Kalghatgi, SAE 2002-01-0839). BUILD offers
    both. Single-point (throttle-body) manifold injection is not offered: no engine here
    used it, and its defining trait, uneven mixture cylinder to cylinder, needs a
    cylinder-by-cylinder model this one does not have.
  - *Pump fuel is not a reference fuel.* Douaud & Eyzat fitted their correlation on
    primary reference fuels, for which RON = MON. Each fuel now carries its RON and MON
    (91 AKI: 96/86; 93: 98/88; 100 race: 104/96; E85 at the EN 15293 minimums, 104/88),
    and the correlation reads Kalghatgi's octane index, OI = RON − K·(RON − MON), with K
    from the engine's own compression temperature at 15 bar placed between the RON test
    (K = 0) and the MON test (K = 1). Unfitted, it lands where Kalghatgi measured: about
    +0.1 to +0.4 on the port-injected NA engines, −0.05 to −0.42 on the boosted DI ones,
    against −0.38 averaged over 37 production engines at full throttle and −0.4 to −0.74
    on DI engines (Kalghatgi, Princeton CEFRC lecture 2018). Boosted, sensitive pump
    fuel resists knock better than its RON says; at part load, worse.

  The stock V6 on 91 is knock-limited 9° below MBT at 1500 RPM, 2.6° at 2500 and not at
  all from 4000; 93 buys about a degree, in line with Kalghatgi's 0.6-1°
  per octane-index point. Every preset still makes its published power and torque
  knock-free (the EA888.3's unpublished cam duration was refitted from 210 to 200 for
  the direct injection's extra filling), and the turbo presets' factory spark at peak
  power fell from 16-23° to 12-17.5°, nearer the 8-12° seen in N54 and B58 logs.
- **The advisor and the factory calibration judged a turbo engine's part-throttle cells
  as if its air came straight from ambient.** The dyno and LIVE have a spooled turbo
  compressing, and heating, the air upstream of a part-open throttle, so a pull at the
  70 kPa setting ran 53 °C air and knocked on advice that said it would not. Both now
  grade those cells at the induction state that makes that manifold pressure
  (`inductionAtMap`, `src/sim/turbo.js`).
- **The knock integral jumped as spark moved.** It stopped counting on whole integration
  steps once 95% of the charge had burned, so it stepped by about 1% as the burn slid
  across the grid, and the knock-limit search could land a fraction of a degree past
  knock. The last step now counts only its share before the cutoff.
- **The pull log told the player to take out spark that spark could not fix.** Where the
  knock limit sits past the most retard a spark table holds (−5°), the knock entry now
  says so and points at boost, fuel and hardware instead, naming direct injection and an
  intercooler where the build lacks them.
- **A wet nitrous kit's own fuel was cooled like a port injector's.** It is sprayed into
  the airstream with the nitrous, so it now takes the nitrous's share of charge cooling.
- **Twin turbos had one compressor.** A twin setup doubled the turbine's flow area but
  left the air side at one compressor's flow, so a twin choked at half the air it should
  pass, and the N54 stood in a single Medium compressor for its pair. Both halves now
  scale with the count (`compressorWithCount`), the N54 is the two small TD03s it
  carries (its power and torque fit are unchanged), and the player could not fit a twin
  at all; now BUILD › Induction has a Single/Twin picker with a line comparing what the engine needs
  at the rev limit against where the compressors choke, in the lb/min turbo shops size by.
- **The Engineer Score passed a single Medium turbo on a 7 L V8.** The too-small rule
  matched on the size label past 4.2 L. It now compares the engine's airflow at the rev
  limit and peak boost (`turboAirflowNeedKgS`) with the compressors' choke flow, and the
  turbine's flow area with displacement, so it flags what the pull will show.
- **Nitrous fuel advice could be impossible.** Rich while spraying asked to lower a dry
  kit's fuel by 200 points from 100%, and a lean cut asked to raise it to 100% when it
  already was. The advice now stays within what the field can move, and when the base VE
  table is more than 8% off what the engine really fills, it sends the player to
  TUNE → AIRFLOW instead of hiding a base-tune error in the nitrous fuel.
- **The pull log's fixes read like a tuner's notes, in a tuner's order.** Every entry
  now names the screen and the table, uses the terms tuning software uses (timing, load
  rows, AFR target, injector flow rate, boost target, knock threshold) and gives a
  number to set. The log lists its entries setup → fuel → spark → boost → nitrous →
  hardware, the order a calibration is worked in, because the knock limit and best
  timing move with the mixture. Wrong advice it gave is gone: "lower VE" to fit the
  injectors (that leans the engine), boost "on BUILD" in one entry and "on TUNE →
  BOOST" in another (the base target is BUILD › Induction's curve), a 2.5-bar MAP
  sensor for an engine making 376 kPa, the VE table blamed for a rich mixture the
  injector scaling caused, and nitrous retard sized off false-knock retard.
- **Lean protection reported the wrong reading.** It quoted the wideband after the
  protection had pulled boost, so the log said "λ 0.96" against a λ 1.02 limit. It now
  reports the reading that tripped it.
- **Oxygen from nitrous now speeds the flame's start.** See approximation 14. The story
  nitrous job's reference fix needs 10° of retard while spraying where it needed 8.

These move 582 of the fingerprint's 678,605 values, all but two of them Engineer and pull
scores: boosted builds whose pull already logged underboost from a choked compressor are
now marked down 8 for it. The other two are the N54's part-load advice and fuel table,
each by under half a unit, from its compressors now being the pair it has. No power or
torque figure in the fingerprint moves; it carries no nitrous or twin-turbo case.
- **The Engineer Score gave a port-injected engine a direct-injected engine's compression
  allowance.** Factory port-injected turbo engines sit at 8.2-8.5:1 (EJ257, 2JZ-GTE,
  SR20DET) against 10.2-11.0:1 for direct-injected ones; the score now moves a point for
  injection type, both boosted and naturally aspirated (`COMPRESSION_DI_STEP`).

Together these regenerate the behavioural fingerprint. The bolt-on, spark-table and MAF
fixes above move it too: peak power falls a median 7% with all three bolt-ons and 2% with
the intake alone, is unchanged without mods, and 378 cases that ask a small turbo for more
than it can make now carry an underboost entry. Naturally aspirated results are
unchanged apart from exhaust temperature; boosted results move on average +1.7% (mild
boost) and −0.8% (heavy boost), with the largest moves on turbos far too small for their
engine, which previously made boost the compressor could not pass. The dew-point bound
moves only the fingerprint's grossly over-fuelled cells (850 cc injectors on a 315 cc
calibration, on E85), by at most one unit of power or torque.

## Career: how a job is graded

Every job is graded by `src/ui/career/evaluate.js` on the car as handed back: a
full-throttle pull at 100 kPa in the customer's conditions (whatever the bench was last
left on), plus a headless LIVE idle (a warm restart, judged once it settles) when the job
asks for one. Nothing is scored by a separate formula. Each story job is checked in
`tests/career.test.js`, and every generated template on every car it comes on at its
lowest and highest level in `tests/career-generated.test.js`, to fail as delivered and
to pass with a real fix made only with what the game shows the player. Engine-building
targets are set inside what real builds reach on this model (bolt-ons and a 240° cam
reach +15-21% naturally aspirated). `tests/career-economy.test.js` plays 70 days as a
player who fixes every car properly and holds the pacing: always work to take, never
broke, and the reputation ladder climbed over weeks.

- **Mixture is graded directly.** The pull log's lean event only fires past AFR 15.2, so a
  car can run 18% lean of its target with no event and a Tuning Score of 100. Jobs about
  fuelling therefore compare the wideband with the commanded AFR at every full-throttle
  point, within the percentage the job states.
- **Damage is judged per pull on the tune handed back**, not on the health the car lost
  while it was being diagnosed: a customer's car often arrives doing damage, and that is
  why it came in.
- **Every job is measured on the dyno.** The shop has Ray's chassis dyno from the first
  day, so every pull reads wheel power as well as the wideband and the ECU.
- **What the career leaves out, and why.** There are no A/C jobs, because the A/C makes
  the stock idle noisy in this model, so an A/C complaint could not be told apart from a
  healthy car. There is no big-cam idle job, because no idle setting tried steadies a
  268° cam here. Both would be jobs with no fair answer.

## Claims audit

Every sentence a player reads that states a number or a behaviour was checked against the
model, against arithmetic, or against a source: all 39 Learn articles, the tutorial, the
page guides and one-line tips, each setting's full explanation, the prose on every BUILD,
TUNE, DYNO, DRAG (removed in #169), LIVE and HOME screen, the career briefs, every pull-log message, the
README and the presets' published figures (checked against the makers' ratings). Code
comments were checked wherever they quote a model output or a fitted anchor.

Corrected in this pass (each now matches the model, or says where it does not):
knock limit falling ~4-5° per 20 kPa, not "2°" (Learn 13); peak-pressure overstatement
~7%, not "15%" (Learn 24, coefficients); burn duration rising ~25% with speed, not
"roughly constant" (Learn 4); boosted best-power λ 0.83, not "0.78-0.82" (tutorial);
peak cylinder pressure on the datalog screen; MBT defined as the least advance, not the
earliest; several page guides that said "exactly your table" without the exceptions;
screen names that did not exist (TUNE › AIR, BUILD → FUEL, "On ECU", "FUEL" for
injector scaling); the compressor's heat, which the model does not charge; advice to fit
parts the app does not offer; the cylinder-count knock claim; the real-software note
that the app folds corrections together (it no longer does); the README's Node
requirement, fingerprint size and file map; stale figures in preset and coefficient
comments. `tests/accuracy-claims.test.js` now fails if a screen name, a figure on this
page or in Learn article 34 drifts from the model.

The tutorial and Learn pass that followed rebuilt the tutorial around the live game
screens, and in doing so found and fixed: a pull-log MAF message that called a low-reading
MAF "running rich" when it runs lean; a bottom-end advisory set one bar above a stock
engine, so a cold air intake tripped it (now 66 bar: above every bolt-on NA pull, below
every factory-boosted engine); a "VS. LAST PULL" line that no screen has (the previous pull
is drawn dashed, labelled Prev); fix lines that named a TIMING or AFR page (the pages are
SPARK and FUEL); and four Learn articles cut off on a phone by a fixed-height expander. The
figures in the five-minute tutorial and the Learn guide's worked articles are computed from the simulator
when they open, so they cannot go stale.

What is not claimed: that every code comment in the repository was read sentence by
sentence. Comments that explain code rather than state a measured fact were not
re-verified, and a few real-world figures rest on practitioner sources, marked as such
above.


## One story across the screens

Found by driving the app screen by screen, not by reading it. Each was two screens telling a
player different things about the same engine.

- **The stock tune was flagged, and the dyno called it clean.** On the default engine, TUNE's
  advisor put three 40 kPa cells past the knock limit; a 100 kPa pull never runs that row, so
  the pull log said "Clean pull". Both were true and neither said so. The 70 and 40 kPa rows
  of the default table are now each cell's MBT, or the knock limit on 91 less TUNE's 1.5°
  margin where that is lower, as the advisor works them out (the first repair lowered only
  three cells, leaving a dip at 3500 rpm and six cells 2 to 6° past MBT, which TUNE also
  flags). The pull log now says when TUNE flags cells at a load the pull did not run, and the
  Tuning Score charges 2 points per such cell (at most 12) instead of reading "Dialed In 100"
  on a tune that knocks at part throttle. Which cells a pull "did not run" is judged against
  the player's own pull, at whatever load it ran (`cellsNotRunBy`): judged against TUNE's
  own full-throttle pull, a 40 kPa pull charged a knocking cell twice (once in its log, once
  as "not run") and said it had not run cells it had. `tests/stock-consistency.test.js` holds
  every preset, and the default engine at every pump octane, clean on TUNE at every cell, and
  the default engine and every preset free of past-MBT cells and of pull-log entries at 100,
  70 and 40 kPa.
- **RESET ALL TO STOCK wrote the Nissan V6's spark and fuel tables onto every engine.** On an
  N54, B58, GTI or 6.4 Hemi that is 18 to 27 cells past the knock limit and a pull that
  knocks. It now writes the factory-style calibration the physics generates for the hardware
  on the bench (`stockCalibrationFor`), the way a preset's own is made. The reset also takes
  the bolt-ons off, and it took the intercooler off with them, even from a factory turbo
  engine: an N54, B58 or EA888 then pulled with IAT and EGT protection in its log and up to
  100 whp down. An intercooler now stays while a turbo or supercharger is fitted
  (`stockModsOf`), as the turbo itself does, so RESET on an untouched preset gives back that
  preset's own tables exactly.
- **"N/A" on the status strip read as "not available".** Naturally aspirated is now "NA", and
  a non-boosted engine's BOOST reads "none".
- **LIVE showed "1.00 λ", "FUEL ON" and an idle-air trim on an engine that was off.** They
  read "—" until it cranks.
- **SANDBOX no longer opens on an engine nobody chose.** The default engine had the Nissan
  VQ35DE Rev-Up's bore, stroke and compression but not its cam, redline or power, so "custom
  build" and the Rev-Up preset were the same engine reporting 238 and 252 whp. SANDBOX now
  opens with no engine: a prebuilt one, or the player's own figures (`validateCustomEngine`).
  The bore, stroke, compression and cam ranges the form accepts are the ranges BUILD's
  sliders show, so a figure the form takes can always be seen and adjusted. They are the
  ranges the property and consistency tests build their random engines from (bore 75 to 105
  mm, stroke 65 to 102, compression 8.5 to 13). A first version accepted a 110 mm bore and
  14:1; those tests, widened to match, found engines where enrichment no longer cooled the
  exhaust and the ECU path no longer matched the open-loop model, so the form refuses them.
  The redline briefly stopped at 7500 rpm, where the tables then ended: an 11,000 rpm
  redline had been accepted, and above 7500 the pull read the last column's airflow at every
  speed and its power rose in a straight line with RPM. Tables are now sized to the engine
  and the form takes 11,000 rpm again, with the breathing, springs and bottom end worked out
  for it ("Engines past 7500 RPM" above).

What is still known to disagree: the rich-flame chemistry (October 2026, "Rich flames"
above) moved the power each pound of air makes into the real band and made enrichment cool
the exhaust; the big-bore boosted case that stayed flat (a 104.5 × 93.5 mm V8 at 11:1 and 10
psi, knock limit about 20° before MBT) now cools 37 °C from 12.5:1 to 11:1. Peak cylinder
pressure on boosted engines still reads low (approximation 7), best power sits a little lean
(approximation 4), and the factory tables are not checked against any maker's own
calibration file here, so no claim is made that they are within 3% of one.
Custom engines are checked against the five published high-revving engines above, not
against any engine's own dyno sheet.
