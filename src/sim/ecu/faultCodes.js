/**
 * On-board diagnostics: the fault codes the LIVE engine's ECU sets, as a scan tool shows them.
 *
 * A code says what the ECU MEASURED, not what broke. "System too lean" is the trims at the end
 * of their range; the cause may be a MAF scalar, a dead time, the VE table or a weak pump. A
 * reading that is wrong but believable sets no code of its own at all, which is why a clean scan
 * does not prove a sensor right.
 *
 * The two VVEL codes are Nissan's own (G37 service manual, EC section). The other numbers and
 * names are the generic ones every maker shares (SAE J2012), as published in
 * the State of Delaware DMV's "DTC List" and AA1Car's trouble code tables. Which faults light
 * the lamp at once and which need a second drive is each maker's choice; the split used here is
 * a common one: an electrical fault the ECU can be sure of, or one that is hurting the engine,
 * lights it straight away, and anything a bad moment could fake has to come back.
 */

import { clamp } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { PLAUSIBLE_V } from './sensors.js';

/**
 * @typedef {object} FaultCode
 * @property {string} name its generic name
 * @property {string} means what the ECU saw
 * @property {string} check what to look at first
 * @property {boolean} [atOnce] a protection set it, and waited its own time before acting
 * @property {boolean} [twoDrives] it has to fail on two drives before the lamp comes on
 */

/** @type {Record<string, FaultCode>} */
export const FAULT_CODES = {
  P0102: { name: 'Mass air flow circuit low', means: 'The air meter\'s signal sits at ground, below what it gives with no air moving. The ECU works the air out from manifold pressure and the VE table.', check: 'The MAF connector: unplugged after an intake or filter change is the usual cause. Then its 12 V supply and ground.' },
  P0103: { name: 'Mass air flow circuit high', means: 'The air meter\'s signal sits at the 5 V supply. The ECU works the air out from manifold pressure and the VE table.', check: 'The MAF signal wire for a short to a supply, and its ground.' },
  P0087: { name: 'Fuel rail pressure too low', atOnce: true, means: 'Pressure across the injectors fell under the protection limit, so every pulse gives less fuel than the ECU works out.', check: 'The fuel pump, then the base pressure and regulator, on BUILD → FUEL SYSTEM. On a direct-injected engine, the high-pressure rail against its target first: the pump on the cam is its own part there.' },
  P0107: { name: 'MAP sensor circuit low', means: 'The MAP signal sits at ground, below anything a working sensor puts out. The ECU assumes the air outside.', check: 'The MAP wiring: a short to ground, or no 5 V supply.' },
  P0108: { name: 'MAP sensor circuit high', means: 'The MAP signal sits at the 5 V supply, above anything a working sensor puts out. The ECU assumes the air outside.', check: 'The MAP wiring: an open ground or signal wire.' },
  P0112: { name: 'Intake air temperature circuit low', means: 'The sensor reads as shorted to ground, which would be impossibly hot air. The ECU substitutes 40 °C.', check: 'The IAT wiring for a short to ground.' },
  P0113: { name: 'Intake air temperature circuit high', means: 'The sensor reads as open circuit, which would be impossibly cold air. The ECU substitutes 40 °C.', check: 'The IAT connector: unplugged is the usual cause.' },
  P0117: { name: 'Coolant temperature circuit low', means: 'The sensor reads as shorted to ground. The ECU assumes a warm engine, so a cold start gets no warm-up fuel.', check: 'The coolant sensor wiring for a short to ground.' },
  P0118: { name: 'Coolant temperature circuit high', means: 'The sensor reads as open circuit. The ECU assumes a warm engine, so a cold start gets no warm-up fuel.', check: 'The coolant sensor connector.' },
  P0122: { name: 'Throttle position circuit low', means: 'The throttle signal sits at ground. The ECU assumes a closed throttle.', check: 'The TPS wiring for a short to ground or a lost supply.' },
  P0123: { name: 'Throttle position circuit high', means: 'The throttle signal sits at 5 V. The ECU assumes a closed throttle.', check: 'The TPS wiring for an open ground.' },
  P0131: { name: 'O2 sensor circuit low, bank 1', means: 'The wideband signal sits at ground. The ECU stops trimming and runs on its tables alone.', check: 'The wideband controller: its power, ground and analogue output.' },
  P0132: { name: 'O2 sensor circuit high, bank 1', means: 'The wideband signal sits at 5 V. The ECU stops trimming and runs on its tables alone.', check: 'The wideband controller\'s analogue output wiring.' },
  P0171: { name: 'System too lean, bank 1', twoDrives: true, means: 'Closed loop is adding fuel near the end of its range to hold the target.', check: 'What the ECU was told: the MAF scalar, injector flow rate, dead time and fuel pressure. Then the VE table, with Correct VE from logs.' },
  P0172: { name: 'System too rich, bank 1', twoDrives: true, means: 'Closed loop is taking out fuel near the end of its range to hold the target.', check: 'What the ECU was told: the injector flow rate first, then the MAF scalar and dead time. Then the VE table, with Correct VE from logs.' },
  P0192: { name: 'Fuel pressure sensor circuit low', means: 'The fuel pressure signal sits at ground, so the ECU assumes the rail\'s rated pressure.', check: 'The fuel pressure sensor wiring.' },
  P0193: { name: 'Fuel pressure sensor circuit high', means: 'The fuel pressure signal sits at 5 V, so the ECU assumes the rail\'s rated pressure.', check: 'The fuel pressure sensor wiring.' },
  P0217: { name: 'Engine over temperature', means: 'The coolant went past where the cooling system should hold it.', check: 'The cooling fan and the coolant level. Shut it down before the head gasket goes.' },
  P0219: { name: 'Engine overspeed', means: 'Engine speed went past the rev limiter.', check: 'The hard cut on TUNE → PROTECT, and whether it is set where the valve springs still hold.' },
  P0234: { name: 'Turbocharger overboost', atOnce: true, means: 'Boost went past the target by more than the overboost margin.', check: 'Base duty and the integral gain on TUNE → BOOST, then the wastegate.' },
  P0299: { name: 'Turbocharger underboost', twoDrives: true, means: 'Boost stayed well short of the target at full throttle, after the turbo had time to spool.', check: 'A boost cut from a protection first, then maximum duty and the wastegate spring, then whether this turbo can make the target at all.' },
  P0300: { name: 'Random or multiple cylinder misfire', twoDrives: true, means: 'The crank slowed where a cylinder should have pushed it.', check: 'The mixture first, then the coil dwell and the plug gap.' },
  P0522: { name: 'Oil pressure sensor circuit low', means: 'The oil pressure signal sits at ground. Oil pressure protection cannot work without it.', check: 'The oil pressure sensor wiring. Check the real pressure with a gauge before running it hard.' },
  P0523: { name: 'Oil pressure sensor circuit high', means: 'The oil pressure signal sits at 5 V. Oil pressure protection cannot work without it.', check: 'The oil pressure sensor connector.' },
  P0524: { name: 'Engine oil pressure too low', atOnce: true, means: 'Oil pressure fell under the minimum for this engine speed.', check: 'Stop the engine. The oil level and the pump, before anything else.' },
  P3400: { name: 'Cylinder deactivation system, bank 1', atOnce: true, means: 'The ECU told the cams to shut four cylinders and they went on firing. It keeps every cylinder on, so the engine runs as it should and only the fuel saving is gone.', check: 'The cam adjusters that slide the lobes and their wiring, then the engine oil.' },
  P1089: { name: 'VVEL control shaft position sensor, bank 1', atOnce: true, means: 'The lift module lost the position of the control shaft, so it holds the shaft at one angle and the ECU cuts fuel at 3,500 RPM.', check: 'The VVEL control shaft position sensor and its connector. A Nissan code: other makers use the number for something else.' },
  P1091: { name: 'VVEL actuator motor power supply', atOnce: true, means: 'The lift motor has no power. The control shaft falls back to its smallest angle, so the valves barely open, and the ECU cuts fuel at 3,500 RPM.', check: 'The VVEL actuator motor relay, its fuse and its wiring. A Nissan code: other makers use the number for something else.' },
};

/** The low and high circuit code of each sensor. */
const CIRCUIT = {
  map: ['P0107', 'P0108'], maf: ['P0102', 'P0103'], iat: ['P0112', 'P0113'], ect: ['P0117', 'P0118'], tps: ['P0122', 'P0123'],
  wideband: ['P0131', 'P0132'], fuelPressure: ['P0192', 'P0193'], oilPressure: ['P0522', 'P0523'],
};

/**
 * The circuit code of a sensor whose signal has left the band a working one stays in.
 * @param {keyof typeof CIRCUIT} sensor
 * @param {{volts: number, fault: boolean}} reading
 * @returns {string|null}
 */
export const circuitCode = (sensor, { volts, fault }) => (fault ? CIRCUIT[sensor][volts < PLAUSIBLE_V[0] ? 0 : 1] : null);

/**
 * @typedef {object} DtcState
 * @property {number} drives engine starts since the codes were last cleared
 * @property {Record<string, number>} timers how long each fault has been failing, seconds
 * @property {Record<string, {confirmed: boolean, drive: number, freeze: Record<string, number>}>} codes
 *   stored codes: `drive` the last drive it failed on, `freeze` the engine as it was when it set
 */

/** @returns {DtcState} */
export const makeDtcState = () => ({ drives: 0, timers: {}, codes: {} });

/** The log channels a freeze frame keeps. */
export const FREEZE_CHANNELS = ['rpm', 'sMap', 'throttle', 'ect', 'stft', 'ltft', 'lambda'];

/**
 * One step of the diagnostics.
 * @param {DtcState} state
 * @param {object} a
 * @param {number} a.dt seconds
 * @param {boolean} a.started the engine fired up on this step: a new drive
 * @param {string[]} a.failing the codes whose test fails right now
 * @param {Record<string, any>} a.row this step's log row
 * @returns {DtcState}
 */
export function stepFaultCodes(state, { dt, started, failing, row }) {
  const drives = state.drives + (started ? 1 : 0);
  const codes = { ...state.codes };
  // A pending code that did not come back for a whole drive was a bad moment: it is dropped.
  if (started) for (const [id, c] of Object.entries(codes)) if (!c.confirmed && c.drive < drives - 1) delete codes[id];
  /** @type {Record<string, number>} */
  const timers = {};
  for (const id of failing) {
    timers[id] = (state.timers[id] ?? 0) + dt;
    if (!FAULT_CODES[id].atOnce && timers[id] < E.DTC_CONFIRM_S) continue;
    const seen = codes[id];
    const confirmed = !FAULT_CODES[id].twoDrives || !!seen && (seen.confirmed || seen.drive < drives);
    if (seen && seen.drive === drives && seen.confirmed === confirmed) continue;
    codes[id] = {
      confirmed, drive: drives,
      freeze: seen && seen.confirmed ? seen.freeze : Object.fromEntries(FREEZE_CHANNELS.map((k) => [k, row[k] ?? 0])),
    };
  }
  return { drives, timers, codes };
}

/** Whether the check engine lamp is on. @param {DtcState|undefined} state */
export const milOn = (state) => Object.values(state?.codes ?? {}).some((c) => c.confirmed);

/**
 * The tests that are not a wire: what the engine is doing against what it should.
 * @param {object} a
 * @param {object} a.cal
 * @param {string[]} a.protect protections acting
 * @param {boolean} a.closedLoop
 * @param {Record<string, any>} a.row
 * @param {number} a.hardCutRpm
 * @param {number} a.boostWanted the boost asked for before any protection cut it, psi
 * @param {boolean} a.turboOn
 * @returns {string[]}
 */
export function failingTests({ cal, protect, closedLoop, row, hardCutRpm, boostWanted, turboOn }) {
  const out = [];
  const range = (1 + cal.fuel.stftLimit / 100) * (1 + cal.fuel.ltftLimit / 100) - 1;
  const trim = (1 + row.stft / 100) * (1 + row.ltft / 100) - 1;
  const trip = clamp(E.DTC_TRIM_PCT / 100, 0, 0.9 * range);
  if (closedLoop && trim > trip) out.push('P0171');
  if (closedLoop && trim < -trip) out.push('P0172');
  if (protect.includes('fuel pressure')) out.push('P0087');
  if (protect.includes('oil pressure')) out.push('P0524');
  if (protect.includes('overboost')) out.push('P0234');
  if (row.ect > E.DTC_OVERHEAT_C) out.push('P0217');
  if (row.rpm > hardCutRpm + E.DTC_OVERSPEED_RPM) out.push('P0219');
  // A cut the ECU makes itself is no misfire: a real monitor stands down through it.
  if (!(row.cut > 0) && row.misfire > E.DTC_MISFIRE_PCT) out.push('P0300');
  if (turboOn && row.throttle > 90 && row.rpm > E.DTC_UNDERBOOST_FROM_RPM
    && boostWanted - row.boost > Math.max(E.DTC_UNDERBOOST_PSI, boostWanted * 0.25)) out.push('P0299');
  return out;
}
