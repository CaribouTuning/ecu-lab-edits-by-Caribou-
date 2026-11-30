# ECU Lab — Contributor Task Board

A backlog for outside helpers (people or agents). Every task is sized to be picked up
cold: it says where to look, what to produce, and how to tell when it's done.

> Fork-local file. Like `CLAUDE.md`, it does **not** go into upstream PRs —
> `git rm docs/caribou/TASK-BOARD.md` on any branch headed for `DNiev/ecu-lab`.

---

## 0. Getting access

| | |
|---|---|
| Upstream (canonical) | `https://github.com/DNiev/ecu-lab` — public, anyone can clone |
| Caribou's fork | `https://github.com/CaribouTuning/ecu-lab-edits-by-Caribou-` |
| Pro (paid edition, empty so far) | `https://github.com/CaribouTuning/ECU-Lab-Pro` |
| Live build | GitHub Pages of the upstream repo |

```bash
git clone https://github.com/DNiev/ecu-lab && cd ecu-lab
nvm use            # Node 20 or 22 ONLY — newer Node breaks the fingerprint hash
npm install
npm run dev        # http://localhost:5173
npm test && npm run lint && npm run typecheck && npm run build   # CI runs all four
```

**How to hand work back:** fork the upstream, branch per task (`task/<ID>-short-name`),
open a PR against `DNiev/ecu-lab`, and put the task ID in the title. Research-only tasks
can come back as a Markdown file under `docs/research/<ID>.md` in a PR, or as a GitHub
issue.

### Rules every agent must be given (paste these into its prompt)

1. **Nothing adds horsepower.** Parts change airflow, pressure, temperature or fuel
   delivery; power falls out of the physics. No `power *= 1.05`.
2. Physics lives in `src/sim/` only. Empirical numbers live in `src/sim/coefficients.js`
   with a comment saying what they are and where they came from.
3. The app never silently rewrites the player's spark/fuel tables.
4. Every pull-log event has `msg`, `cause` **and** `fix`.
5. If `tests/fingerprint.test.js` fails, do **not** just regenerate it. Run
   `node scripts/update-fingerprint.js --report` before and after, diff, and explain what
   moved in the PR.
6. Intent tests assert direction/relationship, never exact magnitudes.
7. Read `src/sim/point.js` first — everything feeds it or displays it.
8. Cite sources for any real-world number (textbook, SAE paper, factory manual, dyno
   sheet, or "I've tuned N of these and it does X").

### Task card legend

- **Effort** S (< 2 h) · M (half day) · L (multi-day)
- **Agent fit** 🤖 good for an autonomous agent · 🧑 needs human judgment / real-car experience · 🤝 agent drafts, human reviews
- **Needs sign-off** = touches physics or teaching material; CaribouTuning + Turtle.GTI decide

---

## 1. Research (physics & real-world data)

| ID | Task | Look at | Deliverable | Effort / fit |
|---|---|---|---|---|
| R-01 | **Coefficient provenance audit.** For every constant in `coefficients.js`, record whether it has a source, what the source is, and a confidence rating. | `src/sim/coefficients.js`, `constants.js` | Table: name · value · unit · source · confidence · suggested better source | M 🤖 |
| R-02 | **Wiebe parameters by combustion chamber type.** Typical `a`, `m`, burn duration for 2-valve wedge, 4-valve pent-roof, DI vs PFI. | `src/sim/cycle.js` | Research note with citations (Heywood ch. 9, SAE papers) and recommended ranges | M 🤝 |
| R-03 | **Knock model sanity.** Compare the autoignition integral (Livengood-Wu style) constants to published values for RON 91/93/98/100 and E85. | `src/sim/knock.js`, `cycle.js` | Note + list of operating points where our knock limit looks wrong | L 🤝 needs sign-off |
| R-04 | **Friction model check.** Compare rubbing FMEP vs rpm to Chen-Flynn / Sandoval-Heywood correlations for I4/I6/V6/V8. | `src/sim/friction.js` | Plot data + recommended coefficient changes | M 🤖 |
| R-05 | **Bolt-on airflow gains.** `MOD_BONUS` is a flat VE bump table. Find dyno-backed evidence for what intake/cat-back/headers actually change (pressure drop, wave tuning) so it can be re-expressed as a mechanism. | `src/sim/hardware.js:215`, `airflow.js` | Proposal: model each bolt-on as a restriction / wave-tuning change, with sources | M 🤝 needs sign-off |
| R-06 | **Compressor & turbine maps.** Collect public maps (Garrett, BorgWarner, IHI, Mitsubishi) for the turbos in the catalogue. | `src/sim/turbo.js`, `hardware.js` `TURBINE_OPTS`/`COMPRESSOR_OPTS` | Digitised map points (CSV) + source links | L 🤖 |
| R-07 | **Injector data.** Real flow rates, dead times vs voltage, short-pulse nonlinearity for injectors in `INJECTOR_OPTS`. | `hardware.js` | Table with sources; flag where we're idealised | M 🤖 |
| R-08 | **Fuel properties.** Verify stoich AFR, density, LHV, heat of vaporisation, RON/MON for every fuel option incl. E85 blend variance. | `constants.js`, `hardware.js` `OCTANE_OPTS` | Verified table, diffs vs ours | S 🤖 |
| R-09 | **Drivetrain realism.** Tyre μ for street/drag radial/slick, typical rotating inertias, Cd·A for the cars implied by the presets. | `src/sim/drivetrain.js` | Table + sources | M 🤖 |
| R-10 | **Exhaust acoustics.** Check the waveguide model against known header primary-length tuning rules (e.g. Bell / Smith). | `src/sim/acoustics.js` | Note on where the tuned rpm lands vs rules of thumb | M 🤝 |
| R-11 | **Altitude & ambient.** What would it take to model baro and IAT as player-set conditions (SAE J1349 correction, density altitude)? | `thermo.js`, `manifold.js` | Design note (no code) | S 🤝 |

## 2. Validation (does the sim match reality?)

| ID | Task | Look at | Deliverable | Effort / fit |
|---|---|---|---|---|
| V-01 | **Preset vs published figures.** For each preset run a stock pull and tabulate sim peak hp/tq + rpm vs factory. | `src/sim/presets.js`, `tests/presets.test.js`, `scripts/analyze_presets.py` | Table + % error, flag anything > 5 % | S 🤖 |
| V-02 | **Preset vs real dyno sheets.** Find public stock-car dyno sheets (whp) for each preset and overlay curve *shape*, not just peaks. | same | Overlay plots + notes on where shape diverges | M 🤝 |
| V-03 | **Known-mod deltas.** Pick well-documented builds (e.g. N54 downpipes + E85, VQ35 headers) and check sim gains land in the real range. | presets, `hardware.js` | Table: real gain vs sim gain | M 🤝 |
| V-04 | **Quarter-mile check.** Run each preset's stock car down the strip; compare ET/trap to magazine tests. | `drivetrain.js`, `DragScreen.jsx` | Table + diagnosis of the biggest misses | M 🤖 |
| V-05 | **Lambda/injector sanity.** For a few points, hand-calculate fuel mass and pulse width and confirm `evaluatePoint` matches. | `src/sim/point.js` | Worked example (good for the docs, too) | S 🤖 |
| V-06 | **Monotonicity sweep.** Script that varies one input at a time across its full range and flags non-monotonic or discontinuous output (hp, knock margin, EGT). | `src/sim/index.js` | Script under `scripts/` + report of suspicious kinks | M 🤖 |
| V-07 | **Property-based tests.** Add fast-check style tests for invariants (no negative air mass, duty ≤ physical max, energy conservation-ish bounds). | `tests/` | New test file, no fingerprint change | M 🤖 |
| V-08 | **Tuner review session.** A real tuner plays 30 min with a preset they know and writes down everything that feels wrong. | the app | Free-form notes → issues | S 🧑 |

## 3. UI / UX

| ID | Task | Look at | Deliverable | Effort / fit |
|---|---|---|---|---|
| U-01 | **Finish decomposing `EcuLab.jsx`** (still 1,442 lines). Move remaining logic into screens / state reducer. | `src/ui/EcuLab.jsx`, `src/ui/screens/`, `src/ui/state/` | PR; UI tests still green | L 🤖 |
| U-02 | **Isolate the 20 Hz live engine** so it stops re-rendering the whole tree (charts included). | `src/sim/live.js`, `LiveScreen.jsx` | PR + React Profiler before/after numbers | M 🤖 |
| U-03 | **Uninstall bolt-ons.** Parts can be installed but not removed, which breaks "change one thing, measure, revert". | `BuildSection.jsx`, `screens/build/*`, reducer | PR | S 🤖 |
| U-04 | **Fix `resetToStock`** — resets about a third of what the label claims. Decide what "stock" means, document it, implement it. | `EcuLab.jsx:527`, `state/reducer.js` | PR + test | S 🤖 |
| U-05 | **Save / load / share a calibration as JSON** (tables + hardware + engine), with schema version. | `src/storage.js`, state | PR + round-trip test | M 🤖 |
| U-06 | **CSV datalog export** of a pull. | `sweep.js`, `screens/dyno/DataScreen.jsx` | PR | S 🤖 |
| U-07 | **Knock audio** — detonation ping through the existing Web Audio engine, scaled by knock intensity. | `src/ui/audio/` | PR | M 🤖 |
| U-08 | **Table editing ergonomics** — multi-cell select, +/- step, interpolate selection, smooth, copy/paste from Excel/TunerStudio. | `TuningGrid.jsx`, `SelectionDock.jsx` | PR, one feature per PR | M each 🤖 |
| U-09 | **3D / heatmap table view** toggle beside the grid. | `TuningGrid.jsx` | PR | M 🤖 |
| U-10 | **Mobile layout pass** — test every screen at 375 px and fix overflow. | `src/ui/**/*.module.css` | Screenshot set + PR | M 🤖 |
| U-11 | **First-run onboarding audit** — have a newcomer agent play from zero and log every point of confusion. | `TutorialScreen.jsx`, `StartScreen.jsx` | Friction log + ranked fixes | S 🤖 |
| U-12 | **Log readability** — rewrite pull-log copy so a novice understands each `cause`/`fix`. | `sweep.js` events | PR (copy only, no physics) | M 🤝 needs sign-off |

## 4. Accessibility

| ID | Task | Look at | Deliverable | Effort / fit |
|---|---|---|---|---|
| A-01 | Tuning grid gets `role="grid"`, roving tabindex, arrow-key navigation, screen-reader cell labels. | `TuningGrid.jsx` | PR + tests | M 🤖 |
| A-02 | `aria-label` on every icon-only button. | `src/ui/**` (lucide icons) | PR | S 🤖 |
| A-03 | Status encoded by colour alone (knock, lean, duty) → add icon/text/pattern. | tokens, `Bar.jsx`, `StatTile.jsx`, grid | PR | M 🤖 |
| A-04 | Run axe-core / Lighthouse on every route; fix the top issues. | all screens | Report + PR | M 🤖 |
| A-05 | Reduced-motion and audio-off respect (`prefers-reduced-motion`). | animations, audio | PR | S 🤖 |

## 5. Red team (break it, game it, find the lies)

| ID | Task | Look at | Deliverable | Effort / fit |
|---|---|---|---|---|
| X-01 | **Cheese the scores.** Try to max tuning/engineer/pull score with a tune a real tuner would call dangerous or nonsense. | `src/sim/scoring.js` | List of exploits with repro steps (tables + hardware JSON) | M 🤖 |
| X-02 | **Hunt for free power.** Search for any hardware/table combo where hp rises with no physical reason (e.g. leaner than lambda 1 making more power past MBT, knock-free at absurd advance). | `point.js`, `cycle.js`, `knock.js` | Repro cases + root cause guesses | M 🤖 |
| X-03 | **"Nothing adds horsepower" audit.** Grep `src/sim/` for multiplicative bonuses or magic numbers outside `coefficients.js`. `MOD_BONUS` is the first suspect. | `src/sim/**` | Findings list | S 🤖 |
| X-04 | **Numerical robustness.** Feed extreme inputs (0 rpm, 20,000 rpm, 1 mm bore, 60 psi on 8:1, lambda 0.5/1.5) — find NaN, Infinity, crashes, hangs. | `src/sim/index.js` | Fuzz script + failing cases | M 🤖 |
| X-05 | **Live-engine stability.** Try to make `live.js` oscillate, diverge, or lock up (throttle spam, stall loops, limiter chatter). | `src/sim/live.js` | Repro + suggested fix | M 🤖 |
| X-06 | **Save-file abuse.** Once U-05 lands: malformed/hostile JSON, huge tables, prototype-pollution keys, old schema versions. | `storage.js` | Test cases + hardening PR | S 🤖 |
| X-07 | **Fingerprint gate bypass.** Can a physics change slip past `fingerprint.test.js` (regions of input space not sampled)? | `tests/fingerprint.js` | Coverage gaps + proposed extra sample points | M 🤖 |
| X-08 | **Teaching accuracy.** Find advice in tutorial/log/advisors that a real tuner would say is wrong or dangerous. | `advisors.js`, `TutorialScreen.jsx`, `LearnScreen.jsx`, `sweep.js` | Annotated list with corrections | M 🧑 |
| X-09 | **Dependency & supply-chain check.** `npm audit`, pin review, CI workflow permissions (`.github/workflows/`). | `package.json`, workflows | Report | S 🤖 |

## 6. Game loop — "Dope Wars for engine tuning"

Fun on top of honest physics. All of this sits **above** `src/sim/` and must not change
how power is computed. Open a design issue before coding — these need maintainer buy-in
because the README calls it "a teaching tool, not a game".

| ID | Task | Deliverable | Effort / fit |
|---|---|---|---|
| G-01 | **Core loop design doc.** Shop with a budget and days; customers arrive with a car + goal ("+40 whp on pump gas", "pass emissions", "11s quarter"); you buy parts, tune, dyno, get paid; reputation rises or falls. | `docs/design/career-mode.md` | M 🤝 |
| G-02 | **Parts market.** Prices, used/new, availability that shifts over days, occasional "deal" events — Dope Wars-style buy low / sell high. | Data model + sim-free pricing module | M 🤖 |
| G-03 | **Customer & failure events.** Blown head gasket from a knocky tune comes back as a warranty claim; dyno time costs money; fuel quality varies by station. | Event table (each with `msg`/`cause`/`fix`) | M 🤝 |
| G-04 | **Scenario / challenge mode.** "Here's a broken tune — diagnose it in three pulls." 10 hand-built scenarios with par scores. | `src/scenarios/*.json` + loader | M 🤝 |
| G-05 | **Leaderboards / daily challenge** (same seed for everyone). Needs a backend decision — likely Pro. | Design note | S 🤝 |

## 7. Content — new engines (BMW M20 & M52 first)

Presets are real production engines with every figure sourced in a comment and validated
by `tests/presets.test.js`. Template: any existing entry in `src/sim/presets.js`
(the N54/B58 entries are BMW precedent). Plans to copy:
`docs/superpowers/plans/2026-08-11-engine-presets.md`, `2026-08-13-b58-presets.md`.

| ID | Task | Deliverable | Effort / fit |
|---|---|---|---|
| C-01 | **Extract M20 data from the Obsidian vault**: variants (B20/B25/B27 eta), bore/stroke, CR, cam specs, published hp/tq + rpm, injector size, factory AFM/MAF and fuel pressure, redline. Sources noted per figure. | `docs/research/C-01-m20.md` | M 🤖 (feed it the vault) |
| C-02 | **Same for M52** (B20/B25/B28, M52TU with double VANOS, iron vs Nikasil/Alusil block). | `docs/research/C-02-m52.md` | M 🤖 |
| C-03 | **Add `I6` presets** for M20B25 and M52B28 to `presets.js`, with sourced comments and tests passing within tolerance. | PR (will move the fingerprint — include the report diff) | M 🤝 needs sign-off |
| C-04 | **Model what's missing for these engines.** M20 is a single-cam 2-valve, M52 twin-cam 4-valve with VANOS; list what the sim can't yet represent (variable cam timing, AFM vs MAF, 2-valve burn). | Gap note → issues | S 🤝 |
| C-05 | **Common mod paths** for M20/M52 (stroker "eta" builds, M50 intake swap, cams, turbo kits) as future scenarios. | Research note | M 🤖 |
| C-06 | **Next candidates list** — rank other engines by community size and data availability (K20, 2JZ, LS, EJ257, B18, 4G63…). | Ranked list | S 🤖 |

## 8. Platform layers — same interface, multiple tuning platforms

Idea: the sim keeps one canonical calibration (VE, spark, fuel); a **layer** presents it
the way a given ECU/tool does — table names, axes, units, load definition — so a player
can learn "this is the same thing Motronic calls X and TunerStudio calls Y".

| ID | Task | Deliverable | Effort / fit |
|---|---|---|---|
| L-01 | **Platform survey.** For each candidate platform, how do its main fuel/spark/load tables look? Axis types, units, load basis. Candidates: Speeduino/MegaSquirt (TunerStudio, speed-density VE %), Bosch Motronic 1.x (M20 era, AFM load), Siemens MS41 (M52, relative load), BMW MSD80/MG1 (N54/B58, MHD/bootmod3), HP Tuners / Cobb (MAF g/rev), Haltech/Link standalone. | `docs/research/L-01-platforms.md` with a comparison table | M 🤖 |
| L-02 | **Layer architecture spec.** A layer = pure mapping functions `canonical → platform view` and `platform edit → canonical edit`, lossless where possible, with clear warnings where not (e.g. alpha-N vs speed-density). Lives outside `src/sim/` physics. | `docs/design/platform-layers.md` | M 🤝 needs sign-off |
| L-03 | **Prototype one layer** (TunerStudio/Speeduino is easiest — open spec, VE-based like ours). UI toggle swaps table labels/axes/units. | PR behind a feature flag | L 🤖 |
| L-04 | **Motronic layer for the M20/M52 presets** once C-03 and L-03 land. | PR | L 🤝 |
| L-05 | **Import real tune files** (TunerStudio `.msq` first) into the canonical model, with a report of what didn't map. | PR | L 🤖 |
| L-06 | **Side-by-side view** — two layers showing the same cell, edits sync. | PR | M 🤖 |

## 9. Docs & teaching

| ID | Task | Deliverable | Effort / fit |
|---|---|---|---|
| D-01 | Glossary of every term the UI uses (VE, MAP, BMEP, MBT, duty…), linked from tooltips. | `docs/glossary.md` + `ExpandableInfo` hooks | M 🤖 |
| D-02 | "How a pull is computed" walkthrough of `point.js` with the V-05 worked example. | `docs/how-it-works.md` | M 🤖 |
| D-03 | Contributor onboarding for agents: a short prompt file that bakes in section 0's rules. | `docs/caribou/AGENT-PROMPT.md` | S 🤖 |
| D-04 | Refresh "Good places to start" in `CONTRIBUTING.md` from this board once items land. | PR | S 🤖 |

## 10. ECU Lab Pro (paid edition)

The Pro repo is just a README right now. Before anyone builds, decide:

| ID | Task | Deliverable | Effort / fit |
|---|---|---|---|
| P-01 | **Scope doc**: what's Pro vs free (platform layers? real tune import? engine designer? cloud save? multi-pull comparisons?), and how Pro relates to the MIT-licensed core (separate repo consuming `src/sim` as a package?). | `ECU-Lab-Pro/docs/scope.md` | M 🧑 |
| P-02 | **Packaging**: publish `src/sim` as an npm package so Pro and free share one physics core. | Design note + PR | M 🤝 |
| P-03 | **Competitive scan**: other engine sims (Engine Simulator, Dyno 2000/DynoSim, Lotus Engine Sim, GT-Power) — price, audience, what they lack. | Research note | S 🤖 |

---

## Suggested first assignments

If you have four agents, a good opening split:

1. **Research agent** → C-01 + C-02 (feed it the Obsidian vault), then L-01.
2. **Red-team agent** → X-03, X-04, X-01, X-02 in that order.
3. **Validation agent** → V-01, V-06, V-04.
4. **UI agent** → U-03, U-04, A-02, then U-05.

Research/red-team output comes back as Markdown notes or issues; code tasks as PRs to
upstream with the task ID in the title.
