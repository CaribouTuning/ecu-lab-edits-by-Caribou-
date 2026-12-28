/**
 * The Physics app's engine breakdown: the player's own engine, every part of it, running, and
 * taken apart with a slider. Tap a part, or pick it from the list, for what it does, its numbers
 * on this engine now and what a wrong tune does to it.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useStage } from './useStage.js';
import { cylinderModel, EngineCutaway } from './EngineCutaway.jsx';
import { crankTicks, Plot } from './Plot.jsx';
import { fixed as f } from '../format.js';
import { cycleOf, strokeOf, teardownPlan, valveMotion } from '../world/teardown/plan.js';
import { partsOf, SYSTEMS } from '../world/teardown/parts.js';

import apps from './Apps.module.css';
import styles from './Breakdown.module.css';

const loadScene = () => import('../world/teardown/scene.js');

/** Parts in sight on the whole engine: choosing any other looks through the castings to it. */
const OUTSIDE = new Set(['block', 'head', 'covers', 'pan', 'timingCover', 'intake', 'throttles', 'exhaustManifold', 'turbine', 'compressor', 'chra', 'wastegate', 'blower', 'coils', 'damper', 'flywheel', 'filter', 'rail', 'hpfp', 'waterPump', 'vvelControl']);
const VIEWS = /** @type {const} */ ([['solid', 'Whole'], ['xray', 'X-ray'], ['section', 'Section']]);
/** Where to stand: yaw and pitch, radians. The engine's front is towards -x. */
const STANDS = /** @type {const} */ ([['Three-quarter', -0.62, 0.3], ['Front', -Math.PI / 2, 0.08], ['Intake side', 0, 0.12], ['Exhaust side', Math.PI, 0.12], ['Above', -0.35, 1.15]]);
/** The speed slider runs from a thousandth of real speed to all of it. */
const speedOf = (/** @type {number} */ s) => 10 ** (3 * (s / 100 - 1));
const speedName = (/** @type {number} */ k) => (k > 0.97 ? 'real speed' : `1/${Math.round(1 / k)} of real speed`);
const PART_OF = { piston: 'Pistons', bearing: 'Bearings', valve: 'Valves' };

/**
 * @param {object} props
 * @param {any} props.engineConfig @param {any} props.derived
 * @param {import('../world/models/engine.js').EngineSpec} [props.spec] what is bolted to it
 * @param {string|null} [props.engineId] the preset it started as, for what is known of the real one
 * @param {any} props.point the pull's record at the chosen speed and throttle
 * @param {number} [props.advance] the intake cam's position there, degrees
 * @param {any} props.gx the gas exchange there
 * @param {{phi: number[], bar: number[], burned: number[]}|null} [props.trace] the four strokes' pressure
 * @param {{piston: number, bearing: number, valve: number}|null} [props.health] life left, percent
 * @param {(() => void)|null} [props.onWear] open the wear page
 */
export function Breakdown({ engineConfig, derived, spec, engineId = null, point, advance = 0, gx, trace = null, health = null, onWear = null }) {
  // The engine as it is to be drawn: made again only when the engine itself changes, not with every speed.
  const key = JSON.stringify([engineConfig, engineId, spec?.turbo, spec?.twinTurbo, spec?.supercharger, spec?.headers]);
  const plan = useMemo(() => teardownPlan(engineConfig, { id: engineId, turbo: !!spec?.turbo, turbos: spec?.twinTurbo ? 2 : 1, supercharger: !!spec?.supercharger, headers: !!spec?.headers, derived }), [key]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the content
  const parts = useMemo(() => partsOf(plan), [plan]);

  const still = useMemo(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const [playing, setPlaying] = useState(!still);
  const [slow, setSlow] = useState(30);
  const [amount, setAmount] = useState(0);
  const [view, setView] = useState(/** @type {'solid'|'xray'|'section'} */ ('solid'));
  const [only, setOnly] = useState(/** @type {string[]} */ ([]));
  const [picked, setPicked] = useState(/** @type {string|null} */ (null));
  const [chosen, setChosen] = useState(1);
  const [lift, setLift] = useState(/** @type {number|null} */ (null));
  const [shut, setShut] = useState(false);
  const cyl = Math.min(chosen, plan.count);
  const range = plan.liftRange;
  const setting = range ? Math.min(range.max, Math.max(range.min, lift ?? range.max)) : null;

  const motion = useMemo(() => valveMotion(plan.cfg, { intakeCamAdvanceDeg: advance, headers: plan.headers, ...(setting != null ? { lift: setting } : {}) }), [plan, advance, setting]);
  const throttle = Math.min(1, Math.max(0, ((point.map ?? 100) - 20) / 80));
  const tune = useMemo(() => ({ lift: setting, shut: shut && plan.deac, throttle }), [setting, shut, plan, throttle]);
  const gas = useMemo(() => (trace && gx ? cylinderModel({ bore: plan.bore, stroke: plan.stroke, cr: derived.compression, timing: point.timing ?? 20, trace, gx }) : null), [trace, gx, plan, derived.compression, point.timing]);
  const fire = useMemo(() => (gas ? { burned: gas.burned, spark: gas.sparkPhi } : null), [gas]);

  // The angle is the 3D view's own, every frame; the page's numbers read it a few times a second.
  const [phi, setPhi] = useState(330);
  const marker = useRef(/** @type {SVGLineElement|null} */ (null));
  const xOf = useRef(/** @type {(v: number) => number} */ ((v) => v));
  const told = useRef(0);
  const cylRef = useRef(plan.cyls[cyl - 1]); cylRef.current = plan.cyls[cyl - 1];
  const mark = useCallback((/** @type {number} */ now) => {
    const x = xOf.current(cycleOf(cylRef.current, now)).toFixed(1);
    marker.current?.setAttribute('x1', x); marker.current?.setAttribute('x2', x);
  }, []);
  const onTurn = useCallback((/** @type {number} */ now) => {
    mark(now);
    const t = window.performance.now();
    if (t - told.current > 120) { told.current = t; setPhi(now); }
  }, [mark]);

  const rpm = point.rpm ?? 3000;
  const speed = playing ? rpm * 6 * speedOf(slow) : 0;
  const live = useRef(/** @type {import('../world/teardown/scene.js').Wish & {hold: Map<number, {x: number, y: number}>, moved: number}} */ (/** @type {any} */ ({ phi: 330, yaw: STANDS[0][1], pitch: STANDS[0][2], zoom: 1, hold: new Map(), moved: 0 })));
  Object.assign(live.current, { plan, motion, tune, fire, speed, amount, view, cyl, only, picked, onTurn, onPick: setPicked });
  // Standing still, the numbers are read at the exact angle it stopped at.
  useEffect(() => { if (!playing) { setPhi(live.current.phi); mark(live.current.phi); } }, [playing, cyl, mark]);
  const step = (/** @type {number} */ d) => { setPlaying(false); const v = (live.current.phi + d + 720) % 720; live.current.phi = v; setPhi(v); mark(v); };

  /** @type {React.MutableRefObject<any>} */
  const scene = useRef(null);
  const { canvasRef, failed, canvasKey, ready } = useStage((stage, mods) => {
    scene.current = mods.breakdownScene(stage, live);
    return scene.current;
  }, { real: true, hatch: false, load: loadScene });

  // ---- turning it: a drag, two fingers, or the arrow keys ----
  const turn = (/** @type {number} */ dx, /** @type {number} */ dy) => { const l = live.current; l.yaw -= dx * 0.009; l.pitch = Math.min(1.45, Math.max(-0.9, l.pitch + dy * 0.007)); };
  const zoomBy = (/** @type {number} */ k) => { const l = live.current; l.zoom = Math.min(6, Math.max(0.7, l.zoom * k)); };
  const onDown = (/** @type {React.PointerEvent<HTMLDivElement>} */ e) => { const l = live.current; if (!l.hold.size) l.moved = 0; l.hold.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = (/** @type {React.PointerEvent<HTMLDivElement>} */ e) => {
    const l = live.current; const was = l.hold.get(e.pointerId);
    if (!was) return;
    const dx = e.clientX - was.x; const dy = e.clientY - was.y; l.moved += Math.abs(dx) + Math.abs(dy);
    if (l.hold.size > 1) {
      const other = [...l.hold.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) { const d0 = Math.hypot(was.x - other.x, was.y - other.y); const d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y); if (d0 > 10) zoomBy(d1 / d0); turn(dx / 2, dy / 2); }
    } else turn(dx, e.pointerType === 'touch' ? 0 : dy);
    l.hold.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onUp = (/** @type {React.PointerEvent<HTMLDivElement>} */ e) => {
    const l = live.current; const had = l.hold.delete(e.pointerId);
    if (!had || e.type !== 'pointerup' || l.moved > 8 || l.hold.size) return;
    const box = e.currentTarget.getBoundingClientRect();
    scene.current?.pickAt((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  };
  const onKey = (/** @type {React.KeyboardEvent} */ e) => {
    const go = { ArrowLeft: [-22, 0], ArrowRight: [22, 0], ArrowUp: [0, 22], ArrowDown: [0, -22] }[e.key];
    if (go) { turn(go[0], go[1]); e.preventDefault(); } else if (e.key === '+' || e.key === '=') zoomBy(1.25); else if (e.key === '-') zoomBy(0.8);
  };

  const shown = only.length ? parts.filter((q) => only.includes(q.system)) : parts;
  const part = parts.find((q) => q.id === picked) ?? null;
  const isShut = shut && plan.deac && plan.cyls[cyl - 1].shuts;
  const now = { plan, phi, cyl, rpm, point, motion, pressure: gas?.pressure ?? null, shut: isShut };
  const here = cycleOf(plan.cyls[cyl - 1], phi);
  const facts = part ? part.figures(now) : [];
  const life = part?.wears && health ? health[part.wears] : null;
  const wave = useMemo(() => (trace ? trace.phi.map((d, i) => [d, trace.bar[i]]) : null), [trace]);
  const top = wave ? Math.ceil((Math.max(...wave.map((q) => q[1])) * 1.1) / 10) * 10 : 0;

  return (
    <div className={styles.split}>
      <div className={styles.stageCol}>
        {failed ? (
          <>
            <p className={apps.panelNote}>This device is not showing 3D, so here is one cylinder cut open. The parts and their numbers are all below.</p>
            {gx && trace ? <EngineCutaway bore={plan.bore} stroke={plan.stroke} cr={derived.compression} point={point} trace={trace} gx={gx} /> : null}
          </>
        ) : (
          <div className={styles.view} data-ready={ready ? '' : undefined}>
            <div className={styles.canvas} role="group" tabIndex={0} aria-label={`Your ${derived.configuration ?? 'engine'} in 3D, ${amount ? `${Math.round(amount * 100)}% taken apart` : 'assembled'}. Arrow keys turn it, plus and minus zoom.`}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey}>
              <canvas key={canvasKey} ref={canvasRef} />
            </div>
            {!ready && <span className={styles.wait}>Building your engine…</span>}
            {part && ready && <span className={styles.tag} aria-hidden="true">{part.name}</span>}
            <div className={styles.zoom} role="group" aria-label="Zoom">
              <button type="button" onClick={() => zoomBy(1.3)} aria-label="Zoom in">+</button>
              <button type="button" onClick={() => zoomBy(1 / 1.3)} aria-label="Zoom out">−</button>
            </div>
          </div>
        )}
        {!failed && (
          <>
            <label className={`${apps.ctl} ${styles.apart}`}>
              <span>Take it apart <b>{amount ? `${Math.round(amount * 100)} %` : 'assembled'}</b></span>
              <input type="range" min={0} max={100} step={1} value={Math.round(amount * 100)} onChange={(e) => setAmount(Number(e.target.value) / 100)} aria-label="Take it apart" aria-valuetext={amount ? `${Math.round(amount * 100)}% apart` : 'assembled'} />
            </label>
            <div className={styles.row}>
              <div className={apps.graphBtns} role="group" aria-label="View">
                {VIEWS.map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
              </div>
              <div className={apps.graphBtns} role="group" aria-label="Stand at">
                {STANDS.map(([name, yaw, pitch]) => <button key={name} type="button" onClick={() => { const l = live.current; const round = Math.PI * 2; l.yaw = yaw + Math.round((l.yaw - yaw) / round) * round; l.pitch = pitch; l.zoom = 1; }}>{name}</button>)}
              </div>
            </div>
            <div className={styles.row}>
              <div className={apps.graphBtns} role="group" aria-label="Crank">
                <button type="button" onClick={() => step(-10)} aria-label="Back 10 degrees">−10°</button>
                <button type="button" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Run'}</button>
                <button type="button" onClick={() => step(10)} aria-label="On 10 degrees">+10°</button>
              </div>
              <label className={`${apps.ctl} ${styles.speed}`}>
                <span>{f(rpm, 0)} rpm at <b>{speedName(speedOf(slow))}</b></span>
                <input type="range" min={0} max={100} step={1} value={slow} onChange={(e) => setSlow(Number(e.target.value))} aria-label="Playback speed" aria-valuetext={speedName(speedOf(slow))} />
              </label>
            </div>
          </>
        )}
        {(range || plan.deac) && (
          <div className={styles.row}>
            {range && plan.steps ? (
              <div className={apps.graphBtns} role="group" aria-label="Valve lift">
                <button type="button" aria-pressed={setting === 0} onClick={() => setLift(0)}>Small lobe</button>
                <button type="button" aria-pressed={setting === range.max} onClick={() => setLift(range.max)}>Full lobe</button>
              </div>
            ) : range ? (
              <label className={`${apps.ctl} ${styles.speed}`}>
                <span>Intake valve lift <b>{f(motion.inMax, 1)} mm</b></span>
                <input type="range" min={range.min} max={range.max} step={(range.max - range.min) / 50} value={setting ?? range.max} onChange={(e) => setLift(Number(e.target.value))} aria-label="Intake valve lift" aria-valuetext={`${f(motion.inMax, 1)} mm`} />
              </label>
            ) : null}
            {plan.deac && (
              <div className={apps.graphBtns} role="group" aria-label="Cylinder deactivation">
                <button type="button" aria-pressed={shut} onClick={() => setShut(!shut)}>Shut cylinders {plan.cfg.deac.cylinders.join(', ')}</button>
              </div>
            )}
          </div>
        )}
        {wave && (
          <Plot title={`Cylinder ${cyl} pressure, now`} sub={isShut ? 'shut down: its valves stay closed and it does not fire' : `${f(gas?.pressure(here), 1)} bar, on its ${strokeOf(here).toLowerCase()} stroke`}
            xLabel="crank angle, 360° is the firing TDC" yLabel="pressure, bar" xDomain={[0, 720]} yDomain={[0, top]} xTicks={crankTicks(0, 720).filter((t) => t.v % 180 === 0)} height={150}
            ariaLabel={`Pressure in cylinder ${cyl} through its four strokes; ${f(gas?.pressure(here), 1)} bar now`}>
            {({ x, y, Y0, Y1 }) => {
              xOf.current = x;
              return (
                <>
                  <polyline points={wave.map(([d, b]) => `${x(d).toFixed(1)},${y(b).toFixed(1)}`).join(' ')} className={apps.artLine} opacity={isShut ? 0.35 : 1} />
                  <line ref={marker} x1={x(cycleOf(plan.cyls[cyl - 1], live.current.phi))} x2={x(cycleOf(plan.cyls[cyl - 1], live.current.phi))} y1={Y0} y2={Y1} className={apps.plotCursor} />
                </>
              );
            }}
          </Plot>
        )}
        <div className={`${apps.graphBtns} ${styles.wrap}`} role="group" aria-label="Cylinder">
          {plan.cyls.map((c) => <button key={c.n} type="button" aria-pressed={cyl === c.n} onClick={() => setChosen(c.n)} aria-label={`Cylinder ${c.n}`}>{c.n}</button>)}
          <span className={styles.order}>fires {plan.order.join('-')}</span>
        </div>
      </div>

      <div className={styles.side}>
        <section className={styles.part} aria-label="The chosen part">
          {part ? (
            <>
              <h4>{part.name}{part.qty > 1 ? <small> × {part.qty}</small> : null}</h4>
              <p>{part.what}</p>
              {(facts.length > 0 || life != null) && (
                <dl className={apps.nums}>
                  {facts.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
                  {life != null && part.wears && <><dt>Life left</dt><dd>{f(life, 0)} %{onWear ? <> <button type="button" className={styles.link} onClick={onWear}>{PART_OF[part.wears]} in Engine wear</button></> : null}</dd></>}
                </dl>
              )}
              <p><b>If the tune is wrong:</b> {part.wrong}</p>
              {part.typical && <p className={styles.fine}>{part.typical}</p>}
            </>
          ) : <p>Tap a part of the engine, or pick one below. {parts.length} kinds of part, {parts.reduce((n, q) => n + q.qty, 0)} pieces.</p>}
        </section>
        <div className={`${apps.graphBtns} ${styles.wrap}`} role="group" aria-label="Show only">
          <button type="button" aria-pressed={!only.length} onClick={() => setOnly([])}>Everything</button>
          {SYSTEMS.filter((s) => parts.some((q) => q.system === s.id)).map((s) => (
            <button key={s.id} type="button" aria-pressed={only.includes(s.id)} onClick={() => setOnly((o) => (o.includes(s.id) ? o.filter((q) => q !== s.id) : [...o, s.id]))}>{s.name}</button>
          ))}
        </div>
        <div className={styles.list} role="group" aria-label="Every part">
          {SYSTEMS.filter((s) => shown.some((q) => q.system === s.id)).map((s) => (
            <div key={s.id}>
              <h5>{s.name}</h5>
              <ul>
                {shown.filter((q) => q.system === s.id).map((q) => (
                  <li key={q.id}><button type="button" aria-pressed={picked === q.id} onClick={() => { const on = picked !== q.id; setPicked(on ? q.id : null); if (on && !OUTSIDE.has(q.id) && view === 'solid' && amount < 0.3) setView('xray'); }}><span>{q.name}</span>{q.qty > 1 ? <small>{q.qty}</small> : null}</button></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default Breakdown;
