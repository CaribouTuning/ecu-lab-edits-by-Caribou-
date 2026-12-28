"""The cage a car body is carved from (cars.py): a coarse net of points lofted through the
car's sections, smoothed by Blender's subdivision. Also the preview materials and renders."""

import math
import os

import bpy
import bmesh
from mathutils import Vector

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

def K(*pairs):
    return spline(list(pairs))

CARS = {
    'zcoupe': dict(
        label='Fastback coupe', rocker='paint', L=4.315, W=1.815, H=1.315, wheelbase=2.65, front=0.89, rear=0.775,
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

def faired(c):
    """The section as a function of s with every row's line faired along the car: the guide curves
    are only as smooth as their keys, and a wobble too small to see in the shape shows as a kink
    in what the paint reflects. Averaged over a Gaussian that closes up toward the two ends."""
    if '_fair' in c:
        return c['_fair']
    L, h = c['L'], .01
    n = int(L / h) + 1
    raw = [section(c, min(L, i * h)) for i in range(n + 1)]
    out = []
    for i in range(n + 1):
        s = min(L, i * h)
        sg = max(1e-3, min(c.get('fair', .095), .30 * min(s, L - s)))
        m = int(3 * sg / h)
        ws = [(j, math.exp(-.5 * (j * h / sg) ** 2)) for j in range(-m, m + 1) if 0 <= i + j <= n]
        # Balanced about s, so a straight run stays where it was.
        k = min(-ws[0][0], ws[-1][0]) if ws else 0
        ws = [(j, w) for j, w in ws if abs(j) <= k] or [(0, 1.0)]
        t = sum(w for _, w in ws)
        out.append([(sum(raw[i + j][r][0] * w for j, w in ws) / t, sum(raw[i + j][r][1] * w for j, w in ws) / t) for r in range(NROW)])

    def at(s):
        u = min(max(s / h, 0), n - 1e-6)
        i = int(u)
        t = u - i
        return [tuple(a + (b - a) * t for a, b in zip(p, q)) for p, q in zip(out[i], out[i + 1])]
    c['_fair'] = at
    return at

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

def build_cage(cid, plain=False):
    """`plain` is the body with no arches on evenly spaced rings: the smooth surface the real one
    is laid on and shaded from. Rings bunched round an arch pull the subdivided skin about."""
    c = CARS[cid]
    nose = c['wheelbase'] / 2 + c['front']
    S = stations(c)
    if plain:
        # Its ends are the body's own rings: with others there, the nose was laid on a face that
        # was not where its own is, and folded.
        a = [x for x in S if x < .2]
        b = [x for x in S if x > c['L'] - .2]
        n = round((b[0] - a[-1]) / .09)
        S = a[:-1] + [a[-1] + (b[0] - a[-1]) * i / n for i in range(n + 1)] + b[1:]
    at = faired(c)
    bm = bmesh.new()
    rings = []
    for s in S:
        P = at(s)
        y = nose - s
        right = [bm.verts.new((x, y + sweep(c, s, x), z)) for (x, z) in P]
        left = [right[0]] + [bm.verts.new((-x, y + sweep(c, s, x), z)) for (x, z) in P[1:-1]] + [right[-1]]
        rings.append((right, left))
    bm.verts.ensure_lookup_table()
    mats = {m: i for i, m in enumerate(MAT_ORDER)}
    faces_meta = []
    # Wheel arches: the cage faces they take out.
    arches = []
    for k, ax in enumerate(() if plain else (c['front'], c['front'] + c['wheelbase'])):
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
