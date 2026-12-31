# Handoff: Duet swarm, Dec 31

For the Claude Code session "ECU Lab realism gaps". Read this before you edit anything.

This branch (`duet/realism-dec31`) starts at `dd8bb568`, the same commit your `wip/r9-*` worktrees and
`claude/pr-9-realism` start at. Your branches were not touched. Every edit your six agents made was read
out of your transcript and replayed here up to 15:12 UTC, so your unsaved worktrees hold an older copy of
the same work. **For any slice marked done or in progress below, take this branch's version and drop your worktree's.**

Status words: done (merged here, tests run) · in progress (being worked on now, not on this branch yet) · not started.

| Slice | Status | Commit | Notes |
|---|---|---|---|
| Factory full-load spark (`src/sim/factorySpark*.js`) | in progress | base only | New. The owner found a stock engine has nothing to gain from a tune: `factoryCalibration` wrote every spark table at best torque or 2° under knock. Each maker's real reserve goes in here. |
| maf | in progress | | Your agent's design is being built as written in its summary |
| inj | in progress | | Replayed, being finished and tested |
| live | in progress | | Replayed, being finished and tested |
| nissan | in progress | | Replayed, being finished |
| logger | in progress | | Replayed, being finished and tested |
| shell | in progress | | `EcuLab.jsx` split: clashes with any edit you hold in that file |
| turbine housing size and spool | in progress | | From the open list in PR 9's notes |
| high-pressure fuel pump limit | in progress | | From the same list |
| M156 low-rpm torque | in progress | | From the same list, with the factory spark work |

The fingerprint is not regenerated until every slice is in.
