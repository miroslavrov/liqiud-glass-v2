#!/bin/bash
# Capture .glass/.glassProminent buttons on flat gray and fine-detail backdrops.
# usage: reference/probe/buttonprobe.sh [udid] [outdir]
set -e
U=${1:-6BEB7BD8-AE3F-4F33-B063-19266C7CDB8F}
D=$(cd "$(dirname "$0")" && pwd)
O=${2:-$D/shots/buttonprobe}; mkdir -p "$O"
xcrun simctl install "$U" "$D/../ios-app/build/GlassRef.app"
for K in 0 1; do for G in 0 64 128 192 255; do
  o="$O/d$K-k$G.png"
  SIMCTL_CHILD_SCREEN=buttonprobe SIMCTL_CHILD_DARK=$K SIMCTL_CHILD_BG=probe-k$G \
    xcrun simctl launch --terminate-running-process "$U" dev.liquidglass.ref >/dev/null
  sleep 1.5
  xcrun simctl io "$U" screenshot "$o" >/dev/null 2>&1
done; done
for G in probe-xplus probe-yplus; do
  o="$O/d0-$G.png"
  SIMCTL_CHILD_SCREEN=buttonprobe SIMCTL_CHILD_DARK=0 SIMCTL_CHILD_BG=$G \
    xcrun simctl launch --terminate-running-process "$U" dev.liquidglass.ref >/dev/null
  sleep 1.5
  xcrun simctl io "$U" screenshot "$o" >/dev/null 2>&1
done
echo done
