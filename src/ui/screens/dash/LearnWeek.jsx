/**
 * Learn: the first week (article 43, tutorial/firstWeek.js), and what a real car adds to it
 * (articles 44 and 45).
 */

import { Check, X } from 'lucide-react';
import React, { useState } from 'react';

import { FIRST_WEEK, WEEK_KEY, dayDone, reviveWeek } from '../../tutorial/firstWeek.js';

import { Article } from './learnShelf.jsx';
import styles from './LearnWeek.module.css';
import text from './LearnScreen.module.css';

const load = () => {
  try { return reviveWeek(JSON.parse(localStorage.getItem(WEEK_KEY) ?? 'null')); } catch { return reviveWeek(null); }
};
/** @param {import('../../tutorial/firstWeek.js').WeekProgress} p */
const save = (p) => {
  try { localStorage.setItem(WEEK_KEY, JSON.stringify(p)); } catch { /* private mode: kept for this visit only */ }
};

/** @param {{q: import('../../tutorial/firstWeek.js').Question, pick: number|undefined, onPick: (i: number) => void}} props */
function Quiz({ q, pick, onPick }) {
  const right = pick === q.answer;
  return (
    <div className={styles.quiz} role="group" aria-label={q.ask}>
      <p className={styles.ask}>{q.ask}</p>
      {q.options.map((o, i) => (
        <button key={o} type="button" className={styles.option} aria-pressed={pick === i} data-right={pick === i ? String(right) : undefined} onClick={() => onPick(i)}>
          {o}{pick === i && (right ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />)}
        </button>
      ))}
      <p className={styles.why} role="status">
        {pick == null ? null : right ? <><b>Right.</b> {q.why}</> : <><b>Not that one.</b> Read the page again, then try another.</>}
      </p>
    </div>
  );
}

/** @param {{onSandbox?: () => void}} props */
function Week({ onSandbox }) {
  const [p, setP] = useState(load);
  const firstOpen = FIRST_WEEK.findIndex((d) => !dayDone(d, p));
  const [open, setOpen] = useState(firstOpen === -1 ? 0 : firstOpen);
  /** @param {string} id @param {(r: {done: number[], picks: Record<number, number>}) => object} f */
  const change = (id, f) => {
    const next = { ...p, [id]: { ...p[id], ...f(p[id]) } };
    save(next);
    setP(next);
  };
  const finished = FIRST_WEEK.filter((d) => dayDone(d, p)).length;
  return (
    <>
      Seven days, about an hour each, from no knowledge to a tune file of your own. Each day: read a page, do it on the engine, answer two questions. The last day is an exam: a car with only a start-up file in it, graded on the dyno. The engine work is in SANDBOX and the customers are in CAREER: change between them from the start screen.
      <p className={styles.count} role="status">{finished} of {FIRST_WEEK.length} days done</p>
      <ol className={styles.days}>
        {FIRST_WEEK.map((d, di) => {
          const r = p[d.id];
          const done = dayDone(d, p);
          const on = open === di;
          return (
            <li key={d.id} className={styles.day}>
              <button type="button" className={styles.dayHead} aria-expanded={on} onClick={() => setOpen(on ? -1 : di)}>
                <span>Day {di + 1}. {d.title}</span>
                {done && <Check size={15} aria-label="done" />}
              </button>
              {on && (
                <div className={styles.dayBody}>
                  <p>{d.aim}</p>
                  <h4>Read</h4>
                  <p>{d.read.map((x, i) => <React.Fragment key={x.label}>{i > 0 && ', '}<a className={styles.link} href={`#/learn/${x.page}`}>{x.label}</a></React.Fragment>)}</p>
                  <h4>Do</h4>
                  <ul className={styles.tasks}>
                    {d.tasks.map((t, i) => (
                      <li key={t.text}>
                        <label>
                          <input type="checkbox" checked={r.done.includes(i)} onChange={() => change(d.id, (x) => ({ done: x.done.includes(i) ? x.done.filter((n) => n !== i) : [...x.done, i] }))} />
                          <span>{t.text}</span>
                        </label>
                        <a className={styles.link} href={t.href} onClick={t.href === '#/shop' ? undefined : onSandbox}>{t.href === '#/shop' ? 'Opens CAREER' : t.label} ›</a>
                        {t.href === '#/shop' && <span className={styles.leaves}>Your sandbox engine is kept. The next link here to BUILD, TUNE or DYNO brings it back.</span>}
                      </li>
                    ))}
                  </ul>
                  <h4>Check yourself</h4>
                  {d.quiz.map((q, i) => <Quiz key={q.ask} q={q} pick={r.picks[i]} onPick={(o) => change(d.id, (x) => ({ picks: { ...x.picks, [i]: o } }))} />)}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function SteadyAndRamp() {
  return (
    <>
      <b className={text.em}>Two ways to fill a table.</b> A tuner uses both, in this order.
      <br /><br /><b className={text.em}>Steady state, cell by cell.</b> The dyno holds one speed, you hold one load, and the engine sits on a single cell while you correct it. Then you move to the next. It is slow and exact, and it is how the cells the car is driven in are done. It is not for full throttle: holding an engine there soaks it in heat.
      <br /><br /><b className={text.em}>Ramp runs.</b> The engine sweeps through the speeds at full throttle in a few seconds, and you change the tables between runs, from the log. That is every pull in this app: its dyno only sweeps. For the light-load cells, pull at 70% and 40% throttle and work out the cells from the log by hand (article 37 has the sum).
      <br /><br /><b className={text.em}>Cells no log reached.</b> Never leave a spike or a hole beside a corrected cell. Carry the trend on smoothly, and richer and with less spark where you are guessing.
      <br /><br /><b className={text.em}>Save every step.</b> One file per change, never overwritten, named so that you can find it: car, date, number, what changed (<i>350z_0412_03_ve-from-log</i>). Keep the log that proved each one. Here, the four map slots on TUNE hold whole tunes, and DYNO › HISTORY says what changed between two pulls.
      <br /><br /><b className={text.em}>Compare fairly.</b> Same load, same gear, same temperatures, and the same dyno. Repeat a pull before you believe a gain of 1–2%.
      <br /><br /><b className={text.em}>Read more:</b> HP Academy, webinar 129, &ldquo;Steady State vs Ramp Run: Understanding Dyno Modes&rdquo;, and its Practical Standalone Tuning course, steps 7 (steady state fuel) and 9 (full power).
    </>
  );
}

function RealCar() {
  return (
    <>
      The method you practised here carries over. These are the things a simulator cannot make you do.
      <br /><br /><b className={text.em}>Before the laptop: is the engine healthy?</b> Compression or leak-down even across the cylinders. No vacuum, boost or exhaust leaks. Fresh oil, enough coolant, good plugs, charged battery. Fuel pressure measured, with load on it. No fault codes you cannot explain. If it fails here, stop: this is a repair, not a tune.
      <br /><br /><b className={text.em}>Read the stock file and save it in two places.</b> Keep a battery charger on the car while you read and write. Losing power during a write can leave the ECU dead.
      <br /><br /><b className={text.em}>Check what the ECU believes.</b> Key on, engine off: manifold pressure should match the barometer, and coolant and air temperature should agree on a cold engine. On a standalone ECU, check with a timing light that the spark fires where the ECU says it does. If that is 5° out, every number in your spark table is a lie.
      <br /><br /><b className={text.em}>Enter the makers&apos; data.</b> Injector flow at your fuel pressure, dead time against voltage, the MAF curve for the housing fitted. Use the maker&apos;s sheet for that exact part, not a guess from a forum.
      <br /><br /><b className={text.em}>Fit a wideband you trust</b>, upstream of the catalyst, with no exhaust leak ahead of it, set to the right fuel. Misfires read lean on it. The narrowband in most cars cannot see a full-throttle mixture. Know which way your gauge shows numbers: most print lambda × 14.7 whatever is in the tank, so work in lambda.
      <br /><br /><b className={text.em}>The first pull is the gentle one.</b> Rich, retarded, lowest boost, warm but not hot. Go to part of the rev range, lift, and read the log before going further. Someone else watches lambda and knock while one person drives the dyno.
      <br /><br /><b className={text.em}>Lift off at once if</b> lambda goes leaner than the target, there is any knock, boost passes its target, oil or fuel pressure falls, coolant or intake temperature runs away, or you hear or smell something new. Then find out why. Never run it again to see whether it happens twice.
      <br /><br /><b className={text.em}>One change, one pull, one saved file.</b>
      <br /><br /><b className={text.em}>Where to do it.</b> On a dyno, with fans, or on a closed track. Full-throttle runs on a public road are dangerous and break the law almost everywhere, and nobody can drive and watch a laptop.
      <br /><br /><b className={text.em}>The law.</b> A road car must still pass its emissions rules. In the United States the Clean Air Act forbids removing or disabling emissions controls, and selling parts or tunes that do; other countries have rules of their own. Leave the catalyst, its sensors and their monitors working, and check your own rules first.
      <br /><br /><b className={text.em}>When to stop.</b> When torque stops rising, when the parts run out, when you do not understand the log, or when the number is good and the margin is still there. For your first real file choose a healthy, mildly modified car without boost, and have an experienced tuner look at the file and the log before anyone drives it hard.
      <br /><br /><b className={text.em}>Read more:</b> HP Academy, &ldquo;Pre-Tuning Essentials&rdquo; and Practical Standalone Tuning, step 4 (base timing and fuel pressure); MoTeC, &ldquo;M1 Initial checklist&rdquo;; US EPA enforcement alert, &ldquo;Aftermarket Defeat Devices and Tampering are Illegal&rdquo; (December 2020), on Clean Air Act section 203(a)(3).
    </>
  );
}

/** @param {{onSandbox?: () => void}} props @returns {React.ReactElement} */
export function LearnWeek({ onSandbox }) {
  return (
    <>
      <div className={text.part}>Part 6: Your first tune file</div>
      <div className={text.partGoal}>After this part you can build a tune from a start-up file, and you know what a real car adds.</div>
      <Article lazy title="43. Your first week, day by day"><Week onSandbox={onSandbox} /></Article>
      <Article title="44. Steady cells, ramp runs, and saving your work"><SteadyAndRamp /></Article>
      <Article title="45. Your first file on a real car"><RealCar /></Article>
    </>
  );
}
