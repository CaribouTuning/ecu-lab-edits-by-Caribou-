"""
The shop, modelled and lit in Blender, then baked and exported for the game.

    SHOP_TEX=<dir of Poly Haven 1k textures> python scripts/blender/shop.py --out <dir> [--preview png] [--bake]

It needs the `bpy` module (pip install bpy==4.2.0, Python 3.11) and these CC0 texture sets
from polyhaven.com at 1k (each as <set>_diff.jpg, <set>_rough.jpg, <set>_nor.jpg):
smooth_concrete_floor, concrete_block_wall_02, box_profile_metal_sheet, painted_metal_shutter,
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
                     mat, pattern_material, plane, prop, strut, torus, tube, C)

PI = math.pi


def srgb(h):
    """A hex colour as linear RGB."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# ---------------------------------------------------------------- the palette of materials

def materials():
    M = {}
    M['floor'] = mat('floor_epoxy', tex='smooth_concrete_floor', tile=3.2, rough=0.12, tint=(0.05, 0.053, 0.058), contrast=0.16, nstr=0.12, finish='floor')
    # The dado: concrete block painted the shop's charcoal, its joints showing through the paint
    # (440 x 215 mm blocks, half-bonded).
    def blocks(x, y):
        import numpy as np
        row = np.floor(y * 4)
        bx = (x * 2 + 0.5 * (row % 2)) % 1
        by = (y * 4) % 1
        joint = (bx < 0.022) | (by < 0.045)
        v = np.where(joint, 0.07, 0.115) * (0.96 + 0.08 * np.sin(x * 61.0 + y * 17.0) * np.sin(y * 43.0))
        return v, v * 1.03, v * 1.1
    M['block'] = pattern_material('wall_block', 512, blocks, tile=0.88, rough=0.7, finish='matte')
    M['sheet'] = mat('wall_sheet', tex='box_profile_metal_sheet', tile=2.2, rough=0.55, tint=(0.062, 0.067, 0.076), contrast=0.6, finish='satin')
    M['brick'] = mat('wall_brick', tex='red_brick', tile=2.0, rough=0.75, tint=(0.115, 0.052, 0.036), contrast=0.9, finish='matte')
    M['skylight'] = mat('glow_skylight', color=(1, 1, 1), emit=(0.62, 0.8, 1.0), emit_str=7.0, finish='glow')
    M['neon_c'] = mat('glow_neon_c', color=(1, 1, 1), emit=(0.08, 0.75, 1.0), emit_str=14.0, finish='glow')
    M['neon_m'] = mat('glow_neon_m', color=(1, 1, 1), emit=(1.0, 0.1, 0.42), emit_str=14.0, finish='glow')
    M['ceil'] = mat('ceiling', tex='box_profile_metal_sheet', tile=2.2, rough=0.7, tint=(0.018, 0.019, 0.021), contrast=0.6, finish='matte')
    M['shutter'] = mat('door_shutter', tex='painted_metal_shutter', tile=1.6, rough=0.5, tint=(0.085, 0.09, 0.1), contrast=0.7, finish='satin')
    M['wood'] = mat('bench_top', tex='wood_table_worn', tile=1.2, rough=0.55, finish='satin')
    M['mat_rubber'] = mat('rubber_mat', tex='rubber_tiles', tile=0.8, rough=0.9, tint=(0.02, 0.02, 0.022), finish='matte')
    M['tread'] = mat('tread_plate', tex='metal_plate', tile=0.6, rough=0.35, metal=0.9, finish='metal')
    M['steel'] = mat('steel_frame', color=srgb('#2c3138'), rough=0.45, metal=0.3, finish='satin')
    M['steel_light'] = mat('steel_bright', color=srgb('#b9bec4'), rough=0.3, metal=1.0, finish='metal')
    M['chrome'] = mat('chrome', color=(0.9, 0.9, 0.9), rough=0.08, metal=1.0, finish='chrome')
    M['alu'] = mat('aluminium', color=srgb('#c9ccd0'), rough=0.35, metal=1.0, finish='metal')
    M['galv'] = mat('galvanised', color=srgb('#9aa0a6'), rough=0.5, metal=0.85, finish='metal')
    M['red'] = mat('paint_red', color=srgb('#b3201c'), rough=0.3, clearcoat=0.6, finish='gloss')
    M['black_paint'] = mat('paint_black', color=srgb('#16181b'), rough=0.32, clearcoat=0.5, finish='gloss')
    M['blue'] = mat('paint_blue', color=srgb('#1f4fa0'), rough=0.35, finish='gloss')
    M['yellow'] = mat('paint_yellow', color=srgb('#d99a12'), rough=0.35, clearcoat=0.4, finish='gloss')
    M['orange'] = mat('powder_orange', color=srgb('#d2611c'), rough=0.45, finish='satin')
    M['line'] = mat('floor_line', color=srgb('#e0641c'), rough=0.38, finish='floor')
    M['line_white'] = mat('floor_line_white', color=srgb('#d8dade'), rough=0.38, finish='floor')
    M['hazard_black'] = mat('floor_line_black', color=srgb('#18191b'), rough=0.38, finish='floor')
    M['rubber'] = mat('rubber', color=srgb('#141516'), rough=0.85, finish='matte')
    M['tyre'] = mat('tyre', color=srgb('#121314'), rough=0.78, finish='matte')
    M['plastic'] = mat('plastic_black', color=srgb('#1c1e21'), rough=0.45, finish='satin')
    M['plastic_grey'] = mat('plastic_grey', color=srgb('#5c6168'), rough=0.5, finish='satin')
    M['card'] = mat('cardboard', color=srgb('#a27a4f'), rough=0.9, finish='matte')
    M['card_dark'] = mat('cardboard_dark', color=srgb('#7d5a38'), rough=0.9, finish='matte')
    M['white'] = mat('paint_white', color=srgb('#e6e8ea'), rough=0.4, finish='satin')
    M['oil_blue'] = mat('bottle_blue', color=srgb('#244c8f'), rough=0.35, finish='gloss')
    M['oil_green'] = mat('bottle_green', color=srgb('#2f6b3a'), rough=0.35, finish='gloss')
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
    M['led'] = mat('glow_led', color=(1, 1, 1), emit=(1.0, 0.97, 0.93), emit_str=40.0, finish='glow')
    # The accent strip along the walls: a warm LED cove, the shop's one colour of light.
    M['accent'] = mat('glow_accent', color=(1, 1, 1), emit=(1.0, 0.42, 0.12), emit_str=12.0, finish='glow')
    M['window'] = mat('glow_window', color=(1, 1, 1), emit=(0.82, 0.9, 1.0), emit_str=6.0, finish='glow')
    M['proxy'] = mat('proxy', color=(0.3, 0.3, 0.3), rough=0.6, finish='matte')
    return M


# ---------------------------------------------------------------- the building

W, D, H = 16.0, 14.0, 5.0   # inside: x +-8, z +-7, the ceiling at 5 m
DOOR_X, DOOR_W, DOOR_H = 1.6, 6.5, 3.6
# The windows: centre (x, y, z), the turn that faces them in, width; all WIN_H tall.
WINDOWS = ((6.4, 3.45, -6.98, 0.0, 2.0), (-7.98, 3.45, -1.5, PI / 2, 3.0), (7.98, 3.45, -1.5, -PI / 2, 3.0))
WIN_H = 1.3
# Afternoon sun through the left wall's window, heading into the room and toward the open
# front (so it never enters through the front), three.js axes.
SUN_DIR = (0.55, -0.72, 0.36)
# The skylights down the middle of the roof: centre z, all SKY_W by SKY_D, between the frames.
SKYLIGHTS = (-5.3, -1.7, 1.85)
SKY_W, SKY_D = 3.0, 2.3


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
            # The window at z = -1.5: the plane's own +x runs along world -z on the left wall (s = -1), +z on the right.
            holes = [(-s * 1.5, WINDOWS[1][1] - wy, WINDOWS[1][4] / 2, WIN_H / 2)]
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
        # The roof sheet, open where the skylights are; each has a curb and glazing bars.
        side = (16.6 - SKY_W) / 2
        for sx in (-1, 1):
            plane('ceiling', side, 15.0, M['ceil'], x=sx * (SKY_W + side) / 2, y=H, z=0.3, facing='down')
        edges = [-7.2] + [v for c in SKYLIGHTS for v in (c - SKY_D / 2, c + SKY_D / 2)] + [7.8]
        for a, b in zip(edges[::2], edges[1::2]):
            plane('ceiling', SKY_W, b - a, M['ceil'], y=H, z=(a + b) / 2, facing='down')
        for c in SKYLIGHTS:
            for sx in (-1, 1):
                box('curb', 0.03, 0.3, SKY_D, M['white'], x=sx * SKY_W / 2, y=H + 0.13, z=c, bevel=0)
            for sz in (-1, 1):
                box('curb', SKY_W, 0.3, 0.03, M['white'], y=H + 0.13, z=c + sz * SKY_D / 2, bevel=0)
            for k in range(1, 4):
                box('glaze_bar', 0.035, 0.05, SKY_D, M['black_paint'], x=-SKY_W / 2 + k * SKY_W / 4, y=H + 0.2, z=c, bevel=0)
            for k in (-1, 1):
                box('glaze_bar', SKY_W, 0.05, 0.035, M['black_paint'], y=H + 0.2, z=c + k * SKY_D / 6, bevel=0)
    with group('glow'):
        for c in SKYLIGHTS:
            box('skylight', SKY_W, 0.01, SKY_D, M['skylight'], y=H + 0.3, z=c, bevel=0)
    with group('over'):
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


def hex_cells():
    """The honeycomb's cell centres: rows across the shop, clear of the frames' haunches."""
    R = 0.8
    out = []
    dx, dz = R * math.sqrt(3), R * 1.5
    for j in range(-3, 4):
        for i in range(-5, 6):
            x, z = i * dx + (dx / 2 if j % 2 else 0), j * dz
            # Over the two car bays: the middle of the shop has the daylight.
            if 2.3 <= abs(x) <= 6.0:
                out.append((x, z))
    return R, out


def fixtures(M):
    """A honeycomb of LED tubes hung under the frames: the light a car's paint is judged by."""
    R, cells = hex_cells()
    y = 4.5
    seen, joints = set(), set()
    for (cx, cz) in cells:
        pts = [(cx + R * math.sin(math.radians(60 * k)), cz + R * math.cos(math.radians(60 * k))) for k in range(6)]
        for k in range(6):
            a, b = pts[k], pts[(k + 1) % 6]
            ka, kb = [(round(p[0], 2), round(p[1], 2)) for p in (a, b)]
            joints.update((ka, kb))
            key = tuple(sorted((ka, kb)))
            if key in seen:
                continue
            seen.add(key)
            d = (b[0] - a[0], b[1] - a[1])
            f = .045
            a2, b2 = (a[0] + d[0] * f, y, a[1] + d[1] * f), (b[0] - d[0] * f, y, b[1] - d[1] * f)
            with group('glow'):
                strut('led', a2, b2, 0.034, 0.022, M['led'], bevel=0)
            with group('over'):
                strut('led_back', (a[0], y + .024, a[1]), (b[0], y + .024, b[1]), 0.04, 0.024, M['black_paint'], bevel=0)
    with group('over'):
        for (jx, jz) in joints:
            cyl('led_joint', 0.032, 0.045, M['black_paint'], x=jx, y=y + .012, z=jz, seg=6)
        for (cx, cz) in cells[::3]:
            cyl('led_wire', 0.004, 0.42, M['galv'], x=cx, y=y + .24, z=cz + R, seg=5)


def accent_strip(M):
    """A warm LED cove along both side walls and the back wall at the top of the dado."""
    import mathutils
    sc = bpy.context.scene
    y = 2.35
    runs = [(-7.93, -6.9, 6.9, PI / 2), (7.93, -6.9, 6.9, -PI / 2)]
    for (x, z0, z1, ry) in runs:
        with at(x, y, (z0 + z1) / 2, ry=ry):
            with group('shell'):
                box('cove', z1 - z0, 0.06, 0.08, M['steel'], y=0.04, z=0.04)
            with group('glow'):
                box('accent', z1 - z0, 0.026, 0.014, M['accent'], y=0.0, z=0.085, bevel=0)
        # The light it throws: a long thin area lamp facing into the room.
        L = bpy.data.lights.new('accent', 'AREA')
        L.shape = 'RECTANGLE'
        # Blender's axes: the run (three's z) is its -Y, so the strip's length is the lamp's Y.
        L.size = 0.03
        L.size_y = z1 - z0
        L.energy = 190
        L.color = (1.0, 0.45, 0.15)
        o = bpy.data.objects.new('accent', L)
        sc.collection.objects.link(o)
        d = mathutils.Vector((-math.copysign(1.0, x), 0.0, 0.0))
        rot = mathutils.Vector((0, 0, -1)).rotation_difference(d).to_matrix().to_4x4()
        o.matrix_world = mathutils.Matrix.Translation((x - math.copysign(0.12, x), -(z0 + z1) / 2, y - 0.02)) @ rot


def sign_halo(M):
    """The strip behind the shop's sign, washing the wall round it."""
    import mathutils
    w, h = 4.6, 1.15
    with at(-4.85, 3.35, -6.965):
        with group('glow'):
            for sy in (-1, 1):
                box('accent', w + .03, .02, .02, M['accent'], y=sy * (h / 2 + .012), bevel=0)
            for sx in (-1, 1):
                box('accent', .02, h + .03, .02, M['accent'], x=sx * (w / 2 + .012), bevel=0)
    for (dy, dx, ln, turn) in ((h / 2 + .06, 0, w, 0), (-h / 2 - .06, 0, w, 0), (0, w / 2 + .06, h, 1), (0, -w / 2 - .06, h, 1)):
        L = bpy.data.lights.new('halo', 'AREA')
        L.shape = 'RECTANGLE'
        L.size, L.size_y = (.04, ln) if turn else (ln, .04)
        L.energy = 14 * ln
        L.color = (1.0, 0.45, 0.15)
        o = bpy.data.objects.new('halo', L)
        bpy.context.scene.collection.objects.link(o)
        # Facing the wall (three's -z is Blender's +y).
        o.matrix_world = mathutils.Matrix.Translation((-4.85 + dx, 6.88, 3.35 + dy)) @ mathutils.Matrix.Rotation(PI / 2, 4, 'X')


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


def floor_marks(M):
    with group('shell'):
        # Bay lines round the dyno and the lift.
        for cx in (-4.6, 4.6):
            cz = -1.6
            for s in (-1, 1):
                box('bay_line', 0.06, 0.004, 6.2, M['line'], x=cx + s * 2.1, y=0.002, z=cz, bevel=0)
                box('bay_line', 4.26, 0.004, 0.06, M['line'], x=cx, y=0.002, z=cz + s * 3.1, bevel=0)
        # Hazard hatching across the door's threshold.
        for i in range(13):
            box('hazard', 0.24, 0.004, 0.9, M['line'] if i % 2 else M['hazard_black'], x=-1.5 + i * 0.5, y=0.002, z=-6.4, ry=0.6, bevel=0)
        # A walkway line down the middle, as a shop marks where people walk.
        for s in (-1, 1):
            box('walk_line', 0.035, 0.004, 6.4, M['line_white'], x=s * 0.75, y=0.002, z=3.2, bevel=0)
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
    prof = []
    n = 10
    for k in range(n + 1):  # outer: shoulder to shoulder over the tread
        t = -1 + 2 * k / n
        bulge = 1 - 0.06 * t ** 4
        prof.append((r * bulge - (0.02 if abs(t) > 0.85 else 0), t * w / 2))
    prof = [(rb, -w / 2 + 0.02)] + [(r * 0.86, -w / 2)] + prof + [(r * 0.86, w / 2), (rb, w / 2 - 0.02)]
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
        box('socket_rail', 0.6, 0.02, 0.025, M['red'], x=-1.4, y=-0.25, z=0.03, bevel=0.005)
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
    lathe('cp_tank', prof, M['red'], seg=48, y=0.42, axis='x')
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
    box('cp_guard', 0.5, 0.2, 0.03, M['red'], y=0.86, z=-0.2, bevel=0.02)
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
    box('fj_chassis', 0.34, 0.12, 0.85, M['red'], y=0.1, bevel=0.012)
    box('fj_arm', 0.1, 0.08, 0.5, M['red'], y=0.2, z=-0.28, rx=-0.18, bevel=0.01)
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
        strut('as_leg', (0.2 * math.cos(a), 0.0, 0.2 * math.sin(a)), (0.04 * math.cos(a), 0.38, 0.04 * math.sin(a)), 0.035, 0.035, M['red'])
    cyl('as_column', 0.045, 0.1, M['red'], y=0.38, seg=16)
    box('as_ratchet', 0.025, 0.06, 0.02, M['steel'], x=0.05, y=0.4)
    cyl('as_post', 0.025, 0.25, M['steel_light'], y=0.52, seg=12)
    box('as_saddle', 0.12, 0.03, 0.06, M['steel'], y=0.66, bevel=0.006)


def creeper(M):
    box('cr_board', 0.48, 0.04, 1.05, M['plastic'], y=0.1, bevel=0.015)
    box('cr_pad', 0.42, 0.04, 0.3, M['red'], y=0.135, z=-0.36, bevel=0.015)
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
    strut('eh_ram', (0, 0.9, -0.22), (0, 1.7, 0.15), 0.07, 0.07, M['red'], round_=True)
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


def neon(M):
    """A neon tachometer on the left wall: the arc and its marks in blue, the needle and redline in pink."""
    R = .62
    pt = lambda r, deg: (r * math.cos(math.radians(deg)), r * math.sin(math.radians(deg)), 0)
    with at(-7.86, 3.3, 1.85, ry=PI / 2):
        with group('glow'):
            tube('neon', [pt(R, a) for a in range(215, 24, -6)], .014, M['neon_c'])
            tube('neon', [pt(R, a) for a in range(18, -36, -6)], .014, M['neon_m'])
            for a in range(215, 24, -25):
                tube('neon', [pt(R - .16, a), pt(R - .06, a)], .011, M['neon_c'])
            for a in (15, -10, -35):
                tube('neon', [pt(R - .16, a), pt(R - .06, a)], .011, M['neon_m'])
            tube('neon', [pt(-.1, 40), pt(.44, 40)], .014, M['neon_m'])
            tube('neon', [pt(.06, a) for a in range(0, 361, 30)], .012, M['neon_c'])
        with group('shell'):
            for a in (200, 120, 60, -20):
                x, y, _ = pt(R, a)
                cyl('neon_post', .008, .07, M['black_paint'], x=x, y=y, z=-.04, axis='z', seg=8)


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
        neon(M)
        with at(-7.4, 0, 4.4, ry=PI / 2):
            tool_chest(M, M['black_paint'])
        with at(-7.4, 0, 2.6, ry=PI / 2):
            tool_chest(M, M['red'])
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
        with at(-3.4, 0, 1.9, ry=0.3):
            parts_cart(M)
        # An air line along the left wall to a reel, as every shop has.
        box('air_pipe', 0.03, 0.03, 12.0, M['galv'], x=-7.94, y=2.6, z=0.0, bevel=0)
        with at(-7.9, 2.0, -0.6, ry=PI / 2):
            cyl('reel_drum', 0.2, 0.12, M['red'], axis='z', seg=32)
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
    prop('portable_welding_cart', -7.15, 0, 0.75, ry=PI / 2, tex=1024)
    prop('propane_tank', -7.35, 0, 1.55, tex=512)
    prop('tire_pump', -7.0, 0, -3.75, ry=0.4, tex=512)
    # A customer's car waiting under its cover, front left.
    # Back wall right: fuel cans by the racking, crates by the drums.
    prop('metal_jerrycan', 4.95, 0, -6.5, ry=0.1, tex=512)
    prop('plastic_jerrycan', 4.6, 0, -6.45, ry=-0.3, tex=512)
    prop('plastic_crate_01', 7.5, 0, -5.65, ry=PI / 2, tex=512)
    prop('plastic_crate_01', 7.5, 0.26, -5.65, ry=PI / 2 + 0.1, tex=512)
    # Right wall: the tool cart by the hoist, a sack truck, boxes come in.
    prop('tool_cart', 7.35, 0, 2.0, ry=-PI / 2, tex=1024)
    prop('hand_truck', 7.6, 0, 4.4, ry=-PI / 2, tex=512)
    prop('cardboard_box_01', 7.55, 0, 5.15, ry=0.2, tex=512, finish='matte')
    prop('cardboard_box_01', 7.5, 0.34, 5.1, ry=-0.15, tex=512, finish='matte')


def proxies(M):
    """Stand-ins for what the game draws, so the bake carries their shadows on the floor."""
    with group('proxy'):
        # The lift's posts and overhead, at the lift (4.6, -1.6).
        for s in (-1, 1):
            box('px_post', 0.26, 3.4, 0.3, M['proxy'], x=4.6 + s * 1.62, y=1.7, z=-1.6, bevel=0)
            box('px_ext', 0.14, 0.62, 0.16, M['proxy'], x=4.6 + s * 1.62, y=3.78, z=-1.6, bevel=0)
        box('px_bar', 3.38, 0.12, 0.16, M['proxy'], x=4.6, y=4.14, z=-1.6, bevel=0)
        # The desk, the build bench and the run stand, the carts.
        box('px_desk', 1.7, 0.06, 0.8, M['proxy'], x=0, y=0.76, z=5.2, bevel=0)
        box('px_desk_ped', 0.42, 0.7, 0.6, M['proxy'], x=0.6, y=0.37, z=5.2, bevel=0)
        box('px_bench', 1.1, 0.5, 0.55, M['proxy'], x=-2.0, y=0.85, z=0.6, bevel=0)
        box('px_stand', 1.2, 0.6, 0.6, M['proxy'], x=1.05, y=0.8, z=1.6, bevel=0)
        for (x, z) in ((-0.55, 0.9), (2.45, 1.9)):
            box('px_cart', 0.6, 0.9, 0.5, M['proxy'], x=x, y=0.55, z=z, bevel=0)
        # The building carries on past the open front (the desk stands in it): its roof and
        # walls keep the sun off the slab out there.
        box('px_roof_front', 20.0, 0.1, 12.0, M['proxy'], x=0, y=5.3, z=13.0, bevel=0)
        for sx in (-1, 1):
            box('px_wall_front', 0.1, 5.3, 12.0, M['proxy'], x=sx * 8.4, y=2.65, z=13.0, bevel=0)


# ---------------------------------------------------------------- light

def lights():
    sc = bpy.context.scene
    for x in (-4.2, 0.2, 4.4):
        for z in (-3.6, 0.2, 3.4):
            L = bpy.data.lights.new('led', 'AREA')
            L.shape = 'RECTANGLE'
            L.size = 2.6
            L.size_y = 1.9
            L.energy = 90 if abs(x) < 1 else 230
            L.color = (0.96, 0.98, 1.0)
            o = bpy.data.objects.new('led', L)
            sc.collection.objects.link(o)
            o.matrix_world = C @ __import__('mathutils').Matrix.Translation((x, 4.44, z)) @ __import__('mathutils').Matrix.Rotation(-PI / 2, 4, 'X')
    # Daylight through the high windows: cool, soft, coming in.
    for (wx, y, wz, ry, w) in WINDOWS:
        # Just inside the opening: the sky's light through it.
        x, z = wx - math.copysign(0.08, wx) * (abs(wx) > 7), wz + 0.08 * (wz < -6.9)
        L = bpy.data.lights.new('day', 'AREA')
        L.shape = 'RECTANGLE'
        L.size = w
        L.size_y = WIN_H
        L.energy = 160
        L.color = (0.8, 0.88, 1.0)
        o = bpy.data.objects.new('day', L)
        sc.collection.objects.link(o)
        import mathutils
        o.matrix_world = C @ mathutils.Matrix.Translation((x, y, z)) @ mathutils.Matrix.Rotation(ry + PI, 4, 'Y')
    for c in SKYLIGHTS:
        L = bpy.data.lights.new('skyl', 'AREA')
        L.shape = 'RECTANGLE'
        L.size, L.size_y = SKY_W - .2, SKY_D - .2
        L.energy = 170
        L.color = (0.74, 0.86, 1.0)
        o = bpy.data.objects.new('skyl', L)
        sc.collection.objects.link(o)
        o.matrix_world = mathutils.Matrix.Translation((0, -c, H - .02))
    # The neon's own colour on the wall round it.
    for (dz, col) in ((-.5, (0.1, 0.7, 1.0)), (.45, (1.0, 0.12, 0.45))):
        L = bpy.data.lights.new('neon', 'POINT')
        L.energy = 26
        L.color = col
        L.shadow_soft_size = .2
        o = bpy.data.objects.new('neon', L)
        sc.collection.objects.link(o)
        o.location = (-7.6, -(1.85 + dz), 3.45)
    # The sun: in through the left window, a warm afternoon light (Cycles' W/m2).
    d3 = mathutils.Vector(SUN_DIR).normalized()
    db = mathutils.Vector((d3.x, -d3.z, d3.y))
    S = bpy.data.lights.new('sun', 'SUN')
    S.energy = 110.0
    S.angle = math.radians(0.8)
    S.color = (1.0, 0.84, 0.64)
    so = bpy.data.objects.new('sun', S)
    sc.collection.objects.link(so)
    so.matrix_world = mathutils.Vector((0, 0, -1)).rotation_difference(db).to_matrix().to_4x4()
    # The sign's lamp: warm, on the back wall left of the door.
    import mathutils
    L = bpy.data.lights.new('sign', 'SPOT')
    L.energy = 120
    L.spot_size = 1.1
    L.spot_blend = 0.6
    L.color = (1.0, 0.85, 0.65)
    L.shadow_soft_size = 0.05
    o = bpy.data.objects.new('sign', L)
    sc.collection.objects.link(o)
    d = mathutils.Vector((0, -1.5, -0.8))
    o.matrix_world = C @ mathutils.Matrix.Translation((-4.85, 4.7, -6.2)) @ mathutils.Vector((0, 0, -1)).rotation_difference(d).to_matrix().to_4x4()
    # The world: the dark outside the open front, a little sky fill.
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.015, 0.016, 0.02, 1)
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
        'bay': ((0, 4.2, 9.6), (0, 0.9, -1.4), 58),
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
    accent_strip(M)
    sign_halo(M)
    windows(M)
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


def bake_and_export(out, samples, sizes):
    import json
    import numpy as np
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    groups = {}
    for o in list(OBJS):
        groups.setdefault(o['group'], []).append(o)
    joined = {g: join_group(g, groups.get(g, [])) for g in ('shell', 'over', 'dress', 'glow')}
    for g in ('shell', 'over', 'dress'):
        lightmap_uv(joined[g])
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
    # The windows and the sun, for the game's sky panes, glass and light shafts (bakedShop.js).
    meta = {'lightmaps': {}, 'sun': list(SUN_DIR), 'windows': [list(w) for w in WINDOWS], 'winH': WIN_H, 'skylights': [[0, H, c, SKY_W, SKY_D] for c in SKYLIGHTS]}
    for g in ('shell', 'over', 'dress'):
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
    for g in ('shell', 'over', 'dress'):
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
    for g in ('shell', 'over', 'dress', 'glow'):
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
        bake_and_export(a.out, a.samples, {'shell': a.lm, 'over': a.lm // 2, 'dress': a.lm // 2})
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
