# Third-party notices

ECU Lab is MIT licensed (see LICENSE). It ships with the open-source packages below, each
under its own licence. This file is generated from the installed packages; after changing
the dependencies, regenerate it with `node scripts/third-party-notices.js`.

| Package | Version | Licence | Copyright | Source |
|---|---|---|---|---|
| lucide-react | 0.460.0 | ISC | Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. | https://lucide.dev |
| react | 18.3.1 | MIT | Copyright (c) Facebook, Inc. and its affiliates. | https://reactjs.org/ |
| react-dom | 18.3.1 | MIT | Copyright (c) Facebook, Inc. and its affiliates. | https://reactjs.org/ |
| recharts | 2.15.4 | MIT | Copyright (c) 2015-present recharts | https://github.com/recharts/recharts |
| three | 0.170.0 | MIT | Copyright © 2010-2024 three.js authors | https://threejs.org/ |

three.js brings one more into the app: the decoder that unpacks the 3D shop's file,
meshopt_decoder from [meshoptimizer](https://github.com/zeux/meshoptimizer), MIT licensed,
Copyright (C) 2016-2022, by Arseny Kapoulkine.

## Artwork

The 3D shop was modelled and lit in Blender by `scripts/blender/`. These went into it, all
released under CC0 1.0 (public domain); no credit is required, and it is given here with thanks.

- [Poly Haven](https://polyhaven.com): the wall, floor, wood and steel textures, and the
  photo-scanned props on the benches and shelves (listed in `scripts/blender/shop.py`).
- [ambientCG](https://ambientcg.com): the metal, plastic and rubber surfaces of the engine and the
  cars (listed in `scripts/blender/pack_surfaces.py`).
