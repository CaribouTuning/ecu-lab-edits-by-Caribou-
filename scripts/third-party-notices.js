/**
 * Writes THIRD-PARTY-NOTICES.md from the installed runtime dependencies: name, version,
 * licence, the copyright line from the package's own licence file, and where it comes from.
 * node scripts/third-party-notices.js
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const rows = Object.keys(pkg.dependencies).sort().map((name) => {
  const dir = join(root, 'node_modules', name);
  const q = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const licenceFile = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const copyright = licenceFile
    ? (readFileSync(join(dir, licenceFile), 'utf8').split('\n').find((l) => /copyright/i.test(l)) ?? '').trim() : '';
  const source = String(q.homepage ?? q.repository?.url ?? q.repository ?? '').replace(/^git\+/, '').replace(/\.git$/, '');
  return `| ${name} | ${q.version} | ${typeof q.license === 'string' ? q.license : JSON.stringify(q.license)} | ${(copyright || 'see the package').replace(/\|/g, '/')} | ${source} |`;
});

writeFileSync(join(root, 'THIRD-PARTY-NOTICES.md'), `# Third-party notices

ECU Lab is MIT licensed (see LICENSE). It ships with the open-source packages below, each
under its own licence. This file is generated from the installed packages; after changing
the dependencies, regenerate it with \`node scripts/third-party-notices.js\`.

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
`);
console.log(`wrote THIRD-PARTY-NOTICES.md (${rows.length} packages)`);
