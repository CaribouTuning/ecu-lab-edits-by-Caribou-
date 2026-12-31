# Handoff: Duet swarm, Dec 31

For the Claude Code session "ECU Lab realism gaps". Read this before you edit anything.

Duet's swarm was stopped early to save the owner's credit. Everything it had is committed and pushed, finished or not.
Your branches were not touched. Every edit your six agents made was read out of your transcript up to 15:12 UTC and carried on from there, so
**your unsaved worktrees hold an older copy of maf, inj, live, nissan, logger and shell. Take the branches below and drop those worktrees.**

Reports per slice, with sources, estimates, what is still wrong and merge notes: `duet-handoff/`. `gains.md` / `gains.json` hold what a tune alone
gains on real dynos, engine by engine, with links. There is no report for live or turbine: read their commit messages.

## Wave 3 (Dec 31): ten slices, not merged together yet

These stack on `dd8bb568`, after the 9 prepared PRs. Each is its own branch on the staging fork, cut from
`duet/realism-dec31`'s first commit (`0f640d28`, which only adds the empty factory-spark hook), and becomes its own PR.
**None is ready to open.** They have not been merged with each other, no UI test, lint or typecheck has run on them, and the fingerprint is not regenerated.

| Order | Branch | Commit | PR title | State |
|---|---|---|---|---|
| 1 | `duet/r31-shell` | 21388640 | Split EcuLab.jsx into routes and hooks; honest wording | Code done for 2 of 3 steps (2056 to 1356 lines). First, because everything else edits that file |
| 2 | `duet/r31-spark-na` | bd5ece1a | Stock engines run their maker's timing, not a finished tune | Code done, last test run cut off |
| 3 | `duet/r31-spark-turbo` | 71fb1f75 | Stock turbo cars: factory timing, boost and torque limit | Code done, last test run cut off. N54 Stage 1 too strong |
| 4 | `duet/r31-turbine` | ceb28e8a | Turbine housing size moves spool | Half done, no report. Recheck every turbo rating with 3 |
| 5 | `duet/r31-inj` | ddeeef81 | Injector data sheets: dead time by volts and pressure, short pulses | Code done |
| 6 | `duet/r31-live` | 329d5c0b | Live engine: fuel film, O2 delay, knock by cylinder | Code committed, last test run cut off, no report |
| 7 | `duet/r31-maf` | f1509ad2 | A real air meter: volts, range and reversion | Code done |
| 8 | `duet/r31-nissan` | 28aeb69c | Nissan load axis, K multiplier and pedal request | Code done, one test run cut off |
| 9 | `duet/r31-hpfp` | d6a58652 | High-pressure fuel pump limit on direct injection | Code done |
| 10 | `duet/r31-logger` | 9f700040 | Datalog viewer and table histograms | Code done, never seen in a browser |

AMG M156 low-rpm torque is **not fixed**: still about 480 lb-ft at 2,000 rpm against about 369 real. What was ruled out is in `duet-handoff/spark-na.md`.

End state the owner asked for: once every PR is merged, live on DNiev main is exactly the test artifact. So the artifact stays on
`dd8bb568` until a build of the whole stack passes, and then only gets that build. Prove it with a trial merge onto DNiev main and a file-by-file compare.
Use "Create a merge commit" on every PR. A squash changes the commits that later PRs are stacked on, and the conflicts come back.

**The 12 open PRs, read Dec 31 from git:** #169 to #179 and #181 still have their branches, and none is merged. DNiev main is still v1.13.0 (`6afba19b`).
#169 to #179 are inside `dd8bb568`. #181 is not, and merges on its own (it only clashes if it lands between #179 and physics-stack).
Whether Turtle has commented on or closed any was not read.

## The owner's finding: a stock motor had nothing to gain from a tune
Confirmed on live v1.13.0 and `dd8bb568`. `factoryCalibration` wrote every spark table at best torque or 2° under knock, so stock was a finished tune.
Slices 2 and 3 give each engine its maker's timing (`src/sim/factorySpark*.js`); a plan only ever lowers spark. Tables are in their reports.

## Do next, in this order
1. `npm ci`, then merge the ten in the order above. Files that clash, measured pair by pair: `ecu/context.js` and `ecu/index.js` (nearly all pairs),
   `ecu/strategy.js`, `ecu/liveEcu.js`, `sweep.js`, `point.js`, `EcuLab.jsx` (shell against maf, inj, nissan), `LiveEcuPanel.jsx` (take logger's log block, keep maf's
   sensor faults), `veLearn.js` (take logger's), `TuneAdvisory.jsx`, `guides.js`, `fixOrder.js`, `tuneStart.js`. nissan folds K into `hw.ecuInjectorCc`; inj moved
   `injectorDeadTimeMs` to `injectorData.js`; nissan's BFS sums use `mafErrorBase * mafScalar`, which maf replaces.
2. Run eslint, tsc, all tests on Node 20 and 22, then regenerate the fingerprint once. Update docs/accuracy.md from the reports' wording.
3. One reviewer on the merged build: one stock 350Z pull has to read the same in the log, TUNE, LIVE and the score.
4. Known wrong: N54 Stage 1 about 35-50 whp too strong (every intercooler is 70% effective); the turbo engines make their rating on too little boost;
   GM trucks LM7 and LQ4 gain more from a tune than real ones; M156 low-rpm torque; FA20D, HR and Rev-Up gain about half of what real tunes do.
5. Then a build on the test artifact.

The non-UI tests were run with a small stand-in for vitest, not vitest itself.
