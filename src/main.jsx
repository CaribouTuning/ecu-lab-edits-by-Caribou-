/**
 * Application entry point.
 *
 * Deliberately thin: mount the app inside an error boundary and get out of the way.
 */

import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import './ui/tokens.css';
import './ui/sketch.css';

import { ErrorBoundary } from './ui/ErrorBoundary.jsx';
import { parseRoute } from './ui/routing.js';
import { StartScreen } from './ui/screens/StartScreen.jsx';
import { fetchShopEarly } from './ui/desk/shopFiles.js';
import { BUILD_VERSION } from './version.js';
import { trackVisibleHeight } from './ui/visibleHeight.js';

trackVisibleHeight();

/** The page was already fetched past a kept copy once (index.html). */
const FRESH = /[?&]fresh=/.test(window.location.search);
/**
 * The app itself, in files of its own: the start screen needs an eighth of the script, so it is
 * on screen while the rest is still on its way. Asked for now, so the wait for it is no longer.
 */
const app = import('./ui/EcuLab.jsx').then((m) => m.default);
// index.html's guard against a missing file ends once anything is drawn: the same answer here.
app.then(() => {
  // After the start screen has drawn, and the app is in: neither waits on these megabytes.
  window.setTimeout(fetchShopEarly, 600);
}, () => {
  if (!FRESH) window.location.replace(`${window.location.pathname}?fresh=${Date.now()}${window.location.hash}`);
});

/**
 * The start screen first, then the app. The app's store solves the default engine's breathing
 * as it mounts (a few seconds on a phone), which the start screen does not need: it is drawn
 * at once, the app mounts behind the first frame, and a way in tapped meanwhile is handed on.
 * @returns {React.ReactElement}
 */
function Boot() {
  const atStart = parseRoute(window.location.hash).view === 'start';
  const [App, setApp] = useState(/** @type {React.ComponentType<any>|null} */ (null));
  const [lost, setLost] = useState(false);
  const [ready, setReady] = useState(!atStart);
  const [held, setHeld] = useState(/** @type {'career'|'sandbox'|'tutorial'|null} */ (null));
  useEffect(() => { app.then((C) => setApp(() => C), () => { if (FRESH) setLost(true); }); }, []);
  useEffect(() => {
    if (ready) return undefined;
    // After the start screen is on screen: the second frame's callback runs once the first has
    // been drawn, then the app (one frame was not enough: the app's mount held the first back).
    let f = 0;
    let t = 0;
    f = requestAnimationFrame(() => { f = requestAnimationFrame(() => { t = window.setTimeout(() => setReady(true), 0); }); });
    return () => { cancelAnimationFrame(f); clearTimeout(t); };
  }, [ready]);
  if (lost) return <p className="boot-note" role="alert">ECU Lab could not load. Check your connection, then refresh this page.</p>;
  if (App && ready) return <App blankStart startWith={held} startShown={atStart} />;
  // A way in was tapped, or a page was asked for by its address, before the app is here.
  if (held || !atStart) return <p className="boot-note">Loading ECU Lab…</p>;
  const go = (w) => () => { setHeld(w); setReady(true); };
  return <StartScreen onCareer={go('career')} onStart={go('sandbox')} onTutorial={go('tutorial')} version={BUILD_VERSION} />;
}

// The mark the page left when it had to fetch itself past a kept copy (index.html).
if (FRESH) {
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Boot />
    </ErrorBoundary>
  </React.StrictMode>,
);
