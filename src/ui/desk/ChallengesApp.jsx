/**
 * The Challenges app: SANDBOX's goals (challenges/challenges.js), on the laptop. CAREER's
 * laptop does not have it (EcuLab.jsx CAREER_APPS), as SANDBOX's does not have Jobs.
 *
 * Each card is a car and a target. START puts the challenge's car on the bench (asking
 * first if there is an engine on it already, because it replaces it), and the
 * challenge bar (ChallengeBar.jsx) carries GRADE and LEAVE while it runs. GRADE comes
 * back here, so the running card is where its last grade shows: every check, what the
 * car measured, and where in the game to see it for yourself (HOW_TO_SEE).
 */

import { Check } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { customerCar } from '../career/cars.js';
import { HOW_TO_SEE } from '../career/evaluate.js';
import { CHALLENGES } from '../challenges/challenges.js';
import { Button } from '../primitives/Button.jsx';
import { ACTIONS } from '../state/reducer.js';
import { useBuild, useChallenges, useSession } from '../state/StoreProvider.jsx';
import { useUnits } from '../units.js';

import apps from './Apps.module.css';
import styles from './ChallengesApp.module.css';

/**
 * @returns {React.ReactElement}
 */
export function ChallengesApp() {
  const [challenges, dispatch] = useChallenges();
  const [session] = useSession();
  const [build] = useBuild();
  const [asking, setAsking] = useState(/** @type {string|null} */ (null));
  const passed = challenges.passed;
  const U = useUnits();

  // GRADE is at the top of the window and its result is on the challenge's card, which can be
  // the last of five: bring it into view, or the button looks as if it did nothing.
  const gradeRef = useRef(/** @type {HTMLUListElement|null} */ (null));
  useEffect(() => {
    if (session.challengeGrade) gradeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [session.challengeGrade]);

  /** @param {import('../challenges/challenges.js').Challenge} c */
  const start = (c) => {
    setAsking(null);
    dispatch({ type: ACTIONS.START_CHALLENGE, id: c.id, car: customerCar(c.car, 'sandbox') });
  };

  return (
    <div className={apps.pad}>
      <header className={styles.top}>
        <h2>Challenges</h2>
        <small>{passed.filter((id) => CHALLENGES.some((c) => c.id === id)).length} of {CHALLENGES.length} passed</small>
      </header>
      <p className={styles.intro}>A car and a target. Start puts the car on your bench; Grade, at the top of the window, runs the pull and checks it.</p>
      <ul className={styles.list}>
        {CHALLENGES.map((c) => {
          const running = session.challenge === c.id;
          const grade = running && session.challengeGrade?.id === c.id ? session.challengeGrade : null;
          const done = passed.includes(c.id);
          return (
            <li key={c.id} className={styles.card} data-active={running || undefined}>
              <div className={styles.head}>
                <span className={styles.title}>{c.title}</span>
                {done && <span className={styles.passed}><Check size={13} aria-hidden="true" /> Passed</span>}
                {running
                  ? <span className={styles.active}>Active</span>
                  : (
                    <Button size="sm" aria-label={`Start ${c.title}`} disabled={session.running}
                      onClick={() => (build.engineReady === false ? start(c) : setAsking(c.id))}>Start</Button>
                  )}
              </div>
              <div className={styles.car}>{c.carName}</div>
              <p className={styles.goal}>{U.powerText(c.goal)}</p>
              <ul className={styles.rules}>{c.checks.map((x) => <li key={x.label}>{U.powerText(x.label)}</li>)}</ul>
              {asking === c.id && (
                <div className={styles.confirm} role="group" aria-label={`Start ${c.title}?`}>
                  <span>This replaces the engine on your bench.</span>
                  <Button size="sm" disabled={session.running} onClick={() => start(c)}>Replace my engine</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>Cancel</Button>
                </div>
              )}
              {grade && (
                <ul ref={gradeRef} className={styles.grade} aria-label={`Last grade of ${c.title}`}>
                  {grade.results.map((x) => (
                    <li key={x.check.label} className={styles.result} data-pass={x.pass || undefined}>
                      <span className={styles.verdict}>{x.pass ? 'Pass' : 'Not yet'}</span>
                      <span className={styles.label}>{U.powerText(x.check.label)}</span>
                      <span className={styles.measured}>{U.powerText(x.measured)}</span>
                      {!x.pass && HOW_TO_SEE[x.check.type] && <span className={styles.how}>How to see it: {HOW_TO_SEE[x.check.type]}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {done && <p className={styles.teaches}>{c.teaches}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
