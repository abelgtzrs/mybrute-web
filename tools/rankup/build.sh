#!/bin/sh
# Builds apps/web/public/swf/rankup.swf (Haxe 2.10, Flash 8): the brute's original run cycle for the rank up animation.
# Run from the repo root:  sh tools/rankup/build.sh
# Uses the Haxe 2.10 compiler from tools/tournoi/.haxe2/ (sh tools/tournoi/get-haxe.sh), or set HAXE2_HOME.
set -e
HX="${HAXE2_HOME:-tools/tournoi/.haxe2/haxe-2.10-win}"
export HAXE_LIBRARY_PATH="$HX/std"
export HAXE_STD_PATH="$HX/std"
"$HX/haxe.exe" -swf apps/web/public/swf/rankup.swf -swf-version 8 -main RankUp \
  -cp tools/rankup/src --flash-strict -swf-header 500:300:40:000000
ls -l apps/web/public/swf/rankup.swf
