#!/bin/bash
# usage: tools/variants.sh <name> <crop w:h:x:y> <json>...
name=$1; crop=$2; shift 2
mkdir -p out/var; inputs=(-i reference/shots/glass-pattern-d0.png); i=0
for j in "$@"; do
  enc=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$j")
  tools/shot.sh "demo/compare.html?bg=pattern&p=$enc" out/var/$name-$i.png; inputs+=(-i out/var/$name-$i.png); i=$((i+1))
done
n=$((i+1)); f=""; for k in $(seq 0 $i); do f+="[$k]crop=$crop[c$k];"; done
for k in $(seq 0 $i); do f+="[c$k]"; done
ffmpeg -loglevel error -y "${inputs[@]}" -filter_complex "${f}vstack=$n" out/var/$name.png
