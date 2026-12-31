/**
 * What the shop's bench computers show besides the app's own screens: the engine's speed as a
 * digital bar graph with the throttle and the other live channels under it, the physics worked
 * from what the sensors read right now, and the pull's VE against RPM.
 */

import React from 'react';

import { KELVIN_OFFSET, R_AIR, airDensityKgM3, measuredVePct } from '../../sim/index.js';
import { useBuild, useSession, useTune } from '../state/StoreProvider.jsx';
import { liveStatus } from '../screens/dash/LiveScreen.jsx';
import { busiestBank } from '../components/scrubPoint.js';

import styles from './BenchScreens.module.css';
import { fixed as f } from '../format.js';

const SEGMENTS = 40;

/** @param {number} v */
const unit01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * @typedef {object} Meter
 * @property {string} label
 * @property {string} value
 * @property {string} [unit]
 * @property {number} pct where the reading sits on its scale, 0 to 1
 * @property {'ok'|'warn'|'danger'|'acc'} [tone]
 * @property {boolean} [centred] the zero is in the middle
 * @property {[string, string, string]} [scale] the figures at the ends and the middle
 * @property {{from: number, to: number, tone: 'warn'|'danger'}[]} [zones] the parts of the scale it should stay out of
 * @property {string} [state] the reading's state in a word, so a colour is never alone
 */

/**
 * The engine's speed in lit segments, the throttle under it, and a meter a channel.
 * @param {{rpm: number, fullScaleRpm: number, redline: number, throttle: number, cut?: boolean, meters: Meter[]}} props
 * @returns {React.ReactElement}
 */
export function BarGraph({ rpm, fullScaleRpm, redline, throttle, cut = false, meters }) {
  const lit = Math.round(unit01(rpm / Math.max(1, fullScaleRpm)) * SEGMENTS);
  const zone = (i) => {
    const at = ((i + 0.5) / SEGMENTS) * fullScaleRpm;
    return at >= redline ? 'danger' : at >= redline * 0.85 ? 'warn' : 'acc';
  };
  const thousands = Array.from({ length: Math.floor(fullScaleRpm / 1000 + 1e-6) + 1 }, (_, k) => k);
  return (
    <div className={styles.bars}>
      <div className={styles.rpmHead}>
        <span className={styles.rpmNum} data-cut={cut ? 'true' : undefined}>{Math.round(rpm)}</span>
        <span className={styles.rpmUnit}>rpm</span>
        <span className={styles.redline}>Redline {Math.round(redline).toLocaleString('en-US')}</span>
      </div>
      <div className={styles.segments} role="meter" aria-label="Engine speed bar" aria-valuemin={0} aria-valuemax={fullScaleRpm} aria-valuenow={Math.round(rpm)}>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span key={i} className={styles.seg} data-zone={zone(i)} data-on={i < lit ? 'true' : undefined} />
        ))}
      </div>
      <div className={styles.scale} aria-hidden="true">
        {/* Each thousand where it falls on the bar: a scale that is not a multiple of four
            thousand had its quarters rounded to a speed they did not mark. */}
        {thousands.map((k) => <span key={k} data-odd={k % 2 ? 'true' : undefined} data-end={k * 1000 > fullScaleRpm * 0.97 ? 'true' : undefined} style={{ left: `${((k * 1000) / Math.max(1, fullScaleRpm)) * 100}%` }}>{k}k</span>)}
      </div>
      <Bar label="Throttle" value={`${Math.round(throttle)}`} unit="%" pct={throttle / 100} tone="ok" big />
      <div className={styles.meters}>
        {meters.map((m) => <Bar key={m.label} {...m} />)}
      </div>
    </div>
  );
}

/** @param {Meter & {big?: boolean}} props */
function Bar({ label, value, unit = '', pct, tone = 'acc', big = false, centred = false, scale, zones, state }) {
  return (
    <div className={styles.meter} data-big={big ? 'true' : undefined}>
      <div className={styles.meterHead}><span>{label}{state && <em data-tone={tone}>{state}</em>}</span><b>{value}<small>{unit}</small></b></div>
      {/* A value that goes either way (a fuel trim) grows from a zero in the middle: drawn
          from the left, a trim of 0.0% was a bar half full. */}
      <div className={styles.track} data-centred={centred || undefined}>
        <div className={styles.fill} data-tone={tone} style={centred
          ? { marginLeft: `${Math.min(0.5, unit01(pct)) * 100}%`, width: `${Math.abs(unit01(pct) - 0.5) * 100}%` }
          : { width: `${unit01(pct) * 100}%` }} />
      </div>
      {scale && (
        <div className={styles.meterScale} aria-hidden="true">
          {zones?.map((z) => <i key={z.from} data-tone={z.tone} style={{ left: `${unit01(z.from) * 100}%`, width: `${(unit01(z.to) - unit01(z.from)) * 100}%` }} />)}
          {scale.map((s, i) => <span key={i}>{s}</span>)}
        </div>
      )}
    </div>
  );
}

/**
 * The engine on the stand, live: its speed, the throttle and every channel as a bar.
 * @param {{fullScaleRpm: number, redline: number}} props
 * @returns {React.ReactElement}
 */
export function LiveBars({ fullScaleRpm, redline }) {
  const [session] = useSession();
  const [build] = useBuild();
  const [tune] = useTune();
  const live = /** @type {Record<string, any>} */ (session.live);
  const off = !live.running && !live.cranking;
  const lam = off ? NaN : live.sensedLambda;
  const timing = live.live ? Number(live.live.timing) : NaN;
  // The busier bank: a staged port kit has its own duty, and can be at its limit while the
  // direct injectors are not.
  const duty = live.live ? Number(busiestBank(live.live).duty) : NaN;
  /** @type {Meter[]} */
  const meters = [
    { label: 'MAP', value: f(live.sensedMap, 0), unit: ' kPa', pct: live.sensedMap / 250, scale: ['0', '125', '250'] },
    { label: 'MAF', value: f(live.sensedMaf, 1), unit: ' g/s', pct: live.sensedMaf / 400, scale: ['0', '200', '400'] },
    { label: 'Lambda', value: f(lam, 2), unit: ' λ', pct: (lam - 0.6) / 0.8, tone: lam > 1.08 || lam < 0.72 ? 'warn' : 'ok', scale: ['0.6', '1.0', '1.4'], zones: [{ from: 0, to: 0.15, tone: 'warn' }, { from: 0.6, to: 1, tone: 'warn' }], state: lam > 1.08 ? 'lean' : lam < 0.72 ? 'rich' : '' },
    { label: 'Spark timing', value: f(timing, 0), unit: '°', pct: timing / 50, tone: live.ecu?.knockNow ? 'danger' : 'acc', scale: ['0', '25', '50'], state: live.ecu?.knockNow ? 'knock' : '' },
    { label: 'Injector duty', value: f(duty, 0), unit: '%', pct: duty / 100, tone: duty > 90 ? 'danger' : 'acc', scale: ['0', '50', '100'], zones: [{ from: 0.9, to: 1, tone: 'danger' }], state: duty > 90 ? 'high' : '' },
    { label: 'Coolant', value: f(live.sensedCoolant, 0), unit: ' °C', pct: live.sensedCoolant / 120, tone: live.sensedCoolant > 105 ? 'danger' : live.sensedCoolant < 80 ? 'warn' : 'ok', scale: ['0', '60', '120'], zones: [{ from: 0, to: 80 / 120, tone: 'warn' }, { from: 105 / 120, to: 1, tone: 'danger' }], state: live.sensedCoolant > 105 ? 'hot' : live.sensedCoolant < 80 ? 'cold' : '' },
    { label: 'IAT', value: f(live.sensedIat, 0), unit: ' °C', pct: live.sensedIat / 90, tone: live.sensedIat > 65 ? 'danger' : 'acc', scale: ['0', '45', '90'], zones: [{ from: 65 / 90, to: 1, tone: 'danger' }], state: live.sensedIat > 65 ? 'hot' : '' },
    { label: 'Fuel trim', value: `${live.stft > 0 ? '+' : ''}${f(live.stft, 1)}`, unit: '%', pct: (live.stft + 25) / 50, centred: true, tone: Math.abs(live.stft) > 15 ? 'danger' : Math.abs(live.stft) > 8 ? 'warn' : 'ok', scale: ['-25', '0', '+25'], zones: [{ from: 0, to: 0.2, tone: 'danger' }, { from: 0.2, to: 0.34, tone: 'warn' }, { from: 0.66, to: 0.8, tone: 'warn' }, { from: 0.8, to: 1, tone: 'danger' }], state: Math.abs(live.stft) > 8 ? (live.stft > 0 ? 'adding' : 'removing') : '' },
  ];
  return (
    <>
      <p className={styles.status}>{liveStatus(live, build, tune.ecu)}</p>
      <BarGraph rpm={live.sensedRpm} fullScaleRpm={fullScaleRpm} redline={redline} throttle={live.effThrottle ?? 0} cut={!!live.fuelCut} meters={meters} />
    </>
  );
}

/**
 * The physics of the engine on the stand, worked from what its sensors read this instant.
 * @param {{derived: {cyl?: number, displacementL?: number, stroke?: number}}} props
 * @returns {React.ReactElement}
 */
export function LivePhysics({ derived }) {
  const [session] = useSession();
  const live = /** @type {Record<string, any>} */ (session.live);
  const rpm = live.sensedRpm;
  const cyl = derived?.cyl ?? 6;
  const vCylL = (derived?.displacementL ?? 3.5) / cyl;
  const running = live.running && rpm > 50;
  // A four-stroke fills each cylinder once every two turns of the crank.
  const fills = (rpm / 120) * cyl;
  const tK = live.sensedIat + KELVIN_OFFSET;
  const rho = airDensityKgM3(live.sensedMap, tK);
  const airMg = running ? (live.sensedMaf / fills) * 1000 : NaN;
  const ve = running ? measuredVePct({ airMgPerCyl: airMg, mapKpa: live.sensedMap, chargeK: tK, cylL: vCylL }) : NaN;
  const cycleMs = running ? 120000 / rpm : NaN;
  const pw = live.live ? Number(live.live.pw) : NaN;
  const timing = live.live ? Number(live.live.timing) : NaN;
  const leadMs = running ? (timing / (6 * rpm)) * 1000 : NaN;
  const piston = running ? (2 * ((derived?.stroke ?? 0) / 1000) * rpm) / 60 : NaN;
  const rows = /** @type {[string, React.ReactNode, string][]} */ ([
    ['Air density', <>ρ = MAP / (R·T) = {f(live.sensedMap * 1000, 0)} / ({R_AIR} × {f(tK, 0)}) = <b>{f(rho, 3)} kg/m³</b></>, 'thinner air, hotter or at less pressure, carries less oxygen'],
    ['Cylinder fills', <>{f(rpm, 0)} rpm ÷ 120 × {cyl} = <b>{f(running ? fills : NaN, 0)} a second</b></>, 'a four-stroke fills each cylinder every second turn'],
    ['Air per fill', <>MAF ÷ fills = {f(live.sensedMaf, 1)} g/s ÷ {f(running ? fills : NaN, 0)} = <b>{f(airMg, 0)} mg</b></>, 'what each cylinder took in, as the MAF sees it'],
    ['Filling', <>m ÷ (ρ · V<sub>cyl</sub>) = <b>{f(ve, 0)} %</b></>, 'volumetric efficiency, measured: how full against how full it could be'],
    ['Injector', <>{f(pw, 2)} ms open of a {f(cycleMs, 1)} ms cycle = <b>{f(running ? (pw / cycleMs) * 100 : NaN, 0)} %</b></>, 'past about 90 % the injector cannot keep up'],
    ['Spark lead', <>{f(timing, 0)}° ÷ (6 × rpm) = <b>{f(leadMs, 2)} ms</b> before top centre</>, 'the faster it spins, the less time the burn has'],
    ['Piston speed', <>2 × stroke × rpm ÷ 60 = <b>{f(piston, 1)} m/s</b></>, 'mean speed: past about 25 m/s the parts are working hard'],
  ]);
  return (
    <div className={styles.phys}>
      {!running && <p className={styles.note}>Start the engine: the numbers come from its sensors as it runs.</p>}
      <dl className={styles.physList}>
        {rows.map(([k, eq, why]) => (
          <div key={k} className={styles.physRow}><dt>{k}</dt><dd><span className={styles.eq}>{eq}</span><span className={styles.why}>{why}</span></dd></div>
        ))}
      </dl>
    </div>
  );
}

/**
 * Volumetric efficiency against RPM, as the pull measured it.
 * @param {{points: {rpm: number, ve?: number}[], at?: number|null}} props
 * @returns {React.ReactElement}
 */
export function VeCurve({ points, at = null }) {
  const pts = points.filter((p) => Number.isFinite(p.ve));
  if (pts.length < 2) return <p className={styles.note}>Make a pull: the VE curve is measured on it.</p>;
  const W = 600; const H = 300;
  const rpm0 = pts[0].rpm; const rpm1 = pts[pts.length - 1].rpm;
  const top = Math.max(110, ...pts.map((p) => p.ve ?? 0)) * 1.05;
  const x = (r) => 40 + ((r - rpm0) / Math.max(1, rpm1 - rpm0)) * (W - 56);
  const y = (v) => H - 28 - (v / top) * (H - 44);
  const peak = pts.reduce((b, p) => ((p.ve ?? 0) > (b.ve ?? 0) ? p : b), pts[0]);
  const near = at == null ? null : pts.reduce((b, p) => (Math.abs(p.rpm - at) < Math.abs(b.rpm - at) ? p : b), pts[0]);
  return (
    <div className={styles.ve}>
      <div className={styles.veHead}>Volumetric efficiency: peak <b>{f(peak.ve ?? NaN, 0)} %</b> at {peak.rpm} rpm</div>
      <svg viewBox={`0 0 ${W} ${H}`} className={styles.veSvg} role="img" aria-label={`VE against RPM, peak ${f(peak.ve ?? NaN, 0)} percent at ${peak.rpm} RPM`}>
        {[25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={40} x2={W - 16} y1={y(v)} y2={y(v)} className={styles.veGrid} />
            <text x={34} y={y(v) + 4} className={styles.veTick} textAnchor="end">{v}</text>
          </g>
        ))}
        <polyline points={pts.map((p) => `${x(p.rpm).toFixed(1)},${y(p.ve ?? 0).toFixed(1)}`).join(' ')} className={styles.veLine} />
        <circle cx={x(peak.rpm)} cy={y(peak.ve ?? 0)} r="6" className={styles.veDot} />
        {near && <line x1={x(near.rpm)} x2={x(near.rpm)} y1={12} y2={H - 28} className={styles.veAt} />}
        <text x={40} y={H - 8} className={styles.veTick}>{rpm0}</text>
        <text x={W - 16} y={H - 8} className={styles.veTick} textAnchor="end">{rpm1} rpm</text>
      </svg>
    </div>
  );
}
