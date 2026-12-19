#!/usr/bin/env bash
# Pack shop.py's raw export for the web: meshopt geometry, the lightmaps near-lossless at full
# size (lossy WebP blotched the light across the floor), the props' photo textures at 512.
#   scripts/blender/pack_shop.sh OUT_DIR   (needs @gltf-transform/cli on PATH or via npx)
set -euo pipefail
d="$1"
gt() { npx --no-install gltf-transform "$@"; }
gt optimize "$d/shop_raw.glb" "$d/p1.glb" --compress false --texture-compress false --texture-size 2048 \
  --simplify false --join false --instance false --flatten false
gt webp "$d/p1.glb" "$d/p2.glb" --slots "emissiveTexture" --near-lossless
gt webp "$d/p2.glb" "$d/p3.glb" --slots "{baseColorTexture,normalTexture,metallicRoughnessTexture,occlusionTexture}" --quality 85
gt resize "$d/p3.glb" "$d/p4.glb" --width 512 --height 512 --pattern "*_1k*"
gt meshopt "$d/p4.glb" "$d/shop.glb"
rm -f "$d"/p[1-4].glb
ls -la "$d/shop.glb"
