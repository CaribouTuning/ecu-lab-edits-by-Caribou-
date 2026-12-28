#!/usr/bin/env bash
# Pack shop.py's raw export for the web: meshopt geometry, the lightmaps near-lossless at full
# size (lossy WebP blotched the light across the floor), the props' photo textures at 512.
#   scripts/blender/pack_shop.sh OUT_DIR   (needs @gltf-transform/cli on PATH or via npx)
set -euo pipefail
d="$1"
gt() { npx --no-install gltf-transform "$@"; }
gt optimize "$d/shop_raw.glb" "$d/p1.glb" --compress false --texture-compress false --texture-size 2048 \
  --simplify false --join false --instance false --flatten false
# Detail finer than about half a millimetre, which the photo-scanned props are full of.
gt weld "$d/p1.glb" "$d/p1b.glb"
gt simplify "$d/p1b.glb" "$d/p1c.glb" --ratio 0 --error 0.0004
gt webp "$d/p1c.glb" "$d/p2.glb" --slots "emissiveTexture" --near-lossless
gt webp "$d/p2.glb" "$d/p3.glb" --slots "baseColorTexture" --quality 82
gt webp "$d/p3.glb" "$d/p3b.glb" --slots "{normalTexture,metallicRoughnessTexture,occlusionTexture}" --quality 70
gt resize "$d/p3b.glb" "$d/p4.glb" --width 512 --height 512 --pattern "*_1k*"
gt meshopt "$d/p4.glb" "$d/shop.glb" --level high
# The phone's copy (shopFiles.js): the light at 1024, everything else at 512, and shapes simplified
# to about a millimetre.
gt simplify "$d/p4.glb" "$d/l1.glb" --ratio 0 --error 0.0012
gt resize "$d/l1.glb" "$d/l2.glb" --width 1024 --height 1024 --pattern "shop_lm*"
gt resize "$d/l2.glb" "$d/l3.glb" --width 512 --height 512 --pattern "!(shop_lm*)"
# A phone's browser closes a page that holds too much (iOS says nothing), and textures sit in memory
# unpacked: 114 MB of them at 512. The props are a few dozen pixels across there, so theirs go to
# 256 and 128, and the room's relief, plainer colours and roughness to 256 and 128: 30 MB.
gt resize "$d/l3.glb" "$d/l3a.glb" --width 256 --height 256 --pattern "*_diff_1k*"
gt resize "$d/l3a.glb" "$d/l3b.glb" --width 128 --height 128 --pattern "*_{nor_gl,arm}_1k*"
gt resize "$d/l3b.glb" "$d/l3c.glb" --width 256 --height 256 --pattern "*_{nor,rough}"
gt resize "$d/l3c.glb" "$d/l3d.glb" --width 256 --height 256 --pattern "{ceiling,door_shutter,wall_plaster,wall_block,rubber_mat,pegboard,walnut_top,wall_slat,bench_top}_base"
gt resize "$d/l3d.glb" "$d/l3e.glb" --width 128 --height 128 --pattern "*_rough"
gt webp "$d/l3e.glb" "$d/l4.glb" --slots "{baseColorTexture,normalTexture,metallicRoughnessTexture,occlusionTexture}" --quality 72
gt meshopt "$d/l4.glb" "$d/shop_lite.glb" --level high
rm -f "$d"/l[1-4].glb "$d"/l3[abcde].glb
rm -f "$d"/p[1-4].glb "$d"/p1[bc].glb "$d/p3b.glb"
# The reflection panorama at half size: a quarter of the download, and no sharper reflection is
# ever asked of it. BPY_PYTHON is the Python that has bpy, as shop.py runs under.
if [ -n "${BPY_PYTHON:-}" ]; then
  "$BPY_PYTHON" - "$d/shop_env.hdr" <<'PY'
import sys, bpy
im = bpy.data.images.load(sys.argv[1])
if im.size[0] > 1024:
    im.scale(1024, 512)
    im.file_format = 'HDR'
    im.filepath_raw = sys.argv[1]
    im.save()
# The phone's copy.
im.scale(512, 256)
im.file_format = 'HDR'
im.filepath_raw = sys.argv[1].replace('.hdr', '_lite.hdr')
im.save()
PY
fi
ls -la "$d/shop.glb"
