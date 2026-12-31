# shell: claims audit, stock-car audit, EcuLab.jsx split (branch wip/shell, 4 commits, clean)

**One rule broken by accident.** A replayed script contained `npx eslint` and `npx tsc`. Both resolved to tools already installed on this machine; npm's logs and an absent `_npx` folder show no package was downloaded (its only network call was npm's own version check). I removed npx from every later step.

## State
- `14a18c5` wording: LearnScreen, LearnDeep, firstWeek, quickTour, StartScreen, guides.js (one line), README, index.html, package.json; new `scripts/stock-car-audit.js`.
- `4c0d99d`, `9a91573`: split steps 1 and 2. **EcuLab.jsx 2056 -> 1356 lines, not the 600 asked.** Largest new file 218.
- `2138864`: audit script ranges.
- PACKAGES_OK never appeared: nothing has run in real React, jsdom, the repo's own eslint config or tsc with React types.

## Physics against numbers a tuner knows (25 presets, stock), ranked by how fast it is noticed
1. **Factory turbo engines make their rating on far too little boost.** N54: 3.2-4.5 psi (target = actual). BMW's N54 training manual: "up to 0.8 bar" (11.6 psi) at full load; bmwtuning.co uses about 8 psi as stock. Also low: B58 M0 7.4, 9A2 8.3 (docs: 13 published), S6 7.1. The engine fills too well per psi, then the torque limit trims boost to hit the rating.
2. **Overrun vacuum 6-12 kPa** at 2500-5000 RPM, closed throttle (4 engines tested). Real about 15-25: rule of thumb, no source opened.
3. **Warm idle MAP 22-26 kPa on 24 of 25** (GTI 30). Real 30-45: engineerfix.com says 35-50, one stock LS1 owner about 30.
4. **Free rev 2000-6000 RPM in 0.2-0.3 s.** Real roughly 0.6-1 s: ESTIMATE.
5. **MAF gauge at idle jumps**: VQ mean 3.9 g/s, swings 1.7-6.2. The mean is inside Nissan's 2-6 (autorepairshq.com, 2002 Maxima VQ35). The noise is a fixed ±1.4 g/s before lag.
6. **Direct-injection pulse widths look like port injection's**: N54 8.3 ms, GTI 11.3 ms at 4000 RPM full throttle, sized at 300 kPa where BMW gives up to 200 bar. "Duty" on DI means little. (hpfp/inj slices.)
7. **Spark too advanced at high RPM on turbo engines**: N54 25.5°, B58 M0 24.8°, S6 23.6° at peak power. docs/realism.md already cites a stock B58 log at 17.5°. Follows from item 1.
8. **Cruise BSFC high.** 2000 RPM, about 2 bar: 0.58-0.71 lb/hp·h, S6 0.79. EPA maps in this repo: 0.53-0.56. Worst: LS1/LS6 0.71, LM7 0.68. EPA's engines are newer, so part of the gap is fair. realism.md's "Efficiency is right" (±1.7 points) needs a light-load check.
9. **Full boost at the first point of the pull (1500 RPM)** on both B58s, GTI and M177; N54 at 1600. A sweep has no turbo inertia.
10. **EGT cold**: full throttle 699-802 °C (docs admit it); idle 270-312 °C, no source found.
11. **Idle spark 15° on every engine.** Right for Nissan; GM tables hold 20-24° (realism.md).
12. **Idle trims on a stock car**: LS6 +5.9%, M177 -3.9%, B58 M1 -2.9%. Should be near 0 if factory calibration is right.

Fine: idle lambda, idle pulse (port), cruise spark, trims at steady 2000 RPM (within ±2%), NA lambda and spark, NA duty 66-83%, no knock on any stock pull. Tip-in is mild (lean +0-6%, rich to 0.88).

## Claims fixed in the branch
| Sev | Claim | Now |
|---|---|---|
| High | LEARN 16: damage accumulates "the way it does in reality", never one failure | One lean or knocking boosted pull can break a real piston (the first-week quiz already said so) |
| High | LEARN 21: published correlations, nothing on fitting | States the knock delay is multiplied by a fitted 2.5 |
| High | README/index/package: "the same three tables a real tuner edits" | Three kinds of table; a VQ35DE runs on its MAF, no VE table |
| High | guides.js TORQUE: limits "never act" | They hold most factory turbo engines at rating |
| High | LEARN 10: full throttle ignores the O2 sensor | True here and on narrowband cars; many newer cars keep trimming |
| High | LEARN 34: "directions are right everywhere" | Exceptions listed: big-turbo spool, idle, overrun |
| Med | LEARN 3: best power is richer under boost | The target is richer, for cooling |
| Med | LEARN 7 and symbol key: idle MAP 20-30 | Real 30-45, app reads low |
| Med | LEARN 17: low-RPM boost limited by surge | Here; on a car usually turbine energy |
| Med | LEARN 38, day 3 quiz: MAF error is flat | Here; on a car it varies with flow |
| Med | README: 250 whp "not because someone typed it" | Lists what is fitted |
| Low | LEARN 2, 14, 23, 24, 41, tour, start screen | "Real parts", "best-regarded simulators", "never slip in unnoticed" and similar cut |

## For the lead: calibration.js
- **High, :449 and comment :170.** "no factory calibration ships it" (burble) is wrong: Hyundai ships it on the Veloster N (hooniverse.com). Use: "Some performance cars ship a mild version; most factory calibrations cut fuel instead."
- **Med, :491.** Alpha-N as "the usual first step converting a carburetted engine": most conversions run speed-density (my knowledge, no source opened). Use: "used with individual throttles or very big cams". Same phrase in guides.js.
- **Med, :368.** Add: "Cars with a factory wideband may keep trimming at full throttle."

## For the lead: docs/accuracy.md
- **High :813** knock constant "is 1.1, within a tenth of the published" formula. It is 2.5.
- **High :18** all 25 engines within ±5% / ±10%. The LR4 (+9% / +15%) and FA20D torque (+12%) are not.
- **High :388** "None of them changes the direction of any lesson." Item 6 (intercooler can knock sooner) and item 24 (turbine size) do. Use "Most do not; 6 and 24 do."
- **Med :394-396** BSFC contradicts the page's table: LQ4 0.540, LM7 0.572, EJ257 0.535, and 0.383-0.395 for the B58 M1, GTI and Golf R.
- **Med :306, :507** nitrous 0.89-0.98x its rating. Measured today: 0.99, 1.05, 1.09. LEARN 34 is right.
- **Med :839** "3.7-4.1° below MBT from 1500 to 4500". Rev-Up today: 9.1° at 1500, 2.6° at 2500, none by 4000.
- **Med** item 7 gives a 105 bar limit, item 20 gives 130.
- **Low :728, :744** B58 M1 peak speed and "7% under" are stale. **Low :165** "single fitted breathing constant": runner length is fitted per engine too.
- **Add** items 1, 2, 4, 5 and 8 above; none is disclosed for the N54.

Not checked: README's fingerprint counts. LEARN 13's 17°/19° knock limits read 15.8°/18° at the factory mixture. LEARN 24 says a rich burn is slower; LEARN 4 says slightly rich is fastest.

## The split: where each block went (line numbers of base dd8bb56)
| Original lines | Now |
|---|---|
| 1366-1397 (page lists) | app/tunePages.js, TuneRoute |
| 1182-1246 | app/usePullView.js |
| 1514-1532, 1551-1558 | screens/routes/NoCarOnBench.jsx |
| 1560-1724 | BuildRoute, LiveRoute, TuneRoute .jsx |
| 1726-1853 | DynoRoute.jsx |
| 2039-2057 | EngineFailed.jsx |
| 206-228, 247-257 | app/useSettled.js |
| 271-273, 357-441 | app/useEngineModel.js |
| 121-149, 447-548 | app/useAdvisor.js |

**Evidence.** Same generator and templates as the interrupted agent. Its log shows both steps clean on the repo's eslint and tsc, and 0 lines of difference on a jsdom page snapshot. My output matches its line counts and diffstats. I then rendered the app before and after the split in the logger agent's stand-in for React (/home/user/minitest-ui): 45+ screens in SANDBOX and CAREER, a pull, a customer's car. **0 differences over 19,338 lines of markup**, and the same storage calls apart from debounce order. Caveats: the runner is timing-sensitive (a second run of the old code differed from the first in the CAREER part), and it skips lazy-loaded parts such as the 3D shop. I also ran the machine's own ESLint (undefined and unused names: clean) and tsc (no new error except the missing React modules), and read the line-level difference. Not every line is textually identical: a few inline blocks became small components, and props were renamed.

**Step 3 left out** (navigation, saving, shortcuts, career entry, grading, reset; 996 lines). In that agent's snapshot it changed the order of the sandbox save when the app closes, so it is not "no change". Steps 4-5 were never written. Everything is in /home/user/tmp-shell/shellwork: `gen.py N`, `prune.py`, `check.sh`, `t/1..3`, `orig.jsx`. The scripts still point at the old scratchpad path, which also holds a copy.

## Merge notes
- Merge shell's EcuLab.jsx FIRST or LAST, not in the middle. A prop added to a moved screen now goes in screens/routes/<Tab>Route.jsx and its call in EcuLab.jsx.
- inj's one-line change (base :693, `injectorCc`) sits in code that did not move.
- inj also edits LearnScreen article 9 and guides.js; nissan edits guides.js. Different lines from mine.
- `orig.jsx` is the base: rerunning gen.py after merges would drop other agents' edits.
- No physics numbers moved.

## Tests
Mini-runner: first-week 7, lesson-figures 4, no-hardcoded-colours 794, no-ink3-text 319, start-weight 1, commands 22: all passed. accuracy-claims hit its time limit: no result. I ran its "names only real views" scan on its own: 359 names, none wrong. Stand-in UI runner (not real React): 49 passed, 3 failed in seven files (screens, tune-nav, dash-screens, learn-week, ecu-guidance, learn-deep, button-call-sites). The same three fail on the untouched base (two in learn-week, one in button-call-sites), so they are not from this branch; whether the runner or the app is at fault is not known. **Lead must run:** eslint, tsc, and all of tests/ui, above all characterisation, button-call-sites, dyno-screens, tune-screens, tune-nav, build-store, session-store, career-app, late-answers, learn-deep, screens.

## Sources opened
[BMW N54 manual](https://bmwtechinfo.bmwgroup.com/tech_training_manual/ST613%202007%20NG6%20Engines.pdf), [bmwtuning.co](https://bmwtuning.co/bmw-n54-data-logging-with-jb4/), [VQ35 MAF spec](https://manuals.autorepairshq.com/Nissan-Datsun/2002/Maxima%20GXE%20V6-3.5L%20%28VQ35%29/Repair%20and%20Diagnosis/Specifications/Mechanical%20Specifications/Air%20Flow%20Meter%2FSensor), [idle MAP](https://engineerfix.com/what-should-a-map-sensor-read-at-idle-2/), [LS1 idle](https://www.corvetteforum.com/forums/c5-tech/1336993-map-readings.html), [Veloster N](https://www.hooniverse.com/hyundai-veloster-n-has-an-anti-lag-system/), EPA CSVs in data/realism/epa. The fetch tool summarised these pages; I did not read the raw text.
