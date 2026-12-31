/**
 * A LOG FROM A REAL CAR: the CSV files logging tools export, read into the viewer's rows.
 *
 * No two tools write the same file. Some put several lines of vehicle details above the header,
 * some a row of units under it; European exports use semicolons and decimal commas; times are
 * seconds, milliseconds or a clock. This reads the shape of the file rather than a tool's
 * format, guesses which column is which from its name, and leaves the guess for the player to
 * correct. It invents nothing: a column it cannot place keeps its own name, and a cell it
 * cannot read is empty.
 */

import { BARO_KPA, GASOLINE_STOICH, KELVIN_OFFSET, NM_PER_LBFT, PSI_TO_KPA } from './constants.js';
import { LOG_CHANNELS } from './ecu/liveEcu.js';
import { FUEL_ERROR, groupOf, logEvents } from './datalog.js';

/** The most rows kept; a longer file is thinned evenly, so an hour's log still opens on a phone. */
const MAX_ROWS = 20000;

/**
 * @typedef {object} CsvTable
 * @property {string[]} header the columns' names as written
 * @property {string[]} units each column's unit, from its name or a row of units; '' if none
 * @property {(number|null)[][]} rows
 * @property {number} thinned one row kept in this many (1 = every row)
 */

/** One line split at the delimiter, quotes honoured. @param {string} line @param {string} d */
function splitLine(line, d) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * A cell as a number: a decimal comma, a clock (h:mm:ss.s, in seconds), on/off; else null.
 * @param {string} text @param {boolean} comma the file writes decimals with a comma
 */
export function readCell(text, comma = false) {
  // A date before the clock is dropped: the log runs on its own time.
  let s = text.trim().replace(/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.]\d{1,2}[/.]\d{4})[ T](?=\d{1,2}:)/, '').replace(/(:\d{1,2}(?:\.\d+)?)Z$/, '$1');
  if (!s) return null;
  const clock = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/.exec(s);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3].replace(',', '.'));
  if (/^(on|true|yes)$/i.test(s)) return 1;
  if (/^(off|false|no)$/i.test(s)) return 0;
  if (comma) s = s.replace(',', '.');
  else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  // A unit after the figure ("14.7 psi") is dropped.
  const m = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(?=\s|%|°|$)/i.exec(s);
  return m ? Number(m[0]) : null;
}

/** "Engine RPM (rpm)", "MAP [kPa]", "map_kpa" split into the name and the unit. */
function nameAndUnit(text) {
  const m = /^(.*?)\s*[([]([^)\]]*)[)\]]\s*$/.exec(text);
  if (m && m[1]) return { name: m[1], unit: m[2].trim() };
  const tail = /^(.+)_(kpa|psi|bar|mbar|inhg|pct|deg|gps|ms|hp|lbft|c|f|v)$/i.exec(text);
  return tail ? { name: tail[1], unit: { pct: '%', deg: '°', gps: 'g/s', lbft: 'lb-ft' }[tail[2].toLowerCase()] ?? tail[2] } : { name: text, unit: '' };
}

/** What to say of a file written with commas for both jobs: its columns cannot be told apart. */
const BOTH_COMMAS = 'The numbers in this file are written with decimal commas and separated by commas too, so its columns cannot be told apart. Export it again with a point as the decimal separator, or with semicolons between columns.';

/**
 * A CSV file as a table of numbers, or why it could not be read.
 * @param {string} text
 * @returns {{table: CsvTable}|{error: string}}
 */
export function parseLogCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).filter((l) => l.trim());
  if (lines.length < 3) return { error: 'This file has fewer than three lines, so there is no log in it.' };
  const sample = lines.slice(0, 60);
  // The delimiter that splits the most lines into the same, largest number of columns. Tabs and
  // semicolons are tried first, and win if they split half the lines: where every value has a
  // decimal comma, commas split the rows into one column more.
  let best = { d: ',', width: 0, score: 0 };
  for (const d of ['\t', ';', ',']) {
    const counts = new Map();
    for (const l of sample) { const n = splitLine(l, d).length; if (n > 1) counts.set(n, (counts.get(n) ?? 0) + 1); }
    let lines2 = 0;
    for (const [width, lined] of counts) if (lined * width > best.score) { best = { d, width, score: lined * width }; lines2 = lined; }
    if (lines2 >= sample.length / 2) break;
  }
  if (best.width < 2) return { error: 'No columns found. The log must be a text file with its values separated by commas, semicolons or tabs.' };
  const comma = best.d !== ',' && sample.some((l) => splitLine(l, best.d).some((c) => /^[+-]?\d+,\d+$/.test(c)));
  // Lines of another width (vehicle details, a section's title) are not part of the table.
  const cells = lines.map((l) => splitLine(l, best.d)).filter((r) => r.length >= best.width - 1);
  const numeric = (/** @type {string[]} */ row) => row.filter((c) => readCell(c, comma) != null).length;
  // The header is the line of names above the first run of data: the first line
  // with hardly a number in it whose data starts within the next two lines.
  const isData = (/** @type {string[]|undefined} */ r) => !!r && numeric(r) >= Math.max(1, r.filter((c) => c).length / 2);
  const isNames = (/** @type {string[]|undefined} */ r) => !!r && numeric(r) <= Math.floor(r.length / 4);
  let h = -1;
  for (let i = 0; i < Math.min(cells.length - 1, 200) && h < 0; i += 1) {
    if (!isNames(cells[i])) continue;
    if (isData(cells[i + 1]) || (isNames(cells[i + 1]) && isData(cells[i + 2]))) h = i;
  }
  // Names split into fewer columns than the numbers under them: each number was split in two.
  if (best.d === ',') {
    const all = sample.map((l) => splitLine(l, ','));
    const at = all.findIndex((r, i) => r.length > 1 && isNames(r) && isData(all[i + 1]) && all[i + 1].length > r.length + 1 && all[i + 1].length <= r.length * 2);
    if (at >= 0 && (h < 0 || cells[h].length >= best.width - 1)) return { error: BOTH_COMMAS };
  }
  if (h < 0) return { error: 'No header found: the log needs a line naming its columns above the numbers.' };
  const named = cells[h].map(nameAndUnit);
  let first = h + 1;
  let units = named.map((n) => n.unit);
  if (!isData(cells[first])) { units = named.map((n, i) => (cells[first][i] ?? '').replace(/[()[\]]/g, '') || n.unit); first += 1; }
  const body = cells.slice(first).filter((r) => numeric(r) > 0);
  if (body.length < 2) return { error: 'The columns are named, but there are no rows of numbers under them.' };
  const thinned = Math.ceil(body.length / MAX_ROWS);
  const header = named.map((n, i) => n.name || `Column ${i + 1}`);
  const rows = body.filter((_, i) => i % thinned === 0).map((r) => header.map((_, c) => readCell(r[c] ?? '', comma)));
  return { table: { header, units, rows, thinned } };
}

/**
 * What each channel is called in the wild, tried in order: the first column to match takes it.
 * Lambda channels accept air-fuel ratios (told apart by unit or size).
 */
const ALIASES = /** @type {[string, RegExp][]} */ ([
  ['t', /^(time|offset|elapsed|timestamp|sec(ond)?s?|ms|msec)\b|time ?stamp|^t$/i],
  ['rpm', /\brpm\b|engine ?speed|^n(mot)?$/i],
  ['lambdaTarget', /(command|target|desired|demand|cmd|request).*(lambda|afr|a\/f|eq|mixture|air.?fuel)|\bcomm\b.*fuel|(lambda|afr|a\/f|eq|air.?fuel).*(command|target|desired|demand|cmd|request)/i],
  ['stft', /stft|short.?term|a\/f correction|af correction|fuel correction #?1/i],
  ['ltft', /ltft|long.?term|a\/f learning|af learning/i],
  ['sLambda', /wideband|lambda|\bafr\b|a\/?f (sens|ratio)|air.?fuel|\baf ratio|\bafr?1\b/i],
  ['boostTarget', /(target|desired|request|command).*boost|boost.*(target|desired|request|command)/i],
  ['wgDuty', /waste ?gate|\bwgdc\b|boost.*duty/i],
  // "TD Boost Error" is a difference, not the boost.
  ['boost', /^(?!.*error).*\bboost\b|manifold.*(relative|gauge)/i],
  ['sMap', /\bmap\b|manifold.*press|intake.*press/i],
  ['mafV', /(maf|mass ?air ?flow|air ?flow).*volt|maf \(?v\)?$/i],
  ['mafGps', /\bmaf\b|mass ?air ?flow|air ?flow/i],
  ['pedal', /pedal|accel.*pos|\bapp\b/i],
  ['tps', /\btps\b|throttle/i],
  ['knockRetard', /knock.*(ret|corr|pull)|(feedback|fine).*knock|\bkr\b|retard/i],
  ['knockV', /knock.*(volt|level|signal|sensor|noise|\bv\b)|^knock$/i],
  // The spark that ran, not the table's or the target's.
  ['timing', /^(?!.*(command|target|desired|table|base|mbt|knock)).*(timing|spark|ignition|\bign\b|advance)/i],
  ['timingAsked', /(command|target|desired|table|base).*(timing|spark|ignition|\bign\b|advance)|(timing|spark|ignition|\bign\b|advance).*(command|target|desired|table|base)/i],
  ['duty', /inj.*(duty|dc|%)|\bidc\b|duty ?cycle/i],
  ['pw', /inj.*(pulse|pw|ms|width|time)|pulse ?width|\bipw\b/i],
  ['bfs', /base fuel sch|\bbfs\b/i],
  ['egt', /\begt\b|exhaust.*temp/i],
  ['iat', /\biat\b|intake.*temp|air.*temp|charge.*temp/i],
  ['ect', /\bect\b|coolant|water.*temp/i],
  ['oil', /oil.*press/i],
  ['volts', /batt|\bvolt(s|age)?\b/i],
  ['camIn', /(intake|vvt|vtc).*(cam|angle|advance|phase)/i],
  ['hp', /\b(w?hp|horse ?power)\b|^power$/i],
  ['torqueLbft', /\btorque\b/i],
]);

const EXTRA = [
  { id: 'mafV', label: 'MAF voltage', unit: 'V' }, { id: 'mafGps', label: 'Airflow', unit: 'g/s' },
  { id: 'timingAsked', label: 'Spark (table)', unit: '°' }, { id: 'hp', label: 'Power', unit: 'hp' }, { id: 'torqueLbft', label: 'Torque', unit: 'lb-ft' },
];

/** Every channel a column can be given to, with the unit the rows hold it in. */
export const IMPORT_CHANNELS = [...LOG_CHANNELS, ...EXTRA.filter((x) => !LOG_CHANNELS.some((c) => c.id === x.id))];

/**
 * The first guess at which column is which: a column's index to a channel's id. A log this
 * program wrote is matched name for name; its "MAP" is the manifold's own pressure and "MAP
 * (read)" the sensor's, where any other tool's "MAP" is the sensor's.
 * @param {CsvTable} table
 * @returns {Record<number, string>}
 */
export function guessColumns(table) {
  /** @type {Record<number, string>} */
  const map = {};
  const taken = new Set();
  const give = (/** @type {number} */ i, /** @type {string} */ id) => { map[i] = id; taken.add(id); };
  if (table.header.includes('MAP (read)')) table.header.forEach((name, i) => {
    const own = IMPORT_CHANNELS.find((c) => c.label.toLowerCase() === name.toLowerCase());
    if (own && !taken.has(own.id)) give(i, own.id);
  });
  for (const [id, re] of ALIASES) {
    if (taken.has(id)) continue;
    const i = table.header.findIndex((name, k) => map[k] === undefined && re.test(name.replace(/_/g, ' ')) && table.rows.some((r) => r[k] != null));
    if (i >= 0) give(i, id);
  }
  return map;
}

const medianOf = (/** @type {number[]} */ v) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };

/**
 * The conversion a mapped column needs to the unit its channel is held in, and what it was
 * taken to be, so the player can see what was assumed.
 * @param {string} id @param {string} unit as written @param {number[]} values
 * @returns {{to: (v: number) => number, note: string}}
 */
export function conversionFor(id, unit, values) {
  const u = unit.toLowerCase().replace(/[\s.]/g, '');
  const mid = medianOf(values);
  const as = (/** @type {(v: number) => number} */ to, /** @type {string} */ note) => ({ to, note });
  if (id === 't') {
    const steps = values.slice(1, 200).map((v, i) => v - values[i]).filter((d) => d > 0);
    // A logger does not wait 5 s between rows: steps that size are milliseconds.
    if (/^(ms|msec|millis)/.test(u) || (!/^s/.test(u) && medianOf(steps) >= 5)) return as((v) => v / 1000, 'milliseconds');
    return as((v) => v, 'seconds');
  }
  if (id === 'sLambda' || id === 'lambdaTarget' || id === 'lambda') {
    if (/afr|:1|a\/f/.test(u) || mid > 4) return as((v) => v / GASOLINE_STOICH, `air-fuel ratio, on the petrol scale (${GASOLINE_STOICH} is lambda 1)`);
    if (/eq|phi/.test(u)) return as((v) => (v > 0 ? 1 / v : 0), 'equivalence ratio');
    return as((v) => v, 'lambda');
  }
  if (id === 'sMap' || id === 'map') {
    if (/psi/.test(u)) return as((v) => v * PSI_TO_KPA, 'psi absolute');
    if (/^inhg/.test(u)) return as((v) => v * 3.38639, 'inches of mercury');
    if (/^m?bar/.test(u)) return u.startsWith('mbar') ? as((v) => v / 10, 'millibar') : as((v) => v * 100, 'bar');
    return as((v) => v, 'kPa absolute');
  }
  if (id === 'boost' || id === 'boostTarget') {
    if (/kpa/.test(u)) return as((v) => v / PSI_TO_KPA, 'kPa');
    if (/^bar/.test(u)) return as((v) => (v * 100) / PSI_TO_KPA, 'bar');
    return as((v) => v, 'psi');
  }
  if (id === 'iat' || id === 'ect' || id === 'egt') {
    if (/f$/.test(u) && !/^c/.test(u)) return as((v) => ((v + 459.67) * 5) / 9 - KELVIN_OFFSET, 'Fahrenheit');
    return as((v) => v, 'Celsius');
  }
  if (id === 'torqueLbft') return /^n[·.*]?m$/.test(u) ? as((v) => v / NM_PER_LBFT, 'newton metres') : as((v) => v, 'lb-ft');
  if (id === 'hp') return u === 'kw' ? as((v) => v / 0.745699872, 'kilowatts') : as((v) => v, 'hp');
  // Tools disagree on the sign of retard. Here it is how much was taken out, never negative.
  if (id === 'knockRetard') return values.some((v) => v < 0) && !values.some((v) => v > 0) ? as((v) => -v, 'degrees, written negative') : as((v) => v, 'degrees');
  return as((v) => v, unit);
}

/** One cell of a file: quoted where it holds a comma, a quote or a line break; empty for no value. */
const csvCell = (/** @type {any} */ v) => { const s = v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/**
 * A log as a file, its axis first, that opens again here channel for channel and in any
 * spreadsheet or log viewer.
 * @param {any[]} rows
 * @param {{id: string, label: string, unit: string}[]} channels
 * @returns {string}
 */
export function logToCsv(rows, channels) {
  const head = channels.map((c) => csvCell(`${c.label} (${c.unit})`)).join(',');
  return `${[head, ...rows.map((r) => channels.map((c) => csvCell(r[c.id])).join(','))].join('\n')}\n`;
}

/**
 * A parsed file as a log the viewer opens.
 *
 * @param {CsvTable} table
 * @param {Record<number, string>} map a column's index to a channel's id; the rest keep their names
 * @param {string} name
 * @returns {{log: import('./datalog.js').Datalog, notes: {column: string, channel: string, as: string}[]}|{error: string}}
 */
export function importedDatalog(table, map, name) {
  const cols = table.header.map((_, c) => c);
  const timeCol = cols.find((c) => map[c] === 't');
  const rpmCol = cols.find((c) => map[c] === 'rpm');
  if (timeCol === undefined && rpmCol === undefined) return { error: 'Choose which column is the time, or the engine speed for a dyno sheet: the log needs something to run along.' };
  const x = timeCol !== undefined ? 't' : 'rpm';
  /** @type {{column: string, channel: string, as: string}[]} */
  const notes = [];
  const plan = cols.map((c) => {
    const id = map[c] ?? `col${c}`;
    const known = IMPORT_CHANNELS.find((k) => k.id === map[c]);
    const conv = known ? conversionFor(id, table.units[c], table.rows.map((r) => r[c]).filter((v) => v != null)) : { to: (/** @type {number} */ v) => v, note: '' };
    if (known) notes.push({ column: table.header[c], channel: known.label, as: conv.note });
    return { c, id, conv, channel: { id, label: known?.label ?? table.header[c], unit: known?.unit ?? table.units[c] } };
  });
  let rows = table.rows.map((r) => {
    /** @type {any} */
    const out = {};
    for (const p of plan) { const v = r[p.c]; out[p.id] = v == null ? null : p.conv.to(v); }
    return out;
  }).filter((r) => r[x] != null);
  if (x === 't') {
    // A clock that jumps back is a second recording in the same file, or a clock past midnight:
    // the rows are kept in the order they were logged, end to end.
    let shift = -(rows[0]?.t ?? 0);
    let last = 0;
    rows = rows.map((r) => {
      let t = r.t + shift;
      if (t < last) { shift += last - t; t = last; }
      last = t;
      return { ...r, t };
    });
  } else rows.sort((a, b) => a.rpm - b.rpm);
  if (rows.length < 2) return { error: 'Fewer than two rows have a value in the column the log runs along.' };
  const has = (/** @type {string} */ id) => rows.some((r) => Number.isFinite(r[id]));
  if (!has('sMap') && has('boost')) rows = rows.map((r) => ({ ...r, sMap: r.boost == null ? null : BARO_KPA + r.boost * PSI_TO_KPA }));
  if (has('sLambda') && has('lambdaTarget')) {
    rows = rows.map((r) => ({ ...r, fuelErr: r.sLambda > 0 && r.lambdaTarget > 0 ? (r.sLambda / r.lambdaTarget - 1) * 100 : null }));
  }
  const known = [...plan.map((p) => p.channel), FUEL_ERROR, ...(plan.some((p) => p.id === 'sMap') ? [] : [{ id: 'sMap', label: 'MAP (from boost)', unit: 'kPa' }])];
  const seen = new Set([x]);
  const channels = known.filter((c) => has(c.id) && !seen.has(c.id) && seen.add(c.id)).map((c) => ({
    ...c, group: groupOf(c),
    ...(c.id === 'sLambda' && has('lambdaTarget') ? { target: 'lambdaTarget' } : c.id === 'boost' && has('boostTarget') ? { target: 'boostTarget' } : {}),
  }));
  return { log: { name, x, rows, channels, events: x === 't' ? logEvents(rows) : [] }, notes };
}

/**
 * An imported log's fuel error and knock on a table's cells. Only where the file holds an
 * engine speed and a manifold pressure, and only its steady rows: which rows were on
 * enrichment or a protection is not something a file says, so this is a coarser picture than
 * the program's own logs give, and nothing is corrected from it.
 *
 * @param {import('./datalog.js').Datalog} log
 * @returns {{fuel: import('./logBins.js').BinSample[], knock: import('./logBins.js').BinSample[], ran: import('./logBins.js').BinSample[], missing: string[]}}
 *   `ran` is every running row, whatever else the file holds: where the time was spent
 */
export function importedSamples(log) {
  const ids = new Set(log.channels.map((c) => c.id));
  if (log.x === 'rpm') ids.add('rpm');
  const missing = [['rpm', 'engine speed'], ['sMap', 'manifold pressure'], ['fuelErr', 'a wideband and its target']].filter(([id]) => !ids.has(id)).map(([, label]) => label);
  if (!ids.has('rpm') || !ids.has('sMap')) return { fuel: [], knock: [], ran: [], missing };
  /** @type {import('./logBins.js').BinSample[]} */
  const fuel = [];
  /** @type {import('./logBins.js').BinSample[]} */
  const knock = [];
  /** @type {import('./logBins.js').BinSample[]} */
  const ran = [];
  log.rows.forEach((r, i) => {
    if (!(r.rpm >= 600) || r.sMap == null) return;
    ran.push({ rpm: r.rpm, load: r.sMap, value: 0 });
    if (r.knockRetard != null) knock.push({ rpm: r.rpm, load: r.sMap, value: r.knockRetard });
    const p = log.rows[i - 1];
    // Manifold pressure moving faster than the program's own logs allow (3 kPa in 50 ms).
    const steady = !p || log.x !== 't' || Math.abs(r.sMap - p.sMap) <= 60 * Math.max(0.05, r.t - p.t);
    if (!steady || r.fuelErr == null || Math.abs(r.fuelErr) > 40 || (r.ect != null && r.ect < 75)) return;
    fuel.push({ rpm: r.rpm, load: r.sMap, value: ((1 + r.fuelErr / 100) * (1 + (r.stft ?? 0) / 100) * (1 + (r.ltft ?? 0) / 100) - 1) * 100 });
  });
  return { fuel, knock, ran, missing };
}
