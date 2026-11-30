#!/bin/sh
# Builds apps/web/public/swf/miniview.swf (Haxe 2.10, Flash 8): one brute in the original mini_perso.swf, standing idle.
# Run from the repo root:  sh tools/miniview/build.sh
# Uses the Haxe 2.10 compiler from tools/tournoi/.haxe2/ (sh tools/tournoi/get-haxe.sh), or set HAXE2_HOME.
set -e
HX="${HAXE2_HOME:-tools/tournoi/.haxe2/haxe-2.10-win}"
export HAXE_LIBRARY_PATH="$HX/std"
export HAXE_STD_PATH="$HX/std"
"$HX/haxe.exe" -swf apps/web/public/swf/miniview.swf -swf-version 8 -main MiniView \
  -cp tools/miniview/src -cp tools/tournoi/lib --flash-strict -swf-header 110:90:40:000000
ls -l apps/web/public/swf/miniview.swf
