#!/usr/bin/env bash
# Production build: the multi-page course site.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist/assets
cp assets/*.css assets/*.js dist/assets/
cp -r assets/fonts dist/assets/
node tools/build-pages.cjs dist
echo "built dist/:"
find dist -type f | sort | head -30
