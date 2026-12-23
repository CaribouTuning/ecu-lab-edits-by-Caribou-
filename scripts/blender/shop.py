"""
The shop, modelled and lit in Blender, then baked and exported for the game.

    SHOP_TEX=<dir of Poly Haven 1k textures> python scripts/blender/shop.py --out <dir> [--preview png] [--bake]

It needs the `bpy` module (pip install bpy==4.2.0, Python 3.11) and these CC0 texture sets
from polyhaven.com at 1k (each as <set>_diff.jpg, <set>_rough.jpg, <set>_nor.jpg):
smooth_concrete_floor, painted_plaster_wall, plywood, red_brick, box_profile_metal_sheet, painted_metal_shutter,
wood_table_worn, rubber_tiles, metal_plate.

The layout is shopScene.js's and shopDetail.js's: the same walls, frames, benches, racking
and tools at the same places, so the stations the game puts in the room (the dyno, the lift,
the build bench, the run stand, the carts, the desk) stand where they always have. Those are
not in this model; they are drawn by the game. Simple stand-ins for them are here only so
the baked light has their shadows on the floor.
"""

import argparse
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
from shoplib import (OBJS, MATS, at, box, cyl, extrude, finish_objects, group, join_group, lathe, lightmap_uv,  # noqa: E402
                     _obj, mat, pattern_material, plane, prop, strut, torus, tube, C)

PI = math.pi


def srgb(h):
    """A hex colour as linear RGB."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# ---------------------------------------------------------------- the palette of materials

def materials():
    M = {}
    M['floor'] = mat('floor_epoxy', tex='smooth_concrete_floor', tile=3.2, rough=0.34, tint=(0.135, 0.130, 0.122), contrast=0.62, nstr=0.25, finish='floor')
    # The dado: concrete block painted the shop's charcoal, its joints showing through the paint
    # (440 x 215 mm blocks, half-bonded).
    def blocks(x, y):
        import numpy as np
        row = np.floor(y * 4)
        bx = (x * 2 + 0.5 * (row % 2)) % 1
        by = (y * 4) % 1
        joint = (bx < 0.022) | (by < 0.045)
        v = np.where(joint, 0.12, 0.19) * (0.96 + 0.08 * np.sin(x * 61.0 + y * 17.0) * np.sin(y * 43.0))
        return v, v * 1.02, v * 1.06
    M['block'] = pattern_material('wall_block', 512, blocks, tile=0.88, rough=0.7, finish='matte')
    M['sheet'] = mat('wall_plaster', tex='painted_plaster_wall', tile=2.6, rough=0.8, tint=(0.30, 0.285, 0.262), contrast=0.5, finish='matte')
    M['slat'] = mat('wall_slat', tex='plywood', tile=1.1, rough=0.42, tint=(0.150, 0.088, 0.052), contrast=0.95, finish='satin')
    M['brick'] = mat('wall_brick', tex='red_brick', tile=2.0, rough=0.75, tint=(0.17, 0.092, 0.066), contrast=1.0, finish='matte')
    M['ceil'] = mat('ceiling', tex='box_profile_metal_sheet', tile=2.2, rough=0.7, tint=(0.035, 0.035, 0.036), contrast=0.6, finish='matte')
    M['shutter'] = mat('door_shutter', tex='painted_metal_shutter', tile=1.6, rough=0.5, tint=(0.115, 0.118, 0.122), contrast=0.7, finish='satin')
    M['wood'] = mat('bench_top', tex='wood_table_worn', tile=1.2, tint=(0.24, 0.155, 0.095), rough=0.45, finish='satin')
    M['mat_rubber'] = mat('rubber_mat', tex='rubber_tiles', tile=0.8, rough=0.9, tint=(0.02, 0.02, 0.022), finish='matte')
    M['tread'] = mat('tread_plate', tex='metal_plate', tile=0.6, rough=0.35, metal=0.9, finish='metal')
    M['steel'] = mat('steel_frame', color=srgb('#2c3138'), rough=0.45, metal=0.3, finish='satin')
    M['steel_light'] = mat('steel_bright', color=srgb('#b9bec4'), rough=0.3, metal=1.0, finish='metal')
    M['letters'] = mat('sign_letters', color=srgb('#dcd6cb'), rough=0.34, metal=0.7, finish='satin')
    M['chrome'] = mat('chrome', color=(0.9, 0.9, 0.9), rough=0.08, metal=1.0, finish='chrome')
    M['alu'] = mat('aluminium', color=srgb('#c9ccd0'), rough=0.35, metal=1.0, finish='metal')
    M['galv'] = mat('galvanised', color=srgb('#9aa0a6'), rough=0.5, metal=0.85, finish='metal')
    M['red'] = mat('paint_red', color=srgb('#a51410'), rough=0.3, clearcoat=0.6, finish='gloss')
    M['black_paint'] = mat('paint_black', color=srgb('#16181b'), rough=0.32, clearcoat=0.5, finish='gloss')
    M['blue'] = mat('paint_blue', color=srgb('#1d4377'), rough=0.35, finish='gloss')
    M['yellow'] = mat('paint_yellow', color=srgb('#c98a12'), rough=0.35, clearcoat=0.4, finish='gloss')
    M['orange'] = mat('powder_orange', color=srgb('#33353a'), rough=0.45, finish='satin')
    M['line'] = mat('floor_line', color=srgb('#c59a2c'), rough=0.38, finish='floor')
    M['line_white'] = mat('floor_line_white', color=srgb('#d8dade'), rough=0.38, finish='floor')
    M['hazard_black'] = mat('floor_line_black', color=srgb('#18191b'), rough=0.38, finish='floor')
    M['rubber'] = mat('rubber', color=srgb('#141516'), rough=0.85, finish='matte')
    M['tyre'] = mat('tyre', color=srgb('#121314'), rough=0.78, finish='matte')
    M['plastic'] = mat('plastic_black', color=srgb('#1c1e21'), rough=0.45, finish='satin')
    M['plastic_grey'] = mat('plastic_grey', color=srgb('#5c6168'), rough=0.5, finish='satin')
    M['card'] = mat('cardboard', color=srgb('#a07f5a'), rough=0.9, finish='matte')
    M['card_dark'] = mat('cardboard_dark', color=srgb('#7d6246'), rough=0.9, finish='matte')
    M['white'] = mat('paint_white', color=srgb('#b9b6b0'), rough=0.4, finish='satin')
    M['oil_blue'] = mat('bottle_blue', color=srgb('#26344c'), rough=0.35, finish='gloss')
    M['oil_green'] = mat('bottle_green', color=srgb('#3a3f36'), rough=0.35, finish='gloss')
    M['oil_black'] = mat('bottle_black', color=srgb('#202224'), rough=0.35, finish='gloss')
    M['cast'] = mat('cast_alloy', color=srgb('#a3a7ac'), rough=0.42, metal=1.0, finish='metal')
    # Pegboard: holes on a 25.4 mm pitch, eight to a tile.
    def holes(x, y):
        import numpy as np
        fx, fy = (x * 8) % 1 - 0.5, (y * 8) % 1 - 0.5
        hole = (fx * fx + fy * fy) < 0.12 ** 2
        base = 0.22
        v = np.where(hole, 0.03, base)
        return v, v * 1.04, v * 1.12
    M['pegboard'] = pattern_material('pegboard', 256, holes, tile=0.2032, rough=0.55)
    M['glass'] = mat('glass_dark', color=srgb('#0f1418'), rough=0.05, finish='glass')
    # Light: the fixtures' diffusers and the windows' frosted glass. Not baked: drawn as light.
    M['led'] = mat('glow_led', color=(1, 1, 1), emit=(1.0, 0.94, 0.86), emit_str=16.0, finish='glow')
    M['window'] = mat('glow_window', color=(1, 1, 1), emit=(0.72, 0.85, 1.0), emit_str=9.0, finish='glow')
    M['skylight'] = mat('glow_roof', color=(1, 1, 1), emit=(0.80, 0.90, 1.0), emit_str=7.0, finish='glow')
    M['graphite'] = mat('powder_graphite', color=srgb('#33373d'), rough=0.48, finish='satin')
    M['walnut'] = mat('walnut_top', tex='plywood', tile=1.3, rough=0.4, tint=(0.150, 0.070, 0.034), contrast=1.1, finish='satin')
    M['mug'] = mat('enamel_mug', color=srgb('#e8e4da'), rough=0.25, finish='gloss')
    M['proxy'] = mat('proxy', color=(0.3, 0.3, 0.3), rough=0.6, finish='matte')
    return M


# ---------------------------------------------------------------- the building

W, D, H = 16.0, 14.0, 5.0   # inside: x +-8, z +-7, the ceiling at 5 m
DOOR_X, DOOR_W, DOOR_H = 1.6, 6.5, 3.6
# The windows: centre (x, y, z), the turn that faces them in, width; all WIN_H tall.
WINDOWS = ((6.4, 3.3, -6.98, 0.0, 2.0),
           (-7.98, 3.3, -1.7, PI / 2, 2.9), (-7.98, 3.3, 1.83, PI / 2, 2.8),
           (7.98, 3.3, -1.7, -PI / 2, 2.9), (7.98, 3.3, 1.83, -PI / 2, 2.8))
WIN_H = 1.8
# Rooflights: two strips of clear sheet let into the roof, (x, z, width, length).
ROOFLIGHTS = ((-1.15, 0.6, 1.0, 5.2), (1.15, 0.6, 1.0, 5.2))
# The late sun, coming in over the left wall: which way it travels.
SUN = (0.775, -0.43, 0.463)

def plane_holes(name, w, h, material, x=0.0, y=0.0, z=0.0, ry=0.0, holes=()):
    """A wall plane facing +z with rectangular openings: (u, v, half width, half height), local."""
    us = sorted({-w / 2, w / 2, *[hu + s * hw for (hu, _, hw, _) in holes for s in (-1, 1)]})
    vs = sorted({-h / 2, h / 2, *[hv + s * hh for (_, hv, _, hh) in holes for s in (-1, 1)]})
    for i in range(len(us) - 1):
        for j in range(len(vs) - 1):
            cu, cv = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
            if any(abs(cu - hu) < hw and abs(cv - hv) < hh for (hu, hv, hw, hh) in holes):
                continue
            cw, ch = us[i + 1] - us[i], vs[j + 1] - vs[j]
            # Offset in the wall's own plane, then turned with it.
            ox, oz = cu * math.cos(ry), -cu * math.sin(ry)
            plane(f'{name}_{i}_{j}', cw, ch, material, x=x + ox, y=y + cv, z=z + oz, ry=ry, facing='wall')


def building(M):
    """The slab, the walls and the roof, as the faces seen from inside (nothing sees out)."""
    with group('shell'):
        # The slab, running on out past the open front under the desk.
        plane('floor', 16.6, 22, M['floor'], z=4.0)
        # Walls: a painted block dado to 1.2 m, profiled sheet above, facing in.
        for s in (-1, 1):
            plane(f'dado_{s}', D, 1.2, M['block'], x=s * 8.0, y=0.6, ry=-s * PI / 2, facing='wall')
            wy = 1.2 + (H - 1.2) / 2
            # The windows: the plane's own +x runs along world -z on the left wall (s = -1), +z on the right.
            holes = [(s * wz, wyy - wy, ww / 2, WIN_H / 2) for (wx, wyy, wz, _, ww) in WINDOWS if wx * s > 7.9]
            plane_holes(f'wall_{s}', D, H - 1.2, M['sheet'], x=s * 8.0, y=wy, ry=-s * PI / 2, holes=holes)
            box(f'cap_{s}', 0.06, 0.08, D, M['steel'], x=s * 7.99, y=1.22, bevel=0.01)
            # The wall's end at the open front: a steel column cased in sheet.
            box(f'end_{s}', 0.36, H, 0.3, M['steel'], x=s * 7.88, y=H / 2, z=7.0, bevel=0.01)
        left_w = (DOOR_X - DOOR_W / 2) + 8.0
        right_w = 8.0 - (DOOR_X + DOOR_W / 2)
        for nm, wdt, cx in (('l', left_w, -8.0 + left_w / 2), ('r', right_w, 8.0 - right_w / 2)):
            plane(f'bdado_{nm}', wdt, 1.2, M['block'], x=cx, y=0.6, z=-7.0, facing='wall')
            wy = 1.2 + (H - 1.2) / 2
            holes = [(WINDOWS[0][0] - cx, WINDOWS[0][1] - wy, WINDOWS[0][4] / 2, WIN_H / 2)] if nm == 'r' else []
            plane_holes(f'bwall_{nm}', wdt, H - 1.2, M['brick'], x=cx, y=wy, z=-7.0, holes=holes)
            box(f'bcap_{nm}', wdt, 0.08, 0.06, M['steel'], x=cx, y=1.22, z=-6.99, bevel=0.01)
        plane('header', DOOR_W, H - DOOR_H, M['brick'], x=DOOR_X, y=DOOR_H + (H - DOOR_H) / 2, z=-7.0, facing='wall')
        # The roller door: the curtain set back in its opening, its guides, the drum's box above.
        plane('door', DOOR_W, DOOR_H, M['shutter'], x=DOOR_X, y=DOOR_H / 2, z=-7.08, facing='wall')
        for s in (-1, 1):
            box(f'jamb_{s}', 0.08, DOOR_H, 0.1, M['sheet'], x=DOOR_X + s * (DOOR_W / 2 + 0.04), y=DOOR_H / 2, z=-7.04, bevel=0)
            box(f'guide_{s}', 0.12, DOOR_H + 0.2, 0.14, M['steel'], x=DOOR_X + s * (DOOR_W / 2 + 0.02), y=(DOOR_H + 0.2) / 2, z=-6.93)
        box('drum_box', DOOR_W + 0.4, 0.55, 0.5, M['steel'], x=DOOR_X, y=DOOR_H + 0.35, z=-6.75, bevel=0.015)
        box('door_rail', DOOR_W, 0.06, 0.08, M['steel_light'], x=DOOR_X, y=0.03, z=-7.02)
        box('door_handle', 0.3, 0.04, 0.05, M['steel_light'], x=DOOR_X, y=0.55, z=-7.04)

    with group('over'):
        plane('ceiling', 16.6, 15.0, M['ceil'], y=H, z=0.3, facing='down')
        # Purlins: steel across the frames, carrying the roof sheet.
        for k in range(7):
            x = -6.9 + k * 2.3
            if abs(x) < 0.1:
                continue
            box(f'purlin_{k}', 0.06, 0.2, 14.0, M['galv'], x=x, y=H - 0.1, z=0.0, bevel=0.004)


def portal_frames(M):
    """Three steel portal frames: I-section columns up the side walls, rafters across."""
    Hc = 4.9
    for z in (-3.55, 0.15, 3.5):
        with group('shell'):
            for s in (-1, 1):
                x = s * 7.86
                with at(x, 0, z):
                    # I-section: two flanges and a web, the flanges facing the room.
                    box('col_web', 0.24, Hc, 0.012, M['steel'], y=Hc / 2, bevel=0.002)
                    for fz in (-1, 1):
                        box('col_flange', 0.016, Hc, 0.2, M['steel'], x=-s * 0.12 * fz * 0 + fz * 0.12, y=Hc / 2, bevel=0.002)
                    box('base_plate', 0.42, 0.025, 0.36, M['steel'], y=0.0125, bevel=0.004)
                    for bx in (-0.15, 0.15):
                        for bz in (-0.12, 0.12):
                            cyl('anchor', 0.014, 0.05, M['galv'], x=bx, y=0.035, z=bz, seg=6)
                    # The haunch, where the rafter meets the column.
                    strut('haunch', (-s * 0.12, Hc - 0.75, 0), (-s * 1.15, Hc - 0.12, 0), 0.2, 0.012, M['steel'])
        with group('over'):
            with at(0, 0, z):
                box('rafter_web', 15.5, 0.26, 0.012, M['steel'], y=Hc - 0.08, bevel=0.002)
                for fy in (-1, 1):
                    box('rafter_flange', 15.5, 0.016, 0.18, M['steel'], y=Hc - 0.08 + fy * 0.13, bevel=0.002)


BAYS = ((-4.6, -1.6), (4.6, -1.6))
BAR = (1.0, 4.4)      # each bay's pair of light bars: half their spacing, their length
BAR_Y = 4.42
# Track spots: where each hangs, what it is aimed at, its beam (degrees) and its power (W).
SPOTS = (
    ((-2.3, 2.6), (-2.0, 0.9, 0.6), 38, 260),      # the build bench
    ((0.9, 3.6), (1.05, 0.9, 1.6), 38, 260),       # the run stand
    ((-0.6, 9.8), (0.0, 0.76, 5.2), 30, 420),      # the desk
    ((-6.5, -5.35), (-6.5, 2.9, -7.0), 80, 145),   # down the timber wall
    ((-4.85, -5.35), (-4.85, 2.9, -7.0), 80, 165),
    ((-3.2, -5.35), (-3.2, 2.9, -7.0), 80, 145),
    ((1.6, -4.9), (1.6, 1.6, -7.0), 70, 90),       # the door
    ((6.3, -5.1), (6.5, 1.2, -6.7), 54, 110),      # the racking
    ((-6.0, 3.4), (-7.5, 0.9, 3.5), 58, 150),      # the tool chests
    ((6.2, 4.0), (7.4, 0.8, 5.0), 58, 90),
)


def fixtures(M):
    """Two slim light bars along each car, and black track spots for everything else."""
    for (cx, cz) in BAYS:
        for sx in (-1, 1):
            with at(cx + sx * BAR[0], BAR_Y, cz):
                with group('over'):
                    box('bar_body', 0.13, 0.07, BAR[1] + 0.06, M['black_paint'], y=0.03, bevel=0.006)
                    for sz in (-1, 1):
                        cyl('bar_wire', 0.003, 0.45, M['steel'], y=0.29, z=sz * BAR[1] * 0.38, seg=5)
                with group('glow'):
                    box('bar_face', 0.10, 0.006, BAR[1], M['led'], y=-0.007, bevel=0)
    import mathutils
    for (x, z), aim, _, _ in SPOTS:
        d = (mathutils.Vector(aim) - mathutils.Vector((x, 4.3, z))).normalized()
        a, b = mathutils.Vector((x, 4.3, z)) - d * 0.09, mathutils.Vector((x, 4.3, z)) + d * 0.09
        with group('over'):
            strut('spot_can', tuple(a), tuple(b), 0.10, 0.10, M['black_paint'], bevel=0.02)
            cyl('spot_stem', 0.009, 0.36, M['black_paint'], x=x, y=4.52, z=z, seg=8)
            box('spot_track', 0.5, 0.03, 0.035, M['black_paint'], x=x, y=4.70, z=z, bevel=0)
        with group('glow'):
            strut('spot_face', tuple(b), tuple(b + d * 0.004), 0.07, 0.07, M['led'], bevel=0)


def timber_wall(M):
    """Walnut slats up the back wall, left of the door, over the benches: what the sign hangs on."""
    x0, x1, y0, y1 = -7.8, -1.86, 1.27, 4.72
    with group('shell'):
        box('slat_back', x1 - x0, y1 - y0, 0.012, M['plastic'], x=(x0 + x1) / 2, y=(y0 + y1) / 2, z=-6.985, bevel=0)
        n = int((x1 - x0) / 0.085)
        for i in range(n):
            box('slat', 0.052, y1 - y0, 0.036, M['slat'], x=x0 + 0.04 + i * 0.085, y=(y0 + y1) / 2, z=-6.962, bevel=0.004)


SIGN_FONT = os.environ.get('SHOP_FONT', '/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf')


def sign(M):
    """The shop's name in cut metal letters, stood off the timber on pins and lit from above."""
    import bmesh
    for text, size, y, spacing in (('CARIBOU TUNING', 0.7, 3.3, 1.04),):
        cu = bpy.data.curves.new('sign', 'FONT')
        cu.body = text
        cu.font = bpy.data.fonts.load(SIGN_FONT)
        cu.size = size
        cu.space_character = spacing
        cu.align_x = 'CENTER'
        cu.extrude = 0.016 if size > 0.2 else 0.006
        cu.bevel_depth = 0.0025 if size > 0.2 else 0.0
        cu.bevel_resolution = 1
        cu.resolution_u = 5
        tmp = bpy.data.objects.new('sign_tmp', cu)
        bpy.context.scene.collection.objects.link(tmp)
        bpy.context.view_layer.update()
        me = tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bpy.data.objects.remove(tmp)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(-4.85, y, -6.885))
        with group('dress'):
            _obj('sign_letters', bm, M['letters'])


def windows(M):
    for (x, y, z, ry, w) in WINDOWS:
        h = WIN_H
        with at(x, y, z, ry=ry):
            with group('shell'):
                for sy in (-1, 1):
                    box('win_frame_h', w + 0.16, 0.08, 0.1, M['steel'], y=sy * (h / 2 + 0.04))
                for sx in (-1, 1):
                    box('win_frame_v', 0.08, h, 0.1, M['steel'], x=sx * (w / 2 + 0.04))
                for i in (1, 2):
                    box('win_mullion', 0.04, h, 0.05, M['steel'], x=-w / 2 + w / 3 * i, z=0.02)
                box('win_transom', w, 0.04, 0.05, M['steel'], z=0.02)
                box('win_sill', w + 0.24, 0.04, 0.16, M['steel'], y=-h / 2 - 0.1, z=0.05)
                for sy in (-1, 1):
                    box('win_reveal_h', w + 0.16, 0.02, 0.2, M['sheet'], y=sy * (h / 2 + 0.01), z=-0.1, bevel=0)
                for sx in (-1, 1):
                    box('win_reveal_v', 0.02, h, 0.2, M['sheet'], x=sx * (w / 2 + 0.01), z=-0.1, bevel=0)
            with group('glow'):
                # The sky beyond the opening (it lights nothing: the sun and the sky lamps do).
                box('window', w + 0.3, h + 0.3, 0.01, M['window'], z=-0.4, bevel=0)


def rooflights(M):
    for (x, z, w, l) in ROOFLIGHTS:
        with at(x, H - 0.012, z):
            with group('glow'):
                box('rooflight', w, 0.006, l, M['skylight'], bevel=0)
            with group('over'):
                for sx in (-1, 1):
                    box('rl_kerb', 0.05, 0.16, l + 0.1, M['steel'], x=sx * (w / 2 + 0.025), y=-0.07)
                for k in range(6):
                    box('rl_bar', w, 0.05, 0.035, M['steel'], y=-0.03, z=-l / 2 + l / 5 * k)


def stations(M):
    """The furniture the game stands its screens, engines and cars on: modelled here so that it is
    lit with the room. Each kind is a bake group of its own, so the game can leave one out."""
    top = 0.86
    # The dyno's console: a graphite cabinet, its door framed, vents down the side.
    with group('carts'), at(-1.828, 0, 2.558, ry=0.4636):
        w, d = 0.84, 0.54
        box('dc_plinth', w - 0.08, 0.05, d - 0.08, M['black_paint'], y=0.135)
        box('dc_body', w, 0.66, d, M['graphite'], y=0.49, bevel=0.018, seg=3)
        for s in (-1, 1):
            box('dc_door', w / 2 - 0.035, 0.56, 0.018, M['graphite'], x=s * (w / 4 - 0.008), y=0.49, z=d / 2 + 0.006, bevel=0.006)
            box('dc_pull', 0.016, 0.3, 0.022, M['alu'], x=s * 0.035, y=0.55, z=d / 2 + 0.03, bevel=0.006)
            for k in range(7):
                box('dc_vent', 0.004, 0.008, 0.3, M['rubber'], x=s * (w / 2 + 0.001), y=0.3 + k * 0.028, bevel=0)
        box('dc_top', w + 0.05, 0.034, d + 0.06, M['black_paint'], y=top - 0.02, bevel=0.012, seg=3)
        box('dc_band', w + 0.002, 0.02, d + 0.002, M['red'], y=0.80, bevel=0)
        for cx in (-0.34, 0.34):
            for cz in (-0.19, 0.19):
                box('dc_fork', 0.045, 0.07, 0.05, M['steel_light'], x=cx, y=0.095, z=cz)
                cyl('dc_wheel', 0.05, 0.03, M['rubber'], x=cx, y=0.05, z=cz, axis='x', seg=24, bevel=0.006)
        tube('dc_cable', [(-0.3, 0.3, -0.29), (-0.34, 0.08, -0.42), (-0.6, 0.02, -0.6), (-1.0, 0.018, -0.7), (-1.5, 0.018, -1.0)], 0.011, M['rubber'])
    # The build bench's: a mechanic's roll cab, red, under a steel top.
    with group('carts'), at(-0.55, 0, 0.9, ry=0.45):
        w, d = 0.86, 0.5
        box('bc_body', w, 0.68, d, M['red'], y=0.49, bevel=0.014, seg=3)
        y = 0.815
        for h in (0.07, 0.07, 0.09, 0.12, 0.14, 0.16):
            y -= h
            box('bc_drawer', w - 0.05, h - 0.010, 0.016, M['red'], y=y + h / 2, z=d / 2 + 0.006, bevel=0.004)
            box('bc_pull', w - 0.07, 0.013, 0.024, M['alu'], y=y + h - 0.016, z=d / 2 + 0.018, bevel=0.005)
        box('bc_top', w + 0.03, 0.03, d + 0.05, M['alu'], y=top - 0.017, bevel=0.01, seg=3)
        for sz in (-0.18, 0.18):
            box('bc_hbr', 0.05, 0.022, 0.022, M['chrome'], x=w / 2 + 0.02, y=0.74, z=sz)
        cyl('bc_handle', 0.013, 0.42, M['chrome'], x=w / 2 + 0.045, y=0.74, axis='z', seg=16)
        for cx in (-0.36, 0.36):
            for cz in (-0.18, 0.18):
                box('bc_fork', 0.045, 0.07, 0.05, M['steel_light'], x=cx, y=0.11, z=cz)
                cyl('bc_wheel', 0.062, 0.035, M['rubber'], x=cx, y=0.062, z=cz, axis='x', seg=24, bevel=0.006)
    # The run stand's: an open tube trolley, what running an engine needs on its shelves.
    with group('carts'), at(2.45, 0, 1.9, ry=0.4):
        w, d = 0.92, 0.52
        for sx in (-1, 1):
            for sz in (-1, 1):
                cyl('sc_leg', 0.017, top - 0.09, M['black_paint'], x=sx * (w / 2 - 0.02), y=0.09 + (top - 0.09) / 2, z=sz * (d / 2 - 0.02), seg=16)
                box('sc_fork', 0.045, 0.06, 0.05, M['steel_light'], x=sx * (w / 2 - 0.02), y=0.09, z=sz * (d / 2 - 0.02))
                cyl('sc_wheel', 0.05, 0.03, M['rubber'], x=sx * (w / 2 - 0.02), y=0.05, z=sz * (d / 2 - 0.02), axis='x', seg=24, bevel=0.006)
        for y, m in ((0.2, 'alu'), (0.52, 'alu')):
            box('sc_shelf', w - 0.02, 0.012, d - 0.02, M[m], y=y, bevel=0.004)
            for sz in (-1, 1):
                box('sc_lip', w - 0.02, 0.035, 0.008, M[m], y=y + 0.016, z=sz * (d / 2 - 0.012), bevel=0.003)
        box('sc_top', w + 0.03, 0.032, d + 0.05, M['wood'], y=top - 0.018, bevel=0.008, seg=3)
        box('sc_rail', w, 0.05, 0.02, M['black_paint'], y=top - 0.06, z=d / 2 - 0.02)
        # A battery and its leads, oil, a funnel, a box of plugs.
        box('sc_batt', 0.27, 0.19, 0.175, M['plastic'], x=-0.24, y=0.302, z=0.02, bevel=0.01)
        box('sc_batt_top', 0.27, 0.02, 0.175, M['red'], x=-0.24, y=0.405, z=0.02, bevel=0.006)
        for sx, m in ((-1, 'red'), (1, 'rubber')):
            cyl('sc_post', 0.012, 0.03, M['steel_light'], x=-0.24 + sx * 0.09, y=0.43, z=0.05, seg=12)
            tube('sc_lead', [(-0.24 + sx * 0.09, 0.44, 0.05), (-0.24 + sx * 0.1, 0.47, 0.14), (-0.2 + sx * 0.12, 0.30, 0.20), (0.02 + sx * 0.05, 0.215, 0.17), (0.12, 0.215, 0.1 + sx * 0.06)], 0.007, M[m])
        for k, m in enumerate(('oil_blue', 'oil_blue', 'oil_black')):
            box('sc_oil', 0.085, 0.24, 0.15, M[m], x=0.10 + k * 0.105, y=0.65, z=0.0, bevel=0.018, seg=3)
            cyl('sc_cap', 0.022, 0.03, M['white'], x=0.10 + k * 0.105, y=0.785, z=0.04, seg=16)
        prop('metal_toolbox', -0.24, 0.53, 0.0, tex=512)
    # Your desk: a walnut top on a square-tube frame, a drawer pedestal, the lamp.
    with group('desk'), at(0, 0, 5.2):
        box('dk_top', 2.2, 0.05, 0.85, M['walnut'], y=0.795, bevel=0.008, seg=3)
        for z in (-0.36, 0.36):
            box('dk_rail', 2.04, 0.05, 0.04, M['black_paint'], y=0.745, z=z)
        for x in (-1.0, 1.0):
            for z in (-0.36, 0.36):
                box('dk_leg', 0.045, 0.77, 0.045, M['black_paint'], x=x, y=0.385, z=z)
            box('dk_foot', 0.045, 0.045, 0.72, M['black_paint'], x=x, y=0.0225)
        box('dk_ped', 0.44, 0.56, 0.62, M['graphite'], x=0.72, y=0.44, bevel=0.012)
        for k, h in enumerate((0.13, 0.13, 0.27)):
            y0 = 0.715 - (0.0, 0.14, 0.28)[k] - h
            box('dk_drawer', 0.42, h, 0.018, M['graphite'], x=0.72, y=y0 + h / 2, z=0.315, bevel=0.004)
            box('dk_pull', 0.16, 0.012, 0.022, M['alu'], x=0.72, y=y0 + h - 0.03, z=0.333, bevel=0.004)
        prop('desk_lamp_arm_01', -0.93, 0.82, -0.22, ry=0.9, tex=512)
        cyl('dk_mug', 0.042, 0.098, M['mug'], x=0.84, y=0.87, z=-0.1, seg=40, bevel=0.004)
        cyl('dk_coffee', 0.036, 0.002, M['hazard_black'], x=0.84, y=0.92, z=-0.1, seg=32)
        torus('dk_mug_handle', 0.028, 0.0065, M['mug'], x=0.886, y=0.87, z=-0.1, axis='z', seg=28)
    prop_stool = (1.55, 5.9)
    with group('desk'):
        prop('metal_stool_01', prop_stool[0], 0, prop_stool[1], ry=0.5, tex=512)
    # The lift: two posts, the carriages and arms left to the game, which raises them.
    with group('lift'), at(4.6, 0, -1.6):
        gap, HH = 1.62, 3.4
        for s in (-1, 1):
            x = s * gap
            box('lf_base', 0.56, 0.028, 0.48, M['graphite'], x=x, y=0.014, bevel=0.004)
            for bx in (-0.21, 0.21):
                for bz in (-0.17, 0.17):
                    cyl('lf_bolt', 0.016, 0.03, M['galv'], x=x + bx, y=0.042, z=bz, seg=6)
                    cyl('lf_washer', 0.026, 0.005, M['galv'], x=x + bx, y=0.03, z=bz, seg=20)
            # A folded channel, open toward the car.
            box('lf_back', 0.02, HH, 0.30, M['graphite'], x=x + s * 0.12, y=0.028 + HH / 2, bevel=0.004)
            for sz in (-1, 1):
                box('lf_side', 0.26, HH, 0.02, M['graphite'], x=x, y=0.028 + HH / 2, z=sz * 0.15, bevel=0.006)
                box('lf_lip', 0.02, HH, 0.075, M['graphite'], x=x - s * 0.13, y=0.028 + HH / 2, z=sz * 0.112, bevel=0.004)
            box('lf_slide', 0.012, HH - 0.2, 0.14, M['steel_light'], x=x + s * 0.10, y=HH / 2, bevel=0)
            box('lf_band', 0.268, 0.34, 0.33, M['red'], x=x, y=2.62, bevel=0.006)
            box('lf_cap', 0.32, 0.05, 0.36, M['graphite'], x=x, y=HH + 0.05, bevel=0.008)
            box('lf_guard', 0.03, 0.95, 0.05, M['rubber'], x=x - s * 0.13, y=1.15, z=0.17, bevel=0.008)
            for k in range(5):
                box('lf_hazard', 0.262, 0.035, 0.324, M['yellow' if k % 2 == 0 else 'hazard_black'], x=x, y=0.12 + k * 0.035, bevel=0)
            box('lf_ext', 0.14, 0.62, 0.16, M['graphite'], x=x, y=HH + 0.38, bevel=0.006)
        box('lf_bar', gap * 2 + 0.14, 0.12, 0.16, M['graphite'], y=HH + 0.74, bevel=0.008)
        cyl('lf_pad', 0.03, gap * 2 - 0.5, M['yellow'], axis='x', y=HH + 0.56, z=0.04, seg=20)
        tube('lf_hose', [(gap + 0.17, 1.5, -0.12), (gap + 0.17, HH + 0.4, -0.12), (gap + 0.05, HH + 0.62, -0.11), (0, HH + 0.64, -0.1), (-gap, HH + 0.62, -0.1)], 0.011, M['rubber'])
        # The power unit: motor over a steel tank.
        with at(gap + 0.24, 1.15, 0):
            box('pu_plate', 0.02, 0.5, 0.26, M['galv'], x=-0.09)
            box('pu_tank', 0.17, 0.26, 0.2, M['graphite'], x=0.02, y=-0.13, bevel=0.012)
            cyl('pu_motor', 0.082, 0.26, M['black_paint'], x=0.02, y=0.16, seg=32, bevel=0.01)
            for k in range(6):
                cyl('pu_fin', 0.087, 0.006, M['black_paint'], x=0.02, y=0.09 + k * 0.026, seg=32)
            box('pu_box', 0.07, 0.08, 0.05, M['plastic'], x=0.02, y=0.17, z=0.1, bevel=0.006)
            cyl('pu_button', 0.014, 0.012, M['red'], x=0.02, y=0.18, z=0.128, axis='z', seg=16)
            cyl('pu_lever', 0.008, 0.18, M['chrome'], x=0.02, y=0.02, z=0.17, axis='z', rx=-0.4, seg=12)
    # The dyno: a chequer-plate deck set round its two roller openings.
    with group('dyno'), at(-4.6, 0, -1.6):
        DW, DL, T0, rz = 2.9, 4.8, 0.03, 1.0
        ox0, ox1, oz = 0.42, 1.18, 0.42

        def deck(x0, x1, z0, z1):
            box('dy_plate', x1 - x0, T0, z1 - z0, M['tread'], x=(x0 + x1) / 2, y=T0 / 2, z=(z0 + z1) / 2, bevel=0)
        deck(-DW / 2, DW / 2, -DL / 2, rz - oz)
        deck(-DW / 2, DW / 2, rz + oz, DL / 2)
        deck(-ox0, ox0, rz - oz, rz + oz)
        for s in (-1, 1):
            deck(ox1 if s > 0 else -DW / 2, DW / 2 if s > 0 else -ox1, rz - oz, rz + oz)
            box('dy_edge', 0.06, 0.042, DL + 0.12, M['yellow'], x=s * (DW / 2 + 0.03), y=0.021, bevel=0.006)
            box('dy_edge2', DW, 0.042, 0.06, M['yellow'], y=0.021, z=s * (DL / 2 + 0.03), bevel=0.006)
            box('dy_pit', ox1 - ox0, 0.004, oz * 2, M['hazard_black'], x=s * (ox0 + ox1) / 2, y=0.003, z=rz, bevel=0)
            for e in (-1, 1):
                box('dy_bearing', 0.07, 0.07, 0.62, M['graphite'], x=s * (ox0 + ox1) / 2 + e * ((ox1 - ox0) / 2 + 0.035), y=0.04, z=rz, bevel=0.01)
            for z in (-DL / 2 + 0.35, DL / 2 - 0.35):
                torus('dy_ring', 0.045, 0.008, M['steel_light'], x=s * 1.05, y=T0 + 0.01, z=z, seg=24, seg2=8)
        # The cooling fan's stand and shroud; the blades are the game's, they turn.
        with at(0, 0.62, -3.15, ry=PI):
            for r0, r1 in ((0.46, 0.452),):
                lathe('fan_shroud', [(r0, -0.13), (r0 + 0.012, -0.12), (r0 + 0.012, 0.12), (r0, 0.13), (r1, 0.12), (r1, -0.12), (r0, -0.13)], M['black_paint'], axis='z', seg=56)
            for rr in (0.44, 0.36, 0.28, 0.2, 0.12):
                torus('fan_guard', rr, 0.0035, M['chrome'], z=0.135, axis='z', seg=48, seg2=6)
            for k in range(6):
                box('fan_spoke', 0.006, 0.88, 0.006, M['chrome'], z=0.132, rz=k * PI / 6, bevel=0)
            cyl('fan_motor', 0.10, 0.2, M['graphite'], axis='z', z=-0.08, seg=32, bevel=0.01)
            for s in (-1, 1):
                box('fan_yoke', 0.045, 0.56, 0.05, M['yellow'], x=s * 0.51, y=-0.28, bevel=0.006)
                for z in (-0.2, 0.2):
                    cyl('fan_wheel', 0.04, 0.03, M['rubber'], x=s * 0.46, y=-0.58, z=z, axis='x', seg=20)
            box('fan_base', 1.08, 0.045, 0.5, M['yellow'], y=-0.545, bevel=0.008)


def floor_marks(M):
    with group('shell'):
        # Bay lines round the dyno and the lift.
        for cx in (-4.6, 4.6):
            cz = -1.6
            for s in (-1, 1):
                box('bay_line', 0.04, 0.004, 6.2, M['line'], x=cx + s * 2.1, y=0.002, z=cz, bevel=0)
                box('bay_line', 4.24, 0.004, 0.04, M['line'], x=cx, y=0.002, z=cz + s * 3.1, bevel=0)
        # Saw-cut joints: a slab this size is cut into panels, or it cracks where it likes.
        for x in (-6.8, -2.3, 2.3, 6.8):
            box('saw_cut', 0.006, 0.002, 22, M['mat_rubber'], x=x, y=0.0012, z=4.0, bevel=0)
        for z in (-5.0, 1.9, 5.6, 9.3):
            box('saw_cut', 16.6, 0.002, 0.006, M['mat_rubber'], x=0, y=0.0012, z=z, bevel=0)
        # The drain: a grated channel across the middle of the floor.
        box('drain_frame', 0.66, 0.012, 0.66, M['galv'], x=0, y=0.004, z=-1.2, bevel=0.002)
        for i in range(9):
            box('drain_bar', 0.03, 0.014, 0.56, M['galv'], x=-0.24 + i * 0.06, y=0.008, z=-1.2, bevel=0.002)
        # A rubber mat in front of the bench.
        box('bench_mat', 2.6, 0.014, 1.0, M['mat_rubber'], x=-4.7, y=0.007, z=-5.4, bevel=0.004)


# ---------------------------------------------------------------- equipment

def tyre(name, r, w, M, x=0.0, y=0.0, z=0.0, axis='y', ry=0.0, rx=0.0, rim=None):
    """A tyre: rounded shoulders, a tread band, the bead; on a rim if given one."""
    rb = r * 0.62
    h = w / 2
    side = [(rb, h - .02), (rb + .012, h - .004), (rb + .03, h + .003), (r - .045, h + .005), (r - .026, h + .001), (r - .01, h - .012), (r - .003, h - .024)]
    tread = []
    span = h - .028
    for i in range(4):  # four grooves round the tread
        c = span - (i + .5) * span / 2
        tread += [(r, c + .0055), (r - .008, c + .0045), (r - .008, c - .0045), (r, c - .0055)]
    prof = [(a, -b) for a, b in side] + [(a, -b) for a, b in tread] + side[::-1]
    prof.append(prof[0])
    o = lathe(name, prof, M['tyre'], seg=64, x=x, y=y, z=z, axis=axis, ry=ry, rx=rx)
    if rim:
        rim_wheel(name + '_rim', rb, w * 0.86, M, x=x, y=y, z=z, axis=axis, ry=ry, rx=rx)
    return o


def rim_wheel(name, r, w, M, x=0.0, y=0.0, z=0.0, axis='y', ry=0.0, rx=0.0):
    """A wheel's barrel and face: a dish with ten spokes, the hub and nuts."""
    cyl(name + '_barrel', r, w, M['cast'], x=x, y=y, z=z, axis=axis, ry=ry, rx=rx, seg=48, cap=False)
    cyl(name + '_face', r * 0.97, 0.02, M['cast'], x=x, y=y + (w / 2 - 0.03 if axis == 'y' else 0), z=z, axis=axis, ry=ry, rx=rx, seg=48)
    cyl(name + '_hub', r * 0.22, 0.04, M['steel'], x=x, y=y + (w / 2 - 0.01 if axis == 'y' else 0), z=z, axis=axis, ry=ry, rx=rx, seg=24)


def tool_chest(M, paint):
    """A roller cabinet with a top chest: drawers with full-width chrome pulls, casters."""
    w, d = 1.06, 0.48
    box('tc_body', w, 0.86, d, paint, y=0.15 + 0.43, bevel=0.012)
    rows = [0.07, 0.07, 0.1, 0.1, 0.14, 0.18, 0.2]
    yy = 1.0
    for h in rows:
        yy -= h
        box('tc_drawer', w - 0.05, h - 0.012, 0.016, paint, y=yy + h / 2, z=d / 2 + 0.006, bevel=0.004)
        box('tc_pull', w - 0.2, 0.016, 0.026, M['chrome'], y=yy + h - 0.025, z=d / 2 + 0.022, bevel=0.005)
    box('tc_top_mat', w + 0.02, 0.024, d + 0.02, M['rubber'], y=1.025, bevel=0.006)
    with at(0, 1.04, -0.03):
        box('tc_chest', w - 0.04, 0.4, d - 0.08, paint, y=0.2, bevel=0.012)
        for k, h in enumerate((0.06, 0.06, 0.08, 0.1)):
            y0 = 0.03 + sum((0.06, 0.06, 0.08, 0.1)[:k])
            box('tc_cdrawer', w - 0.1, h - 0.01, 0.014, paint, y=y0 + h / 2, z=(d - 0.08) / 2 + 0.005, bevel=0.003)
            box('tc_cpull', w - 0.26, 0.012, 0.02, M['chrome'], y=y0 + h - 0.02, z=(d - 0.08) / 2 + 0.018, bevel=0.004)
        box('tc_lid', w - 0.02, 0.07, d - 0.06, paint, y=0.43, bevel=0.015)
        box('tc_lid_pull', 0.32, 0.02, 0.03, M['chrome'], y=0.4, z=(d - 0.06) / 2 + 0.01, bevel=0.006)
    for s in (-1, 1):
        box('tc_side_handle', 0.025, 0.025, 0.32, M['chrome'], x=s * (w / 2 + 0.035), y=0.92, bevel=0.008)
        for sz in (-1, 1):
            box('tc_side_bracket', 0.04, 0.03, 0.02, M['chrome'], x=s * (w / 2 + 0.018), y=0.92, z=sz * 0.15)
    for (cx, cz) in ((-0.44, -0.17), (0.44, -0.17), (-0.44, 0.17), (0.44, 0.17)):
        box('tc_caster_plate', 0.08, 0.012, 0.08, M['steel_light'], x=cx, y=0.144)
        box('tc_caster_fork', 0.05, 0.06, 0.03, M['steel_light'], x=cx, y=0.11, z=cz * 0 + 0)
        cyl('tc_caster', 0.055, 0.035, M['rubber'], x=cx, y=0.058, z=cz, axis='x', seg=20, bevel=0.006)


def workbench(M, kit=True):
    """A steel workbench with a hardwood top, a drawer pedestal and a low shelf. Faces +z."""
    box('wb_top', 2.3, 0.06, 0.8, M['wood'], y=0.93, bevel=0.006)
    box('wb_apron', 2.3, 0.08, 0.025, M['steel'], y=0.86, z=0.39)
    for x in (-1.1, 1.1):
        for zz in (-0.34, 0.34):
            box('wb_leg', 0.05, 0.86, 0.05, M['steel'], x=x, y=0.43, z=zz)
            box('wb_foot', 0.09, 0.012, 0.09, M['steel'], x=x, y=0.006, z=zz)
    box('wb_shelf', 2.2, 0.025, 0.7, M['galv'], y=0.17)
    box('wb_ped', 0.5, 0.62, 0.7, M['steel'], x=0.82, y=0.58)
    for k, y in enumerate((0.79, 0.6, 0.4)):
        box('wb_drawer', 0.46, 0.17, 0.014, M['steel'], x=0.82, y=y - 0.05, z=0.356, bevel=0.003)
        box('wb_pull', 0.28, 0.014, 0.022, M['chrome'], x=0.82, y=y - 0.0, z=0.37, bevel=0.005)
    if not kit:
        return
    # On the bench: a red toolbox, a parts tray, a can of brake cleaner.
    with at(-0.7, 0.96, -0.15):
        box('wb_toolbox', 0.5, 0.2, 0.24, M['red'], y=0.1, bevel=0.01)
        box('wb_toolbox_lid', 0.51, 0.03, 0.25, M['red'], y=0.21, bevel=0.008)
        box('wb_toolbox_handle', 0.22, 0.02, 0.03, M['plastic'], y=0.25, bevel=0.008)
    box('wb_tray', 0.36, 0.035, 0.26, M['galv'], x=0.25, y=0.98, z=0.08, bevel=0.004)
    cyl('wb_can', 0.033, 0.2, M['red'], x=0.6, y=1.06, z=-0.2, seg=20)
    cyl('wb_can_cap', 0.022, 0.03, M['white'], x=0.6, y=1.175, z=-0.2, seg=16)


def spanner(name, length, M, x, y, z):
    """A combination spanner hung from the pegboard, open end up."""
    hw = 0.011 + length * 0.02
    head = hw * 1.9
    pts = []
    L2 = length / 2
    # Shank, then a ring at the bottom and an open jaw at the top, as an outline.
    pts += [(-hw / 2, -L2 + head), (hw / 2, -L2 + head)]
    for k in range(13):
        a = -PI / 2 + PI * 2 * k / 12
        pts.append((head * 0.55 * math.cos(a) * (1 if k else 1), -L2 + head * 0.55 + head * 0.55 * math.sin(a)))
    pts = [(-hw / 2, L2 - head), (-head * 0.6, L2 - head * 0.3), (-head * 0.25, L2), (-head * 0.18, L2 - head * 0.35),
           (head * 0.18, L2 - head * 0.35), (head * 0.25, L2), (head * 0.6, L2 - head * 0.3), (hw / 2, L2 - head),
           (hw / 2, -L2 + head), (head * 0.55, -L2 + head * 0.55), (0, -L2), (-head * 0.55, -L2 + head * 0.55), (-hw / 2, -L2 + head)]
    return extrude(name, pts, 0.006, M['chrome'], x=x, y=y, z=z)


def pegboard_wall(M):
    """The pegboard over the benches, and what hangs on it."""
    with at(-3.55, 1.85, -6.97):
        box('pegboard', 4.4, 1.2, 0.02, M['pegboard'], bevel=0.003)
        box('peg_trim', 4.5, 0.05, 0.05, M['steel'], y=0.62)
        box('peg_trim', 4.5, 0.05, 0.05, M['steel'], y=-0.62)
        # Spanners, smallest to largest.
        for i in range(10):
            ln = 0.16 + i * 0.022
            spanner('spanner', ln, M, -1.95 + i * 0.075, 0.42 - ln / 2, 0.02)
        for i in range(10):
            box('peg', 0.004, 0.004, 0.03, M['chrome'], x=-1.95 + i * 0.075, y=0.45, z=0.02)
        # Screwdrivers: coloured handles, shafts down.
        for i, col in enumerate(('red', 'yellow', 'red', 'blue', 'yellow', 'red')):
            cyl('sd_shaft', 0.0035, 0.16, M['chrome'], x=-1.0 + i * 0.06, y=0.25, z=0.03, seg=8)
            cyl('sd_handle', 0.012, 0.1, M[col], x=-1.0 + i * 0.06, y=0.38, z=0.03, seg=12, bevel=0.003)
        # A hammer, a mallet, pliers.
        box('hammer_handle', 0.025, 0.32, 0.018, M['wood'], x=-0.45, y=0.2, z=0.03, bevel=0.006)
        box('hammer_head', 0.12, 0.035, 0.035, M['steel'], x=-0.45, y=0.38, z=0.035, bevel=0.006)
        cyl('mallet_head', 0.035, 0.12, M['rubber'], x=-0.25, y=0.38, z=0.04, axis='x', seg=16)
        box('mallet_handle', 0.022, 0.3, 0.018, M['wood'], x=-0.25, y=0.2, z=0.03, bevel=0.006)
        for i in range(4):
            px = 0.0 + i * 0.09
            strut('plier', (px - 0.012, 0.05, 0.03), (px - 0.003, 0.3, 0.03), 0.012, 0.01, M['steel'])
            strut('plier', (px + 0.012, 0.05, 0.03), (px + 0.003, 0.3, 0.03), 0.012, 0.01, M['steel'])
            strut('plier_grip', (px - 0.014, 0.05, 0.032), (px - 0.008, 0.18, 0.032), 0.016, 0.014, M['red' if i % 2 else 'blue'])
            strut('plier_grip', (px + 0.014, 0.05, 0.032), (px + 0.008, 0.18, 0.032), 0.016, 0.014, M['red' if i % 2 else 'blue'])
        # A torque wrench and a breaker bar, long, across the lower board.
        cyl('torque_wrench', 0.012, 0.6, M['chrome'], x=0.75, y=-0.3, z=0.03, axis='x', seg=12)
        cyl('torque_grip', 0.016, 0.14, M['rubber'], x=1.0, y=-0.3, z=0.03, axis='x', seg=12)
        cyl('breaker_bar', 0.01, 0.55, M['chrome'], x=0.75, y=-0.42, z=0.03, axis='x', seg=12)
        # A coil of yellow air hose on a hook, and a socket rail.
        torus('air_hose', 0.17, 0.014, M['yellow'], x=1.7, y=-0.15, z=0.04, axis='z', seg=36, seg2=8)
        torus('air_hose', 0.15, 0.014, M['yellow'], x=1.72, y=-0.17, z=0.07, axis='z', seg=36, seg2=8)
        box('socket_rail', 0.6, 0.02, 0.025, M['black_paint'], x=-1.4, y=-0.25, z=0.03, bevel=0.005)
        for i in range(12):
            cyl('socket', 0.009 + i * 0.0012, 0.035 + i * 0.002, M['chrome'], x=-1.66 + i * 0.047, y=-0.22, z=0.045, seg=12)
        # A shop light and a multimeter.
        box('multimeter', 0.09, 0.17, 0.04, M['yellow'], x=-0.7, y=-0.25, z=0.04, bevel=0.012)
        box('multimeter_face', 0.07, 0.07, 0.006, M['plastic'], x=-0.7, y=-0.21, z=0.062, bevel=0.003)


def shelf(M, seed=0):
    """Steel pallet racking with stock: boxes, oil, a head waiting for its engine. Faces +z."""
    for x in (-1.5, 1.5):
        for zz in (-0.27, 0.27):
            box('rk_upright', 0.07, 2.4, 0.06, M['blue'], x=x, y=1.2, z=zz, bevel=0.004)
        for k in range(4):
            strut('rk_brace', (x, 0.2 + k * 0.55, -0.26), (x, 0.75 + k * 0.55, 0.26), 0.025, 0.02, M['blue'])
    cols = ['card', 'card', 'card_dark', 'card', 'white']
    for r in range(4):
        sy = 0.12 + r * 0.66
        box('rk_deck', 3.0, 0.025, 0.56, M['galv'], y=sy, bevel=0.003)
        for zz in (-0.29, 0.29):
            box('rk_beam', 3.06, 0.08, 0.04, M['orange'], y=sy - 0.02, z=zz, bevel=0.005)
        x = -1.38
        for i in range(6):
            k = (seed + r * 3 + i * 7) % 11
            if x > 1.15:
                break
            if k == 4 and r == 1:
                box('rk_pallet', 0.62, 0.02, 0.3, M['card'], x=x + 0.31, y=sy + 0.025)
                box('rk_head', 0.58, 0.13, 0.24, M['cast'], x=x + 0.31, y=sy + 0.1, bevel=0.008)
                for c in range(4):
                    cyl('rk_port', 0.022, 0.02, M['steel'], x=x + 0.1 + c * 0.14, y=sy + 0.1, z=0.125, axis='z', seg=12)
                x += 0.72
                continue
            if k in (2, 7):
                # A case of oil: bottles in a row.
                for b in range(4):
                    bx = x + 0.06 + b * 0.09
                    col = ('oil_blue', 'oil_green', 'oil_black')[(seed + r + i) % 3]
                    box('rk_bottle', 0.08, 0.22, 0.12, M[col], x=bx, y=sy + 0.125, bevel=0.015)
                    cyl('rk_bottle_cap', 0.018, 0.03, M['white'] if col != 'oil_black' else M['red'], x=bx, y=sy + 0.25, seg=12)
                x += 0.42
                continue
            if k == 9:
                torus('rk_hose', 0.14, 0.03, M['rubber'], x=x + 0.17, y=sy + 0.045, axis='y', seg=32, seg2=8)
                x += 0.4
                continue
            bw = 0.3 + (k % 4) * 0.08
            bh = 0.2 if r == 3 else 0.18 + (k % 3) * 0.09
            bd = 0.38 + (k % 2) * 0.08
            box('rk_box', bw, bh, bd, M[cols[k % len(cols)]], x=x + bw / 2, y=sy + 0.013 + bh / 2, bevel=0.008)
            box('rk_tape', bw + 0.002, 0.004, 0.05, M['card_dark'], x=x + bw / 2, y=sy + 0.013 + bh + 0.001)
            x += bw + 0.05


def drum(M, paint, x, z, ry=0.0):
    """A steel 205-litre drum: rolled hoops, the bung on top."""
    with at(x, 0, z, ry=ry):
        prof = [(0.0, 0.0), (0.285, 0.0), (0.295, 0.015), (0.295, 0.2), (0.305, 0.21), (0.295, 0.22), (0.295, 0.65), (0.305, 0.66),
                (0.295, 0.67), (0.295, 0.875), (0.285, 0.89), (0.27, 0.885), (0.0, 0.885)]
        lathe('drum', prof, paint, seg=48)
        cyl('drum_bung', 0.035, 0.012, M['galv'], x=0.18, y=0.89, seg=12)
        cyl('drum_bung', 0.02, 0.012, M['galv'], x=-0.18, y=0.89, seg=12)


def compressor(M):
    """A 200-litre compressor: a tank on its side, the motor and twin pump on top, its belt guard."""
    prof = [(0.0, -0.58)]
    for k in range(9):
        a = PI / 2 * (1 - k / 8)
        prof.append((0.3 * math.cos(a), -0.48 - 0.1 * math.sin(a)))
    for k in range(9):
        a = PI / 2 * (k / 8)
        prof.append((0.3 * math.cos(a), 0.48 + 0.1 * math.sin(a)))
    prof.append((0.0, 0.58))
    lathe('cp_tank', prof, M['black_paint'], seg=48, y=0.42, axis='x')
    for s in (-1, 1):
        box('cp_foot', 0.06, 0.14, 0.5, M['steel'], x=s * 0.38, y=0.07)
        cyl('cp_wheel', 0.08, 0.05, M['rubber'], x=s * 0.38, y=0.08, z=0.3, axis='x', seg=20) if s > 0 else None
    box('cp_plate', 0.7, 0.02, 0.42, M['steel'], y=0.73)
    cyl('cp_motor', 0.12, 0.3, M['black_paint'], x=-0.15, y=0.86, axis='x', seg=24, bevel=0.01)
    for i in range(6):
        cyl('cp_fin', 0.13, 0.008, M['black_paint'], x=-0.26 + i * 0.045, y=0.86, axis='x', seg=24)
    box('cp_pump', 0.2, 0.18, 0.22, M['cast'], x=0.18, y=0.84, bevel=0.01)
    for s in (-1, 1):
        cyl('cp_head', 0.06, 0.08, M['cast'], x=0.18, y=0.97, z=s * 0.06, seg=16)
    box('cp_guard', 0.5, 0.2, 0.03, M['black_paint'], y=0.86, z=-0.2, bevel=0.02)
    cyl('cp_gauge', 0.04, 0.02, M['white'], x=0.4, y=0.82, z=0.12, axis='z', seg=24)
    cyl('cp_gauge_rim', 0.045, 0.012, M['chrome'], x=0.4, y=0.82, z=0.115, axis='z', seg=24)


def extinguisher(M):
    prof = [(0.0, 0.0), (0.08, 0.0), (0.085, 0.01), (0.085, 0.44)]
    for k in range(6):
        a = PI / 2 * (k / 5)
        prof.append((0.085 * math.cos(a) + 0.0, 0.44 + 0.05 * math.sin(a)))
    prof += [(0.02, 0.5), (0.0, 0.5)]
    lathe('ext_body', prof, M['red'], seg=32)
    cyl('ext_valve', 0.018, 0.06, M['chrome'], y=0.53, seg=12)
    box('ext_lever', 0.12, 0.015, 0.03, M['black_paint'], x=0.03, y=0.57, bevel=0.004)
    tube('ext_hose', [(0.02, 0.53, 0), (0.08, 0.52, 0.02), (0.11, 0.4, 0.04), (0.1, 0.2, 0.04)], 0.008, M['rubber'])
    box('ext_bracket', 0.1, 0.06, 0.03, M['steel'], y=0.35, z=-0.09)
    box('ext_sign', 0.2, 0.2, 0.005, M['red'], y=0.85, z=-0.09)
    box('ext_sign_mark', 0.1, 0.1, 0.006, M['white'], y=0.85, z=-0.087)


def clock(M):
    cyl('clock_face', 0.28, 0.02, M['white'], axis='z', seg=48)
    torus('clock_rim', 0.29, 0.02, M['black_paint'], axis='z', seg=48, seg2=10)
    for k in range(12):
        a = 2 * PI * k / 12
        box('clock_mark', 0.012, 0.04 if k % 3 else 0.06, 0.004, M['black_paint'], x=0.24 * math.sin(a), y=0.24 * math.cos(a), z=0.012, rz=-a)
    box('clock_hand_h', 0.014, 0.15, 0.004, M['black_paint'], x=0.03, y=0.06, z=0.016, rz=-0.5)
    box('clock_hand_m', 0.01, 0.22, 0.004, M['black_paint'], x=-0.06, y=0.08, z=0.02, rz=0.7)


def floor_jack(M):
    """A low-profile trolley jack: red chassis, long handle, steel wheels."""
    box('fj_chassis', 0.34, 0.12, 0.85, M['black_paint'], y=0.1, bevel=0.012)
    box('fj_arm', 0.1, 0.08, 0.5, M['black_paint'], y=0.2, z=-0.28, rx=-0.18, bevel=0.01)
    cyl('fj_saddle', 0.075, 0.035, M['steel_light'], y=0.27, z=-0.53, seg=24)
    strut('fj_handle', (0, 0.18, 0.4), (0, 1.0, 1.05), 0.032, 0.032, M['steel'], round_=True)
    cyl('fj_grip', 0.02, 0.18, M['rubber'], x=0, y=0.97, z=1.02, rx=-0.9, seg=12)
    for (wx, wz) in ((-0.18, 0.33), (0.18, 0.33)):
        cyl('fj_wheel', 0.055, 0.04, M['steel'], x=wx, y=0.055, z=wz, axis='x', seg=20)
    for (wx, wz) in ((-0.13, -0.38), (0.13, -0.38)):
        cyl('fj_front_wheel', 0.04, 0.035, M['steel'], x=wx, y=0.04, z=wz, axis='x', seg=20)


def axle_stand(M):
    """A ratchet axle stand: four legs, the column, the saddle."""
    for k in range(4):
        a = PI / 4 + k * PI / 2
        strut('as_leg', (0.2 * math.cos(a), 0.0, 0.2 * math.sin(a)), (0.04 * math.cos(a), 0.38, 0.04 * math.sin(a)), 0.035, 0.035, M['black_paint'])
    cyl('as_column', 0.045, 0.1, M['black_paint'], y=0.38, seg=16)
    box('as_ratchet', 0.025, 0.06, 0.02, M['steel'], x=0.05, y=0.4)
    cyl('as_post', 0.025, 0.25, M['steel_light'], y=0.52, seg=12)
    box('as_saddle', 0.12, 0.03, 0.06, M['steel'], y=0.66, bevel=0.006)


def creeper(M):
    box('cr_board', 0.48, 0.04, 1.05, M['plastic'], y=0.1, bevel=0.015)
    box('cr_pad', 0.42, 0.04, 0.3, M['black_paint'], y=0.135, z=-0.36, bevel=0.015)
    for (cx, cz) in ((-0.2, 0.45), (0.2, 0.45), (-0.2, -0.45), (0.2, -0.45), (-0.2, 0), (0.2, 0)):
        cyl('cr_caster', 0.035, 0.03, M['rubber'], x=cx, y=0.04, z=cz, axis='x', seg=16)


def engine_hoist(M):
    """A folding engine crane: legs, mast, boom, the ram, the chain and hook."""
    Y = M['yellow']
    for s in (-1, 1):
        box('eh_leg', 0.1, 0.09, 1.45, Y, x=s * 0.35, y=0.08, z=0.42, bevel=0.008)
        cyl('eh_leg_wheel', 0.045, 0.04, M['rubber'], x=s * 0.35, y=0.04, z=1.1, axis='x', seg=16)
    box('eh_base', 0.82, 0.09, 0.12, Y, y=0.08, z=-0.3, bevel=0.008)
    box('eh_mast', 0.12, 1.85, 0.12, Y, y=1.0, z=-0.3, bevel=0.008)
    box('eh_boom', 0.1, 0.12, 1.6, Y, y=1.95, z=0.35, rx=0.35, bevel=0.008)
    strut('eh_ram', (0, 0.9, -0.22), (0, 1.7, 0.15), 0.07, 0.07, M['black_paint'], round_=True)
    strut('eh_ram_rod', (0, 1.6, 0.1), (0, 1.86, 0.25), 0.03, 0.03, M['chrome'], round_=True)
    cyl('eh_chain', 0.008, 0.5, M['steel'], y=1.5, z=1.05, seg=6)
    box('eh_hook', 0.05, 0.1, 0.03, M['steel'], y=1.22, z=1.05, bevel=0.008)


def parts_cart(M):
    """A two-shelf parts cart by the run stand, with pistons and a timing set on it."""
    for y in (0.42, 0.82):
        box('pc_shelf', 0.8, 0.03, 0.5, M['galv'], y=y, bevel=0.004)
        for zz in (-0.25, 0.25):
            box('pc_lip', 0.8, 0.05, 0.015, M['galv'], y=y + 0.03, z=zz)
    for (cx, cz) in ((-0.37, -0.22), (0.37, -0.22), (-0.37, 0.22), (0.37, 0.22)):
        box('pc_post', 0.03, 0.82, 0.03, M['steel'], x=cx, y=0.47, z=cz)
        cyl('pc_caster', 0.04, 0.03, M['rubber'], x=cx, y=0.04, z=cz, axis='x', seg=16)
    for i in range(4):
        px = -0.28 + i * 0.11
        cyl('pc_piston', 0.045, 0.06, M['alu'], x=px, y=0.88, z=-0.08, seg=24)
        box('pc_rod', 0.022, 0.13, 0.018, M['steel_light'], x=px, y=0.93, z=0.05, bevel=0.004)
    box('pc_box', 0.2, 0.05, 0.16, M['card'], x=0.26, y=0.86, z=-0.05, bevel=0.005)
    torus('pc_chain', 0.07, 0.006, M['steel'], x=0.26, y=0.9, z=0.12, axis='y', seg=32, seg2=6)


def tyre_stack(M, n, x, z):
    with at(x, 0, z):
        for i in range(n):
            tyre('ts_tyre', 0.33, 0.235, M, y=0.12 + i * 0.235)


def tyre_rack(M):
    """A steel rack of tyres along the left wall, three tiers, stood on their treads."""
    L = 2.5
    with at(-7.5, 0, -2.6):
        for z in (-L / 2, 0, L / 2):
            for x in (-.26, .26):
                box('tr_post', .05, 2.35, .05, M['blue'], x=x, y=1.175, z=z, bevel=.004)
            for k in range(3):
                strut('tr_brace', (-.24, .25 + k * .72, z), (.24, .85 + k * .72, z), .022, .02, M['blue'])
        for t in range(3):
            y = .2 + t * .76
            for x in (-.17, .17):
                box('tr_beam', .045, .07, L + .06, M['orange'], x=x, y=y, bevel=.004)
            for i in range(9):
                tyre('tr_tyre', .325, .225, M, y=y + .31, z=-L / 2 + .17 + i * .27, axis='z')


def loose_wheel(M, x, z, ry=0.0):
    """A wheel and tyre lying flat on the floor."""
    with at(x, 0.115, z, ry=ry):
        tyre('lw_tyre', 0.33, 0.225, M, rim=True)


def shop_floor_kit(M):
    """Everything shopDetail.js dresses the shop with, at its places."""
    with group('dress'):
        for x, kit in ((-4.7, True), (-2.4, False)):
            with at(x, 0, -6.4):
                workbench(M, kit)
        photo_props()
        pegboard_wall(M)
        with at(-5.6, 0.96, -6.3):
            box('vice_body', 0.12, 0.08, 0.18, M['blue'], y=0.04, bevel=0.01)
            box('vice_jaw', 0.2, 0.14, 0.12, M['blue'], y=0.15, z=-0.04, bevel=0.01)
            box('vice_jaw2', 0.2, 0.12, 0.06, M['blue'], y=0.14, z=0.08, bevel=0.01)
            cyl('vice_screw', 0.012, 0.3, M['chrome'], y=0.12, z=0.2, axis='x', seg=12)
        with at(6.4, 0, -6.6):
            shelf(M, 4)
        drum(M, M['steel'], 7.4, -4.8)
        drum(M, M['blue'], 6.8, -4.35, 0.6)
        with at(7.3, 0, -3.3, ry=PI / 2):
            compressor(M)
        with at(5.2, 0.9, -6.92):
            extinguisher(M)
        tyre_rack(M)
        with at(-7.4, 0, 4.4, ry=PI / 2):
            tool_chest(M, M['black_paint'])
        with at(-7.4, 0, 2.6, ry=PI / 2):
            tool_chest(M, M['graphite'] if 'graphite' in M else M['black_paint'])
        with at(-7.95, 3.6, 3.8, ry=PI / 2):
            clock(M)
        with at(6.9, 0, 0.9, ry=-0.3):
            floor_jack(M)
        for (x, z) in ((2.3, 0.6), (2.3, -3.9)):
            with at(x, 0, z):
                axle_stand(M)
        with at(3.7, 0, 0.1, ry=1.2):
            creeper(M)
        with at(7.5, 0, 6.0, ry=-PI / 2):
            shelf(M, 7)
        loose_wheel(M, 6.9, -4.6 + 0.0, 0)
        loose_wheel(M, 6.4, 2.0, 0.4)
        with at(6.3, 0, 3.4, ry=-PI / 2):
            engine_hoist(M)
        # Right of the run stand: on the left it stood in front of the car on the dyno.
        with at(4.3, 0, 3.0, ry=-0.35):
            parts_cart(M)
        # An air line along the left wall to a reel, as every shop has.
        box('air_pipe', 0.03, 0.03, 12.0, M['galv'], x=-7.94, y=2.6, z=0.0, bevel=0)
        with at(-7.9, 2.0, -0.6, ry=PI / 2):
            cyl('reel_drum', 0.2, 0.12, M['black_paint'], axis='z', seg=32)
            torus('reel_hose', 0.15, 0.03, M['rubber'], axis='z', seg=32, seg2=8, z=0.0)
            box('reel_bracket', 0.3, 0.4, 0.03, M['steel'], z=-0.08)
        # Power: a conduit and outlets along the dado's top.
        for s in (-1, 1):
            box('conduit', 0.04, 0.03, 13.6, M['galv'], x=s * 7.97, y=1.35, z=0, bevel=0)
            for zz in (-5.0, -1.0, 2.5, 5.5):
                box('outlet', 0.06, 0.14, 0.1, M['white'], x=s * 7.96, y=1.45, z=zz, bevel=0.008)


def photo_props():
    """Photographed props from Poly Haven (CC0): what a working shop has lying about."""
    top = 0.96  # the benches' tops
    # The second bench: a drill press, a chest of small tools, hand tools laid out.
    prop('drill_press_01', -3.15, top, -6.6, ry=0.15, tex=1024)
    prop('metal_tool_chest', -1.75, top, -6.62, ry=-0.05, tex=1024)
    prop('combination_wrench', -2.55, top + 0.01, -6.2, ry=1.3, tex=512)
    prop('tongue_groove_pliers', -2.35, top + 0.006, -6.15, ry=0.4, tex=512)
    prop('ratchet_wrench', -2.75, top + 0.02, -6.18, rx=-PI / 2, rz=0.4, tex=512)
    prop('screwdriver', -2.2, top + 0.015, -6.25, rx=-PI / 2, rz=-0.9, tex=256)
    prop('measuring_tape_01', -2.05, top, -6.35, ry=0.7, tex=256)
    # The first bench: what is used every day, by the vice.
    prop('oil_tin', -4.25, top, -6.62, ry=0.3, tex=512)
    prop('lubricant_spray', -4.05, top, -6.55, tex=512)
    prop('cleaner_tin_01', -3.92, top, -6.66, tex=256)
    prop('multi_cleaner_5_litre', -3.75, top, -6.62, ry=-0.2, tex=512)
    # Floor, left wall: the welding cart and its bottle, a tyre inflator by the tyres.
    # A customer's car waiting under its cover, front left.
    # Back wall right: fuel cans by the racking, crates by the drums.
    prop('metal_jerrycan', 4.95, 0, -6.5, ry=0.1, tex=512)
    prop('plastic_crate_01', 7.5, 0, -5.65, ry=PI / 2, tex=512)
    prop('plastic_crate_01', 7.5, 0.26, -5.65, ry=PI / 2 + 0.1, tex=512)
    # Right wall: the tool cart by the hoist, a sack truck, boxes come in.
    prop('hand_truck', 7.6, 0, 4.4, ry=-PI / 2, tex=512)
    prop('cardboard_box_01', 7.55, 0, 5.15, ry=0.2, tex=512, finish='matte')
    prop('cardboard_box_01', 7.5, 0.34, 5.1, ry=-0.15, tex=512, finish='matte')


def proxies(M):
    """Stand-ins for what the game draws, so the bake carries their shadows on the floor."""
    with group('proxy'):
        # The engines on their stands, and the cars: what the game itself draws.
        box('px_bench', 0.8, 0.6, 0.55, M['proxy'], x=-2.0, y=0.95, z=0.6, bevel=0)
        box('px_stand', 0.8, 0.6, 0.6, M['proxy'], x=1.05, y=0.95, z=1.6, bevel=0)
        # The building carries on past the open front (the desk stands in it): its roof and
        # walls keep the sun off the slab out there.
        box('px_roof_front', 20.0, 0.1, 12.0, M['proxy'], x=0, y=5.3, z=13.0, bevel=0)
        for sx in (-1, 1):
            box('px_wall_front', 0.1, 5.3, 12.0, M['proxy'], x=sx * 8.4, y=2.65, z=13.0, bevel=0)


# ---------------------------------------------------------------- light

SUN_W = float(os.environ.get('SUN', 75))


def lights():
    import mathutils
    V = mathutils.Vector
    sc = bpy.context.scene

    def put(L, at, aim):
        o = bpy.data.objects.new(L.name, L)
        sc.collection.objects.link(o)
        a = V((at[0], -at[2], at[1]))
        b = V((aim[0], -aim[2], aim[1]))
        o.matrix_world = mathutils.Matrix.Translation(a) @ V((0, 0, -1)).rotation_difference(b - a).to_matrix().to_4x4()
        return o
    warm = (1.0, 0.83, 0.64)
    for (cx, cz) in BAYS:
        for sx in (-1, 1):
            L = bpy.data.lights.new('bar', 'AREA')
            L.shape = 'RECTANGLE'
            L.size, L.size_y = 0.10, BAR[1]
            L.energy = 150
            L.color = (1.0, 0.95, 0.88)
            # Louvred: the light goes down on the car, not across the room.
            L.spread = math.radians(125)
            x = cx + sx * BAR[0]
            put(L, (x, BAR_Y - 0.02, cz), (x, 0, cz))
    for (x, z), aim, beam, watts in SPOTS:
        L = bpy.data.lights.new('spot', 'SPOT')
        L.energy = watts * 1.0
        L.color = warm
        L.spot_size = math.radians(beam)
        L.spot_blend = 0.75
        L.shadow_soft_size = 0.045
        p = V((x, 4.3, z))
        put(L, tuple(p + (V(aim) - p).normalized() * 0.12), aim)
    for z in (-2.5, 3.0):
        L = bpy.data.lights.new('fill', 'AREA')
        L.shape = 'RECTANGLE'
        L.size, L.size_y = 9.0, 4.0
        L.energy = 45
        L.color = (0.93, 0.96, 1.0)
        put(L, (0, 4.6, z), (0, 0, z))
        # And a little up at the roof, or its steel is lost in the dark.
        L = bpy.data.lights.new('uplight', 'AREA')
        L.shape = 'RECTANGLE'
        L.size, L.size_y = 10.0, 3.0
        L.energy = 30
        L.color = (0.95, 0.96, 1.0)
        put(L, (0, 3.9, z), (0, 6, z))
    # The open sky through the high windows, cool against the sun.
    for (wx, y, wz, ry, w) in WINDOWS:
        n = V((math.sin(ry), 0, math.cos(ry)))
        a = V((wx, y, wz)) + n * 0.08
        L = bpy.data.lights.new('dusk', 'AREA')
        L.shape = 'RECTANGLE'
        L.size, L.size_y = w, WIN_H
        L.energy = 230
        L.color = (0.62, 0.79, 1.0)
        o = bpy.data.objects.new('dusk', L)
        sc.collection.objects.link(o)
        o.matrix_world = C @ mathutils.Matrix.Translation(a) @ mathutils.Matrix.Rotation(ry + PI, 4, 'Y')
    for (x, z, w, l) in ROOFLIGHTS:
        L = bpy.data.lights.new('rooflight', 'AREA')
        L.shape = 'RECTANGLE'
        L.size, L.size_y = w, l
        L.energy = 330
        L.color = (0.74, 0.86, 1.0)
        put(L, (x, H - 0.03, z), (x, 0, z))
    # The sun itself, low and gold, hard-edged through the glazing bars.
    L = bpy.data.lights.new('sun', 'SUN')
    L.energy = SUN_W
    L.color = (1.0, 0.70, 0.40)
    L.angle = math.radians(0.9)
    put(L, (0, 0, 0), SUN)
    # The world: the dark beyond the open front.
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.010, 0.011, 0.014, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sc.world = w


def render_setup(samples=96):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 3
    sc.cycles.transparent_max_bounces = 4
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0


def preview_camera(name='bay'):
    """The game's own poses (shopScene.js POSES)."""
    import mathutils
    poses = {
        'bay': ((-0.3, 1.95, 8.3), (-0.1, 1.15, -1.4), 45),
        'desk': ((0, 1.75, 7.6), (0, 1.55, -6), 50),
        'dyno': ((-1.6, 2.2, 4.4), (-4.2, 0.3, -0.8), 48),
        'stand': ((1.7, 1.75, 4.6), (1.7, 1.0, 1.7), 46),
        'corner': ((-6.5, 1.6, 5.5), (2.0, 1.2, -5.0), 60),
        'bench': ((-3.6, 1.6, -3.2), (-3.6, 1.4, -7.0), 60),
        'right': ((2.0, 1.7, 4.0), (7.5, 0.8, 1.0), 60),
        'left': ((-2.0, 1.7, -1.0), (-7.0, 0.8, 3.0), 60),
    }
    pos, look, fov = poses[name]
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'VERTICAL'
    cam.angle_y = math.radians(fov)
    o = bpy.data.objects.new('cam', cam)
    bpy.context.scene.collection.objects.link(o)
    p = C @ mathutils.Vector((*pos, 1))
    lk = C @ mathutils.Vector((*look, 1))
    p, lk = p.xyz, lk.xyz
    o.location = p
    o.rotation_euler = (lk - p).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o
    return o


def build(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import addon_utils
    addon_utils.enable('cycles')
    M = materials()
    building(M)
    portal_frames(M)
    fixtures(M)
    timber_wall(M)
    sign(M)
    windows(M)
    rooflights(M)
    stations(M)
    floor_marks(M)
    shop_floor_kit(M)
    proxies(M)
    lights()
    finish_objects()
    return M


def _blur_masked(img, mask, sigma=1.4):
    """Smooth a baked lightmap within its islands: the light is smooth, the noise is not."""
    import numpy as np
    r = int(sigma * 3)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()

    def conv(a, axis):
        out = np.zeros_like(a)
        for i, kv in enumerate(k):
            out += kv * np.roll(a, i - r, axis=axis)
        return out
    m = mask.astype(np.float32)[..., None]
    num = conv(conv(img * m, 0), 1)
    den = conv(conv(m, 0), 1)
    return np.where(den > 1e-4, num / np.maximum(den, 1e-4), img)


def _save_lightmap(img, path, mask):
    """Write a float lightmap as an 8-bit sRGB image scaled to its bright end; returns the scale."""
    import numpy as np
    from PIL import Image
    scale = float(np.percentile(img[mask], 99.7)) if mask.any() else 1.0
    v = np.clip(img / scale, 0, 1)
    v = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
    # Blender's rows run bottom up; an image file's top down.
    Image.fromarray((np.flipud(v) * 255 + 0.5).astype(np.uint8)).save(path, quality=92, method=6)
    return scale


# What is baked, a lightmap each: the room, then the stations' furniture (stations()).
BAKED = ('shell', 'over', 'dress', 'carts', 'desk', 'lift', 'dyno')


def bake_and_export(out, samples, sizes):
    import json
    import numpy as np
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    groups = {}
    for o in list(OBJS):
        groups.setdefault(o['group'], []).append(o)
    joined = {g: join_group(g, groups.get(g, [])) for g in (*BAKED, 'glow')}
    for g in BAKED:
        lightmap_uv(joined[g], *((.0008, {'sign_letters': 5.0}) if g == 'dress' else (.002,) if g in ('carts', 'desk', 'lift', 'dyno') else ()))
    for o in groups.get('proxy', []):
        o.visible_camera = False
    glow = joined['glow']
    glow.visible_diffuse = False
    glow.visible_shadow = False
    render_setup(samples)
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 16
    # Metal has no diffuse light of its own: bake every surface as if it were not metal, so the
    # lightmap holds the light falling on it; the game adds the reflections.
    saved = {}
    for m in MATS.values():
        p = m.node_tree.nodes['Principled BSDF']
        saved[m.name] = p.inputs['Metallic'].default_value
        p.inputs['Metallic'].default_value = 0.0
    # The windows, for the game's sky panes and glass (bakedShop.js).
    meta = {'lightmaps': {}, 'windows': [list(w) for w in WINDOWS], 'winH': WIN_H, 'sun': list(SUN), 'rooflights': [list(x) for x in ROOFLIGHTS]}
    for g in BAKED:
        o = joined[g]
        S = sizes[g]
        img = bpy.data.images.new(f'lm_{g}', S, S, float_buffer=True, alpha=True)
        img.generated_color = (0, 0, 0, 0)
        for m in o.data.materials:
            nt = m.node_tree
            nd = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage')
            nd.name = 'BAKE'
            nd.image = img
            nt.nodes.active = nd
        for x in sc.objects:
            x.select_set(False)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        print('baking', g, S, flush=True)
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=16, uv_layer='lm', use_clear=True)
        px = np.empty(S * S * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(S, S, 4)
        mask = px[..., 3] > 0.5
        lm = _blur_masked(px[..., :3], mask)
        f = f'shop_lm_{g}.webp'
        scale = _save_lightmap(lm, os.path.join(out, f), mask)
        meta['lightmaps'][g] = {'file': f, 'scale': scale}
    for m in MATS.values():
        nt = m.node_tree
        nd = nt.nodes.get('BAKE')
        if nd:
            nt.nodes.remove(nd)
        nt.nodes['Principled BSDF'].inputs['Metallic'].default_value = saved[m.name]
    # glTF carries a second set of texture coordinates only for a texture that uses it: each
    # group's lightmap goes in as its materials' emissive texture, on 'lm' (the game takes it
    # back out as the light map; glTF would pack an occlusion map into the roughness texture).
    # A material the groups share is copied, one per group.
    for g in BAKED:
        o = joined[g]
        im = bpy.data.images.load(os.path.join(out, meta['lightmaps'][g]['file']))
        for i, m in enumerate(o.data.materials):
            c = m.copy()
            c.name = f'{m.name}@{g}'
            nt = c.node_tree
            uv = nt.nodes.new('ShaderNodeUVMap')
            uv.uv_map = 'lm'
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = im
            nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
            pb = nt.nodes['Principled BSDF']
            nt.links.new(t.outputs['Color'], pb.inputs['Emission Color'])
            pb.inputs['Emission Strength'].default_value = 1.0
            o.data.materials[i] = c
    # The room as seen from the middle of the floor: what every shiny thing in it reflects.
    sc.cycles.use_denoising = True
    sc.cycles.samples = 24
    glow.visible_diffuse = True
    cam = bpy.data.cameras.new('pano')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    co = bpy.data.objects.new('pano', cam)
    sc.collection.objects.link(co)
    import mathutils
    # Facing +x, so the picture's middle is +x as three.js's equirectangular mapping has it.
    co.matrix_world = C @ mathutils.Matrix.Translation((0, 1.4, 0.5)) @ mathutils.Matrix.Rotation(-PI / 2, 4, 'Y')
    sc.camera = co
    sc.render.resolution_x = 2048
    sc.render.resolution_y = 1024
    sc.render.image_settings.file_format = 'HDR'
    sc.render.filepath = os.path.join(out, 'shop_env.hdr')
    bpy.ops.render.render(write_still=True)
    # The model: the three baked groups and the lights' glowing faces, nothing else.
    for x in sc.objects:
        x.select_set(False)
    for g in (*BAKED, 'glow'):
        joined[g].select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'shop_raw.glb'), export_format='GLB', use_selection=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT',
                              export_image_format='AUTO', export_yup=True, export_lights=False, export_cameras=False,
                              export_extras=False)
    with open(os.path.join(out, 'shop.json'), 'w') as fh:
        json.dump(meta, fh, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='out')
    ap.add_argument('--preview', default=None, help='render the bay view to this png and stop')
    ap.add_argument('--pose', default='bay')
    ap.add_argument('--samples', type=int, default=64)
    ap.add_argument('--res', type=int, default=960)
    ap.add_argument('--bake', action='store_true')
    ap.add_argument('--lm', type=int, default=2048)
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
    build(a)
    if a.bake:
        bake_and_export(a.out, a.samples, {g: a.lm if g in ('shell', 'dress') else a.lm // 2 for g in BAKED})
        return
    if a.preview:
        render_setup(a.samples)
        sc = bpy.context.scene
        for o in OBJS:
            if o.get('group') == 'proxy':
                o.visible_camera = False
            if o.get('group') == 'glow':
                # As in the bake: a light's face is seen, never lit by or in the way of light.
                o.visible_diffuse = False
                o.visible_shadow = False
        sc.render.resolution_x = a.res
        sc.render.resolution_y = int(a.res * 860 / 1400)
        for pose in a.pose.split(','):
            preview_camera(pose)
            sc.render.filepath = a.preview.replace('.png', f'_{pose}.png')
            bpy.ops.render.render(write_still=True)
        return


if __name__ == '__main__':
    main()
