#!/bin/bash
# Per-element error between an iOS reference shot and a browser shot of demo/compare.html (both @3x).
# usage: tools/diff.sh ref.png web.png   -> prints RMSE (0-255) per glass element and overall
REF=$1; WEB=$2
names=(circle-regular circle-clear circle-tint cap-regular cap-clear rect-regular rect-clear)
rects=("24 80 80 80" "124 80 80 80" "224 80 80 80" "24 200 354 64" "24 290 354 64" "24 390 354 180" "24 600 354 180")
tot=0
for i in "${!rects[@]}"; do
  read x y w h <<<"${rects[$i]}"
  c="crop=$((w*3)):$((h*3)):$((x*3)):$(((y+62)*3))"
  psnr=$(ffmpeg -hide_banner -i "$REF" -i "$WEB" -lavfi "[0]format=rgb24,$c[a];[1]format=rgb24,$c[b];[a][b]psnr" -f null - 2>&1 | grep -o 'average:[0-9.inf]*' | cut -d: -f2)
  rmse=$(python3 -c "print(255*10**(-float('$psnr')/20))")
  printf "%-14s %6.2f\n" "${names[$i]}" "$rmse"
  tot=$(python3 -c "print($tot+$rmse)")
done
printf "%-14s %6.2f\n" mean "$(python3 -c "print($tot/${#rects[@]})")"
