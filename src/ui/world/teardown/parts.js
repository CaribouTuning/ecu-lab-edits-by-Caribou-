/**
 * Every part of the engine on the bench, by name: what it does, its figures on this engine and
 * what a wrong tune does to it. Built from the plan (plan.js), so an engine lists exactly the
 * parts it has; the 3D model draws the same list (tests/teardown.test.js holds them together).
 */

import { BARO_KPA, COEFF, liftStateAt, pistonMotion, springLoads } from '../../../sim/index.js';
import { fixed as f } from '../../format.js';
import { cycleOf, pistonSpeedMs, sliderCrank } from './plan.js';

/** @typedef {import('./plan.js').Plan} Plan */
/** @typedef {'block'|'rotating'|'valvetrain'|'top'|'fuel'|'induction'|'exhaust'|'lube'} System */

export const SYSTEMS = /** @type {{id: System, name: string}[]} */ ([
  { id: 'rotating', name: 'Rotating assembly' }, { id: 'valvetrain', name: 'Valvetrain' }, { id: 'top', name: 'Top end' }, { id: 'block', name: 'Block' },
  { id: 'fuel', name: 'Fuel and spark' }, { id: 'induction', name: 'Induction' }, { id: 'exhaust', name: 'Exhaust' }, { id: 'lube', name: 'Lubrication' },
]);

/**
 * The moment the figures are read at.
 * @typedef {object} Now
 * @property {Plan} plan @property {number} phi cylinder 1's crank angle, 0-720 @property {number} cyl the chosen cylinder's number
 * @property {number} rpm @property {any} point the pull's record at this speed @property {ReturnType<typeof import('./plan.js').valveMotion>} motion
 * @property {((phi: number) => number)|null} pressure bar absolute, by the cylinder's own cycle @property {boolean} shut the chosen cylinder is shut down
 */
/**
 * @typedef {object} Part
 * @property {string} id @property {string} name @property {System} system @property {number} qty
 * @property {string} what one or two sentences @property {string} wrong what a wrong tune does to it
 * @property {string} [typical] what about it is representative and not this engine's own drawing
 * @property {'piston'|'bearing'|'valve'} [wears] whose life in the damage model it shares
 * @property {(now: Now) => [string, string][]} figures
 */

const SHAPE = 'Its shape and wall thickness are typical of the type, not taken from this engine\'s drawings.';
const LB = 4.44822; // newtons in a pound

/** @param {Plan} p @returns {Part[]} */
export function partsOf(p) {
  const { count } = p; const nIn = p.valves.in.xs.length * count; const nEx = p.valves.ex.xs.length * count; const g = /** @type {any} */ (p.gear);
  const banks = p.banks.length; const area = (Math.PI / 4) * p.bore ** 2; // mm²
  const nCams = g.type === 'pushrod' ? 1 : banks * (g.type === 'rocker' ? 1 : 2);
  /** @type {Part[]} */
  const list = [];
  const add = (/** @type {Part|false|null|undefined} */ q) => { if (q) list.push(q); };
  const here = (/** @type {Now} */ n) => cycleOf(p.cyls[n.cyl - 1], n.phi);
  const gasKn = (/** @type {Now} */ n) => (n.pressure && !n.shut ? ((n.pressure(here(n)) - BARO_KPA / 100) * 0.1 * area) / 1000 : null);
  const spring = (/** @type {Now} */ n, /** @type {number} */ lift) => { const s = springLoads(p.cfg.springRate, p.valvetrain, lift / 25.4); return { seat: s.seatLb * LB, open: s.openLb * LB, rate: (s.rateLbIn * LB) / 25.4 }; };
  const liftNow = (/** @type {Now} */ n, /** @type {'in'|'ex'} */ side) => (n.shut ? 0 : side === 'in' ? n.motion.intake(here(n)) : n.motion.exhaust(here(n)));
  const camRpm = (/** @type {Now} */ n) => /** @type {[string, string]} */ (['Speed', `${f(n.rpm / 2, 0)} rpm, half the crank's`]);

  // ---- the bottom end ----
  add({ id: 'block', name: p.kind === 'H' ? 'Crankcase and cylinders' : 'Cylinder block', system: 'block', qty: p.kind === 'H' ? 2 : 1,
    what: p.kind === 'H' ? 'Two halves bolted together down the crank\'s centre line, each with its own bank of cylinders. They hold the bores, the main bearings and the water jacket.' : 'Holds the cylinders in line with the crankshaft. Water runs in the jacket round the bores, and the main bearings sit in the webs underneath.',
    wrong: 'Heavy knock and too much boost crack the webs or push the bores out of round; overheating warps the deck the head seals on.',
    typical: `${SHAPE} Cylinder spacing is drawn at ${f(p.pitch, 0)} mm, an estimate.`,
    figures: () => [['Bore × stroke', `${f(p.bore, 1)} × ${f(p.stroke, 1)} mm`], ['Displacement', `${f(p.derived.displacementL, 2)} L in ${count} cylinders`], ['Made of', p.iron ? 'cast iron' : 'aluminium'], ...(p.coated ? [/** @type {[string, string]} */ (['Bores', `no liners: ${p.coated}`])] : [])] });
  add(p.liners && { id: 'liners', name: 'Cylinder liners', system: 'block', qty: count, wears: 'piston',
    what: 'Iron sleeves in the aluminium block. The rings run on them, because bare aluminium would wear away.',
    wrong: 'A very rich mixture washes the oil off the walls and the rings scrape them; knock and heat score them.', typical: 'Wall drawn 3 mm thick, a typical figure.',
    figures: () => [['Bore', `${f(p.bore, 1)} mm`], ['Swept length', `${f(p.stroke, 1)} mm`]] });
  add(p.kind !== 'H' && { id: 'mainCaps', name: 'Main bearing caps and bolts', system: 'block', qty: p.mains, what: 'Bolt up under the block and hold the crankshaft against the push of every power stroke.',
    wrong: 'Too much cylinder pressure makes them walk on the block; the crank flexes and the bearings go.', typical: SHAPE, figures: () => [['Main bearings', String(p.mains)]] });
  add({ id: 'crank', name: 'Crankshaft', system: 'rotating', qty: 1, wears: 'bearing',
    what: 'Turns the pistons\' up and down into rotation. Its counterweights balance the pins, rods and part of the pistons.',
    wrong: 'Knock and early spark hammer its pins through the oil film; low oil pressure scores them.',
    typical: `The throws and firing order are this layout's own. Journals are the friction model's: ${f(p.journal.main, 0)} mm mains and ${f(p.journal.rod, 0)} mm pins. The counterweights are typical.`,
    figures: (n) => [['Throw', `${f(p.crank, 2)} mm, half the stroke`], ['Firing order', p.order.join('-')], ['Speed', `${f(n.rpm, 0)} rpm`], ['Pin angle now', `${f(n.phi % 360, 0)}° from cylinder 1 at the top`]] });
  add({ id: 'mainShells', name: 'Main bearing shells', system: 'rotating', qty: p.mains * 2, wears: 'bearing', what: 'Thin soft-metal shells the crank turns in, in pairs. Pressurised oil keeps the two apart; they never touch when all is well.',
    wrong: 'Knock, too much torque at low rpm or thin hot oil breaks the film, and the soft layer wipes off.', typical: 'Drawn 2 mm thick, a typical figure.',
    figures: (n) => [['Journal', `${f(p.journal.main, 0)} mm, the friction model's estimate`], ['Surface speed', `${f((Math.PI * p.journal.main * n.rpm) / 60000, 1)} m/s`]] });
  add({ id: 'rods', name: 'Connecting rods', system: 'rotating', qty: count, what: 'Join each piston to its crankpin. They are squeezed by the burn and stretched as the piston is stopped at the top.',
    wrong: 'High boost at low rpm bends them; over-revving stretches the bolts until one lets go.', typical: `Length is the simulator's: ${COEFF.ROD_RATIO} times the throw. The beam's section is typical.`,
    figures: (n) => { const k = sliderCrank(p.crank, p.rod, here(n)); const kn = gasKn(n); return [['Length', `${f(p.rod, 1)} mm between centres`], ['Lean now', `${f((k.tilt * 180) / Math.PI, 1)}°`], ...(kn != null ? [/** @type {[string, string]} */ (['Gas push now', `${f(kn, 1)} kN`])] : []), ['Built for', `${f(p.derived.bottomEnd.limitMs, 1)} m/s mean piston speed`]]; } });
  add({ id: 'rodCaps', name: 'Rod caps and bolts', system: 'rotating', qty: count, what: 'Close the rod round the crankpin. At the top of the exhaust stroke these two bolts alone stop the piston.',
    wrong: 'Too many revs, or valve float, puts loads on them they were not tightened for.', typical: SHAPE, figures: (n) => [['Peak piston acceleration', `${f(pistonMotion(p.stroke, n.rpm).peakAccelMs2 / 9.81, 0)} g at ${f(n.rpm, 0)} rpm`]] });
  add({ id: 'rodShells', name: 'Rod bearing shells', system: 'rotating', qty: count * 2, wears: 'bearing', what: 'The hardest-worked bearings in the engine: each carries one cylinder\'s whole firing load on a film of oil thinner than a hair.',
    wrong: 'They are what knock, early spark and high peak pressure wear out first.', typical: 'Drawn 2 mm thick, a typical figure.',
    figures: (n) => { const kn = gasKn(n); return [['Journal', `${f(p.journal.rod, 0)} mm, the friction model's estimate`], ['Free of wear below', `${f(p.derived.bearingFreeBar, 0)} bar average peak pressure`], ...(kn != null ? [/** @type {[string, string]} */ (['Load now', `${f(kn, 1)} kN from the gas`])] : [])]; } });
  add({ id: 'pistons', name: 'Pistons', system: 'rotating', qty: count, wears: 'piston', what: 'Seal the bottom of the chamber and take the push of the burn. They stop and turn round twice every revolution.',
    wrong: 'Knock breaks the ring lands and pits the crown, a lean mixture under boost melts it, and too much pressure cracks it.',
    typical: `The crown is ${p.dishCc > 1.5 ? 'dished' : p.dishCc < -1.5 ? 'domed' : 'near flat'}: about ${f(Math.abs(p.dishCc), 0)} cc, what the compression ratio leaves over a typical chamber. Skirt and pin height are typical.`,
    figures: (n) => { const kn = gasKn(n); return [['Diameter', `${f(p.bore, 1)} mm`], ['Speed now', `${f(Math.abs(pistonSpeedMs(p.crank, p.rod, here(n), n.rpm)), 1)} m/s, mean ${f(pistonMotion(p.stroke, n.rpm).meanSpeedMs, 1)}`],
      ...(n.pressure && !n.shut ? [/** @type {[string, string]} */ (['Pressure on it now', `${f(n.pressure(here(n)), 1)} bar, a push of ${f(kn, 1)} kN`])] : []), ['Built for', `${f(p.derived.peakPressureLimitBar, 0)} bar peak`]]; } });
  add({ id: 'rings', name: 'Piston rings', system: 'rotating', qty: count, wears: 'piston', what: 'Two rings seal the gas in and a third scrapes the oil down. They also carry most of the piston\'s heat to the wall.',
    wrong: 'Knock snaps them, and bore wash from a rich mixture wears them: gas blows past into the crankcase.', typical: 'Ring heights are typical: 1.5, 1.6 and 2.7 mm on a 90 mm bore. The set is counted once a cylinder.', figures: () => [['Set', 'top, second and oil ring']] });
  add({ id: 'pins', name: 'Piston pins', system: 'rotating', qty: count, what: 'Hollow hardened pins the rods swing on inside the pistons.', wrong: 'Heavy knock hammers their bores oval.', typical: 'Diameter drawn at 24% of the bore, a typical share.', figures: (n) => { const k = sliderCrank(p.crank, p.rod, here(n)); return [['Height above the crank now', `${f(k.pin, 1)} mm`]]; } });
  add(p.balance && { id: 'balance', name: 'Balance shafts', system: 'rotating', qty: 2, what: 'Two weighted shafts turning at twice crank speed, opposite ways. They cancel the shake a four-cylinder makes twice a turn.', wrong: 'They cost a little friction; the tune does not touch them.', typical: 'Position and weights are typical.', figures: (n) => [['Speed', `${f(n.rpm * 2, 0)} rpm`]] });
  add({ id: 'flywheel', name: 'Flywheel and ring gear', system: 'rotating', qty: 1, what: 'Smooths the pulses of the power strokes and carries the clutch. The starter turns the teeth on its rim.', wrong: 'Nothing in the tune harms it, but a missed shift that over-revs the engine can.', typical: SHAPE, figures: (n) => [['Speed', `${f(n.rpm, 0)} rpm`]] });
  add({ id: 'damper', name: 'Front pulley and damper', system: 'rotating', qty: 1, what: 'Drives the belt for the alternator and pumps. A ring on rubber inside it soaks up the crank\'s twisting.', wrong: 'Long running at one rough speed or past the redline ages the rubber.', typical: SHAPE, figures: (n) => [['Speed', `${f(n.rpm, 0)} rpm`]] });

  add({ id: 'waterPump', name: 'Water pump', system: 'block', qty: 1, what: 'Pushes the coolant round the bores and the heads.', wrong: 'Hot coolant heats the charge and brings knock closer.', typical: 'Drawn on the front cover and driven by the belt, the common place.', figures: () => [] });

  // ---- lubrication ----
  add({ id: 'pan', name: 'Oil pan', system: 'lube', qty: 1, what: 'Closes the crankcase and holds the oil below the crank.', wrong: 'Oil gone thin with heat or fuel drops the pressure at every bearing.', typical: SHAPE, figures: () => [] });
  add({ id: 'pickup', name: 'Oil pickup', system: 'lube', qty: 1, what: 'Sucks oil from the bottom of the sump through a screen.', wrong: 'Bits of a worn bearing end up in its screen.', typical: SHAPE, figures: () => [] });
  add({ id: 'oilPump', name: 'Oil pump', system: 'lube', qty: 1, what: 'Turned by the engine, it pushes oil to the bearings, the cams and the lash adjusters.', wrong: 'It cannot make up for worn bearings: their clearance opens and the pressure falls.', typical: 'Drawn as an inner and outer rotor round the nose of the crank, the common type. Some engines drive theirs by chain in the sump.', figures: (n) => [['Speed', `${f(n.rpm, 0)} rpm as drawn`]] });
  add({ id: 'filter', name: 'Oil filter', system: 'lube', qty: 1, what: 'Catches the metal and soot the oil carries before it reaches the bearings.', wrong: 'Bearing metal in it is the first sign of a rod bearing going.', typical: 'Place and size are typical.', figures: () => [] });

  // ---- the top end ----
  add({ id: 'gasket', name: banks > 1 ? 'Head gaskets' : 'Head gasket', system: 'top', qty: banks, what: 'Seals the fire, the oil and the water between block and head.', wrong: 'Knock and too much boost lift the head and blow it, usually between two cylinders.', typical: `Taken as ${p.gasket} mm squeezed, typical of layered steel; drawn thicker so it can be seen.`,
    figures: (n) => [...(n.point ? [/** @type {[string, string]} */ (['Peak pressure it holds', `${f(n.point.peakPressure, 0)} bar at ${f(n.rpm, 0)} rpm`])] : [])] });
  add({ id: 'head', name: banks > 1 ? 'Cylinder heads' : 'Cylinder head', system: 'top', qty: banks, what: 'Carries the ports, the valves and the roof of every combustion chamber.', wrong: 'Overheating warps it and knock erodes the chamber roof.',
    typical: `${SHAPE} Chamber: ${p.inLine ? 'a wedge' : p.hemi ? 'a shallow hemisphere, valves' : 'a pent roof, valves'}${p.inLine ? '' : ` ${2 * p.tilt}° apart`}, typical of the type.${p.integrated ? ' This engine\'s exhaust runners are cast inside it.' : ''}`,
    figures: () => [['Compression', `${f(p.derived.compression, 1)} : 1`], ['Volume left at the top', `${f(p.clearance / 1000, 1)} cc a cylinder`], ['Made of', p.ironHead ? 'cast iron' : 'aluminium']] });
  add({ id: 'headBolts', name: 'Head bolts', system: 'top', qty: banks * (p.perBank + 1) * 2, what: 'Clamp the head to the block against the pressure of every burn.', wrong: 'Boost past what they were stretched to lifts the head off its gasket.', typical: 'Four round each bore, the common pattern.',
    figures: (n) => (n.point ? [['Gas lifts each cylinder by', `${f((n.point.peakPressure * 0.1 * area) / 1000, 0)} kN at the peak`]] : []) });
  add({ id: 'covers', name: banks > 1 ? 'Valve covers' : 'Valve cover', system: 'top', qty: banks, what: 'Keep the oil in over the valve gear.', wrong: 'Blow-by from worn rings pushes oil out past their seals.', typical: SHAPE, figures: () => [] });

  // ---- the valve gear ----
  const seatNote = 'Length, stem and the angle it sits at are typical.';
  add({ id: 'intakeValves', name: 'Intake valves', system: 'valvetrain', qty: nIn, what: 'Let the fresh charge in. Shut, they seal it against the burn.', wrong: 'Past the float speed the springs cannot hold them to the cams, and they can meet the pistons.', typical: seatNote,
    figures: (n) => [['Head', `${f(p.valves.in.dia, 1)} mm across, ${p.valves.in.xs.length} a cylinder`], ['Lift now', `${f(liftNow(n, 'in'), 2)} of ${f(n.motion.inMax, 2)} mm`], ['Open', `${f(n.motion.events.ivo, 0)}° to ${f(n.motion.events.ivc, 0)}° from the overlap TDC`], ['Floats at', `${f(p.derived.floatRpm, 0)} rpm, estimated`]] });
  add({ id: 'exhaustValves', name: 'Exhaust valves', system: 'valvetrain', qty: nEx, wears: 'valve', what: 'Let the burnt gas out. They run red-hot and cool only while they sit on their seats.', wrong: 'A lean mixture under load burns them: a leaking edge melts away.', typical: seatNote,
    figures: (n) => [['Head', `${f(p.valves.ex.dia, 1)} mm across, ${p.valves.ex.xs.length} a cylinder`], ['Lift now', `${f(liftNow(n, 'ex'), 2)} of ${f(n.motion.exMax, 2)} mm`], ...(n.point ? [/** @type {[string, string]} */ (['Gas passing it', `${f(n.point.egt, 0)} °C`])] : []), ['Floats at', `${f(p.derived.floatRpm, 0)} rpm, estimated`]] });
  add({ id: 'springs', name: 'Valve springs', system: 'valvetrain', qty: nIn + nEx, what: 'Shut the valves and keep the whole valve gear against the cams.', wrong: 'Raise the redline or the lift without stiffer springs and the valves float.', typical: 'Coil size and count are typical.',
    figures: (n) => { const l = liftNow(n, 'in'); const s = spring(n, l); return [['Load shut', `${f(s.seat, 0)} N, estimated`], ['Load now', `${f(s.open, 0)} N, estimated (intake)`], ['Rate', `${f(s.rate, 0)} N/mm, estimated`]]; } });
  add({ id: 'retainers', name: 'Retainers and locks', system: 'valvetrain', qty: nIn + nEx, what: 'Hold each spring to its valve\'s stem with two wedge-shaped locks.', wrong: 'Valve float can shake a lock loose and drop the valve into the cylinder.', typical: SHAPE, figures: () => [] });
  if (g.type === 'pushrod') {
    add({ id: 'lifters', name: `${p.follower === 'roller' ? 'Roller' : 'Flat'} lifters`, system: 'valvetrain', qty: nIn + nEx, what: 'Ride on the cam in the block and push the pushrods up. Oil inside takes up the slack.', wrong: 'Over-revving pumps them up so the valves cannot shut.', typical: SHAPE, figures: (n) => [['Lift now', `${f(liftNow(n, 'in') / g.ratio, 2)} mm (intake)`]] });
    add({ id: 'pushrods', name: 'Pushrods', system: 'valvetrain', qty: nIn + nEx, what: 'Carry the lift from the block up to the rockers in the head.', wrong: 'They bend when a valve floats and meets a piston.', typical: 'Length follows from the drawing, not from the parts book.', figures: () => [] });
    add({ id: 'rockers', name: 'Rocker arms', system: 'valvetrain', qty: nIn + nEx, what: 'See-saws that turn the push up into a push down on the valve, and multiply it.', wrong: 'High lift on stiff springs wears their tips.', typical: SHAPE, figures: () => [['Ratio', `${f(g.ratio, 2)} : 1`]] });
  } else if (g.type === 'rocker') add({ id: 'rockers', name: 'Rocker arms', system: 'valvetrain', qty: nIn + nEx, what: 'One cam works both sets of valves through these arms on their shafts.', wrong: 'High lift on stiff springs wears their pads.', typical: SHAPE, figures: () => [['Ratio', `${f(g.in.ratio, 2)} : 1 as drawn`]] });
  else if (g.type === 'finger') {
    add({ id: 'followers', name: 'Roller finger followers', system: 'valvetrain', qty: nIn + nEx, what: 'Small levers between cam and valve. The roller cuts friction and the lever multiplies the lobe\'s lift.', wrong: 'Valve float lets them jump off the stem.', typical: `Drawn with a ${f(g.ratio, 2)} : 1 lever, typical.`, figures: (n) => [['Valve lift now', `${f(liftNow(n, 'in'), 2)} mm (intake)`]] });
    add({ id: 'lash', name: 'Hydraulic lash adjusters', system: 'valvetrain', qty: nIn + nEx, what: 'Oil-filled pivots that take up all the clearance by themselves.', wrong: 'Low oil pressure lets them go soft, and the valve gear ticks.', typical: SHAPE, figures: () => [] });
  } else add({ id: 'followers', name: p.bucketSwitch ? 'Switching buckets and exhaust buckets' : 'Bucket tappets', system: 'valvetrain', qty: nIn + nEx, what: p.bucketSwitch ? 'The intake buckets are two in one: a pin locks inner and outer together to follow the tall lobes, or lets them slide to follow the small one.' : 'Cups between the cam and the valve that take the lobe\'s sideways rub.', wrong: 'Over-revving hammers them on the lobes.', typical: SHAPE, figures: (n) => [['Lift now', `${f(liftNow(n, 'in'), 2)} mm (intake)`]] });
  const steps = p.steps ? p.cfg.lift.steps : null;
  const camWhat = g.type === 'pushrod' ? 'One shaft in the block opens every valve through lifters, pushrods and rockers.' : 'Its lobes open the valves. Their shape here is the one the simulator breathes through.';
  const camFig = (/** @type {'in'|'ex'} */ side) => (/** @type {Now} */ n) => /** @type {[string, string][]} */ ([['Duration at 0.050 in', `${f(side === 'in' ? n.motion.events.ivcCheck * 2 - n.motion.inCentre * 2 : p.derived.exhaustCamDuration, 0)}° of crank`], ['Peak lift at the valve', `${f(side === 'in' ? n.motion.inMax : n.motion.exMax, 2)} mm`], ['Lobe centre now', `${f(Math.abs(side === 'in' ? n.motion.inCentre : n.motion.exCentre), 0)}° ${side === 'in' ? 'after' : 'before'} TDC`], camRpm(n)]);
  const camNote = 'Lobe shape, lift and timing follow the simulator. The base circle and shaft are typical.';
  if (g.type === 'pushrod' || g.type === 'rocker') add({ id: 'cams', name: nCams > 1 ? 'Camshafts' : 'Camshaft', system: 'valvetrain', qty: nCams, what: camWhat, wrong: 'More duration moves the power up the revs and needs its own fuel and spark tables.', typical: camNote, figures: (n) => [...camFig('in')(n), ['Exhaust lift', `${f(n.motion.exMax, 2)} mm`]] });
  else {
    if (!p.vvel) add({ id: 'camsIn', name: banks > 1 ? 'Intake camshafts' : 'Intake camshaft', system: 'valvetrain', qty: banks, what: steps && !p.sleeves ? 'Three lobes over each valve: a small one in the middle for light load, and a tall pair either side for full power.' : camWhat, wrong: 'More duration moves the power up the revs and needs its own fuel and spark tables.', typical: camNote, figures: camFig('in') });
    add({ id: 'camsEx', name: banks > 1 ? 'Exhaust camshafts' : 'Exhaust camshaft', system: 'valvetrain', qty: banks, what: p.sleeves ? 'Its lobes are on sleeves that slide along the shaft, so each valve can be worked by a short lobe or a long one.' : camWhat, wrong: 'Opened too late the exhaust chokes; too early, the burn\'s push is thrown away.', typical: p.sleeves ? `${camNote} The whole row of lobes is drawn sliding together.` : camNote, figures: camFig('ex') });
    add({ id: 'camCaps', name: 'Cam bearing caps', system: 'valvetrain', qty: nCams * (p.perBank + 1), what: 'Hold the camshafts down in the head.', wrong: 'Low oil pressure scores them.', typical: SHAPE, figures: () => [] });
  }
  if (p.vvel) {
    const st = (/** @type {Now} */ n) => /** @type {[string, string][]} */ ([['Lift now', `${f(liftNow(n, 'in'), 2)} of ${f(n.motion.inMax, 2)} mm`]]);
    add({ id: 'vvelDrive', name: 'Drive shafts (VVEL)', system: 'valvetrain', qty: banks, what: 'Turned by the chain where the intake camshafts would be. They carry round eccentrics, not lobes.', wrong: 'The intake phaser still turns these against the chain.', typical: 'The mechanism is Nissan\'s; its sizes here are representative.', figures: (n) => [camRpm(n)] });
    add({ id: 'vvelCams', name: 'Output cams (VVEL)', system: 'valvetrain', qty: nIn, what: 'Rock to and fro on the drive shaft and push the intake buckets. How far they rock is the lift.', wrong: 'Ask for more lift than the air needs and the throttle has to do the work instead.', typical: 'The mechanism is Nissan\'s; its sizes here are representative.', figures: st });
    add({ id: 'vvelControl', name: 'Control shafts and rocker arms (VVEL)', system: 'valvetrain', qty: banks, what: 'A motor turns the control shaft, which moves the rocker arms\' pivots and so sets how far the output cams swing.', wrong: 'It is how this engine meters air at part load, so its table matters as much as the throttle\'s.', typical: 'The mechanism is Nissan\'s; its sizes here are representative.', figures: st });
  }
  if (p.deac) add({ id: 'deac', name: 'Shut-off cam sleeves', system: 'valvetrain', qty: banks * 2, what: `Cylinders ${p.cfg.deac.cylinders.join(', ')} have their lobes on sliding sleeves. At light load the sleeves move across to plain rings and those valves stay shut.`, wrong: 'If they shut at too much load the other four run out of air and knock.', typical: 'Sleeve width and travel are representative.', figures: (n) => [['Now', n.shut ? 'shut: this cylinder\'s valves are closed' : 'this cylinder is firing']] });
  add({ id: 'camWheels', name: p.drive === 'belt' ? 'Cam pulleys' : 'Cam sprockets', system: 'valvetrain', qty: nCams, what: 'Twice the teeth of the crank\'s, so the cams turn once for every two turns of the crank.', wrong: 'One tooth out puts every valve event out by about ten degrees.', typical: 'Tooth count and size are representative; the 2 : 1 is not.', figures: (n) => [camRpm(n)] });
  add((p.vvtIn || p.vvtEx) && { id: 'phasers', name: 'Cam phasers', system: 'valvetrain', qty: (g.type === 'pushrod' ? 1 : banks * (g.type === 'rocker' ? 1 : (p.vvtIn ? 1 : 0) + (p.vvtEx ? 1 : 0))), what: 'Oil pressure on their vanes turns the camshaft against its sprocket, which moves the valve timing while the engine runs.', wrong: 'Too much advance at high rpm throws charge back out; the VVT table decides.', typical: 'Vane count and size are representative.',
    figures: (n) => [['Intake now', `${f(p.motion.inCentre - n.motion.inCentre, 0)}° advanced`], ...(p.vvtEx ? [/** @type {[string, string]} */ (['Exhaust now', `${f(n.motion.exCentre - p.motion.exCentre, 0)}° retarded`])] : [])] });
  add({ id: 'chain', name: p.drive === 'belt' ? 'Timing belt' : 'Timing chain', system: 'valvetrain', qty: p.drive === 'belt' && p.kind === 'H' ? 1 : g.type === 'pushrod' ? 1 : banks, what: 'Ties the cams to the crank so every valve opens at its right moment.', wrong: 'If it slips the valves can meet the pistons. High revs and stiff springs work it hardest.',
    typical: `${p.driveKnown ? `This engine uses a ${p.drive}${p.driveEnd === 'rear' ? ' at the flywheel end' : ''}.` : 'Drawn as a chain, the common choice.'} Its exact path is simplified: one loop a bank.`, figures: (n) => [['Speed', `${f((2 * Math.PI * 19 * p.S * n.rpm) / 60000, 1)} m/s as drawn`]] });
  add({ id: 'guides', name: p.drive === 'belt' ? 'Idlers and tensioner' : 'Chain guides and tensioner', system: 'valvetrain', qty: 1, what: 'Keep the slack side tight and stop it whipping.', wrong: 'A worn one lets the cam timing wander, which the engine computer sees as a fault.', typical: SHAPE, figures: () => [] });
  add({ id: 'timingCover', name: 'Timing cover', system: 'top', qty: 1, what: p.drive === 'belt' ? 'Keeps dirt off the belt, which runs dry.' : 'Closes the end of the engine over the chain, which runs in oil.', wrong: 'Nothing in the tune reaches it.', typical: SHAPE, figures: () => [] });

  // ---- fuel and spark ----
  add({ id: 'plugs', name: 'Spark plugs', system: 'fuel', qty: count * p.plugs, what: p.plugs === 2 ? 'Two a cylinder, fired together: two flames cross the wide chamber sooner than one.' : 'Light the charge a little before the piston reaches the top.', wrong: 'Too early a spark makes knock; too wide a gap under boost misfires.', typical: 'Thread and reach are typical.', figures: (n) => (n.point ? [['Spark', `${f(n.point.timing, 1)}° before TDC`], ...(p.cfg.plugGapMm ? [/** @type {[string, string]} */ (['Gap', `${f(p.cfg.plugGapMm, 2)} mm`])] : [])] : []) });
  add({ id: 'coils', name: 'Ignition coils', system: 'fuel', qty: count * p.plugs, what: 'One for each plug. Each stores energy from the battery and lets it go as the spark.', wrong: 'Too short a dwell at high rpm and boost leaves the spark weak.', typical: SHAPE, figures: (n) => [['Fires', `${f(n.rpm / 120, 0)} times a second`]] });
  add({ id: 'injectors', name: p.direct ? 'Direct injectors' : 'Port injectors', system: 'fuel', qty: count, what: p.direct ? 'Spray straight into the cylinder, so the fuel\'s evaporation cools the charge there.' : 'Spray onto the back of the intake valves.', wrong: 'Past about 85% duty they cannot keep up, and the mixture goes lean at the top.', typical: 'Place and angle are typical.', figures: (n) => (n.point ? [['Open for', `${f(n.point.pw, 2)} ms`], ['Duty', `${f(n.point.duty, 0)} %`], ['Fuel each time', `${f(n.point.fuelMass, 1)} mg`]] : []) });
  add({ id: 'rail', name: 'Fuel rail', system: 'fuel', qty: banks, what: 'Holds fuel at pressure for the injectors.', wrong: 'If the pump falls behind, its pressure drops and every injector gives less.', typical: SHAPE, figures: () => [] });
  add(p.direct && { id: 'hpfp', name: 'High-pressure fuel pump', system: 'fuel', qty: 1, what: 'Worked by a lobe on a camshaft, it raises the fuel to the pressure that can spray against a compressed charge.', wrong: 'A lot more fuel than stock, such as E85, runs it out of flow.', typical: 'Place is representative, and one is drawn, even where the engine has two.', figures: () => [] });

  // ---- air in, gas out ----
  add({ id: 'intake', name: 'Intake manifold', system: 'induction', qty: 1, what: 'A plenum and one runner a cylinder. The runners\' length tunes the speed the cylinders fill best at.', wrong: 'Change it and the volumetric efficiency table is wrong everywhere.', typical: `Its shape is representative and the runners are drawn shorter than they are.${p.turbo ? ' The boost pipes and intercooler are not drawn.' : ''}`, figures: (n) => [['Runner length', `${f(p.motion.runnerMm, 0)} mm, port to plenum, in the model`], ...(n.point ? [/** @type {[string, string]} */ (['Pressure', `${f(n.point.map, 0)} kPa`])] : [])] });
  const plates = p.individual ? count : p.throttles;
  add({ id: 'throttles', name: p.individual ? 'Individual throttle bodies' : plates > 1 ? 'Throttle bodies' : 'Throttle body', system: 'induction', qty: plates, what: p.individual ? 'One plate for each cylinder, close to its port, for the quickest answer to the pedal.' : 'The plate the pedal opens. It meters the air.', wrong: 'A plate that opens faster than the fuel follows makes a lean stumble.', typical: p.cfg.throttleMm ? undefined : 'Bore is representative.', figures: (n) => [...(p.cfg.throttleMm ? [/** @type {[string, string]} */ (['Bore', `${f(p.cfg.throttleMm, 0)} mm`])] : []), ...(n.point ? [/** @type {[string, string]} */ (['Behind it', `${f(n.point.map, 0)} kPa`])] : [])] });
  add(p.supercharger && { id: 'blower', name: 'Supercharger', system: 'induction', qty: 1, what: 'Driven by the crank, it forces in more air than the engine would draw.', wrong: 'It heats the air as it squeezes it, so the spark has to come back.', typical: 'Drawn as a twin-rotor unit whatever its type.', figures: () => [] });
  add({ id: 'exhaustManifold', name: p.headers ? 'Exhaust headers' : p.integrated ? 'Exhaust flange' : banks > 1 ? 'Exhaust manifolds' : 'Exhaust manifold', system: 'exhaust', qty: banks, what: p.integrated ? 'The runners are cast inside the head on this engine, so all that is outside is the pipe to the turbo.' : p.headers ? 'Long separate pipes, so one cylinder\'s pulse helps to empty the next.' : 'Gathers the exhaust from the ports.', wrong: 'Late spark and lean mixtures overheat it until it cracks.', typical: 'Its route is representative.', figures: (n) => (n.point ? [['Gas in it', `${f(n.point.egt, 0)} °C`]] : []) });
  if (p.turbo) {
    const many = p.turbos > 1; const size = 'Wheel size is estimated from the air each turbo moves, not from its part number.';
    add({ id: 'turbine', name: many ? 'Turbine housings' : 'Turbine housing', system: 'exhaust', qty: p.turbos, what: 'Wraps the exhaust round the turbine wheel. A smaller one spools sooner and chokes sooner.', wrong: 'Late spark sends it hotter gas than it is made for.', typical: size, figures: (n) => (n.point ? [['Gas in', `${f(n.point.egt, 0)} °C`]] : []) });
    add({ id: 'turboShaft', name: many ? 'Turbine wheels and shafts' : 'Turbine wheel and shaft', system: 'exhaust', qty: p.turbos, what: 'The exhaust spins this wheel, and the shaft it is welded to spins the compressor.', wrong: 'Too much boost on a small turbo overspeeds it until a blade lets go.', typical: `${size} Its spin on screen is slowed.`, figures: () => [['Wheel', `about ${f(2 * (17 + 6.5 * (p.derived.displacementL / p.turbos)) * 0.93, 0)} mm, estimated`]] });
    add({ id: 'chra', name: many ? 'Turbo centre housings' : 'Turbo centre housing', system: 'exhaust', qty: p.turbos, what: 'Holds the shaft\'s bearings and feeds them oil and water.', wrong: 'Shut down red-hot, the oil inside cooks and the bearings wear.', typical: SHAPE, figures: () => [] });
    add({ id: 'wastegate', name: many ? 'Wastegates' : 'Wastegate', system: 'exhaust', qty: p.turbos, what: 'Lets exhaust past the turbine to hold the boost where the table asks.', wrong: 'Held shut too long, boost runs past its target and the engine knocks.', typical: 'Drawn as an internal gate with its actuator.', figures: (n) => (n.point ? [['Holding', `${f(n.point.map, 0)} kPa in the manifold`]] : []) });
    add({ id: 'compWheel', name: many ? 'Compressor wheels' : 'Compressor wheel', system: 'induction', qty: p.turbos, what: 'Throws the air outwards and packs it into the housing.', wrong: 'Run past its map it makes heat, not air.', typical: size, figures: () => [['Wheel', `about ${f(2 * (17 + 6.5 * (p.derived.displacementL / p.turbos)), 0)} mm, estimated`]] });
    add({ id: 'compressor', name: many ? 'Compressor housings' : 'Compressor housing', system: 'induction', qty: p.turbos, what: 'Slows the air the wheel throws, which turns its speed into pressure.', wrong: 'Shut the throttle on full boost and the air surges back through it.', typical: size, figures: () => [] });
  }
  return list;
}

/** The lift mechanism's setting in words. @param {any} cfg @param {number} x */
export const liftName = (cfg, x) => { const s = liftStateAt(cfg, x); return `${f(s.liftMm, 1)} mm`; };
