"""Pack scanned surfaces (ambientCG, CC0) for src/ui/world/grain.js: one small texture a finish.

    python -I pack_surfaces.py SRC OUT

SRC holds each set unpacked as SRC/z_<Id>/<Id>_1K-JPG_*.jpg. Red and green are the normal's x and
y, blue the roughness about its own mean, so a finish keeps the roughness realize.js gives it and
takes the scan's variation. The normals come from the height scans, evened to one strength: the
sets' own 8-bit normal maps are a level or two deep and band.
"""
import os
import sys

import numpy as np
from PIL import Image

N = 512
# finish: (set the relief is from, how strong, set the roughness is from)
KINDS = {
    'cast': ('Rubber004', 11, 'Metal050C'),
    'machined': ('Metal009', 7, 'Metal009'),
    'steel': ('Metal046B', 8, 'Metal046B'),
    'plastic': ('Plastic012B', 9, 'Plastic012B'),
    'rubber': ('Rubber004', 10, 'Rubber004'),
    'powder': ('Plastic018A', 8, 'Plastic018A'),
}


def load(src, i, what):
    im = Image.open(os.path.join(src, f'z_{i}', f'{i}_1K-JPG_{what}.jpg')).convert('RGB' if what == 'NormalGL' else 'L')
    return np.asarray(im.resize((N, N), Image.LANCZOS)).astype(np.float32)


def relief(src, i):
    n = load(src, i, 'NormalGL')
    x, y = n[..., 0] - n[..., 0].mean(), n[..., 1] - n[..., 1].mean()
    if x.std() < 5:
        h = load(src, i, 'Displacement')
        x = (np.roll(h, 1, 1) - np.roll(h, -1, 1))
        y = (np.roll(h, -1, 0) - np.roll(h, 1, 0))
    return x, y


def main(src, out):
    os.makedirs(out, exist_ok=True)
    for k, (bump, strength, rough) in KINDS.items():
        x, y = relief(src, bump)
        g = strength / max(1e-3, (x.std() + y.std()) / 2)
        r = load(src, rough, 'Roughness')
        o = np.dstack([127.5 + x * g, 127.5 + y * g, r / r.mean() * 127.5])
        Image.fromarray(np.clip(o + .5, 0, 255).astype(np.uint8)).save(os.path.join(out, f'{k}.webp'), quality=86, method=6)
        print(k, 'gain', round(float(g), 2), 'roughness +-', round(float(r.std() / r.mean()), 3))


main(*sys.argv[1:3])
