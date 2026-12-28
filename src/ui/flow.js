/** Where to go next: the game's flow, as one step at a time. */

import { unitsFor } from './units.js';

/**
 * Where a step sends the player: build the build bench's computer build:PART that part on it live the run stand's
 * computer dyno the dyno tune:PAGE that page of the laptop's Tune app board the Jobs app (the
 * shop's customers and books) messages Pops's messages, on the laptop ticket the job ticket,
 * open, where the car is handed back
 * @typedef {'build'|`build:${string}`|'live'|'dyno'|'board'|'messages'|'ticket'|`tune:${string}`} Go
 */

/**
 * @typedef {object} FlowFacts
 * @property {'sandbox'|'career'} mode
 * @property {boolean} engineMissing SANDBOX with no engine chosen yet
 * @property {boolean} heard the engine has run on the stand since its hardware last changed
 * @property {boolean} [atDyno] the player is at the dyno: a pull there is the next thing, not
 *   a walk back to the stand to hear it first
 * @property {boolean} pulled there is a pull at all
 * @property {boolean} fresh the last pull is of the setup on the bench now
 * @property {boolean} [changed] the setup differs from the last pull's (false: the pull is the
 *   same setup, only its curves are gone, as after a reload)
 * @property {number} [peakHp] that pull's peak, at the wheels
 * @property {import('./units.js').UnitSystem} [units] the units on screen, for the step's text
 * @property {{page: string, label: string, count: number}[]} attention the pages the fresh
 *   pull's log points at, in the log's order (its first cause first)
 * @property {{tab: string, section: string, label: string}|null} [fix] SANDBOX: the first screen that
 *   log names, a table or a part (components/fixLinks.js firstFix)
 * @property {boolean} [working] CAREER: a car is on the bay
 * @property {number} [unread] CAREER: Pops's unread messages
 * @property {boolean} [newShop] CAREER: no job finished yet, so Pops's first messages are how
 *   the game is explained, and they come before the first job
 * @property {{label: string, measured: string}|null} [short] CAREER: what the ticket asks for that the
 *   fresh pull shows is not met (career/evaluate.js ticketShort)
 * @property {number} [throttle] the throttle the fresh pull was made at, %
 * @property {boolean} [buildJob] CAREER: an engine-building job
 * @property {string|null} [failed] what failed, when the engine has: nothing else can be done
 *   with it until it is rebuilt
 * @property {boolean} [noBoost] SANDBOX: a turbo fitted with no boost target, so it only
 *   restricts the exhaust (state/safeBaseMap.js turboWithoutBoost)
 * @property {boolean} [startTune] SANDBOX: an engine just built, its way into the tune not chosen
 * @property {boolean} [guideWaits] SANDBOX: following the guide, its steps for the changed build not worked out yet
 *   yet (a safe base map, the guide or the advice: components/TuneStart.jsx). A tuner makes it
 *   safe before starting it and pulling it.
 * @property {{n: number, of: number, title: string, go: string, checkable: boolean, finished?: boolean}|null} [guide]
 *   SANDBOX: the base map guide's step now (state/tuneStart.js), while the player follows it
 * @property {boolean} [running] a pull is being made: its log is not up yet, so nothing it
 *   found can be said (the result is banked as the sweep starts, its log shown as it ends)
 */

/**
 * @typedef {object} Step
 * @property {string} id what the step is, for tests and keys
 * @property {string} text what to do, in a sentence
 * @property {string} label the button that does it: where it goes
 * @property {Go} go
 */

/**
 * The step the player is on.
 * @param {FlowFacts} f
 * @returns {Step}
 */
export function nextStep(f) {
  // A failed engine comes before everything: it will not run, pull or be tuned until it is rebuilt.
  if (f.failed && !f.engineMissing && (f.mode !== 'career' || f.working)) {
    return { id: 'rebuild', text: `The engine has failed: ${f.failed}. Rebuild it on the stand before anything else.`, label: 'Engine stand', go: 'live' };
  }
  // Mid-pull the log is not up: "a clean pull" then was said of a pull whose findings had not shown yet.
  if (f.running && !f.engineMissing) return { id: 'pulling', text: 'The pull is running. Its log comes up when it finishes.', label: 'Dyno', go: 'dyno' };
  if (f.mode === 'career') {
    if (!f.working) {
      const many = (f.unread ?? 0) > 1;
      if (f.unread && f.newShop) return { id: 'read', text: `Pops sent you ${many ? `${f.unread} messages` : 'a message'}: how the shop works. Read ${many ? 'them' : 'it'} before the first job.`, label: 'Messages', go: 'messages' };
      return { id: 'take', text: `No car on the bay. Take a customer's car in the Jobs app.${f.unread ? ` Pops sent you ${many ? `${f.unread} messages` : 'a message'} too.` : ''}`, label: 'Jobs', go: 'board' };
    }
    if (f.buildJob && !f.pulled) return { id: 'build-job', text: 'An engine-building job: build it to the ticket on the build bench.', label: 'Build bench', go: 'build' };
    if (!f.fresh) {
      return { id: 'pull', text: !f.pulled ? 'Strap it on the dyno and run a pull: the log says what is wrong.' : f.changed === false ? 'Run the pull again to bring its curves and log back up.' : 'You changed the car since the last pull. Pull it again to see what it did.', label: 'Dyno', go: 'dyno' };
    }
    if (f.attention.length) return fixStep(f.attention[0]);
    if (f.short) {
      return { id: 'ticket-short', text: unitsFor(f.units ?? 'imperial').powerText(`A clean pull, but the ticket is not met yet. ${f.short.label} (${f.short.measured}).`), label: 'Ticket', go: 'ticket' };
    }
    // The customer's car is judged at full throttle: a clean light pull says nothing about that.
    if ((f.throttle ?? 100) < 100) {
      return { id: 'full-pull', text: `A clean pull at ${f.throttle}% throttle. Before you hand the car back, a full-throttle pull has to be clean on this tune too.`, label: 'Dyno', go: 'dyno' };
    }
    return { id: 'hand-back', text: 'A clean pull. Check it against the ticket, then hand the car back.', label: 'Ticket', go: 'ticket' };
  }

  if (f.engineMissing) return { id: 'choose', text: 'No engine yet. Choose one on the build bench, or build your own.', label: 'Build bench', go: 'build' };
  if (f.startTune && !f.fresh) return { id: 'start-tune', text: 'New build: start its tune. Load a safe base map, build it with the guide, or tune it yourself.', label: 'Start the tune', go: 'tune:airflow' };
  // A part changed mid-guide: its steps for the new build are worked out when TUNE opens.
  if (f.guideWaits && !f.fresh) return { id: 'start-tune', text: 'The build has changed, so the base map guide has new steps for it. Go on with them in TUNE before you run it.', label: 'Open the guide', go: 'tune:airflow' };
  // Following the guide: its step is the step, until it reaches the pulls the log then leads.
  if (f.guide?.checkable && !f.guide.finished) {
    const g = f.guide;
    return { id: 'guide', text: `Base map guide, step ${g.n} of ${g.of}: ${g.title}.`, label: g.go === 'dyno' ? 'Dyno' : g.go.startsWith('build') ? 'Build bench' : 'Open it', go: g.go === 'dyno' ? 'dyno' : g.go.startsWith('build') ? /** @type {Go} */ (g.go) : `tune:${g.go}` };
  }
  // Past the steps the game checks, the guide's pulls go on: the bar keeps naming its step, so it
  // never seems to have dropped the guide (it once jumped from "step 4 of 7" to "Start it on the
  // stand", then to "a clean pull: build more" with the boost steps still to do).
  const g = f.guide && !f.guide.checkable && !f.guide.finished ? f.guide : null;
  const inGuide = g ? `Base map guide, step ${g.n} of ${g.of}: ${g.title}. ` : '';
  // A turbo with no boost target makes less than the engine did without it: nothing on the
  // stand or the dyno says anything about it until it has one.
  if (f.noBoost) return { id: 'boost', text: 'The turbo has no boost target, so it only restricts the exhaust. Set one on TUNE → BOOST.', label: 'Boost target', go: 'tune:boost' };
  if (!f.heard && !f.fresh && !f.atDyno) return { id: 'hear', text: `${inGuide}${g ? 'First start' : 'Start'} it on the stand and listen to it.`, label: 'Run it', go: 'live' };
  if (!f.fresh) return { id: 'pull', text: `${inGuide}${!f.pulled ? 'Put it on the dyno and run a pull.' : f.changed === false ? 'Run the pull again to bring its curves and log back up.' : 'It has changed since the last pull. Pull it again to see what that did.'}`, label: 'Dyno', go: 'dyno' };
  // A part is the log's first fix: said as such, not as whatever table it mentions after it. A part
  // that only holds the power back does not stand in the way of the guide's next step.
  if (f.fix?.tab === 'build' && (f.attention.length || !g)) {
    return { id: 'fix', text: `The pull log's first fix is a part, on ${f.fix.label}. Read it, then change it on the build bench.`, label: 'Build bench', go: `build:${f.fix.section}` };
  }
  if (f.attention.length) return fixStep(f.attention[0]);
  // A clean pull with a guide step still open after it (its boost steps, the last one too): that
  // step, on its page.
  if (g) {
    return { id: 'guide', text: f.fix ? inGuide.trim() : `A clean pull${f.peakHp ? `, ${unitsFor(f.units ?? 'imperial').fmtWheel(f.peakHp)}` : ''}. ${inGuide.trim()}`, label: g.go === 'dyno' ? 'Dyno' : 'Open it', go: g.go === 'dyno' ? 'dyno' : `tune:${g.go}` };
  }
  return {
    id: 'more',
    text: `${f.guide?.finished ? 'The base map is finished. ' : ''}A clean pull${f.peakHp ? `, ${unitsFor(f.units ?? 'imperial').fmtWheel(f.peakHp)}` : ''}. Build more into it on the bench, or tune for more in TUNE.`,
    label: 'Build bench',
    go: 'build',
  };
}

/**
 * The fix the log asks for: its page on the laptop.
 * @param {{page: string, label: string, count: number}} a
 * @returns {Step}
 */
function fixStep(a) {
  return {
    id: 'fix',
    text: `The pull log has ${a.count === 1 ? 'an entry' : `${a.count} entries`} for ${a.label}. Read it, then fix it in TUNE.`,
    label: a.label,
    go: `tune:${a.page}`,
  };
}

/**
 * Which of the shop floor's places a step is at: its marker is the one lit.
 * @param {Go} go
 * @returns {'build'|'stand'|'dyno'|'laptop'}
 */
export function spotOf(go) {
  if (go.startsWith('build')) return 'build';
  if (go === 'live') return 'stand';
  if (go === 'dyno' || go === 'ticket') return 'dyno';
  return 'laptop';
}
