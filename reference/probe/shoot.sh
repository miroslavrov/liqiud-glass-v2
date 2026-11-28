#!/bin/bash
# usage: reference/probe/shoot.sh <udid>  -> reference/probe/shots/<layout>-<var>-d<dark>-<bg>.png
set -e
U=${1:-6BEB7BD8-AE3F-4F33-B063-19266C7CDB8F}
D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$D/shots"
xcrun simctl install "$U" "$D/../ios-app/build/GlassRef.app"
for L in A B; do for V in regular clear; do for K in 0 1; do
  for B in k0 k64 k128 k192 k255 cr cg cb $L-x $L-y; do
    o="$D/shots/$L-$V-d$K-${B#$L-}.png"
    [ -f "$o" ] && continue
    SIMCTL_CHILD_SCREEN=probe SIMCTL_CHILD_LAYOUT=$L SIMCTL_CHILD_VAR=$V SIMCTL_CHILD_DARK=$K SIMCTL_CHILD_BG=probe-$B \
      xcrun simctl launch --terminate-running-process "$U" dev.liquidglass.ref >/dev/null
    sleep 2.5
    xcrun simctl io "$U" screenshot "$o" >/dev/null 2>&1
  done
done; done; done
echo done
