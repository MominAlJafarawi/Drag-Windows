#!/bin/bash
# Builds the Windows installer on the Mac. The work folder is on the internal disk
# (the external drive has no symlinks); the result is copied back into dist/.
# Needs the Windows programs and models in $WORK/stage (see README).
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
WORK="$HOME/Library/Caches/DragWinBuild"
OUT="$WORK/package"
MODEL="$HOME/Library/Application Support/Drag/Models/ggml-large-v3-turbo-q5_0.bin"

mkdir -p "$OUT/stage" "$SRC/dist"
rsync -a --delete --exclude '._*' "$SRC/src" "$SRC/app" "$SRC/build" "$OUT/"
rsync -a --exclude '._*' "$SRC/main.js" "$SRC/preload.js" "$SRC/package.json" "$OUT/"
rsync -a --delete --exclude '._*' "$WORK/stage/bin" "$WORK/stage/models" "$WORK/stage/tessdata" "$WORK/stage/vcrt64" "$OUT/stage/"

cd "$OUT"
# Windows builds of the native libraries; prebuilt, so no install scripts are needed.
npm install --os=win32 --cpu=x64 --ignore-scripts --no-audit --no-fund
npx electron-builder --win --x64 --publish never

cp "$OUT"/dist/Drag-Setup-*.exe "$SRC/dist/"
[ -f "$MODEL" ] && cp -n "$MODEL" "$SRC/dist/" || true
ls -lh "$SRC/dist"
