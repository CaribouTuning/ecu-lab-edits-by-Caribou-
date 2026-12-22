"""
Cutting shapes into a car body along outlines drawn in one view: the panel gaps, windows,
lamps and intakes of scripts/blender/cars3.py.

A body is a dense smooth mesh carrying its own normals (the layer `nrm`), taken from the
uncut surface, so a cut never shows in the reflections.
"""

import math

import bmesh
from mathutils import Vector

VIEWS = {
    # name: (u axis, v axis, direction towards the viewer)
    'right': (Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0))),
    'left': (Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((-1, 0, 0))),
    'front': (Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0))),
    'rear': (Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0))),
    'top': (Vector((1, 0, 0)), Vector((0, -1, 0)), Vector((0, 0, 1))),
}


def smooth_closed(pts, per=8):
    """A closed Catmull-Rom curve. A point given as (u, v, 'c') is a sharp corner."""
    m = len(pts)
    out = []
    for i in range(m):
        p0, p1, p2, p3 = pts[(i - 1) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]
        if len(p1) > 2:
            p0 = (2 * p1[0] - p2[0], 2 * p1[1] - p2[1])
        if len(p2) > 2:
            p3 = (2 * p2[0] - p1[0], 2 * p2[1] - p1[1])
        for j in range(per):
            t = j / per
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2
                                    + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3) for d in (0, 1)))
    return out


def smooth_open(pts, per=8):
    """An open Catmull-Rom curve through the points."""
    ext = [tuple(2 * a - b for a, b in zip(pts[0], pts[1]))] + [tuple(p) for p in pts] + [tuple(2 * a - b for a, b in zip(pts[-1], pts[-2]))]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1:i + 3]
        for j in range(per):
            t = j / per
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2
                                    + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3) for d in (0, 1)))
    out.append(tuple(pts[-1]))
    return out


def offset(poly, d):
    """The closed outline moved out by d (in if negative), mitred but never past 2d at a corner."""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    sgn = 1 if area > 0 else -1
    out = []
    for i in range(n):
        a, b, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e1, e2 = b - a, c - b
        if e1.length < 1e-7 or e2.length < 1e-7:
            continue
        n1 = Vector((e1.y, -e1.x)).normalized() * sgn
        n2 = Vector((e2.y, -e2.x)).normalized() * sgn
        m = n1 + n2
        if m.length < 1e-4:
            m = n1
        m.normalize()
        k = min(2.0, 1 / max(0.3, m.dot(n1)))
        q = b + m * d * k
        out.append((q.x, q.y))
    return out


def strip(line, w):
    """The outline of a line drawn w wide."""
    left, right = [], []
    for i, p in enumerate(line):
        a = Vector(line[max(0, i - 1)])
        b = Vector(line[min(len(line) - 1, i + 1)])
        t = (b - a).normalized()
        n = Vector((t.y, -t.x)) * (w / 2)
        left.append((p[0] + n.x, p[1] + n.y))
        right.append((p[0] - n.x, p[1] - n.y))
    return left + right[::-1]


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


def cut(bm, view, poly, where=None, facing=0.03):
    """
    Splits the faces the outline crosses along it, and returns the faces inside. `where(co)`
    limits which faces count (a view sees the near side of the body only). Each of the
    outline's segments slices only the faces it crosses, by the plane through it along the view.
    """
    U, V, D = VIEWS[view]
    us = [p[0] for p in poly]
    vs = [p[1] for p in poly]
    u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
    pool = {}

    def box(f):
        fu = [v.co.dot(U) for v in f.verts]
        fv = [v.co.dot(V) for v in f.verts]
        return min(fu), max(fu), min(fv), max(fv)

    for f in bm.faces:
        if f.normal.dot(D) < facing or (where and not where(f.calc_center_median())):
            continue
        b = box(f)
        if b[1] < u0 or b[0] > u1 or b[3] < v0 or b[2] > v1:
            continue
        pool[f] = b
    n = len(poly)
    for i in range(n):
        a, c = poly[i], poly[(i + 1) % n]
        du, dv = c[0] - a[0], c[1] - a[1]
        ln = math.hypot(du, dv)
        if ln < 1e-7:
            continue
        lo_u, hi_u, lo_v, hi_v = min(a[0], c[0]), max(a[0], c[0]), min(a[1], c[1]), max(a[1], c[1])
        hit = []
        for f, b in pool.items():
            if b[1] < lo_u or b[0] > hi_u or b[3] < lo_v or b[2] > hi_v:
                continue
            side = [(v.co.dot(U) - a[0]) * dv - (v.co.dot(V) - a[1]) * du for v in f.verts]
            if max(side) > 1e-6 * ln and min(side) < -1e-6 * ln:
                hit.append(f)
        if not hit:
            continue
        geom = list({e for f in hit for e in f.edges} | {v for f in hit for v in f.verts}) + hit
        no = U * (dv / ln) - V * (du / ln)
        res = bmesh.ops.bisect_plane(bm, geom=geom, dist=2e-6, plane_co=U * a[0] + V * a[1], plane_no=no)
        for g in res['geom']:
            if isinstance(g, bmesh.types.BMFace) and g not in pool:
                g.normal_update()
                pool[g] = None
        for f in hit:
            pool[f] = None
        for f in [f for f, b in pool.items() if b is None]:
            pool[f] = box(f)
    out = []
    for f in pool:
        m = f.calc_center_median()
        if inside((m.dot(U), m.dot(V)), poly):
            out.append(f)
    return out


def recess(bm, faces, depth, wall, floor, shrink=0.0, along=None):
    """Sinks the faces into the body, with walls round the hole: an intake, a lamp's bowl, a gap."""
    if not faces:
        return [], []
    nrm = bm.verts.layers.float_vector['nrm']
    fs = set(faces)
    verts = {v for f in faces for v in f.verts}
    rim = [e for f in faces for e in f.edges if sum(1 for g in e.link_faces if g in fs) == 1]
    cen = sum((v.co for v in verts), Vector((0, 0, 0))) / len(verts)
    m = {}
    for v in verts:
        d = (along if along is not None else v[nrm]) * depth
        w = bm.verts.new(v.co - d + (cen - v.co) * shrink)
        w[nrm] = Vector((0, 0, 0))
        m[v] = w
    floor_faces = []
    walls = []
    for e in rim:
        f = next(g for g in e.link_faces if g in fs)
        loop = next(lo for lo in f.loops if lo.edge == e)
        a, b = loop.vert, loop.link_loop_next.vert
        # Its own vertices, so the wall's shading does not bleed over the panel's edge.
        a2, b2 = bm.verts.new(a.co), bm.verts.new(b.co)
        q = bm.faces.new((a2, b2, m[b], m[a]))
        q.material_index = wall
        walls.append(q)
    for f in faces:
        q = bm.faces.new([m[v] for v in f.verts])
        q.material_index = floor
        q.smooth = True
        floor_faces.append(q)
    bmesh.ops.delete(bm, geom=list(fs), context='FACES_ONLY')
    return floor_faces, walls


def skin(bm, faces, off, mat):
    """A copy of the faces, `off` above them: a lamp's clear cover."""
    nrm = bm.verts.layers.float_vector['nrm']
    m = {}
    out = []
    for f in faces:
        q = []
        for v in f.verts:
            if v not in m:
                w = bm.verts.new(v.co + v[nrm] * off)
                w[nrm] = v[nrm]
                m[v] = w
            q.append(m[v])
        g = bm.faces.new(q)
        g.material_index = mat
        g.smooth = True
        out.append(g)
    return out


def circle(u, v, r, n=28):
    return [(u + r * math.cos(2 * math.pi * i / n), v + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
