#!/usr/bin/env bash
# Compiles vitals-web and bundles the two files a browser loads (index.js and the sensor worker) into self-contained ES
# modules: no import by bare specifier, so they load straight from public/ without a bundler or an import map.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
pkg="$root/packages/vitals-web"
build="$pkg/.release-build"
dist="$pkg/dist"

cd "$pkg"
npx tsc -p tsconfig.build.json --outDir "$build" --declaration --declarationDir "$dist"
npx rolldown -c rolldown.release.mjs
