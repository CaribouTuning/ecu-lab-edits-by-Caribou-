# ECU Lab: the 9 PRs, in merge order

Each link opens GitHub's form with the title and description already filled in. Press **Create pull request**.

Test build: https://cariboutuning.com/ecu-lab-edits-by-Caribou-/ at `dd8bb568`. After all 9 merge, `main` is file for file that build.


---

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

## 1. Give the /dyno bot 60 seconds before the new physics lands

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/bot-time-limit?expand=1&title=Give%20the%20%2Fdyno%20bot%2060%20seconds%20before%20the%20new%20physics%20lands&body=%2A%2AMerge%20order%3A%2A%2A%201%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%20the%20%60%2Fdyno%60%20Discord%20bot%20has%2015%20seconds%20to%20finish%20a%20pull.%20That%20is%20plenty%20on%20v1.13.0%20%28about%203%20s%20for%20a%20cold%20B58%20pull%29.%0A%0AAfter%3A%20it%20has%2060.%20With%20the%20new%20breathing%20model%20the%20same%20cold%20pull%20takes%2016%20to%2027%20s%2C%20so%20without%20this%20the%20bot%20would%20time%20out%20as%20soon%20as%20the%20physics%20PRs%20reach%20%60main%60%20%28it%20deploys%20from%20%60main%60%2C%20not%20from%20tags%29.%0A%0AOne%20number%20changes%2C%20%60maxDuration%60%20in%20%60bot%2Fvercel.json%60.%20The%20bot%20already%20answers%20Discord%20first%20and%20sends%20the%20pull%20after%2C%20so%20nobody%20waits%20on%20a%20dead%20command.%0A%0A%2A%2AOne%20step%20for%20you%2C%20Turtle%3A%2A%2A%20after%20the%20engine%20PR%20%284%20of%209%29%20merges%2C%20run%20%60bot%2Fscripts%2Fregister.js%60%20again%20so%20Discord%20lists%20the%20new%20engines.%20There%20are%2025%20now%2C%20which%20is%20the%20most%20Discord%20allows%20in%20one%20list.%0A%0A%2A%2ATested%20at%207781daf0.%2A%2A%20Full%20CI%20passed%20on%20this%20commit.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/bot-time-limit?expand=1

Tested at `7781daf0`

````markdown
**Merge order:** 1 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: the `/dyno` Discord bot has 15 seconds to finish a pull. That is plenty on v1.13.0 (about 3 s for a cold B58 pull).

After: it has 60. With the new breathing model the same cold pull takes 16 to 27 s, so without this the bot would time out as soon as the physics PRs reach `main` (it deploys from `main`, not from tags).

One number changes, `maxDuration` in `bot/vercel.json`. The bot already answers Discord first and sends the pull after, so nobody waits on a dead command.

**One step for you, Turtle:** after the engine PR (4 of 9) merges, run `bot/scripts/register.js` again so Discord lists the new engines. There are 25 now, which is the most Discord allows in one list.

**Tested at 7781daf0.** Full CI passed on this commit.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 2. Physics, cams, ECU and lessons: checked against dyno tests and factory calibrations

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/physics-stack?expand=1&title=Physics%2C%20cams%2C%20ECU%20and%20lessons%3A%20checked%20against%20dyno%20tests%20and%20factory%20calibrations&body=%2A%2AMerge%20order%3A%2A%2A%202%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%20cams%20barely%20changed%20how%20an%20engine%20breathes%2C%20the%20pull%20log%20often%20blamed%20the%20VE%20table%20for%20a%20wrong%20sensor%20or%20injector%20setting%2C%20and%2024%20psi%20on%20a%20stock%20engine%20did%20almost%20no%20damage.%0A%0AAfter%3A%0A-%20%2A%2ACams%20behave%20like%20cams.%2A%2A%20Duration%2C%20lift%2C%20centerline%2C%20lobe%20separation%20and%20springs%20act%20through%20valve%20area%20and%20cylinder%20volume%2C%20with%20real%20cam%20phasing%20on%20engines%20that%20have%20it.%0A-%20%2A%2AFour%20engines%3A%2A%2A%20Nissan%20VQ35DE%20%282003-05%29%2C%20Subaru%20FA20D%2C%20FA20DIT%20and%20EJ257.%0A-%20%2A%2AThe%20log%20names%20the%20real%20cause%3A%2A%2A%20a%20wrong%20MAF%20scale%2C%20injector%20dead%20time%20or%20fuel%20pressure%20is%20called%20what%20it%20is.%0A-%20%2A%2AHeavy%20knock%20breaks%20engines%2C%2A%2A%20and%20the%20log%20says%20how%20much%20life%20a%20pull%20used.%0A-%20%2A%2ALIVE%20has%20fault%20codes%2C%2A%2A%20freeze%20frames%20and%20a%20check%20engine%20light.%0A-%20%2A%2AA%20first%20week%20of%20lessons%2A%2A%20that%20ends%20with%20a%20full%20tune%20file%20for%20a%20customer%27s%20350Z.%0A-%20%2A%2AChallenges%2A%2A%2C%20and%20nothing%20is%20lost%20on%20a%20reload%20in%20the%20middle%20of%20a%20job%20or%20a%20challenge.%0A%0A%2A%2AThis%20branch%20already%20contains%20%23169%20to%20%23179%2C%20and%20%23167%2A%2A%20%28ported%20onto%20the%20garage%20stack%29.%20Two%20ways%20to%20merge%2C%20both%20tested%20on%20a%20clean%20clone%20of%20%60main%60%20with%20no%20conflicts%20and%20the%20same%20result%3A%0A-%20%2A%2AShort%20way%3A%2A%2A%20merge%20the%20nine%20in%20order.%20GitHub%20should%20then%20mark%20%23169%20to%20%23179%20as%20merged.%0A-%20%2A%2AOne%20by%20one%3A%2A%2A%20%23169%20to%20%23179%20first%2C%20then%20the%20nine.%0A%0ADon%27t%20merge%20%23167%20on%20its%20own%2C%20it%20conflicts%20with%20the%20garage%20stack.%20%23181%27s%20change%20is%20in%20here%20too%3A%20merge%20it%20any%20time%20after%20this%20one%20or%20close%20it%2C%20but%20not%20between%20%23179%20and%20this%20one.%0A%0ASources%20and%20known%20gaps%20for%20every%20figure%20are%20in%20%60docs%2Faccuracy.md%60%20and%20%60docs%2Frealism.md%60.%20The%20fingerprint%20moves%2C%20and%20each%20move%20is%20explained%20in%20its%20commit.%0A%0A%2A%2ATested%20at%20a3579c01.%2A%2A%20Full%20CI%20passed%20on%20this%20commit%2C%20Node%2020%20and%2022.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/physics-stack?expand=1

Tested at `a3579c01`

````markdown
**Merge order:** 2 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: cams barely changed how an engine breathes, the pull log often blamed the VE table for a wrong sensor or injector setting, and 24 psi on a stock engine did almost no damage.

After:
- **Cams behave like cams.** Duration, lift, centerline, lobe separation and springs act through valve area and cylinder volume, with real cam phasing on engines that have it.
- **Four engines:** Nissan VQ35DE (2003-05), Subaru FA20D, FA20DIT and EJ257.
- **The log names the real cause:** a wrong MAF scale, injector dead time or fuel pressure is called what it is.
- **Heavy knock breaks engines,** and the log says how much life a pull used.
- **LIVE has fault codes,** freeze frames and a check engine light.
- **A first week of lessons** that ends with a full tune file for a customer's 350Z.
- **Challenges**, and nothing is lost on a reload in the middle of a job or a challenge.

**This branch already contains #169 to #179, and #167** (ported onto the garage stack). Two ways to merge, both tested on a clean clone of `main` with no conflicts and the same result:
- **Short way:** merge the nine in order. GitHub should then mark #169 to #179 as merged.
- **One by one:** #169 to #179 first, then the nine.

Don't merge #167 on its own, it conflicts with the garage stack. #181's change is in here too: merge it any time after this one or close it, but not between #179 and this one.

Sources and known gaps for every figure are in `docs/accuracy.md` and `docs/realism.md`. The fingerprint moves, and each move is explained in its commit.

**Tested at a3579c01.** Full CI passed on this commit, Node 20 and 22.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 3. 3D garage: a baked shop, PBR cars and stations

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-2-3d-garage?expand=1&title=3D%20garage%3A%20a%20baked%20shop%2C%20PBR%20cars%20and%20stations&body=%2A%2AMerge%20order%3A%2A%2A%203%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%20the%20shop%2C%20cars%20and%20stations%20were%20simple%20shapes%20under%20flat%20light.%0A%0AAfter%3A%20a%20shop%20modeled%20and%20lit%20in%20Blender%20with%20baked%20light%2C%20real%20surface%20materials%2C%20a%20floor%20mirror%20and%20late%20sun%20through%20the%20windows%2C%20two%20cars%20with%20proper%20paint%2C%20glass%2C%20lamps%20and%20wheels%2C%20and%20detailed%20dyno%2C%20bench%20and%20engine%20stand%20stations.%0A%0A-%20%2A%2ASlow%20machines%3A%2A%2A%20the%20picture%20steps%20down%20through%20six%20quality%20levels%2C%20and%20a%20machine%20with%20no%203D%20gets%20a%20still%20of%20the%20room%20and%20a%20working%20list%20of%20its%20stations.%0A-%20%2A%2ANever%20a%20black%20screen%3A%2A%2A%20the%20still%20shows%20while%20the%203D%20loads%2C%20a%20drawing%20error%20falls%20back%20to%20the%20flat%20shop%2C%20and%20%60%3Fdebug3d%60%20on%20the%20address%20names%20what%20went%20wrong.%0A-%20The%20Blender%20scripts%20are%20in%20%60scripts%2Fblender%60.%20The%20textures%20and%20props%20are%20CC0%20and%20credited%20in%20%60THIRD-PARTY-NOTICES.md%60.%0A%0ANo%20simulation%20code%20changes%2C%20so%20the%20fingerprint%20does%20not%20move.%0A%0A%2A%2ATested%20at%20a52e39e1.%2A%2A%20The%20files%20are%20exactly%20those%20of%20%60claude%2Fpremium-cars%60%20%280bfbab42%29%2C%20which%20passed%20the%20full%20CI%20on%20Node%2020%20and%2022.%20The%20history%20is%20squashed%20to%20one%20commit%20so%20the%20repo%20gains%2014%20MB%20instead%20of%2067%20MB.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-2-3d-garage?expand=1

Tested at `a52e39e1`

````markdown
**Merge order:** 3 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: the shop, cars and stations were simple shapes under flat light.

After: a shop modeled and lit in Blender with baked light, real surface materials, a floor mirror and late sun through the windows, two cars with proper paint, glass, lamps and wheels, and detailed dyno, bench and engine stand stations.

- **Slow machines:** the picture steps down through six quality levels, and a machine with no 3D gets a still of the room and a working list of its stations.
- **Never a black screen:** the still shows while the 3D loads, a drawing error falls back to the flat shop, and `?debug3d` on the address names what went wrong.
- The Blender scripts are in `scripts/blender`. The textures and props are CC0 and credited in `THIRD-PARTY-NOTICES.md`.

No simulation code changes, so the fingerprint does not move.

**Tested at a52e39e1.** The files are exactly those of `claude/premium-cars` (0bfbab42), which passed the full CI on Node 20 and 22. The history is squashed to one commit so the repo gains 14 MB instead of 67 MB.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 4. New engines: VQ37VHR with VVEL, Audi, AMG, Porsche, RB26DETT and 2JZ-GTE

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-3-new-engines?expand=1&title=New%20engines%3A%20VQ37VHR%20with%20VVEL%2C%20Audi%2C%20AMG%2C%20Porsche%2C%20RB26DETT%20and%202JZ-GTE&body=%2A%2AMerge%20order%3A%2A%2A%204%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%2017%20factory%20engines%20with%20the%20PR%20before%20this%20one%2C%20none%20with%20variable%20valve%20lift%2C%20two-step%20cams%2C%20cylinder%20shutdown%20or%20sequential%20turbos.%0A%0AAfter%3A%2025%2C%20and%2024%20of%20them%20make%20their%20rated%20power%20within%205%25%20%28the%20LR4%20reads%208%25%20high%2C%20a%20known%20gap%29%3A%0A-%20%2A%2ANissan%20VQ37VHR%2A%2A%20with%20VVEL%20run%20by%20its%20ECU%2C%20%2A%2ARB26DETT%2A%2A%20with%20six%20throttles.%0A-%20%2A%2AToyota%202JZ-GTE%2A%2A%20with%20sequential%20turbos.%0A-%20%2A%2AAudi%202.5%20TFSI%2A%2A%20%28two-step%20exhaust%20lobe%29%20and%20%2A%2A4.0%20TFSI%2A%2A%20%28runs%20on%20four%20cylinders%20at%20light%20load%29.%0A-%20%2A%2AMercedes-AMG%20M156%20and%20M177%2A%2A%2C%20%2A%2APorsche%209A2%203.0%2A%2A%20%28two-step%20intake%20lobe%29.%0A%0AEach%20mechanism%20has%20its%20ECU%20fields%2C%20log%20channels%2C%20a%20fault%20to%20try%20and%20a%20lesson.%20Any%20figure%20with%20no%20published%20source%20is%20marked%20as%20an%20estimate%20in%20the%20code%2C%20the%20docs%20and%20the%20game.%0A%0AThe%20fingerprint%20gains%20the%20eight%20engines.%20Of%20the%2017%20already%20there%2C%20only%20the%20FA20D%20and%20EJ257%20move%2C%20because%20their%20cams%20now%20follow%20Subaru%27s%20published%20ranges.%20Every%20other%20engine%20and%20every%20other%20section%20is%20identical%2C%20checked%20cell%20by%20cell.%0A%0A%2A%2ATested%20at%200eba452c.%2A%2A%20The%20files%20are%20exactly%20those%20of%20%60claude%2Fnew-engines%60%20%281b555bb5%29%2C%20which%20passed%20the%20full%20CI%20on%20Node%2020%20and%2022.%20The%20history%20is%20squashed%20to%20one%20commit%20so%20the%20repo%20gains%2014%20MB%20instead%20of%2067%20MB.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-3-new-engines?expand=1

Tested at `0eba452c`

````markdown
**Merge order:** 4 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: 17 factory engines with the PR before this one, none with variable valve lift, two-step cams, cylinder shutdown or sequential turbos.

After: 25, and 24 of them make their rated power within 5% (the LR4 reads 8% high, a known gap):
- **Nissan VQ37VHR** with VVEL run by its ECU, **RB26DETT** with six throttles.
- **Toyota 2JZ-GTE** with sequential turbos.
- **Audi 2.5 TFSI** (two-step exhaust lobe) and **4.0 TFSI** (runs on four cylinders at light load).
- **Mercedes-AMG M156 and M177**, **Porsche 9A2 3.0** (two-step intake lobe).

Each mechanism has its ECU fields, log channels, a fault to try and a lesson. Any figure with no published source is marked as an estimate in the code, the docs and the game.

The fingerprint gains the eight engines. Of the 17 already there, only the FA20D and EJ257 move, because their cams now follow Subaru's published ranges. Every other engine and every other section is identical, checked cell by cell.

**Tested at 0eba452c.** The files are exactly those of `claude/new-engines` (1b555bb5), which passed the full CI on Node 20 and 22. The history is squashed to one commit so the repo gains 14 MB instead of 67 MB.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 5. Knock learning: the ECU remembers where it knocked

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-4-knock-learn?expand=1&title=Knock%20learning%3A%20the%20ECU%20remembers%20where%20it%20knocked&body=%2A%2AMerge%20order%3A%2A%2A%205%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%20knock%20control%20pulled%20timing%20in%20the%20moment%20and%20forgot%20it.%0A%0AAfter%3A%20an%20ECU%20can%20run%20two%20spark%20tables%2C%20high%20and%20low%20octane%2C%20and%20blend%20toward%20the%20low%20one%20as%20it%20learns%20that%20the%20fuel%20knocks%2C%20the%20way%20GM%27s%20does.%20TUNE%2C%20LIVE%20and%20the%20log%20show%20what%20it%20learned%2C%20and%20there%20is%20a%20reset%20button%20and%20a%20lesson.%0A%0AIt%20is%20off%20by%20default%2C%20so%20no%20existing%20tune%20changes%20until%20a%20player%20turns%20it%20on.%0A%0A%2A%2ATested%20at%20385a5196.%2A%2A%20The%20files%20are%20exactly%20those%20of%20%60claude%2Fknock-learn%60%20%28782ee5d3%29%2C%20which%20passed%20the%20full%20CI%20on%20Node%2020%20and%2022.%20The%20history%20is%20squashed%20to%20one%20commit%20so%20the%20repo%20gains%2014%20MB%20instead%20of%2067%20MB.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-4-knock-learn?expand=1

Tested at `385a5196`

````markdown
**Merge order:** 5 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: knock control pulled timing in the moment and forgot it.

After: an ECU can run two spark tables, high and low octane, and blend toward the low one as it learns that the fuel knocks, the way GM's does. TUNE, LIVE and the log show what it learned, and there is a reset button and a lesson.

It is off by default, so no existing tune changes until a player turns it on.

**Tested at 385a5196.** The files are exactly those of `claude/knock-learn` (782ee5d3), which passed the full CI on Node 20 and 22. The history is squashed to one commit so the repo gains 14 MB instead of 67 MB.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 6. Physics app: take the engine apart, part by part

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-5-engine-breakdown?expand=1&title=Physics%20app%3A%20take%20the%20engine%20apart%2C%20part%20by%20part&body=%2A%2AMerge%20order%3A%2A%2A%206%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%20the%20Physics%20app%20explained%20the%20engine%20with%20diagrams%20only.%0A%0AAfter%3A%20a%20breakdown%20page%20shows%20every%20part%20of%20the%20engine%20on%20the%20bench%20in%203D%2C%20spread%20apart%20with%20a%20slider%20and%20named%2C%20sized%20from%20that%20engine%27s%20own%20bore%2C%20stroke%2C%20valves%20and%20layout.%0A%0ANo%20simulation%20code%20changes%2C%20so%20the%20fingerprint%20does%20not%20move.%0A%0A%2A%2ATested%20at%20464082a2.%2A%2A%20The%20files%20are%20exactly%20those%20of%20%60claude%2Fengine-teardown%60%20%287173ed7b%29%2C%20which%20passed%20the%20full%20CI%20on%20Node%2020%20and%2022.%20The%20history%20is%20squashed%20to%20one%20commit%20so%20the%20repo%20gains%2014%20MB%20instead%20of%2067%20MB.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-5-engine-breakdown?expand=1

Tested at `464082a2`

````markdown
**Merge order:** 6 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: the Physics app explained the engine with diagrams only.

After: a breakdown page shows every part of the engine on the bench in 3D, spread apart with a slider and named, sized from that engine's own bore, stroke, valves and layout.

No simulation code changes, so the fingerprint does not move.

**Tested at 464082a2.** The files are exactly those of `claude/engine-teardown` (7173ed7b), which passed the full CI on Node 20 and 22. The history is squashed to one commit so the repo gains 14 MB instead of 67 MB.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 7. Engines open at once instead of after ten seconds

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-6-instant-engines?expand=1&title=Engines%20open%20at%20once%20instead%20of%20after%20ten%20seconds&body=%2A%2AMerge%20order%3A%2A%2A%207%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ABefore%3A%20picking%20an%20engine%20for%20the%20first%20time%20could%20take%20about%20ten%20seconds%2C%20and%20an%20edit%20on%20TUNE%20could%20freeze%20the%20page%20while%20the%20advice%20was%20worked%20out.%0A%0AAfter%3A%20the%20build%20solves%20each%20factory%20engine%27s%20breathing%20ahead%20of%20time%20%28%60scripts%2Fsolve-engines.js%60%29%2C%20so%20the%20first%20pick%20takes%20a%20moment.%20The%20advice%20is%20worked%20out%20in%20a%20worker%2C%20off%20the%20drawing%20thread.%0A%0AThe%20numbers%20are%20the%20same%3A%20the%20files%20are%20stamped%20with%20the%20fingerprint%2C%20and%20the%20game%20solves%20an%20engine%20itself%20if%20a%20file%20is%20missing%20or%20stale.%0A%0A%2A%2ATested%20at%20b2252632.%2A%2A%20The%20files%20are%20exactly%20those%20of%20%60claude%2Finstant-engines%60%20%2819bba547%29%2C%20which%20passed%20the%20full%20CI%20on%20Node%2020%20and%2022.%20The%20history%20is%20squashed%20to%20one%20commit%20so%20the%20repo%20gains%2014%20MB%20instead%20of%2067%20MB.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-6-instant-engines?expand=1

Tested at `b2252632`

````markdown
**Merge order:** 7 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Before: picking an engine for the first time could take about ten seconds, and an edit on TUNE could freeze the page while the advice was worked out.

After: the build solves each factory engine's breathing ahead of time (`scripts/solve-engines.js`), so the first pick takes a moment. The advice is worked out in a worker, off the drawing thread.

The numbers are the same: the files are stamped with the fingerprint, and the game solves an engine itself if a file is missing or stale.

**Tested at b2252632.** The files are exactly those of `claude/instant-engines` (19bba547), which passed the full CI on Node 20 and 22. The history is squashed to one commit so the repo gains 14 MB instead of 67 MB.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 8. Audit fixes: tuning advice, altitude, the base map guide, saves and scores

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-7-audit-fixes?expand=1&title=Audit%20fixes%3A%20tuning%20advice%2C%20altitude%2C%20the%20base%20map%20guide%2C%20saves%20and%20scores&body=%2A%2AMerge%20order%3A%2A%2A%208%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0ASeven%20auditors%20and%20reviewers%20went%20through%20the%20whole%20game%20as%20a%20pro%20tuner%2C%20a%20beginner%2C%20a%20physicist%2C%20a%20UI%20tester%20and%20a%20developer.%20This%20fixes%20what%20they%20could%20reproduce.%20Each%20fix%20has%20a%20test%2C%20and%20the%20exceptions%20are%20named%20in%20the%20commits.%0A%0A%2A%2ATuning%2A%2A%0A-%20Before%3A%20on%20a%20turbo%20VQ37VHR%2C%20TUNE%20could%20ask%20for%20-5%C2%B0%20at%203200%20RPM%20where%20the%20engine%20safely%20takes%20about%2011%C2%B0%2C%20and%20following%20every%20mark%20could%20still%20leave%20the%20score%20stuck%20at%2070.%20After%3A%20it%20marks%209%20to%2011%C2%B0%2C%20and%20following%20the%20marks%20ends%20clean.%0A-%20Before%3A%20a%20melting-lean%20pull%20on%20a%20non-turbo%20engine%20scored%2090.%20After%3A%2055.%20Silencing%20knock%20control%20can%20no%20longer%20score%20better%20than%20hearing%20it.%0A-%20Stock%20turbo%20engines%20hold%20their%20mixture%20at%20altitude.%20They%20ran%20up%20to%204%25%20lean%20at%201600%20m.%0A-%20Boost%20stops%20at%20the%20surge%20line%2C%20dead%20sensors%20are%20named%20with%20one%20fix%20each%2C%20and%20the%20log%20no%20longer%20blames%20a%20good%20wideband%2C%20a%20cold%20nitrous%20bottle%20or%20the%20VE%20table%20for%20something%20else.%0A-%20A%20stock%20STI%20engine%20warns%20when%20it%20is%20pushed%20past%20its%20ring%20lands%20%28a%20fitted%20limit%2C%20marked%20as%20one%29.%0A-%20%22Correct%20VE%20from%20logs%22%20now%20really%20reads%20the%20engine%20stand%27s%20log.%0A%0A%2A%2AThe%20base%20map%20guide%2C%20lessons%20and%20Career%2A%2A%0A-%20Changing%20boost%20or%20a%20part%20in%20the%20middle%20of%20the%20guide%20no%20longer%20drops%20the%20player%20out%20of%20it%2C%20and%20it%20adds%20a%20step%20for%20bigger%20injectors%20when%20the%20build%20needs%20them.%0A-%20The%20tutorial%2C%20Learn%20articles%20and%20customers%27%20complaints%20match%20what%20the%20game%20shows%20today.%0A%0A%2A%2ASaves%2A%2A%0A-%20A%20damaged%20save%20no%20longer%20locks%20a%20player%20out%20of%20the%20game%3A%20it%20is%20set%20aside%2C%20with%20a%20way%20to%20start%20fresh.%0A-%20Slow%20work%20from%20SANDBOX%20can%20no%20longer%20land%20on%20a%20customer%27s%20car%2C%20and%20taking%20a%20job%20can%20no%20longer%20undo%20a%20purchase.%0A%0ASaves%20from%20v1.13.0%20and%20from%20the%20open%20garage%20PRs%20load%20unchanged.%20The%20fingerprint%20moves%20in%20%60simulateSweep%60%20only%2C%20and%20only%20in%20tuning%20scores%20and%20their%20labels%2C%20for%20the%20fixes%20made%20on%20December%2028.%20The%20earlier%20audit%20commit%20moved%20boost%20at%20the%20surge%20line.%0A%0A%2A%2ATested%20at%201ebe8dc6.%2A%2A%20Full%20CI%20passed%20on%20this%20commit%2C%20Node%2020%20and%2022.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-7-audit-fixes?expand=1

Tested at `1ebe8dc6`

````markdown
**Merge order:** 8 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Seven auditors and reviewers went through the whole game as a pro tuner, a beginner, a physicist, a UI tester and a developer. This fixes what they could reproduce. Each fix has a test, and the exceptions are named in the commits.

**Tuning**
- Before: on a turbo VQ37VHR, TUNE could ask for -5° at 3200 RPM where the engine safely takes about 11°, and following every mark could still leave the score stuck at 70. After: it marks 9 to 11°, and following the marks ends clean.
- Before: a melting-lean pull on a non-turbo engine scored 90. After: 55. Silencing knock control can no longer score better than hearing it.
- Stock turbo engines hold their mixture at altitude. They ran up to 4% lean at 1600 m.
- Boost stops at the surge line, dead sensors are named with one fix each, and the log no longer blames a good wideband, a cold nitrous bottle or the VE table for something else.
- A stock STI engine warns when it is pushed past its ring lands (a fitted limit, marked as one).
- "Correct VE from logs" now really reads the engine stand's log.

**The base map guide, lessons and Career**
- Changing boost or a part in the middle of the guide no longer drops the player out of it, and it adds a step for bigger injectors when the build needs them.
- The tutorial, Learn articles and customers' complaints match what the game shows today.

**Saves**
- A damaged save no longer locks a player out of the game: it is set aside, with a way to start fresh.
- Slow work from SANDBOX can no longer land on a customer's car, and taking a job can no longer undo a purchase.

Saves from v1.13.0 and from the open garage PRs load unchanged. The fingerprint moves in `simulateSweep` only, and only in tuning scores and their labels, for the fixes made on December 28. The earlier audit commit moved boost at the surge line.

**Tested at 1ebe8dc6.** Full CI passed on this commit, Node 20 and 22.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````


---

## 9. Faster start, smaller downloads, and a phone shop that stays up

[Open this PR](https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-8-fast-phone?expand=1&title=Faster%20start%2C%20smaller%20downloads%2C%20and%20a%20phone%20shop%20that%20stays%20up&body=%2A%2AMerge%20order%3A%2A%2A%209%20of%209.%20Use%20%22Create%20a%20merge%20commit%22%2C%20not%20squash%3A%20these%20branches%20share%20history%2C%20and%20squashing%20brings%20conflicts%20back.%0A%0AMerge%20this%20last.%0A%0ABefore%3A%20the%20start%20screen%20waited%20for%202.09%20MB%20of%20script.%20On%20a%20phone%20the%203D%20shop%20used%20up%20to%20274%20MB%20of%20graphics%20memory%2C%20and%20one%20failed%20build%20switched%20the%203D%20off%20for%20good.%0A%0AAfter%3A%0A%0A%7C%20%7C%20Before%20%7C%20After%20%7C%0A%7C---%7C---%7C---%7C%0A%7C%20Script%20and%20styles%20the%20start%20screen%20needs%20%7C%202.09%20MB%20%7C%200.26%20MB%20%7C%0A%7C%20Shop%20model%20and%20light%2C%20phone%20download%20%7C%203.96%20MB%20%7C%202.2%20MB%20%7C%0A%7C%20Phone%20graphics%20memory%2C%20heaviest%20screen%20%7C%20274%20MB%20%7C%20112%20MB%20%7C%0A%7C%20Draw%20calls%20in%208%20s%20with%20the%20dyno%20idle%20%7C%204%2C440%20%7C%200%20%7C%0A%0AThen%2C%20from%20the%20December%2028%20audit%3A%0A-%20%2A%2AThe%20phone%20keeps%20the%203D%20shop%2A%2A%20when%20TUNE%20is%20open%20while%20it%20loads%2C%20when%20the%20player%20switches%20apps%2C%20and%20after%20one%20bad%20evening.%20It%20used%20to%20drop%20to%20the%20flat%20list.%0A-%20%2A%2AThe%20build%20bench%20no%20longer%20leaks%3A%2A%2A%20every%20change%20left%20about%203%20MB%20of%20old%20engine%20behind%20on%20the%20graphics%20card.%20Now%20nothing%20is%20left.%0A-%20%2A%2AThe%20crates%2C%20cardboard%20boxes%20and%20desk%20lamp%20have%20their%20baked%20light%20back.%2A%2A%0A-%20The%20shop%20hands%20its%20picture%20memory%20back%20while%20the%20phone%20shows%20the%20dyno%2C%20the%20bench%20or%20the%20stand.%0A-%20%22Show%20the%203D%20shop%22%20says%20why%20when%20it%20can%27t.%0A%0ANo%20simulation%20code%20changes%2C%20so%20the%20fingerprint%20does%20not%20move.%0A%0AThe%20memory%20figures%20were%20counted%20in%20Safari%27s%20engine%20on%20Linux%20before%20the%20last%20fixes%2C%20not%20on%20a%20real%20iPhone.%0A%0A%2A%2ATested%20at%20dd8bb568.%2A%2A%20Full%20CI%20passed%20on%20this%20commit%2C%20Node%2020%20and%2022.%0A%0A%F0%9F%A4%96%20Generated%20with%20%5BClaude%20Code%5D%28https%3A%2F%2Fclaude.com%2Fclaude-code%29)

Plain link: https://github.com/DNiev/ecu-lab/compare/main...CaribouTuning:ecu-lab-edits-by-Caribou-:claude/pr-8-fast-phone?expand=1

Tested at `dd8bb568`

````markdown
**Merge order:** 9 of 9. Use "Create a merge commit", not squash: these branches share history, and squashing brings conflicts back.

Merge this last.

Before: the start screen waited for 2.09 MB of script. On a phone the 3D shop used up to 274 MB of graphics memory, and one failed build switched the 3D off for good.

After:

| | Before | After |
|---|---|---|
| Script and styles the start screen needs | 2.09 MB | 0.26 MB |
| Shop model and light, phone download | 3.96 MB | 2.2 MB |
| Phone graphics memory, heaviest screen | 274 MB | 112 MB |
| Draw calls in 8 s with the dyno idle | 4,440 | 0 |

Then, from the December 28 audit:
- **The phone keeps the 3D shop** when TUNE is open while it loads, when the player switches apps, and after one bad evening. It used to drop to the flat list.
- **The build bench no longer leaks:** every change left about 3 MB of old engine behind on the graphics card. Now nothing is left.
- **The crates, cardboard boxes and desk lamp have their baked light back.**
- The shop hands its picture memory back while the phone shows the dyno, the bench or the stand.
- "Show the 3D shop" says why when it can't.

No simulation code changes, so the fingerprint does not move.

The memory figures were counted in Safari's engine on Linux before the last fixes, not on a real iPhone.

**Tested at dd8bb568.** Full CI passed on this commit, Node 20 and 22.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
````
