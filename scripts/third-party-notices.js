/**
 * Writes THIRD-PARTY-NOTICES.md from the installed runtime packages, the ones package.json names
 * and every one those bring with them: name, version, licence, the copyright lines and text from
 * the package's own licence file, and where it comes from.
 * node scripts/third-party-notices.js
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');

/** Everything `npm ci --omit=dev` would install, by its folder, but for type declarations: what can end up in the app. */
export function runtimePackages() {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  return Object.entries(lock.packages)
    .filter(([at, p]) => at && !p.dev && !p.devOptional && !p.optional && !p.peer && !/node_modules\/(@types\/|csstype$)/.test(at))
    .map(([at]) => at).sort();
}

const isCopyright = (/** @type {string} */ l) => /^\W*(?:copyright\b|©|\(c\)\s)/i.test(l) && !/copyright notice|copyright and related|copyright holders?\b.*(?:be liable|and contributors "as is")/i.test(l);

/** @param {string} at a package's folder, from the repository's root */
function packageAt(at) {
  const dir = join(root, at);
  const q = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const lines = file ? readFileSync(join(dir, file), 'utf8').replace(/\r/g, '').split('\n') : [];
  return {
    name: q.name,
    version: q.version,
    licence: typeof q.license === 'string' ? q.license : JSON.stringify(q.license),
    copyright: lines.filter(isCopyright).map((l) => l.trim()).join(' ') || 'see the package',
    source: String(q.homepage ?? q.repository?.url ?? q.repository ?? '').replace(/^git\+/, '').replace(/\.git$/, ''),
    text: lines.filter((l) => !isCopyright(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim(),
  };
}

/** @returns {string} the file */
export function notices() {
  const packages = runtimePackages().map(packageAt);
  const rows = packages.map((p) => `| ${[p.name, p.version, p.licence, p.copyright, p.source].map((v) => v.replace(/\|/g, '/')).join(' | ')} |`);
  // Most share a text word for word but for the copyright line, so each text is given once.
  /** @type {Map<string, {text: string, names: string[]}>} */
  const texts = new Map();
  for (const p of packages) {
    if (!p.text) continue;
    const key = p.text.replace(/\W+/g, ' ').toLowerCase();
    if (!texts.has(key)) texts.set(key, { text: p.text, names: [] });
    texts.get(key)?.names.push(p.name);
  }
  return `# Third-party notices

ECU Lab is MIT licensed (see LICENSE). It ships with the open-source packages below, each
under its own licence, the texts of which follow the table. This file is generated from the
installed packages; after changing the dependencies, regenerate it with
\`node scripts/third-party-notices.js\`.

| Package | Version | Licence | Copyright | Source |
|---|---|---|---|---|
${rows.join('\n')}

three.js brings one more into the app: the decoder that unpacks the 3D shop's file,
meshopt_decoder from [meshoptimizer](https://github.com/zeux/meshoptimizer), MIT licensed,
Copyright (C) 2016-2022, by Arseny Kapoulkine.

## Artwork

The 3D shop was modelled and lit in Blender by \`scripts/blender/\`. These went into it, all
released under CC0 1.0 (public domain); no credit is required, and it is given here with thanks.

- [Poly Haven](https://polyhaven.com): the wall, floor, wood and steel textures, and the
  photo-scanned props on the benches and shelves (listed in \`scripts/blender/shop.py\`).
- [ambientCG](https://ambientcg.com): the metal, plastic and rubber surfaces of the engine and the
  cars (listed in \`scripts/blender/pack_surfaces.py\`).

## Licence texts

The copyright lines are in the table above.

${[...texts.values()].map((t) => `### ${[...new Set(t.names)].join(', ')}\n\n\`\`\`text\n${t.text}\n\`\`\``).join('\n\n')}
`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && existsSync(join(root, 'node_modules'))) {
  writeFileSync(join(root, 'THIRD-PARTY-NOTICES.md'), notices());
  console.log(`wrote THIRD-PARTY-NOTICES.md (${runtimePackages().length} packages)`);
}
