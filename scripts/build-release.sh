#!/usr/bin/env bash
# Assembles the self-contained release of vitals-web: compiled module, sensor worker, engine.wasm, wasm_exec.js and the
# MediaPipe models and runtime. Nothing is loaded from a CDN. The consumer copies packages/vitals-web/dist to its
# public/ folder and passes the folder holding assets/ as assetsBaseUrl.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
pkg="$root/packages/vitals-web"
assets="$pkg/assets"
dist="$pkg/dist"

# engine.wasm and wasm_exec.js must come from the same Go toolchain, so the release always rebuilds them together.
"$root/scripts/build-wasm.sh"

required=(
  "mediapipe/face_landmarker.task"
  "mediapipe/pose_landmarker_lite.task"
  "mediapipe/wasm/vision_wasm_internal.wasm"
  "mediapipe/wasm/vision_wasm_internal.js"
  "mediapipe/wasm/vision_wasm_module_internal.wasm"
  "mediapipe/wasm/vision_wasm_module_internal.js"
)

for f in "${required[@]}"; do
  if [ ! -f "$assets/$f" ]; then
    echo "missing $f: run scripts/fetch-assets.sh first" >&2
    exit 1
  fi
done

(cd "$root" && shasum -a 256 -c assets.sha256 >/dev/null)

(cd "$pkg" && npm run build)
mkdir -p "$dist/assets"
cp -R "$assets/." "$dist/assets/"
cp "$root/LICENSE" "$root/NOTICE" "$dist/"
cp "$root/third_party/go/LICENSE" "$dist/assets/wasm_exec.LICENSE"

if grep -rEl "https?://(cdn|unpkg|cdnjs|storage\.googleapis)" "$dist" --include='*.js' --exclude-dir=assets >/dev/null 2>&1; then
  echo "release references a CDN" >&2
  exit 1
fi

echo "release: $(find "$dist" -type f | wc -l | tr -d ' ') files, $(du -sh "$dist" | cut -f1) in $dist"
