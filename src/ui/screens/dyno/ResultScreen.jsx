/**
 * DYNO > CURVES (power/torque and AFR/timing traces for the last pull).
 *
 * This is the one DYNO section that also renders WHILE a pull is running — the
 * shell gates it on `running || dynoView === 'result'`, not just the section id,
 * so the player watches the sweep draw live rather than staring at a switcher.
 * That gate lives in EcuLab.jsx, not here: this component only ever renders when
 * it should be visible.
 *
 * `chartData` is the shell's — EcuScreen's own FUEL TRIM chart reads the same
 * memo, so it stays a shell-level computation rather than being repeated per
 * screen. `engineDerived` is the shell's for the same reason (the header's engine
 * label, the audio effect and BUILD's Engine Architecture screen all read it
 * too); `dynoChartMaxRpm` itself has exactly one reader — this screen's two chart
 * axes — so it is computed here off the `engineDerived` prop rather than
 * threaded down as its own value.
 *
 * The ghost lines take each live series' own colour at half opacity rather than a
 * neutral grey. `T.ink3` — what they used to use — was also the axis, tick-label and
 * `afrCommanded` colour, so the previous pull was not too dim to see so much as
 * indistinguishable from the chart's furniture. The axes, tick labels and the
 * `afrCommanded` reference line are now `--ink2` (issue 79, text contrast): recharts
 * colours a series' legend and tooltip text with its stroke, so a series is text too.
 * Hue now carries series identity and opacity carries time.
 */

import React, { useMemo, useRef, useState } from 'react';

import { CartesianGrid, Legend, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { resolveBandRpm } from '../../components/eventBands.js';
import { Panel } from '../../primitives/Panel.jsx';

import styles from './ResultScreen.module.css';
import { useUnits } from '../../units.js';
import { KELVIN_OFFSET, saeJ1349Factor } from '../../../sim/index.js';
import { envFrom } from '../../../sim/ecu/index.js';

/**
 * One event band. Rendered through `ReferenceArea`'s `shape` so it can carry the
 * focus and ARIA attributes a bare rect cannot.
 *
 * The rect is pointer-transparent on purpose: a click is answered by the chart, from
 * the RPM under the pointer, so where several bands overlap it does not matter which
 * one is uppermost. Keyboard activation has no pointer to read, so it uses the band's
 * own midpoint — by definition inside its span. That transparency is declared here as
 * a presentation attribute (`pointerEvents="none"`), not only in the stylesheet:
 * Vitest applies no CSS, so a CSS-only rule cannot be asserted in a test and every
 * click test would keep passing even if the rule were deleted from the stylesheet.
 * The CSS copy stays too, belt-and-braces, but this attribute is the one that makes
 * the guarantee testable.
 *
 * `onClick` matters for a reason `onKeyDown` alone does not cover: screen readers in
 * browse mode (NVDA, JAWS, VoiceOver) activate a `role="button"` element by
 * dispatching a click, not a keydown. `pointer-events: none` means a real pointer
 * click never reaches this rect — only a programmatic or assistive-technology-
 * dispatched one does — so wiring `onClick` here cannot double-fire with the chart's
 * own click handler.
 *
 * @param {{band: import('../../components/eventBands.js').EventBand, index?: number,
 *   onSelectRpm: (rpm: number) => void, x?: number, y?: number,
 *   width?: number, height?: number, focusable?: boolean}} props
 * @returns {React.ReactElement}
 */
function Band({ band, index = 0, onSelectRpm, x, y, width, height, focusable = true }) {
  // `ReferenceArea.render` returns null only when neither `rect` nor `shape` is
  // present; with a `shape` given, a `getRect` that comes back null still reaches
  // here with x/y/width/height all undefined. Rendering that would be a phantom
  // focusable button sitting at the origin.
  if (width == null) return null;
  const activate = () => onSelectRpm(Math.round((band.rpmStart + band.rpmEnd) / 2));
  // A single-point event (rpmStart === rpmEnd) is a real, zero-width span — true to
  // the data — but a zero-width rect is nothing for a sighted mouse user to aim at.
  // Widened here, at paint time only: `eventBands`' span is what the chart-click and
  // log-highlight matching use, and widening it there would make the log highlight
  // RPMs the player never actually clicked.
  const drawnWidth = Math.max(Number(width) || 0, 3);
  const single = band.rpmStart === band.rpmEnd;
  // The band's solid bar along the top of the plot, one step lower for each finding, so two over
  // the same speeds both show. The tint under it is faint: the curves are what is read here.
  const barY = Number(y) + (index % 6) * 6;
  return (
    <>
    <path className={styles.bandBar} data-of={band.tone} d={`M${Number(x)} ${barY}h${drawnWidth}v4h${-drawnWidth}z`} pointerEvents="none" aria-hidden="true" />
    <rect
      x={x} y={y} width={drawnWidth} height={height}
      className={styles.band} data-tone={band.tone}
      fillOpacity={0.05} strokeOpacity={0}
      pointerEvents="none"
      tabIndex={focusable ? 0 : -1} role="button"
      aria-hidden={focusable ? undefined : 'true'}
      aria-label={single
        ? `${band.msg}, at ${band.rpmStart} RPM`
        : `${band.msg}, ${band.rpmStart} to ${band.rpmEnd} RPM`}
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        activate();
      }}
    />
    </>
  );
}

/* The dyno charts' shared drawing: gridlines across only (values are read across), speed
   along the bottom in thousands, quiet axes, and a tooltip that names its units. */
const GRID = { stroke: 'var(--line)', vertical: false };
/** One formatter, kept: `toLocaleString` with options makes a new one for every tick of every frame of a pull. */
const THOUSANDS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const RPM_AXIS = {
  dataKey: 'rpm', type: /** @type {const} */ ('number'), stroke: 'var(--line-hi)', tickLine: false,
  tick: { fill: 'var(--ink2)', fontSize: 11 }, tickFormatter: (v) => `${THOUSANDS.format(Number(v) / 1000)}k`,
};
/** Ticks every 1000 rpm across the chart, as a dyno sheet marks them. */
const rpmTicks = (hi) => { const t = []; for (let r = 2000; r <= hi; r += 1000) t.push(r); return t; };
/**
 * A value axis that ends on a round number, with round steps (1, 2 or 5 times a power of
 * ten, about four of them): 0, 70, 140 is a scale nobody reads off.
 * @param {number} top the largest value plotted
 */
function niceScale(top) {
  const rough = Math.max(top, 1) / 4; const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= rough) ?? 10 * mag;
  const max = Math.ceil(top / step) * step;
  return { domain: [0, max], ticks: Array.from({ length: Math.round(max / step) + 1 }, (_, k) => k * step) };
}
/**
 * The mixture axis: at least two ratios tall, on half-ratio steps. Left to 'auto', a pull
 * held within 0.2 of its target filled the chart and repeated 12.7 down the axis, so a 1%
 * wander read as a miss.
 * @param {Array<object>} rows the chart data, with `afr` and `afrCommanded`
 */
export function afrScale(rows) {
  const vals = rows.flatMap((d) => [d.afr, d.afrCommanded]).filter(Number.isFinite);
  if (!vals.length) return { domain: [10, 15], ticks: [10, 11, 12, 13, 14, 15] };
  let lo = Math.min(...vals); let hi = Math.max(...vals);
  const mid = (lo + hi) / 2;
  if (hi - lo < 2) { lo = mid - 1; hi = mid + 1; }
  lo = Math.floor(lo * 2) / 2; hi = Math.ceil(hi * 2) / 2;
  const step = hi - lo > 4 ? 1 : 0.5;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 10) / 10);
  return { domain: [lo, hi], ticks };
}
/** How far the measured mixture sits from the one asked for, as a tuner reads it: 1% lean. */
function afrMiss(d) {
  if (!Number.isFinite(d.afrCommanded) || d.afrCommanded <= 0) return '';
  const pct = (d.afr / d.afrCommanded - 1) * 100;
  if (Math.abs(pct) < 0.5) return ', on target';
  return `, ${Math.abs(pct).toFixed(1)}% ${pct > 0 ? 'lean' : 'rich'}`;
}
/** Over the plot and at its left edge, where it is read first. */
const LEGEND = /** @type {const} */ ({ verticalAlign: 'top', align: 'left', height: 28, iconType: 'plainline', wrapperStyle: { fontSize: 12.5, paddingLeft: 26 } });
const VALUE_AXIS = { stroke: 'var(--line-hi)', tickLine: false, axisLine: false, tick: { fill: 'var(--ink2)', fontSize: 11 } };
const TOOLTIP = {
  contentStyle: { background: 'var(--panel2)', border: '1px solid var(--line-hi)', borderRadius: 6, fontSize: 12, padding: '6px 10px' },
  labelStyle: { color: 'var(--ink)', fontWeight: 600, marginBottom: 2 },
  itemStyle: { padding: 0, fontVariantNumeric: 'tabular-nums' },
  labelFormatter: (v) => `${Number(v).toLocaleString('en-US')} rpm`,
  cursor: { stroke: 'var(--ink2)', strokeDasharray: '3 3' },
};

/**
 * @param {object} props
 * @param {Array<object>} props.chartData the shell's, shared with TUNE's ECU screen
 * @param {{redline: number}} props.engineDerived the shell's — see file header
 * @param {string|null} [props.ghostLabel] what to call the comparison series in the
 *   legend, or null/undefined to draw no ghost at all — see `ghostLabel` in runLog.js
 * @param {import('../../components/eventBands.js').EventBand[]} [props.bands]
 * @param {number} [props.wholePullCount] how many findings have no RPM at all
 * @param {(rpm: number|null) => void} [props.onSelectRpm]
 * @param {boolean} [props.running] a pull is drawing: the cursor follows the sweep
 * @param {{ambientC?: number, altitudeM?: number}} [props.air] the air the pull was made in
 * @param {boolean} [props.boosted] a turbo or supercharger is fitted
 * @returns {React.ReactElement}
 */
export function ResultScreen({ chartData, engineDerived, ghostLabel, bands = [], wholePullCount = 0, onSelectRpm = () => {}, running = false, air, boosted = false }) {
  // The live tach needle and this chart's RPM axis both used to top out at a
  // hardcoded 7500 — correct only for the one preset whose redline happened to
  // match it. 1.05x redline gives the sweep's last point a little headroom
  // without the axis running away for a low-redline build.
  const dynoChartMaxRpm = engineDerived.redline * 1.05;
  // The value axis rounded to the tallest of everything drawn, the previous pull included.
  // chartData arrives in the units on screen (EcuLab converts it); only labels are set here.
  const U = useUnits();
  const whp = U.metric ? 'Wheel kW' : 'Wheel hp';
  const powerScale = niceScale(Math.max(1, ...chartData.flatMap((d) => [d.hp, d.torque, d.prevHp, d.prevTorque].filter((v) => Number.isFinite(v)))));

  // The dyno cursor. Dyno software reads a curve at one speed: a line you drag along it, the
  // power and torque at that speed beside it.
  const [picked, setPicked] = useState(/** @type {number|null} */ (null));
  const drag = useRef({ down: false, moved: false });
  const first = chartData[0]?.rpm ?? 1500;
  const last = chartData.at(-1)?.rpm ?? first;
  const peakAt = chartData.reduce((b, d) => (d.hp > (b?.hp ?? -Infinity) ? d : b), null)?.rpm ?? last;
  const sweeping = !!running;
  // The two peaks, marked on the curves as a dyno sheet marks them.
  const peakOf = (/** @type {'hp'|'torque'} */ k) => chartData.reduce((b, d) => (d[k] > (b?.[k] ?? -Infinity) ? d : b), null);
  const peaks = sweeping || chartData.length < 2 ? [] : /** @type {const} */ ([['hp', 'var(--acc-ink)', U.metric ? 'kW' : 'whp'], ['torque', 'var(--data2)', U.torqueUnit]])
    .map(([k, colour, unit]) => ({ k, colour, unit, d: peakOf(k) })).filter((p) => Number.isFinite(p.d?.[p.k]));
  // The slider's thumb stands under the cursor's line: the track covers the speeds pulled, on the chart's own axis.
  const onAxis = (/** @type {number} */ r) => Math.min(1, Math.max(0, (r - 1500) / Math.max(1, dynoChartMaxRpm - 1500)));
  const cursorRpm = sweeping ? last : Math.min(last, Math.max(first, picked ?? peakAt));
  // Dyno sheets state their correction. The curve here is what the wheels made that day.
  const airDay = envFrom(air);
  const cf = saeJ1349Factor(airDay);
  const peakHp = Math.max(...chartData.map((d) => d.hp).filter(Number.isFinite), 0);
  const afrAxis = useMemo(() => afrScale(chartData), [chartData]);
  const at = chartData.reduce((b, d) => (!b || Math.abs(d.rpm - cursorRpm) < Math.abs(b.rpm - cursorRpm) ? d : b), null);
  const moveTo = (state) => { const r = Number(state?.activeLabel); if (Number.isFinite(r)) setPicked(r); };
  const dragProps = {
    onMouseDown: (state) => { drag.current = { down: true, moved: false }; moveTo(state); },
    onMouseMove: (state) => { if (drag.current.down) { drag.current.moved = true; moveTo(state); } },
    onMouseUp: () => { drag.current.down = false; },
    onMouseLeave: () => { drag.current.down = false; },
  };

  // Shared by both charts below — see `resolveBandRpm`'s own doc for why the decision
  // lives there rather than inline here, and why it resolves by RPM rather than by band.
  // A drag that ends over a band is the cursor being moved, not a click on the band.
  const handleChartClick = (state) => {
    if (drag.current.moved) { drag.current.moved = false; return; }
    const rpm = resolveBandRpm(state?.activeLabel, bands);
    if (rpm !== null) onSelectRpm(rpm);
  };
  const cursorLine = (yAxisId) => (at ? <ReferenceLine x={at.rpm} {...(yAxisId ? { yAxisId } : {})} stroke="var(--ink)" strokeWidth={1.2} strokeDasharray="4 3" ifOverflow="extendDomain" /> : null);

  return (
    <>
      <Panel tight title="Power and torque against rpm" className={styles.panel} data-tour="dyno-power">
        {at && (
          <div className={styles.cursorRead} aria-live="polite" data-testid="dyno-cursor">
            <span className={styles.cursorRpm}>{at.rpm.toLocaleString('en-US')} <small>rpm</small></span>
            <span className={styles.cursorHp}>{Math.round(at.hp)} <small>{U.metric ? 'kW' : 'whp'}</small></span>
            <span className={styles.cursorTq}>{Math.round(at.torque)} <small>{U.torqueUnit}</small></span>
            {Number.isFinite(at.prevHp) && <span className={styles.cursorPrev}>{at.hp - at.prevHp >= 0 ? '+' : ''}{Math.round(at.hp - at.prevHp)} vs {ghostLabel}</span>}
          </div>
        )}
        <div className={styles.plot} data-chart="power">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            // The spark axis below takes 36 px at the right; the same room here keeps one rpm at one
            // place on both charts.
            data={chartData} margin={{ top: 4, right: 48, left: -14, bottom: 0 }}
            onClick={handleChartClick} {...dragProps}
          >
            <CartesianGrid {...GRID} />
            <XAxis {...RPM_AXIS} domain={[1500, dynoChartMaxRpm]} ticks={rpmTicks(dynoChartMaxRpm)} />
            <YAxis {...VALUE_AXIS} width={44} {...powerScale} />
            {cursorLine(null)}
            <Tooltip {...TOOLTIP} formatter={(v, name) => [Math.round(Number(v)), /torque$/i.test(String(name)) ? `${name}, ${U.torqueUnit}` : `${name}, ${U.powerUnit}`]} />
            {/* Above the chart, where it is read first: at the foot of a small screen it was missed. */}
            <Legend {...LEGEND} />
            {bands.map((b, i) => (
              <ReferenceArea
                key={b.id} x1={b.rpmStart} x2={b.rpmEnd}
                shape={(shapeProps) => <Band {...shapeProps} band={b} index={i} onSelectRpm={onSelectRpm} />}
              />
            ))}
            {ghostLabel && <Line dataKey="prevHp" name={`${ghostLabel}, wheel ${U.metric ? 'kW' : 'hp'}`} stroke="var(--acc)" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.5} dot={false} isAnimationActive={false} />}
            {ghostLabel && <Line dataKey="prevTorque" name={`${ghostLabel}, torque`} stroke="var(--data2)" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.5} dot={false} isAnimationActive={false} />}
            <Line dataKey="hp" name={whp} stroke="var(--acc)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="torque" name="Torque" stroke="var(--data2)" strokeWidth={2} dot={false} isAnimationActive={false} />
            {peaks.map((p) => (
              <ReferenceDot
                key={p.k} x={p.d.rpm} y={p.d[p.k]} r={3} fill="var(--panel2)" stroke={p.colour} strokeWidth={1.5}
                label={{ value: `${Math.round(p.d[p.k])} ${p.unit}`, position: 'top', offset: 9, fill: p.colour, fontSize: 12, fontWeight: 700, ...(at?.rpm === p.d.rpm ? { dx: -36 } : {}) }} // beside the cursor's line, not under it
              />
            ))}
            {at && <ReferenceDot x={at.rpm} y={at.hp} r={4.5} fill="var(--acc)" stroke="var(--bg)" strokeWidth={2} />}
            {at && <ReferenceDot x={at.rpm} y={at.torque} r={4.5} fill="var(--data2)" stroke="var(--bg)" strokeWidth={2} />}
          </LineChart>
        </ResponsiveContainer>
        </div>
        {bands.length > 0 && !sweeping && (
          <ul className={styles.bandKey} aria-hidden="true">
            {bands.map((b) => (
              <li key={b.id} data-of={b.tone}>{b.msg}<span>{b.rpmStart === b.rpmEnd ? b.rpmStart.toLocaleString('en-US') : `${b.rpmStart.toLocaleString('en-US')} to ${b.rpmEnd.toLocaleString('en-US')}`} rpm</span></li>
            ))}
          </ul>
        )}
        {chartData.length > 1 && !sweeping && (
          <input
            type="range" className={styles.cursorSlider}
            style={{ marginLeft: `calc(22px + (100% - 78px) * ${onAxis(first).toFixed(4)})`, width: `calc(16px + (100% - 78px) * ${(onAxis(last) - onAxis(first)).toFixed(4)})` }} min={first} max={last} step={chartData[1].rpm - chartData[0].rpm}
            value={at?.rpm ?? first} onChange={(e) => setPicked(Number(e.target.value))}
            aria-label="Dyno cursor" aria-valuetext={at ? `${at.rpm} rpm, ${Math.round(at.hp)} ${U.metric ? 'kilowatts' : 'wheel horsepower'}, ${Math.round(at.torque)} ${U.torqueUnit}` : undefined}
          />
        )}
        {!sweeping && peakHp > 0 && (
          <div className={styles.correction} data-testid="dyno-correction">
            Uncorrected, {Math.round(airDay.ambientK - KELVIN_OFFSET)} °C and {airDay.baroKpa.toFixed(1)} kPa. SAE J1349 correction ×{cf.toFixed(3)}: peak {Math.round(peakHp * cf)} {U.metric ? 'kW' : 'whp'}.
            {boosted && Math.abs(cf - 1) > 0.03 && ' SAE over-corrects a boosted engine, which holds its boost whatever the weather.'}
          </div>
        )}
      </Panel>

      <Panel tight title="Air-fuel ratio, asked for and measured, and spark timing" className={styles.panel} data-tour="dyno-afr-timing">
        {at && Number.isFinite(at.afr) && (
          <div className={styles.cursorRead}>
            <span className={styles.cursorRpm}>{at.rpm.toLocaleString('en-US')} <small>rpm</small></span>
            <span className={styles.cursorHp}>{Number(at.afr).toFixed(1)} <small>:1 measured</small></span>
            <span className={styles.cursorPrev}>{Number(at.afrCommanded).toFixed(1)}:1 asked{afrMiss(at)}</span>
            <span className={styles.cursorTq}>{Number(at.timing).toFixed(1)}<small>° spark</small></span>
          </div>
        )}
        <div className={styles.plot} data-chart="afr">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}
            onClick={handleChartClick} {...dragProps}
          >
            <CartesianGrid {...GRID} />
            <XAxis {...RPM_AXIS} domain={[1500, dynoChartMaxRpm]} ticks={rpmTicks(dynoChartMaxRpm)} />
            {cursorLine('afr')}
            {/* Mixture and spark on their own scales: on one axis, AFR around 12 against
                timing up to 30 degrees drew the mixture as a flat line. */}
            <YAxis {...VALUE_AXIS} yAxisId="afr" width={44} interval={0} {...afrAxis} tickFormatter={(v) => Number(v).toFixed(1)} />
            <YAxis {...VALUE_AXIS} yAxisId="deg" orientation="right" width={36} tickFormatter={(v) => `${v}°`} />
            <Tooltip {...TOOLTIP} formatter={(v, name) => [Number(v).toFixed(1), /Timing/.test(String(name)) ? `${name}, ° BTDC` : `${name}, :1`]} />
            <Legend {...LEGEND} />
            {bands.map((b, i) => (
              <ReferenceArea
                key={b.id} x1={b.rpmStart} x2={b.rpmEnd} yAxisId="afr"
                // This chart's bands are the second copy of every event — see the
                // power and torque chart above for the first. Both stay visible (the
                // overlap is the intended visual), but only one copy should be a tab
                // stop: two focusable nodes per event with identical accessible names
                // would double every announcement in the a11y tree.
                shape={(shapeProps) => <Band {...shapeProps} band={b} index={i} onSelectRpm={onSelectRpm} focusable={false} />}
              />
            ))}
            <Line yAxisId="afr" dataKey="afrCommanded" name="AFR commanded" stroke="var(--ink2)" strokeDasharray="3 3" dot={false} isAnimationActive={false} />
            {/* Series identity colours, not status: both lines are on screen for
                every pull, so green and amber here reported a health this chart
                never measures. */}
            <Line yAxisId="afr" dataKey="afr" name="AFR actual" stroke="var(--acc)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line yAxisId="deg" dataKey="timing" name="Timing used" stroke="var(--data2)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
        </div>
      </Panel>

      {wholePullCount > 0 && (
        <button type="button" className={styles.wholePull} onClick={() => onSelectRpm(null)}>
          {/* The verb agrees as well as the noun: pluralising only `finding` left
              the singular reading "1 finding apply to the whole pull". */}
          {wholePullCount === 1
            ? '1 finding applies to the whole pull: open the log'
            : `${wholePullCount} findings apply to the whole pull: open the log`}
        </button>
      )}
    </>
  );
}
