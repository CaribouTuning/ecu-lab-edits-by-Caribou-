"""The garage's two cars: each body carved from its cage (carcage.py) with real openings for
glass, lamps, intakes, doors and wheels (carve.py), packed as a module the game loads.

  python cars.py --out ../../src/ui/world/models/meshes   (add --render DIR to look at them)
"""

import argparse, math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
import carcage as C2
from carve import cut, recess, skin, offset, strip, smooth_closed, smooth_open, circle, VIEWS

MATS = ['paint', 'trim', 'gloss', 'glass', 'gap', 'grille', 'under', 'reflector', 'lens', 'led', 'tail', 'tailled', 'chrome', 'rim', 'tyre', 'disc', 'caliper', 'cabin', 'seat', 'mirror', 'amber', 'lensball', 'slat']
MI = {m: i for i, m in enumerate(MATS)}
C2.MAT_ORDER[:] = MATS

SHAPES = {
    'gtcoupe': dict(
        dlo=[(1.97, .950, 'c'), (2.18, 1.075), (2.42, 1.170), (2.70, 1.205), (3.0, 1.170), (3.25, 1.085), (3.42, 1.005, 'c'), (3.2, .985), (2.75, .965), (2.3, .95)],
        pillar=2.86,
        screen=[(-.665, 1.98, 'c'), (-.4, 1.87), (0, 1.84), (.4, 1.87), (.665, 1.98, 'c'), (.51, 2.43, 'c'), (0, 2.39), (-.51, 2.43, 'c')],
        back=[(-.47, 3.05, 'c'), (0, 3.02), (.47, 3.05, 'c'), (.53, 3.45), (.43, 3.76, 'c'), (0, 3.83), (-.43, 3.76, 'c'), (-.53, 3.45)],
        hood=[(-.42, .27), (0, .17), (.42, .27), (.60, .55), (.665, 1.0), (.70, 1.78, 'c'), (0, 1.76), (-.70, 1.78, 'c'), (-.665, 1.0), (-.60, .55)],
        head=[(.42, .575, 'c'), (.58, .645), (.76, .705), (.872, .735, 'c'), (.868, .675), (.80, .625), (.66, .585), (.52, .555)],
        led=[(.47, .575), (.60, .605), (.74, .645), (.85, .695)],
        proj=[(.66, .635), (.755, .672)],
        mouth=[[(-.34, .39, 'c'), (0, .41), (.34, .39, 'c'), (.42, .27), (.36, .235, 'c'), (0, .228), (-.36, .235, 'c'), (-.42, .27)]],
        side_in=[[(.50, .43, 'c'), (.70, .50), (.835, .515, 'c'), (.80, .34), (.72, .24, 'c'), (.55, .245), (.49, .33)]],
        tail=[(.40, .800, 'c'), (.60, .846), (.80, .862), (.905, .835, 'c'), (.90, .775), (.80, .752), (.66, .775), (.52, .772)],
        tailled=[(.46, .797), (.62, .818), (.78, .828), (.875, .810)],
        diff=[(-.62, .40, 'c'), (0, .43), (.62, .40, 'c'), (.68, .28), (.60, .17, 'c'), (0, .16), (-.60, .17, 'c'), (-.68, .28)],
        rvent=[(.72, .60, 'c'), (.83, .62, 'c'), (.835, .45), (.79, .34, 'c'), (.74, .42)],
        plate=(0.30, .54, .69), tips=[(.50, .305)], tipR=.052,
        door=[(1.70, .925), (1.60, .72), (1.61, .42), (1.70, .305), (2.3, .285), (2.78, .295), (2.92, .42), (3.01, .64), (2.99, .83), (2.93, .975)],
        handle=(2.80, .80), hatch=[(-.63, 3.2), (-.69, 3.7), (-.64, 4.02), (0, 4.10), (.64, 4.02), (.69, 3.7), (.63, 3.2)],
        fvent=[(1.42, .60, 'c'), (1.55, .63, 'c'), (1.545, .50), (1.49, .42, 'c')],
        spoiler=(4.27, .70, .062), marker=(.50, .455, .485, .10),
        swage=None,
    ),
    'zcoupe': dict(
        dlo=[(1.79, .935, 'c'), (2.02, 1.075), (2.28, 1.190), (2.55, 1.228), (2.9, 1.190), (3.12, 1.115), (3.25, 1.035, 'c'), (2.95, 1.005), (2.4, .965)],
        pillar=2.93,
        screen=[(-.665, 1.80, 'c'), (-.4, 1.69), (0, 1.66), (.4, 1.69), (.665, 1.80, 'c'), (.50, 2.21, 'c'), (0, 2.17), (-.50, 2.21, 'c')],
        back=[(-.46, 2.90, 'c'), (0, 2.87), (.46, 2.90, 'c'), (.54, 3.4), (.52, 3.74, 'c'), (0, 3.80), (-.52, 3.74, 'c'), (-.54, 3.4)],
        hood=[(-.44, .30), (0, .22), (.44, .30), (.58, .55), (.64, 1.0), (.69, 1.60, 'c'), (0, 1.58), (-.69, 1.60, 'c'), (-.64, 1.0), (-.58, .55)],
        head=[(.545, .565, 'c'), (.60, .655), (.72, .705), (.855, .725, 'c'), (.872, .65), (.845, .585), (.72, .548)],
        led=None,
        proj=[(.665, .625), (.765, .645)],
        mouth=[[(-.42, .43, 'c'), (0, .455), (.42, .43, 'c'), (.50, .30), (.44, .240, 'c'), (0, .232), (-.44, .240, 'c'), (-.50, .30)]],
        side_in=[[(.62, .36, 'c'), (.78, .375, 'c'), (.755, .275), (.63, .265)]],
        tail=[(.55, .865, 'c'), (.72, .900), (.862, .885, 'c'), (.895, .77), (.86, .655, 'c'), (.74, .69), (.62, .765)],
        tailled=None, taildots=[(.80, .825, .036), (.80, .745, .036), (.70, .84, .028)],
        diff=[(-.50, .33, 'c'), (0, .35), (.50, .33, 'c'), (.52, .22), (.46, .17, 'c'), (0, .16), (-.46, .17, 'c'), (-.52, .22)],
        rvent=None, plate=(0.31, .60, .75), tips=[(.60, .285)], tipR=.045,
        door=[(1.58, .905), (1.52, .70), (1.54, .42), (1.62, .31), (2.3, .29), (2.80, .30), (2.93, .42), (3.02, .66), (3.02, .86), (2.98, 1.0)],
        handle=None, vhandle=(2.935, .80, .965), hatch=[(-.62, 2.95), (-.70, 3.5), (-.67, 3.90), (0, 3.98), (.67, 3.90), (.70, 3.5), (.62, 2.95)],
        fvent=None, swage=None, spoiler=(4.20, .66, .030), marker=(.47, .43, .53, .030),
    ),
}


def plain_region(c, s0, s1, row):
    if row <= C2.R_UEDGE:
        return 'under'
    if row == C2.R_ROCKB:
        return c.get('rocker', 'trim')
    return 'paint'


C2.region = plain_region
C2.cap_region = lambda c, front, row: 'under' if row < C2.R_ROCKB else c.get('rocker', 'trim') if row == C2.R_ROCKB else 'paint'
_mat = C2.material
COL = {
    'paint': (.62, .13, .015), 'trim': (.02, .02, .022), 'gloss': (.004, .004, .005), 'glass': (.012, .014, .017), 'gap': (.002, .002, .002),
    'grille': (.008, .008, .009), 'under': (.008, .008, .008), 'reflector': (.75, .76, .8), 'lens': (1, 1, 1), 'led': (1, 1, 1), 'tail': (.42, .004, .004),
    'tailled': (1, .02, .01), 'chrome': (.8, .8, .82), 'rim': (.35, .35, .37), 'tyre': (.012, .012, .012), 'disc': (.35, .34, .33), 'caliper': (.55, .02, .015),
    'cabin': (.012, .012, .013), 'seat': (.03, .03, .032), 'mirror': (.7, .75, .8)}


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    I = p.inputs
    I['Base Color'].default_value = (*COL.get(name, (.9, .45, .02)), 1)
    I['Roughness'].default_value = {'paint': .35, 'gloss': .04, 'glass': .02, 'lens': .0, 'reflector': .12, 'chrome': .08, 'rim': .28, 'disc': .35, 'tail': .06, 'tyre': .75, 'trim': .45, 'mirror': .02}.get(name, .6)
    I['Metallic'].default_value = {'paint': .55, 'reflector': 1, 'chrome': 1, 'rim': 1, 'disc': 1, 'mirror': 1}.get(name, 0)
    if name == 'paint':
        I['Coat Weight'].default_value = 1
        I['Coat Roughness'].default_value = .02
    if name in ('glass', 'lens', 'tail'):
        I['Alpha'].default_value = {'glass': .72, 'lens': .12, 'tail': .8}[name]
    if name in ('led', 'tailled'):
        I['Emission Color'].default_value = (*COL.get(name, (.9, .45, .02)), 1)
        I['Emission Strength'].default_value = 4 if name == 'led' else 2.5
    return m


C2.material = material


def link(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for m in MATS:
        me.materials.append(material(m))
    return ob


class Body:
    def __init__(self, cid):
        self.c, cage = C2.build_cage(cid)
        self.nose = self.c['wheelbase'] / 2 + self.c['front']
        cage.modifiers['sub'].levels = 2
        dg = bpy.context.evaluated_depsgraph_get()
        bm = bmesh.new()
        bm.from_mesh(cage.evaluated_get(dg).to_mesh())
        bpy.data.objects.remove(cage)
        bm.normal_update()
        nrm = bm.verts.layers.float_vector.new('nrm')
        # Laid on the faired body, and shaded as it is: the arches' own rings leave ripples.
        _, plain = C2.build_cage(cid, plain=True)
        ref = bmesh.new()
        ref.from_mesh(plain.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
        bpy.data.objects.remove(plain)
        ref.normal_update()
        ref.faces.ensure_lookup_table()
        tree = BVHTree.FromBMesh(ref)
        under = C2.MAT_ORDER.index('under')
        for v in bm.verts:
            v[nrm] = v.normal
            if all(f.material_index == under for f in v.link_faces):
                continue
            co, _n, fi, d = tree.find_nearest(v.co)
            if co is None or d > .05:
                continue
            vs = ref.faces[fi].verts
            ws = poly_3d_calc([w.co for w in vs], co)
            v.co = co
            v[nrm] = sum((w.normal * k for w, k in zip(vs, ws)), Vector()).normalized()
        ref.free()
        for f in bm.faces:
            f.smooth = True
        self.bm = bm
        self.nrm = nrm

    # Outlines in the car's own figures: s from the nose, z height, x across.
    def sz(self, pts):
        return [(p[0] - self.nose, *p[1:]) for p in pts]

    def xs(self, pts):
        return [(p[0], p[1] - self.nose, *p[2:]) for p in pts]

    def both(self, view, pts, fn, where=None):
        """fn(faces, view, sign) on each side: a side view's two flanks, or an outline and its mirror image."""
        if view == 'side':
            for sg, vw in ((1, 'right'), (-1, 'left')):
                fn(vw, pts, sg, lambda co, sg=sg: co.x * sg > .25)
        else:
            for sg in (1, -1):
                q = pts if sg > 0 else [(-p[0], *p[1:]) for p in pts][::-1]
                fn(view, q, sg, where)

    def cut(self, view, poly, where=None):
        return cut(self.bm, view, poly, where)

    def paintit(self, faces, mat):
        for f in faces:
            f.material_index = MI[mat]

    def seam(self, view, line, where=None, w=.0055, depth=.012):
        # Only where the panel faces the view: drawn onto one falling away, a hairline smears wide.
        got = [f for f in self.cut(view, strip(line, w), where) if f.normal.dot(VIEWS[view][2]) > .32]
        recess(self.bm, got, depth, MI['gap'], MI['gap'])


def add_lathe(bm, prof, seg, mat, at, axis='x', sgn=1, smooth=True):
    rings = []
    for (r, h) in prof:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            u, v = r * math.cos(a), r * math.sin(a)
            co = {'x': (h * sgn, u, v), 'y': (u, h * sgn, v), 'z': (u, v, h * sgn)}[axis]
            ring.append(bm.verts.new(Vector(at) + Vector(co)))
        rings.append(ring)
    fs = []
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            q = bm.faces.new((a[i], b[i], b[j], a[j]))
            q.material_index = MI[mat]
            q.smooth = smooth
            fs.append(q)
    return fs


def near(faces, axis_vals):
    """The point on these faces nearest the given coordinates (None: any)."""
    best = None
    for f in faces:
        for v in f.verts:
            d = sum((v.co[k] - a) ** 2 for k, a in enumerate(axis_vals) if a is not None)
            if best is None or d < best[0]:
                best = (d, v.co.copy())
    return best[1] if best else None


def build(cid):
    B = Body(cid)
    c, bm, q = B.c, B.bm, SHAPES[cid]
    L = c['L']
    ny = B.nose
    front = lambda co: co.y > ny - .75
    rear = lambda co: co.y < ny - L + .7
    extra = bmesh.new()     # small solid parts, normals of their own
    dress(B, q, extra)

    # --- glass: a black surround, then the pane ---
    def window(view, poly, where, band=.022):
        f = B.cut(view, offset(poly, band), where)
        B.paintit(f, 'gloss')
        f = B.cut(view, poly, where)
        B.paintit(f, 'glass')
        return f
    dlo = smooth_closed(B.sz(q['dlo']), 8)

    def side_glass(vw, pts, sg, wh):
        window(vw, pts, wh, .016)
        # The door glass and the quarter light, parted by a black pillar.
        u = q['pillar'] - ny
        p = [(u, .8), (u + .03, .8), (u + .075, 1.3), (u + .035, 1.3)]
        f = [g for g in B.cut(vw, p, wh) if g.material_index == MI['glass']]
        B.paintit(f, 'gloss')
    B.both('side', dlo, side_glass)
    above = lambda co: co.z > .8
    window('top', smooth_closed(B.xs(q['screen']), 8), above, .02)
    window('top', smooth_closed(B.xs(q['back']), 8), above, .025)

    # The wipers, parked across the foot of the screen.
    shell = BVHTree.FromBMesh(bm)
    for x0, x1 in ((-.50, .02), (.02, .50)):
        rings = []
        for i in range(13):
            t = i / 12
            x = x0 + (x1 - x0) * t
            yb = -abs(q['screen'][2][1] + (q['screen'][0][1] - q['screen'][2][1]) * (x / .665) ** 2) + ny - .05 - .09 * t
            hit = shell.ray_cast(Vector((x, yb, 2)), Vector((0, 0, -1)))
            if hit[0]:
                p = hit[0] + hit[1] * .012
                rings.append([p + Vector((0, .009, -.009)), p + Vector((0, .006, .005)), p + Vector((0, -.006, .007)), p + Vector((0, -.009, -.007))])
        loft(extra, rings, 'gloss')

    # --- lamps ---
    def lamp(vw, pts, sg, wh):
        f = B.cut(vw, offset(pts, .003), wh)
        B.paintit(f, 'gap')
        f = B.cut(vw, pts, wh)
        cen = [near(f, (sg * x, None, z)) for (x, z) in q['proj']]
        if q['led']:
            ln = smooth_open([(sg * x, z) for x, z in q['led']], 8)
            g = B.cut(vw, strip(ln, .014), wh)
            skin(bm, g, -.012, MI['led'])
            f = [h for h in bm.faces if h.is_valid and h.material_index == MI['gap'] and False] or B.cut(vw, pts, wh)
        skin(bm, f, .001, MI['lens'])
        # Sunk square to the lamp's own face: on a lens laid well back, straight in from the
        # front left the projectors standing out of it.
        face = sum((h.normal * h.calc_area() for h in f), Vector()).normalized()
        inn = (face + Vector((sg * .35, .94, 0)) * .8).normalized()
        recess(bm, f, .062, MI['slat'], MI['slat'], shrink=.12, along=inn)
        for p in cen:
            at = p - inn * .058
            r = .031
            add_lathe(extra, [(r * .9, -.03), (r * 1.22, -.004), (r * 1.28, .002), (r * 1.2, .009), (r * .98, .002), (r * .94, -.006)], 32, 'chrome', at, 'y')
            add_lathe(extra, [(r * .95, -.006), (r * .84, .006), (r * .55, .015), (.001, .019)], 32, 'lensball', at, 'y')
    B.both('front', smooth_closed(q['head'], 8), lamp, front)

    def tail(vw, pts, sg, wh):
        f = B.cut(vw, offset(pts, .0022), wh)
        B.paintit(f, 'gap')
        f = B.cut(vw, pts, wh)
        lines = []
        if q.get('tailled'):
            lines.append(strip(smooth_open([(sg * x, z) for x, z in q['tailled']], 8), .012))
        for (x, z, r) in q.get('taildots') or ():
            ring = circle(sg * x, z, r)
            lines.append(ring)
        for ln in lines:
            g = B.cut(vw, ln, wh)
            skin(bm, g, -.008, MI['tailled'])
        f = B.cut(vw, pts, wh)
        skin(bm, f, .001, MI['tail'])
        recess(bm, f, .024, MI['tail'], MI['trim'], shrink=.03, along=Vector((sg * .3, -.95, 0)))
    B.both('rear', smooth_closed(q['tail'], 8), tail, rear)

    # --- intakes ---
    def hole(vw, pts, wh, depth, along, lip=.014, floor='grille'):
        f = B.cut(vw, offset(pts, lip), wh)
        B.paintit(f, 'gloss')
        f = B.cut(vw, pts, wh)
        p0 = near(f, (None, None, None))
        recess(bm, f, depth, MI['trim'], MI[floor], shrink=.06, along=along)
        return p0

    shell = BVHTree.FromBMesh(bm)
    for m in q['mouth']:
        pts = smooth_closed(m, 8)
        f = B.cut('front', pts, front)
        ymin = min(v.co.y for g in f for v in g.verts)
        hole('front', pts, front, .10, Vector((0, 1, 0)))
        # A mesh of bars across it.
        zs = [p[1] for p in pts]
        zz = min(zs) + .022
        while zz < max(zs) - .01:
            xsn = [p[0] for p in pts if abs(p[1] - zz) < .03] or [0]
            w = max(xsn) * .97
            # Each bar follows the nose round, a finger's width inside the mouth.
            rings = []
            for i in range(17):
                x = -w + 2 * w * i / 16
                hit = shell.ray_cast(Vector((x, ny + 1, zz)), Vector((0, -1, 0)))
                y = (hit[0].y if hit[0] else ymin) - .022
                rings.append([Vector((x, y, zz - .006)), Vector((x, y, zz + .003)), Vector((x, y - .022, zz + .008)), Vector((x, y - .022, zz - .002))])
            loft(extra, rings, 'slat')
            zz += .027
    for m in q['side_in']:
        B.both('front', smooth_closed(m, 8), lambda vw, pts, sg, wh: hole(vw, pts, wh, .07, Vector((sg * .3, .95, 0)), .008), front)
    pts = smooth_closed(q['diff'], 8)
    f = B.cut('rear', pts, rear)
    B.paintit(f, 'trim')
    recess(bm, f, .03, MI['trim'], MI['trim'], along=Vector((0, -1, 0)))
    yb = ny - L
    for x in (-.36, -.18, 0, .18, .36):
        vv = bmesh.ops.create_cube(extra, size=1)['verts']
        bmesh.ops.scale(extra, vec=(.012, .11, .10), verts=vv)
        bmesh.ops.translate(extra, vec=(x, yb + .115 + .14 * x * x, .235), verts=vv)
        for v in vv:
            for g in v.link_faces:
                g.material_index = MI['gloss']
    if q['rvent']:
        B.both('rear', smooth_closed(q['rvent'], 8), lambda vw, pts, sg, wh: hole(vw, pts, wh, .04, Vector((sg * .3, -.95, 0)), .006, 'trim'), rear)
    w, z0, z1 = q['plate']
    pl = smooth_closed([(-w, z0, 'c'), (w, z0, 'c'), (w * 1.06, z1, 'c'), (-w * 1.06, z1, 'c')], 4)
    f = B.cut('rear', pl, rear)
    recess(bm, f, .022, MI['paint'], MI['trim'], shrink=.03, along=Vector((0, -1, 0)))
    for (x, z) in q['tips']:
        for sg in (1, -1):
            r = q['tipR']
            at = (sg * x, yb + .075, z)
            add_lathe(extra, [(r * .8, .16), (r * .84, .0), (r * .9, -.012), (r, -.010), (r * 1.02, .0), (r * 1.02, .20)], 32, 'chrome', at, 'y')
            add_lathe(extra, [(.001, .10), (r * .82, .10), (r * .82, .0)], 32, 'gap', at, 'y')

    # --- panel gaps ---
    door = smooth_open(B.sz(q['door']), 8)
    B.both('side', door, lambda vw, pts, sg, wh: B.seam(vw, pts, wh))
    B.seam('top', smooth_open(B.xs(q['hatch']), 8), above)
    if q['fvent']:
        B.both('side', smooth_closed(B.sz(q['fvent']), 8), lambda vw, pts, sg, wh: hole(vw, pts, wh, .03, Vector((sg, 0, 0)), .004, 'trim'))
    if q['handle']:
        s, z = q['handle']
        pts = smooth_closed(B.sz([(s - .09, z - .014), (s + .07, z - .008), (s + .09, z + .010), (s, z + .016), (s - .08, z + .010)]), 6)

        def flush(vw, p, sg, wh):
            f = B.cut(vw, p, wh)
            skin(bm, f, .010, MI['paint'])
            g = B.cut(vw, offset(p, .004), wh)
            B.paintit(g, 'gap')
        B.both('side', pts, flush)
    if q.get('vhandle'):
        s, z0, z1 = q['vhandle']
        pts = smooth_closed(B.sz([(s - .028, z0), (s + .028, z0 - .004), (s + .04, (z0 + z1) / 2), (s + .02, z1), (s - .02, z1), (s - .036, (z0 + z1) / 2)]), 6)

        def vh(vw, p, sg, wh):
            f = B.cut(vw, p, wh)
            spine = [near(f, (None, ny - s, z0 + .004 + (z1 - z0 - .008) * i / 6)) for i in range(7)]
            recess(bm, f, .010, MI['gloss'], MI['gloss'], along=Vector((sg, 0, 0)))
            # The pull itself stands along the door's own lean.
            rows = []
            for i in range(7):
                t = i / 6
                z = z0 + .004 + (z1 - z0 - .008) * t
                p = spine[i]
                b = .016 * math.sin(math.pi * (.12 + .76 * t))
                rows.append([Vector((p.x + sg * (.002 + b * k), ny - s + w, z)) for w, k in ((-.013, .2), (-.011, 1), (.011, 1), (.013, .2))])
            loft(extra, rows, 'chrome')
        B.both('side', pts, vh)

    # The bumpers' joins, from each lamp down to its arch, and the filler flap.
    fr, zr = c['front'], c['wheelR'][0]
    r = zr * 1.12 + .014
    B.both('side', smooth_open(B.sz([(fr - r * .74, zr + r * .67), (fr - r * .80, zr + r * .80), (fr - r * .84, .665)]), 8), lambda vw, p, sg, wh: B.seam(vw, p, wh))
    ra, zr = fr + c['wheelbase'], c['wheelR'][1]
    r = zr * 1.12 + .014
    B.both('side', smooth_open(B.sz([(ra + r * .74, zr + r * .67), (ra + r * .82, zr + r * .86), (ra + r * .98, .70), (ra + r * 1.25, .735)]), 8), lambda vw, p, sg, wh: B.seam(vw, p, wh))
    flap = circle(*B.sz([(ra + .02, .815)])[0], .068, 32)
    B.seam('right', flap + flap[:1], None, .004)

    # --- the bonnet, a panel of its own ---
    hp = smooth_closed(B.xs(q['hood']), 8)
    up = lambda co: co.z > .45
    ring = B.cut('top', offset(hp, .0055), up)
    inner = B.cut('top', hp, up)
    ins = set(inner)
    ringf = [f for f in bm.faces if f.is_valid and f not in ins and f.normal.z > .03 and up(f.calc_center_median())
             and _in(f, offset(hp, .0055)) and not _in(f, hp)]
    recess(bm, ringf, .015, MI['gap'], MI['gap'])
    hood = split(bm, inner)

    mirrors(B, q, extra)
    return B, hood, extra


def loft(bm, rings, mat, smooth=True, caps=True):
    """Skins a run of like sections, closed round each."""
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(vs[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            f.material_index = MI[mat]
            f.smooth = smooth
    if caps:
        for r in (vs[0], vs[-1]):
            f = bm.faces.new(r)
            f.material_index = MI[mat]
            f.smooth = False


def dress(B, q, extra):
    """What stands proud of the shell, laid on it before anything is cut: the lip under the nose,
    the arches' rolled edges, the tail's spoiler, the side markers."""
    c, ny, L = B.c, B.nose, B.c['L']
    tree = BVHTree.FromBMesh(B.bm)
    # The splitter: a blade following the nose round to the front arches.
    pts = []
    for k in range(-26, 27):
        a = k / 26 * 1.38
        o = Vector((0, ny - .75, .17))
        d = Vector((math.sin(a), math.cos(a), 0))
        hit = tree.ray_cast(o + d * 3, -d)
        if hit[0]:
            pts.append((hit[0], d))
    if pts:
        rings = []
        for p, d in pts:
            t = min(1, abs(p.x) / .8)
            out = .034 - .014 * t
            rings.append([p - d * .06 + Vector((0, 0, .012)), p + d * out + Vector((0, 0, -.018 + .010 * t)), p + d * (out + .003) + Vector((0, 0, -.026 + .010 * t)), p + d * out + Vector((0, 0, -.033 + .010 * t)), p - d * .06 + Vector((0, 0, -.033))])
        loft(extra, rings, 'gloss')
    # The arches' rolled lips, body colour.
    for k in (0, 1):
        yc, zc, r = ny - c['front'] - c['wheelbase'] * k, c['wheelR'][k], c['wheelR'][k] * 1.12
        for sg in (1, -1):
            rings = []
            for i in range(41):
                a = math.radians(-4) + math.radians(188) * i / 40
                dy, dz = math.cos(a), math.sin(a)
                hit = tree.ray_cast(Vector((sg * 2, yc + (r + .012) * dy, zc + (r + .012) * dz)), Vector((-sg, 0, 0)))
                if not hit[0]:
                    continue
                o = Vector((hit[0].x, yc + (r + .004) * dy, zc + (r + .004) * dz))
                rad = Vector((0, dy, dz))
                rings.append([o + rad * (.012 * math.cos(b)) + Vector((sg * .009 * math.sin(b), 0, 0)) for b in [math.pi * 2 * j / 8 for j in range(8)]])
            if len(rings) > 2:
                loft(extra, rings, 'paint')
    # The tail's lip.
    if q.get('spoiler'):
        s, half, h = q['spoiler']
        rings = []
        for i in range(33):
            x = -half + 2 * half * i / 32
            t = abs(x) / half
            y = ny - s + .10 * t ** 2
            a, b = (tree.ray_cast(Vector((x, y + dy, 2)), Vector((0, 0, -1)))[0] for dy in (.13, -.01))
            if not a or not b:
                continue
            k = h * (1 - .45 * t ** 3)
            rings.append([a + Vector((0, 0, -.006)), a + Vector((0, 0, .001)), a.lerp(b, .6) + Vector((0, 0, k * .42)), b + Vector((0, -.012, k)), b + Vector((0, -.020, k - .004)), b + Vector((0, -.012, k - .014)), b + Vector((0, 0, -.012))])
        loft(extra, rings, 'paint')
    # Amber markers, let into the front bumper's corners.
    s, z0, z1, w = q['marker']
    for sg in (1, -1):
        for g, (mat, grow, off) in enumerate((('gloss', .006, .001), ('amber', 0, .004))):
            rows = []
            for i in range(9):
                z = z0 - grow + (z1 - z0 + 2 * grow) * i / 8
                row = []
                for j in range(5):
                    y = ny - s + (w / 2 + grow) * (j / 2 - 1)
                    h = tree.ray_cast(Vector((sg * 2, y, z)), Vector((-sg, 0, 0)))
                    row.append(extra.verts.new(h[0] + h[1] * off))
                rows.append(row)
            for a, b in zip(rows, rows[1:]):
                for i in range(4):
                    f = extra.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
                    f.material_index = MI[mat]
                    f.smooth = True


def _in(f, poly):
    from carve import inside
    co = f.calc_center_median()
    return inside((co.x, -co.y), poly)


def split(bm, faces):
    """Moves faces into a mesh of their own, keeping their normals."""
    nrm = bm.verts.layers.float_vector['nrm']
    out = bmesh.new()
    n2 = out.verts.layers.float_vector.new('nrm')
    m = {}
    for f in faces:
        vs = []
        for v in f.verts:
            if v not in m:
                w = out.verts.new(v.co)
                w[n2] = v[nrm]
                m[v] = w
            vs.append(m[v])
        g = out.faces.new(vs)
        g.material_index = f.material_index
        g.smooth = True
    bmesh.ops.delete(bm, geom=faces, context='FACES')
    return out


def ball(bm, at, size, mat, seg=20, power=1.0):
    r = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    for v in r['verts']:
        co = v.co
        v.co = Vector([math.copysign(abs(a) ** power, a) * s for a, s in zip(co, size)]) + Vector(at)
    for v in r['verts']:
        for f in v.link_faces:
            f.material_index = MI[mat]
            f.smooth = True
    return r['verts']


def mirrors(B, q, bm):
    c = B.c
    s0 = q['dlo'][0][0] + .10
    P = C2.section(c, s0)
    x0, z0 = P[C2.R_BELT]
    for sg in (1, -1):
        at = Vector((sg * (x0 + .15), B.nose - s0 + .02, z0 + .075))
        vs = ball(bm, (0, 0, 0), (.112, .078, .058), 'paint', 28, .8)
        for v in vs:
            t = v.co.x * sg / .112
            v.co.z *= 1 - .18 * t
            v.co.y -= .035 * t
            if v.co.y < -.030 - .035 * t:
                v.co.y = -.030 - .035 * t
            v.co += at
        glass = [f for f in {f for v in vs for f in v.link_faces} if f.normal.y < -.7 or all(w.co.y < at.y - .02 - .035 * (w.co.x - at.x) * sg / .112 for w in f.verts)]
        for f in glass:
            f.material_index = MI['mirror']
        vv = bmesh.ops.create_cube(bm, size=1)['verts']
        for v in vv:
            t = v.co.x * sg + .5
            v.co = Vector((sg * (x0 - .03 + t * .13), at.y + v.co.y * (.07 - .02 * t), z0 + .005 + t * .035 + v.co.z * .022))
            for f in v.link_faces:
                f.material_index = MI['gloss']


# ------------------------------------------------ wheels, cabin

def wheel(c, k, cid):
    r, w = c['wheelR'][k], c['tyreW'][k]
    R = r * .775
    bm = bmesh.new()
    # Tyre: sidewall with a raised band, square shoulders, four grooves in the tread.
    side = [(R + .002, w / 2 - .016), (R + .012, w / 2 - .004), (R + .03, w / 2 + .004), (r - .04, w / 2 + .006), (r - .022, w / 2 + .001), (r - .008, w / 2 - .012), (r - .002, w / 2 - .024)]
    tread = []
    n = 4
    span = w / 2 - .028
    for i in range(n):
        x = span - (i + .5) * 2 * span / n
        tread += [(r, x + .0055), (r - .008, x + .0045), (r - .008, x - .0045), (r, x - .0055)]
    prof = side + tread + [(a, -b) for a, b in side[::-1]]
    add_lathe(bm, prof, 72, 'tyre', (0, 0, 0))
    # Rim: a stepped lip, then the barrel.
    f = w / 2 - .012
    add_lathe(bm, [(R + .004, f - .008), (R + .006, f), (R, f + .002), (R - .008, f - .002), (R - .012, f - .014), (R - .020, f - .022), (R - .022, f - .05), (R - .03, -w / 2 + .03), (R, -w / 2 + .01)], 72, 'rim', (0, 0, 0))
    five = cid == 'gtcoupe'
    n = 5 if five else 6
    # Spokes: lofted sections from hub to lip, a raised spine, twinned on the GT coupe.
    for i in range(n):
        a0 = 2 * math.pi * i / n + math.pi / 2
        for tw in ((-1, 1) if five else (0,)):
            rings = []
            steps = 9
            for j in range(steps + 1):
                t = j / steps
                rr = r * .15 + (R - .014 - r * .15) * t
                a = a0 + tw * (.10 + .10 * t)
                half = (.017 - .003 * t + .006 * (t > .9)) if five else (.030 - .010 * math.sin(t * math.pi) + .008 * t)
                x = f - .012 - .038 * (1 - t) ** 1.6
                th = .030 - .008 * t
                sec = [(-half, -th), (-half, -.007), (-half * .62, 0), (half * .62, 0), (half, -.007), (half, -th)]
                ca, sa = math.cos(a), math.sin(a)
                rings.append([bm.verts.new((x + d, rr * ca - u * sa, rr * sa + u * ca)) for u, d in sec])
            for A, Bb in zip(rings, rings[1:]):
                for m in range(6):
                    o = (m + 1) % 6
                    g = bm.faces.new((A[m], A[o], Bb[o], Bb[m]))
                    g.material_index = MI['rim']
    hub = f - .046
    add_lathe(bm, [(r * .205, hub - .03), (r * .20, hub), (r * .185, hub + .006), (r * .10, hub + .006), (r * .095, hub + .012), (r * .085, hub + .014), (.001, hub + .015)], 40, 'rim', (0, 0, 0))
    for i in range(5):
        a = 2 * math.pi * i / 5 + (math.pi / 5)
        add_lathe(bm, [(.010, hub), (.010, hub + .014), (.007, hub + .018), (.001, hub + .018)], 6, 'chrome', (0, r * .145 * math.cos(a), r * .145 * math.sin(a)), smooth=False)
    # The brake disc, its hat, and drilled rings read as dark dots.
    dr = r * .56
    add_lathe(bm, [(.001, .012), (dr * .5, .012), (dr * .52, -.004), (dr, -.004), (dr, -.030), (dr * .5, -.030)], 56, 'disc', (0, 0, 0))
    for i in range(20):
        for m, q in ((.66, 0), (.82, .5)):
            a = 2 * math.pi * (i + q) / 20
            add_lathe(bm, [(.0045, -.0035), (.0001, -.0034)], 6, 'gap', (0, dr * m * math.cos(a), dr * m * math.sin(a)))
    cal = bmesh.new()
    steps = 10
    rings = []
    for j in range(steps + 1):
        a = math.pi * .86 + (j / steps - .5) * 1.05 + 0
        ca, sa = math.cos(a), math.sin(a)
        rings.append([cal.verts.new((x, rr * ca, rr * sa)) for x, rr in ((-.045, dr * .62), (.034, dr * .62), (.042, dr * .72), (.042, dr * .98), (.030, dr * 1.07), (-.045, dr * 1.07))])
    for A, Bb in zip(rings, rings[1:]):
        for m in range(6):
            o = (m + 1) % 6
            cal.faces.new((A[m], Bb[m], Bb[o], A[o])).material_index = MI['caliper']
    for R_, rev in ((rings[0], False), (rings[-1], True)):
        cal.faces.new(R_[::-1] if rev else R_).material_index = MI['caliper']
    for b in (bm, cal):
        bmesh.ops.recalc_face_normals(b, faces=[g for g in b.faces if g.material_index in (MI['rim'], MI['caliper'], MI['tyre'], MI['disc'], MI['chrome'])])
    return bm, cal


def cabin(B, q):
    c = B.c
    bm = bmesh.new()
    ny = B.nose

    def slab(size, at, mat='cabin', rot=0.0, p=.35, seg=16):
        vs = ball(bm, (0, 0, 0), [a / 2 for a in size], mat, seg, p)
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(rot, 3, 'X'))
        bmesh.ops.translate(bm, verts=vs, vec=at)
    cowl = q['screen'][2][1]
    dash = ny - cowl - .33
    seat = ny - cowl - 1.12
    for sg in (1, -1):
        x = sg * .36
        slab((.50, .52, .16), (x, seat + .10, .42), 'seat')
        slab((.48, .15, .66), (x, seat - .20, .70), 'seat', .30)
        for e in (1, -1):
            slab((.09, .16, .56), (x + e * .20, seat - .15, .68), 'seat', .30)
        slab((.25, .10, .18), (x, seat - .33, 1.05), 'seat', .25)
        slab((.06, 1.5, .5), (sg * .72, seat + .3, .62), 'cabin')
    slab((1.40, .44, .24), (0, dash, .80), 'cabin')
    slab((.40, .22, .10), (-.36, dash - .06, .92), 'cabin')
    slab((.24, .9, .30), (0, seat + .35, .46), 'cabin')
    slab((1.5, 2.3, .06), (0, seat, .24), 'cabin')
    slab((1.20, .06, .56), (0, seat - .55, .55), 'cabin')
    slab((1.02, .56, .05), (0, seat - .80, .74), 'cabin')
    at = Vector((-.36, dash - .26, .84))
    M = __import__('mathutils').Matrix.Rotation(math.radians(-22), 3, 'X')
    n0 = len(bm.verts)
    bm.verts.ensure_lookup_table()
    before = set(bm.verts)
    for i in range(1):
        ring = []
        for a in range(32):
            t = 2 * math.pi * a / 32
            ring.append([bm.verts.new(((.178 + .014 * math.cos(b * math.pi / 3)) * math.cos(t), .014 * math.sin(b * math.pi / 3), (.178 + .014 * math.cos(b * math.pi / 3)) * math.sin(t))) for b in range(6)])
        for a in range(32):
            for b in range(6):
                g = bm.faces.new((ring[a][b], ring[a][(b + 1) % 6], ring[(a + 1) % 32][(b + 1) % 6], ring[(a + 1) % 32][b]))
                g.material_index = MI['cabin']
                g.smooth = True
    new = [v for v in bm.verts if v not in before]
    bmesh.ops.rotate(bm, verts=new, cent=(0, 0, 0), matrix=M)
    bmesh.ops.translate(bm, verts=new, vec=at)
    slab((.34, .03, .06), at, 'cabin')
    slab((.10, .05, .12), at, 'cabin')
    return bm


def assemble(cid):
    B, hood, extra = build(cid)
    c = B.c
    bmesh.ops.recalc_face_normals(extra, faces=extra.faces)
    obs = {'body': link('body', B.bm), 'hood': link('hood', hood), 'extra': link('extra', extra), 'cabin': link('cabin', cabin(B, SHAPES[cid]))}
    wheels = []
    for k in (0, 1):
        w, cal = wheel(c, k, cid)
        a, b = link(f'wheel{k}', w), link(f'caliper{k}', cal)
        obs[f'wheel{k}'], obs[f'caliper{k}'] = a, b
    return B, obs


def custom_normals(ob):
    me = ob.data
    at = me.attributes.get('nrm')
    if not at:
        return
    me.calc_loop_triangles()
    n = [Vector(at.data[i].vector) for i in range(len(me.vertices))]
    out = []
    for p in me.polygons:
        for vi in p.vertices:
            v = n[vi]
            out.append(tuple(v) if v.length > .5 else tuple(p.normal))
    me.normals_split_custom_set(out)


def zebra():
    """Paint and glass as mirrors under a striped sky: stripes that kink show where a panel is not fair."""
    for n in ('paint', 'glass'):
        nt = bpy.data.materials[n].node_tree
        N = nt.nodes
        g = N.new('ShaderNodeNewGeometry')
        # Stripes across the reflected direction.
        r = N.new('ShaderNodeVectorMath'); r.operation = 'REFLECT'
        nt.links.new(g.outputs['Incoming'], r.inputs[0]); nt.links.new(g.outputs['Normal'], r.inputs[1])
        x = N.new('ShaderNodeSeparateXYZ'); nt.links.new(r.outputs[0], x.inputs[0])
        m = N.new('ShaderNodeMath'); m.operation = 'MULTIPLY'; m.inputs[1].default_value = 40; nt.links.new(x.outputs[2], m.inputs[0])
        si = N.new('ShaderNodeMath'); si.operation = 'SINE'; nt.links.new(m.outputs[0], si.inputs[0])
        gt = N.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0; nt.links.new(si.outputs[0], gt.inputs[0])
        e = N.new('ShaderNodeEmission'); nt.links.new(gt.outputs[0], e.inputs['Color'])
        nt.links.new(e.outputs[0], N['Material Output'].inputs['Surface'])


def render(cid, B, obs, outdir, views):
    c = B.c
    if os.environ.get('ZEBRA'):
        zebra()
    for ob in obs.values():
        custom_normals(ob)
    for k in (0, 1):
        y = B.nose - c['front'] - c['wheelbase'] * k
        for sg in (1, -1):
            for nm in (f'wheel{k}', f'caliper{k}'):
                o = obs[nm] if sg > 0 else obs[nm].copy()
                if sg < 0:
                    bpy.context.scene.collection.objects.link(o)
                    o.scale.x = -1
                o.location = (sg * (c['track'][k] / 2 - .0), y, c['wheelR'][k])
    C2.render(cid, c, outdir, views)


def occlusion(B, obs):
    """How shut in each vertex is, 0 (open) to 1, seen by the rest of the car and the floor under it:
    the soft dark in an arch, under a sill, in a mouth, that no lamp in the game would find."""
    c = B.c
    V, F = [], []

    def put(ob, m=None):
        n = len(V)
        V.extend((m @ v.co) if m else v.co.copy() for v in ob.data.vertices)
        # Glass and lamp covers let the light through to what is behind them.
        clear = {i for i, mt in enumerate(ob.data.materials) if mt and mt.name in ('glass', 'lens', 'tail')}
        F.extend([n + i for i in p.vertices] for p in ob.data.polygons if p.material_index not in clear)
    for k in ('body', 'hood', 'extra', 'cabin'):
        put(obs[k])
    where = {}
    for k in (0, 1):
        y = B.nose - c['front'] - c['wheelbase'] * k
        for sg in (1, -1):
            m = Matrix.Translation((sg * c['track'][k] / 2, y, c['wheelR'][k])) @ Matrix.Scale(sg, 4, (1, 0, 0))
            put(obs[f'wheel{k}'], m)
            if sg > 0:
                where[f'wheel{k}'] = where[f'caliper{k}'] = m
    tree = BVHTree.FromPolygons(V, F)
    # A cosine-weighted hemisphere, the same for every vertex so neighbours agree.
    N = 40
    dirs = []
    for i in range(N):
        r, a = math.sqrt((i + .5) / N), i * 2.399963
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    reach = .75
    out = {}
    for name, ob in obs.items():
        m = where.get(name)
        at_ = ob.data.attributes.get('nrm')
        vals = []
        for v in ob.data.vertices:
            n = Vector(at_.data[v.index].vector) if at_ else Vector((0, 0, 0))
            if n.length < .5:
                n = v.normal.copy()
            p = v.co.copy()
            if m:
                p, n = m @ p, (m.to_3x3() @ n)
            n.normalize()
            t = n.orthogonal().normalized()
            b = n.cross(t)
            o = p + n * .004
            shut = 0.0
            for (x, y, z) in dirs:
                d = t * x + b * y + n * z
                hit = tree.ray_cast(o, d, reach)
                if hit[0] is not None:
                    shut += 1 - .6 * hit[3] / reach
                elif d.z < 0 and o.z > 0 and o.z / -d.z < reach:
                    # The floor is lit, so it only half hides the light; close to it, less gets under.
                    shut += .55 * (1 - .8 * (o.z / -d.z) / reach)
            vals.append(min(1.0, shut / N))
        # Evened out over the mesh, or a hard edge between two sizes of triangle shows as teeth.
        near = [[] for _ in vals]
        for e in ob.data.edges:
            a, b = e.vertices
            near[a].append(b)
            near[b].append(a)
        for _ in range(3):
            vals = [(v + sum(vals[j] for j in near[i])) / (1 + len(near[i])) for i, v in enumerate(vals)]
        out[name] = vals
    return out


def pack(ob, occ):
    """Per material: positions (16 bit over the bounds), normals (16-bit octahedral) and triangles."""
    import array
    import base64
    me = ob.data
    me.calc_loop_triangles()
    at = me.attributes.get('nrm')
    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    out = {}
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()

    def octa(n):
        k = abs(n.x) + abs(n.y) + abs(n.z) or 1
        x, y = n.x / k, n.y / k
        if n.z < 0:
            x, y = (1 - abs(y)) * math.copysign(1, x), (1 - abs(x)) * math.copysign(1, y)
        return [int(round(max(-1, min(1, a)) * 32767)) for a in (x, y)]
    for mi, mat in enumerate(me.materials):
        remap = {}
        P, N, T, A = array.array('H'), array.array('h'), [], array.array('B')
        for t in me.loop_triangles:
            if t.material_index != mi:
                continue
            poly = me.polygons[t.polygon_index]
            for vi in t.vertices:
                nv = Vector(at.data[vi].vector) if at else Vector((0, 0, 0))
                if nv.length > .5:
                    key, n = vi, nv
                elif poly.use_smooth:
                    key, n = vi, me.vertices[vi].normal
                else:
                    key, n = (vi, t.polygon_index), poly.normal
                if key not in remap:
                    remap[key] = len(remap)
                    co = me.vertices[vi].co
                    P.extend(int(round((co[i] - lo[i]) / ((hi[i] - lo[i]) or 1) * 65535)) for i in range(3))
                    N.extend(octa(n))
                    A.append(int(round(occ[vi] * 255)))
                T.append(remap[key])
        if T:
            wide = len(remap) >= 65536
            out[mat.name] = {'n': len(remap), 'p': b64(P), 'q': b64(N), 'a': b64(A), 'i': b64(array.array('I' if wide else 'H', T)), 'wide': wide}
    return {'lo': lo, 'hi': hi, 'mats': out}


def export(cid, B, obs, outdir):
    import json
    c, hw = B.c, B.c['wheelbase'] / 2
    q = SHAPES[cid]
    r3 = lambda v: round(v, 4)
    occ = occlusion(B, obs)
    data = {
        'id': cid, 'label': c['label'], 'len': c['L'], 'wid': c['W'], 'height': c['H'], 'wheelbase': c['wheelbase'],
        'front': c['front'], 'rear': c['rear'], 'track': c['track'], 'wheelR': c['wheelR'], 'tyreW': c['tyreW'],
        'cowl': r3(B.nose - max(p[1] for p in q['hood'])), 'hoodFront': r3(B.nose - min(p[1] for p in q['hood'])),
        'nose': r3(hw + c['front']), 'tail': r3(-(hw + c['rear'])), 'plateRear': [0.0, r3((q['plate'][1] + q['plate'][2]) / 2)],
        'parts': {k: pack(o, occ[k]) for k, o in obs.items()},
    }
    path = os.path.join(outdir, f'{cid}.js')
    with open(path, 'w') as fh:
        fh.write('// Generated by scripts/blender/cars.py: a car body, its bonnet, cabin and wheels. Do not edit.\nexport default ')
        fh.write(json.dumps(data, separators=(',', ':')))
        fh.write(';\n')
    print(path, os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--render')
    ap.add_argument('--out')
    ap.add_argument('--only')
    ap.add_argument('--views', default='front34,rear34')
    a = ap.parse_args()
    import addon_utils
    for cid in SHAPES:
        if a.only and a.only != cid:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        addon_utils.enable('cycles')
        B, obs = assemble(cid)
        print(cid, {k: len(o.data.loop_triangles) or len(o.data.polygons) for k, o in obs.items()})
        if a.out:
            export(cid, B, obs, a.out)
        if a.render:
            render(cid, B, obs, a.render, a.views.split(','))
