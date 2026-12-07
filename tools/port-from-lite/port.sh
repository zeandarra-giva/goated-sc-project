#!/bin/zsh
# Re-port Scope Lite into lib/scope. Usage: tools/port-from-lite/port.sh /path/to/scope-lite
# 1. convert.mjs turns each js/ module (S.html templates) into a TSX module (order.txt is
#    index.html's script order; lib/core.js is hand-written here as lib/scope/core.tsx).
# 2. patch.py applies the hand edits (icons, URL routing, Dev button + live feed).
# 3. fixtypes.mjs adds type-only fixes from the compiler's diagnostics.
# Afterwards: compare order.txt with the new index.html, update lib/scope/index.ts if a
# module was added, run `npx tsc --noEmit` and click through the app.
set -e
LITE=${1:?path to the scope-lite folder}
HERE=${0:A:h}
T=${HERE:h:h}/lib/scope
grep -oE 'src="js/[^"]+"' "$LITE/index.html" | sed 's/src="js\///;s/"//' | diff -q - "$HERE/order.txt" >/dev/null || echo "Note: index.html's script list differs from order.txt; check for new modules."
while read f; do [ "$f" = "lib/core.js" ] && continue; o=$T/${f%.js}.tsx; mkdir -p "$(dirname "$o")"; node "$HERE/convert.mjs" "$LITE/js/$f" "$o"; done < "$HERE/order.txt"
python3 "$HERE/patch.py"
node "$HERE/fixtypes.mjs"
