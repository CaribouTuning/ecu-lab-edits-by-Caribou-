# logger: datalog viewer and table histograms

Branch wip/logger, all committed. Packages never arrived: **no test has run in real React/jsdom, no eslint or tsc with the repo's plugins, and nobody has seen it in a browser.**

## Finished
Reviewed the recovered viewer, histograms, CSV import and overlays, and added:
- `LiveDatalog.jsx`: LIVE's log now opens in the viewer (follow, Pause, Latest, Export).
- Old "Build histogram" button and its `session.histogram` field removed; four ui tests updated.
- Bugs fixed: CSV import split decimal-comma files wrongly, took commanded spark for actual and a knock threshold for the knock signal; LIVE's export wrote a label containing a comma unquoted, shifting every column; long logs redrew slowly (now about 1 ms per cursor move at 20,000 rows, drawing calls stubbed).
- Lambda is paired with the row `o2DelayS + o2LagS` earlier (live's comment asks for both).

## What a player sees
- DYNO > Data and LIVE > ECU: stacked traces, one cursor, A/B markers with min/avg/max, presets, event jumps, "Keep to compare", "Open a log file".
- SPARK, FUEL, AIRFLOW: "From the log": Hits, Fuel error (not on SPARK), Knock avg/max, Least hits. On AIRFLOW and DYNO > Data: apply 25-100% to selected cells, previewed, one undo.

## Sources opened
- efianalytics.com/MegaLogViewer/veAnalysis.html: cell hit count and weighting; a wideband delay, less at high rpm.
- docs.hptuners.com, Using Histogram View: hits, average, min, max.
- Cobb "Datalogging Review for Subaru Vehicles": channel names; knock logged as zero or negative.
- forum.hptuners.com p=507009: a real CSV broken by decimal commas; the importer now explains this.

**ESTIMATES** (coefficients.js): event gap 0.3 s; lean from 70 kPa and 5% off; misfire 5%. Also the imported log's "steady" limit, 60 kPa/s.

I found no real HP Tuners CSV sample; that layout is untested.

## Still not like a real car
- LIVE keeps 60 s at 20 Hz; no triggers, no saved logs, no maths channels, no user-defined filters.
- A pull's "hits" are sweep steps, not time in a cell.
- The sensor lag is treated as a pure delay. On a throttle ramp in a trial merge with wip/live, pairing cut mean VE error only from 2.36% to 1.85%, worst 5.8%.
- Imported logs cannot exclude enrichment or protections, so nothing is corrected from them. Past 20,000 rows, thinning can lose a spike (the screen says so).

## Numbers moved
None in the physics.

## Tests
- Node mini-runner, passing: ve-learn 9, log-grid-agree 7, table-ops 26, log-bins 12, log-csv 13, datalog 17, layouts 15, alpha-n 4, regressions 25, log-text 9, colour/theme/token guards. layouts and regressions ran before my edits. log-grid-agree needs over 200 s under load.
- Breaking the delay pairing failed 4 tests; breaking the weighting failed 3.
- I wrote a stand-in React/DOM runner, `/home/user/minitest-ui/run.mjs <repo> tests/ui/x.test.jsx`. **A pass there is not a jsdom pass.** On it: datalog 11, loghist 6, button-call-sites 5, characterisation 8, reducer 170 pass; build-store and session-store only their histogram test. dyno-screens 64 pass, 16 fail: all ResultScreen charts or LogScreen scrolling, which it does not imitate and I did not touch. One failure each in surfaces, disclosures, cal-table: also put down to it, unproven.
- **Lead must run:** all of tests/ui, eslint, tsc, and a phone check (pinch, scroll past the chart).
- Pictures: `logger-traces-phone.png`, `-desk.png`. The real drawing code replayed through Python, not screenshots.

## Merge notes
- LiveEcuPanel.jsx conflicts with live, maf and hpfp. Take ours for the Data log block: `LiveDatalog.jsx` already handles their `cyl`, `airMeter`, `direct` flags. **Keep maf's sensor-fault edits.**
- veLearn.js conflicts with hpfp: take ours; `hpfpLimited`/`hpfpOut` are in.
- Also touched: coefficients.js, sim/index.js, reducer.js, initialState.js, TuningGrid, theme.js, README. No EcuLab.jsx edits.
