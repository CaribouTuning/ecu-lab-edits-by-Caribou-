/**
 * The first week: a newcomer's path through what the app already has, a day at a time, to the
 * CAREER job that is its exam (career/jobs.js 'first-file'). Each day is something to read,
 * something to do on a real screen, and two questions that a reader who only clicked through
 * will get wrong. `LearnWeek.jsx` draws it; `tests/first-week.test.js` holds it to the app.
 */

/**
 * @typedef {object} Question
 * @property {string} ask
 * @property {string[]} options
 * @property {number} answer the right option
 * @property {string} why shown once answered, right or wrong
 */
/**
 * @typedef {object} Day
 * @property {string} id
 * @property {string} title
 * @property {string} aim what you can do after it
 * @property {{page: string, label: string}[]} read LEARN pages
 * @property {{text: string, href: string, label: string}[]} tasks
 * @property {Question[]} quiz
 */

/** @type {Day[]} */
export const FIRST_WEEK = [
  {
    id: 'baseline', title: 'Your engine, and a baseline',
    aim: 'Say what the ECU measures and what it commands, and make a pull to compare everything with.',
    read: [{ page: 'start', label: 'Start here' }],
    tasks: [
      { text: 'In SANDBOX, pick the Nissan VQ35DE Rev-Up. Every day this week uses it.', href: '#/build/engine', label: 'BUILD › ENGINE' },
      { text: 'Start it and hold the throttle. Watch manifold pressure, airflow and lambda move: those are measured. Spark, injector time and idle air are commanded.', href: '#/live', label: 'ENGINE STAND' },
      { text: 'Pull it at full throttle. Read the pull log before the power.', href: '#/dyno/result', label: 'DYNO' },
      { text: 'On TUNE, copy this tune into Map 2 and leave it there. That is your stock file: the way back.', href: '#/tune/airflow', label: 'TUNE' },
    ],
    quiz: [
      { ask: 'Which of these does the ECU command, rather than measure?', options: ['Manifold pressure', 'How long each injector stays open', 'Intake air temperature'], answer: 1,
        why: 'Sensors tell the ECU pressure, temperature, airflow and lambda. It answers with injector time and spark.' },
      { ask: 'Why keep a copy of the stock file you never edit?', options: ['It makes more power', 'The ECU needs two files', 'If a change goes wrong, you can go back to something known to run'], answer: 2,
        why: 'On a real car, reading out and saving the original file is the first thing you do.' },
    ],
  },
  {
    id: 'injectors', title: 'Fuel is time',
    aim: 'Fit injectors and tell the ECU about them.',
    read: [{ page: 'fuel', label: 'Fuel' }],
    tasks: [
      { text: 'Fit the 440 cc injectors and change nothing else. Pull, and read what went wrong.', href: '#/build/fuel', label: 'BUILD › FUEL SYSTEM' },
      { text: 'Give the ECU the new size. Pull again: the mixture comes back without touching the FUEL table.', href: '#/tune/injectors', label: 'TUNE › INJECTORS' },
      { text: 'In CAREER, do Dana’s job: the same fault, on a customer’s car.', href: '#/shop', label: 'CAREER' },
    ],
    quiz: [
      { ask: 'After an injector swap the engine is about 40% rich everywhere. What do you change?', options: ['The injector size the ECU was told', 'The FUEL table, 40% leaner', 'The spark, to burn the extra fuel'], answer: 0,
        why: 'One wrong number makes every cell wrong by the same factor. Fix that number and every cell is right again.' },
      { ask: 'Injector duty reads 95% at redline and the top end goes lean. What helps?', options: ['A richer FUEL table', 'Bigger injectors, or asking for less air', 'More spark'], answer: 1,
        why: 'There is no time left to add fuel. A table can only ask for more of what the injector cannot give.' },
    ],
  },
  {
    id: 'air', title: 'Make the air right',
    aim: 'Correct the MAF and the VE table from a log.',
    read: [{ page: 'air', label: 'Air and VE' }],
    tasks: [
      { text: 'Fit the cold air intake. Pull, and find the MAF entry in the log.', href: '#/build/boltons', label: 'BUILD › BOLT-ONS' },
      { text: 'Set the MAF scalar, then pull again.', href: '#/tune/sensors', label: 'TUNE › SENSORS' },
      { text: 'A stock Nissan ECU fuels from its MAF and has no VE table. Set the Air-mass strategy to Speed-density + MAF trim, as an aftermarket ECU works, for the next two steps.', href: '#/tune/airflow', label: 'TUNE › AIRFLOW' },
      { text: 'Fit the headers and the cat-back too, and pull. The MAF is right now, so what is still lean is the VE table: the engine breathes better than it says.', href: '#/build/boltons', label: 'BUILD › BOLT-ONS' },
      { text: 'Work one VE cell out by hand, table × measured ÷ asked, and check it against the log correction. Then apply half, pull, and repeat until every cell is inside 2%.', href: '#/tune/airflow', label: 'TUNE › AIRFLOW' },
      { text: 'In CAREER, do Marcus’s job.', href: '#/shop', label: 'CAREER' },
    ],
    quiz: [
      { ask: 'A cell holds 90% VE. You asked for 12.6:1 and logged 13.2:1. The new value is about', options: ['86%', '90%', '94%'], answer: 2,
        why: '90 × 13.2 ÷ 12.6 = 94.3. It ran lean, so there was more air than the table said.' },
      { ask: 'After an intake change the error is the same 10% at every speed. It is most likely', options: ['The MAF calibration', 'The VE table', 'The spark table'], answer: 0,
        why: 'In this app a new housing scales the sensor’s reading by one factor, and a VE error is different in every cell. On a real car the MAF’s error usually varies with airflow too.' },
    ],
  },
  {
    id: 'mixture', title: 'Read a log, set the mixture',
    aim: 'Tell a wrong target from a missed one, and choose a target.',
    read: [{ page: 'pull', label: 'Reading a pull' }],
    tasks: [
      { text: 'On FUEL, note the full-throttle rows. Set them to 11.6 and pull, then to 12.6 and pull. Compare power and exhaust temperature.', href: '#/tune/fuel', label: 'TUNE › FUEL' },
      { text: 'Pin one of those pulls in HISTORY so the next is drawn against it.', href: '#/dyno/history', label: 'DYNO › HISTORY' },
      { text: 'Pull at 40% throttle and read the mixture. A tune is driven at part throttle far more than flat out.', href: '#/dyno/data', label: 'DYNO › DATA' },
      { text: 'In CAREER, do Tony’s job: all the way to the limiter.', href: '#/shop', label: 'CAREER' },
    ],
    quiz: [
      { ask: 'The FUEL table asks for 12.6:1 and the wideband reads 13.4:1. You should', options: ['Write 11.8 in the FUEL table', 'Find why the ECU has the air or the injectors wrong', 'Add spark'], answer: 1,
        why: 'The target is right and was missed. Bending the target hides the fault until the load changes.' },
      { ask: 'Lambda 0.86 on petrol is about', options: ['12.6:1', '14.7:1', '16.0:1'], answer: 0,
        why: '0.86 × 14.7 = 12.6: a normal full-throttle target without boost.' },
    ],
  },
  {
    id: 'spark', title: 'Spark, from the safe side',
    aim: 'Find best torque or the knock limit, whichever comes first, and leave a margin.',
    read: [{ page: 'spark', label: 'Spark and knock' }],
    tasks: [
      { text: 'Take 6° out of the full-throttle rows and pull. Slow, hot and safe.', href: '#/tune/spark', label: 'TUNE › SPARK' },
      { text: 'Add 2° at a time, pulling between. Write down torque each time. Stop at a speed when torque there stops rising, or the log shows knock; then take 2–3° back out.', href: '#/dyno/log', label: 'DYNO › PULL LOG' },
      { text: 'On the ECU screen, open Conditions, set ambient to 40 °C and pull again. If it knocks now, you had no margin. Set it back to 25 °C.', href: '#/live', label: 'ENGINE STAND' },
      { text: 'In CAREER, take the Ignition timing course.', href: '#/shop', label: 'CAREER' },
    ],
    quiz: [
      { ask: '26° and 29° make the same torque, with no knock at either. You keep', options: ['29°, it might make more later', '26°', '32°, to be sure'], answer: 1,
        why: 'MBT is the least advance that makes best torque. The extra 3° buys nothing and spends your margin.' },
      { ask: 'The engine sounded fine, but the log says the ECU pulled 3° for knock at 3000 RPM. The tune is', options: ['Fine, knock control handled it', 'Too advanced there: take spark out', 'Too rich'], answer: 1,
        why: 'Knock control is a net to catch a mistake. A finished tune does not need it.' },
    ],
  },
  {
    id: 'boost', title: 'Boost, and when to stop',
    aim: 'Prepare a tune before the hard pull, not after it.',
    read: [{ page: 'boost', label: 'Boost and adders' }, { page: 'job', label: 'A whole job' }],
    tasks: [
      { text: 'Fit a turbo and an intercooler.', href: '#/build/induction', label: 'BUILD › INDUCTION' },
      { text: 'Set 6 psi. Then choose “Build it with the guide” and make the rows above 100 kPa safe before the first pull: richer, and with spark out.', href: '#/tune/boost', label: 'TUNE › BOOST' },
      { text: 'Pull, and read the log in its order: setup, fuel, spark, boost.', href: '#/dyno/log', label: 'DYNO › PULL LOG' },
    ],
    quiz: [
      { ask: 'Halfway up a boosted pull the wideband climbs from 12.0 to 13.5:1. You', options: ['Finish the pull so the log is complete', 'Lift off now, then find out why', 'Add boost to cool it'], answer: 1,
        why: 'Lean under boost can break an engine in one pull. Half a log is enough to find the cause.' },
      { ask: 'You raise boost by 3 psi. What has to be checked again?', options: ['Only the boost target', 'Only the spark', 'Air, mixture, spark and injector duty'], answer: 2,
        why: 'More boost is more air, and everything after the air moves with it.' },
    ],
  },
  {
    id: 'exam', title: 'Your first file',
    aim: 'Build a whole tune from a start-up file, on your own, and have it graded.',
    read: [{ page: 'job', label: 'A whole job, articles 42, 44 and 45' }],
    tasks: [
      { text: 'In CAREER, take Lou’s 350Z. The ECU has a generic start-up file in it and every table is yours to make. Lou comes in after Dana, Marcus and Tony, and needs the Ignition timing course.', href: '#/shop', label: 'CAREER' },
      { text: 'Work without the advisor’s numbers: a real ECU does not print them. Use the log, your torque figures and the order you know: parts, air, mixture, spark, proof.', href: '#/tune/injectors', label: 'TUNE' },
      { text: 'Hand it back. It is pulled at full throttle, at part throttle and on a 40 °C day.', href: '#/shop', label: 'CAREER' },
    ],
    quiz: [
      { ask: 'Put a new tune in order:', options: ['Spark, mixture, air, injector data', 'Injector data, air, mixture, spark', 'Mixture, spark, air, injector data'], answer: 1,
        why: 'Each step stands on the one before. Spark set on a wrong mixture has to be done again.' },
      { ask: 'On a real car, you have a clean log at 20 °C with full power. You are', options: ['Finished', 'Ready to repeat it hot, at part throttle, and with a margin left', 'Ready to add 2° for luck'], answer: 1,
        why: 'The car will see hot days, heat soak and worse fuel. A tune is finished when it is safe on those too.' },
    ],
  },
];

/** Where a day's answers and ticks are kept. */
export const WEEK_KEY = 'ecuLab.firstWeek';

/**
 * What the player has done: each day's ticked tasks and its answers.
 * @typedef {Record<string, {done: number[], picks: Record<number, number>}>} WeekProgress
 */

/**
 * Progress read back from storage; anything that is not a progress record is dropped.
 * @param {unknown} raw
 * @returns {WeekProgress}
 */
export function reviveWeek(raw) {
  /** @type {WeekProgress} */
  const out = {};
  const src = raw && typeof raw === 'object' ? /** @type {any} */ (raw) : {};
  for (const d of FIRST_WEEK) {
    const r = src[d.id];
    out[d.id] = {
      done: Array.isArray(r?.done) ? r.done.filter((/** @type {any} */ i) => Number.isInteger(i) && d.tasks[i]) : [],
      picks: r?.picks && typeof r.picks === 'object' ? Object.fromEntries(Object.entries(r.picks).filter(([q, o]) => d.quiz[Number(q)]?.options[/** @type {any} */ (o)] != null)) : {},
    };
  }
  return out;
}

/**
 * A day is finished when everything in it is ticked and both questions are answered right.
 * @param {Day} d @param {WeekProgress} p
 */
export const dayDone = (d, p) => {
  const r = p[d.id];
  return !!r && d.tasks.every((_, i) => r.done.includes(i)) && d.quiz.every((q, i) => r.picks[i] === q.answer);
};
