/**
 * What is inside the engine on the bench and where it sits, worked out from its own
 * configuration: plain data and no three.js, so the part list, the tests and the 3D model all
 * read the same engine.
 *
 * Millimetres and degrees throughout. The crankshaft lies along x with the front of the engine
 * at -x, y is up. Every bank has its own frame: x along the crank, u up the bores from the
 * crank's centre line, w across, with the intake side always at +w (a bank whose intake is on
 * the other side is the same castings turned end for end, `flip`).
 *
 * Bore, stroke, rod length, chamber volume, valve sizes, lifts and timing are the simulator's.
 * Wall thicknesses, cylinder spacing and the shapes of the castings are not in it: they are
 * proportions typical of such an engine, and each part's note says so.
 */

import { CYL_COUNT, COEFF, hasBalanceShafts, intakeValvesFor, bankCount, breathingGeometry, deriveEngine, frictionGeometry, liftRangeOf, MAIN_BEARINGS } from '../../../sim/index.js';
import { liftShare } from '../../../sim/breathing.js';
import { FIRING } from '../../desk/cutawayParts.jsx';

export const RAD = Math.PI / 180;

/**
 * What is well known of the catalogue's engines and is not in their configuration: which way
 * the timing drive goes, how the cylinders are numbered, where the turbos sit. Matched on the
 * preset the engine started from.
 * @type {Array<[RegExp, {order?: number[], block?: number, drive?: 'chain'|'belt', driveEnd?: 'front'|'rear', hotV?: boolean, throttles?: number, gasketManifold?: boolean, hemi?: boolean, coated?: string, numbering?: 'alternate'|'bank', name?: string}]>}
 */
const KNOWN = [
  [/^vq3[57](hr|vhr)/, { drive: 'chain', throttles: 2 }],
  [/^vq35/, { drive: 'chain' }],
  [/^n54/, { drive: 'chain' }],
  [/^b58-m1/, { drive: 'chain', driveEnd: 'rear', gasketManifold: true, coated: 'an iron layer sprayed on by electric arc' }],
  [/^b58/, { drive: 'chain', driveEnd: 'rear', coated: 'an iron layer sprayed on by electric arc' }],
  [/^ea888/, { drive: 'chain', gasketManifold: true }],
  [/^(ls|lq|lm|lr)\d/, { drive: 'chain' }],
  [/^hemi/, { drive: 'chain', hemi: true, order: [1, 8, 4, 3, 6, 5, 7, 2] }],
  [/^fa20/, { drive: 'chain' }],
  [/^ej/, { drive: 'belt' }],
  [/^9a2/, { drive: 'chain', coated: 'an iron layer sprayed on as plasma' }],
  [/^audi-25/, { drive: 'chain', driveEnd: 'rear', coated: 'an iron layer sprayed on as plasma' }],
  [/^audi-40/, { drive: 'chain', driveEnd: 'rear', hotV: true, numbering: 'bank', coated: 'the block\'s own high-silicon alloy' }],
  [/^m156/, { drive: 'chain', numbering: 'bank', order: [1, 5, 4, 2, 6, 3, 7, 8], coated: 'an iron layer sprayed on by electric arc' }],
  [/^m177/, { drive: 'chain', numbering: 'bank', order: [1, 5, 4, 2, 6, 3, 7, 8], hotV: true, throttles: 2, coated: 'an iron layer sprayed on by electric arc' }],
  [/rb26/, { drive: 'belt', throttles: 6 }],
  [/2jz/, { drive: 'belt' }],
];

/** Half the angle between the banks, degrees. */
const HALF_VEE = { V6: 30, V8: 45, H4: 90, H6: 90 };

const wrap720 = (d) => ((d % 720) + 720) % 720;

/**
 * Where the piston and rod are, by the slider-crank the cycle model uses.
 * @param {number} r crank throw @param {number} l rod length, mm @param {number} deg crank angle from this cylinder's TDC
 * @returns {{pin: number, tilt: number, u: number, w: number}} the piston pin's height above the
 *   crank's centre, the rod's lean (radians) and where the crankpin is
 */
export function sliderCrank(r, l, deg) {
  const a = deg * RAD;
  const u = r * Math.cos(a);
  const w = r * Math.sin(a);
  return { pin: u + Math.sqrt(l * l - w * w), tilt: -Math.asin(w / l), u, w };
}

/** Piston speed, m/s, positive on the way up. @param {number} r @param {number} l @param {number} deg @param {number} rpm */
export function pistonSpeedMs(r, l, deg, rpm) {
  const a = deg * RAD;
  const s = r * Math.sin(a);
  return (-(s + (s * r * Math.cos(a)) / Math.sqrt(l * l - s * s)) * rpm * 2 * Math.PI) / 60 / 1000;
}

/**
 * Valve lift through the cycle at the cams' position now, mm: the gas exchange's own events and
 * lobe shape.
 * @param {any} cfg @param {{intakeCamAdvanceDeg?: number, exhaustCamRetardDeg?: number, headers?: boolean, lift?: number|null}} [phase]
 */
export function valveMotion(cfg, phase = {}) {
  const g = breathingGeometry(cfg, phase);
  const e = g.events;
  const inMax = (g.intakeLiftM ?? g.liftPerDia * g.intakeValveM) * 1000;
  const exMax = (g.exhaustLiftM ?? g.liftPerDia * g.exhaustValveM) * 1000;
  const inRamp = { rampShare: e.rampShare, rampLiftShare: e.rampLiftShare };
  const exRamp = { rampShare: e.exhaustRampShare, rampLiftShare: e.exhaustRampLiftShare };
  /** @param {number} open @param {number} shut @param {number} max @param {any} ramp */
  const lift = (open, shut, max, ramp) => (/** @type {number} */ phi) => max * liftShare(wrap720(phi - open) / (shut - open), ramp);
  return {
    /** Lift against crank angle, 0 at the TDC of the gas exchange, 360 at the firing TDC. */
    intake: lift(e.ivo, e.ivc, inMax, inRamp), exhaust: lift(e.evo, e.evc, exMax, exRamp),
    inMax, exMax, inCentre: (e.ivo + e.ivc) / 2, exCentre: (e.evo + e.evc) / 2,
    inSeatDeg: e.ivc - e.ivo, exSeatDeg: e.evc - e.evo, inRamp, exRamp, events: e,
    intakeValveMm: g.intakeValveM * 1000, exhaustValveMm: g.exhaustValveM * 1000, runnerMm: g.runnerLengthM * 1000,
  };
}

/**
 * @typedef {object} Cyl
 * @property {number} n its number @property {number} bank 0 or 1 @property {number} x along the crank, mm
 * @property {number} fires crank degrees after cylinder 1 @property {number} pinDeg its crankpin's angle with cylinder 1 at TDC
 * @property {boolean} shuts the engine computer can shut it
 */

/**
 * The engine as it is to be drawn.
 * @param {any} cfg engine config
 * @param {{id?: string|null, turbo?: boolean, turbos?: number, supercharger?: boolean, headers?: boolean, derived?: any}} [build]
 */
export function teardownPlan(cfg, build = {}) {
  const d = build.derived ?? deriveEngine(cfg);
  const layout = /** @type {keyof typeof CYL_COUNT} */ (cfg.configuration in CYL_COUNT ? cfg.configuration : 'V6');
  const known = KNOWN.find(([re]) => re.test(String(build.id ?? '')))?.[1] ?? {};
  const count = CYL_COUNT[layout];
  const kind = /** @type {'I'|'V'|'H'} */ (layout[0]);
  const banks = bankCount(layout);
  const { bore, stroke } = cfg;
  const S = bore / 90; // the castings' scale
  const crank = stroke / 2;
  const rod = crank * COEFF.ROD_RATIO;
  const fr = frictionGeometry(d);
  const valvetrain = cfg.valvetrain ?? 'dohc';
  const follower = d.follower ?? (valvetrain === 'dohc' ? 'flat' : 'roller');
  const turbo = !!build.turbo;
  const turbos = turbo ? Math.max(1, build.turbos ?? 1) : 0;

  // ---- cylinders ----
  const order = cfg.deac?.firingOrder ?? known.order ?? FIRING[layout];
  const half = HALF_VEE[layout] ?? 0;
  const numbering = known.numbering ?? (layout === 'H6' ? 'bank' : 'alternate');
  const perBank = count / banks;
  const journal = { main: fr.mainD, rod: fr.rodD };
  // Two rods share a crankpin in a V; every other layout has a throw to itself.
  const rodW = kind === 'V' ? 20 * S : 24 * S;
  const pitch = kind === 'H' ? Math.max(bore * 1.14, 100 * S) : bore * (kind === 'V' ? 1.11 : 1.085);
  const stagger = kind === 'I' ? 0 : kind === 'V' ? rodW + 1 : pitch / 2;
  // Which way each bank leans, the first being cylinder 1's. An American V8 numbers the driver's side
  // odd; Nissan, Audi and Mercedes start on the passenger's, and so does Subaru. Porsche counts the left bank first.
  const lean1 = kind === 'I' ? 0 : layout === 'V8' && numbering === 'alternate' ? half : -half;
  const hotV = kind === 'V' && turbo && !!known.hotV;
  /** @type {{lean: number, flip: 1|-1, x: number}[]} */
  const bankList = Array.from({ length: banks }, (_, b) => {
    const lean = b === 0 ? lean1 : -lean1;
    // Intake in the valley (on top of a boxer); a hot V turns its heads round.
    const inside = lean >= 0 ? -1 : 1;
    const flip = /** @type {1|-1} */ (kind === 'I' ? 1 : hotV ? -inside : inside);
    return { lean, flip, x: banks === 1 ? 0 : (b === 0 ? -1 : 1) * stagger / 2 };
  });
  const fires = (n) => (order.indexOf(n) * 720) / count;
  /** @type {Cyl[]} */
  const cyls = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const bank = banks === 1 ? 0 : numbering === 'bank' ? (n > perBank ? 1 : 0) : (n + 1) % 2;
    const row = banks === 1 ? i : numbering === 'bank' ? i % perBank : Math.floor(i / 2);
    const step = kind === 'H' ? pitch : pitch;
    return {
      n, bank, fires: fires(n), shuts: !!cfg.deac?.cylinders?.includes(n),
      x: (row - (perBank - 1) / 2) * step + bankList[bank].x,
      pinDeg: wrap720(bankList[bank].lean - fires(n)) % 360,
    };
  });

  // ---- the bottom end ----
  const mains = MAIN_BEARINGS[layout];
  const compH = bore * 0.33; // piston pin to crown
  const deck = crank + rod + compH; // the crown is level with the deck at TDC
  const jugHalf = bore / 2 + 15 * S;
  let jugFoot = Math.max(crank + 26 * S, deck - stroke - compH - 0.24 * bore);
  if (kind === 'V') jugFoot = Math.max(jugFoot, (jugHalf / Math.tan(half * RAD)) + 2);
  const span = (perBank - 1) * pitch; // first bore to last, one bank
  const len = span + bore + 30 * S;
  const mainAt = Array.from({ length: mains }, (_, i) => {
    const xs = [...new Set(cyls.map((c) => c.x))].sort((a, b) => a - b);
    if (kind === 'V') return (i - (mains - 1) / 2) * pitch;
    const step = kind === 'H' ? pitch / 2 : pitch;
    return kind === 'H' || kind === 'I' ? xs[0] - step / 2 + i * step : 0;
  });
  const mainW = kind === 'H' ? 17 * S : 22 * S;

  // ---- the head ----
  const vm = valveMotion(cfg, { headers: build.headers });
  const vpc = cfg.valvesPerCyl ?? 4;
  const nIn = intakeValvesFor(vpc);
  const nEx = Math.max(1, vpc - nIn);
  const gasket = 0.7;
  const area = (Math.PI / 4) * bore * bore;
  const clearance = (area * stroke) / (cfg.compression - 1);
  const hemi = valvetrain === 'ohv' && !!known.hemi;
  const inLine = valvetrain === 'ohv' && vpc === 2 && !hemi; // both valves in one row along the head: a wedge chamber
  const tilt = inLine ? 13 : hemi ? 17 : vpc === 2 ? 20 : valvetrain === 'dohc' && follower === 'roller' ? 12 : 14; // the valves' lean, degrees
  const R = bore / 2;
  const roof = inLine ? 0 : Math.tan(tilt * RAD);
  const wedgeCc = 0.068 * bore ** 3; // a wedge chamber's usual volume for its bore, mm³
  const chamber = inLine ? wedgeCc : roof * R ** 3 * (Math.PI - 4 / 3); // under a pent roof
  // Whatever volume the chamber and gasket do not have is in the piston: a dish, or a dome.
  const dishCc = (clearance - chamber - area * gasket) / 1000;
  const vLen = (valvetrain === 'ohv' ? 122 : 101) * S; // head face to stem tip
  const wIn = inLine ? 4 * S : bore * (vpc === 2 ? 0.25 : 0.225);
  const wEx = inLine ? 4 * S : -bore * (vpc === 2 ? 0.25 : 0.245);
  const spread = (n, dia) => (n === 1 ? [0] : n === 2 ? [-dia * 0.53, dia * 0.53] : [-dia * 0.93, 0, dia * 0.93]);
  const wedgeX = inLine ? bore * 0.235 : 0;
  const valveSet = (side) => {
    const intake = side > 0;
    const dia = intake ? vm.intakeValveMm : vm.exhaustValveMm;
    const w = intake ? wIn : wEx;
    // A wedge head's valves lean the same way, towards the valley.
    const lean = inLine ? tilt : side * tilt;
    return {
      dia, w, lean, stem: (valvetrain === 'ohv' ? 7.9 : 5.8) * Math.sqrt(S),
      xs: spread(intake ? nIn : nEx, dia).map((x) => x + (inLine ? (intake ? -wedgeX * 0.92 : wedgeX * 1.12) : 0)),
      u: deck + gasket + (inLine ? 9 * S : Math.max(1.5, (R - Math.abs(w)) * roof - 0.5)),
    };
  };
  const valves = { in: valveSet(1), ex: valveSet(-1) };
  /** A point `t` up a valve's stem from its head and `q` towards the bore's axis, as [u, w]. */
  const onStem = (v, t, q = 0) => {
    const c = Math.cos(v.lean * RAD); const s = Math.sin(v.lean * RAD);
    const side = v === valves.in ? 1 : -1;
    return [v.u + t * c + q * s * side, v.w + t * s - q * c * side];
  };

  // ---- the valve gear ----
  // A flat follower needs a lobe with no hollow at its nose: the taller and shorter the lift, the
  // bigger the base circle that takes. `sharp` is how fast the lift turns over there, mm a radian squared.
  const flat = valvetrain === 'dohc' && follower !== 'roller';
  const sharp = (/** @type {number} */ max, /** @type {number} */ seat, /** @type {any} */ ramp) => { const e = 0.03; return (2 * max * (1 - liftShare(0.5 + (2 * e) / RAD / seat, ramp))) / (e * e) - max; };
  const baseR = Math.max(16.5 * Math.sqrt(S), ...(flat ? [sharp(vm.inMax, vm.inSeatDeg, vm.inRamp) + 0.6, sharp(vm.exMax, vm.exSeatDeg, vm.exRamp) + 0.6] : []));
  const rollR = 8.5 * S;
  /** How each valve is worked: where the cam is and what is between it and the stem. */
  let gear;
  if (valvetrain === 'ohv') {
    // The block's cam above the crank (beside the bores on an inline, under a boxer's crank).
    const camY = kind === 'V' ? crank + 26 * S + 58 * S : kind === 'I' ? crank + 70 * S : -(crank + 62 * S);
    const camZ = kind === 'I' ? jugHalf + 30 * S : 0;
    const b0 = bankList[0].lean * RAD;
    // Seen from a bank: u up the bore, w towards the intake side.
    const camU = camY * Math.cos(b0) + camZ * Math.sin(b0);
    const camW = (-camY * Math.sin(b0) + camZ * Math.cos(b0)) * bankList[0].flip;
    const ratio = cfg.rockerRatio ?? COEFF.ROCKER_RATIO_OHV;
    const side = Math.sign(camW) || 1;
    const arm = 21 * S; // fulcrum to pushrod cup
    const rockerOf = (v) => {
      const [tu, tw] = onStem(v, vLen);
      const f = [tu + 7 * S, tw + side * arm * ratio];
      return { tip: [tu, tw], fulcrum: f, cup: [f[0] - S, f[1] + side * arm] };
    };
    gear = { type: 'pushrod', camY, camZ, camU, camW, ratio, arm, side, lifterLen: 62 * S, base: baseR * 1.05, roll: 9.5 * S, in: rockerOf(valves.in), ex: rockerOf(valves.ex) };
  } else if (valvetrain === 'sohc') {
    // One cam over the bores; a rocker each side of it, on its own shaft.
    const [tu, tw] = onStem(valves.in, vLen);
    const camU = tu - 8 * S;
    const reach = (v) => {
      const [u, w] = onStem(v, vLen);
      const s = Math.sign(w);
      const f = [camU + baseR + 15 * S, s * Math.abs(w) * 0.5];
      const a = 0.42; // where the roller meets the cam, from straight up
      const roller = [camU + (baseR + rollR) * Math.cos(a), s * (baseR + rollR) * Math.sin(a) * 0.4];
      return { tip: [u, w], fulcrum: f, roller, ratio: Math.abs(w - f[1]) / Math.abs(f[1] - roller[1]) };
    };
    gear = { type: 'rocker', camU, camW: 0, base: baseR, roll: rollR, in: reach(valves.in), ex: reach(valves.ex), tw };
  } else if (follower === 'roller') {
    // A roller finger: valve at one end, a hydraulic lash adjuster outboard at the other, roller between.
    const out = 13 * S; const pivot = 30 * S;
    const ratio = pivot / (pivot - out);
    const at = (v) => ({ cam: onStem(v, vLen + S + rollR + baseR, -out), roller: onStem(v, vLen + S, -out), pivot: onStem(v, vLen - 3 * S, -pivot), tip: onStem(v, vLen) });
    gear = { type: 'finger', base: baseR, roll: rollR, out, pivot, ratio, in: at(valves.in), ex: at(valves.ex) };
  } else {
    const at = (v) => ({ cam: onStem(v, vLen + 4 * S + baseR), top: onStem(v, vLen + 4 * S) });
    gear = { type: 'bucket', base: baseR, bucketR: Math.min(16.5 * S, valves.in.xs.length > 1 ? (valves.in.xs[1] - valves.in.xs[0]) / 2 - 1.5 : 17 * S), in: at(valves.in), ex: at(valves.ex) };
  }
  const headTopU = valvetrain === 'ohv' ? deck + 78 * S : valvetrain === 'sohc' ? gear.camU : (gear.in.cam[0] + gear.ex.cam[0]) / 2;
  const camHalf = valvetrain === 'dohc' ? Math.max(Math.abs(gear.in.cam[1]), Math.abs(gear.ex.cam[1])) + baseR + 15 * S : 0;
  // How far the head reaches past the bores' line on the intake and the exhaust side: a pushrod
  // head is wide enough on the cam's side for the pushrods to come up through it.
  const headIn = Math.max(jugHalf + 4 * S, camHalf, gear.type === 'pushrod' && gear.side > 0 ? gear.in.cup[1] + 11 * S : 0);
  const headEx = Math.max(jugHalf + 4 * S, camHalf, gear.type === 'pushrod' && gear.side < 0 ? -gear.in.cup[1] + 11 * S : 0);

  // ---- what drives it ----
  const throttles = Math.max(1, Math.round(cfg.throttles ?? known.throttles ?? 1));
  const lift = cfg.lift ?? null;
  const sleeves = lift?.type === 'steps' && lift.steps.some((s) => s.exhaustDurationDeg) ? 'ex' : null;
  return {
    cfg, derived: d, layout, kind, banks: bankList, cyls, order, count, perBank, S, bore, stroke, crank, rod, compH, deck, jugHalf, jugFoot, span, len, pitch,
    journal, rodW, mains, mainAt, mainW, valvetrain, follower, vpc, valves, vLen, onStem, tilt, roof, inLine, hemi, gasket, clearance, chamber, dishCc,
    gear, headTopU, headIn, headEx, turbo, turbos, supercharger: !!build.supercharger, headers: !!build.headers, hotV, integrated: !!known.gasketManifold && turbo,
    iron: cfg.blockMaterial === 'Cast Iron', ironHead: cfg.headMaterial === 'Cast Iron', liners: cfg.blockMaterial !== 'Cast Iron' && !known.coated, coated: cfg.blockMaterial === 'Cast Iron' ? null : known.coated ?? null,
    plugs: cfg.sparkPlugs === 2 ? 2 : 1, direct: cfg.injection === 'direct', port: cfg.injection !== 'direct',
    vvtIn: cfg.vvt === 'intake' || cfg.vvt === 'dual', vvtEx: cfg.vvt === 'dual',
    drive: /** @type {'chain'|'belt'} */ (cfg.timingDrive === 'belt' || cfg.timingDrive === 'chain' ? cfg.timingDrive : known.drive ?? 'chain'),
    driveKnown: !!(cfg.timingDrive ?? known.drive), driveEnd: known.driveEnd ?? 'front',
    throttles: throttles >= count ? count : Math.min(2, throttles), individual: throttles >= count,
    balance: hasBalanceShafts(layout, d.displacementL),
    vvel: lift?.type === 'continuous', steps: lift?.type === 'steps', sleeves, bucketSwitch: lift?.type === 'steps' && !sleeves,
    deac: !!cfg.deac?.cylinders?.length, liftRange: lift ? liftRangeOf(lift) : null, motion: vm,
  };
}

/** @typedef {ReturnType<typeof teardownPlan>} Plan */

/** A cylinder's place in its own cycle, 0-720, 360 at its firing TDC. @param {Cyl} c @param {number} phi cylinder 1's */
export const cycleOf = (c, phi) => wrap720(phi - c.fires);

/** What the four strokes are called, by the cylinder's place in the cycle. @param {number} phi */
export const strokeOf = (phi) => ['Intake', 'Compression', 'Power', 'Exhaust'][Math.floor(wrap720(phi) / 180)];
