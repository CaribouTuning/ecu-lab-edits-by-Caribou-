/**
 * Persistence adapter.
 *
 * The original build called `window.storage`, which only exists inside the Claude
 * Artifact sandbox. Everywhere else those calls threw and were silently swallowed by
 * a `try/catch`, so career stats never persisted and nothing said so.
 *
 * This picks the best backend available and degrades quietly to an in-memory store,
 * so the app works identically whether it is running as an artifact, on a static
 * host, or in a test with no DOM at all.
 */

const KEY = 'career';

/** Final fallback so the app still runs where no persistent backend exists. */
const memory = new Map();

/** @returns {'artifact'|'local'|'memory'} which backend is in use */
export function storageBackend() {
  if (typeof window !== 'undefined' && window.storage?.get && window.storage?.set) return 'artifact';
  try {
    if (typeof localStorage !== 'undefined') {
      // Safari in private mode exposes localStorage but throws on write, so probe it.
      const probe = '__ecu_lab_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return 'local';
    }
  } catch {
    // Refused because it is full, not because it is private: what is saved there is still read.
    try { if (localStorage.length > 0) return 'local'; } catch { /* fall through to memory */ }
  }
  return 'memory';
}

/**
 * @typedef {object} Career
 * @property {number} best highest single Pull Score
 * @property {number} total sum of every Pull Score
 * @property {number} pulls how many pulls have been logged
 * @property {import('./ui/state/runLog.js').RunRecord[]} runs the banked run log,
 *   newest first. Validated as an array here and capped by its writer — this adapter
 *   deliberately knows nothing about RUN_LIMIT, which is a UI-layer policy.
 * @property {string|null} pinnedRunId the run pinned as the ghost comparison
 */

/** @type {Career} */
const EMPTY_CAREER = { best: 0, total: 0, pulls: 0, runs: [], pinnedRunId: null };

/**
 * Reads saved career stats.
 *
 * @returns {Promise<Career>} saved stats, or zeroes if nothing is stored yet
 */
export async function loadCareer() {
  try {
    let raw = null;
    switch (storageBackend()) {
      case 'artifact': raw = (await window.storage.get(KEY))?.value ?? null; break;
      case 'local': raw = localStorage.getItem(KEY); break;
      default: raw = memory.get(KEY) ?? null;
    }
    if (!raw) return { ...EMPTY_CAREER };
    const parsed = JSON.parse(raw);
    return {
      best: Number(parsed.best) || 0,
      total: Number(parsed.total) || 0,
      pulls: Number(parsed.pulls) || 0,
      // A save written before run history existed has neither key. Both coerce to the
      // empty case rather than to `undefined`, which the UI would call .find() on.
      runs: Array.isArray(parsed.runs) ? parsed.runs.filter((/** @type {unknown} */ r) => r && typeof r === 'object') : [],
      pinnedRunId: typeof parsed.pinnedRunId === 'string' ? parsed.pinnedRunId : null,
    };
  } catch {
    // A corrupt or unreadable save should never stop the app from starting.
    return { ...EMPTY_CAREER };
  }
}

/**
 * Writes career stats. Best-effort: a failure here must never interrupt play.
 *
 * @param {Partial<Career>} career
 * @returns {Promise<boolean>} whether the write succeeded
 */
export async function saveCareer(career) {
  const raw = JSON.stringify({
    best: career.best ?? 0,
    total: career.total ?? 0,
    pulls: career.pulls ?? 0,
    runs: Array.isArray(career.runs) ? career.runs : [],
    pinnedRunId: typeof career.pinnedRunId === 'string' ? career.pinnedRunId : null,
  });
  try {
    switch (storageBackend()) {
      case 'artifact': await window.storage.set(KEY, raw); return true;
      case 'local': localStorage.setItem(KEY, raw); return true;
      default: memory.set(KEY, raw); return true;
    }
  } catch {
    return false;
  }
}

/**
 * Clears saved career stats. Exposed for tests and for a future "reset career" button.
 * @returns {Promise<void>}
 */
export async function clearCareer() {
  try {
    switch (storageBackend()) {
      case 'artifact': await window.storage.set(KEY, ''); break;
      case 'local': localStorage.removeItem(KEY); break;
      default: memory.delete(KEY);
    }
  } catch { /* best-effort */ }
}

/** The career shop's save, kept apart from the pull stats above. */
const SHOP_KEY = 'shop';

/**
 * Reads the career shop's save.
 *
 * @returns {Promise<unknown>} the parsed save, or null if there is none or it is unreadable
 */
export async function loadShop() {
  try {
    let raw;
    switch (storageBackend()) {
      case 'artifact': raw = (await window.storage.get(SHOP_KEY))?.value ?? null; break;
      case 'local': raw = localStorage.getItem(SHOP_KEY); break;
      default: raw = memory.get(SHOP_KEY) ?? null;
    }
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Keeps a save this build cannot read, under a key of its own, before the shop starts anew
 * over it: a player who opens an older build, or one whose save a bug damaged, does not lose
 * it for good. One backup, the latest. Best-effort.
 *
 * @param {unknown} raw the unreadable save, as `loadShop` parsed it
 * @returns {Promise<void>}
 */
export async function backupShop(raw) {
  try {
    const text = JSON.stringify(raw);
    switch (storageBackend()) {
      case 'artifact': await window.storage.set(`${SHOP_KEY}-backup`, text); break;
      case 'local': localStorage.setItem(`${SHOP_KEY}-backup`, text); break;
      default: memory.set(`${SHOP_KEY}-backup`, text);
    }
  } catch { /* best-effort */ }
}

/**
 * Writes the career shop's save. Best-effort, like `saveCareer`.
 *
 * @param {unknown} shop
 * @returns {Promise<boolean>} whether it was written
 */
export async function saveShop(shop) {
  try {
    const raw = JSON.stringify(shop);
    switch (storageBackend()) {
      case 'artifact': await window.storage.set(SHOP_KEY, raw); return true;
      case 'local': localStorage.setItem(SHOP_KEY, raw); return true;
      default: memory.set(SHOP_KEY, raw); return true;
    }
  } catch {
    return false;
  }
}

/** SANDBOX's own engine and calibration, kept apart from the score stats and the shop. */
const SANDBOX_KEY = 'sandbox';
/** Bumped when the saved shape changes in a way an older save cannot be read into. */
export const SANDBOX_SAVE_VERSION = 1;

/**
 * Reads SANDBOX's saved engine and tables.
 * @returns {Promise<{build: any, tune: any, challenge?: string}|null>} the save, or null if there is none,
 *   it is unreadable, or it is from a version this build cannot read
 */
export async function loadSandbox() {
  try {
    let raw;
    switch (storageBackend()) {
      case 'artifact': raw = (await window.storage.get(SANDBOX_KEY))?.value ?? null; break;
      case 'local': raw = localStorage.getItem(SANDBOX_KEY); break;
      default: raw = memory.get(SANDBOX_KEY) ?? null;
    }
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s?.v !== SANDBOX_SAVE_VERSION || !s.build || !s.tune) return null;
    return { build: s.build, tune: s.tune, ...(typeof s.challenge === 'string' && { challenge: s.challenge }) };
  } catch {
    return null;
  }
}

/**
 * Writes SANDBOX's engine and tables. Best-effort: a failure never interrupts play.
 * @param {{build: object, tune: object, challenge?: string|null}} sandbox `challenge`: the id of the one running, if any
 * @returns {Promise<boolean>}
 */
export async function saveSandbox({ build, tune, challenge = null }) {
  try {
    // A selection is where the player's cursor was, not part of the calibration.
    const raw = JSON.stringify({ v: SANDBOX_SAVE_VERSION, build, tune: { ...tune, selection: null }, ...(challenge && { challenge }) });
    switch (storageBackend()) {
      case 'artifact': await window.storage.set(SANDBOX_KEY, raw); return true;
      case 'local': localStorage.setItem(SANDBOX_KEY, raw); return true;
      default: memory.set(SANDBOX_KEY, raw); return true;
    }
  } catch {
    return false;
  }
}

/**
 * Puts SANDBOX's save aside under a key of its own, so the next visit opens on an empty bench:
 * the way out when what is saved stops the game. One copy, the latest; the career is not touched.
 * @returns {Promise<void>}
 */
export async function setSandboxAside() {
  const aside = `${SANDBOX_KEY}-backup`;
  try {
    switch (storageBackend()) {
      case 'artifact': {
        const raw = (await window.storage.get(SANDBOX_KEY))?.value;
        if (raw) await window.storage.set(aside, raw);
        await window.storage.set(SANDBOX_KEY, '');
        break;
      }
      case 'local': {
        const raw = localStorage.getItem(SANDBOX_KEY);
        // Taken out first: full storage has no room for both.
        localStorage.removeItem(SANDBOX_KEY);
        if (raw) localStorage.setItem(aside, raw);
        break;
      }
      default: {
        const raw = memory.get(SANDBOX_KEY);
        if (raw) memory.set(aside, raw);
        memory.delete(SANDBOX_KEY);
      }
    }
  } catch { /* best-effort */ }
}

/** SANDBOX's challenges passed, kept apart from the career's saves. */
const CHALLENGES_KEY = 'challenges';

/**
 * Reads which sandbox challenges have been passed. Anything unreadable, or not a list
 * of ids, reads as none: a tick is not worth crashing the app over.
 *
 * @returns {Promise<{passed: string[]}>}
 */
export async function loadChallenges() {
  try {
    let raw;
    switch (storageBackend()) {
      case 'artifact': raw = (await window.storage.get(CHALLENGES_KEY))?.value ?? null; break;
      case 'local': raw = localStorage.getItem(CHALLENGES_KEY); break;
      default: raw = memory.get(CHALLENGES_KEY) ?? null;
    }
    const saved = raw ? JSON.parse(raw) : null;
    return { passed: Array.isArray(saved?.passed) ? saved.passed.filter((id) => typeof id === 'string') : [] };
  } catch {
    return { passed: [] };
  }
}

/**
 * Writes which sandbox challenges have been passed. Best-effort, like `saveCareer`.
 *
 * @param {{passed: string[]}} challenges
 * @returns {Promise<boolean>} whether it was written
 */
export async function saveChallenges(challenges) {
  try {
    const raw = JSON.stringify(challenges);
    switch (storageBackend()) {
      case 'artifact': await window.storage.set(CHALLENGES_KEY, raw); return true;
      case 'local': localStorage.setItem(CHALLENGES_KEY, raw); return true;
      default: memory.set(CHALLENGES_KEY, raw); return true;
    }
  } catch {
    return false;
  }
}
