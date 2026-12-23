"""
The shop's two cars, modelled as a car body is: one subdivision-surface cage per car, its
faces carrying the materials (paint, glass, lamps, grille), so every edge between them comes
out of the subdivision as a clean curve. Wheel arches are holes in the cage with a rolled lip.

    python scripts/blender/cars2.py --out src/ui/world/models/meshes [--render DIR] [--only zcoupe]

Published figures (length, width, height, wheelbase, track, tyres) set the size; the
profiles are read from the cars' side, front and plan elevations. Shapes only: no maker's
name, badge or logo is modelled.

Z33-style fastback: 4315 x 1815 x 1315 mm, wheelbase 2650, track 1535/1565, 225/45R18 and
245/45R18. A90-style coupe: 4379 x 1854 x 1292 mm, wheelbase 2470, track 1594/1589,
255/35R19 and 275/35R19.

Axes (Blender): X across (right +), Y along (front +), Z up; the origin on the ground midway
between the axles. carMesh.js turns them into three.js's.
"""

import argparse
import base64
import json
import math
import os
import sys

import bpy  # noqa: F401  (loads bmesh)
import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from cars import pack_part, spline  # noqa: E402


# ---------------------------------------------------------------- the cars

def K(*pairs):
    return spline(list(pairs))


CARS = {
    'zcoupe': dict(
        label='Fastback coupe', L=4.315, W=1.815, H=1.315, wheelbase=2.65, front=0.89, rear=0.775,
        track=[1.535, 1.565], wheelR=[0.330, 0.336], tyreW=[0.225, 0.245], spokes=6, split=False,
        # The top line along the middle: nose, bonnet, windscreen, roof, hatch, tail.
        top=K((0.0, 0.50), (0.07, 0.62), (0.30, 0.70), (0.89, 0.79), (1.69, 0.905), (2.18, 1.255), (2.45, 1.315),
              (2.85, 1.285), (3.30, 1.17), (3.86, 0.985), (4.05, 0.955), (4.22, 0.93), (4.315, 0.84)),
        # The shoulder: where the flank turns into the top (the fenders' crowns), and its half width.
        sh=K((0.0, 0.52), (0.30, 0.685), (0.89, 0.785), (1.60, 0.795), (2.35, 0.80), (3.30, 0.855), (3.54, 0.875),
             (4.0, 0.885), (4.315, 0.82)),
        wsh=K((0.0, 0.58), (0.25, 0.80), (0.89, 0.885), (1.60, 0.855), (2.35, 0.85), (3.30, 0.895), (3.54, 0.9),
              (4.0, 0.865), (4.315, 0.70)),
        # The flank's widest line.
        wmax=K((0.0, 0.66), (0.25, 0.86), (0.89, 0.9075), (1.60, 0.88), (2.35, 0.875), (3.30, 0.905), (3.54, 0.9075),
               (4.0, 0.895), (4.315, 0.79)),
        zmax=K((0.0, 0.42), (0.4, 0.50), (2.3, 0.52), (4.0, 0.56), (4.315, 0.55)),
        # The top surface's edge: the bonnet's crease, then the roof rail, the hatch's edge.
        wedge=K((0.0, 0.42), (0.3, 0.58), (1.0, 0.62), (1.69, 0.66), (2.18, 0.56), (2.6, 0.545), (3.0, 0.56),
                (3.8, 0.62), (4.315, 0.58)),
        # The beltline (the side glass's foot) and the side glass's top, where there is a cabin.
        belt=K((1.69, 0.895), (2.3, 0.935), (3.0, 0.99), (3.25, 1.03)),
        rock=0.84, sill=0.24, under=0.13,
        cowl=1.69, roofFront=2.2, roofRear=2.85, quarter=3.22, deck=3.86, glassEnd=3.66,
        hoodFront=0.16,
        head=(0.04, 0.58), tail=(3.98, 4.315), mouth=0.44,
        plateFront=(0.0, 0.36), plateRear=(0.0, 0.62),
        crease={6: 0.55, 10: 0.5, 4: 0.3},
    ),
    'gtcoupe': dict(
        label='Double-bubble coupe', L=4.379, W=1.854, H=1.292, wheelbase=2.47, front=0.985, rear=0.924,
        track=[1.594, 1.589], wheelR=[0.330, 0.337], tyreW=[0.255, 0.275], spokes=5, split=True,
        top=K((0.0, 0.52), (0.06, 0.64), (0.25, 0.74), (0.985, 0.85), (1.92, 0.955), (2.40, 1.24), (2.70, 1.292),
              (3.08, 1.255), (3.50, 1.07), (4.02, 0.975), (4.20, 0.985), (4.30, 0.955), (4.379, 0.84)),
        sh=K((0.0, 0.53), (0.25, 0.70), (0.985, 0.81), (1.70, 0.80), (2.40, 0.79), (3.20, 0.865), (3.455, 0.885),
             (4.0, 0.90), (4.379, 0.83)),
        wsh=K((0.0, 0.58), (0.22, 0.81), (0.985, 0.90), (1.70, 0.855), (2.40, 0.82), (3.20, 0.915), (3.455, 0.92),
              (4.0, 0.86), (4.379, 0.70)),
        wmax=K((0.0, 0.68), (0.22, 0.88), (0.985, 0.915), (1.70, 0.885), (2.40, 0.88), (3.20, 0.927), (3.455, 0.927),
               (4.0, 0.905), (4.379, 0.80)),
        zmax=K((0.0, 0.42), (0.4, 0.50), (2.3, 0.50), (4.0, 0.57), (4.379, 0.56)),
        wedge=K((0.0, 0.42), (0.25, 0.58), (1.0, 0.63), (1.92, 0.67), (2.40, 0.56), (2.7, 0.545), (3.08, 0.56),
                (3.9, 0.64), (4.379, 0.60)),
        belt=K((1.92, 0.93), (2.5, 0.955), (3.0, 0.985), (3.15, 1.0)),
        rock=0.85, sill=0.23, under=0.12,
        cowl=1.92, roofFront=2.42, roofRear=3.08, quarter=3.12, deck=4.0, glassEnd=3.58,
        hoodFront=0.12,
        head=(0.05, 0.50), tail=(4.18, 4.379), mouth=0.5,
        plateFront=(0.0, 0.30), plateRear=(0.0, 0.60),
        bubble=0.012,
        crease={6: 0.6, 10: 0.45, 4: 0.35},
    ),
}


# ---------------------------------------------------------------- the cage

# Rows around the half section, bottom middle to top middle.
R_UNDER, R_UEDGE, R_ROCKB, R_SILL, R_LOW, R_MAX, R_SH, R_BELT, R_GMID, R_GTOP, R_RAIL, R_ROOF, R_TOP = range(13)
NROW = 13


def stations(c):
    """Where the rings stand along the car (s from the nose): close where the shape turns."""
    L, f, wb = c['L'], c['front'], c['wheelbase']
    fa, ra = f, f + wb
    s = set()
    for v in (0.0, 0.025, 0.07, 0.14, 0.24, c['hoodFront'] + 0.02):
        s.add(v)
    r = c['wheelR'][0] * 1.12
    for k in range(9):
        s.add(fa - r + 2 * r * k / 8)
    for v in (fa + r + 0.12, c['cowl'], (c['cowl'] + c['roofFront']) / 2, c['roofFront'], 2.62, c['roofRear'],
              c['quarter'], (c['roofRear'] + c['deck']) / 2):
        s.add(v)
    r = c['wheelR'][1] * 1.12
    for k in range(9):
        s.add(ra - r + 2 * r * k / 8)
    for v in (ra + r + 0.1, c['deck'], L - 0.24, L - 0.14, L - 0.07, L - 0.025, L):
        s.add(v)
    out = sorted(s)
    # Merge rings closer than 4 cm: the cage wants even quads.
    merged = [out[0]]
    for v in out[1:]:
        if v - merged[-1] > 0.04:
            merged.append(v)
        else:
            merged[-1] = (merged[-1] + v) / 2
    return merged


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def section(c, s):
    """The half section at s: NROW points (x half width, z height)."""
    L = c['L']
    top, sh, wsh, wmax, zmax, wedge = c['top'](s), c['sh'](s), c['wsh'](s), c['wmax'](s), c['zmax'](s), c['wedge'](s)
    # Ends: the sill and the underside tuck in toward the bumpers.
    endf = smoothstep(0.0, 0.35, s) * smoothstep(L, L - 0.35, s)
    rock = c['rock'] * (0.72 + 0.28 * endf)
    under = c['under'] + 0.06 * (1 - endf)
    sill = c['sill'] + 0.08 * (1 - endf)
    wmax = max(wmax, rock + 0.02)
    # How much cabin stands here: 0 over the bonnet and the deck, 1 under the roof.
    cab = smoothstep(c['cowl'] - 0.02, c['roofFront'], s) * (1 - smoothstep(c['roofRear'], c['deck'] + 0.02, s))
    side = smoothstep(c['cowl'], c['roofFront'], s) * (1 - smoothstep(c['quarter'] - 0.08, c['quarter'] + 0.06, s))
    belt = c['belt'](min(max(s, c['cowl']), c['quarter'] + 0.05))
    bub = c.get('bubble', 0.0)
    P = [None] * NROW
    P[R_UNDER] = (0.0, under)
    P[R_UEDGE] = (rock - 0.1, under)
    P[R_ROCKB] = (rock, under + 0.035)
    P[R_SILL] = (rock + 0.015, sill)
    # The door's lower half is drawn in, between the arches, so the light breaks along its foot.
    door = smoothstep(c['front'] + .4, c['front'] + .9, s) * (1 - smoothstep(c['front'] + c['wheelbase'] - .9, c['front'] + c['wheelbase'] - .4, s))
    P[R_LOW] = ((rock + wmax) / 2 + 0.012 - c.get('scallop', .022) * door, (sill + zmax) / 2)
    P[R_MAX] = (wmax, zmax)
    P[R_SH] = (wsh, sh)
    # Above the shoulder: the fender rolls over into the bonnet or up into the glass.
    hood_edge_z = top - 0.025 - 0.02 * (1 - smoothstep(0, 0.3, s))
    belt_z = sh + (max(belt, sh + 0.02) - sh) * side
    gtop_z = hood_edge_z - 0.012 + (top - 0.05 - (hood_edge_z - 0.012)) * cab
    rail_z = hood_edge_z + (top - 0.03 - hood_edge_z) * cab
    w_belt = wsh - 0.035 - 0.03 * side
    w_rail = wedge
    w_gtop = w_rail + 0.02
    P[R_BELT] = (w_belt, belt_z)
    gm_t = 0.5
    # Tumblehome: the side glass bows out a little between its foot and its top.
    P[R_GMID] = (w_belt + (w_gtop - w_belt) * gm_t + 0.012 * side, belt_z + (gtop_z - belt_z) * gm_t)
    P[R_GTOP] = (w_gtop, gtop_z)
    P[R_RAIL] = (w_rail, rail_z + 0.008 * cab)
    P[R_ROOF] = (w_rail * 0.5, top + bub * cab - 0.004)
    P[R_TOP] = (0.0, top - bub * cab)
    return P


def region(c, s0, s1, row):
    """The material of the cage face between rings at s0, s1 and rows row, row+1."""
    sm = (s0 + s1) / 2
    L = c['L']
    if row <= R_UEDGE:
        return 'under'
    if row == R_ROCKB:
        return 'trim'
    # Side glass between the A and C pillars, under the rail.
    if R_BELT <= row < R_GTOP and c['cowl'] + 0.05 < sm < c['quarter']:
        return 'glass'
    if row == R_GTOP and c['cowl'] < sm < c['quarter']:
        return 'trim'
    if row >= R_RAIL:
        if c['cowl'] + 0.02 < sm < c['roofFront'] - 0.02:
            return 'glass'
        if c['roofRear'] + 0.02 < sm < c['glassEnd']:
            return 'glass'
        if c['hoodFront'] < sm < c['cowl'] and row >= R_RAIL:
            return 'hood'
    if R_GTOP <= row < R_RAIL and c['hoodFront'] < sm < c['cowl'] - 0.02:
        return 'hood'
    return 'paint'


def cap_region(c, front, row):
    """The nose or tail face between the two halves, at rows row, row+1."""
    if row < R_ROCKB:
        return 'under'
    return 'paint'


MAT_ORDER = ['paint', 'hood', 'glass', 'trim', 'headlamp', 'taillamp', 'grille', 'under']


def sweep(c, s, x):
    """Plan view: the nose's and the tail's corners drawn back from the middle (y offset, m)."""
    w = c['W'] / 2
    t = min(1.0, abs(x) / w) ** 2
    nf, nl = c.get('noseSweep', (0.16, 0.6))
    tf, tl = c.get('tailSweep', (0.10, 0.5))
    out = 0.0
    if s < nl:
        out -= nf * t * (1 - s / nl) ** 2
    if s > c['L'] - tl:
        out += tf * t * (1 - (c['L'] - s) / tl) ** 2
    return out


def build_cage(cid):
    c = CARS[cid]
    nose = c['wheelbase'] / 2 + c['front']
    S = stations(c)
    bm = bmesh.new()
    rings = []
    for s in S:
        P = section(c, s)
        y = nose - s
        right = [bm.verts.new((x, y + sweep(c, s, x), z)) for (x, z) in P]
        left = [right[0]] + [bm.verts.new((-x, y + sweep(c, s, x), z)) for (x, z) in P[1:-1]] + [right[-1]]
        rings.append((right, left))
    bm.verts.ensure_lookup_table()
    mats = {m: i for i, m in enumerate(MAT_ORDER)}
    faces_meta = []
    # Wheel arches: the cage faces they take out.
    arches = []
    for k, ax in enumerate((c['front'], c['front'] + c['wheelbase'])):
        r = c['wheelR'][k] * 1.12
        arches.append((ax - r + 1e-3, ax + r - 1e-3, ax, r))

    def in_arch(s0, s1, row):
        for (a0, a1, _, _) in arches:
            if a0 < (s0 + s1) / 2 < a1 and R_UEDGE <= row < R_MAX:
                return True
        return False

    for k in range(len(S) - 1):
        for side in (0, 1):
            A, B = rings[k][side], rings[k + 1][side]
            for row in range(NROW - 1):
                if in_arch(S[k], S[k + 1], row):
                    continue
                q = (A[row], B[row], B[row + 1], A[row + 1]) if side == 0 else (A[row], A[row + 1], B[row + 1], B[row])
                try:
                    f = bm.faces.new(q)
                except ValueError:
                    continue
                f.material_index = mats[region(c, S[k], S[k + 1], row)]
    # The nose and the tail: the halves joined across the middle.
    for idx, front in ((0, True), (len(S) - 1, False)):
        R_, L_ = rings[idx]
        for row in range(NROW - 1):
            vs = [R_[row], R_[row + 1], L_[row + 1], L_[row]]
            uniq = []
            for v in vs:
                if v not in uniq:
                    uniq.append(v)
            if len(uniq) < 3:
                continue
            if not front:
                uniq = uniq[::-1]
            try:
                f = bm.faces.new(uniq)
            except ValueError:
                continue
            f.material_index = mats[cap_region(c, front, row)]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Shape the arches: the hole's edge laid on a circle round the wheel, then rolled in as a lip.
    lips = set()
    for (a0, a1, ax, r) in arches:
        yc = nose - ax
        bnd = [v for v in bm.verts if v.is_boundary and abs(v.co.y - yc) < r + 0.05 and v.co.z < 0.9 and abs(v.co.x) > 0.3]
        for v in bnd:
            dy = v.co.y - yc
            zc = c['wheelR'][0] if ax < 2 else c['wheelR'][1]
            ang = math.atan2(v.co.z - zc, dy)
            if v.co.z < zc - 0.02:
                # Below the wheel's middle the arch's edge drops straight to the sill.
                v.co.y = yc + math.copysign(r, dy)
            else:
                v.co.y = yc + r * math.cos(ang)
                v.co.z = zc + r * math.sin(ang)
        edges = [e for e in bm.edges if e.is_boundary and all(v in bnd for v in e.verts)]
        bm.verts.index_update()
        lips.update(tuple(sorted(v.index for v in e.verts)) for e in edges)
        ext = bmesh.ops.extrude_edge_only(bm, edges=edges)
        nv = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in nv:
            v.co.x -= math.copysign(0.07, v.co.x)
        for f in [g for g in ext['geom'] if isinstance(g, bmesh.types.BMFace)]:
            f.material_index = mats['under']
    me = bpy.data.meshes.new(cid)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(cid, me)
    bpy.context.scene.collection.objects.link(ob)
    for m in MAT_ORDER:
        me.materials.append(material(m))
    # Creases: the shoulder line and the arches' lips stay crisp.
    sh_y = set()
    me.update()
    crease = me.attributes.get('crease_edge') or me.attributes.new('crease_edge', 'FLOAT', 'EDGE')
    for e in me.edges:
        a, b = sorted(e.vertices)
        per = 2 * NROW - 2
        v = 0.0
        if (a, b) in lips:
            v = 0.85
        elif b < per * len(S) and a // per != b // per:
            # An edge running along the car, on one row of the section.
            row = a % per if a % per < NROW else a % per - NROW + 1
            v = c.get('crease', {}).get(row, 0.0)
        crease.data[e.index].value = v
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = 3
    sub.render_levels = 3
    sub.boundary_smooth = 'PRESERVE_CORNERS'
    return c, ob


# ---------------------------------------------------------------- decals: lamps, intakes, vents

def closed_curve(pts, n=96):
    """A closed Catmull-Rom curve through the outline's points."""
    out = []
    m = len(pts)
    for i in range(m):
        p0, p1, p2, p3 = pts[(i - 1) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]
        k = max(2, n // m)
        for j in range(k):
            t = j / k
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2
                                    + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3) for d in (0, 1)))
    return out


def inside(p, poly):
    x, y = p
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def body_bvh(ob):
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    bm = bmesh.new()
    bm.from_mesh(ev.to_mesh())
    bm.transform(ob.matrix_world)
    t = BVHTree.FromBMesh(bm)
    ev.to_mesh_clear()
    return t, bm


def decal(c, bvh, spec, name):
    """A thin skin laid on the body inside an outline drawn in one view, mirrored to both sides."""
    from mathutils import geometry
    nose = c['wheelbase'] / 2 + c['front']
    view = spec['view']
    poly = closed_curve(spec['pts'], spec.get('n', 96))
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    step = spec.get('step', 0.012)
    pts = list(poly)
    nx = int((max(xs) - min(xs)) / step) + 1
    ny = int((max(ys) - min(ys)) / step) + 1
    for i in range(nx):
        for j in range(ny):
            q = (min(xs) + (i + 0.5) * step, min(ys) + (j + 0.5) * step)
            if inside(q, poly):
                # Keep clear of the outline so no sliver triangles form.
                if min((q[0] - a) ** 2 + (q[1] - b) ** 2 for a, b in poly) > (step * 0.45) ** 2:
                    pts.append(q)
    edges = [(i, (i + 1) % len(poly)) for i in range(len(poly))]
    res = geometry.delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-6)
    V2, F = res[0], res[2]
    off = spec.get('off', 0.003)
    tilt = spec.get('tilt', (0.0, 0.0))

    def ray(u, v):
        if view == 'side':
            d = Vector((-1.0, -tilt[0], -tilt[1])).normalized()
            return Vector((0.0, nose - u, v)) - d * 3, d
        if view == 'front':
            d = Vector((-tilt[0], -1.0, -tilt[1])).normalized()
            return Vector((u, nose, v)) - d * 3, d
        if view == 'rear':
            d = Vector((-tilt[0], 1.0, -tilt[1])).normalized()
            return Vector((u, nose - c['L'], v)) - d * 3, d
        d = Vector((0.0, 0.0, -1.0))
        return Vector((u, nose - v, 3.0)), d

    P3 = []
    for q in V2:
        o, d = ray(q[0], q[1])
        loc, nrm, _, _ = bvh.ray_cast(o, d, 8)
        if loc is None or (nrm is not None and nrm.dot(d) > -0.05):
            P3.append(None)
        else:
            P3.append(loc + nrm * off)
    obs = []
    for mirror in (False, True):
        bm = bmesh.new()
        vmap = {}
        for f in F:
            cen = (sum(V2[i][0] for i in f) / 3, sum(V2[i][1] for i in f) / 3)
            if not inside(cen, poly) or any(P3[i] is None for i in f):
                continue
            vs = []
            for i in f:
                if i not in vmap:
                    p = P3[i].copy()
                    if mirror:
                        p.x = -p.x
                    vmap[i] = bm.verts.new(p)
                vs.append(vmap[i])
            try:
                bm.faces.new(vs if not mirror else vs[::-1])
            except ValueError:
                pass
        # Face the outside: the normal agrees with the ray's reverse.
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name + ('_l' if mirror else '_r'), me)
        bpy.context.scene.collection.objects.link(ob)
        me.materials.append(material(spec['mat']))
        obs.append(ob)
        if view in ('front', 'rear', 'top') and spec.get('centre'):
            break
    return obs


def mirrors(c):
    """Door mirrors on short stalks at the foot of the A pillars."""
    nose = c['wheelbase'] / 2 + c['front']
    s0 = c['cowl'] + c.get('mirrorBack', 0.2)
    P = section(c, s0)
    x0, z0 = P[R_BELT]
    obs = []
    for sx in (1, -1):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
        for v in bm.verts:
            # A teardrop housing: blunt at the front, its glass at the back.
            x, y, z = v.co
            y = y * (0.09 if y > 0 else 0.03)
            v.co = Vector((x * 0.11, y, z * 0.065))
        bmesh.ops.translate(bm, vec=(sx * (x0 + 0.12), nose - s0, z0 + 0.06), verts=bm.verts)
        stalk = bmesh.ops.create_cube(bm, size=1.0)
        sv = stalk['verts']
        bmesh.ops.scale(bm, vec=(0.12, 0.05, 0.025), verts=sv)
        bmesh.ops.translate(bm, vec=(sx * (x0 + 0.04), nose - s0 + 0.01, z0 + 0.03), verts=sv)
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new('mirror')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('mirror', me)
        bpy.context.scene.collection.objects.link(ob)
        me.materials.append(material('paint'))
        obs.append(ob)
    return obs


# ---------------------------------------------------------------- materials (for previews)

COLORS = {
    'paint': (0.75, 0.22, 0.03, 1), 'hood': (0.75, 0.22, 0.03, 1), 'glass': (0.01, 0.012, 0.015, 1),
    'trim': (0.015, 0.015, 0.016, 1), 'headlamp': (0.8, 0.82, 0.85, 1), 'taillamp': (0.5, 0.01, 0.01, 1),
    'grille': (0.005, 0.005, 0.005, 1), 'under': (0.01, 0.01, 0.01, 1), 'tyre': (0.02, 0.02, 0.02, 1),
    'rim': (0.6, 0.6, 0.62, 1), 'caliper': (0.6, 0.03, 0.02, 1), 'disc': (0.3, 0.3, 0.3, 1),
}


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = COLORS.get(name, (0.5, 0.5, 0.5, 1))
    if name in ('paint', 'hood'):
        p.inputs['Metallic'].default_value = 0.4
        p.inputs['Roughness'].default_value = 0.3
        p.inputs['Coat Weight'].default_value = 1.0
        p.inputs['Coat Roughness'].default_value = 0.03
    elif name == 'glass':
        p.inputs['Roughness'].default_value = 0.02
    elif name == 'headlamp':
        p.inputs['Metallic'].default_value = 1.0
        p.inputs['Roughness'].default_value = 0.1
    elif name == 'rim':
        p.inputs['Metallic'].default_value = 1.0
        p.inputs['Roughness'].default_value = 0.25
    else:
        p.inputs['Roughness'].default_value = 0.5
    return m


# ---------------------------------------------------------------- wheels

def wheel(c, k):
    """Tyre, rim, disc and caliper for axle k, as one object facing +X (its outside)."""
    r, w = c['wheelR'][k], c['tyreW'][k]
    rim_r = r * 0.69
    bm = bmesh.new()

    def lathe(prof, seg, mat):
        rings = []
        for (rr, xx) in prof:
            rings.append([bm.verts.new((xx, rr * math.cos(2 * math.pi * i / seg), rr * math.sin(2 * math.pi * i / seg))) for i in range(seg)])
        for a, b in zip(rings, rings[1:]):
            for i in range(seg):
                j = (i + 1) % seg
                try:
                    f = bm.faces.new((a[i], b[i], b[j], a[j]))
                    f.material_index = mat
                    f.smooth = True
                except ValueError:
                    pass
    # Tyre: bead, sidewall bulge, shoulder, tread, and back.
    prof = []
    for t in [i / 16 for i in range(17)]:
        a = math.pi * t
        prof.append((r - 0.06 * (1 - math.sin(a)) ** 3 - 0.004 * math.sin(a * 8) ** 2 * (0.2 < t < 0.8), w / 2 * math.cos(a)))
    prof = [(rim_r + 0.005, w / 2 - 0.01), (r - 0.07, w / 2 + 0.006)] + prof + [(r - 0.07, -w / 2 - 0.006), (rim_r + 0.005, -w / 2 + 0.01)]
    lathe(prof, 72, 0)
    # Rim: lip, barrel, the dish.
    lathe([(rim_r + 0.012, w / 2 - 0.005), (rim_r + 0.014, w / 2 - 0.02), (rim_r - 0.004, w / 2 - 0.03), (rim_r - 0.006, -w / 2 + 0.02),
           (rim_r + 0.01, -w / 2 + 0.01)], 72, 1)
    # Spokes: tapered, dished, in pairs if split.
    face_x = w / 2 - 0.045
    n, split = c['spokes'], c['split']
    for i in range(n):
        for pk in ((-1, 1) if split else (0,)):
            a = 2 * math.pi * i / n + pk * 0.075
            ca, sa = math.cos(a), math.sin(a)
            r0, r1 = r * 0.16, rim_r - 0.006
            wid0, wid1 = (0.024, 0.016) if split else (0.042, 0.03)
            th = 0.02
            pts = []
            for (rr, ww, xx) in ((r0, wid0, face_x - 0.03), (r1, wid1, face_x)):
                for sgn in (-1, 1):
                    py = rr * ca - sgn * ww * sa
                    pz = rr * sa + sgn * ww * ca
                    pts.append((xx, py, pz))
            vs_f = [bm.verts.new(p) for p in pts]
            vs_b = [bm.verts.new((p[0] - th, p[1], p[2])) for p in pts]
            quads = [(0, 1, 3, 2)]
            fb = [(vs_f[0], vs_f[2], vs_f[3], vs_f[1]), (vs_b[0], vs_b[1], vs_b[3], vs_b[2]),
                  (vs_f[0], vs_f[1], vs_b[1], vs_b[0]), (vs_f[2], vs_b[2], vs_b[3], vs_f[3]),
                  (vs_f[0], vs_b[0], vs_b[2], vs_f[2]), (vs_f[1], vs_f[3], vs_b[3], vs_b[1])]
            for q in fb:
                f = bm.faces.new(q)
                f.material_index = 1
    # Hub and nuts.
    lathe([(0.001, face_x - 0.005), (r * 0.17, face_x - 0.005), (r * 0.18, face_x - 0.04)], 32, 1)
    # Disc behind the spokes and the caliper at the back of it.
    lathe([(0.001, -0.01), (r * 0.56, -0.01), (r * 0.56, -0.04), (0.001, -0.04)], 48, 3)
    me = bpy.data.meshes.new('wheel')
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(f'wheel{k}', me)
    bpy.context.scene.collection.objects.link(ob)
    for m in ('tyre', 'rim', 'caliper', 'disc'):
        me.materials.append(material(m))
    # The caliper: a block over the disc's rear top.
    cal = bpy.data.meshes.new('cal')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.05, 0.16, 0.09), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.005, -r * 0.3, r * 0.42), verts=bm.verts)
    bm.to_mesh(cal)
    bm.free()
    cob = bpy.data.objects.new('cal', cal)
    bpy.context.scene.collection.objects.link(cob)
    cal.materials.append(material('caliper'))
    return ob, cob


# ---------------------------------------------------------------- preview

def render(cid, c, outdir, views=('front34', 'rear34', 'side')):
    import mathutils
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 12 if os.environ.get('FAST') else 64
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 900
    sc.render.resolution_y = 520
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.12, 0.125, 0.135, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sc.world = w
    floor = bpy.data.meshes.new('floor')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    bm.to_mesh(floor)
    bm.free()
    fo = bpy.data.objects.new('floor', floor)
    sc.collection.objects.link(fo)
    for (loc, size, energy) in (((0, 0, 4.0), 3, 260), ((5, -4, 3), 2.5, 160), ((-5, 3, 3), 2.5, 120), ((5, 4, 3), 2, 120)):
        L = bpy.data.lights.new('l', 'AREA')
        L.size = size
        L.energy = energy
        lo = bpy.data.objects.new('l', L)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(lo)
    cam = bpy.data.cameras.new('cam')
    cam.lens = 50
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    poses = {'front34': (4.2, 5.2, 1.5), 'rear34': (-4.0, -5.4, 1.6), 'side': (8.5, 0.0, 0.7), 'top': (0.0, 0.01, 11),
             'front': (0.0, 8.0, 0.8), 'rear': (0.0, -8.0, 0.9)}
    os.makedirs(outdir, exist_ok=True)
    for v in views:
        co.location = poses[v]
        co.rotation_euler = (Vector((0, 0, 0.55)) - Vector(poses[v])).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(outdir, f'{cid}_{v}.png')
        bpy.ops.render.render(write_still=True)


def place_wheels(c):
    nose = c['wheelbase'] / 2 + c['front']
    obs = []
    for k in (0, 1):
        ax = c['front'] + c['wheelbase'] * k
        y = nose - ax
        for sx in (-1, 1):
            w, cal = wheel(c, k)
            for o in (w, cal):
                o.location = (sx * (c['track'][k] / 2), y, c['wheelR'][k])
                if sx < 0:
                    o.scale.x = -1
            obs += [w, cal]
    return obs


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--render', default=None)
    ap.add_argument('--out', default=None)
    ap.add_argument('--only', default=None)
    ap.add_argument('--views', default='front34,rear34,side')
    a = ap.parse_args(argv)
    import addon_utils
    addon_utils.enable('cycles')
    for cid in CARS:
        if a.only and cid != a.only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        addon_utils.enable('cycles')
        c, ob = build_cage(cid)
        place_wheels(c)
        if a.render:
            render(cid, c, a.render, a.views.split(','))


if __name__ == '__main__':
    main()
