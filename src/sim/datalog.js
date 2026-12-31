/**
 * A LOG AS THE VIEWER READS IT: rows on one axis, the channels they carry and the moments
 * worth jumping to, whether the rows came from a dyno pull, the engine stand or a file.
 *
 * A dyno pull is worked out speed by speed, so its log runs along RPM and has no time in it.
 * The engine stand's runs along seconds.
 */

import { COEFF } from './coefficients.js';
import { LOG_CHANNELS } from './ecu/liveEcu.js';
import { operatingRowOf } from './veLearn.js';

/** @typedef {'engine'|'air'|'fuel'|'spark'|'other'} ChannelGroup */

/**
 * @typedef {object} Channel
 * @property {string} id the row's field
 * @property {string} label
 * @property {string} unit
 * @property {ChannelGroup} group
 * @property {string} [target] another channel to draw behind it: what the ECU asked for
 */

/**
 * @typedef {object} LogEvent
 * @property {'knock'|'lean'|'protection'|'cut'|'misfire'|string} kind
 * @property {string} label
 * @property {number} from on the log's axis
 * @property {number} to
 * @property {'danger'|'warn'|'violet'|'quiet'} tone `quiet`: ordinary running worth finding, not a problem
 */

/**
 * @typedef {object} Datalog
 * @property {string} name
 * @property {'t'|'rpm'} x the rows' axis
 * @property {any[]} rows in ascending order along `x`
 * @property {Channel[]} channels
 * @property {LogEvent[]} events
 */

/** Worked out from a row, not recorded: how far the wideband was from the mixture asked for. */
export const FUEL_ERROR = { id: 'fuelErr', label: 'Fuel error (wideband against target)', unit: '%' };

/** What a pull point holds beside the live log's channels, under the live log's names where it has one. */
const PULL_CHANNELS = [
  { id: 'hp', label: 'Power at the wheels', unit: 'hp' },
  { id: 'torqueLbft', label: 'Torque', unit: 'lb-ft' },
  { id: 'veTrue', label: 'VE (measured)', unit: '%' },
  { id: 'timingAsked', label: 'Spark (table)', unit: '°' },
  { id: 'mafGps', label: 'Airflow', unit: 'g/s' },
  { id: 'peakBar', label: 'Peak cylinder pressure', unit: 'bar' },
];

const GROUPS = /** @type {[ChannelGroup, RegExp][]} */ ([
  // Knock first: "Knock learn" is spark, whatever else its name holds.
  ['spark', /knock|spark|timing|advance|high-det|misfire|^cyl(inder)? ?\d/i],
  ['fuel', /lambda|afr|trim|stft|ltft|fuel|inject|pulse|duty cycle|enrich|dead time|film|port kit|rail|pump|Δp|equivalence/i],
  ['air', /map|maf|boost|wastegate|airflow|throttle|pedal|tps|cam|valve|vvel|ve \(|turbo|blower|load|nitrous|bottle|pressure ratio/i],
  ['engine', /rpm|torque|power|egt|coolant|oil|iat|battery|idle|speed/i],
]);

/** Which family a channel belongs to, by its name, so one added to the logger needs no entry here. */
export const groupOf = (/** @type {{id: string, label: string}} */ c) => (GROUPS.find(([, re]) => re.test(c.label) || re.test(c.id))?.[0] ?? 'other');

/** What the ECU asked for, drawn behind what it got. */
const TARGETS = { sLambda: 'lambdaTarget', lambda: 'lambdaTarget', boost: 'boostTarget', camIn: 'camInTarget', vvel: 'vvelTarget', hpRail: 'hpTarget', timing: 'timingAsked' };

/**
 * The channels these rows carry. A channel no row holds a number for is left out.
 * @param {any[]} rows
 * @param {{id: string, label: string, unit: string}[]} known
 * @param {string} axis
 * @returns {Channel[]}
 */
function channelsIn(rows, known, axis) {
  const has = (/** @type {string} */ id) => rows.some((r) => Number.isFinite(r[id]));
  const present = known.filter((c) => c.id !== axis && has(c.id));
  const ids = new Set(present.map((c) => c.id));
  return present.map((c) => {
    const target = /** @type {any} */ (TARGETS)[c.id];
    return { id: c.id, label: c.label, unit: c.unit, group: groupOf(c), ...(target && ids.has(target) ? { target } : {}) };
  });
}

/**
 * Channels a row carries for each cylinder that the logger's own list does not name: the knock
 * control's retard and its signal, `kr3` and `kv3` for cylinder 3.
 * @param {any} row
 * @param {{id: string}[]} known
 */
function cylinderChannelsOf(row, known) {
  const named = new Set(known.map((c) => c.id));
  return Object.keys(row ?? {}).flatMap((id) => {
    const m = /^k([rv])(\d+)$/.exec(id);
    if (!m || named.has(id)) return [];
    return [{ id, label: `${m[1] === 'r' ? 'Knock retard' : 'Knock signal'}, cyl ${m[2]}`, unit: m[1] === 'r' ? '°' : 'V' }];
  }).sort((a, b) => a.id.slice(0, 2).localeCompare(b.id.slice(0, 2)) || Number(a.id.slice(2)) - Number(b.id.slice(2)));
}

/**
 * Runs of rows where something held, as events. Two runs closer than `gap` are one.
 * @param {any[]} rows @param {string} x
 * @param {(r: any, i: number) => boolean} on
 * @param {number} gap in the axis's unit
 * @returns {{from: number, to: number, rows: any[]}[]}
 */
function runsOf(rows, x, on, gap) {
  const out = [];
  let cur = null;
  rows.forEach((r, i) => {
    if (!on(r, i)) return;
    if (cur && r[x] - cur.to <= gap) { cur.to = r[x]; cur.rows.push(r); } else { cur = { from: r[x], to: r[x], rows: [r] }; out.push(cur); }
  });
  return out;
}

/**
 * The moments a tuner would jump to in a log along time.
 *
 * Lean is judged under load only, and not where the ECU had cut fuel: a cut cylinder passes
 * plain air, which any wideband reads as lean.
 *
 * @param {any[]} rows with `fuelErr`, in time order
 * @returns {LogEvent[]}
 */
export function logEvents(rows) {
  const gap = COEFF.LOG_EVENT_GAP_S;
  const peak = (run, id) => run.rows.reduce((m, r) => Math.max(m, r[id] ?? 0), 0);
  const running = (r) => r.running !== false;
  const recentCut = (i) => { for (let k = i; k >= 0 && rows[i].t - rows[k].t <= gap; k -= 1) if ((rows[k].cut ?? 0) > 0) return true; return false; };
  /** @type {LogEvent[]} */
  const out = [];
  for (const r of runsOf(rows, 't', (r) => running(r) && (r.knockRetard ?? 0) > 0, gap)) {
    out.push({ kind: 'knock', label: `Knock control pulled ${peak(r, 'knockRetard').toFixed(1)}°`, from: r.from, to: r.to, tone: 'danger' });
  }
  for (const r of runsOf(rows, 't', (r, i) => running(r) && (r.sMap ?? 0) >= COEFF.LOG_LEAN_MIN_KPA && (r.fuelErr ?? 0) >= COEFF.LOG_LEAN_PCT && !recentCut(i), gap)) {
    out.push({ kind: 'lean', label: `Lean under load, ${peak(r, 'fuelErr').toFixed(0)}% off target`, from: r.from, to: r.to, tone: 'danger' });
  }
  const named = new Set(rows.flatMap((r) => r.protect ?? []));
  for (const name of named) {
    for (const r of runsOf(rows, 't', (x) => (x.protect ?? []).includes(name), gap)) out.push({ kind: 'protection', label: `Protection: ${name}`, from: r.from, to: r.to, tone: 'warn' });
  }
  // A cut under a named protection is that protection's; on a closed throttle it is the overrun.
  const cut = (r) => running(r) && (r.cut ?? 0) > 0 && !r.protect?.length;
  const lifted = (r) => (r.pedal ?? r.throttle ?? 100) < 3;
  for (const r of runsOf(rows, 't', (r) => cut(r) && lifted(r), gap)) out.push({ kind: 'cut', label: 'Fuel cut on the overrun', from: r.from, to: r.to, tone: 'quiet' });
  for (const r of runsOf(rows, 't', (r) => cut(r) && !lifted(r), gap)) out.push({ kind: 'cut', label: 'Fuel or spark cut', from: r.from, to: r.to, tone: 'warn' });
  for (const r of runsOf(rows, 't', (r) => running(r) && !((r.cut ?? 0) > 0) && (r.misfire ?? 0) > COEFF.LOG_MISFIRE_PCT, gap)) out.push({ kind: 'misfire', label: `Misfire, ${peak(r, 'misfire').toFixed(0)}%`, from: r.from, to: r.to, tone: 'warn' });
  return out.sort((a, b) => a.from - b.from);
}

/**
 * A row read once. The stand's log is written to 20 times a second and never rewritten, so only
 * the newest row is worked out each time, not the whole minute.
 * @type {WeakMap<object, any>}
 */
const readRows = new WeakMap();

/**
 * The engine stand's log. The fuel error on each row is the wideband against the mixture that
 * was asked for when that exhaust left the cylinder.
 * @param {any[]} rows
 * @param {string} [name]
 * @param {(c: any) => boolean} [fits] whether the engine has what a listed channel measures
 * @returns {Datalog} before the first row, every channel that would be logged but the cylinders' own
 */
export function liveDatalog(rows, name = 'Engine stand', fits = () => true) {
  const listed = LOG_CHANNELS.filter(fits);
  if (!rows.length) return { name, x: 't', rows, channels: listed.filter((c) => c.id !== 't' && !(/** @type {any} */ (c).cyl)).map((c) => ({ id: c.id, label: c.label, unit: c.unit, group: groupOf(c) })), events: [] };
  const out = rows.map((r, i) => {
    const before = readRows.get(r);
    if (before) return before;
    const j = operatingRowOf(rows, i);
    const target = j < 0 ? 0 : rows[j].lambdaTarget;
    const ok = r.running !== false && target > 0 && r.sLambda > 0;
    const read = { ...r, fuelErr: ok ? Number(((r.sLambda / target - 1) * 100).toFixed(1)) : null };
    readRows.set(r, read);
    return read;
  });
  return { name, x: 't', rows: out, channels: channelsIn(out, [...listed, ...cylinderChannelsOf(out.at(-1), LOG_CHANNELS), FUEL_ERROR], 't'), events: logEvents(out) };
}

/**
 * A dyno pull's points, under the live log's channel names.
 * @param {any[]} points
 * @param {LogEvent[]} [events] the pull log's own entries: the viewer never judges a pull again
 * @param {string} [name]
 * @returns {Datalog}
 */
export function pullDatalog(points, events = [], name = 'Dyno pull') {
  const rows = points.map((p) => {
    const lambdaTarget = p.afrCommanded > 0 ? p.afrCommanded / 14.7 : null;
    const sLambda = p.sensedLambda ?? p.lambda;
    return {
      ...p,
      sMap: p.sensedMap ?? p.map, boost: p.boostPsi, sLambda, lambdaTarget,
      fuelErr: lambdaTarget && sLambda > 0 ? Number(((sLambda / lambdaTarget - 1) * 100).toFixed(1)) : null,
      knockRetard: p.knockPull, timingAsked: p.commandedTiming, cut: p.cutPct, nitrous: p.nitrousLbMin, bottle: p.bottlePsi,
      veTrue: p.ve, mafGps: p.maf, peakBar: p.peakPressure, torqueLbft: p.torque,
      // The pull's torque is at the wheels in lb-ft and the stand's is the crank's in Nm: one
      // name must not hold both.
      torque: null, throttle: p.throttle ?? null,
    };
  });
  return { name, x: 'rpm', rows, channels: channelsIn(rows, [...PULL_CHANNELS, ...LOG_CHANNELS, FUEL_ERROR], 'rpm'), events };
}

/** Groups a tuner opens together. The first ones a log carries are shown, up to the viewer's limit. */
export const LOG_PRESETS = Object.freeze([
  { id: 'fuel', label: 'Fuel', channels: ['rpm', 'sMap', 'sLambda', 'fuelErr', 'stft', 'ltft', 'duty', 'pw'] },
  { id: 'knock', label: 'Knock', channels: ['rpm', 'sMap', 'timing', 'knockRetard', 'knockV', 'knockCount', 'iat', 'fuelErr'], also: '^kr\\d+$' },
  { id: 'boost', label: 'Boost', channels: ['rpm', 'throttle', 'boost', 'wgDuty', 'sLambda', 'knockRetard', 'egt', 'hp'] },
  { id: 'transient', label: 'Transients', channels: ['rpm', 'pedal', 'throttle', 'sMap', 'sLambda', 'fuelErr', 'ae', 'filmFactor'] },
]);

/** How many traces fit one stack before each is too thin to read. */
export const MAX_TRACES = 8;

/** What a log may hold in a channel's place: a file has the sensor's reading, not the blade's. */
const STANDS_IN = /** @type {Record<string, string>} */ ({ throttle: 'tps', sMap: 'map', sLambda: 'lambda', boost: 'sMap' });
/** Channels that say nothing in a log where they never leave zero: boost on an engine with no turbo. */
const IDLE_AT_ZERO = new Set(['boost', 'wgDuty', 'ae', 'knockCount']);
/** How many of a preset's own channels are kept before its cylinder-by-cylinder ones. */
const KEPT_BEFORE_CYLINDERS = 4;

/**
 * A preset's channels in this log. Channels logged cylinder by cylinder come after the first
 * few of the preset's own, those that retarded most, in cylinder order: with one cylinder
 * knocking, the trace worth a lane is that one.
 * @param {{channels: string[], also?: string}} preset @param {Datalog} log
 * @returns {string[]}
 */
export function presetChannels(preset, log) {
  const have = new Set(log.channels.map((c) => c.id));
  if (log.rows.length) for (const id of IDLE_AT_ZERO) if (have.has(id) && !log.rows.some((r) => r[id])) have.delete(id);
  const own = [...new Set(preset.channels.flatMap((id) => (have.has(id) ? [id] : have.has(STANDS_IN[id]) ? [STANDS_IN[id]] : [])))];
  if (!preset.also) return own.slice(0, MAX_TRACES);
  const re = new RegExp(preset.also, 'i');
  const most = (/** @type {string} */ id) => log.rows.reduce((m, r) => Math.max(m, r[id] ?? 0), 0);
  const cyl = log.channels.filter((c) => re.test(c.id)).map((c, i) => ({ id: c.id, i, most: most(c.id) })).filter((c) => c.most > 0)
    .sort((a, b) => b.most - a.most).slice(0, MAX_TRACES - KEPT_BEFORE_CYLINDERS).sort((a, b) => a.i - b.i).map((c) => c.id);
  return [...own.slice(0, KEPT_BEFORE_CYLINDERS), ...cyl, ...own.slice(KEPT_BEFORE_CYLINDERS)].slice(0, MAX_TRACES);
}

/**
 * The index of the row nearest a place on the axis (rows ascending).
 * @param {any[]} rows @param {string} x @param {number} at
 */
export function nearestRow(rows, x, at) {
  let lo = 0; let hi = rows.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rows[mid][x] <= at) lo = mid; else hi = mid; }
  return hi > lo && Math.abs(rows[hi][x] - at) < Math.abs(rows[lo][x] - at) ? hi : lo;
}

/**
 * A channel's least, mean and greatest over part of a log.
 *
 * The mean is over time, not over rows, so an imported log with uneven steps is not weighted
 * towards wherever it happened to log fastest.
 * @param {any[]} rows @param {string} x @param {string} id
 * @param {number} from @param {number} to
 * @returns {{min: number, mean: number, max: number}|null}
 */
export function windowStats(rows, x, id, from, to) {
  let min = Infinity; let max = -Infinity; let area = 0; let span = 0; let n = 0; let sum = 0;
  let prev = null;
  for (const r of rows) {
    if (r[x] < from || r[x] > to) continue;
    const v = r[id];
    if (!Number.isFinite(v)) { prev = null; continue; }
    if (v < min) min = v;
    if (v > max) max = v;
    n += 1; sum += v;
    if (prev) { const d = r[x] - prev[x]; area += d * (v + prev[id]) / 2; span += d; }
    prev = r;
  }
  if (!n) return null;
  return { min, max, mean: span > 0 ? area / span : sum / n };
}
