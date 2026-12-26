/**
 * The start screen is on screen before the app is fetched. One import too many in what it is
 * made of and it waits for the whole app again, with nothing broken to show for it.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Every file of ours the page's entry imports outright, not with `import()`. */
function fetchedFirst() {
  const seen = new Set();
  const packages = new Set();
  const visit = (/** @type {string} */ file) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!/\.jsx?$/.test(file)) return;
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s(?:[^;'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
      if (!from.startsWith('.')) { packages.add(from); continue; }
      const to = resolve(dirname(file), from.replace(/\?.*$/, ''));
      expect(existsSync(to), to).toBe(true);
      if (!from.includes('?')) visit(to);
    }
  };
  visit(resolve(root, 'src/main.jsx'));
  return { files: [...seen], packages: [...packages].sort() };
}

it('the start screen needs neither the simulator, the app nor the charts', () => {
  const { files, packages } = fetchedFirst();
  const names = files.map((f) => relative(root, f));
  expect(names).toContain('src/ui/screens/StartScreen.jsx');
  expect(names.filter((f) => f.startsWith('src/sim/')).sort()).toEqual(['src/sim/math.js', 'src/sim/tables.js']);
  expect(names).not.toContain('src/ui/EcuLab.jsx');
  expect(packages).toEqual(['lucide-react', 'react', 'react-dom/client']);
  // Its own source, styles included: about 160 kB as it stands.
  expect(files.reduce((n, f) => n + statSync(f).size, 0)).toBeLessThan(200e3);
});
