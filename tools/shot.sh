#!/bin/bash
# usage: tools/shot.sh <url-path> <out.png> [w] [h] [dpr]
URL="http://127.0.0.1:8123/$1"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --use-angle=metal --enable-unsafe-swiftshader \
  --hide-scrollbars --virtual-time-budget=4000 --window-size=${3:-402},${4:-874} --force-device-scale-factor=${5:-3} \
  --screenshot="$2" "$URL" >/dev/null 2>&1
