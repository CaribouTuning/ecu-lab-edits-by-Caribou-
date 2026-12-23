#!/usr/bin/env bash
# Builds the Garage Bridge: nisprog from fenugrec's sources at the commits below, with the
# changes in patches/, and this program around it. Needs git, cmake, a C compiler and Go.
#   ./build.sh            for this computer
#   ./build.sh windows    GarageBridge.exe, on Linux with mingw-w64 (i686)
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")"
target=${1:-here}
work=${BRIDGE_WORK:-dist/work}
mkdir -p "$work" dist
here=$PWD
work=$(cd "$work" && pwd)

fetch() { # name commit
	if [ ! -d "$work/$1/.git" ]; then
		git clone -q --no-checkout "https://github.com/fenugrec/$1" "$work/$1"
	fi
	git -C "$work/$1" checkout -q -f "$2"
}
fetch nisprog 6ee14cd
fetch npkern 00c0415
rm -rf "$work/src"
cp -r "$work/nisprog" "$work/src"
for part in freediag nissutils; do
	fetch "$part" "$(git -C "$work/nisprog" ls-tree HEAD "$part" | awk '{print $3}')"
	rm -rf "$work/src/$part"
	cp -r "$work/$part" "$work/src/$part"
done
for p in patches/*.patch; do patch -s -d "$work/src" -p1 < "$p"; done

flags=(-DCMAKE_BUILD_TYPE=Release)
exe="" out=dist/garage-bridge env=()
if [ "$target" = windows ]; then
	flags+=("-DCMAKE_TOOLCHAIN_FILE=$work/src/cmake/toolchain-i686-w64-mingw32.cmake" -DCMAKE_EXE_LINKER_FLAGS=-static)
	exe=.exe out=dist/GarageBridge.exe env=(GOOS=windows GOARCH=amd64)
fi
cmake -S "$work/src" -B "$work/build-$target" "${flags[@]}" > "$work/cmake.log"
cmake --build "$work/build-$target" -j2 --target nisprog >> "$work/cmake.log" 2>&1

find payload -type f ! -name .keep -delete
cp "$work/build-$target/nisprog$exe" payload/
cp "$work"/npkern/precompiled/npk_SH70{58,55_18,55_35}.bin payload/
env "${env[@]}" CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$out" .
cp LICENSE dist/LICENSE.txt
cp SOURCE.txt dist/
echo "$here/$out"
