/**
 * SANDBOX's challenges: a goal and a car to reach it on, graded by career's grader
 * (gradeChecks in career/evaluate.js) with no shop, no money and no customer.
 *
 * Each brings its own car, a preset from the catalogue with anything already done to
 * it, so a target can be sized to the engine and two players' results mean the same
 * thing. The headline goal is the one `complaint` check, the rules are `request`
 * checks, and every challenge carries career's SAFE checks: a tune that knocks, runs
 * lean or wears the engine out does not pass, whatever it makes.
 *
 * Every target was set from a worked solution and is held to it by
 * tests/challenges.test.js: each challenge fails as delivered and passes once solved
 * (tests/challengeSolutions.js).
 */

import { SAFE, withMods } from '../career/criteria.js';

/**
 * @typedef {object} Challenge
 * @property {string} id
 * @property {string} title short, for the card and the bar
 * @property {string} goal one or two sentences: what to achieve
 * @property {string} carName what the card calls the car
 * @property {import('../career/cars.js').CarSpec} car
 * @property {import('../career/jobs.js').Criterion[]} checks
 * @property {string} teaches shown once it is passed
 */

/** @type {Challenge[]} */
export const CHALLENGES = [
  {
    id: 'pump-gas-v8',
    title: 'Pump-gas V8',
    carName: 'GM LS6 (Cadillac CTS-V)',
    goal: 'Make 350 wheel horsepower on 91 octane, with the injectors under 85% duty.',
    car: { preset: 'ls6' },
    checks: [
      ...SAFE,
      { type: 'minHp', kind: 'complaint', hp: 350, label: '350 wheel horsepower' },
      { type: 'fuelIs', kind: 'request', octaneIdx: 0, label: 'Runs on 91 octane' },
      { type: 'maxDuty', kind: 'request', max: 85, label: 'Injectors under 85% duty' },
    ],
    teaches: 'Bolt-ons find the power, but the factory injectors run out of time to spray the fuel it needs: duty is how much of each cycle an injector spends open. Bigger injectors, scaled in the ECU, give the headroom back.',
  },
  {
    id: 'breathe',
    title: 'Bolt-ons and a cam, then the tune',
    carName: 'GM LS1 (C5 Corvette)',
    goal: 'It comes with an intake, exhaust, headers and a cam 12° longer fitted, and the factory tune still on it. The power is there, but it runs leaner than its fuel table asks for. Reach a Tuning Score of 95 and keep at least 340 wheel horsepower, naturally aspirated, at the factory rev limit.',
    // The tune is the goal here, not the power. With the valve-flow model the parts make
    // their power on the factory tune: 347 whp at a Tuning Score of 92 as delivered, the MAF
    // reading 10% low, and 348 at 100 once tuned. No power target separates the two, so the
    // score is the complaint, and the power is a floor a detuned engine would fall under.
    car: { preset: 'ls1', build: (b) => ({ ...withMods({ intake: true, exhaust: true, headers: true })(b), engineConfig: { ...b.engineConfig, camDuration: b.engineConfig.camDuration + 12, exhaustCamDuration: (b.engineConfig.exhaustCamDuration ?? b.engineConfig.camDuration) + 12, springRate: Math.max(b.engineConfig.springRate ?? 50, 80) } }) },
    checks: [
      ...SAFE,
      { type: 'score', kind: 'complaint', min: 95, label: 'Tuning Score of at least 95' },
      { type: 'minHp', kind: 'request', hp: 340, label: 'At least 340 wheel horsepower' },
      { type: 'naOnly', kind: 'request', label: 'No turbo, supercharger or nitrous' },
      { type: 'maxRedline', kind: 'request', max: 6000, label: 'Rev limit no higher than 6000 RPM' },
    ],
    teaches: 'Parts that help an engine breathe change how much air it takes in, and when, and the ECU only knows what its tables tell it. The parts made the power by themselves; the tune is what makes the mixture the one you asked for, so the engine is safe making it.',
  },
  {
    id: 'big-turbo-91',
    title: 'Big turbo, cheap fuel',
    carName: 'BMW B58B30M1',
    goal: 'Make 400 wheel horsepower on 91 octane, with exhaust temperature under 850 °C.',
    car: { preset: 'b58-m1' },
    checks: [
      ...SAFE,
      { type: 'minHp', kind: 'complaint', hp: 400, label: '400 wheel horsepower' },
      { type: 'fuelIs', kind: 'request', octaneIdx: 0, label: 'Runs on 91 octane' },
      { type: 'maxEgt', kind: 'request', max: 850, label: 'Exhaust under 850 °C' },
    ],
    teaches: 'Boost makes power until the compressor runs out of map or the exhaust runs out of temperature. A bigger compressor moves the first limit; the second is why the last few psi are rarely worth it on pump gas.',
  },
  {
    id: 'e85-gti',
    title: 'E85 hatch',
    carName: 'VW EA888.3 (GTI)',
    goal: 'Make 255 wheel horsepower on E85, with the injectors under 85% duty.',
    car: { preset: 'ea888-gti' },
    checks: [
      ...SAFE,
      { type: 'minHp', kind: 'complaint', hp: 255, label: '255 wheel horsepower' },
      { type: 'fuelIs', kind: 'request', octaneIdx: 3, label: 'Runs on E85' },
      { type: 'maxDuty', kind: 'request', max: 85, label: 'Injectors under 85% duty' },
    ],
    teaches: 'E85 resists knock far better than pump gas, so it takes more boost and more spark, but it needs about 40% more fuel by volume for the same air. The injectors and their scaling come first.',
  },
  {
    id: 'mile-high',
    title: 'A mile high',
    carName: 'Toyota 2JZ-GTE',
    goal: 'The car lives at 1,600 m, where the air is thinner. Get it back to the 275 wheel horsepower it makes at sea level.',
    car: { preset: '2jz-gte', env: { altitudeM: 1600 } },
    checks: [
      ...SAFE,
      { type: 'minHp', kind: 'complaint', hp: 275, label: '275 wheel horsepower' },
    ],
    teaches: 'Boost is measured from the air outside, so the same psi a mile up is less air in the cylinder. A turbo car can win it back with 2 to 3 psi more, as long as the compressor has room. Newer turbo cars, such as the BMW N54, do this by themselves: their computers aim for torque, not boost.',
  },
];

/** @param {string} id @returns {Challenge|undefined} */
export const challengeById = (id) => CHALLENGES.find((c) => c.id === id);
