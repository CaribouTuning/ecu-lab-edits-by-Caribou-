"""
Building blocks for the shop's Blender scene (shop.py): materials, primitives authored in the
game's own coordinates (three.js: metres, +y up, the shop's back wall at -z), and the steps
that turn them into a baked, exported model.

Everything is authored in three.js coordinates and placed in Blender through one fixed axis
change (C below), so a number here is the same number in src/ui/desk/shopScene.js.
"""

import math
import os
from contextlib import contextmanager

import bmesh
import bpy
from mathutils import Matrix, Vector

# three.js (x, y, z) -> Blender (x, -z, y). glTF export with +Y up undoes it exactly.
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

_stack = [Matrix.Identity(4)]
_group = ['dress']


def T(x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0):
    """A placement in three.js terms: translate, then rotate about y, x, z (three's own order is XYZ; this is what the props need)."""
    m = Matrix.Translation((x, y, z))
    if ry:
        m = m @ Matrix.Rotation(ry, 4, 'Y')
    if rx:
        m = m @ Matrix.Rotation(rx, 4, 'X')
    if rz:
        m = m @ Matrix.Rotation(rz, 4, 'Z')
    return m


@contextmanager
def at(x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0):
    """Author what follows relative to a placement."""
    _stack.append(_stack[-1] @ T(x, y, z, ry, rx, rz))
    try:
        yield
    finally:
        _stack.pop()


@contextmanager
def group(name):
    """Bake group the objects made inside belong to: shell, dress, over, glow, or proxy."""
    _group.append(name)
    try:
        yield
    finally:
        _group.pop()


# ---------------------------------------------------------------- materials

MATS = {}
TEX_DIR = os.environ.get('SHOP_TEX', '')


def _img(name):
    path = os.path.join(TEX_DIR, name)
    key = os.path.basename(path)
    im = bpy.data.images.get(key)
    if im is None:
        im = bpy.data.images.load(path)
        im.name = key
    return im


OUT_TEX = os.environ.get('SHOP_OUT_TEX', '/tmp/shop_tex')


def _processed(name, src, kind, tint=None, contrast=1.0, scale=1.0):
    """
    A texture worked into what the material uses, written as a plain image so glTF carries it
    as it is: a tinted base colour (greyed, its mean set to `tint`, its contrast scaled), or a
    roughness scaled toward the finish asked for.
    """
    import numpy as np
    im = _img(src)
    w, h = im.size
    px = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    if kind == 'base':
        if not tint:
            return im
        lin = np.where(px[..., :3] <= 0.04045, px[..., :3] / 12.92, ((px[..., :3] + 0.055) / 1.055) ** 2.4)
        g = lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        g = g / max(1e-3, g.mean())
        g = 1.0 + (g - 1.0) * contrast
        out = np.clip(g[..., None] * np.array(tint, dtype=np.float32), 0, 1)
        out = np.where(out <= 0.0031308, out * 12.92, 1.055 * np.power(out, 1 / 2.4) - 0.055)
    else:
        out = np.clip(px[..., :3] * scale, 0.02, 1.0)
    os.makedirs(OUT_TEX, exist_ok=True)
    nm = f'{name}_{kind}.jpg'
    img = bpy.data.images.new(nm, w, h, alpha=False)
    full = np.ones((h, w, 4), dtype=np.float32)
    full[..., :3] = out
    img.pixels.foreach_set(full.ravel())
    img.filepath_raw = os.path.join(OUT_TEX, nm)
    img.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 90
    img.save()
    return img


def mat(name, color=(0.5, 0.5, 0.5), rough=0.5, metal=0.0, tex=None, tile=1.0, tint=None, nstr=1.0,
        emit=None, emit_str=1.0, finish='matte', clearcoat=0.0, contrast=1.0):
    """
    A physically based material. `tex` names a Poly Haven set (its _diff, _rough and _nor
    files at 1k): tiled every `tile` metres by box projection. `finish` tells the game how the
    surface reflects the room (it keeps the roughness and metalness glTF carries).
    """
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if clearcoat:
        p.inputs['Coat Weight'].default_value = clearcoat
        p.inputs['Coat Roughness'].default_value = 0.05
    if emit is not None:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = emit_str
    if tex:
        uv = nt.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'uv'
        d = nt.nodes.new('ShaderNodeTexImage')
        d.image = _processed(name, f'{tex}_diff.jpg', 'base', tint=tint, contrast=contrast)
        nt.links.new(uv.outputs['UV'], d.inputs['Vector'])
        nt.links.new(d.outputs['Color'], p.inputs['Base Color'])
        r = nt.nodes.new('ShaderNodeTexImage')
        r.image = _processed(name, f'{tex}_rough.jpg', 'rough', scale=rough / 0.5)
        r.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(uv.outputs['UV'], r.inputs['Vector'])
        nt.links.new(r.outputs['Color'], p.inputs['Roughness'])
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = _img(f'{tex}_nor.jpg')
        n.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(uv.outputs['UV'], n.inputs['Vector'])
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.uv_map = 'uv'
        nm.inputs['Strength'].default_value = nstr
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    m['tile'] = tile
    m['finish'] = finish
    MATS[name] = m
    return m


# ---------------------------------------------------------------- meshes

OBJS = []


def _obj(name, bm, material, smooth=False, bevel=0.0, bevel_seg=2, angle=0.6):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.matrix_world = C @ _stack[-1]
    me.materials.append(material)
    if bevel > 0:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = bevel_seg
        b.limit_method = 'ANGLE'
        b.angle_limit = angle
        b.miter_outer = 'MITER_ARC'
    o['group'] = _group[-1]
    o['smooth_angle'] = 0.6 if bevel or smooth else 0.01
    OBJS.append(o)
    return o


def box(name, w, h, d, material, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, bevel=0.006, seg=2):
    """A box of w x h x d metres, centred on (x, y, z)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=T(x, y, z, ry, rx, rz), verts=bm.verts)
    bev = min(bevel, min(w, h, d) * 0.3)
    return _obj(name, bm, material, bevel=bev, bevel_seg=seg)


# Turns mesh Z (bmesh's cylinder axis) into three's y.
_Z2Y = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def cyl(name, r, h, material, x=0.0, y=0.0, z=0.0, axis='y', r2=None, seg=32, ry=0.0, rx=0.0, rz=0.0, bevel=0.0, cap=True):
    """A cylinder (or a cone frustum with r2) of height h along an axis, centred on (x, y, z)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    m = _Z2Y
    if axis == 'x':
        m = Matrix.Rotation(-math.pi / 2, 4, 'Z') @ m
    elif axis == 'z':
        m = Matrix.Rotation(math.pi / 2, 4, 'X') @ m
    bmesh.ops.transform(bm, matrix=T(x, y, z, ry, rx, rz) @ m, verts=bm.verts)
    o = _obj(name, bm, material, smooth=True, bevel=bevel, bevel_seg=2)
    o['smooth_angle'] = 0.7
    return o


def lathe(name, profile, material, seg=48, x=0.0, y=0.0, z=0.0, axis='y', ry=0.0, rx=0.0, rz=0.0, close=True):
    """A solid of revolution about the local y axis: `profile` is [(radius, height), ...]."""
    bm = bmesh.new()
    rings = []
    for (r, hy) in profile:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ring.append(bm.verts.new((r * math.cos(a), hy, r * math.sin(a))))
        rings.append(ring)
    for k in range(len(rings) - 1):
        a, b = rings[k], rings[k + 1]
        for i in range(seg):
            j = (i + 1) % seg
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass
    if close:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = Matrix.Identity(4)
    if axis == 'x':
        m = Matrix.Rotation(-math.pi / 2, 4, 'Z')
    elif axis == 'z':
        m = Matrix.Rotation(math.pi / 2, 4, 'X')
    bmesh.ops.transform(bm, matrix=T(x, y, z, ry, rx, rz) @ m, verts=bm.verts)
    o = _obj(name, bm, material, smooth=True)
    o['smooth_angle'] = 0.5
    return o


def extrude(name, outline, depth, material, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, bevel=0.0):
    """A flat outline [(x, y), ...] in the local xy plane, extruded `depth` along z, centred on z."""
    bm = bmesh.new()
    vs = [bm.verts.new((px, py, -depth / 2)) for (px, py) in outline]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, depth), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.transform(bm, matrix=T(x, y, z, ry, rx, rz), verts=bm.verts)
    return _obj(name, bm, material, bevel=bevel, bevel_seg=2)


def torus(name, R, r, material, x=0.0, y=0.0, z=0.0, seg=48, seg2=12, axis='y', ry=0.0, rx=0.0, rz=0.0):
    """A ring of tube radius r on a circle of radius R, its axis along `axis`."""
    prof = [(R + r * math.cos(2 * math.pi * k / seg2), r * math.sin(2 * math.pi * k / seg2)) for k in range(seg2 + 1)]
    return lathe(name, prof, material, seg=seg, x=x, y=y, z=z, axis=axis, ry=ry, rx=rx, rz=rz)


def tube(name, pts, r, material, seg=10):
    """A round tube along a polyline of three.js points: a hose, a cable, a pipe bend."""
    bm = bmesh.new()
    P = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        up = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
        a = d.cross(up).normalized()
        b = d.cross(a).normalized()
        rings.append([bm.verts.new(p + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r) for k in range(seg)])
    for k in range(len(rings) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.transform(bm, matrix=Matrix.Identity(4), verts=bm.verts)
    return _obj(name, bm, material, smooth=True)


def plane(name, w, d, material, x=0.0, y=0.0, z=0.0, ry=0.0, facing='up'):
    """A flat rectangle: on the floor facing up, or on a wall facing +z."""
    bm = bmesh.new()
    if facing == 'up':
        vs = [bm.verts.new((sx * w / 2, 0, sz * d / 2)) for sx, sz in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    elif facing == 'down':
        vs = [bm.verts.new((sx * w / 2, 0, sz * d / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    else:
        vs = [bm.verts.new((sx * w / 2, sy * d / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(vs)
    bmesh.ops.transform(bm, matrix=T(x, y, z, ry), verts=bm.verts)
    return _obj(name, bm, material)


def strut(name, a, b, w, d, material, round_=False, bevel=0.003):
    """A member from point a to point b (three.js), w x d in section."""
    va, vb = Vector(a), Vector(b)
    dv = vb - va
    L = dv.length
    bm = bmesh.new()
    if round_:
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=w / 2, radius2=w / 2, depth=L)
        bmesh.ops.transform(bm, matrix=_Z2Y, verts=bm.verts)
    else:
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(w, L, d), verts=bm.verts)
    q = Vector((0, 1, 0)).rotation_difference(dv.normalized())
    bmesh.ops.transform(bm, matrix=Matrix.Translation((va + vb) / 2) @ q.to_matrix().to_4x4(), verts=bm.verts)
    return _obj(name, bm, material, smooth=round_, bevel=0 if round_ else bevel)


# ---------------------------------------------------------------- finishing

def finish_objects():
    """Apply every modifier, smooth by angle, and give every mesh its texture UVs ('uv')."""
    dg = bpy.context.evaluated_depsgraph_get()
    for o in OBJS:
        if o.modifiers:
            ev = o.evaluated_get(dg)
            me = bpy.data.meshes.new_from_object(ev)
            o.modifiers.clear()
            old = o.data
            o.data = me
            bpy.data.meshes.remove(old)
    for o in OBJS:
        if o.get('imported'):
            # A model keeps its own normals and texture coordinates.
            continue
        me = o.data
        ang = o.get('smooth_angle', 0.6)
        me.set_sharp_from_angle(angle=ang) if hasattr(me, 'set_sharp_from_angle') else None
        for p in me.polygons:
            p.use_smooth = True
        box_uv(o)


def box_uv(o):
    """Texture coordinates by box projection in world metres, scaled by the material's tile."""
    me = o.data
    tile = 1.0
    if me.materials and me.materials[0] is not None:
        tile = float(me.materials[0].get('tile', 1.0))
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.get('uv') or bm.loops.layers.uv.new('uv')
    mw = o.matrix_world
    nm = mw.to_3x3().inverted().transposed()
    for f in bm.faces:
        n = (nm @ f.normal).normalized()
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            p = mw @ l.vert.co
            if ax == 0:
                u, v = p.y * (1 if n.x > 0 else -1), p.z
            elif ax == 1:
                u, v = p.x * (-1 if n.y > 0 else 1), p.z
            else:
                u, v = p.x, p.y * (1 if n.z > 0 else -1)
            l[uvl].uv = (u / tile, v / tile)
    bm.to_mesh(me)
    bm.free()


def join_group(name, objs):
    """Join a bake group's objects into one, keeping their materials and 'uv' layer."""
    if not objs:
        return None
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = name
    j.data.name = name
    return j


def lightmap_uv(o, margin=0.004, room=None):
    """A second UV set, 'lm', unwrapped for the lightmap: every face its own texels.

    `room` gives a material's faces that many times their share, by name: at the props' own
    scale a stroke of the sign was a fifth of a texel wide, and took its neighbour's shade.
    """
    me = o.data
    if 'lm' not in me.uv_layers:
        me.uv_layers.new(name='lm')
    me.uv_layers.active = me.uv_layers['lm']
    for x in bpy.context.scene.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    if room:
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = me.uv_layers['lm'].data
        k = {i: f for i, m in enumerate(me.materials) for n, f in room.items() if m and m.name == n}
        for f in me.polygons:
            if f.material_index in k:
                for li in f.loop_indices:
                    uv[li].uv = uv[li].uv * k[f.material_index]
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.uv_layers.active = me.uv_layers['uv']
    me.uv_layers['uv'].active_render = True


def pattern_material(name, size, fn, tile, rough=0.5, metal=0.0, finish='satin'):
    """A material whose base colour is drawn by fn(x, y) -> (r, g, b) in sRGB over [0, 1)^2, tiled every `tile` m."""
    import numpy as np
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rgb = np.clip(np.stack(fn(xs, ys), axis=-1), 0, 1)
    os.makedirs(OUT_TEX, exist_ok=True)
    img = bpy.data.images.new(f'{name}_base.jpg', size, size, alpha=False)
    full = np.ones((size, size, 4), dtype=np.float32)
    full[..., :3] = rgb
    img.pixels.foreach_set(full.ravel())
    img.filepath_raw = os.path.join(OUT_TEX, f'{name}_base.jpg')
    img.file_format = 'JPEG'
    img.save()
    m = mat(name, rough=rough, metal=metal, finish=finish)
    nt = m.node_tree
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'uv'
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
    nt.links.new(t.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    m['tile'] = tile
    return m


MODELS_DIR = os.environ.get('SHOP_MODELS', '')


def prop(model, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, scale=1.0, tex=512, finish='satin'):
    """
    Place a Poly Haven model (CC0; its glTF at 1k in SHOP_MODELS/<model>/) at a three.js
    placement, its origin on its base. Its textures are cut to `tex` pixels: a spanner on a
    bench does not need a 1k map.
    """
    import glob
    before = set(bpy.data.objects)
    mats_before = set(bpy.data.materials)
    path = glob.glob(os.path.join(MODELS_DIR, model, '*.gltf'))[0]
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    # glTF is +y up; Blender's import turned it to +z up. Place it in three.js terms.
    M = C @ _stack[-1] @ T(x, y, z, ry, rx, rz) @ Matrix.Scale(scale, 4) @ C.inverted()
    meshes = []
    for o in new:
        if o.type == 'MESH':
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = M @ mw
            meshes.append(o)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    for o in meshes:
        me = o.data
        if me.uv_layers:
            me.uv_layers[0].name = 'uv'
            while len(me.uv_layers) > 1:
                me.uv_layers.remove(me.uv_layers[1])
        else:
            me.uv_layers.new(name='uv')
        o['group'] = _group[-1]
        o['imported'] = True
        o['smooth_angle'] = -1
        OBJS.append(o)
    for m in set(bpy.data.materials) - mats_before:
        m['finish'] = finish
        m.name = f'pm_{model}_{m.name}'
        for nd in m.node_tree.nodes:
            if nd.type == 'TEX_IMAGE' and nd.image and max(nd.image.size) > tex:
                nd.image.scale(tex, tex)
        MATS[m.name] = m
    return meshes
