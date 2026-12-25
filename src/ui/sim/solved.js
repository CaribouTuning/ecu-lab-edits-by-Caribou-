/**
 * The factory engines the build solved (scripts/solve-engines.js), fetched one at a time as the
 * player looks at one. They come from the same build as this code, and carry the physics
 * fingerprint it was tested against: a file from another build is not used. Missing, late or
 * unreadable, the engine is solved here instead, as any other is.
 */

import FINGERPRINT from '../../../tests/fixtures/fingerprint.sha256?raw';

/** Vite's own: which build this is, and the address it is served from. */
// @ts-expect-error Vite writes `import.meta.env` in by its exact spelling; the types do not know it.
const ENV = import.meta.env ?? {};

/** How long a pick waits for its file before the engine is solved here instead, ms. */
const WAIT_MS = 6000;

/** @type {Map<string, Promise<any>>} */
const asked = new Map();

/** @param {string} name @returns {Promise<any>} the file, or null */
function get(name) {
  if (!ENV.PROD) return Promise.resolve(null);
  const kept = asked.get(name);
  if (kept) return kept;
  const read = fetch(`${ENV.BASE_URL}solved/${name}.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((f) => (f?.stamp === FINGERPRINT.trim() ? f : null));
  const p = Promise.race([read, new Promise((resolve) => { setTimeout(() => resolve(null), WAIT_MS); })]).catch(() => null);
  asked.set(name, p);
  // Not there this time (a dropped connection): asked for again at the next look.
  p.then((f) => { if (!f) asked.delete(name); });
  return p;
}

/** @param {string} id @returns {Promise<{patch: any, snap: any}|null>} */
export const solvedEngine = (id) => get(id);

/** @returns {Promise<Set<string>>} the engines the build solved */
export const solvedIds = () => get('index').then((f) => new Set(f?.ids ?? []));
