/**
 * A debounced save that closing the page cannot lose: it runs after `ms`, or at once when the
 * page is put away (closed, reloaded, or a phone switching apps) with the save still to come.
 *
 * @param {() => void} save
 * @param {number} ms
 * @returns {() => void} drops the save: a newer one replaces it
 */
export function saveSoon(save, ms) {
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('pagehide', now);
    document.removeEventListener('visibilitychange', hidden);
  };
  const now = () => { stop(); save(); };
  const hidden = () => { if (document.visibilityState === 'hidden') now(); };
  const timer = setTimeout(now, ms);
  window.addEventListener('pagehide', now);
  document.addEventListener('visibilitychange', hidden);
  return stop;
}
