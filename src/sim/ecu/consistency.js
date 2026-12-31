/**
 * Where the ECU's settings contradict the hardware fitted on BUILD.
 *
 * Every entry is a setup a real car can be in and a real tuner has to catch: the part
 * changed and the ECU was not told, or the ECU was told something the part does not do.
 * Each one has a physical consequence the simulation already produces (a mis-read
 * sensor, a lean rail under boost, a flex tank fuelled as gasoline); this only names it
 * where the player makes the choice, instead of leaving it to be discovered on the dyno.
 *
 * Nothing here changes a setting. `fix` is the value that would resolve it, applied only
 * when the player asks.
 */

import { ECU_COEFF as E } from './ecuCoefficients.js';
import { filmScale } from './fuelFilm.js';
import { SHEET_DP_KPA, injectorDataFor, injectorDataMatches, injectorDeadTimeMs, injectorShortPulse, adderAt, deadTimeOf } from './injectorData.js';
import { foreignCurve } from './mafEvents.js';
import { sensorMismatches } from './sensors.js';

/**
 * @typedef {object} SetupMismatch
 * @property {string} section the TUNE view the setting lives on
 * @property {string} path the calibration setting involved
 * @property {string} text what disagrees and what it does, in plain words
 * @property {{label: string, value: any}|null} fix the setting that resolves it, or null
 *   when only a hardware change on BUILD can
 */

/**
 * @param {{fuelSystem: {regulator: string, basePressureKpa?: number}, sensorHw: {map?: string, wideband?: string, iat?: string,
 *   ect?: string, flex?: boolean}, flexTank?: boolean,
 *   ethanolPct?: number, injectorCc?: number, stockInjectorCc?: number|null, fittedInjectorCc?: number|null, cfg?: any, airMeter?: any}} hw the ECU-side hardware of the build (`ecuHardwareOf`)
 * @param {{config: {stoichMode: string, flexEnabled: boolean}, airflow?: any, injector: {pressureComp: string, refPressureKpa: number, deadTime: any, shortPulse?: any},
 *   fuel?: any, sensors: Record<string, any>}} cal
 * @returns {SetupMismatch[]}
 */
export function setupMismatches(hw, cal) {
  const out = /** @type {SetupMismatch[]} */ ([]);

  for (const m of sensorMismatches(hw.sensorHw ?? {}, cal)) {
    out.push({
      section: 'sensors', path: m.path,
      text: `${m.what}: fitted ${m.fitted}, but the ECU is set to ${m.told}, so it will misread it.`,
      fix: { label: 'Set ECU to match', value: m.value },
    });
  }

  if (hw.injectorCc) {
    const cc = hw.injectorCc;
    const dp = hw.fuelSystem?.basePressureKpa ?? SHEET_DP_KPA;
    const ok = injectorDataMatches(cal.injector, cc, dp);
    const data = ok.dead && ok.short ? null : injectorDataFor(cc);
    if (!ok.dead) {
      const has = deadTimeOf(cal.injector.deadTime, 14, dp); const right = injectorDeadTimeMs(14, dp, cc);
      out.push({
        section: 'injectors', path: 'injector.deadTime',
        text: `Dead time is not that of the ${cc} cc injectors fitted: at 14 V and ${dp} kPa the ECU allows ${has.toFixed(2)} ms and their data sheet says ${right.toFixed(2)} ms. The error is the same on every pulse, so it is worst at idle and small at full load.`,
        fix: { label: 'Enter their dead time', value: data?.deadTime },
      });
    }
    if (!ok.short) {
      out.push({
        section: 'injectors', path: 'injector.shortPulse',
        text: `The short pulse adder is not that of the ${cc} cc injectors fitted: open for 0.5 ms the ECU adds ${adderAt(cal.injector.shortPulse, 0.5).toFixed(3)} ms and their data sheet says ${adderAt(injectorShortPulse(cc), 0.5).toFixed(3)} ms. It shows at idle and light load only.`,
        fix: { label: 'Enter their adder', value: data?.shortPulse },
      });
    }
  }

  const maf = hw.airMeter;
  const foreign = maf ? foreignCurve(cal, maf) : null;
  if (maf && foreign) {
    out.push({
      section: 'sensors', path: 'airflow.mafCurve',
      text: `Air meter: fitted ${maf.fitted.label}, but the ECU still reads it with the curve of the ${foreign.id === 'stock' ? 'factory meter' : foreign.label}, so every airflow comes out wrong.`,
      fix: { label: 'Load this meter\'s curve', value: maf.fitted.id === 'stock' ? null : { x: [...maf.fitted.table.x], z: [...maf.fitted.table.z] } },
    });
  }

  const returnless = hw.fuelSystem?.regulator === 'returnless';
  const comp = cal.injector.pressureComp;
  if (returnless && comp === 'none') {
    out.push({
      section: 'injectors', path: 'injector.pressureComp',
      text: 'The fuel rail is returnless, but the ECU does not correct for it. Under boost the injectors have less pressure behind them, flow less, and the engine runs lean.',
      fix: { label: 'Correct for fixed rail', value: 'manifold' },
    });
  } else if (!returnless && comp === 'manifold') {
    out.push({
      section: 'injectors', path: 'injector.pressureComp',
      text: 'The fuel rail is return-style, which already keeps injector pressure steady, but the ECU corrects as if it were fixed. It adds fuel under boost and removes it at idle that the engine does not need.',
      fix: { label: 'Stop correcting', value: 'none' },
    });
  }

  // Without a rail pressure sensor the ECU works from the pressure it was told. A rail
  // run above or below it flows more or less than every pulse is sized for.
  const basePressure = hw.fuelSystem?.basePressureKpa;
  const assumed = cal.injector.refPressureKpa;
  if (comp !== 'sensor' && basePressure != null && Math.abs(assumed - basePressure) > 2) {
    const richer = basePressure > assumed;
    out.push({
      section: 'injectors', path: 'injector.refPressureKpa',
      text: `The rail is set to ${basePressure} kPa, but the ECU assumes ${assumed} kPa. The injectors flow ${richer ? 'more' : 'less'} than it expects, so every cylinder runs ${richer ? 'rich' : 'lean'}.`,
      fix: { label: 'Match the rail', value: basePressure },
    });
  }

  const sensor = !!hw.sensorHw?.flex;
  if (cal.config.flexEnabled && !sensor) {
    out.push({
      section: 'fuel', path: 'config.flexEnabled',
      text: '"Use ethanol sensor" is on, but no ethanol sensor is fitted on BUILD, so the ECU has nothing to read.',
      fix: { label: 'Turn it off', value: false },
    });
  } else if (hw.flexTank && sensor && !cal.config.flexEnabled) {
    out.push({
      section: 'fuel', path: 'config.flexEnabled',
      text: 'An ethanol sensor is fitted, but the ECU is not using it, so it fuels this flex tank as if it held gasoline.',
      fix: { label: 'Use the sensor', value: true },
    });
  } else if (hw.flexTank && !sensor && (hw.ethanolPct ?? 0) > 5) {
    out.push({
      section: 'fuel', path: 'config.flexEnabled',
      text: `This flex tank holds E${Math.round(hw.ethanolPct ?? 0)}, and with no ethanol sensor the ECU fuels it as gasoline, so it runs lean. Fitting the ethanol sensor (BUILD → FUEL SYSTEM) fixes it.`,
      fix: null,
    });
  }

  if (cal.config.stoichMode !== 'auto') {
    const e85Tank = !hw.flexTank && (hw.ethanolPct ?? 0) >= 85;
    const saysE85 = cal.config.stoichMode === 'e85';
    if (hw.flexTank || saysE85 !== e85Tank) {
      out.push({
        section: 'fuel', path: 'config.stoichMode',
        text: `The ECU is set for ${saysE85 ? 'E85' : 'gasoline'}, but the tank holds ${hw.flexTank ? `a flex blend (E${Math.round(hw.ethanolPct ?? 0)})` : e85Tank ? 'E85' : 'gasoline'}. Every cylinder gets the wrong amount of fuel.`,
        fix: { label: 'Match the tank', value: 'auto' },
      });
    }
  }

  // The wall film tables describe the factory injectors on gasoline. A direct injector wets no
  // port to speak of.
  const film = { ethanol: (hw.ethanolPct ?? 0) / 100, injectorRatio: hw.stockInjectorCc && hw.fittedInjectorCc ? hw.fittedInjectorCc / hw.stockInjectorCc : 1 };
  if (cal.fuel?.filmX && hw.cfg?.injection !== 'direct') {
    const warm = filmScale(cal.fuel, { coolantC: 90, ...film });
    const cold = filmScale(cal.fuel, { coolantC: 0, ...film });
    const held = warm.x * warm.tau;
    if (Math.abs(held - 1) >= E.FILM_FLAG_BY) {
      const by = (/** @type {'x'|'tau'} */ k) => `×${warm[k].toFixed(2)} warm and ×${cold[k].toFixed(2)} at 0 °C`;
      out.push({
        section: 'fuel', path: 'fuel.filmX',
        text: `The wall film tables do not describe these injectors and this fuel: the port wall holds ${held > 1 ? 'more' : 'less'} than they say, so opening the throttle goes ${held > 1 ? 'lean and closing it goes rich' : 'rich and closing it goes lean'}. A cold start can catch and die for the same reason. Steady running is not affected. Scale Fuel landing on the port wall by ${by('x')}, and Wall film evaporation time by ${by('tau')}.`,
        fix: null,
      });
    }
  }

  return out;
}
