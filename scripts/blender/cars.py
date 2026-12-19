"""
The shop's two hero cars, built in Blender from their published dimensions.

    python scripts/blender/cars.py --out src/ui/world/models/meshes [--render DIR]

Run with the `bpy` module (pip install bpy==4.2.0, Python 3.11). Each body is a subdivision
surface lofted through cross-sections whose shape is set, station by station along the car,
by a handful of profiles (centre-line height, shoulder line, widths), as a clay modeller
works from a side, plan and section drawing. Glass, lamps, intakes and trim are then cut
into the surface by their outlines, the arches are cut for the wheels, and the bonnet is a
separate panel hinged at the cowl so it can open on the engine bay.

The shapes carry each car's proportions and character lines. They carry no maker's badge,
name, logo or trade dress detail: a front-engined fastback coupe (`zcoupe`) and a short,
wide double-bubble coupe (`gtcoupe`).

Exported as compact geometry (src/ui/world/models/meshes/<id>.js): per part and material,
positions quantised to 16 bits over the part's bounds, and triangle indices.
"""

import argparse
import base64
import json
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector

# ---------------------------------------------------------------------------------------
# Profiles: Catmull-Rom through keyframes (y, value), y along the car in metres from the
# midpoint between the axles, front positive.


def spline(keys):
    keys = sorted(keys)
    ys = [k[0] for k in keys]
    vs = [k[1] for k in keys]

    def f(y):
        if y <= ys[0]:
            return vs[0]
        if y >= ys[-1]:
            return vs[-1]
        i = max(j for j in range(len(ys) - 1) if ys[j] <= y)
        t = (y - ys[i]) / (ys[i + 1] - ys[i])
        p0 = vs[i - 1] if i > 0 else 2 * vs[i] - vs[i + 1]
        p1, p2 = vs[i], vs[i + 1]
        p3 = vs[i + 2] if i + 2 < len(vs) else 2 * vs[i + 1] - vs[i]
        # Non-uniform spacing: scale the tangents by the neighbouring intervals.
        h = ys[i + 1] - ys[i]
        h0 = ys[i] - ys[i - 1] if i > 0 else h
        h2 = ys[i + 2] - ys[i + 1] if i + 2 < len(ys) else h
        m1 = (p2 - p0) / (h + h0) * h
        m2 = (p3 - p1) / (h + h2) * h
        t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2

    return f


# ---------------------------------------------------------------------------------------
# The cars. Published figures: length, width, height, wheelbase, track, tyre sizes.
# Z33 coupe: 4315 x 1815 x 1320 mm, wheelbase 2650, track 1535/1565, 225/45R18 and
# 245/45R18. A90 coupe: 4379 x 1854 x 1292 mm, wheelbase 2470, track 1594/1589,
# 255/35R19 and 275/35R19. Overhangs are read from the makers' side elevations.

CARS = {
    'zcoupe': {
        'label': 'Fastback coupe',
        'wheelbase': 2.65, 'front': 0.89, 'rear': 0.775,
        'track': [1.535, 1.565], 'wheelR': [0.330, 0.336], 'tyreW': [0.225, 0.245],
        'height': 1.32, 'width': 1.815,
        'cowl': 0.52,          # where the bonnet meets the windscreen, y
        'hoodFront': 2.05,     # the bonnet's leading edge
        # Centre-line top: bumper, bonnet, windscreen, roof, hatch glass, tail.
        'top': [(2.215, 0.50), (2.17, 0.60), (2.05, 0.665), (1.75, 0.725), (1.2, 0.80), (0.52, 0.875),
                (0.30, 1.01), (0.05, 1.20), (-0.22, 1.315), (-0.55, 1.30), (-0.95, 1.18),
                (-1.35, 1.035), (-1.70, 0.975), (-1.86, 0.965), (-1.98, 0.90), (-2.07, 0.74), (-2.10, 0.62)],
        # Underside: the splitter, the floor, the rear valance.
        'under': [(2.215, 0.30), (2.10, 0.20), (1.75, 0.15), (0.0, 0.13), (-1.7, 0.16), (-1.95, 0.24), (-2.10, 0.34)],
        # Shoulder (where the flank turns into the top), and its half width.
        'shoulderZ': [(2.215, 0.50), (2.12, 0.62), (1.95, 0.70), (1.32, 0.80), (0.75, 0.79), (0.3, 0.84),
                      (-0.5, 0.875), (-1.32, 0.925), (-1.75, 0.92), (-2.0, 0.86), (-2.10, 0.66)],
        'shoulderW': [(2.215, 0.52), (2.12, 0.69), (1.95, 0.80), (1.32, 0.855), (0.75, 0.83), (0.0, 0.78),
                      (-0.6, 0.79), (-1.32, 0.845), (-1.80, 0.80), (-2.0, 0.72), (-2.10, 0.56)],
        # Widest point of the flank, its half width and height.
        'bodyW': [(2.215, 0.60), (2.15, 0.75), (1.95, 0.86), (1.32, 0.905), (0.7, 0.884), (0.0, 0.872),
                  (-0.7, 0.878), (-1.32, 0.9075), (-1.85, 0.87), (-2.03, 0.80), (-2.10, 0.70)],
        'bodyZ': [(2.215, 0.36), (1.32, 0.50), (0.0, 0.47), (-1.32, 0.52), (-2.10, 0.50)],
        # Half width of the top surface: the bonnet between the fender peaks, the roof.
        'topW': [(2.215, 0.40), (2.10, 0.52), (1.80, 0.60), (0.9, 0.62), (0.52, 0.64), (0.25, 0.60),
                 (0.0, 0.56), (-0.4, 0.53), (-1.0, 0.56), (-1.5, 0.62), (-1.85, 0.62), (-2.05, 0.54), (-2.10, 0.44)],
        'crown': 0.035, 'bubble': 0.0,
        # Glass, side view (y, z): the side window's outline.
        'dlo': [(0.46, 0.885), (0.06, 1.165), (-0.30, 1.235), (-0.72, 1.19), (-1.05, 1.07), (-1.18, 0.93), (-0.9, 0.905)],
        'windscreen': (0.56, 0.02, 0.10),   # y bottom, y top, pillar width
        'rearGlass': (-0.68, -1.62, 0.12),  # y top, y bottom, pillar width
        # Lamps, side view outline, and how far in from the widest point they reach.
        'headlamp': [(2.19, 0.60), (2.12, 0.665), (1.90, 0.735), (1.58, 0.775), (1.62, 0.735), (1.95, 0.64), (2.14, 0.555)],
        'headlampIn': 0.42,
        'taillamp': [(-1.98, 0.905), (-1.80, 0.94), (-1.62, 0.93), (-1.80, 0.85), (-1.97, 0.80), (-2.09, 0.79), (-2.08, 0.88)],
        'taillampIn': 0.50,
        # Front openings, front view (x, z): the wide mouth and the fog-lamp corners.
        'intakes': [[(-0.52, 0.27), (0.52, 0.27), (0.58, 0.36), (0.50, 0.45), (-0.50, 0.45), (-0.58, 0.36)]],
        'rearOpenings': [[(-0.55, 0.30), (0.55, 0.30), (0.60, 0.40), (-0.60, 0.40)]],
        'sideVents': [],
        'mirror': (0.40, 0.93),
        'door': [(0.86, 0.90), (0.83, 0.70), (0.80, 0.29), (-0.60, 0.29), (-0.62, 0.70), (-0.58, 0.90)],
        'plateFront': (0.0, 0.36), 'plateRear': (0.0, 0.62),
    },
    'gtcoupe': {
        'label': 'Double-bubble coupe',
        'wheelbase': 2.47, 'front': 0.985, 'rear': 0.924,
        'track': [1.594, 1.589], 'wheelR': [0.330, 0.337], 'tyreW': [0.255, 0.275],
        'height': 1.292, 'width': 1.854,
        'cowl': 0.30,
        'hoodFront': 2.10,
        'top': [(2.22, 0.46), (2.17, 0.56), (2.06, 0.635), (1.70, 0.715), (1.0, 0.80), (0.30, 0.885),
                (0.05, 1.04), (-0.22, 1.215), (-0.55, 1.285), (-0.90, 1.255), (-1.20, 1.13),
                (-1.55, 1.005), (-1.86, 0.985), (-2.02, 1.005), (-2.10, 0.97), (-2.14, 0.80), (-2.159, 0.64)],
        'under': [(2.22, 0.24), (2.10, 0.15), (1.70, 0.13), (0.0, 0.12), (-1.6, 0.15), (-1.95, 0.25), (-2.159, 0.36)],
        'shoulderZ': [(2.22, 0.46), (2.14, 0.58), (1.95, 0.68), (1.235, 0.815), (0.55, 0.80), (0.0, 0.83),
                      (-0.6, 0.88), (-1.235, 0.955), (-1.75, 0.95), (-2.05, 0.92), (-2.159, 0.70)],
        'shoulderW': [(2.22, 0.56), (2.12, 0.72), (1.95, 0.82), (1.235, 0.88), (0.55, 0.82), (0.0, 0.765),
                      (-0.6, 0.79), (-1.235, 0.885), (-1.80, 0.84), (-2.05, 0.76), (-2.159, 0.62)],
        'bodyW': [(2.22, 0.66), (2.15, 0.79), (1.95, 0.88), (1.235, 0.92), (0.6, 0.895), (0.0, 0.872),
                  (-0.6, 0.888), (-1.235, 0.927), (-1.85, 0.90), (-2.08, 0.84), (-2.159, 0.76)],
        'bodyZ': [(2.22, 0.33), (1.235, 0.50), (0.0, 0.46), (-1.235, 0.54), (-2.159, 0.52)],
        'topW': [(2.22, 0.42), (2.10, 0.56), (1.80, 0.63), (0.9, 0.64), (0.30, 0.64), (0.05, 0.58),
                 (-0.3, 0.52), (-0.8, 0.51), (-1.3, 0.58), (-1.8, 0.66), (-2.05, 0.62), (-2.159, 0.50)],
        'crown': 0.03, 'bubble': 0.018,
        'dlo': [(0.25, 0.895), (-0.05, 1.10), (-0.42, 1.205), (-0.85, 1.17), (-1.18, 1.04), (-1.30, 0.97), (-1.0, 0.94)],
        'windscreen': (0.33, -0.20, 0.10),
        'rearGlass': (-0.95, -1.52, 0.16),
        'headlamp': [(2.19, 0.565), (2.10, 0.62), (1.92, 0.68), (1.66, 0.72), (1.70, 0.685), (1.97, 0.60), (2.15, 0.52)],
        'headlampIn': 0.45,
        'taillamp': [(-2.03, 0.985), (-1.88, 0.965), (-1.80, 0.94), (-1.95, 0.915), (-2.08, 0.905), (-2.14, 0.90), (-2.12, 0.95)],
        'taillampIn': 0.62,
        'intakes': [[(-0.30, 0.22), (0.30, 0.22), (0.36, 0.30), (0.26, 0.42), (-0.26, 0.42), (-0.36, 0.30)],
                    [(0.50, 0.20), (0.72, 0.24), (0.74, 0.40), (0.56, 0.36)],
                    [(-0.50, 0.20), (-0.72, 0.24), (-0.74, 0.40), (-0.56, 0.36)]],
        'rearOpenings': [[(-0.62, 0.30), (0.62, 0.30), (0.66, 0.44), (0.40, 0.40), (-0.40, 0.40), (-0.66, 0.44)]],
        'sideVents': [[(0.85, 0.52), (0.55, 0.60), (0.50, 0.66), (0.86, 0.60)]],
        'mirror': (0.22, 0.95),
        'door': [(0.66, 0.90), (0.63, 0.70), (0.60, 0.29), (-0.74, 0.29), (-0.76, 0.70), (-0.72, 0.92)],
        'shoulderCrease': 0.85,
        'plateFront': (0.0, 0.30), 'plateRear': (0.0, 0.60),
    },
}

# ---------------------------------------------------------------------------------------
# Geometry helpers.


def point_in_poly(p, poly):
    x, y = p
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xin = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < xin:
                inside = not inside
    return inside


def seg_dist(p, a, b):
    px, py = p
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy)


def poly_sdf(p, poly):
    """Signed distance to a polygon: positive inside."""
    d = min(seg_dist(p, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))
    return d if point_in_poly(p, poly) else -d


def smooth_poly(poly, n=6):
    """Rounds a polygon's corners: Chaikin corner cutting."""
    pts = list(poly)
    for _ in range(n // 2):
        out = []
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        pts = out
    return pts


# ---------------------------------------------------------------------------------------


def smooth_open(pts, n=2):
    """Chaikin on an open polyline: the corners rounded, the two ends kept."""
    pts = list(pts)
    for _ in range(n):
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        out.append(pts[-1])
        pts = out
    return pts


def stations(c):
    """Stations along the car: closer together where the shape turns fast (the ends)."""
    nose = c['wheelbase'] / 2 + c['front']
    tail = -(c['wheelbase'] / 2 + c['rear'])
    ys = []
    n = 46
    for i in range(n + 1):
        u = i / n
        # Cosine spacing: dense at both ends.
        s = 0.5 - 0.5 * math.cos(math.pi * u)
        s = 0.35 * u + 0.65 * s
        ys.append(nose + (tail - nose) * s)
    return ys


def section(c, P, y):
    """The half cross-section at y, outward from the bottom centre and over to the top centre."""
    g = P['under'](y)
    wB = P['bodyW'](y)
    zW = P['bodyZ'](y)
    zS = P['shoulderZ'](y)
    wS = min(P['shoulderW'](y), wB - 0.005)
    H = P['top'](y)
    wT = min(P['topW'](y), wS - 0.01)
    crown = c['crown']
    bubble = c['bubble']
    zW = min(zW, zS - 0.08)
    zW = max(zW, g + 0.12)
    eT = H - crown
    # The side of the glasshouse: from the shoulder up to the roof's edge.
    mid = (wS + (wT - wS) * 0.42, zS + (eT - zS) * 0.45)
    return [
        (0.0, g),
        (wB * 0.55, g),
        (wB * 0.88, g + 0.005),
        (wB - 0.025, g + 0.06),
        (wB - 0.004, zW - (zW - g) * 0.45),
        (wB, zW),
        (wB - 0.008, zW + (zS - zW) * 0.55),
        (wS + 0.012, zS - 0.012),
        (wS, zS),
        (wS - 0.02, zS + 0.012),
        mid,
        (wT, eT),
        (wT * 0.55, H - crown * 0.3 + bubble),
        (wT * 0.22, H + bubble * 0.4),
        (0.0, H),
    ]


def build_body(cid):
    c = CARS[cid]
    P = {k: spline(c[k]) for k in ('top', 'under', 'shoulderZ', 'shoulderW', 'bodyW', 'bodyZ', 'topW')}
    ys = stations(c)
    secs = [section(c, P, y) for y in ys]
    m = len(secs[0])
    bm = bmesh.new()
    rings = []
    for y, sec in zip(ys, secs):
        # Full ring: right half up and over, then the left half back down (mirrored).
        half = [Vector((x, y, z)) for x, z in sec]
        left = [Vector((-x, y, z)) for x, z in reversed(sec[1:-1])]
        ring = [bm.verts.new(v) for v in half + left]
        rings.append(ring)
    k = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(k):
            j = (i + 1) % k
            bm.faces.new((a[i], a[j], b[j], b[i]))
    # The nose and the tail: each ring closed by one face; the subdivision rounds it.
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    # Character lines: the shoulder creased hard, the sill and the top edge softly, so the
    # flank turns into the top on a line, as a pressed panel does.
    crease = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
    last = m - 1
    def ring_idx(i, side):
        return i if side > 0 else last + (last - 1 - i)
    for si, w in ((8, c.get('shoulderCrease', 0.75)), (3, 0.35), (11, c.get('roofCrease', 0.25))):
        for side in (1, -1):
            ii = ring_idx(si, side)
            for a, b in zip(rings, rings[1:]):
                e = bm.edges.get((a[ii], b[ii]))
                if e:
                    e[crease] = w
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(cid)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(cid, me)
    bpy.context.collection.objects.link(ob)
    # Crease the shoulder line a little, so the flank and the top meet on a character line.
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    sub.quality = 3
    return ob, P


def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


def cut_arches(ob, c):
    """Wheel openings: a cylinder through the body at each axle, a little over the tyre."""
    hw = c['wheelbase'] / 2
    for k, ya in enumerate((hw, -hw)):
        r = c['wheelR'][k] + 0.055
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=c['width'] + 0.4,
                                            location=(0, ya, c['wheelR'][k] + 0.012), rotation=(0, math.pi / 2, 0))
        cutter = bpy.context.active_object
        # Inside the body: a box keeps the cut to the outer flank only (the tub is added later).
        md = ob.modifiers.new(f'arch{k}', 'BOOLEAN')
        md.operation = 'DIFFERENCE'
        md.solver = 'EXACT'
        md.object = cutter
        apply_mods(ob)
        bpy.data.objects.remove(cutter, do_unlink=True)


DECIMATE = 0.6

MATS = ['paint', 'glass', 'trim', 'headlamp', 'taillamp', 'grille', 'chrome']


def regions(c, P):
    """Every outline cut into the body, in the order they are painted (later wins).

    Each is (name, test(x, y, z, n) -> bool: does it apply to this face, sdf(x, y, z) -> signed
    distance, positive inside, levels [(threshold, material)] from the innermost out).
    """
    dlo = smooth_poly(c['dlo'], 4)
    head = smooth_poly(c['headlamp'], 4)
    tail = smooth_poly(c['taillamp'], 4)
    intakes = [smooth_poly(p, 4) for p in c['intakes']]
    rears = [smooth_poly(p, 4) for p in c['rearOpenings']]
    vents = [smooth_poly(p, 4) for p in c['sideVents']]
    door = c.get('door')
    wsB, wsT, wsP = c['windscreen']
    rgT, rgB, rgP = c['rearGlass']
    nose = c['wheelbase'] / 2 + c['front']
    tailY = -(c['wheelbase'] / 2 + c['rear'])
    R = []
    R.append(('dlo', lambda x, y, z, n: abs(n.x) > 0.25 and z > P['shoulderZ'](y) - 0.03,
              lambda x, y, z: poly_sdf((y, z), dlo), [(0.014, 'glass'), (-0.007, 'trim')]))
    R.append(('screen', lambda x, y, z, n: n.z > 0.15 and n.y > -0.2 and z > P['shoulderZ'](y) - 0.01 and wsT - 0.05 < y < wsB + 0.05,
              lambda x, y, z: min(wsB - y, y - wsT, P['topW'](y) - wsP - abs(x)), [(0.014, 'glass'), (-0.006, 'trim')]))
    R.append(('rear', lambda x, y, z, n: n.z > 0.1 and n.y < 0.2 and z > P['shoulderZ'](y) - 0.01 and rgB - 0.05 < y < rgT + 0.05,
              lambda x, y, z: min(rgT - y, y - rgB, P['topW'](y) - rgP - abs(x)), [(0.014, 'glass'), (-0.006, 'trim')]))
    R.append(('head', lambda x, y, z, n: abs(x) > P['bodyW'](y) - c['headlampIn'] and y > nose - 0.75,
              lambda x, y, z: poly_sdf((y, z), head), [(0.008, 'headlamp'), (-0.006, 'trim')]))
    R.append(('tail', lambda x, y, z, n: abs(x) > P['bodyW'](y) - c['taillampIn'] and y < tailY + 0.6,
              lambda x, y, z: poly_sdf((y, z), tail), [(0.006, 'taillamp'), (-0.005, 'trim')]))
    for k, poly in enumerate(intakes):
        R.append((f'intake{k}', lambda x, y, z, n: n.y > 0.3 and y > nose - 0.5,
                  (lambda pp: lambda x, y, z: poly_sdf((x, z), pp))(poly), [(0.008, 'grille'), (-0.006, 'trim')]))
    for k, poly in enumerate(rears):
        R.append((f'rearopen{k}', lambda x, y, z, n: n.y < -0.3 and y < tailY + 0.5,
                  (lambda pp: lambda x, y, z: poly_sdf((x, z), pp))(poly), [(0.006, 'grille'), (-0.004, 'trim')]))
    for k, poly in enumerate(vents):
        R.append((f'vent{k}', lambda x, y, z, n: abs(n.x) > 0.5,
                  (lambda pp: lambda x, y, z: poly_sdf((y, z), pp))(poly), [(0.006, 'grille'), (-0.004, 'trim')]))
    return R


def classify(ob, c, P):
    """Material for every face of the finished body, then the outlines' edges snapped smooth.

    A face takes a material by where its centre falls, which on its own leaves a staircase
    along every outline the size of a face. So the vertices on each outline are then moved,
    along the surface, onto the outline's own curve: the glass, the lamps and the intakes come
    out with clean edges whatever the mesh's grid.
    """
    me = ob.data
    for name in MATS:
        if name not in [m.name for m in me.materials]:
            mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
            me.materials.append(mat)
    idx = {m.name: i for i, m in enumerate(me.materials)}
    R = regions(c, P)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    tag = {}
    for f in bm.faces:
        x, y, z = f.calc_center_median()
        n = f.normal
        mat, t = 'paint', None
        for ri, (name, test, sdf, levels) in enumerate(R):
            if not test(x, y, z, n):
                continue
            d = sdf(x, y, z)
            for li, (th, m) in enumerate(levels):
                if d > th:
                    if m == 'trim' and mat not in ('paint', 'trim') and name.startswith(('intake', 'rearopen', 'vent', 'door')):
                        break
                    mat, t = m, (ri, li)
                    break
        if n.z < -0.7 or z < P['under'](y) + 0.025:
            mat, t = 'grille', None
        f.material_index = idx[mat]
        tag[f.index] = t
    # Snap: twice, as moving one vertex changes its neighbours' surface.
    for _ in range(2):
        moves = {}
        for v in bm.verts:
            ts = [tag[f.index] for f in v.link_faces]
            for ri, (name, test, sdf, levels) in enumerate(R):
                x, y, z = v.co
                d = sdf(x, y, z)
                # A thin band (a seal, a vent's surround) is narrower than a face, so a vertex
                # can sit on both of its edges: it goes to the nearer.
                cands = [th for li, (th, m) in enumerate(levels)
                         if any(t is not None and t[0] == ri and t[1] <= li for t in ts)
                         and not all(t is not None and t[0] == ri and t[1] <= li for t in ts)]
                if cands:
                    th = min(cands, key=lambda t: abs(t - d))
                    if v.index in moves:
                        moves[v.index] = None  # on two outlines of different parts: leave it
                        continue
                    e = 0.002
                    g = Vector(((sdf(x + e, y, z) - sdf(x - e, y, z)) / (2 * e),
                                (sdf(x, y + e, z) - sdf(x, y - e, z)) / (2 * e),
                                (sdf(x, y, z + e) - sdf(x, y, z - e)) / (2 * e)))
                    nn = v.normal
                    g = g - nn * g.dot(nn)
                    L2 = g.length_squared
                    if L2 < 1e-6:
                        continue
                    step = g * ((th - d) / L2)
                    if step.length > 0.03:
                        step = step.normalized() * 0.03
                    moves[v.index] = step
        bm.verts.ensure_lookup_table()
        for vi, step in moves.items():
            if step is not None:
                bm.verts[vi].co += step
    bm.to_mesh(me)
    bm.free()


def recess(ob, names, depth):
    """Sinks the faces of these materials into the body, as glass sits behind its seal."""
    me = ob.data
    idx = [i for i, m in enumerate(me.materials) if m.name in names]
    bm = bmesh.new()
    bm.from_mesh(me)
    faces = [f for f in bm.faces if f.material_index in idx]
    verts = {v for f in faces for v in f.verts}
    # Only verts wholly inside (all their faces of these materials) move, so the edge stays put.
    for v in verts:
        if all(f.material_index in idx for f in v.link_faces):
            v.co -= v.normal * depth
    bm.to_mesh(me)
    bm.free()


def split_hood(ob, c, P):
    """The bonnet: the top faces between the cowl and the leading edge, inside the fender peaks."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    hood = []
    for f in bm.faces:
        x, y, z = f.calc_center_median()
        if c['cowl'] + 0.02 < y < c['hoodFront'] and f.normal.z > 0.55 and abs(x) < P['topW'](y) - 0.02:
            if me.materials[f.material_index].name == 'paint':
                hood.append(f)
    ret = bmesh.ops.split(bm, geom=hood)
    bm.to_mesh(me)
    bm.free()
    # Separate the split faces into their own object.
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    hood_set = set()
    for f in me.polygons:
        x, y, z = f.center
        if c['cowl'] + 0.02 < y < c['hoodFront'] and f.normal.z > 0.55 and abs(x) < P['topW'](y) - 0.02 \
                and me.materials[f.material_index].name == 'paint':
            f.select = True
            hood_set.add(f.index)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    hood_ob = [o for o in bpy.context.selected_objects if o != ob][0]
    hood_ob.name = 'hood'
    # Give the panel thickness, so seen open it is a panel and not a sheet.
    sol = hood_ob.modifiers.new('sol', 'SOLIDIFY')
    sol.thickness = 0.012
    sol.offset = -1
    apply_mods(hood_ob)
    return hood_ob


def add_tubs(c):
    """The wheel wells: a dark tub inside each arch, so the body is not hollow through it."""
    obs = []
    hw = c['wheelbase'] / 2
    for k, ya in enumerate((hw, -hw)):
        r = c['wheelR'][k] + 0.06
        for s in (-1, 1):
            x = s * (c['track'][k] / 2 - 0.02)
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=0.34, end_fill_type='NOTHING',
                                                location=(x, ya, c['wheelR'][k] + 0.012), rotation=(0, math.pi / 2, 0))
            t = bpy.context.active_object
            # Keep only the top half and a bit: the arch, not a drum under the car.
            bm = bmesh.new()
            bm.from_mesh(t.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > r * 0.35], context='VERTS')  # local: y is up after rotation
            bm.to_mesh(t.data)
            bm.free()
            t.data.flip_normals() if hasattr(t.data, 'flip_normals') else None
            obs.append(t)
            # Inner wall.
            bpy.ops.mesh.primitive_circle_add(vertices=48, radius=r, fill_type='NGON',
                                              location=(x - s * 0.17, ya, c['wheelR'][k] + 0.012), rotation=(0, math.pi / 2, 0))
            obs.append(bpy.context.active_object)
    for o in obs:
        if not o.data.materials:
            o.data.materials.append(bpy.data.materials.get('grille') or bpy.data.materials.new('grille'))
    return obs


def add_mirrors(c, P):
    """Door mirrors: a rounded housing in the body colour on a black stalk, the glass behind."""
    obs = []
    ym, zm = c['mirror']
    wS = P['shoulderW'](ym)
    for s in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(s * (wS + 0.13), ym - 0.01, zm + 0.07))
        o = bpy.context.active_object
        o.scale = (0.19, 0.085, 0.105)
        bpy.ops.object.transform_apply(scale=True)
        # Swept back: the outer end trails.
        for v in o.data.vertices:
            v.co.y -= max(0, s * v.co.x - (wS + 0.13)) * 0.35
            if v.co.y > ym:
                v.co.x -= s * 0.02
        bev = o.modifiers.new('bev', 'BEVEL')
        bev.width = 0.035
        bev.segments = 5
        apply_mods(o)
        o.data.materials.append(bpy.data.materials.get('paint'))
        obs.append(o)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(s * (wS + 0.13), ym - 0.046, zm + 0.07))
        gl = bpy.context.active_object
        gl.scale = (0.15, 0.004, 0.075)
        bpy.ops.object.transform_apply(scale=True)
        gl.data.materials.append(bpy.data.materials.get('chrome'))
        obs.append(gl)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(s * (wS + 0.025), ym + 0.005, zm + 0.025))
        st = bpy.context.active_object
        st.scale = (0.07, 0.06, 0.035)
        bpy.ops.object.transform_apply(scale=True)
        st.data.materials.append(bpy.data.materials.get('trim'))
        obs.append(st)
    return obs


def ribbon_on(body, pts3, width=0.0045, lift=0.0012, name='gap'):
    """A thin dark strip laid on the body along a line: a panel's shut line."""
    bm = bmesh.new()
    prev = None
    for i, (p, n) in enumerate(pts3):
        a = pts3[max(0, i - 1)][0]
        b = pts3[min(len(pts3) - 1, i + 1)][0]
        t = (b - a).normalized()
        side = t.cross(n).normalized() * (width / 2)
        q = p + n * lift
        pair = (bm.verts.new(q - side), bm.verts.new(q + side))
        if prev:
            bm.faces.new((prev[0], prev[1], pair[1], pair[0]))
        prev = pair
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(bpy.data.materials.get('trim'))
    return ob


def shut_lines(body, c):
    """Door shut lines: the door's outline in side view, projected onto the flank both sides."""
    from mathutils.bvhtree import BVHTree
    door = c.get('door')
    if not door:
        return []
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    poly = smooth_open(door, 2)
    # Densify the outline, open at the top (the window line closes the door there).
    pts = []
    for i in range(len(poly) - 1):
        a, b = poly[i], poly[i + 1]
        n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.01))
        for k in range(n):
            u = k / n
            pts.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u))
    obs = []
    for s in (-1, 1):
        run = []
        for y, z in pts:
            hit = bvh.ray_cast(Vector((s * 2.0, y, z)), Vector((-s, 0, 0)))
            if hit[0] is not None and abs(hit[1].x) > 0.3 and hit[1] .x * s > 0:
                run.append((hit[0], hit[1]))
            elif len(run) > 2:
                obs.append(ribbon_on(body, run))
                run = []
            else:
                run = []
        if len(run) > 2:
            obs.append(ribbon_on(body, run))
    return obs


def hood_lip(body, c, P):
    """The opening the bonnet closes over: a dark flange turned down from its edge, so the shut
    line reads as a gap and the panel's edge as a panel."""
    me = body.data
    bm = bmesh.new()
    bm.from_mesh(me)
    trim = [i for i, m in enumerate(me.materials) if m.name == 'trim'][0]
    edges = [e for e in bm.edges if e.is_boundary and c['cowl'] - 0.05 < e.verts[0].co.y < c['hoodFront'] + 0.08
             and e.verts[0].co.z > 0.5 and e.link_faces and e.link_faces[0].normal.z > 0.4]
    ret = bmesh.ops.extrude_edge_only(bm, edges=edges)
    for v in [g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]:
        v.co.z -= 0.03
    for f in [g for g in ret['geom'] if isinstance(g, bmesh.types.BMFace)]:
        f.material_index = trim
    bm.to_mesh(me)
    bm.free()


def join(obs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def build(cid):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = CARS[cid]
    body, P = build_body(cid)
    apply_mods(body)
    cut_arches(body, c)
    classify(body, c, P)
    recess(body, {'glass'}, 0.006)
    recess(body, {'headlamp', 'taillamp'}, 0.004)
    recess(body, {'grille'}, 0.02)
    hood = split_hood(body, c, P)
    hood_lip(body, c, P)
    extra = add_tubs(c) + add_mirrors(c, P) + shut_lines(body, c)
    body = join([body] + extra, 'body')
    # Fewer faces where the surface is nearly flat: a collapse that keeps material borders.
    for o in (body, hood):
        dec = o.modifiers.new('dec', 'DECIMATE')
        dec.ratio = DECIMATE
        dec.use_collapse_triangulate = True
        dec.delimit = {'MATERIAL', 'SEAM', 'SHARP'}
        apply_mods(o)
    # Smooth shading everywhere; the material boundaries stay crisp because they export apart.
    for o in (body, hood):
        for p in o.data.polygons:
            p.use_smooth = True
    return c, body, hood


# ---------------------------------------------------------------------------------------
# Preview renders.

PREVIEW = {
    'paint': (0.85, 0.32, 0.06, 1), 'glass': (0.03, 0.04, 0.05, 1), 'trim': (0.02, 0.02, 0.02, 1),
    'headlamp': (0.8, 0.85, 0.9, 1), 'taillamp': (0.6, 0.02, 0.02, 1), 'grille': (0.01, 0.01, 0.01, 1),
    'chrome': (0.8, 0.8, 0.8, 1),
}


def render(cid, outdir):
    import addon_utils
    addon_utils.enable('cycles')
    for name, col in PREVIEW.items():
        m = bpy.data.materials.get(name)
        if not m:
            continue
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = col
        b.inputs['Roughness'].default_value = 0.25 if name in ('paint', 'glass', 'headlamp') else 0.6
        if name == 'paint':
            b.inputs['Coat Weight'].default_value = 1.0
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24
    sc.render.resolution_x = 900
    sc.render.resolution_y = 520
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.5, 0.52, 0.55, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=30)
    floor = bpy.context.active_object
    fm = bpy.data.materials.new('floor')
    fm.use_nodes = True
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.35, 0.35, 0.36, 1)
    floor.data.materials.append(fm)
    bpy.ops.object.light_add(type='AREA', location=(2, 1, 5))
    L = bpy.context.active_object
    L.data.energy = 900
    L.data.size = 4
    # Simple wheels for the preview.
    hw = c_wb = CARS[cid]['wheelbase'] / 2
    for k, ya in enumerate((hw, -hw)):
        for s in (-1, 1):
            r = CARS[cid]['wheelR'][k]
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=CARS[cid]['tyreW'][k],
                                                location=(s * (CARS[cid]['track'][k] / 2), ya, r), rotation=(0, math.pi / 2, 0))
            bpy.context.active_object.data.materials.append(bpy.data.materials.get('grille'))
    cam_data = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam_data.lens = 50
    views = {'side': (7.5, 0.0, 0.9), 'front34': (4.6, 5.2, 1.6), 'rear34': (-4.4, -5.4, 1.7), 'top': (0.01, 0.0, 9.0)}
    for vname, (cx, cy, cz) in views.items():
        cam.location = (cx, cy, cz)
        target = Vector((0, 0, 0.6))
        d = target - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(outdir, f'{cid}_{vname}.png')
        bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------------------
# Export.


def pack_part(ob):
    """Per material: quantised positions and triangle indices, three.js axes (x, y up, z front)."""
    me = ob.data
    me.calc_loop_triangles()
    out = {}
    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    for mi, mat in enumerate(me.materials):
        tris = [t for t in me.loop_triangles if t.material_index == mi]
        if not tris:
            continue
        remap = {}
        pos = []
        ind = []
        for t in tris:
            for vi in t.vertices:
                if vi not in remap:
                    remap[vi] = len(remap)
                    pos.append(me.vertices[vi].co)
                ind.append(remap[vi])
        import array
        q = array.array('H')
        for co in pos:
            for i in range(3):
                q.append(int(round((co[i] - lo[i]) / ((hi[i] - lo[i]) or 1) * 65535)))
        ia = array.array('H' if len(pos) < 65536 else 'I', ind)
        out[mat.name] = {'n': len(pos), 'p': base64.b64encode(q.tobytes()).decode(), 'i': base64.b64encode(ia.tobytes()).decode(),
                         'wide': len(pos) >= 65536}
    # Blender (X right, Y front, Z up) to three.js (x, y up, z front): x = -X keeps it a rotation.
    return {'lo': lo, 'hi': hi, 'mats': out}


def export(cid, c, body, hood, outdir):
    hw = c['wheelbase'] / 2
    data = {
        'id': cid, 'label': c['label'],
        'len': c['wheelbase'] + c['front'] + c['rear'], 'wid': c['width'], 'height': c['height'],
        'wheelbase': c['wheelbase'], 'front': c['front'], 'rear': c['rear'],
        'track': c['track'], 'wheelR': c['wheelR'], 'tyreW': c['tyreW'],
        'cowl': c['cowl'], 'hoodFront': c['hoodFront'],
        'nose': hw + c['front'], 'tail': -(hw + c['rear']),
        'plateFront': c['plateFront'], 'plateRear': c['plateRear'],
        'parts': {'body': pack_part(body), 'hood': pack_part(hood)},
    }
    path = os.path.join(outdir, f'{cid}.js')
    with open(path, 'w') as fh:
        fh.write('// Generated by scripts/blender/cars.py: do not edit by hand.\n')
        fh.write('export default ' + json.dumps(data, separators=(',', ':')) + ';\n')
    tris = sum(len(p.polygons) for p in (body.data, hood.data))
    print(f'{cid}: {path} ({os.path.getsize(path) // 1024} KB, ~{tris} faces)')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--render', default=None)
    ap.add_argument('--out', default=None)
    ap.add_argument('--only', default=None)
    a = ap.parse_args(argv)
    for cid in CARS:
        if a.only and cid != a.only:
            continue
        c, body, hood = build(cid)
        if a.out:
            export(cid, c, body, hood, a.out)
        if a.render:
            render(cid, a.render)


if __name__ == '__main__':
    main()
